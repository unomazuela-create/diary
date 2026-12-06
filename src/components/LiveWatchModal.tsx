import { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Radio, Send, Users, X } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { sendLiveMessage } from '../services/socialService';
import {
  isSafeMediaUrl,
  MAX_LIVE_MESSAGE_LENGTH,
  type LiveMessageItem,
  type LiveStreamItem,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface LiveWatchModalProps {
  streamId: string;
  currentUser: UserProfile;
  onClose: () => void;
  onOpenProfile: (uid: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function LiveWatchModal({
  streamId,
  currentUser,
  onClose,
  onOpenProfile,
}: LiveWatchModalProps) {
  const [stream, setStream] = useState<LiveStreamItem | null>(null);
  const [viewerCount, setViewerCount] = useState(0);
  const [messages, setMessages] = useState<LiveMessageItem[]>([]);
  const [chatText, setChatText] = useState('');
  const [connectedStream, setConnectedStream] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<{ id: string; emoji: string }[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'liveStreams', streamId),
      (snap) => {
        if (snap.exists()) {
          setStream(snap.data() as LiveStreamItem);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `liveStreams/${streamId}`);
      }
    );
    return unsub;
  }, [streamId]);

  useEffect(() => {
    const q = query(
      collection(db, 'liveStreams', streamId, 'messages'),
      where('streamId', '==', streamId),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as LiveMessageItem);
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tA - tB;
        });
        setMessages(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `liveStreams/${streamId}/messages`);
      }
    );
    return unsub;
  }, [streamId]);

  useEffect(() => {
    let active = true;

    async function connectViewer() {
      const token = await auth.currentUser?.getIdToken();
      if (!token || !active) return;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            streamId,
            role: 'viewer',
            name: currentUser.displayName,
          })
        );
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data)) as {
          type: string;
          fromClientId?: string;
          count?: number;
          emoji?: string;
          id?: string;
          payload?: unknown;
        };

        if (msg.type === 'room:viewers' && typeof msg.count === 'number') {
          setViewerCount(msg.count);
        }

        if (msg.type === 'live:reaction' && msg.emoji && msg.id) {
          const rid = msg.id;
          const remoji = msg.emoji;
          setFloatingReactions((prev) => [...prev.slice(-12), { id: rid, emoji: remoji }]);
          setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== rid));
          }, 2200);
        }

        if (msg.type === 'webrtc:offer' && msg.fromClientId && msg.payload) {
          if (pcRef.current) {
            pcRef.current.close();
          }
          const hostClientId = msg.fromClientId;
          const pc = new RTCPeerConnection(RTC_CONFIG);
          pcRef.current = pc;

          pc.ontrack = (trackEvent) => {
            if (videoRef.current && trackEvent.streams[0]) {
              videoRef.current.srcObject = trackEvent.streams[0];
              setConnectedStream(true);
            }
          };

          pc.onicecandidate = (iceEvent) => {
            if (iceEvent.candidate && ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'webrtc:ice',
                  targetClientId: hostClientId,
                  payload: iceEvent.candidate,
                })
              );
            }
          };

          await pc.setRemoteDescription(
            new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
          );
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(
            JSON.stringify({
              type: 'webrtc:answer',
              targetClientId: hostClientId,
              payload: answer,
            })
          );
        }

        if (msg.type === 'webrtc:ice' && msg.payload && pcRef.current) {
          await pcRef.current.addIceCandidate(
            new RTCIceCandidate(msg.payload as RTCIceCandidateInit)
          );
        }

        if (msg.type === 'live:ended') {
          setConnectedStream(false);
        }
      };
    }

    void connectViewer();

    return () => {
      active = false;
      if (pcRef.current) pcRef.current.close();
      if (wsRef.current) wsRef.current.close();
    };
  }, [streamId, currentUser.displayName]);

  function sendQuickReaction(emoji: string) {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'live:reaction', emoji }));
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim() || stream?.status !== 'live') return;
    const text = chatText;
    setChatText('');
    await sendLiveMessage(streamId, currentUser, text);
  }

  const isEnded = stream?.status === 'ended';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[92vh] overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {stream && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProfile(stream.hostId);
                }}
                className="flex items-center gap-2.5 min-w-0 cursor-pointer"
              >
                <Avatar src={stream.hostAvatar} name={stream.hostName} size="sm" />
                <span className="text-sm font-semibold text-slate-900 truncate">
                  {stream.hostName}
                </span>
              </button>
            )}
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-sm text-slate-700 truncate">
              {stream?.title || 'Live Broadcast'}
            </span>
            {!isEnded && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 shrink-0">
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                LIVE
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 tabular-nums">
              <Users className="w-4 h-4" />
              <span>{viewerCount || stream?.viewerCount || 0} watching</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid lg:grid-cols-12">
          <div className="lg:col-span-8 bg-slate-950 relative flex flex-col justify-between min-h-[340px]">
            {isEnded && stream?.vodUrl && isSafeMediaUrl(stream.vodUrl) ? (
              <video
                src={stream.vodUrl}
                controls
                autoPlay
                className="w-full h-full max-h-[520px] object-contain"
              />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                controls
                className="w-full h-full max-h-[520px] object-contain"
              />
            )}

            {!connectedStream && !isEnded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-white p-6 text-center pointer-events-none">
                <Radio className="w-8 h-8 text-rose-400 mb-2" />
                <p className="text-sm font-medium">Connecting to live stream...</p>
              </div>
            )}

            {isEnded && !stream?.vodUrl && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-6 text-center">
                <p className="text-base font-semibold text-white">This live broadcast has ended.</p>
              </div>
            )}

            <div className="absolute bottom-16 right-6 pointer-events-none flex flex-col items-end gap-1">
              {floatingReactions.map((r) => (
                <span key={r.id} className="text-2xl animate-bounce">
                  {r.emoji}
                </span>
              ))}
            </div>

            {!isEnded && (
              <div className="p-3 bg-black/50 flex items-center gap-2">
                {['👍', '❤️', '😂', '😮', '🔥'].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => sendQuickReaction(emoji)}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 text-lg flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col bg-white max-h-[520px]">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-slate-700">
              Live Chat
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <p className="text-xs text-slate-400">No chat messages yet.</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="flex items-start gap-2">
                    <Avatar src={m.senderAvatar} name={m.senderName} size="sm" />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-900 mr-1.5">
                        {m.senderName}
                      </span>
                      <span className="text-xs text-slate-700 break-words">{m.text}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            {!isEnded && (
              <form
                onSubmit={(e) => void handleSendChat(e)}
                className="p-3 border-t border-slate-100 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value.slice(0, MAX_LIVE_MESSAGE_LENGTH))}
                  placeholder="Write a live comment..."
                  className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#1877F2]"
                />
                <button
                  type="submit"
                  disabled={!chatText.trim()}
                  aria-label="Send message"
                  className="p-2 bg-[#1877F2] text-white rounded-lg hover:bg-[#1565D8] disabled:opacity-40 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
