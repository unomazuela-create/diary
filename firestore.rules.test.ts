import fs from 'fs';

// Security audit specification verification for Dirty Dozen invariants in firestore.rules
export interface SecurityAuditCase {
  id: number;
  name: string;
  collectionPath: string;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_AUDIT_CASES: SecurityAuditCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Creator Role on Signup',
    collectionPath: 'users/{userId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isCreator() && incoming().role == creator || !isCreator() && incoming().role == member',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Profile Update',
    collectionPath: 'users/{userId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUserProfile(incoming()) && affectedKeys().hasOnly(...)',
  },
  {
    id: 3,
    name: 'Cross-User PII Read',
    collectionPath: 'users/{userId}/private/info',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'request.auth.uid == userId || isAdmin()',
  },
  {
    id: 4,
    name: 'Unverified Email Spoofing',
    collectionPath: 'app_settings/global',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'request.auth.token.email_verified == true',
  },
  {
    id: 5,
    name: 'Post Author Impersonation',
    collectionPath: 'posts/{postId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().authorId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Post Pinning by Non-Admin',
    collectionPath: 'posts/{postId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().isPinned == existing().isPinned || isAdmin()',
  },
  {
    id: 7,
    name: 'Reaction Count Inflation Attack',
    collectionPath: 'posts/{postId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'reactionCount delta bounded to [-1, +1]',
  },
  {
    id: 8,
    name: 'Orphaned Comment Write',
    collectionPath: 'posts/{postId}/comments/{commentId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'exists(/databases/$(database)/documents/posts/$(postId))',
  },
  {
    id: 9,
    name: 'Friend Request Self-Approval',
    collectionPath: 'friendships/{friendshipId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'request.auth.uid == existing().recipientId',
  },
  {
    id: 10,
    name: 'Blanket Unscoped List on Friendships and Diary Threads',
    collectionPath: 'diaryThreads/{threadId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'request.auth.uid in existing().participantIds || isCreator()',
  },
  {
    id: 11,
    name: 'Live Stream Resurrection After End',
    collectionPath: 'liveStreams/{streamId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'existing().status == live',
  },
  {
    id: 12,
    name: 'Resource Poisoning via Oversized ID or Bio',
    collectionPath: 'posts/{postId}',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId() && .size() checks on every string',
  },
];

export function verifyRulesFilePresent(): boolean {
  const content = fs.readFileSync('firestore.rules', 'utf8');
  return content.includes("rules_version = '2';") && content.includes('allow read, write: if false;');
}
