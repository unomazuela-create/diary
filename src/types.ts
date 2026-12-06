import type { Timestamp } from 'firebase/firestore';

export const CREATOR_EMAIL = 'unomazuela@gmail.com';

export const MAX_DISPLAY_NAME_LENGTH = 80;
export const MAX_BIO_LENGTH = 300;
export const MAX_LOCATION_LENGTH = 80;
export const MAX_WORKPLACE_LENGTH = 80;
export const MAX_POST_LENGTH = 3000;
export const MAX_COMMENT_LENGTH = 1000;
export const MAX_LIVE_TITLE_LENGTH = 140;
export const MAX_LIVE_MESSAGE_LENGTH = 300;
export const MAX_ANNOUNCEMENT_LENGTH = 400;
export const MAX_PLATFORM_NAME_LENGTH = 60;
export const DEFAULT_CREATOR_DOMAIN = 'unomazuela.diary';
export const MAX_CREATOR_DOMAIN_LENGTH = 100;
export const MAX_DIARY_MESSAGE_LENGTH = 2000;

export function sanitizeCreatorDomain(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9.\-_]/g, '')
    .slice(0, MAX_CREATOR_DOMAIN_LENGTH);
}

export const DEFAULT_COVER_HORIZON = '/src/assets/images/default_cover_horizon_1796595484202.jpg';
export const DEFAULT_COVER_STUDIO = '/src/assets/images/default_cover_studio_1796595485980.jpg';
export const WELCOME_HERO_IMAGE = '/src/assets/images/welcome_hero_community_1796595484853.jpg';

export type UserRole = 'member' | 'moderator' | 'creator';
export type ReactionType = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry';
export type MediaType = 'none' | 'image' | 'video' | 'live';
export type PostVisibility = 'public' | 'only_me';
export type ProfileWidgetType = 'note' | 'links' | 'interests' | 'milestone' | 'stats';

export const DEFAULT_PROFILE_COLOR = '#1877F2';
export const MAX_PROFILE_WIDGETS = 6;
export const MAX_WIDGET_TITLE_LENGTH = 60;
export const MAX_WIDGET_BODY_LENGTH = 400;

export const PROFILE_COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: 'Cobalt Blue', hex: '#1877F2' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Crimson Rose', hex: '#E11D48' },
  { name: 'Warm Amber', hex: '#D97706' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Plum', hex: '#7C3AED' },
  { name: 'Charcoal', hex: '#1E293B' },
];

export function normalizeHexColor(value: string | undefined): string {
  if (value && /^#[0-9a-fA-F]{6}$/.test(value)) {
    return value;
  }
  return DEFAULT_PROFILE_COLOR;
}

export function getContrastTextColor(hex: string): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

export interface ProfileWidget {
  id: string;
  type: ProfileWidgetType;
  title: string;
  body: string;
  items: string[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  bio: string;
  location: string;
  workplace: string;
  photoURL: string;
  coverURL: string;
  role: UserRole;
  isVerified: boolean;
  isSuspended: boolean;
  followerCount: number;
  followingCount: number;
  friendCount: number;
  themeColor?: string;
  widgets?: ProfileWidget[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PlatformSettings {
  platformName: string;
  announcement: string;
  registrationOpen: boolean;
  allowMediaPosts: boolean;
  allowLiveStreaming: boolean;
  creatorDomain?: string;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorVerified: boolean;
  content: string;
  mediaType: MediaType;
  mediaUrl: string;
  liveStreamId: string;
  sharedPostId: string;
  sharedAuthorName: string;
  sharedContent: string;
  sharedMediaType: MediaType;
  sharedMediaUrl: string;
  visibility: PostVisibility;
  isPinned: boolean;
  reactionCount: number;
  likeCount: number;
  loveCount: number;
  hahaCount: number;
  wowCount: number;
  sadCount: number;
  angryCount: number;
  commentCount: number;
  shareCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PostReaction {
  postId: string;
  userId: string;
  userName: string;
  type: ReactionType;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: Timestamp | null;
}

export interface FollowRelation {
  id: string;
  followerId: string;
  followingId: string;
  followerName: string;
  followerAvatar: string;
  followingName: string;
  followingAvatar: string;
  createdAt: Timestamp | null;
}

export interface FriendshipRelation {
  id: string;
  userIds: [string, string];
  requesterId: string;
  recipientId: string;
  requesterName: string;
  requesterAvatar: string;
  recipientName: string;
  recipientAvatar: string;
  status: 'pending' | 'accepted';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LiveStreamItem {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  title: string;
  status: 'live' | 'ended';
  viewerCount: number;
  vodUrl: string;
  postId: string;
  startedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LiveMessageItem {
  id: string;
  streamId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  createdAt: Timestamp | null;
}

export const REACTION_META: Record<
  ReactionType,
  { label: string; emoji: string; colorClass: string }
> = {
  like: { label: 'Like', emoji: '👍', colorClass: 'text-[#1877F2]' },
  love: { label: 'Love', emoji: '❤️', colorClass: 'text-rose-600' },
  haha: { label: 'Haha', emoji: '😂', colorClass: 'text-amber-600' },
  wow: { label: 'Wow', emoji: '😮', colorClass: 'text-amber-600' },
  sad: { label: 'Sad', emoji: '😢', colorClass: 'text-sky-600' },
  angry: { label: 'Angry', emoji: '😡', colorClass: 'text-orange-700' },
};

export function isSafeMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/api/media/') || url.startsWith('/src/assets/')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatRelativeTime(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  const date = ts.toDate();
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export interface DiaryThread {
  id: string;
  participantIds: [string, string];
  userAId: string;
  userAName: string;
  userAAvatar: string;
  userBId: string;
  userBName: string;
  userBAvatar: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  messageCount: number;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DiaryMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  mediaType: 'none' | 'image' | 'video';
  mediaUrl: string;
  createdAt: Timestamp | null;
}

export function getDiaryThreadId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function getFriendshipDocId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}
