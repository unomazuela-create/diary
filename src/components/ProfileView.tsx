import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Briefcase,
  Camera,
  Check,
  Edit3,
  ExternalLink,
  Globe,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Palette,
  Pencil,
  Plus,
  Quote,
  Radio,
  Sparkles,
  StickyNote,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { uploadMediaFile } from '../firebase';
import {
  acceptFriendRequest,
  fetchUserFollowers,
  fetchUserFollowing,
  removeFriendship,
  sendFriendRequest,
  toggleFollowUser,
  updateMyProfile,
  updateProfileThemeColor,
  updateProfileWidgets,
} from '../services/socialService';
import {
  CREATOR_EMAIL,
  DEFAULT_COVER_HORIZON,
  DEFAULT_COVER_STUDIO,
  DEFAULT_CREATOR_DOMAIN,
  getContrastTextColor,
  isSafeMediaUrl,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_PROFILE_WIDGETS,
  MAX_WIDGET_BODY_LENGTH,
  MAX_WIDGET_TITLE_LENGTH,
  MAX_WORKPLACE_LENGTH,
  normalizeHexColor,
  PROFILE_COLOR_PRESETS,
  type FollowRelation,
  type FriendshipRelation,
  type LiveStreamItem,
  type PlatformSettings,
  type PostItem,
  type ProfileWidget,
  type ProfileWidgetType,
  type ReactionType,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';
import { DiaryMessenger } from './DiaryMessenger';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { UserSearchBox } from './UserSearchBox';

interface ProfileViewProps {
  profileUser: UserProfile;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  posts: PostItem[];
  liveStreams: LiveStreamItem[];
  myReactions: Record<string, ReactionType>;
  isFollowing: boolean;
  friendship: FriendshipRelation | null;
  isAdmin: boolean;
  isCreator: boolean;
  settings: PlatformSettings;
  onOpenProfile: (uid: string) => void;
  onGoLive: () => void;
  onWatchLive: (streamId: string) => void;
  onSignOut: () => void;
}

type ProfileTab = 'posts' | 'messages' | 'videos' | 'photos' | 'private' | 'followers' | 'friends';

const WIDGET_TYPE_OPTIONS: { type: ProfileWidgetType; label: string; description: string }[] = [
  { type: 'note', label: 'Pinned Note', description: 'Share an intro, status, or announcement.' },
  { type: 'links', label: 'Links & Socials', description: 'Showcase your website or social profiles.' },
  { type: 'interests', label: 'Interests & Topics', description: 'List hobbies, skills, or favorite topics.' },
  { type: 'milestone', label: 'Highlight Milestone', description: 'Feature a quote, achievement, or story.' },
  { type: 'stats', label: 'Activity Snapshot', description: 'Display live post, media, and network counts.' },
];

export function ProfileView({
  profileUser,
  currentUser,
  allUsers,
  posts,
  liveStreams,
  myReactions,
  isFollowing,
  friendship,
  isAdmin,
  isCreator,
  settings,
  onOpenProfile,
  onGoLive,
  onWatchLive,
  onSignOut,
}: ProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>('posts');
  const [editOpen, setEditOpen] = useState(false);
  const [colorModalOpen, setColorModalOpen] = useState(false);
  const [widgetModalOpen, setWidgetModalOpen] = useState(false);

  const [followersList, setFollowersList] = useState<FollowRelation[]>([]);
  const [followingList, setFollowingList] = useState<FollowRelation[]>([]);
  const [busyAction, setBusyAction] = useState(false);

  // Edit profile state
  const [editName, setEditName] = useState(profileUser.displayName);
  const [editBio, setEditBio] = useState(profileUser.bio);
  const [editLocation, setEditLocation] = useState(profileUser.location);
  const [editWorkplace, setEditWorkplace] = useState(profileUser.workplace);
  const [editPhoto, setEditPhoto] = useState(profileUser.photoURL);
  const [editCover, setEditCover] = useState(profileUser.coverURL);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Theme color state
  const accentColor = normalizeHexColor(profileUser.themeColor);
  const accentText = getContrastTextColor(accentColor);
  const [pickerColor, setPickerColor] = useState(accentColor);
  const [savingColor, setSavingColor] = useState(false);

  // Widget builder state
  const profileWidgets = profileUser.widgets || [];
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null);
  const [widgetType, setWidgetType] = useState<ProfileWidgetType>('note');
  const [widgetTitle, setWidgetTitle] = useState('');
  const [widgetBody, setWidgetBody] = useState('');
  const [widgetItemsText, setWidgetItemsText] = useState('');
  const [linkRows, setLinkRows] = useState<{ label: string; url: string }[]>([
    { label: '', url: '' },
  ]);
  const [savingWidget, setSavingWidget] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const isOwnProfile = profileUser.uid === currentUser.uid;
  const userPosts = posts.filter((p) => p.authorId === profileUser.uid);
  const privatePosts = userPosts.filter((p) => p.visibility === 'only_me');
  const photoPosts = userPosts.filter((p) => p.mediaType === 'image' && p.mediaUrl);
  const videoPosts = userPosts.filter((p) => p.mediaType === 'video' && p.mediaUrl);
  const activeStream = liveStreams.find(
    (s) => s.hostId === profileUser.uid && s.status === 'live'
  );
  const creatorDomain = settings.creatorDomain || DEFAULT_CREATOR_DOMAIN;

  useEffect(() => {
    setEditName(profileUser.displayName);
    setEditBio(profileUser.bio);
    setEditLocation(profileUser.location);
    setEditWorkplace(profileUser.workplace);
    setEditPhoto(profileUser.photoURL);
    setEditCover(profileUser.coverURL);
    setPickerColor(normalizeHexColor(profileUser.themeColor));
  }, [profileUser]);

  useEffect(() => {
    setTab('posts');
  }, [profileUser.uid]);

  useEffect(() => {
    if (tab !== 'followers') return;
    let active = true;
    void (async () => {
      const [flwrs, flwng] = await Promise.all([
        fetchUserFollowers(profileUser.uid),
        fetchUserFollowing(profileUser.uid),
      ]);
      if (active) {
        setFollowersList(flwrs as FollowRelation[]);
        setFollowingList(flwng as FollowRelation[]);
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, profileUser.uid]);

  async function handleFollowToggle() {
    setBusyAction(true);
    try {
      await toggleFollowUser(currentUser, profileUser, isFollowing);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleFriendAction() {
    setBusyAction(true);
    try {
      if (!friendship) {
        await sendFriendRequest(currentUser, profileUser);
      } else if (
        friendship.status === 'pending' &&
        friendship.recipientId === currentUser.uid
      ) {
        await acceptFriendRequest(
          friendship.id,
          friendship.requesterId,
          friendship.recipientId
        );
      } else {
        await removeFriendship(
          friendship.id,
          friendship.requesterId,
          friendship.recipientId,
          friendship.status === 'accepted'
        );
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleUploadProfileMedia(
    file: File | undefined,
    target: 'avatar' | 'cover'
  ) {
    if (!file) return;
    setUploadingImage(true);
    try {
      const res = await uploadMediaFile(file, file.name);
      if (target === 'avatar') setEditPhoto(res.url);
      else setEditCover(res.url);
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateMyProfile(currentUser.uid, {
        displayName: editName,
        bio: editBio,
        location: editLocation,
        workplace: editWorkplace,
        photoURL: editPhoto,
        coverURL: editCover,
      });
      setEditOpen(false);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveColor(e: React.FormEvent) {
    e.preventDefault();
    setSavingColor(true);
    try {
      await updateProfileThemeColor(currentUser.uid, pickerColor);
      setColorModalOpen(false);
    } finally {
      setSavingColor(false);
    }
  }

  function openAddWidgetModal() {
    setEditingWidgetId(null);
    setWidgetType('note');
    setWidgetTitle('Pinned Note');
    setWidgetBody('');
    setWidgetItemsText('');
    setLinkRows([{ label: '', url: '' }]);
    setWidgetModalOpen(true);
  }

  function openEditWidgetModal(widget: ProfileWidget) {
    setEditingWidgetId(widget.id);
    setWidgetType(widget.type);
    setWidgetTitle(widget.title);
    setWidgetBody(widget.body);
    if (widget.type === 'interests') {
      setWidgetItemsText(widget.items.join(', '));
    } else if (widget.type === 'links') {
      const parsed = widget.items.map((entry) => {
        const [label, ...rest] = entry.split('|');
        const url = rest.join('|');
        return url ? { label, url } : { label: entry, url: entry };
      });
      setLinkRows(parsed.length > 0 ? parsed : [{ label: '', url: '' }]);
    }
    setWidgetModalOpen(true);
  }

  async function handleSaveWidget(e: React.FormEvent) {
    e.preventDefault();
    setSavingWidget(true);
    try {
      let items: string[] = [];
      if (widgetType === 'interests') {
        items = widgetItemsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 10);
      } else if (widgetType === 'links') {
        items = linkRows
          .map((row) => {
            const cleanUrl = row.url.trim();
            if (!cleanUrl) return '';
            const prefixed =
              cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')
                ? cleanUrl
                : `https://${cleanUrl}`;
            if (!isSafeMediaUrl(prefixed)) return '';
            const cleanLabel = row.label.trim() || prefixed.replace(/^https?:\/\//, '');
            return `${cleanLabel}|${prefixed}`;
          })
          .filter(Boolean)
          .slice(0, 6);
      }

      const nextWidget: ProfileWidget = {
        id: editingWidgetId || `wgt_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        type: widgetType,
        title: widgetTitle.trim().slice(0, MAX_WIDGET_TITLE_LENGTH) || 'Profile Widget',
        body: widgetBody.trim().slice(0, MAX_WIDGET_BODY_LENGTH),
        items,
      };

      const updated = editingWidgetId
        ? profileWidgets.map((w) => (w.id === editingWidgetId ? nextWidget : w))
        : [...profileWidgets, nextWidget].slice(0, MAX_PROFILE_WIDGETS);

      await updateProfileWidgets(currentUser.uid, updated);
      setWidgetModalOpen(false);
    } finally {
      setSavingWidget(false);
    }
  }

  async function handleDeleteWidget(widgetId: string) {
    const updated = profileWidgets.filter((w) => w.id !== widgetId);
    await updateProfileWidgets(currentUser.uid, updated);
  }

  const coverUrl = isSafeMediaUrl(profileUser.coverURL)
    ? profileUser.coverURL
    : DEFAULT_COVER_HORIZON;

  const activeLiveIds = new Set(
    liveStreams.filter((s) => s.status === 'live').map((s) => s.id)
  );

  const roleLabel =
    profileUser.role === 'creator'
      ? 'Platform Creator'
      : profileUser.role === 'moderator'
        ? 'Moderator'
        : 'Member';

  return (
    <div className="space-y-6">
      {/* Search Users Bar sitting right on the Profile */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 font-display">
            Browse Profiles
          </p>
          <p className="text-xs text-slate-500">
            Search any member freely to visit their profile, follow, or add as a friend.
          </p>
        </div>
        <UserSearchBox
          users={allUsers}
          onSelectUser={onOpenProfile}
          placeholder="Search user profiles..."
          className="w-full sm:w-72"
        />
      </div>

      {/* Profile Header Card */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          className="h-52 sm:h-72 relative"
          style={{ backgroundColor: accentColor }}
        >
          <img
            src={coverUrl}
            alt={`${profileUser.displayName}'s cover`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-x-0 top-0 h-1.5"
            style={{ backgroundColor: accentColor }}
          />
          {activeStream && (
            <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-center justify-between gap-4 text-white">
              <div className="flex items-center gap-2.5">
                <Radio className="w-4 h-4 text-rose-400" />
                <span className="text-sm font-semibold">
                  Live now: {activeStream.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onWatchLive(activeStream.id)}
                className="px-4 py-1.5 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 whitespace-nowrap cursor-pointer"
              >
                Watch Live
              </button>
            </div>
          )}
        </div>

        <div className="px-6 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="flex items-end gap-3">
                <div
                  className="p-1 bg-white rounded-full w-fit border-2 shrink-0"
                  style={{ borderColor: accentColor }}
                >
                  <Avatar src={profileUser.photoURL} name={profileUser.displayName} size="xl" />
                </div>
                {isOwnProfile && (settings.allowLiveStreaming || isAdmin) && (
                  <button
                    type="button"
                    onClick={onGoLive}
                    style={{ backgroundColor: accentColor, color: accentText }}
                    className="mb-1 px-4 py-2 text-sm font-semibold rounded-lg hover:opacity-90 transition-opacity flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Radio className="w-4 h-4 shrink-0" />
                    <span>Go Live</span>
                  </button>
                )}
              </div>
              <div className="pb-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl font-bold text-slate-900 font-display">
                    {profileUser.displayName}
                  </h1>
                  {profileUser.isVerified && (
                    <BadgeCheck
                      className="w-5 h-5 shrink-0"
                      style={{ color: accentColor }}
                    />
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{roleLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-medium text-slate-700">
                    {profileUser.friendCount} {profileUser.friendCount === 1 ? 'friend' : 'friends'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-medium text-slate-700">
                    {profileUser.followerCount}{' '}
                    {profileUser.followerCount === 1 ? 'follower' : 'followers'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {profileUser.followingCount} following
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setTab('messages')}
                    style={
                      tab === 'messages'
                        ? { backgroundColor: accentColor, color: accentText }
                        : undefined
                    }
                    className={`px-3.5 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      tab === 'messages'
                        ? 'hover:opacity-90'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Diary Messages</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorModalOpen(true)}
                    className="px-3.5 py-2 bg-slate-100 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-200 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: accentColor }}
                    />
                    <span>Profile Color</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className="px-3.5 py-2 bg-slate-100 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-200 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="px-3.5 py-2 border border-slate-200 bg-white text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Log Out</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleFriendAction()}
                    style={
                      !friendship
                        ? { backgroundColor: accentColor, color: accentText }
                        : undefined
                    }
                    className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      !friendship
                        ? 'hover:opacity-90'
                        : friendship.status === 'pending' &&
                            friendship.recipientId === currentUser.uid
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {!friendship ? (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Add Friend</span>
                      </>
                    ) : friendship.status === 'accepted' ? (
                      <>
                        <UserCheck className="w-4 h-4" />
                        <span>Friends</span>
                      </>
                    ) : friendship.recipientId === currentUser.uid ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Accept Request</span>
                      </>
                    ) : (
                      <>
                        <UserMinus className="w-4 h-4" />
                        <span>Cancel Request</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleFollowToggle()}
                    style={
                      !isFollowing
                        ? { borderColor: accentColor, color: accentColor }
                        : undefined
                    }
                    className={`px-4 py-2 text-sm font-semibold rounded-lg border transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      isFollowing
                        ? 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span>{isFollowing ? 'Following' : 'Follow'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('messages')}
                    className="px-4 py-2 bg-slate-100 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-200 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Message</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {(profileUser.bio ||
            profileUser.workplace ||
            profileUser.location ||
            profileUser.role === 'creator') && (
            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
              {profileUser.bio && (
                <p className="text-sm text-slate-700 leading-relaxed max-w-2xl">
                  {profileUser.bio}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-500">
                {profileUser.role === 'creator' && (
                  <span className="flex items-center gap-1.5 font-medium text-slate-700">
                    <Globe className="w-3.5 h-3.5" style={{ color: accentColor }} />
                    <span>Creator Domain: {creatorDomain}</span>
                    {isCreator && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 font-normal">{CREATOR_EMAIL}</span>
                      </>
                    )}
                  </span>
                )}
                {profileUser.workplace && (
                  <span className="flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>{profileUser.workplace}</span>
                  </span>
                )}
                {profileUser.location && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{profileUser.location}</span>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Profile Navigation Tabs */}
          <div className="mt-5 pt-2 border-t border-slate-100 flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['posts', 'Posts'],
                ['messages', 'Diary Messages'],
                ['videos', 'Live & Videos'],
                ['photos', 'Photos'],
                ...((isOwnProfile || isCreator)
                  ? ([['private', `Private Media (${privatePosts.length})`]] as [ProfileTab, string][])
                  : []),
                ['followers', 'Followers'],
                ['friends', 'Directory'],
              ] as [ProfileTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                style={
                  tab === key
                    ? { backgroundColor: accentColor, color: accentText }
                    : undefined
                }
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === key ? 'font-semibold' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Profile Widgets Section */}
      {(profileWidgets.length > 0 || isOwnProfile) && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <h2 className="text-base font-bold text-slate-900 font-display">
                Profile Widgets
              </h2>
            </div>

            {isOwnProfile && profileWidgets.length < MAX_PROFILE_WIDGETS && (
              <button
                type="button"
                onClick={openAddWidgetModal}
                style={{ backgroundColor: accentColor, color: accentText }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg hover:opacity-90 transition-opacity flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Widget</span>
              </button>
            )}
          </div>

          {profileWidgets.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Customize your profile with widgets
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Add a pinned note, social links, interests, milestone highlight, or activity snapshot.
              </p>
              <button
                type="button"
                onClick={openAddWidgetModal}
                style={{ backgroundColor: accentColor, color: accentText }}
                className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg hover:opacity-90 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Your First Widget</span>
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {profileWidgets.map((widget) => (
                <div
                  key={widget.id}
                  className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between bg-slate-50/40"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {widget.type === 'note' && (
                          <StickyNote className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                        )}
                        {widget.type === 'links' && (
                          <Link2 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                        )}
                        {widget.type === 'interests' && (
                          <Sparkles className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                        )}
                        {widget.type === 'milestone' && (
                          <Quote className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                        )}
                        {widget.type === 'stats' && (
                          <LayoutGrid className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                        )}
                        <h3 className="text-sm font-bold text-slate-900 font-display truncate">
                          {widget.title}
                        </h3>
                      </div>

                      {isOwnProfile && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditWidgetModal(widget)}
                            aria-label="Edit widget"
                            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteWidget(widget.id)}
                            aria-label="Remove widget"
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {widget.body && (
                      <p className="mt-2.5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                        {widget.body}
                      </p>
                    )}

                    {widget.type === 'interests' && widget.items.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-700">
                        {widget.items.map((item, idx) => (
                          <span key={`${widget.id}_${idx}`} className="inline-flex items-center gap-2">
                            {idx > 0 && <span className="text-slate-300" aria-hidden="true">·</span>}
                            <span className="font-medium">{item}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {widget.type === 'links' && widget.items.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        {widget.items.map((entry, idx) => {
                          const [label, ...rest] = entry.split('|');
                          const url = rest.join('|') || entry;
                          if (!isSafeMediaUrl(url)) return null;
                          return (
                            <a
                              key={`${widget.id}_lnk_${idx}`}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: accentColor }}
                              className="flex items-center justify-between gap-2 text-xs font-medium hover:underline py-1"
                            >
                              <span className="truncate">{label || url}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {widget.type === 'stats' && (
                      <div className="mt-3 grid grid-cols-4 gap-2 pt-2 border-t border-slate-200/80 text-center">
                        <div>
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            {userPosts.length}
                          </p>
                          <p className="text-[11px] text-slate-500">Posts</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            {photoPosts.length}
                          </p>
                          <p className="text-[11px] text-slate-500">Photos</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            {videoPosts.length}
                          </p>
                          <p className="text-[11px] text-slate-500">Videos</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            {profileUser.followerCount}
                          </p>
                          <p className="text-[11px] text-slate-500">Followers</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab Content */}
      {tab === 'posts' && (
        <div className="space-y-5">
          {isOwnProfile && (
            <PostComposer
              currentUser={currentUser}
              settings={settings}
              isAdmin={isAdmin}
              onGoLive={onGoLive}
              onOpenProfile={onOpenProfile}
            />
          )}
          {userPosts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-medium text-slate-700">No posts yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Photos, videos, and live broadcasts shared by {profileUser.displayName} appear here.
              </p>
            </div>
          ) : (
            userPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                isAdmin={isAdmin}
                myReaction={myReactions[post.id] || null}
                isLiveActive={Boolean(
                  post.liveStreamId && activeLiveIds.has(post.liveStreamId)
                )}
                onOpenProfile={onOpenProfile}
                onWatchLive={onWatchLive}
              />
            ))
          )}
        </div>
      )}

      {tab === 'messages' && (
        <DiaryMessenger
          profileUser={profileUser}
          currentUser={currentUser}
          allUsers={allUsers}
          isCreator={isCreator}
          accentColor={accentColor}
          accentText={accentText}
          onOpenProfile={onOpenProfile}
        />
      )}

      {tab === 'videos' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900 font-display">
            Live &amp; Recorded Videos
          </h2>
          {videoPosts.length === 0 && !activeStream ? (
            <p className="text-sm text-slate-500">No videos or saved live replays yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {videoPosts.map((vp) => (
                <div key={vp.id} className="border border-slate-200 rounded-xl overflow-hidden">
                  <video
                    src={vp.mediaUrl}
                    controls
                    preload="metadata"
                    className="w-full h-52 bg-black object-contain"
                  />
                  {(vp.content || vp.visibility === 'only_me') && (
                    <div className="p-3 space-y-1">
                      {vp.visibility === 'only_me' && (
                        <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          <span>Private (Only me)</span>
                        </p>
                      )}
                      {vp.content && (
                        <p className="text-sm text-slate-800 line-clamp-2">{vp.content}</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'photos' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 font-display mb-4">Photos</h2>
          {photoPosts.length === 0 ? (
            <p className="text-sm text-slate-500">No photos shared yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {photoPosts.map((pp) => (
                <div
                  key={pp.id}
                  className="aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-200 relative"
                >
                  <img
                    src={pp.mediaUrl}
                    alt={pp.content || 'User photo'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {pp.visibility === 'only_me' && (
                    <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/80 to-transparent text-white text-[11px] font-medium flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Private</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'private' && (isOwnProfile || isCreator) && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <Lock className="w-4 h-4" style={{ color: accentColor }} />
                <span>
                  {isOwnProfile
                    ? 'My Private Posts, Photos & Videos'
                    : `Creator Inspection: ${profileUser.displayName}'s Private Media & Posts`}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isOwnProfile
                  ? 'Posts set to Only me are private to you and inspectable by the platform creator.'
                  : 'Visible to the creator even when uploaded with Only me privacy.'}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-600 tabular-nums shrink-0">
              {privatePosts.length} {privatePosts.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {privatePosts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No private photos, videos, or posts
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Any photo, video, or post uploaded as Only me by {profileUser.displayName} appears here.
              </p>
            </div>
          ) : (
            privatePosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                isAdmin={isAdmin}
                myReaction={myReactions[post.id] || null}
                isLiveActive={Boolean(
                  post.liveStreamId && activeLiveIds.has(post.liveStreamId)
                )}
                onOpenProfile={onOpenProfile}
                onWatchLive={onWatchLive}
              />
            ))
          )}
        </div>
      )}

      {tab === 'followers' && (
        <div className="grid sm:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-bold text-slate-900 font-display mb-3">
              Followers ({followersList.length})
            </h2>
            {followersList.length === 0 ? (
              <p className="text-sm text-slate-500">No followers yet.</p>
            ) : (
              <div className="space-y-3">
                {followersList.map((f) => (
                  <button
                    key={f.followerId}
                    type="button"
                    onClick={() => onOpenProfile(f.followerId)}
                    className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <Avatar src={f.followerAvatar} name={f.followerName} size="sm" />
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {f.followerName}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-bold text-slate-900 font-display mb-3">
              Following ({followingList.length})
            </h2>
            {followingList.length === 0 ? (
              <p className="text-sm text-slate-500">Not following anyone yet.</p>
            ) : (
              <div className="space-y-3">
                {followingList.map((f) => (
                  <button
                    key={f.followingId}
                    type="button"
                    onClick={() => onOpenProfile(f.followingId)}
                    className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <Avatar src={f.followingAvatar} name={f.followingName} size="sm" />
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {f.followingName}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'friends' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 font-display mb-4 flex items-center gap-2">
            <Users className="w-4 h-4" style={{ color: accentColor }} />
            <span>Community Profiles</span>
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {allUsers
              .filter((u) => u.uid !== profileUser.uid && !u.isSuspended)
              .slice(0, 12)
              .map((u) => (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => onOpenProfile(u.uid)}
                  className="flex items-center gap-3 p-3 border border-slate-200 rounded-xl hover:bg-slate-50 text-left cursor-pointer"
                >
                  <Avatar src={u.photoURL} name={u.displayName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {u.displayName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {u.followerCount} followers · {u.friendCount} friends
                    </p>
                  </div>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Profile Color Picker Modal */}
      {colorModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center gap-2">
              <Palette className="w-5 h-5" style={{ color: pickerColor }} />
              <h2 className="text-lg font-bold text-slate-900 font-display">
                Customize Profile Color
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Choose an accent color for your profile frame, buttons, tabs, and widgets.
            </p>

            <form onSubmit={(e) => void handleSaveColor(e)} className="mt-5 space-y-5">
              <div className="grid grid-cols-4 gap-2.5">
                {PROFILE_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setPickerColor(preset.hex)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      pickerColor.toLowerCase() === preset.hex.toLowerCase()
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="block w-full h-7 rounded-md"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span className="block mt-1.5 text-[11px] font-medium text-slate-700 truncate">
                      {preset.name}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-4 p-3 border border-slate-200 rounded-xl bg-slate-50">
                <label className="text-xs font-semibold text-slate-700">
                  Custom Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={pickerColor}
                    onChange={(e) => setPickerColor(e.target.value)}
                    className="w-9 h-9 rounded border border-slate-200 cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={pickerColor}
                    onChange={(e) => setPickerColor(e.target.value)}
                    pattern="^#[0-9a-fA-F]{6}$"
                    maxLength={7}
                    className="w-24 font-mono text-xs border border-slate-200 bg-white rounded-lg px-2.5 py-2 text-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setColorModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingColor}
                  style={{
                    backgroundColor: normalizeHexColor(pickerColor),
                    color: getContrastTextColor(pickerColor),
                  }}
                  className="px-5 py-2 text-sm font-semibold rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingColor ? 'Saving...' : 'Apply Color'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Widget Modal */}
      {widgetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-slate-900 font-display">
              {editingWidgetId ? 'Edit Profile Widget' : 'Add Profile Widget'}
            </h2>

            <form onSubmit={(e) => void handleSaveWidget(e)} className="mt-4 space-y-4">
              {!editingWidgetId && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Widget Type
                  </label>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {WIDGET_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => {
                          setWidgetType(opt.type);
                          setWidgetTitle(opt.label);
                        }}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          widgetType === opt.type
                            ? 'border-[#1877F2] bg-blue-50/60'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900">{opt.label}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{opt.description}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Widget Title
                </label>
                <input
                  type="text"
                  required
                  value={widgetTitle}
                  onChange={(e) => setWidgetTitle(e.target.value.slice(0, MAX_WIDGET_TITLE_LENGTH))}
                  className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                />
              </div>

              {(widgetType === 'note' || widgetType === 'milestone' || widgetType === 'stats') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {widgetType === 'stats' ? 'Subtitle (Optional)' : 'Content'}
                  </label>
                  <textarea
                    rows={3}
                    required={widgetType === 'note' || widgetType === 'milestone'}
                    value={widgetBody}
                    onChange={(e) =>
                      setWidgetBody(e.target.value.slice(0, MAX_WIDGET_BODY_LENGTH))
                    }
                    placeholder={
                      widgetType === 'milestone'
                        ? 'Share a milestone, quote, or story...'
                        : 'Write something for visitors on your profile...'
                    }
                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                  />
                </div>
              )}

              {widgetType === 'interests' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Topics (comma-separated, up to 10)
                  </label>
                  <input
                    type="text"
                    required
                    value={widgetItemsText}
                    onChange={(e) => setWidgetItemsText(e.target.value)}
                    placeholder="Photography, Live Streaming, Design, Travel"
                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                  />
                </div>
              )}

              {widgetType === 'links' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Links (up to 6)
                    </label>
                    {linkRows.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setLinkRows((prev) => [...prev, { label: '', url: '' }])}
                        className="text-xs font-semibold text-[#1877F2] hover:underline cursor-pointer"
                      >
                        + Add link row
                      </button>
                    )}
                  </div>
                  {linkRows.map((row, index) => (
                    <div key={index} className="grid grid-cols-5 gap-2">
                      <input
                        type="text"
                        placeholder="Label (e.g. Portfolio)"
                        value={row.label}
                        onChange={(e) =>
                          setLinkRows((prev) =>
                            prev.map((r, i) => (i === index ? { ...r, label: e.target.value } : r))
                          )
                        }
                        className="col-span-2 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="https://example.com"
                        value={row.url}
                        onChange={(e) =>
                          setLinkRows((prev) =>
                            prev.map((r, i) => (i === index ? { ...r, url: e.target.value } : r))
                          )
                        }
                        className="col-span-3 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setWidgetModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingWidget || !widgetTitle.trim()}
                  style={{ backgroundColor: accentColor, color: accentText }}
                  className="px-5 py-2 text-sm font-semibold rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingWidget ? 'Saving...' : 'Save Widget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-slate-900 font-display">Edit Profile</h2>
            <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value.slice(0, MAX_DISPLAY_NAME_LENGTH))}
                  className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value.slice(0, MAX_BIO_LENGTH))}
                  className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Workplace / Role
                  </label>
                  <input
                    type="text"
                    value={editWorkplace}
                    onChange={(e) =>
                      setEditWorkplace(e.target.value.slice(0, MAX_WORKPLACE_LENGTH))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={editLocation}
                    onChange={(e) =>
                      setEditLocation(e.target.value.slice(0, MAX_LOCATION_LENGTH))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1877F2]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Profile Photo
                  </label>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadProfileMedia(e.target.files?.[0], 'avatar')}
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => avatarInputRef.current?.click()}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Upload Avatar</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cover Photo
                  </label>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadProfileMedia(e.target.files?.[0], 'cover')}
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => coverInputRef.current?.click()}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Upload Cover</span>
                  </button>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">
                  Or choose a curated cover theme
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Coastal Twilight', url: DEFAULT_COVER_HORIZON },
                    { label: 'Sunlit Studio', url: DEFAULT_COVER_STUDIO },
                  ].map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setEditCover(preset.url)}
                      className={`rounded-lg overflow-hidden border text-left cursor-pointer ${
                        editCover === preset.url
                          ? 'border-[#1877F2] ring-2 ring-[#1877F2]/30'
                          : 'border-slate-200'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="w-full h-14 object-cover"
                      />
                      <span className="block px-2 py-1 text-[11px] font-medium text-slate-700">
                        {preset.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile || uploadingImage || !editName.trim()}
                  style={{ backgroundColor: accentColor, color: accentText }}
                  className="px-5 py-2 text-sm font-semibold rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
