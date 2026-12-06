import { Radio, Users, Video } from 'lucide-react';
import type { LiveStreamItem, PlatformSettings, PostItem } from '../types';
import { formatRelativeTime } from '../types';
import { Avatar } from './Avatar';

interface LiveDirectoryViewProps {
  liveStreams: LiveStreamItem[];
  posts: PostItem[];
  settings: PlatformSettings;
  isAdmin: boolean;
  onGoLive: () => void;
  onWatchLive: (streamId: string) => void;
  onOpenProfile: (uid: string) => void;
}

export function LiveDirectoryView({
  liveStreams,
  posts,
  settings,
  isAdmin,
  onGoLive,
  onWatchLive,
  onOpenProfile,
}: LiveDirectoryViewProps) {
  const activeStreams = liveStreams.filter((s) => s.status === 'live');
  const videoPosts = posts.filter((p) => p.mediaType === 'video' && p.mediaUrl);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 font-display">Live Video &amp; Replays</h1>
          <p className="text-sm text-slate-500 mt-1">
            Broadcast live to your profile or watch active community streams.
          </p>
        </div>
        {(settings.allowLiveStreaming || isAdmin) && (
          <button
            type="button"
            onClick={onGoLive}
            className="px-4 py-2.5 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Radio className="w-4 h-4" />
            <span>Start Live Video</span>
          </button>
        )}
      </div>

      {/* Live Now */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 font-display">
          Live Now ({activeStreams.length})
        </h2>

        {activeStreams.length === 0 ? (
          <div className="mt-4 py-10 text-center border border-dashed border-slate-200 rounded-xl">
            <Radio className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No live broadcasts at this moment
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Be the first to stream live directly to your profile.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid sm:grid-cols-2 gap-4">
            {activeStreams.map((stream) => (
              <div
                key={stream.id}
                className="border border-slate-200 rounded-xl overflow-hidden bg-slate-950 text-white flex flex-col justify-between"
              >
                <div className="p-5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-rose-400 font-semibold">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                      LIVE
                    </span>
                    <span className="text-slate-300 flex items-center gap-1 tabular-nums">
                      <Users className="w-3.5 h-3.5" />
                      {stream.viewerCount}
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-bold font-display line-clamp-2">
                    {stream.title}
                  </h3>
                </div>
                <div className="px-5 py-3.5 bg-slate-900 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(stream.hostId)}
                    className="flex items-center gap-2 min-w-0 cursor-pointer"
                  >
                    <Avatar src={stream.hostAvatar} name={stream.hostName} size="sm" />
                    <span className="text-xs font-medium text-slate-200 truncate">
                      {stream.hostName}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onWatchLive(stream.id)}
                    className="px-3.5 py-1.5 bg-[#1877F2] text-white text-xs font-semibold rounded-lg hover:bg-[#1565D8] whitespace-nowrap cursor-pointer"
                  >
                    Join Stream
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Video & Replay Posts */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 font-display">
          Recent Videos &amp; Live Replays
        </h2>
        {videoPosts.length === 0 ? (
          <div className="mt-4 py-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <Video className="w-7 h-7 text-slate-400" />
            <span>Uploaded videos and saved live replays will appear here.</span>
          </div>
        ) : (
          <div className="mt-4 grid sm:grid-cols-2 gap-5">
            {videoPosts.map((vp) => (
              <div key={vp.id} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <video
                  src={vp.mediaUrl}
                  controls
                  preload="metadata"
                  className="w-full h-56 bg-black object-contain"
                />
                <div className="p-4">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(vp.authorId)}
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <Avatar src={vp.authorAvatar} name={vp.authorName} size="sm" />
                    <div className="text-left">
                      <p className="text-sm font-semibold text-slate-900">{vp.authorName}</p>
                      <p className="text-xs text-slate-500">{formatRelativeTime(vp.createdAt)}</p>
                    </div>
                  </button>
                  {vp.content && (
                    <p className="mt-2.5 text-sm text-slate-700 line-clamp-2">{vp.content}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
