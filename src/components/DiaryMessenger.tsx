import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Eye,
  ImagePlus,
  Lock,
  MessageCircle,
  Search,
  Send,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, uploadMediaFile } from '../firebase';
import { deleteDiaryMessage, sendDiaryMessage } from '../services/socialService';
import {
  formatRelativeTime,
  getDiaryThreadId,
  isSafeMediaUrl,
  MAX_DIARY_MESSAGE_LENGTH,
  type DiaryMessage,
  type DiaryThread,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface DiaryMessengerProps {
  profileUser: UserProfile;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  isCreator: boolean;
  accentColor: string;
  accentText: string;
  onOpenProfile: (uid: string) => void;
}

export function DiaryMessenger({
  profileUser,
  currentUser,
  allUsers,
  isCreator,
  accentColor,
  accentText,
  onOpenProfile,
}: DiaryMessengerProps) {
  const isOwnProfile = profileUser.uid === currentUser.uid;
  const [creatorMode, setCreatorMode] = useState<'direct' | 'inspect'>('direct');
  const [partnerFilter, setPartnerFilter] = useState('');

  // Own profile active partner uid (defaults to self for personal diary messaging)
  const [selectedPartnerUid, setSelectedPartnerUid] = useState<string>(profileUser.uid);

  // Threads for current user (when on own profile) or for target profileUser (when creator inspects)
  const [myThreads, setMyThreads] = useState<DiaryThread[]>([]);
  const [inspectedThreads, setInspectedThreads] = useState<DiaryThread[]>([]);
  const [selectedInspectThreadId, setSelectedInspectThreadId] = useState<string>('');

  // Active thread existence & messages
  const [directThreadExists, setDirectThreadExists] = useState(false);
  const [messages, setMessages] = useState<DiaryMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Reset selected target when switching profile
  useEffect(() => {
    setSelectedPartnerUid(profileUser.uid);
    setCreatorMode('direct');
    setSelectedInspectThreadId('');
    setDraftText('');
    setMediaType('none');
    setMediaUrl('');
    setError(null);
  }, [profileUser.uid]);

  // Subscribe to own profile threads when viewing own profile
  useEffect(() => {
    if (!isOwnProfile) {
      setMyThreads([]);
      return;
    }
    const q = query(
      collection(db, 'diaryThreads'),
      where('participantIds', 'array-contains', currentUser.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DiaryThread);
        list.sort((a, b) => {
          const tA = a.lastMessageAt ? a.lastMessageAt.toMillis() : 0;
          const tB = b.lastMessageAt ? b.lastMessageAt.toMillis() : 0;
          return tB - tA;
        });
        setMyThreads(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'diaryThreads')
    );
    return unsub;
  }, [isOwnProfile, currentUser.uid]);

  // Creator inspection: subscribe to all threads involving profileUser
  useEffect(() => {
    if (!isCreator || isOwnProfile) {
      setInspectedThreads([]);
      return;
    }
    const q = query(
      collection(db, 'diaryThreads'),
      where('participantIds', 'array-contains', profileUser.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DiaryThread);
        list.sort((a, b) => {
          const tA = a.lastMessageAt ? a.lastMessageAt.toMillis() : 0;
          const tB = b.lastMessageAt ? b.lastMessageAt.toMillis() : 0;
          return tB - tA;
        });
        setInspectedThreads(list);
        if (list.length > 0) {
          setSelectedInspectThreadId((prev) =>
            prev && list.some((t) => t.id === prev) ? prev : list[0].id
          );
        } else {
          setSelectedInspectThreadId('');
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'diaryThreads')
    );
    return unsub;
  }, [isCreator, isOwnProfile, profileUser.uid]);

  const activeThreadId = useMemo(() => {
    if (!isOwnProfile && isCreator && creatorMode === 'inspect') {
      return selectedInspectThreadId;
    }
    if (isOwnProfile) {
      return getDiaryThreadId(currentUser.uid, selectedPartnerUid || currentUser.uid);
    }
    return getDiaryThreadId(currentUser.uid, profileUser.uid);
  }, [
    isOwnProfile,
    isCreator,
    creatorMode,
    selectedInspectThreadId,
    currentUser.uid,
    selectedPartnerUid,
    profileUser.uid,
  ]);

  const knownThreadInList = useMemo(() => {
    if (!activeThreadId) return false;
    if (isOwnProfile) return myThreads.some((t) => t.id === activeThreadId);
    if (isCreator && creatorMode === 'inspect') {
      return inspectedThreads.some((t) => t.id === activeThreadId);
    }
    return false;
  }, [activeThreadId, isOwnProfile, myThreads, isCreator, creatorMode, inspectedThreads]);

  useEffect(() => {
    if (!activeThreadId || knownThreadInList || (!isOwnProfile && isCreator && creatorMode === 'inspect')) {
      setDirectThreadExists(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'diaryThreads', activeThreadId),
      (snap) => {
        setDirectThreadExists(snap.exists());
      },
      (err) =>
        handleFirestoreError(err, OperationType.GET, `diaryThreads/${activeThreadId}`)
    );
    return unsub;
  }, [activeThreadId, knownThreadInList, isOwnProfile, isCreator, creatorMode]);

  const activeThreadExists = knownThreadInList || directThreadExists;

  // Subscribe to messages inside activeThreadId only once the parent thread doc exists
  useEffect(() => {
    if (!activeThreadId || !activeThreadExists) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }
    setLoadingMessages(true);
    const q = query(
      collection(db, 'diaryThreads', activeThreadId, 'messages'),
      where('threadId', '==', activeThreadId),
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
        setMessages(list);
        setLoadingMessages(false);
      },
      (err) => {
        setLoadingMessages(false);
        handleFirestoreError(
          err,
          OperationType.LIST,
          `diaryThreads/${activeThreadId}/messages`
        );
      }
    );
    return unsub;
  }, [activeThreadId, activeThreadExists]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeThreadId]);

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    map.set(currentUser.uid, currentUser);
    map.set(profileUser.uid, profileUser);
    for (const u of allUsers) {
      map.set(u.uid, u);
    }
    return map;
  }, [allUsers, currentUser, profileUser]);

  const activePartner: UserProfile = useMemo(() => {
    if (!isOwnProfile) return profileUser;
    return userMap.get(selectedPartnerUid) || currentUser;
  }, [isOwnProfile, profileUser, selectedPartnerUid, userMap, currentUser]);

  const activeInspectThread = useMemo(
    () => inspectedThreads.find((t) => t.id === selectedInspectThreadId) || null,
    [inspectedThreads, selectedInspectThreadId]
  );

  const canSendInActiveView = useMemo(() => {
    if (isOwnProfile) return true;
    if (!isCreator || creatorMode === 'direct') return true;
    if (!activeInspectThread) return false;
    return activeInspectThread.participantIds.includes(currentUser.uid);
  }, [isOwnProfile, isCreator, creatorMode, activeInspectThread, currentUser.uid]);

  const mySelfThread = useMemo(
    () => myThreads.find((t) => t.userAId === currentUser.uid && t.userBId === currentUser.uid),
    [myThreads, currentUser.uid]
  );

  const myDirectThreads = useMemo(() => {
    const q = partnerFilter.trim().toLowerCase();
    return myThreads.filter((t) => {
      if (t.userAId === currentUser.uid && t.userBId === currentUser.uid) return false;
      const otherName =
        t.userAId === currentUser.uid ? t.userBName : t.userAName;
      return !q || otherName.toLowerCase().includes(q);
    });
  }, [myThreads, currentUser.uid, partnerFilter]);

  const otherUsersWithoutThread = useMemo(() => {
    const existingOtherIds = new Set(
      myThreads.map((t) => (t.userAId === currentUser.uid ? t.userBId : t.userAId))
    );
    const q = partnerFilter.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (u.uid === currentUser.uid || u.isSuspended) return false;
      if (existingOtherIds.has(u.uid)) return false;
      return !q || u.displayName.toLowerCase().includes(q);
    });
  }, [allUsers, myThreads, currentUser.uid, partnerFilter]);

  async function handleAttachFile(file: File | undefined, kind: 'image' | 'video') {
    if (!file) return;
    setError(null);
    setUploadingMedia(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name);
      setMediaType(uploaded.mediaType === 'video' || kind === 'video' ? 'video' : 'image');
      setMediaUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploadingMedia(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!canSendInActiveView) return;
    if (!draftText.trim() && mediaType === 'none') return;

    const targetRecipient =
      !isOwnProfile && isCreator && creatorMode === 'inspect' && activeInspectThread
        ? userMap.get(
            activeInspectThread.userAId === currentUser.uid
              ? activeInspectThread.userBId
              : activeInspectThread.userAId
          ) || profileUser
        : activePartner;

    setError(null);
    setSending(true);
    try {
      await sendDiaryMessage(currentUser, targetRecipient, {
        text: draftText,
        mediaType,
        mediaUrl,
      });
      setDraftText('');
      setMediaType('none');
      setMediaUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  function renderPartnerLabel(thread: DiaryThread, referenceUid: string) {
    if (thread.userAId === thread.userBId) {
      return {
        otherUid: thread.userAId,
        name: `${thread.userAName} (Personal Diary)`,
        avatar: thread.userAAvatar,
        isSelf: true,
      };
    }
    const isA = thread.userAId === referenceUid;
    return {
      otherUid: isA ? thread.userBId : thread.userAId,
      name: isA ? thread.userBName : thread.userAName,
      avatar: isA ? thread.userBAvatar : thread.userAAvatar,
      isSelf: false,
    };
  }

  const showSidebar = isOwnProfile || (isCreator && !isOwnProfile && creatorMode === 'inspect');

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Messenger Top Bar */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <MessageCircle className="w-5 h-5 shrink-0" style={{ color: accentColor }} />
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 font-display truncate">
              {isOwnProfile
                ? 'Diary Messenger'
                : isCreator && creatorMode === 'inspect'
                  ? `Private Messages on ${profileUser.displayName}'s Profile`
                  : `Message ${profileUser.displayName}`}
            </h2>
            <p className="text-xs text-slate-500">
              {isOwnProfile
                ? 'Message yourself freely in your personal diary or chat privately with any profile.'
                : isCreator && creatorMode === 'inspect'
                  ? 'Creator inspection view of private Messenger threads involving this profile.'
                  : 'Private end-to-profile Messenger conversation.'}
            </p>
          </div>
        </div>

        {!isOwnProfile && isCreator && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setCreatorMode('direct')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                creatorMode === 'direct'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Message {profileUser.displayName.split(' ')[0]}
            </button>
            <button
              type="button"
              onClick={() => setCreatorMode('inspect')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                creatorMode === 'inspect'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Inspect Private Chats ({inspectedThreads.length})</span>
            </button>
          </div>
        )}
      </div>

      {/* Messenger Split Body */}
      <div className={`grid ${showSidebar ? 'md:grid-cols-12' : 'grid-cols-1'} min-h-[480px]`}>
        {/* Left Thread / People Sidebar */}
        {showSidebar && (
          <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col max-h-[540px]">
            {isOwnProfile ? (
              <>
                <div className="p-3 border-b border-slate-100">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={partnerFilter}
                      onChange={(e) => setPartnerFilter(e.target.value)}
                      placeholder="Search people or chats..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-slate-100 rounded-lg text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#1877F2]"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {/* Pinned Self Diary Thread */}
                  <button
                    type="button"
                    onClick={() => setSelectedPartnerUid(currentUser.uid)}
                    className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      selectedPartnerUid === currentUser.uid
                        ? 'bg-slate-100'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <Avatar
                      src={currentUser.photoURL}
                      name={currentUser.displayName}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          My Personal Diary
                        </span>
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {mySelfThread?.lastMessageText || 'Write freely in your own profile'}
                      </p>
                    </div>
                  </button>

                  {/* Active Conversations */}
                  {myDirectThreads.map((thread) => {
                    const info = renderPartnerLabel(thread, currentUser.uid);
                    const isSelected = selectedPartnerUid === info.otherUid;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => setSelectedPartnerUid(info.otherUid)}
                        className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <Avatar src={info.avatar} name={info.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {info.name}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatRelativeTime(thread.lastMessageAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {thread.lastMessageSenderId === currentUser.uid ? 'You: ' : ''}
                            {thread.lastMessageText}
                          </p>
                        </div>
                      </button>
                    );
                  })}

                  {/* Start New Chat Directory */}
                  {otherUsersWithoutThread.length > 0 && (
                    <div className="px-3.5 py-2 bg-slate-50 text-[11px] font-semibold text-slate-500">
                      Message Other Profiles
                    </div>
                  )}
                  {otherUsersWithoutThread.slice(0, 20).map((u) => {
                    const isSelected = selectedPartnerUid === u.uid;
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => setSelectedPartnerUid(u.uid)}
                        className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-medium text-slate-900 truncate">
                              {u.displayName}
                            </span>
                            {u.isVerified && (
                              <BadgeCheck className="w-3 h-3 text-[#1877F2] shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            Start private message
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              /* Creator Inspection Thread List */
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {inspectedThreads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    {profileUser.displayName} has no private Diary Messages yet.
                  </div>
                ) : (
                  inspectedThreads.map((thread) => {
                    const info = renderPartnerLabel(thread, profileUser.uid);
                    const isSelected = selectedInspectThreadId === thread.id;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => setSelectedInspectThreadId(thread.id)}
                        className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <Avatar src={info.avatar} name={info.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {info.name}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                              {thread.messageCount} msgs
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {thread.lastMessageText}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}

        {/* Right Active Conversation Stream */}
        <div className={`${showSidebar ? 'md:col-span-8' : 'col-span-1'} flex flex-col max-h-[540px]`}>
          {/* Active Chat Header */}
          {(!isOwnProfile && isCreator && creatorMode === 'inspect' && !activeInspectThread) ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500">
              Select a conversation to inspect {profileUser.displayName}&apos;s private messages.
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/60">
                {!isOwnProfile && isCreator && creatorMode === 'inspect' && activeInspectThread ? (
                  (() => {
                    const info = renderPartnerLabel(activeInspectThread, profileUser.uid);
                    return (
                      <>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={info.avatar} name={info.name} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {profileUser.displayName} &amp; {info.name}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Creator inspection · {activeInspectThread.messageCount} messages
                            </p>
                          </div>
                        </div>
                        {!info.isSelf && (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(info.otherUid)}
                            className="text-xs font-medium text-[#1877F2] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <User className="w-3.5 h-3.5" />
                            <span>Open Profile</span>
                          </button>
                        )}
                      </>
                    );
                  })()
                ) : (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={activePartner.photoURL}
                        name={activePartner.displayName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {activePartner.uid === currentUser.uid
                              ? `${currentUser.displayName} (Personal Diary)`
                              : activePartner.displayName}
                          </span>
                          {activePartner.isVerified && (
                            <BadgeCheck className="w-3.5 h-3.5 text-[#1877F2] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {activePartner.uid === currentUser.uid
                            ? 'Only you & the platform creator can view this diary stream'
                            : 'Private Messenger chat'}
                        </p>
                      </div>
                    </div>
                    {activePartner.uid !== currentUser.uid && isOwnProfile && (
                      <button
                        type="button"
                        onClick={() => onOpenProfile(activePartner.uid)}
                        className="text-xs font-medium text-[#1877F2] hover:underline shrink-0 cursor-pointer"
                      >
                        Visit Profile
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Message List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-white">
                {loadingMessages ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Loading messages...
                  </p>
                ) : messages.length === 0 ? (
                  <div className="text-center py-12 px-4">
                    <p className="text-sm font-medium text-slate-700">
                      No messages yet
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {activePartner.uid === currentUser.uid && isOwnProfile
                        ? 'Send a diary note, photo, or video to message freely on your own profile.'
                        : `Say hello to ${activePartner.displayName} in private Messenger.`}
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderId === currentUser.uid;
                    const canDelete = isMine || isCreator;
                    return (
                      <div
                        key={msg.id}
                        className={`flex items-end gap-2 ${
                          isMine ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {!isMine && (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(msg.senderId)}
                            className="shrink-0 cursor-pointer"
                          >
                            <Avatar
                              src={msg.senderAvatar}
                              name={msg.senderName}
                              size="sm"
                            />
                          </button>
                        )}
                        <div
                          className={`max-w-[78%] space-y-1 ${
                            isMine ? 'items-end flex flex-col' : ''
                          }`}
                        >
                          {!isMine && (
                            <span className="text-[11px] font-medium text-slate-500 px-1">
                              {msg.senderName}
                            </span>
                          )}
                          <div
                            style={
                              isMine
                                ? { backgroundColor: accentColor, color: accentText }
                                : undefined
                            }
                            className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words ${
                              isMine
                                ? 'rounded-br-sm'
                                : 'bg-slate-100 text-slate-900 rounded-bl-sm'
                            }`}
                          >
                            {msg.mediaType === 'image' && isSafeMediaUrl(msg.mediaUrl) && (
                              <img
                                src={msg.mediaUrl}
                                alt="Message attachment"
                                referrerPolicy="no-referrer"
                                className="rounded-lg max-h-60 object-contain mb-2 bg-black/10"
                              />
                            )}
                            {msg.mediaType === 'video' && isSafeMediaUrl(msg.mediaUrl) && (
                              <video
                                src={msg.mediaUrl}
                                controls
                                className="rounded-lg max-h-60 w-full mb-2 bg-black"
                              />
                            )}
                            {msg.text && (
                              <p className="whitespace-pre-wrap">{msg.text}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 px-1 text-[10px] text-slate-400">
                            <span>{formatRelativeTime(msg.createdAt)}</span>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteDiaryMessage(msg.threadId, msg.id)
                                }
                                aria-label="Delete message"
                                className="hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Composer or Read-Only Inspection Notice */}
              {canSendInActiveView ? (
                <form
                  onSubmit={(e) => void handleSend(e)}
                  className="p-3 border-t border-slate-200 bg-slate-50/70 space-y-2"
                >
                  {mediaType !== 'none' && mediaUrl && (
                    <div className="relative inline-flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2">
                      {mediaType === 'image' ? (
                        <img
                          src={mediaUrl}
                          alt="Attachment preview"
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 object-cover rounded"
                        />
                      ) : (
                        <span className="text-xs font-medium text-slate-700 px-2">
                          Video attached
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMediaType('none');
                          setMediaUrl('');
                        }}
                        aria-label="Remove attachment"
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {error && <p className="text-xs text-rose-600">{error}</p>}

                  <div className="flex items-center gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) =>
                        void handleAttachFile(e.target.files?.[0], 'image')
                      }
                    />
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      className="hidden"
                      onChange={(e) =>
                        void handleAttachFile(e.target.files?.[0], 'video')
                      }
                    />
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => imageInputRef.current?.click()}
                      title="Attach photo"
                      aria-label="Attach photo"
                      className="p-2 text-slate-600 hover:bg-slate-200/70 rounded-lg shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      <ImagePlus className="w-4 h-4 text-emerald-600" />
                    </button>
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => videoInputRef.current?.click()}
                      title="Attach video"
                      aria-label="Attach video"
                      className="p-2 text-slate-600 hover:bg-slate-200/70 rounded-lg shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      <Video className="w-4 h-4 text-amber-600" />
                    </button>
                    <input
                      type="text"
                      value={draftText}
                      onChange={(e) =>
                        setDraftText(e.target.value.slice(0, MAX_DIARY_MESSAGE_LENGTH))
                      }
                      placeholder={
                        uploadingMedia
                          ? 'Uploading attachment...'
                          : activePartner.uid === currentUser.uid
                            ? 'Write a diary message on your profile...'
                            : `Message ${activePartner.displayName}...`
                      }
                      className="flex-1 bg-white border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1877F2]"
                    />
                    <button
                      type="submit"
                      disabled={
                        sending ||
                        uploadingMedia ||
                        (!draftText.trim() && mediaType === 'none')
                      }
                      style={{ backgroundColor: accentColor, color: accentText }}
                      className="px-4 py-2 text-xs font-semibold rounded-lg hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sending ? 'Sending' : 'Send'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-500 flex items-center gap-2">
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Creator inspection mode — viewing private conversation transcript.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
