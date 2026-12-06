import { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Search, X } from 'lucide-react';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';

interface UserSearchBoxProps {
  users: UserProfile[];
  onSelectUser: (uid: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}

export function UserSearchBox({
  users,
  onSelectUser,
  placeholder = 'Search users...',
  className = '',
  autoFocus = false,
}: UserSearchBoxProps) {
  const [queryText, setQueryText] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const matches = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const active = users.filter((u) => !u.isSuspended);
    if (!q) {
      return active.slice(0, 12);
    }
    return active
      .filter((u) => {
        const hay = [u.displayName, u.bio, u.location, u.workplace, u.role]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 25);
  }, [users, queryText]);

  function handleSelect(uid: string) {
    setOpen(false);
    setQueryText('');
    onSelectUser(uid);
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          type="search"
          autoFocus={autoFocus}
          value={queryText}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQueryText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches.length > 0) {
              e.preventDefault();
              handleSelect(matches[0].uid);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full pl-9 pr-8 py-2 bg-slate-100 border border-transparent rounded-lg text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#1877F2] transition-colors"
        />
        {queryText && (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setOpen(true);
            }}
            aria-label="Clear search"
            className="absolute right-2.5 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden min-w-[260px]">
          <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>{queryText.trim() ? 'Matching Profiles' : 'Community Profiles'}</span>
            <span className="tabular-nums">{matches.length}</span>
          </div>

          {matches.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              No users match &ldquo;{queryText}&rdquo;.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {matches.map((user) => (
                <button
                  key={user.uid}
                  type="button"
                  onClick={() => handleSelect(user.uid)}
                  className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 text-left transition-colors cursor-pointer"
                >
                  <Avatar src={user.photoURL} name={user.displayName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {user.displayName}
                      </span>
                      {user.isVerified && (
                        <BadgeCheck className="w-3.5 h-3.5 text-[#1877F2] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {user.workplace || user.location || `${user.followerCount} followers · ${user.friendCount} friends`}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
