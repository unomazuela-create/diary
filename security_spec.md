# Security Specification & Threat Model (`security_spec.md`)

## 1. Data Invariants

1. **Identity Integrity**: No user may create a profile, post, reaction, comment, follow, friend request, live stream, or live message claiming an `authorId`, `uid`, `userId`, `followerId`, `requesterId`, `hostId`, or `senderId` other than `request.auth.uid` (with `request.auth.token.email_verified == true`).
2. **Creator & RBAC Isolation**: Only the bootstrapped Creator (`unomazuela@gmail.com` with `email_verified == true`) or an explicitly granted admin in `/admins/{uid}` may alter `role`, `isVerified`, `isSuspended`, `isPinned`, or `/app_settings/{settingId}`. Regular users cannot self-escalate on registration or profile edit. Only the Creator may grant or revoke entries in `/admins/{uid}`.
3. **PII Isolation**: User emails reside exclusively in `/users/{userId}/private/info` and are readable/writable only by the owning user or an admin. Public profile docs (`/users/{userId}`) contain zero PII.
4. **Parental & Relational Integrity**: Comments, reactions, and live chat messages must reference an existing parent post or live stream (`exists(...)`), and parent document counters (`reactionCount`, `commentCount`, `shareCount`) update via strict action-scoped `affectedKeys().hasOnly(...)` deltas.
5. **Friendship & Follow Boundaries**: A user can only follow/unfollow on their own behalf (`followerId == request.auth.uid`), cannot follow/friend themselves, and friend requests can only be accepted by the `recipientId` (`status: 'pending' -> 'accepted'`).
6. **Terminal State Locking**: Once a `liveStreams/{streamId}` document reaches `status: 'ended'`, non-admin users cannot revert it to `'live'` or mutate it.
7. **Volumetric & Timestamp Bounds**: Every string field enforces strict `.size()` bounds matching `firebase-blueprint.json`, every document ID satisfies `^[a-zA-Z0-9_-]+$` (`<= 128` chars), and all `createdAt` / `updatedAt` timestamps must equal `request.time`.
8. **Private Diary Messages & Creator Oversight**: `diaryThreads/{threadId}` and its `messages/{messageId}` subcollection are readable only by thread participants (`request.auth.uid in participantIds`) or the verified Creator (`isCreator()`). Non-participants cannot read, list, or inject messages into another pair's thread.

## 2. The "Dirty Dozen" Payloads

1. **Self-Assigned Creator Role on Signup**: `users/attacker` create with `{ role: "creator", isVerified: true }` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile Update**: `users/u1` update with `{ displayName: "Alice", isAdminOverride: true }` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: `users/u2/private/info` get by `u1` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoofing**: Request with `email: "unomazuela@gmail.com"`, `email_verified: false` accessing `/app_settings/global` -> `PERMISSION_DENIED`.
5. **Post Author Impersonation**: `posts/p1` create by `u1` with `{ authorId: "u2" }` -> `PERMISSION_DENIED`.
6. **Post Pinning by Non-Admin**: `posts/p1` update by `u1` changing `isPinned: true` -> `PERMISSION_DENIED`.
7. **Reaction Count Inflation Attack**: `posts/p1` update by `u1` setting `reactionCount: 999999` -> `PERMISSION_DENIED`.
8. **Orphaned Comment Write**: `posts/nonexistent/comments/c1` create -> `PERMISSION_DENIED`.
9. **Friend Request Self-Approval**: `friendships/u1_u2` update by `u1` (`requesterId == "u1"`) changing `status: "accepted"` -> `PERMISSION_DENIED`.
10. **Blanket Unscoped List on Private PII / Friendships / Diary Threads**: `diaryThreads` list query by `u3` not in `participantIds` -> `PERMISSION_DENIED`.
11. **Live Stream Resurrection After End**: `liveStreams/s1` (already `status: "ended"`) update by `hostId` setting `status: "live"` -> `PERMISSION_DENIED`.
12. **Resource Poisoning via Oversized ID or Bio**: `posts/${"a".repeat(200)}` or `bio` > 300 chars -> `PERMISSION_DENIED`.
