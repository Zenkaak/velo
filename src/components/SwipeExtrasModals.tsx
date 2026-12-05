'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import Image from 'next/image';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import type { VeloFriend } from '@/lib/velo-local';
import { HangoutsSkeleton } from '@/components/VeloLoader';

export type HangoutEventCard = {
  id: string;
  title: string;
  topic: string;
  city: string;
  starts_at: string;
  details: string;
};

export type VeloTierId = 'platinum' | 'gold' | 'plus';
export type BoostKind = 'boost' | 'primetime' | 'super';

export const PASSPORT_CITIES = [
  'Nairobi',
  'Mombasa',
  'Kisumu',
  'Nakuru',
  'Cape Town',
  'London',
  'Lagos',
  'New York',
];

export function GroupHangoutsSheet({
  activeTopic,
  events = [],
  joinedEventIds = [],
  loadingEvents = false,
  onSelectTopic,
  onCreateEvent = async () => {},
  onJoinEvent = async () => {},
  onTryMode,
  onClose,
}: {
  activeTopic: string;
  events?: HangoutEventCard[];
  joinedEventIds?: string[];
  loadingEvents?: boolean;
  onSelectTopic: (topic: string) => void;
  onCreateEvent?: (event: { title: string; topic: string; city: string; starts_at: string; details: string }) => Promise<void>;
  onJoinEvent?: (eventId: string) => Promise<void>;
  onTryMode: () => void;
  onClose: () => void;
}) {
  const topics = [
    { id: 'Trivia Night', sub: 'Teams & rooftop games' },
    { id: 'Rooftop Drinks', sub: 'Weekend chill groups' },
    { id: 'Coffee & Gallery', sub: 'Casual art walks' },
    { id: 'Live Music', sub: 'Concerts & vinyl bars' },
  ];
  const [title, setTitle] = useState('');
  const [city, setCity] = useState('');
  const [details, setDetails] = useState('');
  const [startsAt, setStartsAt] = useState(() => {
    const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
    date.setMinutes(0, 0, 0);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  return (
    <div className="hangouts-sheet" role="dialog" aria-modal="true" aria-label="Group Hangouts">
      <div className="hangouts-topbar">
        <button type="button" className="hangouts-close-btn" onClick={onClose} aria-label="Close Group Hangouts">
          ×
        </button>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>Group Hangouts</span>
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
        <span className="hangouts-new-pill">MEET PEOPLE</span>
        <h2>Go out with friends. Meet new people.</h2>
        <p>Publish a real plan, invite people nearby, and join other groups heading out. Romance is optional.</p>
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
        <form
          className="pref-card"
          style={{ display: 'grid', gap: 10, marginTop: 16 }}
          onSubmit={async event => {
            event.preventDefault();
            if (!title.trim() || !city.trim() || !startsAt) return;
            setSaving(true);
            setFormError('');
            try {
              await onCreateEvent({
                title: title.trim(),
                topic: activeTopic,
                city: city.trim(),
                starts_at: new Date(startsAt).toISOString(),
                details: details.trim(),
              });
              setTitle('');
              setDetails('');
            } catch (error) {
              setFormError(error instanceof Error ? error.message : 'Could not publish your hangout.');
            } finally {
              setSaving(false);
            }
          }}
        >
          <strong>Host a hangout</strong>
          <input
            value={title}
            onChange={event => setTitle(event.target.value)}
            placeholder="What are you planning? (e.g. Friday rooftop meetup)"
            maxLength={80}
            required
          />
          <input
            value={city}
            onChange={event => setCity(event.target.value)}
            placeholder="City or neighbourhood"
            maxLength={100}
            required
          />
          <input type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} required />
          <textarea
            value={details}
            onChange={event => setDetails(event.target.value)}
            placeholder="Add a few details (optional)"
            maxLength={1000}
            rows={3}
          />
          {formError && (
            <p className="banner-error" role="alert">
              {formError}
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Publishing…' : 'Publish hangout +'}
          </button>
        </form>
        <div style={{ display: 'grid', gap: 10, marginTop: 20 }}>
          <h3 style={{ margin: 0, color: '#fff' }}>Upcoming hangouts</h3>
          {loadingEvents ? (
            <HangoutsSkeleton count={2} />
          ) : events.length === 0 ? (
            <p>No upcoming hangouts yet. Be the first to host one.</p>
          ) : (
            events.map(item => {
              const joined = joinedEventIds.includes(item.id);
              return (
                <article key={item.id} className="hangouts-topic-card" style={{ display: 'grid', gap: 6 }}>
                  <strong>{item.title}</strong>
                  <span>
                    {item.topic} · {item.city}
                  </span>
                  <span>{new Date(item.starts_at).toLocaleString()}</span>
                  {item.details && <span>{item.details}</span>}
                  <button type="button" className="hangouts-cta-white" disabled={joined} onClick={() => void onJoinEvent(item.id)}>
                    {joined ? 'Joined ✓' : 'Join hangout'}
                  </button>
                </article>
              );
            })
          )}
        </div>
        <button type="button" className="hangouts-cta-white" style={{ marginTop: 16 }} onClick={onTryMode}>
          Return to swipe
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
  onOpenGold,
  onClose,
}: {
  boostActive: boolean;
  onOpenGold?: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<BoostKind>('boost');
  const [boostPack, setBoostPack] = useState<10 | 5 | 1>(5);
  const [primePack, setPrimePack] = useState<5 | 3 | 1>(3);
  const [superPack, setSuperPack] = useState<12 | 6 | 3>(12);

  const boostPacks = [
    { count: 10 as const, tag: 'Best Value', save: 'Save 13%', title: '10 Boosts', unit: 'KES520.00/ea', total: 'KES5,200.00' },
    { count: 5 as const, tag: 'Popular', save: 'Save 13%', title: '5 Boosts', unit: 'KES520.00/ea', total: 'KES2,600.00' },
    { count: 1 as const, tag: '', save: '', title: '1 Boost', unit: 'KES600.00', total: 'KES600.00' },
  ];

  const primePacks = [
    { count: 5 as const, tag: '', save: 'Save 24%', title: '5 Primetime Boosts', unit: 'KES1,680.00/ea', total: 'KES8,400.00' },
    { count: 3 as const, tag: '', save: 'Save 11%', title: '3 Primetime Boosts', unit: 'KES1,966.60/ea', total: 'KES5,900.00' },
    { count: 1 as const, tag: '', save: '', title: '1 Primetime Boost', unit: 'KES2,200.00', total: 'KES2,200.00' },
  ];

  const superPacks = [
    { hours: 12 as const, tag: 'Best Value', save: 'Save 33%', title: '12 hours', price: 'KES14,000.00' },
    { hours: 6 as const, tag: 'Popular', save: 'Save 30%', title: '6 hours', price: 'KES7,300.00' },
    { hours: 3 as const, tag: '', save: '', title: '3 hours', price: 'KES5,200.00' },
  ];

  const activeBoostPack = boostPacks.find(p => p.count === boostPack) ?? boostPacks[1];
  const activePrimePack = primePacks.find(p => p.count === primePack) ?? primePacks[1];
  const activeSuperPack = superPacks.find(p => p.hours === superPack) ?? superPacks[0];


  return (
    <div
      className="report-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="report-dialog" role="dialog" aria-modal="true" aria-label="Profile Boosts" style={{ textAlign: 'center' }}>
        <button type="button" className="report-close" onClick={onClose} aria-label="Close">
          ×
        </button>

        <div className="boost-tabs-row" role="tablist" aria-label="Boost modes">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'boost'}
            className={`boost-tab-btn${mode === 'boost' ? ' active' : ''}`}
            onClick={() => setMode('boost')}
          >
            Boost
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'primetime'}
            className={`boost-tab-btn${mode === 'primetime' ? ' active' : ''}`}
            onClick={() => setMode('primetime')}
          >
            Primetime Boost
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'super'}
            className={`boost-tab-btn${mode === 'super' ? ' active' : ''}`}
            onClick={() => setMode('super')}
          >
            Super Boost
          </button>
        </div>

        <div
          style={{
            width: 50,
            height: 50,
            borderRadius: '50%',
            background:
              mode === 'primetime'
                ? 'linear-gradient(135deg, #ec4899 0%, #9333ea 100%)'
                : mode === 'super'
                  ? 'linear-gradient(135deg, #d946ef 0%, #7c3aed 100%)'
                  : 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)',
            color: '#fff',
            display: 'grid',
            placeItems: 'center',
            margin: '4px auto 10px',
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
          </svg>
        </div>

        <h2>{mode === 'boost' ? 'Be Seen' : mode === 'primetime' ? 'Try at Primetime' : 'Boost for Longer'}</h2>
        <p className="report-lead" style={{ marginBottom: 10 }}>
          {boostActive
            ? 'Your Boost is currently active and placing your card at the front of Swipe.'
            : mode === 'boost'
              ? 'Be a top profile in your area for 30 minutes to get more Likes.'
              : mode === 'primetime'
                ? 'We boost you when the most users are active, so you’re seen by more potential matches.'
                : 'Super Boost keeps you front and center for longer, giving you more opportunities to connect.'}
        </p>

        <div style={{ display: 'grid', gap: 8, margin: '12px 0' }}>
          {mode === 'boost' &&
            boostPacks.map(pack => (
              <button
                key={pack.count}
                type="button"
                className={`location-row-card${boostPack === pack.count ? ' active' : ''}`}
                onClick={() => setBoostPack(pack.count)}
              >
                <div>
                  {(pack.tag || pack.save) && (
                    <div style={{ display: 'flex', gap: 6, marginBottom: 3 }}>
                      {pack.tag && <span style={{ fontSize: 10, fontWeight: 800, color: '#7c3aed' }}>{pack.tag}</span>}
                      {pack.save && <span style={{ fontSize: 10, fontWeight: 800, color: '#059669' }}>{pack.save}</span>}
                    </div>
                  )}
                  <strong style={{ fontSize: 15 }}>{pack.title}</strong>
                </div>
                <strong className="tabular-nums" style={{ fontSize: 14 }}>{pack.unit}</strong>
              </button>
            ))}

          {mode === 'primetime' &&
            primePacks.map(pack => (
              <button
                key={pack.count}
                type="button"
                className={`location-row-card${primePack === pack.count ? ' active' : ''}`}
                onClick={() => setPrimePack(pack.count)}
              >
                <div>
                  {pack.save && (
                    <span style={{ display: 'block', fontSize: 10, fontWeight: 800, color: '#c026d3', marginBottom: 2 }}>
                      {pack.save}
                    </span>
                  )}
                  <strong style={{ fontSize: 15 }}>{pack.title}</strong>
                </div>
                <strong className="tabular-nums" style={{ fontSize: 14 }}>{pack.unit}</strong>
              </button>
            ))}

          {mode === 'super' &&
            superPacks.map(pack => (
              <button
                key={pack.hours}
                type="button"
                className={`location-row-card${superPack === pack.hours ? ' active' : ''}`}
                onClick={() => setSuperPack(pack.hours)}
              >
                <div>
                  {(pack.tag || pack.save) && (
                    <div style={{ display: 'flex', gap: 6, marginBottom: 3 }}>
                      {pack.tag && <span style={{ fontSize: 10, fontWeight: 800, color: '#7c3aed' }}>{pack.tag}</span>}
                      {pack.save && <span style={{ fontSize: 10, fontWeight: 800, color: '#059669' }}>{pack.save}</span>}
                    </div>
                  )}
                  <strong style={{ fontSize: 15 }}>{pack.title}</strong>
                </div>
                <strong className="tabular-nums" style={{ fontSize: 14 }}>{pack.price}</strong>
              </button>
            ))}
        </div>

        {mode !== 'super' ? (
          <div className="location-row-card" style={{ marginBottom: 14, background: '#fffbeb', borderColor: '#fde68a' }}>
            <div>
              <strong style={{ display: 'block', fontSize: 13 }}>Get VELO Gold</strong>
              <span style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>Get 1 Free Boost Every Month</span>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 32, padding: '4px 12px', fontSize: 12 }}
              onClick={() => {
                onClose();
                onOpenGold?.();
              }}
            >
              Select
            </button>
          </div>
        ) : (
          <p style={{ fontSize: 12, color: 'var(--ink-muted)', margin: '0 0 12px' }}>For subscribers only.</p>
        )}

        <button type="button" className="btn-dark-pill" style={{ width: '100%' }} disabled>
          Payments coming soon
        </button>
        <p style={{ fontSize: 12, color: 'var(--ink-muted)', margin: '9px 0 0' }}>
          Boosts activate only after a verified payment. Checkout is not connected yet.
        </p>
      </section>
    </div>
  );
}

export function SuperLikesSheet({
  onOpenPlatinum,
  onClose,
}: {
  onOpenPlatinum?: () => void;
  onClose: () => void;
}) {
  const [pack, setPack] = useState<30 | 15 | 3>(15);
  const packs = [
    { count: 30 as const, tag: 'Best Value · Save 37%', unit: 'KES240.00/ea', total: 'KES7,200.00' },
    { count: 15 as const, tag: 'Popular · Save 21%', unit: 'KES300.00/ea', total: 'KES4,500.00' },
    { count: 3 as const, tag: '', unit: 'KES380.00/ea', total: 'KES1,140.00' },
  ];

  return (
    <div
      className="report-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="report-dialog" role="dialog" aria-modal="true" aria-label="Get Super Likes" style={{ textAlign: 'center' }}>
        <button type="button" className="report-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div
          style={{
            width: 50,
            height: 50,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
            color: '#fff',
            display: 'grid',
            placeItems: 'center',
            margin: '4px auto 10px',
            fontSize: 22,
          }}
          aria-hidden="true"
        >
          ★
        </div>
        <h2>Stand out with Super Like</h2>
        <p className="report-lead">You’re 3x more likely to get a match when you send a Super Like.</p>

        <div style={{ display: 'grid', gap: 8, margin: '12px 0' }}>
          {packs.map(item => (
            <button
              key={item.count}
              type="button"
              className={`location-row-card${pack === item.count ? ' active' : ''}`}
              onClick={() => setPack(item.count)}
            >
              <div>
                {item.tag && (
                  <span style={{ display: 'block', fontSize: 10, fontWeight: 800, color: '#2563eb' }}>{item.tag}</span>
                )}
                <strong style={{ fontSize: 15 }}>{item.count} Super Likes</strong>
              </div>
              <strong className="tabular-nums" style={{ fontSize: 14 }}>{item.unit}</strong>
            </button>
          ))}
        </div>

        {onOpenPlatinum && (
          <div className="location-row-card" style={{ marginBottom: 14 }}>
            <div>
              <strong style={{ display: 'block', fontSize: 13 }}>Get VELO Platinum</strong>
              <span style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>Includes 3 Free Super Likes/wk</span>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 32, padding: '4px 12px', fontSize: 12 }}
              onClick={() => {
                onClose();
                onOpenPlatinum();
              }}
            >
              Select
            </button>
          </div>
        )}

        <button type="button" className="btn-dark-pill" style={{ width: '100%' }} disabled>
          Payments coming soon
        </button>
        <p style={{ fontSize: 12, color: 'var(--ink-muted)', margin: '9px 0 0' }}>
          Super Likes are added only after a verified payment.
        </p>
      </section>
    </div>
  );
}

type MembershipPrice = {
  tier: VeloTierId;
  durations: Array<{ durationDays: number; formatted: string; displayCurrency: string }>;
};

type CheckoutMethod = 'mpesa' | 'card';

export function TierPerksSheet({
  initialTier = 'gold',
  promptReason,
  onClose,
}: {
  initialTier?: VeloTierId;
  promptReason?: string;
  onClose: () => void;
}) {
  const [tier, setTier] = useState<VeloTierId>(initialTier);
  const [duration, setDuration] = useState(7);
  const [plans, setPlans] = useState<MembershipPrice[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(true);
  const [step, setStep] = useState<'plan' | 'checkout'>('plan');
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [mpesaCheckoutRequestId, setMpesaCheckoutRequestId] = useState('');
  const [mpesaStatus, setMpesaStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [mpesaResultMessage, setMpesaResultMessage] = useState('');
  const [showPaymentBurst, setShowPaymentBurst] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPricing() {
      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error('Please sign in again to view membership prices.');
        const response = await fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load membership prices.');
        if (active) {
          setPlans(Array.isArray(data.plans) ? data.plans : []);
        }
      } catch (error) {
        if (active) setCheckoutError(error instanceof Error ? error.message : 'Could not load membership prices.');
      } finally {
        if (active) setLoadingPrices(false);
      }
    }
    void loadPricing();
    return () => { active = false; };
  }, []);

  const tierDetails: Record<VeloTierId, { label: string; color: string; perks: string[] }> = {
    platinum: {
      label: 'VELO Platinum',
      color: '#111827',
      perks: ['See Who Likes You', 'Unlimited Rewinds', 'Super Likes (Priority Likes)', 'Unlimited Likes', '1 Free Boost per month', '3 Free First Impressions per week', 'Unlimited Passport™ Mode'],
    },
    gold: {
      label: 'VELO Gold',
      color: '#d97706',
      perks: ['See Who Likes You', 'Unlimited Rewinds', 'Super Likes (Priority Likes)', 'Unlimited Likes', '1 Free Boost per month', 'Unlimited Passport™ Mode', 'Control Your Profile & Who Sees You', 'Hide Ads'],
    },
    plus: {
      label: 'VELO Plus',
      color: '#e11d48',
      perks: ['Unlimited Likes', 'Unlimited Passport™ Mode', 'Control Your Profile & Who Sees You', 'Hide Ads'],
    },
  };
  const current = tierDetails[tier];
  const currentPlan = plans.find(plan => plan.tier === tier);
  const selectedPrice = currentPlan?.durations.find(item => item.durationDays === duration);
  const durationNames: Record<number, string> = { 7: '1 Week', 30: '1 Month', 180: '6 Months' };
  const durationBadges: Record<number, string> = { 7: 'Popular', 30: 'Save 50%', 180: 'Best Value' };

  async function getSessionToken() {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.');
    return session.access_token;
  }

  async function startMpesaCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const token = await getSessionToken();
      const response = await fetch('/api/payments/daraja/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, durationDays: duration, phoneNumber }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not start M-Pesa checkout.');
      if (!data.checkoutRequestId) throw new Error('Safaricom did not return a transaction tracking ID.');
      setMpesaCheckoutRequestId(String(data.checkoutRequestId));
      setMpesaStatus('pending');
      setMpesaResultMessage(data.message || 'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.');
      setCheckoutMessage('');
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not start M-Pesa checkout.');
    } finally {
      setCheckoutBusy(false);
    }
  }

  useEffect(() => {
    if (!mpesaCheckoutRequestId || mpesaStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const token = await getSessionToken();
        const response = await fetch('/api/payments/daraja/status?checkoutRequestId=' + encodeURIComponent(mpesaCheckoutRequestId), {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not check payment status.');

        if (stopped) return;
        if (data.status === 'succeeded') {
          setMpesaStatus('succeeded');
          setMpesaResultMessage('Transaction successfully completed.');
          setCheckoutMessage('');
          setShowPaymentBurst(true);
          window.setTimeout(() => window.location.reload(), 3200);
          return;
        }
        if (data.status === 'failed' || data.status === 'cancelled') {
          setMpesaStatus('failed');
          setMpesaResultMessage(data.providerResultDescription || 'Transaction failed.');
          return;
        }
      } catch {
        // Keep polling: the Safaricom callback may still be arriving.
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [mpesaCheckoutRequestId, mpesaStatus]);

  async function startCardCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const token = await getSessionToken();
      const response = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, durationDays: duration, email: email.trim(), fullName: fullName.trim(), phoneNumber: billingPhone.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.authorizationUrl) throw new Error(data.error || 'Could not open secure card checkout.');
      window.location.assign(data.authorizationUrl);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not open secure card checkout.');
      setCheckoutBusy(false);
    }
  }

  return (
    <div className="report-backdrop tier-checkout-backdrop" role="presentation" onMouseDown={e => {
      if (e.target === e.currentTarget && !checkoutBusy) onClose();
    }}>
      <section className={'report-dialog tier-dialog' + (step === 'checkout' ? ' tier-checkout-dialog' : '')}
        role="dialog" aria-modal="true" aria-label={step === 'plan' ? current.label : 'Secure checkout'}>
        <button type="button" className="report-close" onClick={onClose} aria-label="Close" disabled={checkoutBusy}>×</button>
        {showPaymentBurst && (
          <div className="mpesa-success-overlay" role="status" aria-live="assertive">
            <div className="mpesa-confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
            <div className="mpesa-success-burst" aria-hidden="true"><span>✓</span></div>
            <h2>Payment successful!</h2>
            <p>Your {current.label} membership is now active.</p>
          </div>
        )}


        {step === 'plan' ? (
          <>
            <div className="boost-tabs-row" role="tablist" aria-label="VELO tiers">
              {(['platinum', 'gold', 'plus'] as VeloTierId[]).map(item => (
                <button key={item} type="button" role="tab" aria-selected={tier === item}
                  className={'boost-tab-btn' + (tier === item ? ' active' : '')}
                  onClick={() => { setTier(item); setCheckoutError(''); }}>
                  {item.charAt(0).toUpperCase() + item.slice(1)}
                </button>
              ))}
            </div>
            {promptReason && <p className="tier-prompt-banner">{promptReason}</p>}
            <span className="eyebrow-line" style={{ color: current.color }}>{current.label}</span>
            <div className="tier-duration-grid">
              {[7, 30, 180].map(days => {
                const price = plans.find(plan => plan.tier === tier)?.durations.find(item => item.durationDays === days);
                return (
                  <button key={days} type="button"
                    className={'tier-duration-card' + (duration === days ? ' selected' : '')}
                    onClick={() => { setDuration(days); setCheckoutError(''); }}
                    disabled={loadingPrices || !price}>
                    <span className="tier-duration-badge">{durationBadges[days]}</span>
                    <strong>{durationNames[days]}</strong>
                    <span className="tabular-nums tier-price">{loadingPrices ? 'Loading…' : price?.formatted || 'Unavailable'}</span>
                  </button>
                );
              })}
            </div>
            <div className="tier-perks-checklist">
              {current.perks.map(item => <div key={item}><span>✓</span><span>{item}</span></div>)}
            </div>
            {checkoutError && <p className="banner-error" role="alert">{checkoutError}</p>}
            <button type="button" className="btn-dark-pill tier-continue-btn"
              disabled={loadingPrices || !selectedPrice}
              onClick={() => { setStep('checkout'); setCheckoutError(''); setMethod(null); }}>
              {loadingPrices ? 'Loading prices…' : selectedPrice ? 'Continue · ' + selectedPrice.formatted : 'Price unavailable'}
            </button>
            <p className="tier-secure-note">Secure checkout · Choose M-Pesa or card on the next step</p>
          </>
        ) : (
          <div className="tier-checkout-content">
            <button type="button" className="tier-back-link" onClick={() => { setStep('plan'); setMethod(null); setCheckoutError(''); }} disabled={checkoutBusy}>← Back to plan</button>
            <span className="eyebrow-line">VELO SECURE CHECKOUT</span>
            <h2>Choose how to pay</h2>
            <p className="tier-checkout-summary">{current.label} · {durationNames[duration]} <strong>{selectedPrice?.formatted || ''}</strong></p>
            <div className="tier-payment-methods">
              <button type="button" className={'tier-payment-method' + (method === 'mpesa' ? ' selected' : '')}
                onClick={() => { setMethod('mpesa'); setCheckoutError(''); setCheckoutMessage(''); }}>
                <span className="tier-method-icon">M</span><span><strong>M-Pesa</strong><small>Pay securely on your phone</small></span><span className="tier-method-radio">{method === 'mpesa' ? '●' : '○'}</span>
              </button>
              <button type="button" className={'tier-payment-method' + (method === 'card' ? ' selected' : '')}
                onClick={() => { setMethod('card'); setCheckoutError(''); setCheckoutMessage(''); }}>
                <span className="tier-method-icon card">▰</span><span><strong>Debit or credit card</strong><small>Visa, Mastercard and more</small></span><span className="tier-method-radio">{method === 'card' ? '●' : '○'}</span>
              </button>
            </div>

            {method === 'mpesa' && mpesaStatus === 'pending' && (
              <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                <span className="mpesa-waiting-spinner" aria-hidden="true" />
                <strong>Check your phone</strong>
                <p>{mpesaResultMessage || 'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.'}</p>
                <small>Waiting for Safaricom to confirm your payment…</small>
              </div>
            )}

            {method === 'mpesa' && mpesaStatus === 'failed' && (
              <div className="mpesa-failed-panel" role="alert">
                <strong>Transaction failed</strong>
                <p>{mpesaResultMessage}</p>
                <button type="button" className="btn-secondary" onClick={() => {
                  setMpesaStatus('idle');
                  setMpesaCheckoutRequestId('');
                  setMpesaResultMessage('');
                }}>Try again</button>
              </div>
            )}

            {method === 'mpesa' && mpesaStatus === 'idle' && (
              <form className="tier-checkout-form" onSubmit={startMpesaCheckout}>
                <label htmlFor="velo-mpesa-phone">M-Pesa phone number</label>
                <input id="velo-mpesa-phone" type="tel" inputMode="tel" autoComplete="tel"
                  placeholder="07XX XXX XXX" value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)} required disabled={checkoutBusy} />
                <button type="submit" className="btn-dark-pill" disabled={checkoutBusy || !selectedPrice}>
                  {checkoutBusy ? 'Sending payment request…' : 'Pay ' + (selectedPrice?.formatted || '') + ' with M-Pesa'}
                </button>
              </form>
            )}

            {method === 'card' && (
              <form className="tier-checkout-form" onSubmit={startCardCheckout}>
                <label htmlFor="velo-card-name">Full name</label>
                <input id="velo-card-name" autoComplete="name" placeholder="Name on your account" value={fullName}
                  onChange={e => setFullName(e.target.value)} required disabled={checkoutBusy} />
                <label htmlFor="velo-card-email">Email address</label>
                <input id="velo-card-email" type="email" autoComplete="email" placeholder="you@example.com" value={email}
                  onChange={e => setEmail(e.target.value)} required disabled={checkoutBusy} />
                <label htmlFor="velo-card-phone">Phone number</label>
                <input id="velo-card-phone" type="tel" autoComplete="tel" placeholder="Phone number" value={billingPhone}
                  onChange={e => setBillingPhone(e.target.value)} required disabled={checkoutBusy} />
                <button type="submit" className="btn-dark-pill" disabled={checkoutBusy || !selectedPrice}>
                  {checkoutBusy ? 'Opening secure checkout…' : 'Continue to secure card payment'}
                </button>
                <p className="tier-secure-note">Your card details are entered securely on Paystack. VELO never stores your card number or CVV.</p>
              </form>
            )}

            {checkoutError && <p className="banner-error" role="alert">{checkoutError}</p>}
            {checkoutMessage && <p className="banner-notice" role="status">{checkoutMessage}</p>}
            <p className="tier-secure-note">Payments are encrypted and membership activates after provider confirmation.</p>
          </div>
        )}
      </section>
    </div>
  );
}

export function LocationPassportSheet({
  currentCity,
  selectedCityFilter,
  passportUnlocked = false,
  onSelectCity,
  onRequireUpgrade,
  onClose,
}: {
  currentCity: string;
  selectedCityFilter: string;
  passportUnlocked?: boolean;
  onSelectCity: (city: string) => void;
  onRequireUpgrade?: () => void;
  onClose: () => void;
}) {
  const [customCity, setCustomCity] = useState(selectedCityFilter);

  return (
    <div
      className="report-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="report-dialog" role="dialog" aria-modal="true" aria-label="Location & Passport Mode">
        <button type="button" className="report-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <span className="eyebrow-line">Passport Mode · {passportUnlocked ? 'Unlocked' : 'VELO Plus'}</span>
        <h2>Change Location</h2>
        <p className="report-lead">Swipe and connect with members in any city without changing your real neighborhood.</p>

        <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            className={`location-row-card${selectedCityFilter === '' ? ' active' : ''}`}
            onClick={() => {
              onSelectCity('');
              onClose();
            }}
          >
            <div>
              <strong style={{ display: 'block', fontSize: 14 }}>My Current Location</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {currentCity || 'All nearby cities'}
              </span>
            </div>
            <span style={{ color: 'var(--brand)', fontWeight: 800 }}>{selectedCityFilter === '' ? '✓' : '📍'}</span>
          </button>

          {PASSPORT_CITIES.map(cityName => {
            const active = selectedCityFilter.toLowerCase() === cityName.toLowerCase();
            return (
              <button
                key={cityName}
                type="button"
                className={`location-row-card${active ? ' active' : ''}`}
                onClick={() => {
                  if (!passportUnlocked && onRequireUpgrade) {
                    onRequireUpgrade();
                    return;
                  }
                  onSelectCity(cityName);
                  onClose();
                }}
              >
                <div>
                  <strong style={{ display: 'block', fontSize: 14 }}>{cityName}</strong>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Passport City</span>
                </div>
                <span style={{ color: 'var(--brand)', fontWeight: 800 }}>{active ? '✓' : '✈️'}</span>
              </button>
            );
          })}
        </div>

        <form
          style={{ display: 'flex', gap: 8 }}
          onSubmit={e => {
            e.preventDefault();
            if (!passportUnlocked && onRequireUpgrade) {
              onRequireUpgrade();
              return;
            }
            onSelectCity(customCity.trim());
            onClose();
          }}
        >
          <input
            value={customCity}
            onChange={e => setCustomCity(e.target.value)}
            placeholder="Add new location (e.g. Westlands, Kilimani)"
            maxLength={60}
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn-primary">
            Apply
          </button>
        </form>
      </section>
    </div>
  );
}
