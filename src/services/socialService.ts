import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CREATOR_EMAIL,
  DEFAULT_COVER_HORIZON,
  DEFAULT_CREATOR_DOMAIN,
  DEFAULT_PROFILE_COLOR,
  getDiaryThreadId,
  getFriendshipDocId,
  MAX_ANNOUNCEMENT_LENGTH,
  MAX_BIO_LENGTH,
  MAX_COMMENT_LENGTH,
  MAX_DIARY_MESSAGE_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_LIVE_MESSAGE_LENGTH,
  MAX_LIVE_TITLE_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_PLATFORM_NAME_LENGTH,
  MAX_POST_LENGTH,
  MAX_PROFILE_WIDGETS,
  MAX_WIDGET_BODY_LENGTH,
  MAX_WIDGET_TITLE_LENGTH,
  MAX_WORKPLACE_LENGTH,
  normalizeHexColor,
  sanitizeCreatorDomain,
  type MediaType,
  type PlatformSettings,
  type PostComment,
  type PostItem,
  type PostReaction,
  type PostVisibility,
  type ProfileWidget,
  type ReactionType,
  type UserProfile,
} from '../types';

function makeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

export async function syncUserProfileOnSignIn(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  const isCreatorEmail =
    user.emailVerified && user.email?.toLowerCase() === CREATOR_EMAIL.toLowerCase();

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!existingSnap.exists()) {
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Member')
      .trim()
      .slice(0, MAX_DISPLAY_NAME_LENGTH);
    const photoURL = (user.photoURL || '').slice(0, 500);

    try {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        bio: isCreatorEmail ? 'Creator and curator of Pulsebook.' : '',
        location: '',
        workplace: '',
        photoURL,
        coverURL: DEFAULT_COVER_HORIZON,
        role: isCreatorEmail ? 'creator' : 'member',
        isVerified: Boolean(isCreatorEmail),
        isSuspended: false,
        followerCount: 0,
        followingCount: 0,
        friendCount: 0,
        themeColor: DEFAULT_PROFILE_COLOR,
        widgets: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  }

  try {
    await setDoc(
      privateRef,
      {
        uid: user.uid,
        email: (user.email || '').slice(0, 200),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }

  if (isCreatorEmail) {
    const settingsRef = doc(db, 'app_settings', 'global');
    try {
      const settingsSnap = await getDoc(settingsRef);
      if (!settingsSnap.exists()) {
        await setDoc(settingsRef, {
          platformName: 'Diary',
          announcement: '',
          registrationOpen: true,
          allowMediaPosts: true,
          allowLiveStreaming: true,
          creatorDomain: DEFAULT_CREATOR_DOMAIN,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_settings/global');
    }
  }

  try {
    const fresh = await getDoc(userRef);
    return fresh.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }
}

export async function updateMyProfile(
  uid: string,
  updates: {
    displayName: string;
    bio: string;
    location: string;
    workplace: string;
    photoURL: string;
    coverURL: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const cleanName = updates.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  if (!cleanName) {
    throw new Error('Display name cannot be empty.');
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      bio: updates.bio.trim().slice(0, MAX_BIO_LENGTH),
      location: updates.location.trim().slice(0, MAX_LOCATION_LENGTH),
      workplace: updates.workplace.trim().slice(0, MAX_WORKPLACE_LENGTH),
      photoURL: updates.photoURL.trim().slice(0, 500),
      coverURL: updates.coverURL.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProfileThemeColor(
  uid: string,
  themeColor: string
): Promise<void> {
  const path = `users/${uid}`;
  const validHex = normalizeHexColor(themeColor);
  try {
    await updateDoc(doc(db, 'users', uid), {
      themeColor: validHex,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProfileWidgets(
  uid: string,
  widgets: ProfileWidget[]
): Promise<void> {
  const path = `users/${uid}`;
  const sanitized: ProfileWidget[] = widgets.slice(0, MAX_PROFILE_WIDGETS).map((w) => ({
    id: (w.id || makeId('wgt')).slice(0, 64),
    type: w.type,
    title: w.title.trim().slice(0, MAX_WIDGET_TITLE_LENGTH) || 'Profile Widget',
    body: w.body.trim().slice(0, MAX_WIDGET_BODY_LENGTH),
    items: (w.items || [])
      .map((item) => item.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 10),
  }));

  try {
    await updateDoc(doc(db, 'users', uid), {
      widgets: sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createPost(
  author: UserProfile,
  input: {
    content: string;
    mediaType: MediaType;
    mediaUrl: string;
    visibility: PostVisibility;
  }
): Promise<string> {
  const postId = makeId('post');
  const path = `posts/${postId}`;
  const cleanContent = input.content.trim().slice(0, MAX_POST_LENGTH);
  if (!cleanContent && input.mediaType === 'none') {
    throw new Error('Please add text, a photo, or a video to publish.');
  }

  try {
    await setDoc(doc(db, 'posts', postId), {
      id: postId,
      authorId: author.uid,
      authorName: author.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      authorAvatar: author.photoURL.slice(0, 500),
      authorVerified: author.isVerified,
      content: cleanContent,
      mediaType: input.mediaType,
      mediaUrl: input.mediaUrl.slice(0, 500),
      liveStreamId: '',
      sharedPostId: '',
      sharedAuthorName: '',
      sharedContent: '',
      sharedMediaType: 'none',
      sharedMediaUrl: '',
      visibility: input.visibility,
      isPinned: false,
      reactionCount: 0,
      likeCount: 0,
      loveCount: 0,
      hahaCount: 0,
      wowCount: 0,
      sadCount: 0,
      angryCount: 0,
      commentCount: 0,
      shareCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deletePost(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

const REACTION_FIELD_MAP: Record<ReactionType, string> = {
  like: 'likeCount',
  love: 'loveCount',
  haha: 'hahaCount',
  wow: 'wowCount',
  sad: 'sadCount',
  angry: 'angryCount',
};

export async function reactToPost(
  post: PostItem,
  user: UserProfile,
  previousReaction: ReactionType | null,
  nextReaction: ReactionType
): Promise<void> {
  const postRef = doc(db, 'posts', post.id);
  const reactionRef = doc(db, 'posts', post.id, 'reactions', user.uid);
  const myReactionRef = doc(db, 'users', user.uid, 'my_reactions', post.id);
  const batch = writeBatch(db);

  const isRemoving = previousReaction === nextReaction;
  const postUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (isRemoving && previousReaction) {
    postUpdates.reactionCount = increment(-1);
    postUpdates[REACTION_FIELD_MAP[previousReaction]] = increment(-1);
    batch.delete(reactionRef);
    batch.delete(myReactionRef);
  } else if (!previousReaction) {
    postUpdates.reactionCount = increment(1);
    postUpdates[REACTION_FIELD_MAP[nextReaction]] = increment(1);
    batch.set(reactionRef, {
      postId: post.id,
      userId: user.uid,
      userName: user.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      type: nextReaction,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(myReactionRef, {
      postId: post.id,
      type: nextReaction,
      updatedAt: serverTimestamp(),
    });
  } else {
    postUpdates[REACTION_FIELD_MAP[previousReaction]] = increment(-1);
    postUpdates[REACTION_FIELD_MAP[nextReaction]] = increment(1);
    batch.update(reactionRef, {
      type: nextReaction,
      userName: user.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      updatedAt: serverTimestamp(),
    });
    batch.set(myReactionRef, {
      postId: post.id,
      type: nextReaction,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(postRef, postUpdates);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/reactions/${user.uid}`);
  }
}

export async function fetchPostReactions(postId: string): Promise<PostReaction[]> {
  const path = `posts/${postId}/reactions`;
  try {
    const q = query(
      collection(db, 'posts', postId, 'reactions'),
      where('postId', '==', postId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PostReaction);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchPostComments(postId: string): Promise<PostComment[]> {
  const path = `posts/${postId}/comments`;
  try {
    const q = query(
      collection(db, 'posts', postId, 'comments'),
      where('postId', '==', postId),
      limit(50)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as PostComment);
    list.sort((a, b) => {
      const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
      const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
      return tA - tB;
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addComment(
  postId: string,
  author: UserProfile,
  text: string
): Promise<void> {
  const cleanText = text.trim().slice(0, MAX_COMMENT_LENGTH);
  if (!cleanText) return;
  const commentId = makeId('cmt');
  const batch = writeBatch(db);
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);
  const postRef = doc(db, 'posts', postId);

  batch.set(commentRef, {
    id: commentId,
    postId,
    authorId: author.uid,
    authorName: author.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
    authorAvatar: author.photoURL.slice(0, 500),
    text: cleanText,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, {
    commentCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function deleteComment(postId: string, commentId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'posts', postId, 'comments', commentId));
  batch.update(doc(db, 'posts', postId), {
    commentCount: increment(-1),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function sharePost(
  original: PostItem,
  sharer: UserProfile,
  caption: string
): Promise<string> {
  const newPostId = makeId('post');
  const batch = writeBatch(db);
  const newPostRef = doc(db, 'posts', newPostId);
  const origRef = doc(db, 'posts', original.id);

  const rootAuthorName = original.sharedPostId ? original.sharedAuthorName : original.authorName;
  const rootContent = original.sharedPostId ? original.sharedContent : original.content;
  const rootMediaType = original.sharedPostId ? original.sharedMediaType : original.mediaType;
  const rootMediaUrl = original.sharedPostId ? original.sharedMediaUrl : original.mediaUrl;
  const rootPostId = original.sharedPostId || original.id;

  batch.set(newPostRef, {
    id: newPostId,
    authorId: sharer.uid,
    authorName: sharer.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
    authorAvatar: sharer.photoURL.slice(0, 500),
    authorVerified: sharer.isVerified,
    content: caption.trim().slice(0, MAX_POST_LENGTH),
    mediaType: 'none',
    mediaUrl: '',
    liveStreamId: '',
    sharedPostId: rootPostId.slice(0, 128),
    sharedAuthorName: rootAuthorName.slice(0, MAX_DISPLAY_NAME_LENGTH),
    sharedContent: rootContent.slice(0, 1000),
    sharedMediaType: rootMediaType,
    sharedMediaUrl: rootMediaUrl.slice(0, 500),
    visibility: 'public',
    isPinned: false,
    reactionCount: 0,
    likeCount: 0,
    loveCount: 0,
    hahaCount: 0,
    wowCount: 0,
    sadCount: 0,
    angryCount: 0,
    commentCount: 0,
    shareCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(origRef, {
    shareCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return newPostId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${newPostId}`);
  }
}

export async function toggleFollowUser(
  follower: UserProfile,
  target: UserProfile,
  isCurrentlyFollowing: boolean
): Promise<void> {
  if (follower.uid === target.uid) return;
  const followId = `${follower.uid}_${target.uid}`;
  const followRef = doc(db, 'follows', followId);
  const followerRef = doc(db, 'users', follower.uid);
  const targetRef = doc(db, 'users', target.uid);
  const batch = writeBatch(db);

  if (isCurrentlyFollowing) {
    batch.delete(followRef);
    batch.update(followerRef, { followingCount: increment(-1), updatedAt: serverTimestamp() });
    batch.update(targetRef, { followerCount: increment(-1), updatedAt: serverTimestamp() });
  } else {
    batch.set(followRef, {
      followerId: follower.uid,
      followingId: target.uid,
      followerName: follower.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      followerAvatar: follower.photoURL.slice(0, 500),
      followingName: target.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      followingAvatar: target.photoURL.slice(0, 500),
      createdAt: serverTimestamp(),
    });
    batch.update(followerRef, { followingCount: increment(1), updatedAt: serverTimestamp() });
    batch.update(targetRef, { followerCount: increment(1), updatedAt: serverTimestamp() });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
  }
}

export async function sendFriendRequest(
  requester: UserProfile,
  recipient: UserProfile
): Promise<void> {
  if (requester.uid === recipient.uid) return;
  const fid = getFriendshipDocId(requester.uid, recipient.uid);
  const path = `friendships/${fid}`;
  const userIds =
    requester.uid < recipient.uid ? [requester.uid, recipient.uid] : [recipient.uid, requester.uid];

  try {
    await setDoc(doc(db, 'friendships', fid), {
      userIds,
      requesterId: requester.uid,
      recipientId: recipient.uid,
      requesterName: requester.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      requesterAvatar: requester.photoURL.slice(0, 500),
      recipientName: recipient.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      recipientAvatar: recipient.photoURL.slice(0, 500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(
  friendshipId: string,
  requesterId: string,
  recipientId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'friendships', friendshipId), {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', requesterId), {
    friendCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', recipientId), {
    friendCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendshipId}`);
  }
}

export async function removeFriendship(
  friendshipId: string,
  userA: string,
  userB: string,
  wasAccepted: boolean
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'friendships', friendshipId));
  if (wasAccepted) {
    batch.update(doc(db, 'users', userA), {
      friendCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', userB), {
      friendCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${friendshipId}`);
  }
}

export async function startLiveStream(
  host: UserProfile,
  title: string
): Promise<{ streamId: string; postId: string }> {
  const cleanTitle = title.trim().slice(0, MAX_LIVE_TITLE_LENGTH) || `${host.displayName} is live`;
  const streamId = makeId('live');
  const postId = makeId('post');
  const batch = writeBatch(db);

  batch.set(doc(db, 'liveStreams', streamId), {
    id: streamId,
    hostId: host.uid,
    hostName: host.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
    hostAvatar: host.photoURL.slice(0, 500),
    title: cleanTitle,
    status: 'live',
    viewerCount: 0,
    vodUrl: '',
    postId,
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'posts', postId), {
    id: postId,
    authorId: host.uid,
    authorName: host.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
    authorAvatar: host.photoURL.slice(0, 500),
    authorVerified: host.isVerified,
    content: cleanTitle,
    mediaType: 'live',
    mediaUrl: '',
    liveStreamId: streamId,
    sharedPostId: '',
    sharedAuthorName: '',
    sharedContent: '',
    sharedMediaType: 'none',
    sharedMediaUrl: '',
    visibility: 'public',
    isPinned: false,
    reactionCount: 0,
    likeCount: 0,
    loveCount: 0,
    hahaCount: 0,
    wowCount: 0,
    sadCount: 0,
    angryCount: 0,
    commentCount: 0,
    shareCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { streamId, postId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `liveStreams/${streamId}`);
  }
}

export async function endLiveStream(
  streamId: string,
  postId: string,
  vodUrl = ''
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'liveStreams', streamId), {
    status: 'ended',
    vodUrl: vodUrl.slice(0, 500),
    updatedAt: serverTimestamp(),
  });
  if (postId) {
    batch.update(doc(db, 'posts', postId), {
      mediaType: vodUrl ? 'video' : 'none',
      mediaUrl: vodUrl.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${streamId}`);
  }
}

export async function updateLiveViewerCount(streamId: string, viewerCount: number): Promise<void> {
  try {
    await updateDoc(doc(db, 'liveStreams', streamId), {
      viewerCount: Math.max(0, Math.floor(viewerCount)),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if stream already ended
  }
}

export async function sendLiveMessage(
  streamId: string,
  sender: UserProfile,
  text: string
): Promise<void> {
  const cleanText = text.trim().slice(0, MAX_LIVE_MESSAGE_LENGTH);
  if (!cleanText) return;
  const messageId = makeId('msg');
  const path = `liveStreams/${streamId}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'liveStreams', streamId, 'messages', messageId), {
      id: messageId,
      streamId,
      senderId: sender.uid,
      senderName: sender.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      senderAvatar: sender.photoURL.slice(0, 500),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Creator & Admin Governance ---

export async function updatePlatformSettings(
  adminUid: string,
  settings: Omit<PlatformSettings, 'updatedBy' | 'updatedAt'>
): Promise<void> {
  const path = 'app_settings/global';
  const cleanDomain = sanitizeCreatorDomain(settings.creatorDomain || '');
  try {
    await setDoc(doc(db, 'app_settings', 'global'), {
      platformName:
        settings.platformName.trim().slice(0, MAX_PLATFORM_NAME_LENGTH) || 'Diary',
      announcement: settings.announcement.trim().slice(0, MAX_ANNOUNCEMENT_LENGTH),
      registrationOpen: Boolean(settings.registrationOpen),
      allowMediaPosts: Boolean(settings.allowMediaPosts),
      allowLiveStreaming: Boolean(settings.allowLiveStreaming),
      creatorDomain: cleanDomain || DEFAULT_CREATOR_DOMAIN,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminToggleUserVerify(targetUid: string, isVerified: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isVerified,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminToggleUserSuspend(targetUid: string, isSuspended: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isSuspended,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetUserModerator(
  creatorUid: string,
  targetUid: string,
  makeModerator: boolean
): Promise<void> {
  const batch = writeBatch(db);
  const adminRef = doc(db, 'admins', targetUid);
  const userRef = doc(db, 'users', targetUid);

  if (makeModerator) {
    batch.set(adminRef, {
      uid: targetUid,
      grantedBy: creatorUid,
      createdAt: serverTimestamp(),
    });
    batch.update(userRef, {
      role: 'moderator',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.delete(adminRef);
    batch.update(userRef, {
      role: 'member',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function adminTogglePinPost(postId: string, isPinned: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'posts', postId), {
      isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `posts/${postId}`);
  }
}

export async function fetchUserFollowers(targetUid: string) {
  try {
    const q = query(
      collection(db, 'follows'),
      where('followingId', '==', targetUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follows');
  }
}

export async function fetchUserFollowing(followerUid: string) {
  try {
    const q = query(
      collection(db, 'follows'),
      where('followerId', '==', followerUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follows');
  }
}

// --- Diary Profile Messenger ---

export async function sendDiaryMessage(
  sender: UserProfile,
  recipient: UserProfile,
  input: {
    text: string;
    mediaType: 'none' | 'image' | 'video';
    mediaUrl: string;
  }
): Promise<string> {
  const cleanText = input.text.trim().slice(0, MAX_DIARY_MESSAGE_LENGTH);
  const cleanMediaUrl = input.mediaUrl.trim().slice(0, 500);
  const hasMedia = input.mediaType !== 'none' && cleanMediaUrl.length > 0;
  if (!cleanText && !hasMedia) {
    throw new Error('Write a message or attach a photo/video.');
  }

  const threadId = getDiaryThreadId(sender.uid, recipient.uid);
  const threadRef = doc(db, 'diaryThreads', threadId);
  const messageId = makeId('dmsg');
  const messageRef = doc(db, 'diaryThreads', threadId, 'messages', messageId);

  const [userA, userB] =
    sender.uid <= recipient.uid ? [sender, recipient] : [recipient, sender];

  const previewText = (
    cleanText || (input.mediaType === 'image' ? 'Sent a photo' : 'Sent a video')
  ).slice(0, 500);

  let existingThreadSnap;
  try {
    existingThreadSnap = await getDoc(threadRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `diaryThreads/${threadId}`);
  }

  const batch = writeBatch(db);

  if (existingThreadSnap.exists()) {
    batch.update(threadRef, {
      lastMessageText: previewText,
      lastMessageSenderId: sender.uid,
      lastMessageAt: serverTimestamp(),
      messageCount: increment(1),
      userAName: userA.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      userAAvatar: userA.photoURL.slice(0, 500),
      userBName: userB.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      userBAvatar: userB.photoURL.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(threadRef, {
      id: threadId,
      participantIds: [userA.uid, userB.uid],
      userAId: userA.uid,
      userAName: userA.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      userAAvatar: userA.photoURL.slice(0, 500),
      userBId: userB.uid,
      userBName: userB.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      userBAvatar: userB.photoURL.slice(0, 500),
      lastMessageText: previewText,
      lastMessageSenderId: sender.uid,
      messageCount: 1,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(messageRef, {
    id: messageId,
    threadId,
    senderId: sender.uid,
    senderName: sender.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
    senderAvatar: sender.photoURL.slice(0, 500),
    text: cleanText,
    mediaType: hasMedia ? input.mediaType : 'none',
    mediaUrl: hasMedia ? cleanMediaUrl : '',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return threadId;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `diaryThreads/${threadId}/messages/${messageId}`
    );
  }
}

export async function deleteDiaryMessage(
  threadId: string,
  messageId: string
): Promise<void> {
  const path = `diaryThreads/${threadId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'diaryThreads', threadId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
