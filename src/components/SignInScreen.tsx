import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Camera, Radio, ShieldCheck, Users } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { WELCOME_HERO_IMAGE } from '../types';

interface SignInScreenProps {
  errorMessage: string | null;
  justLoggedOut?: boolean;
  onClearError: () => void;
}

export function SignInScreen({
  errorMessage,
  justLoggedOut = false,
  onClearError,
}: SignInScreenProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setSigningIn(true);
    setLocalError(null);
    onClearError();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setLocalError(msg);
    } finally {
      setSigningIn(false);
    }
  }

  const displayError = errorMessage || localError;

  return (
    <div className="min-h-screen bg-[#F3F4F6] flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 min-h-16 py-2 flex items-center justify-between gap-8">
          <span className="inline-flex flex-col items-center gap-1 shrink-0">
            <span className="text-xl font-extrabold tracking-tight text-[#1877F2] font-display leading-none whitespace-nowrap">
              Diary
            </span>
            <span className="w-9 h-9 rounded-lg overflow-hidden block shrink-0">
              <img
                src="/assets/aistudio/944399429_1155213494168125_258540886254587746_n_44f4d65e.jpg"
                alt="Diary logo"
                className="w-full h-full object-cover scale-[1.03]"
              />
            </span>
          </span>
          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">Social Feed</span>
            <span className="whitespace-nowrap shrink-0">Live Video</span>
            <span className="whitespace-nowrap shrink-0">Friends &amp; Follows</span>
            <span className="whitespace-nowrap shrink-0">Creator Governed</span>
          </div>
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={signingIn}
            className="px-4 py-2 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Logging in...' : 'Log in with Google'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto w-full px-6 py-12 lg:py-16 grid lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#1877F2]">
              Community Social Network
            </p>
            <h1 className="mt-3 text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Share moments, build friendships, and go live on your profile.
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
              Log in or register instantly with your Google account to access your profile. Publish photos and videos, react and comment on posts, follow creators, add friends, and broadcast live video directly to your profile.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
                className="px-6 py-3 bg-[#1877F2] text-white text-base font-semibold rounded-lg hover:bg-[#1565D8] transition-colors flex items-center gap-3 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                  />
                </svg>
                <span>{signingIn ? 'Logging into Profile...' : 'Log in with Google'}</span>
              </button>
            </div>

            {justLoggedOut && !displayError && (
              <div className="mt-5 p-4 bg-white border border-slate-200 rounded-lg text-sm text-slate-700">
                You have logged out of your profile. Log in with Google anytime to switch accounts or return.
              </div>
            )}

            {displayError && (
              <div className="mt-5 p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
                {displayError}
              </div>
            )}

            <div className="mt-10 pt-8 border-t border-slate-200 grid sm:grid-cols-3 gap-6">
              <div className="flex items-start gap-3">
                <Camera className="w-5 h-5 text-[#1877F2] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Photos &amp; Videos</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Upload media and engage with reactions, comments, and shares.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Radio className="w-5 h-5 text-[#1877F2] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Live Profile Video</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Stream camera or screen live with real-time chat and replays.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-[#1877F2] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Creator Controlled</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Follow members, add friends, and stay safe with creator moderation.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[360px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900 relative">
              <img
                src={WELCOME_HERO_IMAGE}
                alt="Friends filming video and sharing stories together"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/85 via-black/50 to-transparent text-white">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-white shrink-0" />
                  <span>9000+ users around the world</span>
                </div>
                <p className="mt-1.5 text-lg font-bold font-display">
                  This is the most secured social media app
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
