import { useState } from 'react';
import { LogOut, Radio, Search, X } from 'lucide-react';
import type { PlatformSettings, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { UserSearchBox } from './UserSearchBox';

export type NavTab = 'feed' | 'live' | 'friends' | 'profile' | 'creator';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenMyProfile: () => void;
  onOpenProfile: (uid: string) => void;
  onGoLive: () => void;
  onSignOut: () => void;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  isAdmin: boolean;
  settings: PlatformSettings;
  pendingRequestCount: number;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onOpenMyProfile,
  onOpenProfile,
  onGoLive,
  onSignOut,
  currentUser,
  allUsers,
  isAdmin,
  settings,
  pendingRequestCount,
}: TopBarProps) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 w-full bg-white border-b border-slate-200">
      <div className="max-w-[1380px] mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8 relative">
        {mobileSearchOpen && (
          <div className="sm:hidden absolute inset-0 z-40 bg-white px-4 flex items-center gap-2">
            <UserSearchBox
              users={allUsers}
              onSelectUser={(uid) => {
                setMobileSearchOpen(false);
                onOpenProfile(uid);
              }}
              placeholder="Search users..."
              autoFocus
              className="flex-1"
            />
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              aria-label="Close search"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Zone 1: Brand wordmark + Top Search User Box */}
        <div className="flex items-center gap-3 lg:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab('feed')}
            className="text-xl font-extrabold tracking-tight text-[#1877F2] font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            {settings.platformName && settings.platformName !== 'Pulsebook'
              ? settings.platformName
              : 'Diary'}
          </button>
          <UserSearchBox
            users={allUsers}
            onSelectUser={onOpenProfile}
            placeholder="Search users..."
            className="hidden sm:block w-48 lg:w-64"
          />
          <button
            type="button"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Search users"
            className="sm:hidden p-2 bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg shrink-0 cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => onSelectTab('feed')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'feed'
                ? 'border-[#1877F2] text-[#1877F2] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Feed
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('live')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'live'
                ? 'border-[#1877F2] text-[#1877F2] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Live Video
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('friends')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'friends'
                ? 'border-[#1877F2] text-[#1877F2] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Friends{pendingRequestCount > 0 ? ` (${pendingRequestCount})` : ''}
          </button>
          <button
            type="button"
            onClick={onOpenMyProfile}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'profile'
                ? 'border-[#1877F2] text-[#1877F2] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Profile
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onSelectTab('creator')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'creator'
                  ? 'border-[#1877F2] text-[#1877F2] font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Creator Studio
            </button>
          )}
        </nav>

        {/* Zone 3: Primary action + user controls */}
        <div className="flex items-center gap-3 shrink-0">
          {(settings.allowLiveStreaming || isAdmin) && (
            <button
              type="button"
              onClick={onGoLive}
              className="px-4 py-2 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span>Go Live</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMyProfile}
            title={currentUser.displayName}
            className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <Avatar src={currentUser.photoURL} name={currentUser.displayName} size="sm" />
            <span className="hidden lg:inline text-sm font-medium text-slate-800 max-w-[120px] truncate">
              {currentUser.displayName}
            </span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Log out"
            className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer"
            aria-label="Log out"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-100 px-2 h-11 text-xs font-medium">
        <button
          type="button"
          onClick={() => onSelectTab('feed')}
          className={`px-2 py-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'feed' ? 'text-[#1877F2] font-semibold' : 'text-slate-600'
          }`}
        >
          Feed
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('live')}
          className={`px-2 py-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'live' ? 'text-[#1877F2] font-semibold' : 'text-slate-600'
          }`}
        >
          Live
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('friends')}
          className={`px-2 py-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'friends' ? 'text-[#1877F2] font-semibold' : 'text-slate-600'
          }`}
        >
          Friends{pendingRequestCount > 0 ? ` (${pendingRequestCount})` : ''}
        </button>
        <button
          type="button"
          onClick={onOpenMyProfile}
          className={`px-2 py-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'profile' ? 'text-[#1877F2] font-semibold' : 'text-slate-600'
          }`}
        >
          Profile
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => onSelectTab('creator')}
            className={`px-2 py-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'creator' ? 'text-[#1877F2] font-semibold' : 'text-slate-600'
            }`}
          >
            Creator
          </button>
        )}
      </div>
    </header>
  );
}
