import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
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
  Check,
  Crown,
  Globe,
  LogOut,
  Megaphone,
  Radio,
  UserPlus,
  Users,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  acceptFriendRequest,
  sendFriendRequest,
  syncUserProfileOnSignIn,
  toggleFollowUser,
} from './services/socialService';
import {
  CREATOR_EMAIL,
  DEFAULT_CREATOR_DOMAIN,
  getFriendshipDocId,
  type FollowRelation,
  type FriendshipRelation,
  type LiveStreamItem,
  type PlatformSettings,
  type PostItem,
  type ReactionType,
  type UserProfile,
} from './types';
import { Avatar } from './components/Avatar';
import { CreatorStudioView } from './components/CreatorStudioView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FriendsDirectoryView } from './components/FriendsDirectoryView';
import { LiveBroadcastModal } from './components/LiveBroadcastModal';
import { LiveDirectoryView } from './components/LiveDirectoryView';
import { LiveWatchModal } from './components/LiveWatchModal';
import { PostCard } from './components/PostCard';
import { PostComposer } from './components/PostComposer';
import { ProfileView } from './components/ProfileView';
import { SignInScreen } from './components/SignInScreen';
import { TopBar, type NavTab } from './components/TopBar';

const DEFAULT_SETTINGS: PlatformSettings = {
  platformName: 'Diary',
  creatorDomain: DEFAULT_CREATOR_DOMAIN,
  announcement: '',
  registrationOpen: true,
  allowMediaPosts: true,
  allowLiveStreaming: true,
  updatedBy: '',
  updatedAt: null,
};

function SocialApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAdminGrant, setIsAdminGrant] = useState(false);

  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [publicPosts, setPublicPosts] = useState<PostItem[]>([]);
  const [myPrivatePosts, setMyPrivatePosts] = useState<PostItem[]>([]);
  const [creatorPrivatePosts, setCreatorPrivatePosts] = useState<PostItem[]>([]);
  const [myReactions, setMyReactions] = useState<Record<string, ReactionType>>({});
  const [myFollows, setMyFollows] = useState<FollowRelation[]>([]);
  const [friendships, setFriendships] = useState<FriendshipRelation[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStreamItem[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('feed');
  const [selectedProfileUid, setSelectedProfileUid] = useState<string>('');
  const [feedFilter, setFeedFilter] = useState<'all' | 'circle' | 'media'>('all');
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const [watchingStreamId, setWatchingStreamId] = useState<string | null>(null);
  const [justLoggedOut, setJustLoggedOut] = useState(false);
  const domainBootstrappedRef = useRef(false);

  const isCreatorEmail = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser?.email?.toLowerCase() === CREATOR_EMAIL.toLowerCase()
  );
  const isAdmin = isCreatorEmail || isAdminGrant;

  // Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      void (async () => {
        setFirebaseUser(user);
        setAuthError(null);
        if (!user) {
          setCurrentUser(null);
          setIsAdminGrant(false);
          setAuthReady(true);
          return;
        }
        try {
          const profile = await syncUserProfileOnSignIn(user);
          setJustLoggedOut(false);
          setCurrentUser(profile);
          setSelectedProfileUid((prev) => prev || profile.uid);
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Registration is currently closed or unavailable.';
          setAuthError(
            msg.includes('Missing or insufficient permissions')
              ? 'New registrations are currently locked by the platform creator.'
              : msg
          );
          await signOut(auth);
        } finally {
          setAuthReady(true);
        }
      })();
    });
    return unsub;
  }, []);

  const uid = firebaseUser?.uid || '';

  // Keep current user's profile synced in real time
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setCurrentUser(snap.data() as UserProfile);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
    );
    return unsub;
  }, [authReady, uid]);

  // Check admin grant doc
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'admins', uid),
      (snap) => {
        setIsAdminGrant(snap.exists());
      },
      () => {
        setIsAdminGrant(false);
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Global creator settings
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'app_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as PlatformSettings);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'app_settings/global')
    );
    return unsub;
  }, [authReady, uid]);

  // Users directory
  useEffect(() => {
    if (!authReady || !uid) return;
    const usersQuery = isAdmin
      ? query(collection(db, 'users'), limit(100))
      : query(collection(db, 'users'), where('isSuspended', '==', false), limit(80));
    const unsub = onSnapshot(
      usersQuery,
      (snap) => {
        setAllUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users')
    );
    return unsub;
  }, [authReady, uid, isAdmin]);

  // Public feed posts
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'posts'),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPublicPosts(snap.docs.map((d) => d.data() as PostItem));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'posts')
    );
    return unsub;
  }, [authReady, uid]);

  // Own private posts
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'posts'), where('authorId', '==', uid), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyPrivatePosts(snap.docs.map((d) => d.data() as PostItem));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'posts')
    );
    return unsub;
  }, [authReady, uid]);

  // Creator/admin inspection of private (only_me) posts, photos & videos
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) {
      setCreatorPrivatePosts([]);
      return;
    }
    const q = query(
      collection(db, 'posts'),
      where('visibility', '==', 'only_me'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCreatorPrivatePosts(snap.docs.map((d) => d.data() as PostItem));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'posts')
    );
    return unsub;
  }, [authReady, uid, isAdmin]);

  // Current user's reactions lookup
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'users', uid, 'my_reactions'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, ReactionType> = {};
        for (const d of snap.docs) {
          const data = d.data() as { postId: string; type: ReactionType };
          map[data.postId] = data.type;
        }
        setMyReactions(map);
      },
      (error) =>
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/my_reactions`)
    );
    return unsub;
  }, [authReady, uid]);

  // Current user's follows
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'follows'), where('followerId', '==', uid), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyFollows(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FollowRelation, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'follows')
    );
    return unsub;
  }, [authReady, uid]);

  // Current user's friendships
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'friendships'),
      where('userIds', 'array-contains', uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setFriendships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<FriendshipRelation, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'friendships')
    );
    return unsub;
  }, [authReady, uid]);

  // Active live streams
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'liveStreams'), where('status', '==', 'live'), limit(20));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLiveStreams(snap.docs.map((d) => d.data() as LiveStreamItem));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'liveStreams')
    );
    return unsub;
  }, [authReady, uid]);

  const allPosts = useMemo(() => {
    const merged = new Map<string, PostItem>();
    for (const p of publicPosts) merged.set(p.id, p);
    for (const p of myPrivatePosts) merged.set(p.id, p);
    for (const p of creatorPrivatePosts) merged.set(p.id, p);
    return Array.from(merged.values()).sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
      const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
      return tB - tA;
    });
  }, [publicPosts, myPrivatePosts, creatorPrivatePosts]);

  const creatorProfile = useMemo(
    () => allUsers.find((u) => u.role === 'creator') || null,
    [allUsers]
  );

  useEffect(() => {
    if (domainBootstrappedRef.current || allUsers.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const domainParam = (params.get('domain') || '').trim().toLowerCase();
    const creatorParam = params.get('creator');
    if (!domainParam && creatorParam !== '1') {
      domainBootstrappedRef.current = true;
      return;
    }
    const activeDomain = (
      settings.creatorDomain || DEFAULT_CREATOR_DOMAIN
    ).toLowerCase();
    const matchesDomain =
      creatorParam === '1' ||
      domainParam === activeDomain ||
      domainParam === DEFAULT_CREATOR_DOMAIN.toLowerCase();
    if (matchesDomain && creatorProfile) {
      domainBootstrappedRef.current = true;
      setSelectedProfileUid(creatorProfile.uid);
      setActiveTab('profile');
    }
  }, [allUsers.length, creatorProfile, settings.creatorDomain]);

  const followingIds = useMemo(
    () => new Set(myFollows.map((f) => f.followingId)),
    [myFollows]
  );

  const friendIds = useMemo(() => {
    const set = new Set<string>();
    for (const f of friendships) {
      if (f.status === 'accepted') {
        const other = f.requesterId === uid ? f.recipientId : f.requesterId;
        set.add(other);
      }
    }
    return set;
  }, [friendships, uid]);

  const pendingIncomingRequests = useMemo(
    () =>
      friendships.filter((f) => f.status === 'pending' && f.recipientId === uid),
    [friendships, uid]
  );

  const activeLiveIds = useMemo(
    () => new Set(liveStreams.filter((s) => s.status === 'live').map((s) => s.id)),
    [liveStreams]
  );

  const feedPosts = useMemo(() => {
    const visibleInFeed = allPosts.filter(
      (p) => p.visibility === 'public' || p.authorId === uid
    );
    if (feedFilter === 'circle') {
      return visibleInFeed.filter(
        (p) =>
          p.authorId === uid ||
          followingIds.has(p.authorId) ||
          friendIds.has(p.authorId)
      );
    }
    if (feedFilter === 'media') {
      return visibleInFeed.filter(
        (p) => p.mediaType === 'image' || p.mediaType === 'video' || p.mediaType === 'live'
      );
    }
    return visibleInFeed;
  }, [allPosts, feedFilter, uid, followingIds, friendIds]);

  const suggestedUsers = useMemo(
    () =>
      allUsers
        .filter((u) => u.uid !== uid && !u.isSuspended && !friendIds.has(u.uid))
        .slice(0, 5),
    [allUsers, uid, friendIds]
  );

  const selectedProfile = useMemo(
    () =>
      allUsers.find((u) => u.uid === selectedProfileUid) ||
      (selectedProfileUid === currentUser?.uid ? currentUser : null),
    [allUsers, selectedProfileUid, currentUser]
  );

  function openProfile(targetUid: string) {
    setSelectedProfileUid(targetUid);
    setActiveTab('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSignOut() {
    setJustLoggedOut(true);
    setActiveTab('feed');
    setSelectedProfileUid('');
    setAllUsers([]);
    setPublicPosts([]);
    setMyPrivatePosts([]);
    setCreatorPrivatePosts([]);
    setMyReactions({});
    setMyFollows([]);
    setFriendships([]);
    setLiveStreams([]);
    await signOut(auth);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading Diary...</div>
      </div>
    );
  }

  if (!firebaseUser || !currentUser) {
    return (
      <SignInScreen
        errorMessage={authError}
        justLoggedOut={justLoggedOut}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  if (currentUser.isSuspended && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-8 text-center">
          <h1 className="text-xl font-bold text-slate-900 font-display">
            Account Suspended
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Your account has been suspended by the platform creator. Please contact the creator if you believe this was a mistake.
          </p>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="mt-6 px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenMyProfile={() => openProfile(currentUser.uid)}
        onOpenProfile={openProfile}
        onGoLive={() => setGoLiveOpen(true)}
        onSignOut={() => void handleSignOut()}
        currentUser={currentUser}
        allUsers={allUsers}
        isAdmin={isAdmin}
        settings={settings}
        pendingRequestCount={pendingIncomingRequests.length}
      />

      <div className="max-w-[1380px] mx-auto px-4 lg:px-6 py-6">
        {activeTab === 'feed' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Rail */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-22 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <button
                  type="button"
                  onClick={() => openProfile(currentUser.uid)}
                  className="w-full flex items-center gap-3 text-left hover:bg-slate-50 p-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Avatar
                    src={currentUser.photoURL}
                    name={currentUser.displayName}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {currentUser.displayName}
                      </span>
                      {currentUser.isVerified && (
                        <BadgeCheck className="w-4 h-4 text-[#1877F2] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {currentUser.role === 'creator'
                        ? 'Platform Creator'
                        : currentUser.role === 'moderator'
                          ? 'Moderator'
                          : 'View profile'}
                    </p>
                  </div>
                </button>

                <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 text-center">
                  <div>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {currentUser.friendCount}
                    </p>
                    <p className="text-[11px] text-slate-500">Friends</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {currentUser.followerCount}
                    </p>
                    <p className="text-[11px] text-slate-500">Followers</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {currentUser.followingCount}
                    </p>
                    <p className="text-[11px] text-slate-500">Following</p>
                  </div>
                </div>
              </div>

              <nav className="bg-white border border-slate-200 rounded-xl p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('friends')}
                  className="w-full px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-[#1877F2]" />
                    <span>Friends &amp; People</span>
                  </span>
                  {pendingIncomingRequests.length > 0 && (
                    <span className="text-xs font-semibold text-[#1877F2] tabular-nums">
                      {pendingIncomingRequests.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('live')}
                  className="w-full px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Radio className="w-4 h-4 text-rose-600" />
                    <span>Live Video</span>
                  </span>
                  {liveStreams.length > 0 && (
                    <span className="text-xs font-semibold text-rose-600 tabular-nums">
                      {liveStreams.length}
                    </span>
                  )}
                </button>
                {creatorProfile && (
                  <button
                    type="button"
                    onClick={() => openProfile(creatorProfile.uid)}
                    className="w-full px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-[#1877F2] shrink-0" />
                    <span className="truncate">
                      {settings.creatorDomain || DEFAULT_CREATOR_DOMAIN}
                    </span>
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('creator')}
                    className="w-full px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Crown className="w-4 h-4 text-amber-600" />
                    <span>Creator Studio</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-slate-500" />
                  <span>Log Out</span>
                </button>
              </nav>
            </aside>

            {/* Main Feed Column */}
            <main className="lg:col-span-6 space-y-5">
              {settings.announcement && (
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-start gap-3">
                  <Megaphone className="w-5 h-5 text-[#1877F2] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-[#1877F2]">
                      Creator Announcement
                    </p>
                    <p className="text-sm text-slate-800 mt-0.5 leading-relaxed">
                      {settings.announcement}
                    </p>
                  </div>
                </div>
              )}

              {liveStreams.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-xs font-semibold text-slate-700">
                      Live Right Now
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('live')}
                      className="text-xs font-medium text-[#1877F2] hover:underline cursor-pointer"
                    >
                      See all
                    </button>
                  </div>
                  <div className="flex items-center gap-3 overflow-x-auto pb-1">
                    {liveStreams.map((stream) => (
                      <button
                        key={stream.id}
                        type="button"
                        onClick={() => setWatchingStreamId(stream.id)}
                        className="flex items-center gap-2.5 px-3 py-2 border border-rose-200 bg-rose-50/50 rounded-xl hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                      >
                        <Avatar
                          src={stream.hostAvatar}
                          name={stream.hostName}
                          size="sm"
                        />
                        <div className="text-left">
                          <p className="text-xs font-semibold text-slate-900 max-w-[140px] truncate">
                            {stream.hostName}
                          </p>
                          <p className="text-[11px] text-rose-600 font-medium">
                            Live · {stream.viewerCount} watching
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <PostComposer
                currentUser={currentUser}
                settings={settings}
                isAdmin={isAdmin}
                onGoLive={() => setGoLiveOpen(true)}
                onOpenProfile={openProfile}
              />

              {/* Segmented Feed Filter */}
              <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-fit">
                {(
                  [
                    ['all', 'All Posts'],
                    ['circle', 'Friends & Following'],
                    ['media', 'Photos & Videos'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFeedFilter(key)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      feedFilter === key
                        ? 'bg-[#1877F2] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {feedPosts.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <p className="text-base font-semibold text-slate-900 font-display">
                    No posts in this feed yet
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    Share a photo, video, or start a live broadcast to get the conversation going.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {feedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUser={currentUser}
                      isAdmin={isAdmin}
                      myReaction={myReactions[post.id] || null}
                      isLiveActive={Boolean(
                        post.liveStreamId && activeLiveIds.has(post.liveStreamId)
                      )}
                      onOpenProfile={openProfile}
                      onWatchLive={(sid) => setWatchingStreamId(sid)}
                    />
                  ))}
                </div>
              )}
            </main>

            {/* Right Rail */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-22 space-y-4">
              {pendingIncomingRequests.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-xs font-semibold text-slate-700">
                      Friend Requests
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('friends')}
                      className="text-xs font-medium text-[#1877F2] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-3">
                    {pendingIncomingRequests.slice(0, 3).map((req) => (
                      <div key={req.id} className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openProfile(req.requesterId)}
                          className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                        >
                          <Avatar
                            src={req.requesterAvatar}
                            name={req.requesterName}
                            size="sm"
                          />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {req.requesterName}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void acceptFriendRequest(
                              req.id,
                              req.requesterId,
                              req.recipientId
                            )
                          }
                          className="px-2.5 py-1 bg-[#1877F2] text-white text-xs font-semibold rounded-lg hover:bg-[#1565D8] flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Accept</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xs font-semibold text-slate-700">
                    People to Connect With
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('friends')}
                    className="text-xs font-medium text-[#1877F2] hover:underline cursor-pointer"
                  >
                    See all
                  </button>
                </div>

                {suggestedUsers.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Invite others to join using their Google account.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {suggestedUsers.map((person) => {
                      const fid = getFriendshipDocId(currentUser.uid, person.uid);
                      const rel = friendships.find((f) => f.id === fid);
                      const isFollowing = followingIds.has(person.uid);

                      return (
                        <div key={person.uid} className="space-y-2">
                          <button
                            type="button"
                            onClick={() => openProfile(person.uid)}
                            className="w-full flex items-center gap-2.5 text-left cursor-pointer"
                          >
                            <Avatar
                              src={person.photoURL}
                              name={person.displayName}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-semibold text-slate-900 truncate hover:underline">
                                  {person.displayName}
                                </span>
                                {person.isVerified && (
                                  <BadgeCheck className="w-3.5 h-3.5 text-[#1877F2] shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {person.followerCount} followers
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 pl-10">
                            {!rel && (
                              <button
                                type="button"
                                onClick={() => void sendFriendRequest(currentUser, person)}
                                className="px-2.5 py-1 bg-[#1877F2] text-white text-[11px] font-semibold rounded-md hover:bg-[#1565D8] flex items-center gap-1 cursor-pointer"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>Add Friend</span>
                              </button>
                            )}
                            {rel?.status === 'pending' && (
                              <span className="text-[11px] text-slate-500">Pending</span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void toggleFollowUser(currentUser, person, isFollowing)
                              }
                              className="px-2.5 py-1 border border-slate-200 text-slate-700 text-[11px] font-medium rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              {isFollowing ? 'Following' : 'Follow'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </aside>
          </div>
        )}

        {activeTab === 'live' && (
          <div className="max-w-4xl mx-auto">
            <LiveDirectoryView
              liveStreams={liveStreams}
              posts={allPosts}
              settings={settings}
              isAdmin={isAdmin}
              onGoLive={() => setGoLiveOpen(true)}
              onWatchLive={(sid) => setWatchingStreamId(sid)}
              onOpenProfile={openProfile}
            />
          </div>
        )}

        {activeTab === 'friends' && (
          <div className="max-w-4xl mx-auto">
            <FriendsDirectoryView
              currentUser={currentUser}
              allUsers={allUsers}
              friendships={friendships}
              followingIds={followingIds}
              onOpenProfile={openProfile}
            />
          </div>
        )}

        {activeTab === 'profile' && selectedProfile && (
          <div className="max-w-4xl mx-auto">
            <ProfileView
              profileUser={selectedProfile}
              currentUser={currentUser}
              allUsers={allUsers}
              posts={allPosts}
              liveStreams={liveStreams}
              myReactions={myReactions}
              isFollowing={followingIds.has(selectedProfile.uid)}
              friendship={
                friendships.find(
                  (f) => f.id === getFriendshipDocId(currentUser.uid, selectedProfile.uid)
                ) || null
              }
              isAdmin={isAdmin}
              isCreator={isCreatorEmail}
              settings={settings}
              onOpenProfile={openProfile}
              onGoLive={() => setGoLiveOpen(true)}
              onWatchLive={(sid) => setWatchingStreamId(sid)}
              onSignOut={() => void handleSignOut()}
            />
          </div>
        )}

        {activeTab === 'creator' && isAdmin && (
          <div className="max-w-5xl mx-auto">
            <CreatorStudioView
              currentUser={currentUser}
              currentEmail={firebaseUser.email || ''}
              settings={settings}
              allUsers={allUsers}
              posts={allPosts}
              liveStreams={liveStreams}
              onOpenProfile={openProfile}
            />
          </div>
        )}
      </div>

      {goLiveOpen && (
        <LiveBroadcastModal
          currentUser={currentUser}
          onClose={() => setGoLiveOpen(false)}
        />
      )}

      {watchingStreamId && (
        <LiveWatchModal
          streamId={watchingStreamId}
          currentUser={currentUser}
          onClose={() => setWatchingStreamId(null)}
          onOpenProfile={openProfile}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SocialApp />
    </ErrorBoundary>
  );
}
