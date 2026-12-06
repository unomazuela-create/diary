import { useState } from 'react';
import { BadgeCheck, Check, Search, UserCheck, UserPlus, X } from 'lucide-react';
import {
  acceptFriendRequest,
  removeFriendship,
  sendFriendRequest,
  toggleFollowUser,
} from '../services/socialService';
import {
  getFriendshipDocId,
  type FriendshipRelation,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface FriendsDirectoryViewProps {
  currentUser: UserProfile;
  allUsers: UserProfile[];
  friendships: FriendshipRelation[];
  followingIds: Set<string>;
  onOpenProfile: (uid: string) => void;
}

export function FriendsDirectoryView({
  currentUser,
  allUsers,
  friendships,
  followingIds,
  onOpenProfile,
}: FriendsDirectoryViewProps) {
  const [search, setSearch] = useState('');

  const incomingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === currentUser.uid
  );

  const acceptedFriends = friendships.filter((f) => f.status === 'accepted');
  const friendshipMap = new Map<string, FriendshipRelation>();
  for (const f of friendships) {
    friendshipMap.set(f.id, f);
  }

  const otherUsers = allUsers.filter(
    (u) =>
      u.uid !== currentUser.uid &&
      !u.isSuspended &&
      u.displayName.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Incoming Friend Requests */}
      {incomingRequests.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 font-display">
            Friend Requests ({incomingRequests.length})
          </h2>
          <div className="mt-4 grid sm:grid-cols-2 gap-4">
            {incomingRequests.map((req) => (
              <div
                key={req.id}
                className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(req.requesterId)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <Avatar src={req.requesterAvatar} name={req.requesterName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {req.requesterName}
                    </p>
                    <p className="text-xs text-slate-500">Sent you a friend request</p>
                  </div>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void acceptFriendRequest(req.id, req.requesterId, req.recipientId)
                    }
                    className="px-3 py-1.5 bg-[#1877F2] text-white text-xs font-semibold rounded-lg hover:bg-[#1565D8] flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void removeFriendship(req.id, req.requesterId, req.recipientId, false)
                    }
                    className="p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 cursor-pointer"
                    aria-label="Decline request"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Your Friends */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 font-display">
          Your Friends ({acceptedFriends.length})
        </h2>
        {acceptedFriends.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            You haven&apos;t added any friends yet. Connect with people below.
          </p>
        ) : (
          <div className="mt-4 grid sm:grid-cols-2 gap-4">
            {acceptedFriends.map((f) => {
              const otherId =
                f.requesterId === currentUser.uid ? f.recipientId : f.requesterId;
              const otherName =
                f.requesterId === currentUser.uid ? f.recipientName : f.requesterName;
              const otherAvatar =
                f.requesterId === currentUser.uid ? f.recipientAvatar : f.requesterAvatar;

              return (
                <div
                  key={f.id}
                  className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(otherId)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar src={otherAvatar} name={otherName} size="md" />
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {otherName}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void removeFriendship(f.id, f.requesterId, f.recipientId, true)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Unfriend
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Discover People */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display">
              Discover Community Members
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Follow creators or send friend requests across Pulsebook.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1877F2]"
            />
          </div>
        </div>

        {otherUsers.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">No matching members found.</p>
        ) : (
          <div className="mt-5 grid sm:grid-cols-2 gap-4">
            {otherUsers.map((user) => {
              const fid = getFriendshipDocId(currentUser.uid, user.uid);
              const relation = friendshipMap.get(fid);
              const isFollowing = followingIds.has(user.uid);

              return (
                <div
                  key={user.uid}
                  className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(user.uid)}
                      className="shrink-0 cursor-pointer"
                    >
                      <Avatar src={user.photoURL} name={user.displayName} size="md" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(user.uid)}
                        className="flex items-center gap-1.5 text-left cursor-pointer"
                      >
                        <span className="text-sm font-semibold text-slate-900 truncate hover:underline">
                          {user.displayName}
                        </span>
                        {user.isVerified && (
                          <BadgeCheck className="w-4 h-4 text-[#1877F2] shrink-0" />
                        )}
                      </button>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {user.followerCount} followers · {user.friendCount} friends
                      </p>
                      {user.bio && (
                        <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{user.bio}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!relation ? (
                      <button
                        type="button"
                        onClick={() => void sendFriendRequest(currentUser, user)}
                        className="flex-1 py-2 bg-[#1877F2] text-white text-xs font-semibold rounded-lg hover:bg-[#1565D8] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add Friend</span>
                      </button>
                    ) : relation.status === 'accepted' ? (
                      <button
                        type="button"
                        onClick={() => onOpenProfile(user.uid)}
                        className="flex-1 py-2 bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Friends</span>
                      </button>
                    ) : relation.recipientId === currentUser.uid ? (
                      <button
                        type="button"
                        onClick={() =>
                          void acceptFriendRequest(
                            relation.id,
                            relation.requesterId,
                            relation.recipientId
                          )
                        }
                        className="flex-1 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                      >
                        Accept Friend
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void removeFriendship(
                            relation.id,
                            relation.requesterId,
                            relation.recipientId,
                            false
                          )
                        }
                        className="flex-1 py-2 bg-slate-100 text-slate-600 text-xs font-semibold rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        Request Sent
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        void toggleFollowUser(currentUser, user, isFollowing)
                      }
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
                        isFollowing
                          ? 'border-slate-200 text-slate-700 bg-white hover:bg-slate-50'
                          : 'border-[#1877F2] text-[#1877F2] bg-blue-50 hover:bg-blue-100'
                      }`}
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
    </div>
  );
}
