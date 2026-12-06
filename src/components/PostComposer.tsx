import { useRef, useState } from 'react';
import { Globe, ImagePlus, Lock, Radio, Video, X } from 'lucide-react';
import { uploadMediaFile } from '../firebase';
import { createPost } from '../services/socialService';
import {
  MAX_POST_LENGTH,
  type MediaType,
  type PlatformSettings,
  type PostVisibility,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';

interface PostComposerProps {
  currentUser: UserProfile;
  settings: PlatformSettings;
  isAdmin: boolean;
  onGoLive: () => void;
  onOpenProfile: (uid: string) => void;
}

export function PostComposer({
  currentUser,
  settings,
  isAdmin,
  onGoLive,
  onOpenProfile,
}: PostComposerProps) {
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [mediaType, setMediaType] = useState<MediaType>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const canMediaPost = settings.allowMediaPosts || isAdmin;
  const canLive = settings.allowLiveStreaming || isAdmin;

  async function handleFileSelect(file: File | undefined, expectedKind: 'image' | 'video') {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name);
      setMediaType(uploaded.mediaType === 'video' || expectedKind === 'video' ? 'video' : 'image');
      setMediaUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploading(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim() && mediaType === 'none') return;
    setError(null);
    setSubmitting(true);
    try {
      await createPost(currentUser, {
        content,
        mediaType,
        mediaUrl,
        visibility,
      });
      setContent('');
      setMediaType('none');
      setMediaUrl('');
      setVisibility('public');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish post.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <form onSubmit={(e) => void handlePublish(e)}>
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => onOpenProfile(currentUser.uid)}
            className="shrink-0 cursor-pointer"
          >
            <Avatar src={currentUser.photoURL} name={currentUser.displayName} size="md" />
          </button>
          <div className="flex-1 min-w-0">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value.slice(0, MAX_POST_LENGTH))}
              placeholder={`What's on your mind, ${currentUser.displayName.split(' ')[0]}?`}
              rows={content.length > 90 ? 4 : 2}
              className="w-full resize-none bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1877F2] transition-colors"
            />
          </div>
        </div>

        {uploading && (
          <div className="mt-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-600">
            Uploading media...
          </div>
        )}

        {mediaType !== 'none' && mediaUrl && (
          <div className="mt-3 relative rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
            <button
              type="button"
              onClick={() => {
                setMediaType('none');
                setMediaUrl('');
              }}
              aria-label="Remove attachment"
              className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-black/70 text-white hover:bg-black transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {mediaType === 'image' ? (
              <img
                src={mediaUrl}
                alt="Post attachment preview"
                referrerPolicy="no-referrer"
                className="w-full max-h-[380px] object-contain mx-auto"
              />
            ) : (
              <video
                src={mediaUrl}
                controls
                className="w-full max-h-[380px] mx-auto"
              />
            )}
          </div>
        )}

        {error && (
          <p className="mt-3 text-sm text-rose-600">{error}</p>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void handleFileSelect(e.target.files?.[0], 'image')}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="hidden"
              onChange={(e) => void handleFileSelect(e.target.files?.[0], 'video')}
            />

            <button
              type="button"
              disabled={!canMediaPost || uploading}
              onClick={() => imageInputRef.current?.click()}
              className="px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-2 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Photo</span>
            </button>

            <button
              type="button"
              disabled={!canMediaPost || uploading}
              onClick={() => videoInputRef.current?.click()}
              className="px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-2 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Video className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Video</span>
            </button>

            {canLive && (
              <button
                type="button"
                onClick={onGoLive}
                className="px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radio className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Live Video</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={() =>
                setVisibility((v) => (v === 'public' ? 'only_me' : 'public'))
              }
              className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {visibility === 'public' ? (
                <>
                  <Globe className="w-3.5 h-3.5" />
                  <span>Public</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Only me</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={submitting || uploading || (!content.trim() && mediaType === 'none')}
              className="px-5 py-2 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1565D8] transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting ? 'Posting...' : 'Post'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
