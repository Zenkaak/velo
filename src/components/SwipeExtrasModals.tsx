'use client';

import { useState } from 'react';
import Image from 'next/image';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import type { VeloFriend } from '@/lib/velo-local';

export function GroupHangoutsSheet({
  activeTopic,
  onSelectTopic,
  onTryMode,
  onClose,
}: {
  activeTopic: string;
  onSelectTopic: (topic: string) => void;
  onTryMode: () => void;
  onClose: () => void;
}) {
  const topics = [
    { id: 'Trivia Night', sub: 'Teams & rooftop games' },
    { id: 'Rooftop Drinks', sub: 'Weekend chill groups' },
    { id: 'Coffee & Gallery', sub: 'Casual art walks' },
    { id: 'Live Music', sub: 'Concerts & vinyl bars' },
  ];

  return (
    <div className="hangouts-sheet" role="dialog" aria-modal="true" aria-label="Group Hangouts">
      <div className="hangouts-topbar">
        <button type="button" className="hangouts-close-btn" onClick={onClose} aria-label="Close Group Hangouts">
          ×
        </button>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>
          Group Hangouts
        </span>
        <span style={{ width: 36 }} aria-hidden="true" />
      </div>

      <div className="hangouts-body">
        <div className="hangouts-collage" aria-hidden="true">
          <div className="hangouts-collage-card left">
            <Image src={ethanPortrait} alt="" fill sizes="120px" />
          </div>
          <div className="hangouts-collage-card center">
            <Image src={amaraPortrait} alt="" fill sizes="120px" />
          </div>
          <div className="hangouts-collage-card right">
            <Image src={zuriPortrait} alt="" fill sizes="120px" />
          </div>
          <span className="hangouts-mini-badge nope">✕</span>
          <span className="hangouts-mini-badge heart">♥</span>
        </div>

        <span className="hangouts-new-pill">NEW</span>
        <h2>Go out with friends. Meet new people.</h2>
        <p>
          Create a hangout plan or join local groups heading out for trivia, coffee, live music, and weekend meetups.
        </p>

        <div className="hangouts-groups-row">
          {topics.map(topic => (
            <button
              key={topic.id}
              type="button"
              className={`hangouts-topic-card${activeTopic === topic.id ? ' active' : ''}`}
              onClick={() => onSelectTopic(topic.id)}
            >
              <strong>{topic.id}</strong>
              <span>{topic.sub}</span>
            </button>
          ))}
        </div>

        <button type="button" className="hangouts-cta-white" onClick={onTryMode}>
          Try Group Hangouts
        </button>
      </div>
    </div>
  );
}

export function FriendsSheet({
  friends,
  onAddFriend,
  onRemoveFriend,
  onClose,
}: {
  friends: VeloFriend[];
  onAddFriend: (friend: VeloFriend) => void;
  onRemoveFriend: (id: string) => void;
  onClose: () => void;
}) {
  const [nameDraft, setNameDraft] = useState('');
  const [vibeDraft, setVibeDraft] = useState('Rooftop drinks & trivia');
  const [copiedNotice, setCopiedNotice] = useState('');

  async function copyInvite() {
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://velo.app';
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join me on VELO Double Date', url: shareUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedNotice('Double Date invite link copied to clipboard!');
      }
    } catch {
      // User dismissed share
    }
  }

  return (
    <div className="friends-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Double Date Friends">
      <div className="prefs-sheet-topbar">
        <button
          type="button"
          className="btn-text-action"
          onClick={onClose}
          style={{ color: 'var(--ink)', fontWeight: 700, fontSize: 15 }}
        >
          ← Friends
        </button>
        <button
          type="button"
          className="btn-text-action"
          style={{ color: '#e11d48', fontWeight: 700 }}
          onClick={() => void copyInvite()}
        >
          Invite a friend +
        </button>
      </div>

      <div className="friends-sheet-body">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>
            Double Date Friends{' '}
            <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {friends.length}/3
            </span>
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
          You can pair up with max. 3 of your friends on Double Date.
        </p>

        {copiedNotice && (
          <p className="banner-notice" role="status" style={{ margin: 0 }}>
            {copiedNotice}
          </p>
        )}

        <div className="friends-slots-row">
          {[0, 1, 2].map(slotIdx => {
            const friend = friends[slotIdx];
            return friend ? (
              <div key={friend.id} className="friends-slot-card filled">
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'var(--brand-gradient)',
                    color: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 800,
                    fontSize: 16,
                  }}
                >
                  {friend.name.slice(0, 1).toUpperCase()}
                </div>
                <strong style={{ fontSize: 13 }}>{friend.name}</strong>
                <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{friend.vibe}</span>
                <button
                  type="button"
                  className="btn-text-action"
                  style={{ fontSize: 11, color: '#e11d48' }}
                  onClick={() => onRemoveFriend(friend.id)}
                >
                  Remove
                </button>
              </div>
            ) : (
              <div key={slotIdx} className="friends-slot-card">
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    color: 'var(--ink-muted)',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    fontSize: 18,
                  }}
                >
                  +
                </div>
                <strong style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Empty slot</strong>
                <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Add friend</span>
              </div>
            );
          })}
        </div>

        {friends.length === 0 ? (
          <div className="friends-empty-card">
            <div style={{ fontSize: 38 }} aria-hidden="true">
              🥂
            </div>
            <h3 style={{ margin: 0, fontSize: 20 }}>Invite friends to match with Double Date.</h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', maxWidth: 320 }}>
              When your friend joins your pair, you’ll unlock paired profiles in Swipe and group chat together.
            </p>
            <button type="button" className="btn-dark-pill" style={{ maxWidth: 240 }} onClick={() => void copyInvite()}>
              Invite friends
            </button>
          </div>
        ) : null}

        {friends.length < 3 && (
          <form
            className="pref-card"
            style={{ display: 'grid', gap: 10 }}
            onSubmit={e => {
              e.preventDefault();
              if (!nameDraft.trim()) return;
              onAddFriend({
                id: `${Date.now()}`,
                name: nameDraft.trim(),
                handle: `@${nameDraft.trim().toLowerCase().replace(/\s+/g, '')}`,
                vibe: vibeDraft.trim() || 'Cocktail bar & trivia',
              });
              setNameDraft('');
            }}
          >
            <strong style={{ fontSize: 14 }}>Pair a friend right now</strong>
            <input
              value={nameDraft}
              onChange={e => setNameDraft(e.target.value)}
              placeholder="Friend’s first name (e.g. Leo)"
              maxLength={30}
            />
            <input
              value={vibeDraft}
              onChange={e => setVibeDraft(e.target.value)}
              placeholder="Our vibe (e.g. Rooftop drinks, happy hour)"
              maxLength={60}
            />
            <button type="submit" className="btn-primary">
              Add to Double Date ({friends.length}/3)
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function PhotoPromptSheet({
  selectedTitle,
  caption,
  onSave,
  onClose,
}: {
  selectedTitle: string;
  caption: string;
  onSave: (title: string, caption: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(selectedTitle || 'Me 80% of the time');
  const [note, setNote] = useState(caption || '');
  const prompts = [
    { title: 'Me 80% of the time', sub: 'Coffee in hand, camera ready' },
    { title: 'My Sunday morning', sub: 'Farmers market & playlist' },
    { title: 'Green flag I look for', sub: 'Good energy & curiosity' },
    { title: 'Currently obsessed with', sub: 'Sunset rooftop spots' },
  ];

  return (
    <div
      className="photo-prompt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Say more about yourself"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="photo-prompt-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 20, color: '#fff' }}>Say more about yourself</h2>
          <button type="button" className="hangouts-close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p style={{ margin: '6px 0 0', fontSize: 13, color: 'rgba(255,255,255,0.72)' }}>
          Add a photo prompt to your profile card so matches have an instant conversation starter.
        </p>

        <div className="photo-prompt-cards">
          {prompts.map(item => (
            <button
              key={item.title}
              type="button"
              className={`photo-prompt-tile${title === item.title ? ' selected' : ''}`}
              onClick={() => setTitle(item.title)}
            >
              <strong>{item.title}</strong>
              <span>{item.sub}</span>
            </button>
          ))}
        </div>

        <form
          style={{ display: 'grid', gap: 12 }}
          onSubmit={e => {
            e.preventDefault();
            onSave(title, note.trim() || 'Always ready for spontaneous coffee & sunset walks.');
          }}
        >
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Write your caption..."
            maxLength={140}
            style={{
              background: 'rgba(255,255,255,0.08)',
              borderColor: 'rgba(255,255,255,0.18)',
              color: '#fff',
            }}
          />
          <button type="submit" className="btn-primary" style={{ width: '100%' }}>
            Add photo prompt
          </button>
        </form>
      </div>
    </div>
  );
}

export function BoostSheet({
  boostActive,
  onActivate,
  onClose,
}: {
  boostActive: boolean;
  onActivate: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="report-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="report-dialog" role="dialog" aria-modal="true" style={{ textAlign: 'center' }}>
        <button type="button" className="report-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)',
            color: '#fff',
            display: 'grid',
            placeItems: 'center',
            margin: '4px auto 12px',
          }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
          </svg>
        </div>
        <span className="eyebrow-line">VELO Free Boost</span>
        <h2>Get more views with Boost</h2>
        <p className="report-lead">
          {boostActive
            ? 'Your profile spotlight is currently active for the next 30 minutes!'
            : 'Spotlight your profile at the top of nearby members’ discovery decks for 30 minutes—completely free.'}
        </p>
        <button
          type="button"
          className="btn-primary"
          style={{ width: '100%', background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)' }}
          onClick={() => {
            onActivate();
            onClose();
          }}
        >
          {boostActive ? 'Boost Active ✓' : 'Activate Free Boost ⚡'}
        </button>
      </section>
    </div>
  );
}
