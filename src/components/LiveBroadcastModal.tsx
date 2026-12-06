import { useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Camera,
  Monitor,
  Radio,
  Send,
  Users,
  VideoOff,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType, uploadMediaFile } from '../firebase';
import {
  endLiveStream,
  sendLiveMessage,
  startLiveStream,
  updateLiveViewerCount,
} from '../services/socialService';
import {
  MAX_LIVE_MESSAGE_LENGTH,
  MAX_LIVE_TITLE_LENGTH,
  type LiveMessageItem,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface LiveBroadcastModalProps {
  currentUser: UserProfile;
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function LiveBroadcastModal({ currentUser, onClose }: LiveBroadcastModalProps) {
  const [title, setTitle] = useState(`${currentUser.displayName}'s Live Stream`);
  const [sourceMode, setSourceMode] = useState<'camera' | 'screen'>('camera');
  const [isLive, setIsLive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [streamId, setStreamId] = useState('');
  const [postId, setPostId] = useState('');
  const [viewerCount, setViewerCount] = useState(0);
  const [messages, setMessages] = useState<LiveMessageItem[]>([]);
  const [chatText, setChatText] = useState('');
  const [floatingReactions, setFloatingReactions] = useState<{ id: string; emoji: string }[]>([]);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [hasPreview, setHasPreview] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const streamMetaRef = useRef<{ streamId: string; postId: string }>({ streamId: '', postId: '' });

  async function initMediaSource(mode: 'camera' | 'screen') {
    setMediaError(null);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    try {
      const stream =
        mode === 'screen'
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
          : await navigator.mediaDevices.getUserMedia({ video: true, audio: true });

      mediaStreamRef.current = stream;
      setHasPreview(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      // Replace tracks on any active peer connections if switching source mid-stream
      for (const pc of peersRef.current.values()) {
        const senders = pc.getSenders();
        for (const track of stream.getTracks()) {
          const matching = senders.find((s) => s.track?.kind === track.kind);
          if (matching) {
            await matching.replaceTrack(track);
          } else {
            pc.addTrack(track, stream);
          }
        }
      }
    } catch (err) {
      setHasPreview(false);
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not access camera or microphone. Check browser permissions or try Screen Share.';
      setMediaError(msg);
    }
  }

  useEffect(() => {
    void initMediaSource('camera');

    return () => {
      for (const pc of peersRef.current.values()) {
        pc.close();
      }
      peersRef.current.clear();
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!isLive || !streamId) return;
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
  }, [isLive, streamId]);

  async function handleStartBroadcast() {
    if (!mediaStreamRef.current) {
      setMediaError('Connect your camera or share your screen before going live.');
      return;
    }
    setStarting(true);
    setMediaError(null);
    try {
      const { streamId: newStreamId, postId: newPostId } = await startLiveStream(
        currentUser,
        title
      );
      setStreamId(newStreamId);
      setPostId(newPostId);
      streamMetaRef.current = { streamId: newStreamId, postId: newPostId };

      // Start recording for VOD replay on profile
      recordedChunksRef.current = [];
      try {
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
        const recorder = new MediaRecorder(mediaStreamRef.current, { mimeType });
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };
        recorder.start(1000);
        recorderRef.current = recorder;
      } catch {
        // Recording optional if browser lacks MediaRecorder support
      }

      // Connect WebSocket signaling
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            streamId: newStreamId,
            role: 'host',
            name: currentUser.displayName,
          })
        );
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data)) as {
          type: string;
          clientId?: string;
          fromClientId?: string;
          count?: number;
          emoji?: string;
          id?: string;
          payload?: unknown;
        };

        if (msg.type === 'room:viewers' && typeof msg.count === 'number') {
          setViewerCount(msg.count);
          void updateLiveViewerCount(newStreamId, msg.count);
        }

        if (msg.type === 'live:reaction' && msg.emoji && msg.id) {
          const rid = msg.id;
          const remoji = msg.emoji;
          setFloatingReactions((prev) => [...prev.slice(-12), { id: rid, emoji: remoji }]);
          setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== rid));
          }, 2200);
        }

        if (msg.type === 'viewer:joined' && msg.clientId && mediaStreamRef.current) {
          const viewerClientId = msg.clientId;
          const pc = new RTCPeerConnection(RTC_CONFIG);
          peersRef.current.set(viewerClientId, pc);

          for (const track of mediaStreamRef.current.getTracks()) {
            pc.addTrack(track, mediaStreamRef.current);
          }

          pc.onicecandidate = (iceEvent) => {
            if (iceEvent.candidate && ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'webrtc:ice',
                  targetClientId: viewerClientId,
                  payload: iceEvent.candidate,
                })
              );
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(
            JSON.stringify({
              type: 'webrtc:offer',
              targetClientId: viewerClientId,
              payload: offer,
            })
          );
        }

        if (msg.type === 'webrtc:answer' && msg.fromClientId && msg.payload) {
          const pc = peersRef.current.get(msg.fromClientId);
          if (pc) {
            await pc.setRemoteDescription(
              new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
            );
          }
        }

        if (msg.type === 'webrtc:ice' && msg.fromClientId && msg.payload) {
          const pc = peersRef.current.get(msg.fromClientId);
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.payload as RTCIceCandidateInit));
          }
        }

        if (msg.type === 'viewer:left' && msg.clientId) {
          const pc = peersRef.current.get(msg.clientId);
          if (pc) {
            pc.close();
            peersRef.current.delete(msg.clientId);
          }
        }
      };

      setIsLive(true);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to start live video.');
    } finally {
      setStarting(false);
    }
  }

  async function handleEndBroadcast() {
    setEnding(true);
    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'live:ended' }));
        wsRef.current.close();
      }
      for (const pc of peersRef.current.values()) {
        pc.close();
      }
      peersRef.current.clear();

      let vodUrl = '';
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          recorderRef.current!.onstop = () => resolve();
          recorderRef.current!.stop();
        });
      }

      if (recordedChunksRef.current.length > 0) {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        if (blob.size > 0 && blob.size <= 48 * 1024 * 1024) {
          try {
            const uploaded = await uploadMediaFile(blob, `live-${streamId}.webm`);
            vodUrl = uploaded.url;
          } catch {
            // Non-fatal if upload fails
          }
        }
      }

      if (streamMetaRef.current.streamId) {
        await endLiveStream(
          streamMetaRef.current.streamId,
          streamMetaRef.current.postId,
          vodUrl
        );
      }
      onClose();
    } finally {
      setEnding(false);
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!streamId || !chatText.trim()) return;
    const text = chatText;
    setChatText('');
    await sendLiveMessage(streamId, currentUser, text);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[92vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Radio className={`w-5 h-5 shrink-0 ${isLive ? 'text-rose-600' : 'text-slate-700'}`} />
            <h2 className="text-lg font-bold text-slate-900 font-display truncate">
              {isLive ? 'Broadcasting Live to Profile' : 'Go Live on Pulsebook'}
            </h2>
            {isLive && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                LIVE
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isLive && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 tabular-nums">
                <Users className="w-4 h-4" />
                <span>{viewerCount} watching</span>
              </div>
            )}
            {!isLive ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={ending}
                onClick={() => void handleEndBroadcast()}
                className="px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {ending ? 'Saving Replay...' : 'End Live Video'}
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid lg:grid-cols-12">
          {/* Video Stage */}
          <div className="lg:col-span-8 bg-slate-950 relative flex flex-col justify-between min-h-[340px]">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full max-h-[520px] object-contain"
            />

            {!hasPreview && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-6 text-center">
                <VideoOff className="w-10 h-10 mb-3 text-slate-400" />
                <p className="text-sm font-medium text-white">Camera preview unavailable</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  {mediaError || 'Allow camera & microphone access or switch to Screen Share below.'}
                </p>
              </div>
            )}

            {/* Floating Live Reactions */}
            <div className="absolute bottom-16 right-6 pointer-events-none flex flex-col items-end gap-1">
              {floatingReactions.map((r) => (
                <span key={r.id} className="text-2xl animate-bounce">
                  {r.emoji}
                </span>
              ))}
            </div>

            {/* Source Switcher */}
            <div className="p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between gap-4 relative z-10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('camera');
                    void initMediaSource('camera');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    sourceMode === 'camera'
                      ? 'bg-white text-slate-900'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('screen');
                    void initMediaSource('screen');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    sourceMode === 'screen'
                      ? 'bg-white text-slate-900'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Screen Share</span>
                </button>
              </div>
              {isLive && (
                <p className="text-xs text-slate-200 truncate max-w-xs">{title}</p>
              )}
            </div>
          </div>

          {/* Setup / Live Chat Sidebar */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col bg-white max-h-[520px]">
            {!isLive ? (
              <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <Avatar src={currentUser.photoURL} name={currentUser.displayName} size="md" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {currentUser.displayName}
                      </p>
                      <p className="text-xs text-slate-500">Live post to your profile &amp; feed</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Broadcast Title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value.slice(0, MAX_LIVE_TITLE_LENGTH))}
                      placeholder="What are you broadcasting?"
                      className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                    />
                  </div>

                  {mediaError && (
                    <p className="text-xs text-rose-600 leading-relaxed">{mediaError}</p>
                  )}

                  <p className="text-xs text-slate-500 leading-relaxed">
                    When you end your broadcast, a video replay will automatically be saved to your profile post.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={starting || !hasPreview || !title.trim()}
                  onClick={() => void handleStartBroadcast()}
                  className="w-full py-2.5 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {starting ? 'Starting Broadcast...' : 'Start Live Video'}
                </button>
              </div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-slate-700">
                  Live Chat
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Viewer comments will appear here in real time.
                    </p>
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
                <form
                  onSubmit={(e) => void handleSendChat(e)}
                  className="p-3 border-t border-slate-100 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value.slice(0, MAX_LIVE_MESSAGE_LENGTH))}
                    placeholder="Say something to viewers..."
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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
