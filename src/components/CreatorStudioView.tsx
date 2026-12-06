import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  Globe,
  Lock,
  MessageCircle,
  Pin,
  Radio,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  adminSetUserModerator,
  adminTogglePinPost,
  adminToggleUserSuspend,
  adminToggleUserVerify,
  deleteDiaryMessage,
  deletePost,
  endLiveStream,
  updatePlatformSettings,
} from '../services/socialService';
import {
  CREATOR_EMAIL,
  DEFAULT_CREATOR_DOMAIN,
  formatRelativeTime,
  isSafeMediaUrl,
  MAX_ANNOUNCEMENT_LENGTH,
  MAX_CREATOR_DOMAIN_LENGTH,
  MAX_PLATFORM_NAME_LENGTH,
  sanitizeCreatorDomain,
  type DiaryMessage,
  type DiaryThread,
  type LiveStreamItem,
  type PlatformSettings,
  type PostItem,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface CreatorStudioViewProps {
  currentUser: UserProfile;
  currentEmail: string;
  settings: PlatformSettings;
  allUsers: UserProfile[];
  posts: PostItem[];
  liveStreams: LiveStreamItem[];
  onOpenProfile: (uid: string) => void;
}

export function CreatorStudioView({
  currentUser,
  currentEmail,
  settings,
  allUsers,
  posts,
  liveStreams,
  onOpenProfile,
}: CreatorStudioViewProps) {
  const [platformName, setPlatformName] = useState(settings.platformName);
  const [announcement, setAnnouncement] = useState(settings.announcement);
  const [creatorDomain, setCreatorDomain] = useState(
    settings.creatorDomain || DEFAULT_CREATOR_DOMAIN
  );
  const [registrationOpen, setRegistrationOpen] = useState(settings.registrationOpen);
  const [allowMediaPosts, setAllowMediaPosts] = useState(settings.allowMediaPosts);
  const [allowLiveStreaming, setAllowLiveStreaming] = useState(settings.allowLiveStreaming);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [postScopeFilter, setPostScopeFilter] = useState<'all' | 'private'>('all');

  const [allThreads, setAllThreads] = useState<DiaryThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string>('');
  const [threadMessages, setThreadMessages] = useState<DiaryMessage[]>([]);

  const isTrueCreator = currentEmail.toLowerCase() === CREATOR_EMAIL.toLowerCase();
  const creatorProfile = allUsers.find((u) => u.role === 'creator') || currentUser;

  useEffect(() => {
    setPlatformName(settings.platformName);
    setAnnouncement(settings.announcement);
    setCreatorDomain(settings.creatorDomain || DEFAULT_CREATOR_DOMAIN);
    setRegistrationOpen(settings.registrationOpen);
    setAllowMediaPosts(settings.allowMediaPosts);
    setAllowLiveStreaming(settings.allowLiveStreaming);
  }, [settings]);

  // Creator-only private message threads oversight
  useEffect(() => {
    if (!isTrueCreator) return;
    const q = query(collection(db, 'diaryThreads'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DiaryThread);
        list.sort((a, b) => {
          const tA = a.lastMessageAt ? a.lastMessageAt.toMillis() : 0;
          const tB = b.lastMessageAt ? b.lastMessageAt.toMillis() : 0;
          return tB - tA;
        });
        setAllThreads(list);
        if (list.length > 0) {
          setSelectedThreadId((prev) =>
            prev && list.some((t) => t.id === prev) ? prev : list[0].id
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'diaryThreads')
    );
    return unsub;
  }, [isTrueCreator]);

  // Creator-only selected private thread transcript
  useEffect(() => {
    if (!isTrueCreator || !selectedThreadId) {
      setThreadMessages([]);
      return;
    }
    const q = query(
      collection(db, 'diaryThreads', selectedThreadId, 'messages'),
      where('threadId', '==', selectedThreadId),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DiaryMessage);
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tA - tB;
        });
        setThreadMessages(list);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `diaryThreads/${selectedThreadId}/messages`
        )
    );
    return unsub;
  }, [isTrueCreator, selectedThreadId]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSavedNotice(false);
    try {
      await updatePlatformSettings(currentUser.uid, {
        platformName,
        announcement,
        creatorDomain: sanitizeCreatorDomain(creatorDomain) || DEFAULT_CREATOR_DOMAIN,
        registrationOpen,
        allowMediaPosts,
        allowLiveStreaming,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSavingSettings(false);
    }
  }

  function handleCopyDomainLink() {
    const clean = sanitizeCreatorDomain(creatorDomain) || DEFAULT_CREATOR_DOMAIN;
    const url = `${window.location.origin}/?domain=${encodeURIComponent(clean)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedDomain(true);
    setTimeout(() => setCopiedDomain(false), 2500);
  }

  const activeLives = liveStreams.filter((s) => s.status === 'live');
  const filteredMembers = allUsers.filter((u) =>
    u.displayName.toLowerCase().includes(memberSearch.trim().toLowerCase())
  );
  const filteredPosts =
    postScopeFilter === 'private'
      ? posts.filter((p) => p.visibility === 'only_me')
      : posts;
  const selectedThread = allThreads.find((t) => t.id === selectedThreadId) || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1877F2]">
            <Crown className="w-4 h-4" />
            <span>{isTrueCreator ? 'Creator Control Center' : 'Moderator Console'}</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 font-display">
            Platform Governance &amp; Moderation
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Control registration access, media and live streaming permissions, user roles, and feed moderation.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4 text-center border border-slate-200 rounded-xl px-5 py-3 bg-slate-50">
          <div>
            <p className="text-lg font-bold text-slate-900 tabular-nums">{allUsers.length}</p>
            <p className="text-[11px] text-slate-500">Members</p>
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900 tabular-nums">{posts.length}</p>
            <p className="text-[11px] text-slate-500">Posts</p>
          </div>
          <div>
            <p className="text-lg font-bold text-rose-600 tabular-nums">{activeLives.length}</p>
            <p className="text-[11px] text-slate-500">Live Now</p>
          </div>
        </div>
      </div>

      {/* Global Platform Switches */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 font-display">
          Platform Controls
        </h2>
        <form onSubmit={(e) => void handleSaveSettings(e)} className="mt-4 space-y-5">
          {/* Creator Personal Domain & Google Account */}
          <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#1877F2]" />
                <span className="text-sm font-semibold text-slate-900">
                  Creator Personal Domain
                </span>
              </div>
              <span className="text-xs text-slate-600">
                Personal Google Account: <strong className="font-semibold text-slate-900">{CREATOR_EMAIL}</strong>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={creatorDomain}
                onChange={(e) =>
                  setCreatorDomain(e.target.value.slice(0, MAX_CREATOR_DOMAIN_LENGTH))
                }
                placeholder="unomazuela.diary"
                className="flex-1 bg-white border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
              />
              <button
                type="button"
                onClick={handleCopyDomainLink}
                className="px-3.5 py-2 border border-slate-200 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedDomain ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied Domain URL</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Domain Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenProfile(creatorProfile.uid)}
                className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Creator Domain</span>
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Platform Name
              </label>
              <input
                type="text"
                value={platformName}
                onChange={(e) =>
                  setPlatformName(e.target.value.slice(0, MAX_PLATFORM_NAME_LENGTH))
                }
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Creator Broadcast Announcement (Shown on Feed)
              </label>
              <input
                type="text"
                value={announcement}
                onChange={(e) =>
                  setAnnouncement(e.target.value.slice(0, MAX_ANNOUNCEMENT_LENGTH))
                }
                placeholder="Optional announcement for all members..."
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 pt-2">
            <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={registrationOpen}
                onChange={(e) => setRegistrationOpen(e.target.checked)}
                className="mt-0.5 accent-[#1877F2]"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900">Open Google Registration</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Allow new users to register with their Google account.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={allowMediaPosts}
                onChange={(e) => setAllowMediaPosts(e.target.checked)}
                className="mt-0.5 accent-[#1877F2]"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900">Photo &amp; Video Uploads</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Allow members to attach photos and videos to posts.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={allowLiveStreaming}
                onChange={(e) => setAllowLiveStreaming(e.target.checked)}
                className="mt-0.5 accent-[#1877F2]"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900">Live Video Streaming</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Allow members to broadcast live video to their profiles.
                </p>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3">
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                Platform settings updated
              </span>
            )}
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] disabled:opacity-50 cursor-pointer"
            >
              {savingSettings ? 'Saving...' : 'Save Platform Controls'}
            </button>
          </div>
        </form>
      </section>

      {/* Active Live Broadcasts Control */}
      {activeLives.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
            <Radio className="w-4 h-4 text-rose-600" />
            <span>Active Live Broadcasts ({activeLives.length})</span>
          </h2>
          <div className="mt-4 space-y-3">
            {activeLives.map((stream) => (
              <div
                key={stream.id}
                className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={stream.hostAvatar} name={stream.hostName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {stream.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {stream.hostName} · {stream.viewerCount} viewers
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void endLiveStream(stream.id, stream.postId, '')}
                  className="px-3.5 py-1.5 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 whitespace-nowrap cursor-pointer"
                >
                  End Stream
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Member Management */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 font-display">
            Member Governance ({allUsers.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Filter members..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1877F2]"
            />
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {filteredMembers.map((member) => {
            const isTargetCreator = member.role === 'creator';
            const isSelf = member.uid === currentUser.uid;
            return (
              <div
                key={member.uid}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(member.uid)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <Avatar src={member.photoURL} name={member.displayName} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {member.displayName}
                      </span>
                      {member.isVerified && (
                        <BadgeCheck className="w-4 h-4 text-[#1877F2] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {member.role} · {member.followerCount} followers ·{' '}
                      {member.isSuspended ? 'Suspended' : 'Active'}
                    </p>
                  </div>
                </button>

                {!isTargetCreator && !isSelf && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void adminToggleUserVerify(member.uid, !member.isVerified)
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        member.isVerified
                          ? 'border-blue-200 bg-blue-50 text-[#1877F2]'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <BadgeCheck className="w-3.5 h-3.5" />
                      <span>{member.isVerified ? 'Verified' : 'Verify'}</span>
                    </button>

                    {isTrueCreator && (
                      <button
                        type="button"
                        onClick={() =>
                          void adminSetUserModerator(
                            currentUser.uid,
                            member.uid,
                            member.role !== 'moderator'
                          )
                        }
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          member.role === 'moderator'
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>
                          {member.role === 'moderator' ? 'Revoke Mod' : 'Make Mod'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        void adminToggleUserSuspend(member.uid, !member.isSuspended)
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        member.isSuspended
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-rose-200 text-rose-700 hover:bg-rose-50'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{member.isSuspended ? 'Reinstate' : 'Suspend'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Private Messages Oversight (Creator Only) */}
      {isTrueCreator && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-[#1877F2]" />
                <span>Private Diary Messages Oversight ({allThreads.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect private Messenger conversations across any user profile.
              </p>
            </div>
          </div>

          {allThreads.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No private profile messages recorded yet.
            </div>
          ) : (
            <div className="grid md:grid-cols-12 min-h-[340px]">
              <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {allThreads.map((t) => {
                  const isSelfThread = t.userAId === t.userBId;
                  const label = isSelfThread
                    ? `${t.userAName} (Personal Diary)`
                    : `${t.userAName} ↔ ${t.userBName}`;
                  const isSelected = t.id === selectedThreadId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedThreadId(t.id)}
                      className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {label}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {t.messageCount} msgs
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {t.lastMessageText}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="md:col-span-7 flex flex-col max-h-[420px]">
                {selectedThread ? (
                  <>
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                        <Eye className="w-3.5 h-3.5 text-[#1877F2]" />
                        <span>
                          {selectedThread.userAId === selectedThread.userBId
                            ? `${selectedThread.userAName} (Personal Diary)`
                            : `${selectedThread.userAName} & ${selectedThread.userBName}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(selectedThread.userAId)}
                          className="text-[#1877F2] hover:underline cursor-pointer"
                        >
                          {selectedThread.userAName.split(' ')[0]}&apos;s Profile
                        </button>
                        {selectedThread.userAId !== selectedThread.userBId && (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(selectedThread.userBId)}
                            className="text-[#1877F2] hover:underline cursor-pointer"
                          >
                            {selectedThread.userBName.split(' ')[0]}&apos;s Profile
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-3">
                      {threadMessages.map((msg) => (
                        <div key={msg.id} className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Avatar
                              src={msg.senderAvatar}
                              name={msg.senderName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-semibold text-slate-900">
                                  {msg.senderName}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {formatRelativeTime(msg.createdAt)}
                                </span>
                              </div>
                              {msg.mediaType === 'image' && isSafeMediaUrl(msg.mediaUrl) && (
                                <img
                                  src={msg.mediaUrl}
                                  alt="Message media"
                                  referrerPolicy="no-referrer"
                                  className="mt-1.5 rounded-lg max-h-40 object-contain border border-slate-200"
                                />
                              )}
                              {msg.mediaType === 'video' && isSafeMediaUrl(msg.mediaUrl) && (
                                <video
                                  src={msg.mediaUrl}
                                  controls
                                  className="mt-1.5 rounded-lg max-h-40 bg-black"
                                />
                              )}
                              {msg.text && (
                                <p className="text-sm text-slate-700 mt-0.5 break-words">
                                  {msg.text}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void deleteDiaryMessage(msg.threadId, msg.id)
                            }
                            aria-label="Delete message"
                            className="p-1 text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500">
                    Select a thread to view private messages.
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Post & Private Media Moderation */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 font-display">
            Feed &amp; Private Media Inspection
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPostScopeFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                postScopeFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({posts.length})
            </button>
            <button
              type="button"
              onClick={() => setPostScopeFilter('private')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1 cursor-pointer ${
                postScopeFilter === 'private'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Private Only ({posts.filter((p) => p.visibility === 'only_me').length})</span>
            </button>
          </div>
        </div>
        <div className="mt-4 divide-y divide-slate-100">
          {filteredPosts.slice(0, 25).map((p) => (
            <div
              key={p.id}
              className="py-3 flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(p.authorId)}
                    className="font-semibold text-slate-900 hover:underline cursor-pointer"
                  >
                    {p.authorName}
                  </button>
                  <span>·</span>
                  <span>{formatRelativeTime(p.createdAt)}</span>
                  <span>·</span>
                  <span>{p.mediaType}</span>
                  {p.visibility === 'only_me' && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-amber-700 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Private
                      </span>
                    </>
                  )}
                </div>
                <p className="text-sm text-slate-700 truncate mt-0.5">
                  {p.content || `[${p.mediaType} post]`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void adminTogglePinPost(p.id, !p.isPinned)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1 cursor-pointer ${
                    p.isPinned
                      ? 'border-blue-200 bg-blue-50 text-[#1877F2]'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>{p.isPinned ? 'Unpin' : 'Pin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void deletePost(p.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
