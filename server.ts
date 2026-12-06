import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Request, Response } from 'express';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
  projectId: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const EXT_MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max
  },
  fileFilter: (_req, file, cb) => {
    if (Object.prototype.hasOwnProperty.call(MIME_EXT_MAP, file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: JPG, PNG, WebP, GIF, MP4, WebM, MOV.'));
    }
  },
});

async function verifyBearerToken(authHeader: string | undefined) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

interface RoomClient {
  clientId: string;
  uid: string;
  name: string;
  role: 'host' | 'viewer';
  ws: WebSocket;
}

const liveRooms = new Map<string, Map<string, RoomClient>>();

function broadcastRoom(streamId: string, payload: Record<string, unknown>, excludeClientId?: string) {
  const room = liveRooms.get(streamId);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const [id, client] of room.entries()) {
    if (excludeClientId && id === excludeClientId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function broadcastViewerCount(streamId: string) {
  const room = liveRooms.get(streamId);
  const viewers = room ? Array.from(room.values()).filter((c) => c.role === 'viewer').length : 0;
  broadcastRoom(streamId, { type: 'room:viewers', count: viewers });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/media/upload', (req: Request, res: Response) => {
    void (async () => {
      const decoded = await verifyBearerToken(req.headers.authorization);
      if (!decoded) {
        res.status(401).json({ error: 'Authentication required to upload media.' });
        return;
      }

      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'Upload failed.';
          res.status(400).json({ error: message });
          return;
        }
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'No file uploaded.' });
          return;
        }
        const ext = MIME_EXT_MAP[file.mimetype];
        if (!ext) {
          res.status(400).json({ error: 'Unsupported media format.' });
          return;
        }
        const safeName = `${crypto.randomUUID()}${ext}`;
        const destPath = path.resolve(UPLOAD_DIR, safeName);
        if (!destPath.startsWith(UPLOAD_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid destination path.' });
          return;
        }
        fs.writeFileSync(destPath, file.buffer);
        res.json({
          url: `/api/media/${safeName}`,
          mediaType: file.mimetype.startsWith('video/') ? 'video' : 'image',
        });
      });
    })();
  });

  app.get('/api/media/:filename', (req: Request, res: Response) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|gif|mp4|webm|mov)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid media identifier.' });
      return;
    }
    const resolvedPath = path.resolve(UPLOAD_DIR, rawName);
    if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }

    const ext = path.extname(rawName).toLowerCase();
    const contentType = EXT_MIME_MAP[ext] || 'application/octet-stream';
    const stat = fs.statSync(resolvedPath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(resolvedPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(resolvedPath).pipe(res);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlStr = request.url || '/';
    const parsed = new URL(urlStr, 'http://localhost');
    if (parsed.pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    let authedClient: RoomClient | null = null;
    let joinedStreamId = '';

    ws.on('message', (raw) => {
      void (async () => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        } catch {
          return;
        }

        const msgType = typeof msg.type === 'string' ? msg.type : '';

        if (msgType === 'auth') {
          const token = typeof msg.token === 'string' ? msg.token : '';
          const streamId = typeof msg.streamId === 'string' ? msg.streamId : '';
          const role = msg.role === 'host' ? 'host' : 'viewer';
          if (!token || !/^[a-zA-Z0-9_-]{1,128}$/.test(streamId)) {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid live stream parameters.' }));
            ws.close();
            return;
          }
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            const clientId = `${decoded.uid}_${crypto.randomUUID().slice(0, 8)}`;
            const displayName =
              typeof decoded.name === 'string' && decoded.name.trim()
                ? decoded.name.trim()
                : typeof msg.name === 'string' && msg.name.trim()
                  ? msg.name.trim().slice(0, 80)
                  : 'Member';

            const client: RoomClient = {
              clientId,
              uid: decoded.uid,
              name: displayName,
              role,
              ws,
            };

            authedClient = client;
            joinedStreamId = streamId;

            if (!liveRooms.has(streamId)) {
              liveRooms.set(streamId, new Map());
            }
            const room = liveRooms.get(streamId)!;
            room.set(clientId, client);

            ws.send(JSON.stringify({ type: 'auth:ok', clientId, role }));
            broadcastViewerCount(streamId);

            if (role === 'viewer') {
              // Notify hosts in the room that a new viewer joined so they can initiate WebRTC offer
              for (const peer of room.values()) {
                if (peer.role === 'host' && peer.ws.readyState === WebSocket.OPEN) {
                  peer.ws.send(
                    JSON.stringify({
                      type: 'viewer:joined',
                      clientId,
                      uid: decoded.uid,
                      name: displayName,
                    })
                  );
                }
              }
            } else {
              // Host joined/rejoined: notify existing viewers so they can request offers
              for (const peer of room.values()) {
                if (peer.role === 'viewer' && peer.ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      type: 'viewer:joined',
                      clientId: peer.clientId,
                      uid: peer.uid,
                      name: peer.name,
                    })
                  );
                }
              }
            }
          } catch {
            ws.send(JSON.stringify({ type: 'error', message: 'Authentication failed.' }));
            ws.close();
          }
          return;
        }

        if (!authedClient || !joinedStreamId) return;
        const room = liveRooms.get(joinedStreamId);
        if (!room) return;

        if (msgType === 'webrtc:offer' || msgType === 'webrtc:answer' || msgType === 'webrtc:ice') {
          const targetClientId = typeof msg.targetClientId === 'string' ? msg.targetClientId : '';
          const target = room.get(targetClientId);
          if (target && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(
              JSON.stringify({
                type: msgType,
                fromClientId: authedClient.clientId,
                payload: msg.payload,
              })
            );
          }
          return;
        }

        if (msgType === 'live:reaction') {
          const emoji = typeof msg.emoji === 'string' ? msg.emoji.slice(0, 8) : '❤️';
          broadcastRoom(joinedStreamId, {
            type: 'live:reaction',
            emoji,
            senderName: authedClient.name,
            id: crypto.randomUUID(),
          });
          return;
        }

        if (msgType === 'live:ended' && authedClient.role === 'host') {
          broadcastRoom(joinedStreamId, { type: 'live:ended' }, authedClient.clientId);
        }
      })();
    });

    ws.on('close', () => {
      if (!authedClient || !joinedStreamId) return;
      const room = liveRooms.get(joinedStreamId);
      if (!room) return;
      room.delete(authedClient.clientId);

      if (authedClient.role === 'viewer') {
        for (const peer of room.values()) {
          if (peer.role === 'host' && peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.send(
              JSON.stringify({
                type: 'viewer:left',
                clientId: authedClient.clientId,
              })
            );
          }
        }
      }

      if (room.size === 0) {
        liveRooms.delete(joinedStreamId);
      } else {
        broadcastViewerCount(joinedStreamId);
      }
    });
  });

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Pulsebook server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
