'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { createPortal } from 'react-dom';
import { isSafeImageUrl } from '@/lib/velo-local';
import { isSafeAudioUrl } from '@/lib/chat-media';
import { isOptimizableImageUrl } from '@/lib/image-optimize';

export type MemberProfileExtrasData = {
  height?: string | null;
  jobTitle?: string | null;
  relationshipGoal?: string | null;
  languages?: string[] | null;
  photoPromptTitle?: string | null;
  photoPromptCaption?: string | null;
  prompt3Title?: string | null;
  prompt3Answer?: string | null;
  voicePromptTitle?: string | null;
  voiceAudioUrl?: string | null;
  zodiac?: string | null;
  education?: string | null;
  familyPlans?: string | null;
  communicationStyle?: string | null;
  loveStyle?: string | null;
  pets?: string | null;
  drinking?: string | null;
  smoking?: string | null;
  workout?: string | null;
  socialMedia?: string | null;
  listening?: string | null;
  topArtists?: string | null;
  currentlyInto?: string | null;
  movieNight?: string | null;
  watching?: string | null;
  rootingFor?: string | null;
  playing?: string | null;
  isVerified?: boolean | null;
  verifiedAt?: string | null;
  verificationEngine?: string | null;
};

export type MemberProfileModalData = {
  id: string;
  display_name: string;
  age?: number | null;
  gender?: string | null;
  interested_in?: string[] | null;
  city?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  extra_photos?: string[] | null;
  interests?: string[] | null;
  profile_extras?: MemberProfileExtrasData | null;
  last_active_at?: string | null;
  distance_km?: number | null;
  first_impression?: string | null;
  first_impression_context?: string | null;
  match_reasons?: string[] | null;
  is_verified?: boolean | null;
  reply_badge?: string | null;
  reliability_badge?: string | null;
  free_tonight_until?: string | null;
  free_tonight_vibe?: string | null;
  free_tonight_window?: string | null;
  approved_vouches?: Array<{
    id: string;
    friend_name?: string | null;
    relationship?: string | null;
    quote: string;
  }> | null;
};

export function formatRelativeActive(lastActiveAt?: string | null) {
  if (!lastActiveAt) return 'Recently Active';
  const ts = new Date(lastActiveAt).getTime();
  if (Number.isNaN(ts)) return 'Recently Active';
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 15) return 'Active now';
  if (mins < 60) return `Active ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Active ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Active yesterday';
  return `Active ${days}d ago`;
}

export function isActiveNow(lastActiveAt?: string | null) {
  if (!lastActiveAt) return false;
  const ts = new Date(lastActiveAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= 24 * 60 * 60 * 1000;
}

export default function MemberProfileModal({
  member,
  distanceUnit = 'km',
  busy = false,
  likeLabel = 'Like ♥',
  onClose,
  onLike,
  onPriorityLike,
  onPass,
  onFirstImpression,
  onCommentTarget,
  onMessage,
  onUnmatch,
  onReport,
  onBlock,
}: {
  member: MemberProfileModalData;
  distanceUnit?: 'km' | 'mi';
  busy?: boolean;
  likeLabel?: string;
  onClose: () => void;
  onLike?: () => void;
  onPriorityLike?: () => void;
  onPass?: () => void;
  onFirstImpression?: () => void;
  onCommentTarget?: (contextLabel: string) => void;
  onMessage?: () => void;
  onUnmatch?: () => void;
  onReport?: () => void;
  onBlock?: () => void;
}) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [mounted, setMounted] = useState(false);

  const photos = useMemo(() => {
    const raw = [member.avatar_url, ...(Array.isArray(member.extra_photos) ? member.extra_photos : [])].filter(isSafeImageUrl);
    return Array.from(new Set(raw));
  }, [member.avatar_url, member.extra_photos]);

  useEffect(() => {
    setPhotoIndex(0);
    setBrokenUrls({});
  }, [member.id]);

  useEffect(() => {
    setMounted(true);
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowRight' && photos.length > 1) {
        setPhotoIndex(curr => (curr + 1) % photos.length);
      } else if (event.key === 'ArrowLeft' && photos.length > 1) {
        setPhotoIndex(curr => (curr - 1 + photos.length) % photos.length);
      }
    }

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [onClose, photos.length]);

  if (!mounted || typeof document === 'undefined') return null;

  const extras = member.profile_extras ?? {};
  const activePhoto = photos[photoIndex] ?? null;
  const activeText = formatRelativeActive(member.last_active_at);
  const distanceText =
    typeof member.distance_km === 'number'
      ? distanceUnit === 'mi'
        ? `${Math.max(1, Math.round(member.distance_km * 0.621371))} miles away`
        : `${Math.max(1, Math.round(member.distance_km))} km away`
      : null;

  const basics = [
    extras.height ? { label: 'Height', value: extras.height } : null,
    extras.jobTitle ? { label: 'Role', value: extras.jobTitle } : null,
    extras.zodiac ? { label: 'Zodiac', value: extras.zodiac } : null,
    extras.education ? { label: 'Education', value: extras.education } : null,
    extras.familyPlans ? { label: 'Family Plans', value: extras.familyPlans } : null,
    extras.communicationStyle ? { label: 'Communication', value: extras.communicationStyle } : null,
    extras.loveStyle ? { label: 'Love Style', value: extras.loveStyle } : null,
    extras.pets ? { label: 'Pets', value: extras.pets } : null,
    extras.drinking ? { label: 'Drinking', value: extras.drinking } : null,
    extras.smoking ? { label: 'Smoking', value: extras.smoking } : null,
    extras.workout ? { label: 'Workout', value: extras.workout } : null,
    extras.socialMedia ? { label: 'Social', value: extras.socialMedia } : null,
    Array.isArray(extras.languages) && extras.languages.length ? { label: 'Languages', value: extras.languages.join(', ') } : null,
  ].filter((item): item is { label: string; value: string } => Boolean(item));

  const vibes = [
    extras.currentlyInto ? { label: 'Currently Into', value: extras.currentlyInto } : null,
    extras.movieNight ? { label: 'Movie Night', value: extras.movieNight } : null,
    extras.watching ? { label: 'Watching', value: extras.watching } : null,
    extras.rootingFor ? { label: 'Rooting For', value: extras.rootingFor } : null,
    extras.playing ? { label: 'Playing', value: extras.playing } : null,
  ].filter((item): item is { label: string; value: string } => Boolean(item));

  return createPortal(
    <div
      className="member-detail-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="member-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${member.display_name} profile details`}
      >
        <div className="member-detail-topbar">
          <div className="member-detail-title-group">
            <h2 className="tabular-nums">
              {member.display_name}
              {member.age ? `, ${member.age}` : ''}
            </h2>
            {(member.is_verified ||
              (member.profile_extras?.isVerified &&
                member.profile_extras?.verificationEngine === 'mediapipe_face_landmarker')) && (
              <span className="swipe-verified" title="Video verified member">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
                </svg>
              </span>
            )}
          </div>
          <button
            type="button"
            className="report-close"
            style={{ position: 'static', flexShrink: 0 }}
            onClick={onClose}
            aria-label="Close member details"
          >
            ×
          </button>
        </div>

        <div className="member-detail-scroll">
          <div className="member-detail-gallery">
            {activePhoto && !brokenUrls[activePhoto] ? (
              <Image
                unoptimized={!isOptimizableImageUrl(activePhoto)}
                width={1200}
                height={1200}
                src={activePhoto}
                alt={`${member.display_name} photo ${photoIndex + 1}`}
                referrerPolicy="no-referrer"
                onError={() => setBrokenUrls(curr => ({ ...curr, [activePhoto]: true }))}
              />
            ) : (
              <span className="swipe-card-monogram">
                {member.display_name.slice(0, 1).toUpperCase()}
              </span>
            )}

            {photos.length > 1 && (
              <>
                <div className="member-detail-bars" aria-hidden="true">
                  {photos.map((url, idx) => (
                    <span key={url} className={idx === photoIndex ? 'active' : ''} />
                  ))}
                </div>
                <button
                  type="button"
                  className="member-detail-nav prev"
                  aria-label="Previous photo"
                  onClick={() => setPhotoIndex(curr => (curr - 1 + photos.length) % photos.length)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="member-detail-nav next"
                  aria-label="Next photo"
                  onClick={() => setPhotoIndex(curr => (curr + 1) % photos.length)}
                >
                  ›
                </button>
                <span className="member-detail-counter tabular-nums">
                  {photoIndex + 1} / {photos.length}
                </span>
              </>
            )}

            {onCommentTarget && activePhoto && (
              <button
                type="button"
                className="member-detail-comment-photo"
                onClick={() => onCommentTarget(`Replying to photo ${photoIndex + 1}`)}
              >
                Reply to photo ✈
              </button>
            )}
          </div>

          {photos.length > 1 && (
            <div className="member-detail-thumbs" role="tablist" aria-label="Profile photos">
              {photos.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  role="tab"
                  aria-selected={idx === photoIndex}
                  aria-label={`View photo ${idx + 1}`}
                  className={`member-detail-thumb${idx === photoIndex ? ' active' : ''}`}
                  onClick={() => setPhotoIndex(idx)}
                >
                  <Image
                    unoptimized={!isOptimizableImageUrl(url)}
                    width={160}
                    height={160}
                    src={url}
                    alt=""
                    referrerPolicy="no-referrer"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="member-detail-meta-strip">
            <span className="member-detail-active">{activeText}</span>
            {member.city && <span>· {member.city}</span>}
            {distanceText && <span className="tabular-nums">· {distanceText}</span>}
          </div>

          {(member.reply_badge ||
            member.reliability_badge ||
            (member.free_tonight_until && new Date(member.free_tonight_until).getTime() > Date.now())) && (
            <div className="v4-modal-trust-row">
              {member.free_tonight_until && new Date(member.free_tonight_until).getTime() > Date.now() && (
                <span className="v4-trust-pill is-irl">
                  {member.free_tonight_window === 'weekend'
                    ? 'Free This Weekend'
                    : member.free_tonight_window === 'week'
                      ? 'Free This Week'
                      : 'Free Tonight'}
                  {member.free_tonight_vibe ? ` · ${member.free_tonight_vibe}` : ''}
                </span>
              )}
              {member.reply_badge && <span className="v4-trust-pill is-reply">{member.reply_badge}</span>}
              {member.reliability_badge && (
                <span className="v4-trust-pill is-reliable">{member.reliability_badge}</span>
              )}
            </div>
          )}

          {Array.isArray(member.match_reasons) && member.match_reasons.length > 0 && (
            <p className="member-detail-reasons">
              {member.match_reasons.slice(0, 3).join(' · ')}
            </p>
          )}

          {member.first_impression && (
            <div className="member-detail-note">
              <span className="eyebrow-line">First Impression</span>
              {member.first_impression_context && (
                <p className="member-detail-note-ctx">{member.first_impression_context}</p>
              )}
              <p>“{member.first_impression}”</p>
            </div>
          )}

          <div className="member-detail-section">
            <h3>About {member.display_name.split(' ')[0]}</h3>
            <p>{member.bio?.trim() || 'Still writing their introduction.'}</p>
          </div>

          {(extras.relationshipGoal || member.interested_in?.length) && (
            <div className="member-detail-section">
              <h3>Looking for</h3>
              <p className="member-detail-goal">
                {extras.relationshipGoal || 'Meaningful connection'}
                {member.interested_in?.[0] ? ` · Interested in ${member.interested_in[0]}` : ''}
              </p>
            </div>
          )}

          {isSafeAudioUrl(extras.voiceAudioUrl) && (
            <div className="member-detail-voice-card">
              <div className="member-detail-voice-head">
                <div>
                  <small>Voice Intro</small>
                  <strong>{extras.voicePromptTitle || 'A quick voice intro from me'}</strong>
                </div>
                {onCommentTarget && (
                  <button
                    type="button"
                    className="member-detail-reply-chip"
                    onClick={() =>
                      onCommentTarget(`Replying to voice intro (${extras.voicePromptTitle || 'Voice intro'})`)
                    }
                  >
                    Reply ✈
                  </button>
                )}
              </div>
              <audio controls preload="metadata" src={extras.voiceAudioUrl} className="member-detail-audio" />
            </div>
          )}

          {(extras.photoPromptCaption || extras.prompt3Answer) && (
            <div className="member-detail-prompts">
              {extras.photoPromptCaption && (
                <div className="member-detail-prompt-card">
                  <div className="member-detail-prompt-head">
                    <small>{extras.photoPromptTitle || 'Photo prompt'}</small>
                    {onCommentTarget && (
                      <button
                        type="button"
                        className="member-detail-reply-chip"
                        onClick={() =>
                          onCommentTarget(`Replying to “${extras.photoPromptTitle || 'Photo prompt'}”`)
                        }
                      >
                        Reply ✈
                      </button>
                    )}
                  </div>
                  <p>{extras.photoPromptCaption}</p>
                </div>
              )}
              {extras.prompt3Answer && (
                <div className="member-detail-prompt-card">
                  <div className="member-detail-prompt-head">
                    <small>{extras.prompt3Title || 'Prompt'}</small>
                    {onCommentTarget && (
                      <button
                        type="button"
                        className="member-detail-reply-chip"
                        onClick={() =>
                          onCommentTarget(`Replying to “${extras.prompt3Title || 'Prompt'}”`)
                        }
                      >
                        Reply ✈
                      </button>
                    )}
                  </div>
                  <p>{extras.prompt3Answer}</p>
                </div>
              )}
            </div>
          )}

          {Array.isArray(member.approved_vouches) && member.approved_vouches.length > 0 && (
            <div className="member-detail-section">
              <h3>Friend Wingman Vouches</h3>
              <div className="v4-vouch-stack">
                {member.approved_vouches.slice(0, 2).map(vouch => (
                  <blockquote key={vouch.id} className="v4-vouch-quote-card">
                    <p>“{vouch.quote}”</p>
                    <footer>
                      — {vouch.friend_name || 'Verified friend'}
                      {vouch.relationship ? ` · ${vouch.relationship}` : ''}
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>
          )}

          {Boolean(member.interests?.length) && (
            <div className="member-detail-section">
              <h3>Interests</h3>
              <div className="member-detail-chips">
                {(member.interests ?? []).map(interest => (
                  <span key={interest} className="pref-chip">
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(extras.listening || extras.topArtists) && (
            <div className="member-detail-section">
              <h3>Music</h3>
              <div className="member-detail-music">
                {extras.listening && <strong>{extras.listening}</strong>}
                {extras.topArtists && <span>Top artists: {extras.topArtists}</span>}
              </div>
            </div>
          )}

          {vibes.length > 0 && (
            <div className="member-detail-section">
              <h3>Vibes</h3>
              <div className="member-detail-kv-grid">
                {vibes.map(item => (
                  <div key={item.label} className="member-detail-kv">
                    <small>{item.label}</small>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {basics.length > 0 && (
            <div className="member-detail-section">
              <h3>Basics &amp; Lifestyle</h3>
              <div className="member-detail-kv-grid">
                {basics.map(item => (
                  <div key={item.label} className="member-detail-kv">
                    <small>{item.label}</small>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(onUnmatch || onReport || onBlock) && (
            <div className="member-detail-safety">
              {onUnmatch && (
                <button type="button" className="btn-text-action" onClick={onUnmatch}>
                  Unmatch {member.display_name.split(' ')[0]}
                </button>
              )}
              {onReport && (
                <button type="button" className="btn-text-action" onClick={onReport}>
                  Report {member.display_name.split(' ')[0]}
                </button>
              )}
              {onBlock && (
                <button type="button" className="btn-text-action" onClick={onBlock}>
                  Block member
                </button>
              )}
            </div>
          )}
        </div>

        {(onPass || onLike || onPriorityLike || onFirstImpression || onMessage) && (
          <div className="member-detail-footer">
            {onPass && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={onPass}
              >
                Pass
              </button>
            )}
            {onFirstImpression && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={onFirstImpression}
              >
                ✈ Opener
              </button>
            )}
            {onPriorityLike && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={onPriorityLike}
              >
                ★ Super Like
              </button>
            )}
            {onLike && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={onLike}
              >
                {busy ? 'Sending…' : likeLabel}
              </button>
            )}
            {onMessage && (
              <button
                type="button"
                className="btn-primary"
                onClick={onMessage}
              >
                Message ↗
              </button>
            )}
          </div>
        )}
      </section>
    </div>,
    document.body
  );
}
