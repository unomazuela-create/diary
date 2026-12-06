import { useState } from 'react';
import {
  BadgeCheck,
  MessageSquare,
  Pin,
  Radio,
  Share2,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import {
  addComment,
  adminTogglePinPost,
  deleteComment,
  deletePost,
  fetchPostComments,
  fetchPostReactions,
  reactToPost,
  sharePost,
} from '../services/socialService';
import {
  formatRelativeTime,
  isSafeMediaUrl,
  MAX_COMMENT_LENGTH,
  MAX_POST_LENGTH,
  REACTION_META,
  type PostComment,
  type PostItem,
  type PostReaction,
  type ReactionType,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface PostCardProps {
  post: PostItem;
  currentUser: UserProfile;
  isAdmin: boolean;
  myReaction: ReactionType | null;
  isLiveActive?: boolean;
  onOpenProfile: (uid: string) => void;
  onWatchLive: (streamId: string) => void;
}

const REACTION_KEYS: ReactionType[] = ['like', 'love', 'haha', 'wow', 'sad', 'angry'];

export function PostCard({
  post,
  currentUser,
  isAdmin,
  myReaction,
  isLiveActive = false,
  onOpenProfile,
  onWatchLive,
}: PostCardProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareCaption, setShareCaption] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const [reactionsModalOpen, setReactionsModalOpen] = useState(false);
  const [reactionList, setReactionList] = useState<PostReaction[]>([]);
  const [loadingReactions, setLoadingReactions] = useState(false);

  const canDeletePost = post.authorId === currentUser.uid || isAdmin;

  async function handleToggleComments() {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next) {
      setLoadingComments(true);
      try {
        const list = await fetchPostComments(post.id);
        setComments(list);
      } finally {
        setLoadingComments(false);
      }
    }
  }

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      await addComment(post.id, currentUser, commentText);
      setCommentText('');
      const updated = await fetchPostComments(post.id);
      setComments(updated);
    } finally {
      setSendingComment(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    await deleteComment(post.id, commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  }

  async function handleReact(type: ReactionType) {
    setShowPicker(false);
    await reactToPost(post, currentUser, myReaction, type);
  }

  async function handleOpenReactionsList() {
    setReactionsModalOpen(true);
    setLoadingReactions(true);
    try {
      const list = await fetchPostReactions(post.id);
      setReactionList(list);
    } finally {
      setLoadingReactions(false);
    }
  }

  async function handleShareSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSharing(true);
    try {
      await sharePost(post, currentUser, shareCaption);
      setShareCaption('');
      setShareOpen(false);
      setShareFeedback('Shared to your profile and feed.');
      setTimeout(() => setShareFeedback(null), 3000);
    } finally {
      setSharing(false);
    }
  }

  const activeReactionsSummary = REACTION_KEYS.filter((k) => {
    const map: Record<ReactionType, number> = {
      like: post.likeCount,
      love: post.loveCount,
      haha: post.hahaCount,
      wow: post.wowCount,
      sad: post.sadCount,
      angry: post.angryCount,
    };
    return map[k] > 0;
  }).slice(0, 3);

  const currentMeta = myReaction ? REACTION_META[myReaction] : null;

  return (
    <article className="bg-white border border-slate-200 rounded-xl overflow-visible">
      {/* Header */}
      <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId)}
            className="shrink-0 cursor-pointer"
          >
            <Avatar src={post.authorAvatar} name={post.authorName} size="md" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenProfile(post.authorId)}
                className="text-[15px] font-semibold text-slate-900 hover:underline truncate cursor-pointer"
              >
                {post.authorName}
              </button>
              {post.authorVerified && (
                <BadgeCheck className="w-4 h-4 text-[#1877F2] shrink-0" aria-label="Verified" />
              )}
              {post.sharedPostId && (
                <span className="text-xs text-slate-500">shared a post</span>
              )}
              {post.mediaType === 'live' && (
                <span className="text-xs text-rose-600 font-medium">
                  {isLiveActive ? 'is live now' : 'was live'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
              {post.isPinned && (
                <>
                  <span className="text-[#1877F2] font-medium">Pinned</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{formatRelativeTime(post.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{post.visibility === 'public' ? 'Public' : 'Only me'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => void adminTogglePinPost(post.id, !post.isPinned)}
              title={post.isPinned ? 'Unpin post' : 'Pin post'}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                post.isPinned
                  ? 'text-[#1877F2] bg-blue-50'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
          )}
          {canDeletePost && (
            <button
              type="button"
              onClick={() => void deletePost(post.id)}
              title="Delete post"
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body text */}
      {post.content && (
        <div className="px-5 pb-3 text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
          {post.content}
        </div>
      )}

      {/* Primary Media */}
      {post.mediaType === 'image' && isSafeMediaUrl(post.mediaUrl) && (
        <div className="bg-slate-100 border-y border-slate-100">
          <img
            src={post.mediaUrl}
            alt="Post photo"
            referrerPolicy="no-referrer"
            className="w-full max-h-[540px] object-contain mx-auto"
          />
        </div>
      )}

      {post.mediaType === 'video' && isSafeMediaUrl(post.mediaUrl) && (
        <div className="bg-black border-y border-slate-200">
          <video
            src={post.mediaUrl}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[540px] mx-auto"
          />
        </div>
      )}

      {post.mediaType === 'live' && post.liveStreamId && (
        <div className="mx-5 mb-3 p-5 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide">
              <Radio className={`w-4 h-4 ${isLiveActive ? 'text-rose-400' : 'text-slate-400'}`} />
              <span className={isLiveActive ? 'text-rose-400' : 'text-slate-300'}>
                {isLiveActive ? 'LIVE BROADCAST' : 'BROADCAST ENDED'}
              </span>
            </div>
            <p className="mt-1 text-base font-bold font-display">
              {post.content || `${post.authorName} Live Video`}
            </p>
          </div>
          {isLiveActive && (
            <button
              type="button"
              onClick={() => onWatchLive(post.liveStreamId)}
              className="px-4 py-2 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Watch Live
            </button>
          )}
        </div>
      )}

      {/* Shared Post Snapshot */}
      {post.sharedPostId && (
        <div className="mx-5 mb-3 border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
          <div className="p-4">
            <p className="text-sm font-semibold text-slate-900">
              {post.sharedAuthorName || 'Member'}
            </p>
            {post.sharedContent && (
              <p className="mt-1.5 text-sm text-slate-700 whitespace-pre-wrap break-words">
                {post.sharedContent}
              </p>
            )}
          </div>
          {post.sharedMediaType === 'image' && isSafeMediaUrl(post.sharedMediaUrl) && (
            <img
              src={post.sharedMediaUrl}
              alt="Shared photo"
              referrerPolicy="no-referrer"
              className="w-full max-h-[360px] object-contain bg-slate-100 border-t border-slate-200"
            />
          )}
          {post.sharedMediaType === 'video' && isSafeMediaUrl(post.sharedMediaUrl) && (
            <video
              src={post.sharedMediaUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[360px] bg-black border-t border-slate-200"
            />
          )}
        </div>
      )}

      {/* Stats Strip */}
      {(post.reactionCount > 0 || post.commentCount > 0 || post.shareCount > 0) && (
        <div className="px-5 py-2.5 flex items-center justify-between text-xs text-slate-500">
          <button
            type="button"
            onClick={() => void handleOpenReactionsList()}
            className="flex items-center gap-1.5 hover:underline cursor-pointer"
          >
            {activeReactionsSummary.length > 0 && (
              <span className="flex items-center">
                {activeReactionsSummary.map((r) => (
                  <span key={r} className="text-sm leading-none">
                    {REACTION_META[r].emoji}
                  </span>
                ))}
              </span>
            )}
            <span className="tabular-nums">
              {post.reactionCount > 0 ? `${post.reactionCount}` : ''}
            </span>
          </button>

          <div className="flex items-center gap-3 tabular-nums">
            {post.commentCount > 0 && (
              <button
                type="button"
                onClick={() => void handleToggleComments()}
                className="hover:underline cursor-pointer"
              >
                {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
              </button>
            )}
            {post.shareCount > 0 && (
              <span>
                {post.shareCount} {post.shareCount === 1 ? 'share' : 'shares'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Action Bar */}
      <div className="mx-5 border-t border-slate-100 py-1.5 grid grid-cols-3 gap-1 relative">
        <div
          className="relative"
          onMouseEnter={() => setShowPicker(true)}
          onMouseLeave={() => setShowPicker(false)}
        >
          {showPicker && (
            <div className="absolute bottom-full left-0 pb-2 z-20">
              <div className="bg-white border border-slate-200 rounded-full shadow-md px-2 py-1.5 flex items-center gap-1">
                {REACTION_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    title={REACTION_META[key].label}
                    onClick={() => void handleReact(key)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xl hover:scale-125 transition-transform cursor-pointer ${
                      myReaction === key ? 'bg-slate-100' : ''
                    }`}
                  >
                    {REACTION_META[key].emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleReact(myReaction || 'like')}
            className={`w-full py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap ${
              currentMeta ? currentMeta.colorClass : 'text-slate-600'
            }`}
          >
            {currentMeta ? (
              <span className="text-base leading-none">{currentMeta.emoji}</span>
            ) : (
              <ThumbsUp className="w-4 h-4 shrink-0" />
            )}
            <span>{currentMeta ? currentMeta.label : 'Like'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleToggleComments()}
          className="w-full py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span>Comment</span>
        </button>

        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="w-full py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Share2 className="w-4 h-4 shrink-0" />
          <span>Share</span>
        </button>
      </div>

      {shareFeedback && (
        <div className="px-5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border-t border-emerald-100">
          {shareFeedback}
        </div>
      )}

      {/* Comments Section */}
      {commentsOpen && (
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 space-y-3">
          <form onSubmit={(e) => void handleSubmitComment(e)} className="flex items-center gap-2.5">
            <Avatar src={currentUser.photoURL} name={currentUser.displayName} size="sm" />
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value.slice(0, MAX_COMMENT_LENGTH))}
              placeholder="Write a comment..."
              className="flex-1 bg-white border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1877F2]"
            />
            <button
              type="submit"
              disabled={sendingComment || !commentText.trim()}
              className="px-3.5 py-2 bg-[#1877F2] text-white text-xs font-semibold rounded-lg hover:bg-[#1565D8] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Post
            </button>
          </form>

          {loadingComments ? (
            <p className="text-xs text-slate-500">Loading comments...</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-slate-500">No comments yet. Start the conversation.</p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((comment) => {
                const canDeleteComment =
                  comment.authorId === currentUser.uid ||
                  post.authorId === currentUser.uid ||
                  isAdmin;
                return (
                  <div key={comment.id} className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(comment.authorId)}
                      className="shrink-0 cursor-pointer"
                    >
                      <Avatar src={comment.authorAvatar} name={comment.authorName} size="sm" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 inline-block max-w-full">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProfile(comment.authorId)}
                            className="text-xs font-semibold text-slate-900 hover:underline cursor-pointer"
                          >
                            {comment.authorName}
                          </button>
                          <span className="text-[11px] text-slate-400">
                            {formatRelativeTime(comment.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800 mt-0.5 break-words">{comment.text}</p>
                      </div>
                    </div>
                    {canDeleteComment && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteComment(comment.id)}
                        aria-label="Delete comment"
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Share Modal */}
      {shareOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-slate-900 font-display">Share Post</h3>
            <p className="text-xs text-slate-500 mt-1">
              Republish {post.authorName}&apos;s post to your own feed and profile.
            </p>
            <form onSubmit={(e) => void handleShareSubmit(e)} className="mt-4 space-y-4">
              <textarea
                value={shareCaption}
                onChange={(e) => setShareCaption(e.target.value.slice(0, MAX_POST_LENGTH))}
                rows={3}
                placeholder="Add your thoughts (optional)..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-[#1877F2]"
              />
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sharing}
                  className="px-4 py-2 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] disabled:opacity-50 cursor-pointer"
                >
                  {sharing ? 'Sharing...' : 'Share Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reactions Modal */}
      {reactionsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 font-display">Reactions</h3>
              <button
                type="button"
                onClick={() => setReactionsModalOpen(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="mt-3 max-h-72 overflow-y-auto space-y-2.5">
              {loadingReactions ? (
                <p className="text-xs text-slate-500">Loading reactions...</p>
              ) : reactionList.length === 0 ? (
                <p className="text-xs text-slate-500">No reactions yet.</p>
              ) : (
                reactionList.map((r) => (
                  <div key={r.userId} className="flex items-center justify-between text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setReactionsModalOpen(false);
                        onOpenProfile(r.userId);
                      }}
                      className="font-medium text-slate-900 hover:underline cursor-pointer"
                    >
                      {r.userName}
                    </button>
                    <span>
                      {REACTION_META[r.type]?.emoji} {REACTION_META[r.type]?.label}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
