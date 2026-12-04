'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';

const sampleProfiles = [
  {
    id: 'amara',
    name: 'Amara',
    age: 26,
    city: 'Nairobi',
    image: amaraPortrait,
    alt: 'Amara seated in a sunlit gallery cafe in Nairobi',
    promptLabel: 'My ideal Sunday',
    promptAnswer: 'Quiet gallery mornings, single-origin coffee, and an unhurried walk.',
    bio: 'Contemporary art curator who values depth, warmth, and effortless humor.',
  },
  {
    id: 'ethan',
    name: 'Ethan',
    age: 29,
    city: 'Mombasa',
    image: ethanPortrait,
    alt: 'Ethan on a coastal stone terrace at twilight in Mombasa',
    promptLabel: 'I’m known for',
    promptAnswer: 'Cooking coastal seafood from scratch and actually listening.',
    bio: 'Coastal architect who loves ocean air, good architecture, and late-night vinyl.',
  },
  {
    id: 'zuri',
    name: 'Zuri',
    age: 25,
    city: 'Kisumu',
    image: zuriPortrait,
    alt: 'Zuri inside a warm vinyl listening lounge in Kisumu',
    promptLabel: 'Looking for',
    promptAnswer: 'Someone spontaneous for weekend road trips and acoustic nights.',
    bio: 'Vinyl collector, foodie, and big believer in skipping small talk.',
  },
];

export default function LandingDeckPreview() {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [likesCount, setLikesCount] = useState(0);
  const [matchedName, setMatchedName] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);
  const pointerStartX = useRef<number | null>(null);

  const current = sampleProfiles[index % sampleProfiles.length];
  const nextProfile = sampleProfiles[(index + 1) % sampleProfiles.length];

  function triggerDecision(action: 'pass' | 'like') {
    if (exitDirection) return;
    setExitDirection(action === 'like' ? 'right' : 'left');
    window.setTimeout(() => {
      setHistory(prev => [...prev, index]);
      if (action === 'like') {
        const nextLikes = likesCount + 1;
        setLikesCount(nextLikes);
        if (nextLikes % 2 === 0) {
          setMatchedName(current.name);
        }
      }
      setIndex(prev => (prev + 1) % sampleProfiles.length);
      setDragOffset(0);
      setExitDirection(null);
    }, 180);
  }

  function handleRewind() {
    if (!history.length || exitDirection) return;
    const prevIndex = history[history.length - 1];
    setHistory(prev => prev.slice(0, -1));
    setIndex(prevIndex);
    setMatchedName(null);
    setDragOffset(0);
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    pointerStartX.current = event.clientX;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (pointerStartX.current === null) return;
    setDragOffset(event.clientX - pointerStartX.current);
  }

  function onPointerUp() {
    if (pointerStartX.current === null) return;
    const delta = dragOffset;
    pointerStartX.current = null;
    setIsDragging(false);
    if (delta > 72) {
      triggerDecision('like');
    } else if (delta < -72) {
      triggerDecision('pass');
    } else {
      setDragOffset(0);
    }
  }

  const swipeStamp =
    exitDirection === 'right' || dragOffset > 36
      ? 'like'
      : exitDirection === 'left' || dragOffset < -36
        ? 'pass'
        : null;

  const cardTransform =
    exitDirection === 'right'
      ? 'translate3d(115%, 18px, 0) rotate(12deg)'
      : exitDirection === 'left'
        ? 'translate3d(-115%, 18px, 0) rotate(-12deg)'
        : `translate3d(${dragOffset}px, ${Math.abs(dragOffset) * 0.06}px, 0) rotate(${dragOffset * 0.035}deg)`;

  return (
    <div className="hero-deck-wrap">
      <div className="deck-stack-container">
        <div className="dating-card-back" aria-hidden="true">
          <Image src={nextProfile.image} alt="" sizes="360px" />
        </div>

        <div
          className="dating-card-preview"
          style={{
            transform: cardTransform,
            opacity: exitDirection ? 0 : 1,
            transition: isDragging
              ? 'none'
              : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
            touchAction: 'pan-y',
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="dating-card-photo">
            <Image
              src={current.image}
              alt={current.alt}
              priority
              draggable={false}
              sizes="(max-width: 960px) 92vw, 380px"
            />
            <div className="dating-card-progress" aria-hidden="true">
              {sampleProfiles.map((item, idx) => (
                <span key={item.id} className={idx === index % sampleProfiles.length ? 'active' : ''} />
              ))}
            </div>

            {swipeStamp === 'like' && (
              <span className="swipe-stamp swipe-stamp-like">LIKE</span>
            )}
            {swipeStamp === 'pass' && (
              <span className="swipe-stamp swipe-stamp-pass">PASS</span>
            )}

            <div className="dating-card-scrim" />
            <div className="dating-card-overlay">
              <div className="dating-card-headline">
                <h2 className="tabular-nums">
                  {current.name}, {current.age}
                </h2>
                <span className="dating-card-city">{current.city}</span>
              </div>
              <div className="dating-card-prompt">
                <small>{current.promptLabel}</small>
                <p>{current.promptAnswer}</p>
              </div>
            </div>
          </div>

          <div className="dating-card-controls">
            <button
              type="button"
              className="circle-action circle-pass"
              onClick={() => triggerDecision('pass')}
              aria-label={`Pass on ${current.name}`}
            >
              ✕
            </button>
            <button
              type="button"
              className="circle-action circle-rewind"
              onClick={handleRewind}
              disabled={!history.length}
              aria-label="Rewind last pass"
              title="Rewind · VELO Gold"
            >
              ↩
            </button>
            <button
              type="button"
              className="circle-action circle-like"
              onClick={() => triggerDecision('like')}
              aria-label={`Like ${current.name}`}
            >
              ♥
            </button>
          </div>
        </div>
      </div>

      {matchedName ? (
        <div className="deck-match-toast" role="status">
          <span>
            It’s a match with <strong>{matchedName}</strong>!
          </span>
          <Link href="/auth" className="deck-match-link">
            Start chatting ↗
          </Link>
        </div>
      ) : (
        <p className="deck-caption">Drag card left/right or tap ✕ · ↩ Rewind · ♥</p>
      )}
    </div>
  );
}
