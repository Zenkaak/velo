'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import nairobiRooftopPortrait from '@/assets/images/portrait_lady_rooftop_1796396739990.jpg';
import claireGalleryPortrait from '@/assets/images/portrait_lady_gallery_1796396740886.jpg';
import claireCoastalPortrait from '@/assets/images/portrait_lady_coastal_1796396740867.jpg';
import tariqPortrait from '@/assets/images/kenyan_man_coast_1796660536379.jpg';
import sofiaVinylPortrait from '@/assets/images/portrait_lady_studio_1796396741995.jpg';
import sofiaParkPortrait from '@/assets/images/portrait_lady_park_1796396740673.jpg';

type SampleProfile = {
  id: string;
  name: string;
  age: number;
  city: string;
  distanceKm: number;
  irlWindow: string;
  reliability: string;
  photos: Array<{ src: StaticImageData; alt: string }>;
  vouchAuthor: string;
  vouchQuote: string;
};

const sampleProfiles: SampleProfile[] = [
  {
    id: 'amara',
    name: 'Amara',
    age: 26,
    city: 'Nairobi',
    distanceKm: 4,
    irlWindow: 'Free Sat afternoon · Coffee in Westlands',
    reliability: 'Replies fast',
    photos: [
      { src: amaraPortrait, alt: 'Amara seated in a sunlit gallery cafe in Nairobi' },
      { src: nairobiRooftopPortrait, alt: 'Amara on a rooftop terrace overlooking Nairobi at golden hour' },
    ],
    vouchAuthor: 'Vouch by Wanjiku',
    vouchQuote: 'Best playlist curator in Westlands—zero small talk, always shows up.',
  },
  {
    id: 'claire',
    name: 'Claire',
    age: 27,
    city: 'London',
    distanceKm: 5,
    irlWindow: 'Free Fri evening · Soho aperitivo',
    reliability: 'Voice verified',
    photos: [
      { src: claireGalleryPortrait, alt: 'Claire visiting a contemporary art gallery in London' },
      { src: claireCoastalPortrait, alt: 'Claire strolling along the waterfront at golden hour' },
    ],
    vouchAuthor: 'Vouch by Maya',
    vouchQuote: 'Never flakes, picks great neighborhood spots, and skips endless texting.',
  },
  {
    id: 'tariq',
    name: 'Tariq',
    age: 29,
    city: 'Mombasa',
    distanceKm: 7,
    irlWindow: 'Free tonight · Sunset walk in Nyali',
    reliability: 'Reliable plans',
    photos: [{ src: tariqPortrait, alt: 'Tariq on a coastal stone terrace at twilight in Mombasa' }],
    vouchAuthor: 'Vouch by Hassan',
    vouchQuote: 'Cooks coastal seafood from scratch and remembers every small detail.',
  },
  {
    id: 'sofia',
    name: 'Sofia',
    age: 26,
    city: 'New York',
    distanceKm: 3,
    irlWindow: 'Free Sun morning · East Village espresso',
    reliability: 'Replies fast',
    photos: [
      { src: sofiaVinylPortrait, alt: 'Sofia relaxing with tea beside vinyl records in an East Village apartment' },
      { src: sofiaParkPortrait, alt: 'Sofia smiling on a sunlit park path' },
    ],
    vouchAuthor: 'Vouch by Mateo',
    vouchQuote: 'Turns a quick espresso into a two-hour conversation without effort.',
  },
];

const SWIPE_COMMIT_PX = 76;
const SWIPE_VELOCITY_PX_MS = 0.42;

export default function LandingDeckPreview() {
  const [index, setIndex] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [likesCount, setLikesCount] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<{
    kind: 'match' | 'gold' | 'pass' | 'like';
    text: string;
  } | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<'left' | 'right' | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  const gestureRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    axis: 'pending' | 'horizontal' | 'vertical';
    moved: boolean;
    tapZone: 'prev' | 'next' | null;
    lastX: number;
    lastY: number;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    axis: 'pending',
    moved: false,
    tapZone: null,
    lastX: 0,
    lastY: 0,
  });

  const deckRef = useRef<HTMLDivElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  const current = sampleProfiles[index % sampleProfiles.length];
  const nextProfile = sampleProfiles[(index + 1) % sampleProfiles.length];
  const activePhoto = current.photos[photoIdx % current.photos.length];

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const commitSwipe = useCallback(
    (action: 'pass' | 'like') => {
      if (exitDir) return;
      const dir = action === 'like' ? 'right' : 'left';
      setExitDir(dir);
      setIsDragging(false);
      exitTimerRef.current = window.setTimeout(() => {
        if (action === 'like') {
          const nextLikes = likesCount + 1;
          setLikesCount(nextLikes);
          if (nextLikes % 2 === 0) {
            setLastFeedback({
              kind: 'match',
              text: `Mutual match with ${current.name} · 1-tap date spot ready`,
            });
          } else {
            setLastFeedback({ kind: 'like', text: `Liked ${current.name} · IRL window synced` });
          }
        } else {
          setLastFeedback({ kind: 'pass', text: `Passed on ${current.name}` });
        }
        setIndex(prev => (prev + 1) % sampleProfiles.length);
        setPhotoIdx(0);
        setDrag({ x: 0, y: 0 });
        setExitDir(null);
      }, 220);
    },
    [current.name, exitDir, likesCount]
  );

  function handleGoldPerk(perk: 'Rewind' | 'Super Like') {
    setLastFeedback({
      kind: 'gold',
      text:
        perk === 'Super Like'
          ? 'Earn free weekly Super Likes for verified replies, or get unlimited via VELO Gold.'
          : 'Rewind recovers accidental passes anytime inside VELO Gold.',
    });
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (exitDir) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement;
    const tapZoneEl = target.closest('[data-tap-zone]') as HTMLElement | null;
    if (!tapZoneEl && target.closest('button, a')) return;

    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      axis: 'pending',
      moved: false,
      tapZone: (tapZoneEl?.dataset.tapZone as 'prev' | 'next' | undefined) ?? null,
      lastX: 0,
      lastY: 0,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const g = gestureRef.current;
    if (g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (g.axis === 'pending') {
      if (absX < 7 && absY < 7) return;
      if (absY > absX * 1.15) {
        g.axis = 'vertical';
        g.pointerId = null;
        return;
      }
      g.axis = 'horizontal';
      g.moved = true;
      setIsDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }

    if (g.axis === 'horizontal') {
      g.lastX = dx;
      g.lastY = dy * 0.22;
      setDrag({ x: dx, y: dy * 0.22 });
    }
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    const g = gestureRef.current;
    if (g.pointerId !== event.pointerId) return;
    const wasHorizontal = g.axis === 'horizontal';
    const tapZone = g.tapZone;
    const dx = g.lastX;
    const elapsed = Math.max(16, performance.now() - g.startTime);
    const velocity = dx / elapsed;

    g.pointerId = null;
    g.axis = 'pending';
    setIsDragging(false);

    if (wasHorizontal) {
      if (dx > SWIPE_COMMIT_PX || (velocity > SWIPE_VELOCITY_PX_MS && dx > 34)) {
        commitSwipe('like');
      } else if (dx < -SWIPE_COMMIT_PX || (velocity < -SWIPE_VELOCITY_PX_MS && dx < -34)) {
        commitSwipe('pass');
      } else {
        setDrag({ x: 0, y: 0 });
      }
      return;
    }

    if (tapZone && current.photos.length > 1) {
      setPhotoIdx(prev =>
        tapZone === 'next' ? (prev + 1) % current.photos.length : prev === 0 ? current.photos.length - 1 : prev - 1
      );
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      commitSwipe('pass');
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      commitSwipe('like');
    }
  }

  const progress = Math.min(1, Math.abs(drag.x) / 100);
  const likeOpacity = exitDir === 'right' ? 1 : drag.x > 16 ? Math.min(1, (drag.x - 16) / 70) : 0;
  const passOpacity = exitDir === 'left' ? 1 : drag.x < -16 ? Math.min(1, (-drag.x - 16) / 70) : 0;

  const backScale = exitDir ? 1 : 0.945 + progress * 0.055;
  const backOpacity = exitDir ? 1 : 0.58 + progress * 0.42;

  const cardTransform =
    exitDir === 'right'
      ? 'translate3d(130%, 24px, 0) rotate(18deg)'
      : exitDir === 'left'
        ? 'translate3d(-130%, 24px, 0) rotate(-18deg)'
        : `translate3d(${drag.x}px, ${drag.y + Math.abs(drag.x) * 0.04}px, 0) rotate(${drag.x * 0.045}deg)`;

  return (
    <div
      className="lp-deck-wrap"
      ref={deckRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Interactive swipe card preview. Drag left to pass, drag right to like, or use arrow keys."
    >
      <div className="lp-deck-stage">
        <div
          className="lp-card-back"
          aria-hidden="true"
          style={{
            transform: `scale(${backScale}) translateY(${exitDir ? 0 : 12 * (1 - progress)}px)`,
            opacity: backOpacity,
            transition: isDragging ? 'none' : 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
          }}
        >
          <Image
            src={nextProfile.photos[0].src}
            alt=""
            fill
            loading="lazy"
            quality={72}
            sizes="(max-width: 960px) 92vw, 400px"
            style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
            referrerPolicy="no-referrer"
          />
        </div>

        <article
          key={current.id}
          className={`lp-card-front${isDragging ? ' is-dragging' : ''}`}
          style={{
            transform: cardTransform,
            opacity: exitDir ? 0 : 1,
            transition: isDragging
              ? 'none'
              : 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 210ms ease',
            touchAction: 'pan-y',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          <div className="lp-card-media">
            {!broken[`${current.id}-${photoIdx}`] ? (
              <Image
                src={activePhoto.src}
                alt={activePhoto.alt}
                fill
                priority={index === 0 && photoIdx === 0}
                quality={82}
                draggable={false}
                sizes="(max-width: 960px) 92vw, 400px"
                style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                referrerPolicy="no-referrer"
                onError={() => setBroken(prev => ({ ...prev, [`${current.id}-${photoIdx}`]: true }))}
              />
            ) : (
              <div className="lp-card-fallback">{current.name.slice(0, 1)}</div>
            )}

            <div className="lp-card-bars" aria-hidden="true">
              {current.photos.map((_, idx) => (
                <span key={idx} className={idx === photoIdx % current.photos.length ? 'is-active' : ''} />
              ))}
            </div>

            <div className="lp-card-taps" aria-hidden="true">
              <div data-tap-zone="prev" />
              <div data-tap-zone="next" />
            </div>

            <div
              className="lp-card-tint is-like"
              aria-hidden="true"
              style={{ opacity: likeOpacity * 0.42 }}
            />
            <div
              className="lp-card-tint is-pass"
              aria-hidden="true"
              style={{ opacity: passOpacity * 0.42 }}
            />

            <span
              className="lp-stamp is-like"
              aria-hidden="true"
              style={{
                opacity: likeOpacity,
                transform: `rotate(-12deg) scale(${0.86 + likeOpacity * 0.14})`,
              }}
            >
              LIKE
            </span>
            <span
              className="lp-stamp is-pass"
              aria-hidden="true"
              style={{
                opacity: passOpacity,
                transform: `rotate(12deg) scale(${0.86 + passOpacity * 0.14})`,
              }}
            >
              NOPE
            </span>

            <div className="lp-card-scrim" aria-hidden="true" />

            <div className="lp-card-copy">
              <div className="lp-card-meta tabular-nums">
                <span>{current.city}</span>
                <span aria-hidden="true">·</span>
                <span>{current.distanceKm} km</span>
                <span aria-hidden="true">·</span>
                <span>{current.reliability}</span>
                <span aria-hidden="true">·</span>
                <span>3D Verified</span>
              </div>
              <h2 className="lp-card-name tabular-nums">
                {current.name}, {current.age}
              </h2>
              <p className="lp-card-irl">{current.irlWindow}</p>
              <p className="lp-card-prompt">
                <strong>{current.vouchAuthor}: </strong>“{current.vouchQuote}”
              </p>
            </div>
          </div>

          <div className="lp-card-dock">
            <button
              type="button"
              className="lp-dock-btn is-sm is-gold"
              onClick={() => handleGoldPerk('Rewind')}
              aria-label="Rewind pass (VELO Gold)"
              title="Rewind · VELO Gold"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>

            <button
              type="button"
              className={`lp-dock-btn is-lg is-pass${passOpacity > 0.25 ? ' is-armed' : ''}`}
              onClick={() => commitSwipe('pass')}
              aria-label={`Pass on ${current.name}`}
              style={passOpacity > 0 ? { transform: `scale(${1 + passOpacity * 0.12})` } : undefined}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>

            <button
              type="button"
              className="lp-dock-btn is-sm is-super"
              onClick={() => handleGoldPerk('Super Like')}
              aria-label={`Super Like ${current.name}`}
              title="Super Like · Earn weekly or VELO Gold"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                <path d="m12 2.4 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9L12 2.4Z" />
              </svg>
            </button>

            <button
              type="button"
              className={`lp-dock-btn is-lg is-like${likeOpacity > 0.25 ? ' is-armed' : ''}`}
              onClick={() => commitSwipe('like')}
              aria-label={`Like ${current.name}`}
              style={likeOpacity > 0 ? { transform: `scale(${1 + likeOpacity * 0.12})` } : undefined}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </button>
          </div>
        </article>
      </div>

      <div className="lp-deck-status" role="status" aria-live="polite">
        {lastFeedback?.kind === 'match' ? (
          <div className="lp-deck-match-bar">
            <span>{lastFeedback.text}</span>
            <Link href="/auth" className="lp-inline-cta">
              Open chat ↗
            </Link>
          </div>
        ) : lastFeedback ? (
          <p className={`lp-deck-hint is-${lastFeedback.kind}`}>{lastFeedback.text}</p>
        ) : (
          <p className="lp-deck-hint">Swipe left to pass · Swipe right to like · Tap photo to browse</p>
        )}
      </div>
    </div>
  );
}
