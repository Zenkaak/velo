'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import Image from 'next/image';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import { isSafeImageUrl, type VeloFriend } from '@/lib/velo-local';
import { buildWhatsAppShareUrl } from '@/lib/social-helpers';
import { HangoutsSkeleton } from '@/components/VeloLoader';
import { VeloMark } from '@/components/VeloLogo';

export type DoubleDateCrewMember = {
  user_id: string;
  display_name: string;
  first_name: string;
  avatar_url: string | null;
  city: string | null;
  is_owner: boolean;
  joined_at: string;
};

export type DoubleDateCrewMessage = {
  id: string;
  crew_id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  created_at: string;
};

export type DoubleDateCrewData = {
  crew_id: string;
  owner_id: string;
  vibe: string;
  invite_token: string | null;
  members: DoubleDateCrewMember[];
  messages: DoubleDateCrewMessage[];
};

export type HangoutAttendee = {
  id: string;
  first_name: string;
  avatar_url: string | null;
};

export type HangoutEventCard = {
  id: string;
  title: string;
  topic: string;
  city: string;
  starts_at: string;
  details: string;
  host_user_id?: string;
  joined?: boolean;
  attendee_count?: number;
  attendees?: HangoutAttendee[];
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
  onLeaveEvent,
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
  onLeaveEvent?: (eventId: string) => Promise<void>;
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
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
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
              const joined = Boolean(item.joined) || joinedEventIds.includes(item.id);
              const attendees = Array.isArray(item.attendees) ? item.attendees : [];
              const attendeeCount = typeof item.attendee_count === 'number' ? item.attendee_count : attendees.length;
              const isBusy = busyEventId === item.id;
              return (
                <article key={item.id} className="hangouts-topic-card" style={{ display: 'grid', gap: 8 }}>
                  <strong>{item.title}</strong>
                  <span>
                    {item.topic} · {item.city}
                  </span>
                  <span>{new Date(item.starts_at).toLocaleString()}</span>
                  {item.details && <span>{item.details}</span>}
                  {attendeeCount > 0 && (
                    <div className="hangouts-attendees-row">
                      {attendees.slice(0, 4).map(person => (
                        <span key={person.id} className="hangouts-attendee-chip">
                          {isSafeImageUrl(person.avatar_url) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={person.avatar_url}
                              alt=""
                              className="hangouts-attendee-avatar"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span className="hangouts-attendee-avatar is-monogram" aria-hidden="true">
                              {(person.first_name || 'M').slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span>{person.first_name}</span>
                        </span>
                      ))}
                      <span className="hangouts-going-count tabular-nums">
                        {attendeeCount} going
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    className="hangouts-cta-white"
                    disabled={isBusy || (joined && !onLeaveEvent)}
                    onClick={async () => {
                      if (isBusy) return;
                      setBusyEventId(item.id);
                      setFormError('');
                      try {
                        if (joined && onLeaveEvent) {
                          await onLeaveEvent(item.id);
                        } else if (!joined) {
                          await onJoinEvent(item.id);
                        }
                      } catch (err) {
                        setFormError(err instanceof Error ? err.message : 'Could not update hangout attendance.');
                      } finally {
                        setBusyEventId(null);
                      }
                    }}
                  >
                    {isBusy
                      ? 'Updating…'
                      : joined
                        ? onLeaveEvent
                          ? 'Joined ✓ · Leave'
                          : 'Joined ✓'
                        : 'Join hangout'}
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
  friends = [],
  onRemoveFriend,
  onCrewUpdated,
  onClose,
}: {
  friends?: VeloFriend[];
  onAddFriend?: (friend: VeloFriend) => void;
  onRemoveFriend?: (id: string) => void;
  onCrewUpdated?: () => void;
  onClose: () => void;
}) {
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [crew, setCrew] = useState<DoubleDateCrewData | null>(null);
  const [loadingCrew, setLoadingCrew] = useState(true);
  const [vibeDraft, setVibeDraft] = useState('Rooftop drinks & trivia');
  const [inviteUrl, setInviteUrl] = useState('');
  const [copiedNotice, setCopiedNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  async function fetchCrew() {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      setLoadingCrew(false);
      return;
    }
    setMyUserId(session.user.id);
    const { data, error } = await supabase.rpc('get_my_double_date_crew');
    if (error) {
      setErrorMsg(error.message || 'Could not load Double Date crew.');
      setLoadingCrew(false);
      return;
    }
    const parsed = (data ?? null) as DoubleDateCrewData | null;
    setCrew(parsed);
    if (parsed?.vibe) setVibeDraft(parsed.vibe);
    if (parsed?.invite_token && typeof window !== 'undefined') {
      setInviteUrl(`${window.location.origin}/matches?crewInvite=${encodeURIComponent(parsed.invite_token)}`);
    } else if (!parsed) {
      setInviteUrl('');
    }
    setLoadingCrew(false);
  }

  useEffect(() => {
    void fetchCrew();
  }, []);

  useEffect(() => {
    const crewId = crew?.crew_id;
    if (!crewId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`dd-crew-${crewId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'double_date_messages',
          filter: `crew_id=eq.${crewId}`,
        },
        payload => {
          const row = payload.new as { id?: string; crew_id?: string; sender_id?: string; body?: string; created_at?: string };
          if (!row.id || !row.body) return;
          const rowId = row.id;
          const rowBody = row.body;
          setCrew(curr => {
            if (!curr || curr.crew_id !== crewId) return curr;
            if (curr.messages.some(msg => msg.id === rowId)) return curr;
            const sender = curr.members.find(m => m.user_id === row.sender_id);
            const nextMsg: DoubleDateCrewMessage = {
              id: rowId,
              crew_id: crewId,
              sender_id: row.sender_id || '',
              sender_name: sender?.first_name || 'Member',
              body: rowBody,
              created_at: row.created_at || new Date().toISOString(),
            };
            return { ...curr, messages: [...curr.messages, nextMsg] };
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [crew?.crew_id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [crew?.messages.length]);

  async function createAndShareInvite() {
    if (creatingInvite) return;
    setCreatingInvite(true);
    setErrorMsg('');
    setCopiedNotice('');
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('create_double_date_invite', {
        p_vibe: vibeDraft.trim() || 'Rooftop drinks & trivia',
      });
      if (error) throw error;
      const result = data as { ok?: boolean; token?: string } | null;
      const token = result?.token;
      if (!token) throw new Error('Could not generate Double Date invite link.');
      const url = `${typeof window !== 'undefined' ? window.location.origin : 'https://velo.app'}/matches?crewInvite=${encodeURIComponent(token)}`;
      setInviteUrl(url);
      await fetchCrew();
      onCrewUpdated?.();
      try {
        if (navigator.share) {
          await navigator.share({
            title: 'Join my VELO Double Date Crew',
            text: `Join our Double Date crew (${vibeDraft.trim() || 'Rooftop drinks & trivia'}) on VELO.`,
            url,
          });
          setCopiedNotice('Invite shared! Send it to up to 3 friends.');
        } else if (navigator.clipboard) {
          await navigator.clipboard.writeText(url);
          setCopiedNotice('Double Date invite link copied to clipboard!');
        }
      } catch {
        setCopiedNotice('Invite link ready below — copy and send it to your friend.');
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not create Double Date invite.');
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleCopyExistingLink() {
    if (!inviteUrl) return;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(inviteUrl);
        setCopiedNotice('Invite link copied!');
      }
    } catch {
      setCopiedNotice('Copy the invite link shown below.');
    }
  }

  async function handleRemoveOrLeave(targetUserId: string) {
    if (removingId) return;
    setRemovingId(targetUserId);
    setErrorMsg('');
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('leave_double_date_crew', {
        p_target_user_id: targetUserId === myUserId ? null : targetUserId,
      });
      if (error) throw error;
      await fetchCrew();
      onCrewUpdated?.();
      setCopiedNotice(targetUserId === myUserId ? 'You left the Double Date crew.' : 'Member removed from crew.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not update crew roster.');
    } finally {
      setRemovingId(null);
    }
  }

  async function sendCrewMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!crew?.crew_id || !myUserId || sendingChat) return;
    const text = chatDraft.trim();
    if (!text) return;
    setSendingChat(true);
    setErrorMsg('');
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('double_date_messages')
        .insert({ crew_id: crew.crew_id, sender_id: myUserId, body: text })
        .select('id, crew_id, sender_id, body, created_at')
        .single();
      if (error) throw error;
      setChatDraft('');
      if (data) {
        const meMember = crew.members.find(m => m.user_id === myUserId);
        setCrew(curr => {
          if (!curr || curr.messages.some(m => m.id === data.id)) return curr;
          return {
            ...curr,
            messages: [
              ...curr.messages,
              {
                id: data.id,
                crew_id: data.crew_id,
                sender_id: data.sender_id,
                sender_name: meMember?.first_name || 'You',
                body: data.body,
                created_at: data.created_at,
              },
            ],
          };
        });
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not send message.');
    } finally {
      setSendingChat(false);
    }
  }

  const members = crew?.members ?? [];
  const totalCrewCount = members.length;

  return (
    <div className="friends-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Double Date Crew">
      <div className="prefs-sheet-topbar">
        <button
          type="button"
          className="btn-text-action"
          onClick={onClose}
          style={{ color: 'var(--ink)', fontWeight: 700, fontSize: 15 }}
        >
          ← Double Date
        </button>
        <button
          type="button"
          className="btn-text-action"
          style={{ color: '#e11d48', fontWeight: 700 }}
          disabled={creatingInvite || totalCrewCount >= 4}
          onClick={() => void createAndShareInvite()}
        >
          {creatingInvite ? 'Creating…' : totalCrewCount >= 4 ? 'Crew full (4/4)' : 'Invite link +'}
        </button>
      </div>

      <div className="friends-sheet-body">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>
            Double Date Crew{' '}
            <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {totalCrewCount}/4
            </span>
          </h2>
          {crew?.vibe && (
            <span className="dd-vibe-tag" title={crew.vibe}>
              {crew.vibe}
            </span>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
          Pair up with up to 3 real friends via invite link, browse together in Swipe, and coordinate plans in your crew chat.
        </p>

        {errorMsg && (
          <p className="banner-error" role="alert" style={{ margin: 0 }}>
            {errorMsg}
          </p>
        )}
        {copiedNotice && (
          <p className="banner-notice" role="status" style={{ margin: 0 }}>
            {copiedNotice}
          </p>
        )}

        {loadingCrew ? (
          <div className="friends-empty-card">
            <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>Loading your Double Date crew…</p>
          </div>
        ) : totalCrewCount === 0 ? (
          <div className="friends-empty-card">
            <div style={{ fontSize: 36 }} aria-hidden="true">
              🥂
            </div>
            <h3 style={{ margin: 0, fontSize: 19 }}>Invite a friend to launch your Double Date crew.</h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', maxWidth: 340 }}>
              Generate a real invite link below. Once your friend signs in and opens it, your 4-person crew group chat opens automatically.
            </p>
            <div style={{ width: '100%', maxWidth: 340, display: 'grid', gap: 10 }}>
              <input
                value={vibeDraft}
                onChange={e => setVibeDraft(e.target.value)}
                placeholder="Crew vibe (e.g. Rooftop drinks & trivia)"
                maxLength={60}
              />
              <button
                type="button"
                className="btn-dark-pill"
                disabled={creatingInvite}
                onClick={() => void createAndShareInvite()}
              >
                {creatingInvite ? 'Generating invite…' : 'Create & Share Invite Link'}
              </button>
              {inviteUrl && (
                <a
                  href={buildWhatsAppShareUrl(
                    `Hey! Join my VELO Double Date crew (${vibeDraft.trim() || 'Rooftop drinks & trivia'}) so we can browse together: ${inviteUrl}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="v4-whatsapp-btn"
                >
                  Send Double Date Invite on WhatsApp ↗
                </a>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="dd-crew-list">
              {[0, 1, 2, 3].map(slotIdx => {
                const member = members[slotIdx];
                if (!member) {
                  return (
                    <div key={`empty-${slotIdx}`} className="dd-member-row is-empty">
                      <span className="dd-member-avatar is-empty" aria-hidden="true">
                        +
                      </span>
                      <div className="dd-member-info">
                        <strong>Open crew spot</strong>
                        <span>Share your invite link to add a friend</span>
                      </div>
                    </div>
                  );
                }
                const canRemove = member.user_id === myUserId || crew?.owner_id === myUserId;
                return (
                  <div key={member.user_id} className="dd-member-row">
                    {isSafeImageUrl(member.avatar_url) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={member.avatar_url}
                        alt=""
                        className="dd-member-avatar"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="dd-member-avatar is-monogram" aria-hidden="true">
                        {(member.first_name || 'M').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="dd-member-info">
                      <strong>
                        {member.first_name}
                        {member.user_id === myUserId ? ' (You)' : ''}
                        {member.is_owner ? ' · Host' : ''}
                      </strong>
                      <span>{member.city || 'VELO Member'}</span>
                    </div>
                    {canRemove && (
                      <button
                        type="button"
                        className="btn-text-action"
                        style={{ fontSize: 12, color: '#e11d48', fontWeight: 700, minHeight: 36 }}
                        disabled={removingId === member.user_id}
                        onClick={() => void handleRemoveOrLeave(member.user_id)}
                      >
                        {removingId === member.user_id
                          ? 'Updating…'
                          : member.user_id === myUserId
                            ? member.is_owner
                              ? 'End crew'
                              : 'Leave'
                            : 'Remove'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pref-card dd-invite-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <strong style={{ fontSize: 14 }}>Invite link ({totalCrewCount}/4 joined)</strong>
                <button
                  type="button"
                  className="btn-text-action"
                  style={{ fontSize: 12, fontWeight: 700, color: '#e11d48' }}
                  disabled={creatingInvite || totalCrewCount >= 4}
                  onClick={() => void createAndShareInvite()}
                >
                  {creatingInvite ? 'Refreshing…' : 'New link'}
                </button>
              </div>
              {inviteUrl ? (
                <>
                  <div className="dd-invite-copy-row">
                    <input type="text" readOnly value={inviteUrl} aria-label="Double Date invite link" />
                    <button type="button" className="btn-secondary" onClick={() => void handleCopyExistingLink()}>
                      Copy
                    </button>
                  </div>
                  <a
                    href={buildWhatsAppShareUrl(
                      `Join my VELO Double Date crew (${crew?.vibe || vibeDraft.trim() || 'Good vibes'}): ${inviteUrl}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="v4-whatsapp-btn"
                  >
                    Share on WhatsApp ↗
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={creatingInvite || totalCrewCount >= 4}
                  onClick={() => void createAndShareInvite()}
                >
                  Generate invite link
                </button>
              )}
            </div>

            {crew && (
              <section className="dd-chat-box" aria-label="Double Date Crew Chat">
                <header className="dd-chat-header">
                  <strong>Crew Chat</strong>
                  <span className="tabular-nums">{crew.messages.length} messages</span>
                </header>
                <div className="dd-chat-messages">
                  {crew.messages.length === 0 ? (
                    <p className="dd-chat-empty">Say hi to your crew and pick a plan for tonight.</p>
                  ) : (
                    crew.messages.map(msg => {
                      const isMine = msg.sender_id === myUserId;
                      return (
                        <div key={msg.id} className={`dd-chat-msg${isMine ? ' is-mine' : ''}`}>
                          <span className="dd-chat-meta">
                            {isMine ? 'You' : msg.sender_name} ·{' '}
                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <p>{msg.body}</p>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form className="dd-chat-form" onSubmit={sendCrewMessage}>
                  <input
                    value={chatDraft}
                    onChange={e => setChatDraft(e.target.value)}
                    placeholder="Message your Double Date crew…"
                    maxLength={500}
                    disabled={sendingChat}
                  />
                  <button type="submit" className="btn-dark-pill" disabled={sendingChat || !chatDraft.trim()}>
                    {sendingChat ? '…' : 'Send'}
                  </button>
                </form>
              </section>
            )}
          </>
        )}

        {friends.length > 0 && onRemoveFriend && (
          <div className="pref-card" style={{ display: 'grid', gap: 8 }}>
            <strong style={{ fontSize: 13 }}>Saved quick notes</strong>
            {friends.map(item => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span>
                  {item.name} · <span style={{ color: 'var(--ink-muted)' }}>{item.vibe}</span>
                </span>
                <button
                  type="button"
                  className="btn-text-action"
                  style={{ fontSize: 12, color: '#e11d48' }}
                  onClick={() => onRemoveFriend(item.id)}
                >
                  Clear
                </button>
              </div>
            ))}
          </div>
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

function BlueStar3DIcon({ size = 68, spin = false }: { size?: number; spin?: boolean }) {
  return (
    <span className={`upsell-hero-icon-wrap${spin ? ' upsell-star-spin' : ''}`} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
        <defs>
          <radialGradient id="veloStarBg" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#7dd3fc" />
            <stop offset="48%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </radialGradient>
          <linearGradient id="veloStarSpec" x1="20" y1="10" x2="60" y2="68" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <path
          d="M40 7.5c2.2 0 4.2 1.2 5.2 3.2l7.7 15.6 17.2 2.5c2.2.3 4 1.9 4.7 4 .7 2.1.1 4.5-1.5 6L60.9 51l2.9 17.1c.4 2.2-.5 4.5-2.3 5.8-1.8 1.3-4.2 1.5-6.2.4L40 66.2l-15.3 8.1c-2 1-4.4.9-6.2-.4-1.8-1.3-2.7-3.6-2.3-5.8L19.1 51 6.7 38.8c-1.6-1.5-2.2-3.9-1.5-6 .7-2.1 2.5-3.7 4.7-4l17.2-2.5 7.7-15.6c1-2 3-3.2 5.2-3.2Z"
          fill="url(#veloStarBg)"
        />
        <path
          d="M40 10.5c1 0 1.9.6 2.4 1.5l7.1 14.4c.4.8 1.1 1.4 2 1.5l15.9 2.3c1 .1 1.8.8 2.1 1.8.3 1 0 2-.7 2.7L57.3 45.9c-.6.6-.9 1.5-.8 2.4l2.7 15.8c.2 1-.2 2-1 2.6-.8.6-1.9.7-2.8.2L41.2 59.4c-.8-.4-1.7-.4-2.5 0l-14.2 7.5c-.9.5-2 .4-2.8-.2-.8-.6-1.2-1.6-1-2.6l2.7-15.8c.1-.9-.2-1.8-.8-2.4L11.2 34.7c-.7-.7-1-1.7-.7-2.7.3-1 1.1-1.7 2.1-1.8l15.9-2.3c.9-.1 1.6-.7 2-1.5L37.6 12c.5-.9 1.4-1.5 2.4-1.5Z"
          fill="url(#veloStarSpec)"
        />
        <ellipse cx="32" cy="27" rx="7" ry="3.5" transform="rotate(-28 32 27)" fill="#ffffff" fillOpacity="0.45" />
      </svg>
    </span>
  );
}

function PurpleStopwatch3DIcon({ size = 68 }: { size?: number }) {
  return (
    <span className="upsell-hero-icon-wrap" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
        <defs>
          <linearGradient id="veloPrimeRing" x1="16" y1="16" x2="64" y2="72" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f0abfc" />
            <stop offset="45%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#6b21a8" />
          </linearGradient>
          <radialGradient id="veloPrimeFace" cx="40%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f3e8ff" />
          </radialGradient>
        </defs>
        <rect x="31" y="7" width="18" height="7" rx="3.5" fill="#9333ea" />
        <rect x="37" y="13" width="6" height="6" fill="#7e22ce" />
        <rect x="57" y="17" width="9" height="6" rx="2.5" transform="rotate(38 57 17)" fill="#a855f7" />
        <circle cx="40" cy="45" r="27" fill="url(#veloPrimeRing)" />
        <circle cx="40" cy="45" r="20.5" fill="url(#veloPrimeFace)" />
        <path d="M40 28v17l11 6.5" stroke="#7e22ce" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M40 27.5A17.5 17.5 0 0 1 56.5 39" stroke="#d946ef" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="40" cy="45" r="3.4" fill="#6b21a8" />
      </svg>
    </span>
  );
}

function PurpleBolt3DIcon({ size = 68 }: { size?: number }) {
  return (
    <span className="upsell-hero-icon-wrap" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
        <defs>
          <linearGradient id="veloSuperBolt" x1="20" y1="8" x2="60" y2="72" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f0abfc" />
            <stop offset="42%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#581c87" />
          </linearGradient>
        </defs>
        <circle cx="40" cy="40" r="32" fill="#f3e8ff" />
        <path
          d="M44.5 10 18 44h18.5L32.5 70 62 35H43.5L44.5 10Z"
          fill="url(#veloSuperBolt)"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M41 18 25 40h10l6-22Z" fill="#ffffff" fillOpacity="0.28" />
      </svg>
    </span>
  );
}

function CallVibe3DIcon({ mode = 'video', size = 68 }: { mode?: 'audio' | 'video'; size?: number }) {
  return (
    <span className="upsell-hero-icon-wrap" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
        <defs>
          <radialGradient id="veloCallBg" cx="34%" cy="26%" r="74%">
            <stop offset="0%" stopColor="#7dd3fc" />
            <stop offset="48%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#1e40af" />
          </radialGradient>
        </defs>
        <circle cx="40" cy="40" r="32" fill="url(#veloCallBg)" />
        <ellipse cx="30" cy="24" rx="10" ry="4.5" transform="rotate(-24 30 24)" fill="#ffffff" fillOpacity="0.26" />
        {mode === 'video' ? (
          <>
            <rect x="20" y="28" width="27" height="24" rx="5.5" fill="#ffffff" />
            <path d="M49 34.5 60 28.5c1.3-.7 3 .2 3 1.7v19.6c0 1.5-1.7 2.4-3 1.7L49 45.5v-11Z" fill="#e0f2fe" />
          </>
        ) : (
          <path
            d="M27.6 23.5c1-1 2.6-1.1 3.7-.1l4.8 4.2c1.1 1 1.3 2.6.4 3.8l-2.3 3c-.6.8-.6 1.9 0 2.7 2.4 3.4 5.5 6.5 8.9 8.9.8.6 1.9.6 2.7 0l3-2.3c1.2-.9 2.8-.7 3.8.4l4.2 4.8c1 1.1.9 2.7-.1 3.7l-2.6 2.6c-2.6 2.6-6.5 3.4-9.9 2-9-3.7-16.4-11.1-20.1-20.1-1.4-3.4-.6-7.3 2-9.9l2.5-2.7Z"
            fill="#ffffff"
          />
        )}
      </svg>
    </span>
  );
}

export function MyBoostsSheet({
  boostsLeft = 0,
  primetimeLeft = 0,
  boostActive = false,
  onGetMore,
  onClose,
}: {
  boostsLeft?: number;
  primetimeLeft?: number;
  boostActive?: boolean;
  onGetMore: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="my-boosts-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="my-boosts-drawer" role="dialog" aria-modal="true" aria-label="My Boosts">
        <span className="my-boosts-handle" aria-hidden="true" />
        <div className="my-boosts-header">
          <h2>My Boosts</h2>
          <button type="button" className="my-boosts-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="my-boosts-lead">
          {boostActive
            ? 'Your Boost is currently active and placing you near the top of Swipe.'
            : 'Be a top profile in your area for 30 minutes to get more matches'}
        </p>

        <div className="my-boosts-list">
          <div className="my-boosts-row">
            <span className="my-boosts-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
              </svg>
            </span>
            <div className="my-boosts-row-body">
              <strong>Boosts</strong>
              <span className="tabular-nums">{boostActive ? 'Active now' : `${boostsLeft} left`}</span>
            </div>
          </div>

          <div className="my-boosts-row">
            <span className="my-boosts-icon is-prime" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="10" y1="2" x2="14" y2="2" />
                <line x1="12" y1="14" x2="15" y2="11" />
                <circle cx="12" cy="14" r="8" />
              </svg>
            </span>
            <div className="my-boosts-row-body">
              <strong>Primetime Boosts</strong>
              <span className="tabular-nums">{primetimeLeft} left</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="upsell-cta-dark"
          onClick={() => {
            onClose();
            onGetMore();
          }}
        >
          Get more Boosts
        </button>
      </section>
    </div>
  );
}

function trackCheckoutEvent(eventType: string, meta: Record<string, unknown> = {}) {
  void Promise.resolve(
    createClient().rpc('log_funnel_event', {
      p_event_type: eventType,
      p_meta: meta,
    })
  ).catch(() => undefined);
}

export function BoostSheet({
  boostActive,
  boostCredits = 0,
  boostExpiresAt = null,
  activating = false,
  onActivateBoost,
  onBoostCreditsChange,
  avatarUrl,
  onOpenGold,
  onPurchaseSuccess,
  onClose,
}: {
  boostActive: boolean;
  boostCredits?: number;
  boostExpiresAt?: string | null;
  activating?: boolean;
  onActivateBoost?: () => Promise<void>;
  onBoostCreditsChange?: (credits: number) => void;
  avatarUrl?: string;
  onOpenGold?: () => void;
  onPurchaseSuccess?: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<BoostKind>('boost');
  const [boostPack, setBoostPack] = useState<10 | 5 | 1>(5);
  const [purchaseSku, setPurchaseSku] = useState<'boosts' | 'weekend_bundle'>('boosts');
  const [primePack, setPrimePack] = useState<5 | 3 | 1>(3);
  const [superPack, setSuperPack] = useState<12 | 6 | 3>(6);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState('');

  const [step, setStep] = useState<'plan' | 'checkout'>('plan');
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [airtelPhone, setAirtelPhone] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [mpesaCheckoutRequestId, setMpesaCheckoutRequestId] = useState('');
  const [mpesaStatus, setMpesaStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [mpesaResultMessage, setMpesaResultMessage] = useState('');
  const [paystackReference, setPaystackReference] = useState('');
  const [paystackStatus, setPaystackStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [paystackMessage, setPaystackMessage] = useState('');
  const [showPaymentBurst, setShowPaymentBurst] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [displayCurrency, setDisplayCurrency] = useState<string>('KES');
  const [localizedBoostPacks, setLocalizedBoostPacks] = useState<
    Array<{ count: number; formatted: string; unitFormatted: string }>
  >([]);
  const [localizedWeekendPrice, setLocalizedWeekendPrice] = useState<string>('KES129.00');

  const boostMinutesLeft =
    boostActive && boostExpiresAt
      ? Math.max(1, Math.ceil((new Date(boostExpiresAt).getTime() - Date.now()) / 60000))
      : 0;
  const canSpendBoostCredit = mode === 'boost' && !boostActive && boostCredits > 0 && Boolean(onActivateBoost);

  const defaultBoostPacks = [
    { count: 10 as const, tag: 'Best Value', save: 'Save 33%', title: '10 Boosts', unit: 'KES59.90/ea', total: 'KES599.00' },
    { count: 5 as const, tag: 'Popular', save: 'Save 22%', title: '5 Boosts', unit: 'KES69.80/ea', total: 'KES349.00' },
    { count: 1 as const, tag: 'Impulse', save: '', title: '1 Boost', unit: 'KES89.00', total: 'KES89.00' },
  ];

  const boostPacks = defaultBoostPacks.map(item => {
    const localized = localizedBoostPacks.find(entry => entry.count === item.count);
    return localized
      ? { ...item, unit: localized.unitFormatted, total: localized.formatted }
      : item;
  });

  const primePacks = [
    { count: 5 as const, tag: '', save: 'Save 24%', title: '5 Primetime Boosts', unit: 'KES149.00/ea', total: 'KES745.00' },
    { count: 3 as const, tag: '', save: 'Save 12%', title: '3 Primetime Boosts', unit: 'KES165.00/ea', total: 'KES495.00' },
    { count: 1 as const, tag: '', save: '', title: '1 Primetime Boost', unit: 'KES189.00', total: 'KES189.00' },
  ];

  const superPacks = [
    { hours: 12 as const, tag: 'Best Value', save: 'Save 33%', title: '12 hours', price: 'KES990.00' },
    { hours: 6 as const, tag: 'Popular', save: 'Save 30%', title: '6 hours', price: 'KES590.00' },
    { hours: 3 as const, tag: '', save: '', title: '3 hours', price: 'KES349.00' },
  ];

  const activeBoostPack = boostPacks.find(p => p.count === boostPack) ?? boostPacks[1];
  const activePrimePack = primePacks.find(p => p.count === primePack) ?? primePacks[1];
  const activeSuperPack = superPacks.find(p => p.hours === superPack) ?? superPacks[1];
  const checkoutItemTitle =
    purchaseSku === 'weekend_bundle' ? 'Weekend Date Bundle' : activeBoostPack.title;
  const checkoutItemTotal =
    purchaseSku === 'weekend_bundle' ? localizedWeekendPrice : activeBoostPack.total;

  useEffect(() => {
    let active = true;
    async function loadPricingAndPrefill() {
      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        if (active && session.user.email) {
          setEmail(curr => curr || session.user.email || '');
        }
        const response = await fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        const data = await response.json().catch(() => null);
        if (!active || !response.ok || !data) return;
        if (typeof data.currency === 'string' && data.currency) {
          setDisplayCurrency(data.currency);
        }
        if (Array.isArray(data.boostPacks)) {
          setLocalizedBoostPacks(data.boostPacks);
        }
        if (typeof data.weekendBundle?.formatted === 'string' && data.weekendBundle.formatted) {
          setLocalizedWeekendPrice(data.weekendBundle.formatted);
        }
        const prefill = data.prefill as { email?: string; phone?: string; fullName?: string } | undefined;
        if (prefill) {
          if (prefill.email) setEmail(curr => curr || prefill.email || '');
          if (prefill.fullName) setFullName(curr => curr || prefill.fullName || '');
          if (prefill.phone) {
            setPhoneNumber(curr => curr || prefill.phone || '');
            setAirtelPhone(curr => curr || prefill.phone || '');
            setBillingPhone(curr => curr || prefill.phone || '');
          }
        }
      } catch {
        // Keep default KES display if pricing prefetch fails.
      }
    }
    void loadPricingAndPrefill();
    return () => { active = false; };
  }, []);

  async function getSessionInfo() {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Please sign in again before purchasing Boosts.');
    return { supabase, token: session.access_token, userEmail: session.user.email || '' };
  }

  async function startMpesaCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token } = await getSessionInfo();
      const response = await fetch('/api/payments/daraja/initialize', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          purchaseSku === 'weekend_bundle'
            ? {
                tier: 'weekend_bundle',
                durationDays: 3,
                phoneNumber: phoneNumber.trim(),
              }
            : {
                tier: 'boosts',
                durationDays: 30,
                boostCount: boostPack,
                phoneNumber: phoneNumber.trim(),
              }
        ),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start M-Pesa checkout.');
      if (!data.checkoutRequestId) throw new Error('Safaricom did not return a transaction tracking ID.');
      setMpesaCheckoutRequestId(String(data.checkoutRequestId));
      setMpesaStatus('pending');
      setMpesaResultMessage(
        data.message || 'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.'
      );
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
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/daraja/status?checkoutRequestId=' + encodeURIComponent(mpesaCheckoutRequestId),
          {
            headers: { Authorization: 'Bearer ' + token },
            cache: 'no-store',
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not check payment status.');
        if (stopped) return;
        if (data.status === 'succeeded') {
          const { data: balance } = await supabase.rpc('get_velo_boost_wallet');
          const resolvedBalance = Number(balance ?? (purchaseSku === 'weekend_bundle' ? 1 : boostPack));
          setWalletBalance(resolvedBalance);
          onBoostCreditsChange?.(resolvedBalance);
          setMpesaStatus('succeeded');
          setMpesaResultMessage('Transaction successfully completed.');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            if (onPurchaseSuccess) {
              onPurchaseSuccess();
              onClose();
            } else {
              window.location.reload();
            }
          }, 2200);
          return;
        }
        if (data.status === 'failed' || data.status === 'cancelled') {
          setMpesaStatus('failed');
          setMpesaResultMessage(data.providerResultDescription || 'M-Pesa payment was not completed.');
          return;
        }
      } catch {
        // Keep polling while Safaricom callback settles.
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [mpesaCheckoutRequestId, mpesaStatus, boostPack, purchaseSku, onBoostCreditsChange, onPurchaseSuccess, onClose]);

  async function startPaystackCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token, userEmail } = await getSessionInfo();
      const customerEmail = (email.trim() || userEmail).trim();
      const response = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tier: purchaseSku === 'weekend_bundle' ? 'weekend_bundle' : 'boosts',
          durationDays: purchaseSku === 'weekend_bundle' ? 3 : 30,
          boostCount: boostPack,
          email: customerEmail,
          fullName: fullName.trim(),
          phoneNumber: method === 'airtel' ? airtelPhone.trim() : billingPhone.trim(),
          paymentMethod: method,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start Paystack checkout.');
      if (method === 'card') {
        if (!data.authorizationUrl) throw new Error('Paystack did not return a card checkout link.');
        window.location.assign(data.authorizationUrl);
        return;
      }
      if (!data.reference) throw new Error('Paystack did not return a payment reference.');
      setPaystackReference(String(data.reference));
      setPaystackStatus('pending');
      if (method === 'airtel') {
        setPaystackMessage(data.displayText || 'Approve the payment prompt on your Airtel Money phone.');
      }
      setCheckoutBusy(false);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not start Paystack checkout.');
      setCheckoutBusy(false);
    }
  }

  useEffect(() => {
    if (!paystackReference || paystackStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/paystack/status?reference=' + encodeURIComponent(paystackReference),
          {
            headers: { Authorization: 'Bearer ' + token },
            cache: 'no-store',
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!stopped && response.ok && data.status === 'succeeded') {
          const { data: balance } = await supabase.rpc('get_velo_boost_wallet');
          const resolvedBalance = Number(balance ?? (purchaseSku === 'weekend_bundle' ? 1 : boostPack));
          setWalletBalance(resolvedBalance);
          onBoostCreditsChange?.(resolvedBalance);
          setPaystackStatus('succeeded');
          setPaystackMessage(
            purchaseSku === 'weekend_bundle'
              ? 'Weekend Date Bundle activated. 1 Boost, 3 Super Likes, and Free Tonight Spotlight added.'
              : `Payment confirmed. ${boostPack} Boost${boostPack === 1 ? '' : 's'} added.`
          );
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            if (onPurchaseSuccess) {
              onPurchaseSuccess();
              onClose();
            } else {
              window.location.reload();
            }
          }, 2200);
          return;
        }
        if (!stopped && response.ok && (data.status === 'failed' || data.status === 'cancelled')) {
          setPaystackStatus('failed');
          setPaystackMessage('The payment was not completed. You can retry or switch payment method.');
          return;
        }
      } catch {
        // Keep polling while Paystack confirmation settles.
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [paystackReference, paystackStatus, boostPack, purchaseSku, onBoostCreditsChange, onPurchaseSuccess, onClose]);

  const openBoostCheckout = (targetSku: 'boosts' | 'weekend_bundle' = 'boosts') => {
    setMode('boost');
    setPurchaseSku(targetSku);
    setCheckoutNotice('');
    setCheckoutError('');
    setCheckoutMessage('');
    setMpesaStatus('idle');
    setPaystackStatus('idle');
    setMethod(null);
    setStep('checkout');
  };

  const ctaLabel =
    boostActive && mode === 'boost'
      ? `Boost Active Now${boostMinutesLeft > 0 ? ` (${boostMinutesLeft}m left)` : ''}`
      : canSpendBoostCredit
        ? activating
          ? 'Activating Boost…'
          : `Activate 30-min Boost (${boostCredits} left)`
        : mode === 'boost'
          ? `Continue for ${activeBoostPack.total} total`
          : mode === 'primetime'
            ? `Subscribe or Buy Boosts (${activePrimePack.total})`
            : 'Unlock Super Boost with Gold';

  return (
    <div
      className="upsell-fs-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !checkoutBusy) onClose();
      }}
    >
      <section
        className="upsell-fs-sheet is-theme-boost"
        role="dialog"
        aria-modal="true"
        aria-label={step === 'plan' ? 'Profile Boosts' : 'Secure checkout'}
      >
        {showPaymentBurst && (
          <div className="mpesa-success-overlay" role="status" aria-live="assertive">
            <div className="mpesa-confetti" aria-hidden="true">
              {Array.from({ length: 24 }, (_, i) => (
                <i key={i} />
              ))}
            </div>
            <div className="mpesa-success-burst" aria-hidden="true">
              <span>✓</span>
            </div>
            <h2>Payment successful!</h2>
            <p>
              {purchaseSku === 'weekend_bundle'
                ? '1 Boost, 3 Super Likes, and 24h Free Tonight Spotlight unlocked.'
                : `${boostPack} Boost${boostPack === 1 ? '' : 's'} added to your account`}
              {walletBalance !== null ? ` · Available Boosts: ${walletBalance}` : '.'}
            </p>
          </div>
        )}

        <header className="upsell-fs-topbar">
          <button
            type="button"
            className="upsell-fs-close"
            onClick={onClose}
            aria-label="Close"
            disabled={checkoutBusy}
          >
            ×
          </button>
          <div className="upsell-pill-tabs" role="tablist" aria-label="Boost modes">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'boost'}
              className={`upsell-pill-tab${mode === 'boost' ? ' active' : ''}`}
              onClick={() => {
                setMode('boost');
                setCheckoutNotice('');
              }}
              disabled={checkoutBusy}
            >
              Boost
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'primetime'}
              className={`upsell-pill-tab${mode === 'primetime' ? ' active' : ''}`}
              onClick={() => {
                setMode('primetime');
                setCheckoutNotice('');
              }}
              disabled={checkoutBusy}
            >
              Primetime Boost
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'super'}
              className={`upsell-pill-tab${mode === 'super' ? ' active' : ''}`}
              onClick={() => {
                setMode('super');
                setCheckoutNotice('');
              }}
              disabled={checkoutBusy}
            >
              Super Boost
            </button>
          </div>
        </header>

        <div className="upsell-fs-body">
          <div className="upsell-fs-hero">
            {mode === 'boost' ? (
              <div className="upsell-boost-avatar-ring" aria-hidden="true">
                {avatarUrl && !avatarFailed ? (
                  <Image
                    unoptimized
                    src={avatarUrl}
                    alt=""
                    width={72}
                    height={72}
                    referrerPolicy="no-referrer"
                    className="upsell-boost-avatar-img"
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <span className="upsell-boost-avatar-fallback">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                    </svg>
                  </span>
                )}
                <span className="upsell-boost-avatar-badge">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                  </svg>
                </span>
              </div>
            ) : mode === 'primetime' ? (
              <PurpleStopwatch3DIcon />
            ) : (
              <PurpleBolt3DIcon />
            )}

            <h2 className="upsell-fs-title">
              {mode === 'boost' ? (
                <>
                  Be <em className="upsell-serif-em">Seen</em>
                </>
              ) : mode === 'primetime' ? (
                <>
                  Try at <em className="upsell-serif-em">Primetime</em>
                </>
              ) : (
                <>
                  Boost for <em className="upsell-serif-em">Longer</em>
                </>
              )}
            </h2>
            <p className="upsell-fs-subtitle">
              {boostActive
                ? `Your Boost is active right now${boostMinutesLeft > 0 ? ` (${boostMinutesLeft} min remaining)` : ''} and placing your card at the front of Swipe.`
                : mode === 'boost'
                  ? 'Be a top profile in your area for 30 minutes to get more Likes.'
                  : mode === 'primetime'
                    ? 'We boost you when the most users are active, so you’re seen by more potential matches.'
                    : 'Super Boost keeps you front and center for longer, giving you more opportunities to connect.'}
            </p>
          </div>

          {canSpendBoostCredit && (
            <div className="upsell-alt-tier-card" style={{ marginBottom: 14 }}>
              <div className="upsell-alt-tier-left">
                <strong>Use Boost Credit ({boostCredits} left)</strong>
                <span>Jump to the front of Swipe nearby for 30 minutes right now.</span>
              </div>
              <button
                type="button"
                className="upsell-select-pill"
                disabled={activating}
                onClick={() => void onActivateBoost?.()}
              >
                {activating ? 'Activating…' : 'Activate'}
              </button>
            </div>
          )}

          <div className="upsell-pack-stack" role="radiogroup" aria-label="Select a boost pack">
            {mode === 'boost' &&
              boostPacks.map(pack => {
                const selected = boostPack === pack.count;
                return (
                  <button
                    key={pack.count}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`upsell-pack-card is-purple${selected ? ' active' : ''}`}
                    onClick={() => {
                      setBoostPack(pack.count);
                      setCheckoutNotice('');
                    }}
                    disabled={checkoutBusy}
                  >
                    <div className="upsell-pack-left">
                      {(pack.tag || pack.save) && (
                        <div className="upsell-pack-meta">
                          {pack.tag && <span className="upsell-pack-kicker is-purple">{pack.tag}</span>}
                          {pack.save && <span className="upsell-save-pill">{pack.save}</span>}
                        </div>
                      )}
                      <strong className="upsell-pack-name">{pack.title}</strong>
                    </div>
                    <strong className="upsell-pack-price tabular-nums">{pack.unit}</strong>
                  </button>
                );
              })}

            {mode === 'primetime' &&
              primePacks.map(pack => {
                const selected = primePack === pack.count;
                return (
                  <button
                    key={pack.count}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`upsell-pack-card is-purple${selected ? ' active' : ''}`}
                    onClick={() => {
                      setPrimePack(pack.count);
                      setCheckoutNotice('');
                    }}
                  >
                    <div className="upsell-pack-left">
                      {pack.save && (
                        <div className="upsell-pack-meta">
                          <span className="upsell-save-pill">{pack.save}</span>
                        </div>
                      )}
                      <strong className="upsell-pack-name">{pack.title}</strong>
                    </div>
                    <strong className="upsell-pack-price tabular-nums">{pack.unit}</strong>
                  </button>
                );
              })}

            {mode === 'super' &&
              superPacks.map(pack => {
                const selected = superPack === pack.hours;
                return (
                  <button
                    key={pack.hours}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`upsell-pack-card is-purple${selected ? ' active' : ''}`}
                    onClick={() => {
                      setSuperPack(pack.hours);
                      setCheckoutNotice('');
                    }}
                  >
                    <div className="upsell-pack-left">
                      {(pack.tag || pack.save) && (
                        <div className="upsell-pack-meta">
                          {pack.tag && <span className="upsell-pack-kicker is-purple">{pack.tag}</span>}
                          {pack.save && <span className="upsell-save-pill">{pack.save}</span>}
                        </div>
                      )}
                      <strong className="upsell-pack-name">{pack.title}</strong>
                    </div>
                    <strong className="upsell-pack-price tabular-nums">{pack.price}</strong>
                  </button>
                );
              })}
          </div>

          {mode === 'boost' && (
            <div className="velo-weekend-bundle-card">
              <div className="velo-weekend-bundle-copy">
                <div className="velo-weekend-bundle-head">
                  <strong>Weekend Date Bundle</strong>
                  <span className="upsell-save-pill">Save 55%</span>
                </div>
                <p>1 Profile Boost + 3 Super Likes + 24h Free Tonight Spotlight</p>
              </div>
              <button
                type="button"
                className="upsell-select-pill tabular-nums"
                disabled={checkoutBusy}
                onClick={() => {
                  trackCheckoutEvent('weekend_bundle_selected', { source: 'boost_sheet' });
                  openBoostCheckout('weekend_bundle');
                }}
              >
                {localizedWeekendPrice}
              </button>
            </div>
          )}

          {mode === 'boost' && canSpendBoostCredit && (
            <div style={{ marginTop: 12, display: 'grid' }}>
              <button
                type="button"
                className="btn-secondary tabular-nums"
                onClick={() => openBoostCheckout('boosts')}
                disabled={checkoutBusy}
              >
                Buy {activeBoostPack.title} ({activeBoostPack.total})
              </button>
            </div>
          )}

          {mode !== 'super' ? (
            <>
              <div className="upsell-or-divider" aria-hidden="true">
                <span>or</span>
              </div>
              <div className="upsell-alt-tier-card">
                <div className="upsell-alt-tier-left">
                  <span className="upsell-alt-tier-badge">
                    <VeloMark size={17} variant="gold" boxed={false} />
                    <strong>Get VELO Gold</strong>
                  </span>
                  <span>Get 1 Free Boost Every Month</span>
                </div>
                <button
                  type="button"
                  className="upsell-select-pill"
                  onClick={() => {
                    onClose();
                    onOpenGold?.();
                  }}
                >
                  Select
                </button>
              </div>
            </>
          ) : (
            <p className="upsell-footnote" style={{ marginTop: 14 }}>
              For subscribers only.
            </p>
          )}

          <div className="v4-earnable-inline">
            <div>
              <strong>Earn free weekly Boosts</strong>
              <span>3D-verified, active members with zero no-shows can claim free Boost credits weekly.</span>
            </div>
            <Link href="/profile" onClick={onClose}>
              Rewards →
            </Link>
          </div>

          {checkoutNotice && (
            <div className="upsell-inline-notice" role="status" aria-live="polite">
              <p>{checkoutNotice}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="upsell-inline-notice-btn"
                  onClick={() => openBoostCheckout('boosts')}
                >
                  Buy {activeBoostPack.title} ({activeBoostPack.total}) →
                </button>
                {onOpenGold && (
                  <button
                    type="button"
                    className="upsell-inline-notice-btn"
                    onClick={() => {
                      onClose();
                      onOpenGold();
                    }}
                  >
                    Open VELO Gold →
                  </button>
                )}
              </div>
            </div>
          )}

          <p className="plan-terms-copy">
            By tapping Continue, you confirm your pack selection and agree to our{' '}
            <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>. Secure payment via M-Pesa, card, or Airtel Money on the next step.
          </p>
        </div>

        <footer className="upsell-fs-footer">
          <button
            type="button"
            className="upsell-cta-dark tabular-nums"
            disabled={(boostActive && mode === 'boost') || activating || checkoutBusy}
            onClick={() => {
              if (boostActive && mode === 'boost') return;
              if (canSpendBoostCredit && onActivateBoost) {
                void onActivateBoost();
                return;
              }
              if (mode === 'boost') {
                openBoostCheckout('boosts');
                return;
              }
              setCheckoutNotice(
                mode === 'super'
                  ? `Super Boost (${activeSuperPack.title} · ${activeSuperPack.price}) is reserved for VELO Gold/Platinum subscribers—or pick a standard 1, 5, or 10 Boost pack right now.`
                  : 'Primetime Boost scheduling requires VELO Gold/Platinum, or you can buy a 1, 5, or 10 Boost pack now.'
              );
            }}
          >
            {ctaLabel}
          </button>
        </footer>

        {step === 'checkout' && (
          <div
            className="plan-checkout-overlay"
            role="presentation"
            onMouseDown={e => {
              if (e.target === e.currentTarget && !checkoutBusy) {
                setStep('plan');
                setMethod(null);
                setCheckoutError('');
              }
            }}
          >
            <div className="plan-checkout-drawer" role="dialog" aria-modal="true" aria-label="Secure Boost checkout">
              <span className="my-boosts-handle" aria-hidden="true" />
              <div className="tier-checkout-content">
                <button
                  type="button"
                  className="tier-back-link"
                  onClick={() => {
                    setStep('plan');
                    setMethod(null);
                    setCheckoutError('');
                  }}
                  disabled={checkoutBusy}
                >
                  ← Back to packs
                </button>
                <span className="eyebrow-line">VELO SECURE CHECKOUT</span>
                <h2>Choose how to pay</h2>
                <p className="tier-checkout-summary">
                  {checkoutItemTitle} · <strong className="tabular-nums">{checkoutItemTotal}</strong>
                </p>

                <div className="tier-payment-methods">
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'mpesa' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('mpesa');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon">M</span>
                    <span>
                      <strong>M-Pesa</strong>
                      <small>Pay securely on your phone</small>
                    </span>
                    <span className="tier-method-radio">{method === 'mpesa' ? '●' : '○'}</span>
                  </button>
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'card' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('card');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon card">▰</span>
                    <span>
                      <strong>Debit or credit card</strong>
                      <small>Paystack card-only checkout</small>
                    </span>
                    <span className="tier-method-radio">{method === 'card' ? '●' : '○'}</span>
                  </button>
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'airtel' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('airtel');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon">A</span>
                    <span>
                      <strong>Airtel Money</strong>
                      <small>Get a payment prompt on your Airtel line</small>
                    </span>
                    <span className="tier-method-radio">{method === 'airtel' ? '●' : '○'}</span>
                  </button>
                </div>

                {method === 'mpesa' && mpesaStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Check your phone</strong>
                    <p>
                      {mpesaResultMessage ||
                        'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.'}
                    </p>
                    <small>Waiting for Safaricom to confirm your payment…</small>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Transaction not completed</strong>
                    <p>{mpesaResultMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_retry_clicked', { sku: purchaseSku, method: 'mpesa' });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                        }}
                      >
                        Retry M-Pesa
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'mpesa', to: 'card', sku: purchaseSku });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                          setMethod('card');
                        }}
                      >
                        Switch to Card
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'mpesa', to: 'airtel', sku: purchaseSku });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                          setMethod('airtel');
                        }}
                      >
                        Airtel Money
                      </button>
                    </div>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startMpesaCheckout}>
                    <label htmlFor="boost-mpesa-phone">M-Pesa phone number</label>
                    <input
                      id="boost-mpesa-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="07XX XXX XXX"
                      value={phoneNumber}
                      onChange={e => setPhoneNumber(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending payment request…' : `Pay ${checkoutItemTotal} with M-Pesa`}
                    </button>
                  </form>
                )}

                {method === 'airtel' && paystackStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Approve the Airtel Money prompt</strong>
                    <p>{paystackMessage}</p>
                    <small>Waiting for Paystack to confirm your payment…</small>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Payment not completed</strong>
                    <p>{paystackMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_retry_clicked', { sku: purchaseSku, method: 'airtel' });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                        }}
                      >
                        Retry Airtel
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'airtel', to: 'card', sku: purchaseSku });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                          setMethod('card');
                        }}
                      >
                        Switch to Card
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'airtel', to: 'mpesa', sku: purchaseSku });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                          setMethod('mpesa');
                        }}
                      >
                        M-Pesa
                      </button>
                    </div>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="boost-airtel-email">Email address</label>
                    <input
                      id="boost-airtel-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="boost-airtel-phone">Airtel Money phone number</label>
                    <input
                      id="boost-airtel-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="07XX XXX XXX"
                      value={airtelPhone}
                      onChange={e => setAirtelPhone(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending Airtel prompt…' : `Pay ${checkoutItemTotal} with Airtel Money`}
                    </button>
                  </form>
                )}

                {method === 'card' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="boost-card-name">Full name</label>
                    <input
                      id="boost-card-name"
                      autoComplete="name"
                      placeholder="Name on your account"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="boost-card-email">Email address</label>
                    <input
                      id="boost-card-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="boost-card-phone">Phone number</label>
                    <input
                      id="boost-card-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="Phone number"
                      value={billingPhone}
                      onChange={e => setBillingPhone(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Opening secure checkout…' : 'Continue to secure card payment'}
                    </button>
                    <p className="tier-secure-note">
                      Your card details are entered securely on Paystack. VELO never stores your card number or CVV.
                    </p>
                  </form>
                )}

                {checkoutError && (
                  <p className="banner-error" role="alert">
                    {checkoutError}
                  </p>
                )}
                {checkoutMessage && (
                  <p className="banner-notice" role="status">
                    {checkoutMessage}
                  </p>
                )}
                <p className="tier-secure-note">
                  Payments are encrypted and Boost credits are added after provider confirmation.
                  {displayCurrency !== 'KES' ? ` Displayed in ${displayCurrency}; processed securely in KES.` : ''}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function SuperLikesSheet({
  onOpenGold,
  onOpenPlatinum,
  onPurchaseSuccess,
  onClose,
}: {
  onOpenGold?: () => void;
  onOpenPlatinum?: () => void;
  onPurchaseSuccess?: () => void;
  onClose: () => void;
}) {
  const [pack, setPack] = useState<1 | 3 | 15 | 30>(3);
  const [step, setStep] = useState<'plan' | 'checkout'>('plan');
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [airtelPhone, setAirtelPhone] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [mpesaCheckoutRequestId, setMpesaCheckoutRequestId] = useState('');
  const [mpesaStatus, setMpesaStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [mpesaResultMessage, setMpesaResultMessage] = useState('');
  const [paystackReference, setPaystackReference] = useState('');
  const [paystackStatus, setPaystackStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [paystackMessage, setPaystackMessage] = useState('');
  const [showPaymentBurst, setShowPaymentBurst] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [displayCurrency, setDisplayCurrency] = useState<string>('KES');
  const [localizedSuperPacks, setLocalizedSuperPacks] = useState<
    Array<{ count: number; formatted: string; unitFormatted: string }>
  >([]);

  const defaultPacks = [
    { count: 1 as const, tag: 'Quick Try', save: '', unit: 'KES69.00', total: 'KES69.00' },
    { count: 3 as const, tag: 'Popular', save: 'Save 28%', unit: 'KES49.67/ea', total: 'KES149.00' },
    { count: 15 as const, tag: '', save: 'Save 43%', unit: 'KES39.33/ea', total: 'KES590.00' },
    { count: 30 as const, tag: 'Best Value', save: 'Save 52%', unit: 'KES33.00/ea', total: 'KES990.00' },
  ];
  const packs = defaultPacks.map(item => {
    const localized = localizedSuperPacks.find(entry => entry.count === item.count);
    return localized
      ? { ...item, unit: localized.unitFormatted, total: localized.formatted }
      : item;
  });
  const activePack = packs.find(item => item.count === pack) ?? packs[1];
  const openGoldHandler = onOpenGold ?? onOpenPlatinum;

  useEffect(() => {
    let active = true;
    async function loadPricingAndPrefill() {
      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        if (active && session.user.email) {
          setEmail(curr => curr || session.user.email || '');
        }
        const response = await fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        const data = await response.json().catch(() => null);
        if (!active || !response.ok || !data) return;
        if (typeof data.currency === 'string' && data.currency) {
          setDisplayCurrency(data.currency);
        }
        if (Array.isArray(data.superLikePacks)) {
          setLocalizedSuperPacks(data.superLikePacks);
        }
        const prefill = data.prefill as { email?: string; phone?: string; fullName?: string } | undefined;
        if (prefill) {
          if (prefill.email) setEmail(curr => curr || prefill.email || '');
          if (prefill.fullName) setFullName(curr => curr || prefill.fullName || '');
          if (prefill.phone) {
            setPhoneNumber(curr => curr || prefill.phone || '');
            setAirtelPhone(curr => curr || prefill.phone || '');
            setBillingPhone(curr => curr || prefill.phone || '');
          }
        }
      } catch {
        // Keep default KES display if pricing prefetch fails.
      }
    }
    void loadPricingAndPrefill();
    return () => { active = false; };
  }, []);

  async function getSessionInfo() {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Please sign in again before purchasing Super Likes.');
    return { supabase, token: session.access_token, userEmail: session.user.email || '' };
  }

  async function startMpesaCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token } = await getSessionInfo();
      const response = await fetch('/api/payments/daraja/initialize', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tier: 'super_likes',
          durationDays: 7,
          superLikesCount: pack,
          phoneNumber: phoneNumber.trim(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start M-Pesa checkout.');
      if (!data.checkoutRequestId) throw new Error('Safaricom did not return a transaction tracking ID.');
      setMpesaCheckoutRequestId(String(data.checkoutRequestId));
      setMpesaStatus('pending');
      setMpesaResultMessage(
        data.message || 'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.'
      );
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
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/daraja/status?checkoutRequestId=' + encodeURIComponent(mpesaCheckoutRequestId),
          {
            headers: { Authorization: 'Bearer ' + token },
            cache: 'no-store',
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not check payment status.');
        if (stopped) return;
        if (data.status === 'succeeded') {
          const { data: balance } = await supabase.rpc('get_velo_super_like_wallet');
          setWalletBalance(Number(balance ?? pack));
          setMpesaStatus('succeeded');
          setMpesaResultMessage('Transaction successfully completed.');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            if (onPurchaseSuccess) {
              onPurchaseSuccess();
              onClose();
            } else {
              window.location.reload();
            }
          }, 2200);
          return;
        }
        if (data.status === 'failed' || data.status === 'cancelled') {
          setMpesaStatus('failed');
          setMpesaResultMessage(data.providerResultDescription || 'M-Pesa payment was not completed.');
          return;
        }
      } catch {
        // Keep polling while Safaricom callback settles.
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [mpesaCheckoutRequestId, mpesaStatus, pack, onPurchaseSuccess, onClose]);

  async function startPaystackCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token, userEmail } = await getSessionInfo();
      const customerEmail = (email.trim() || userEmail).trim();
      const response = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tier: 'super_likes',
          durationDays: 7,
          superLikesCount: pack,
          email: customerEmail,
          fullName: fullName.trim(),
          phoneNumber: method === 'airtel' ? airtelPhone.trim() : billingPhone.trim(),
          paymentMethod: method,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start Paystack checkout.');
      if (method === 'card') {
        if (!data.authorizationUrl) throw new Error('Paystack did not return a card checkout link.');
        window.location.assign(data.authorizationUrl);
        return;
      }
      if (!data.reference) throw new Error('Paystack did not return a payment reference.');
      setPaystackReference(String(data.reference));
      setPaystackStatus('pending');
      if (method === 'airtel') {
        setPaystackMessage(data.displayText || 'Approve the payment prompt on your Airtel Money phone.');
      }
      setCheckoutBusy(false);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not start Paystack checkout.');
      setCheckoutBusy(false);
    }
  }

  useEffect(() => {
    if (!paystackReference || paystackStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/paystack/status?reference=' + encodeURIComponent(paystackReference),
          {
            headers: { Authorization: 'Bearer ' + token },
            cache: 'no-store',
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!stopped && response.ok && data.status === 'succeeded') {
          const { data: balance } = await supabase.rpc('get_velo_super_like_wallet');
          setWalletBalance(Number(balance ?? pack));
          setPaystackStatus('succeeded');
          setPaystackMessage(`Payment confirmed. ${pack} Super Likes have been added.`);
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            if (onPurchaseSuccess) {
              onPurchaseSuccess();
              onClose();
            } else {
              window.location.reload();
            }
          }, 2200);
          return;
        }
        if (!stopped && response.ok && (data.status === 'failed' || data.status === 'cancelled')) {
          setPaystackStatus('failed');
          setPaystackMessage('The payment was not completed. You can try again or choose another method.');
          return;
        }
      } catch {
        // Keep polling while Paystack confirmation settles.
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [paystackReference, paystackStatus, pack, onPurchaseSuccess, onClose]);

  return (
    <div
      className="upsell-fs-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !checkoutBusy) onClose();
      }}
    >
      <section
        className="upsell-fs-sheet is-theme-super"
        role="dialog"
        aria-modal="true"
        aria-label={step === 'plan' ? 'Get Super Likes' : 'Secure checkout'}
      >
        {showPaymentBurst && (
          <div className="mpesa-success-overlay" role="status" aria-live="assertive">
            <div className="mpesa-confetti" aria-hidden="true">
              {Array.from({ length: 24 }, (_, i) => (
                <i key={i} />
              ))}
            </div>
            <div className="mpesa-success-burst" aria-hidden="true">
              <span>✓</span>
            </div>
            <h2>Payment successful!</h2>
            <p>
              {pack} Super Likes added to your account
              {walletBalance !== null ? ` · Available Super Likes: ${walletBalance}` : '.'}
            </p>
          </div>
        )}

        <header className="upsell-fs-topbar">
          <button
            type="button"
            className="upsell-fs-close"
            onClick={onClose}
            aria-label="Close"
            disabled={checkoutBusy}
          >
            ×
          </button>
        </header>

        <div className="upsell-fs-body">
          <div className="upsell-fs-hero">
            <BlueStar3DIcon spin />
            <h2 className="upsell-fs-title">
              Get <em className="upsell-serif-em">Super Likes</em>
            </h2>
            <p className="upsell-fs-subtitle">Stand out with Super Like. You’re 3x more likely to get a match!</p>
          </div>

          <div className="upsell-pack-stack" role="radiogroup" aria-label="Select a Super Likes pack">
            {packs.map(item => {
              const selected = pack === item.count;
              return (
                <button
                  key={item.count}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`upsell-pack-card is-blue${selected ? ' active' : ''}`}
                  onClick={() => {
                    setPack(item.count);
                    setCheckoutError('');
                  }}
                  disabled={checkoutBusy}
                >
                  <div className="upsell-pack-left">
                    {(item.tag || item.save) && (
                      <div className="upsell-pack-meta">
                        {item.tag && <span className="upsell-pack-kicker is-blue">{item.tag}</span>}
                        {item.save && <span className="upsell-save-pill">{item.save}</span>}
                      </div>
                    )}
                    <strong className="upsell-pack-name">{item.count} Super Likes</strong>
                  </div>
                  <strong className="upsell-pack-price tabular-nums">{item.unit}</strong>
                </button>
              );
            })}
          </div>

          <div className="upsell-or-divider" aria-hidden="true">
            <span>or</span>
          </div>
          <div className="upsell-alt-tier-card">
            <div className="upsell-alt-tier-left">
              <span className="upsell-alt-tier-badge">
                <VeloMark size={17} variant="gold" boxed={false} />
                <strong>Get VELO Gold</strong>
              </span>
              <span>Includes 2 Free Super Likes Every Week</span>
            </div>
            <button
              type="button"
              className="upsell-select-pill"
              onClick={() => {
                onClose();
                openGoldHandler?.();
              }}
              disabled={checkoutBusy}
            >
              Select
            </button>
          </div>

          <div className="v4-earnable-inline">
            <div>
              <strong>Earnable Good-Behavior Perks</strong>
              <span>Verified &amp; responsive? Claim 2 free Super Likes every week inside Profile.</span>
            </div>
            <Link href="/profile" onClick={onClose}>
              Claim →
            </Link>
          </div>

          <p className="plan-terms-copy">
            By tapping Continue, you confirm your pack selection and agree to our{' '}
            <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>. Secure payment via M-Pesa, card, or Airtel Money on the next step.
          </p>
        </div>

        <footer className="upsell-fs-footer">
          <button
            type="button"
            className="upsell-cta-dark tabular-nums"
            disabled={checkoutBusy}
            onClick={() => {
              setStep('checkout');
              setMethod(null);
              setCheckoutError('');
              setCheckoutMessage('');
            }}
          >
            {`Continue for ${activePack.total} total`}
          </button>
        </footer>

        {step === 'checkout' && (
          <div
            className="plan-checkout-overlay"
            role="presentation"
            onMouseDown={e => {
              if (e.target === e.currentTarget && !checkoutBusy) {
                setStep('plan');
                setMethod(null);
                setCheckoutError('');
              }
            }}
          >
            <div className="plan-checkout-drawer" role="dialog" aria-modal="true" aria-label="Secure checkout">
              <span className="my-boosts-handle" aria-hidden="true" />
              <div className="tier-checkout-content">
                <button
                  type="button"
                  className="tier-back-link"
                  onClick={() => {
                    setStep('plan');
                    setMethod(null);
                    setCheckoutError('');
                  }}
                  disabled={checkoutBusy}
                >
                  ← Back to packs
                </button>
                <span className="eyebrow-line">VELO SECURE CHECKOUT</span>
                <h2>Choose how to pay</h2>
                <p className="tier-checkout-summary">
                  {pack} Super Likes · <strong className="tabular-nums">{activePack.total}</strong>
                </p>

                <div className="tier-payment-methods">
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'mpesa' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('mpesa');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon">M</span>
                    <span>
                      <strong>M-Pesa</strong>
                      <small>Pay securely on your phone</small>
                    </span>
                    <span className="tier-method-radio">{method === 'mpesa' ? '●' : '○'}</span>
                  </button>
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'card' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('card');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon card">▰</span>
                    <span>
                      <strong>Debit or credit card</strong>
                      <small>Paystack card-only checkout</small>
                    </span>
                    <span className="tier-method-radio">{method === 'card' ? '●' : '○'}</span>
                  </button>
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'airtel' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('airtel');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon">A</span>
                    <span>
                      <strong>Airtel Money</strong>
                      <small>Get a payment prompt on your Airtel line</small>
                    </span>
                    <span className="tier-method-radio">{method === 'airtel' ? '●' : '○'}</span>
                  </button>
                </div>

                {method === 'mpesa' && mpesaStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Check your phone</strong>
                    <p>
                      {mpesaResultMessage ||
                        'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.'}
                    </p>
                    <small>Waiting for Safaricom to confirm your payment…</small>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Transaction not completed</strong>
                    <p>{mpesaResultMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_retry_clicked', { sku: 'super_likes', method: 'mpesa' });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                        }}
                      >
                        Retry M-Pesa
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'mpesa', to: 'card', sku: 'super_likes' });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                          setMethod('card');
                        }}
                      >
                        Switch to Card
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'mpesa', to: 'airtel', sku: 'super_likes' });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                          setMethod('airtel');
                        }}
                      >
                        Airtel Money
                      </button>
                    </div>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startMpesaCheckout}>
                    <label htmlFor="superlike-mpesa-phone">M-Pesa phone number</label>
                    <input
                      id="superlike-mpesa-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="07XX XXX XXX"
                      value={phoneNumber}
                      onChange={e => setPhoneNumber(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending payment request…' : `Pay ${activePack.total} with M-Pesa`}
                    </button>
                  </form>
                )}

                {method === 'airtel' && paystackStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Approve the Airtel Money prompt</strong>
                    <p>{paystackMessage}</p>
                    <small>Waiting for Paystack to confirm your payment…</small>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Payment not completed</strong>
                    <p>{paystackMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_retry_clicked', { sku: 'super_likes', method: 'airtel' });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                        }}
                      >
                        Retry Airtel
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'airtel', to: 'card', sku: 'super_likes' });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                          setMethod('card');
                        }}
                      >
                        Switch to Card
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'airtel', to: 'mpesa', sku: 'super_likes' });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                          setMethod('mpesa');
                        }}
                      >
                        M-Pesa
                      </button>
                    </div>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="superlike-airtel-email">Email address</label>
                    <input
                      id="superlike-airtel-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="superlike-airtel-phone">Airtel Money phone number</label>
                    <input
                      id="superlike-airtel-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="07XX XXX XXX"
                      value={airtelPhone}
                      onChange={e => setAirtelPhone(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending Airtel prompt…' : `Pay ${activePack.total} with Airtel Money`}
                    </button>
                  </form>
                )}

                {method === 'card' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="superlike-card-name">Full name</label>
                    <input
                      id="superlike-card-name"
                      autoComplete="name"
                      placeholder="Name on your account"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="superlike-card-email">Email address</label>
                    <input
                      id="superlike-card-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="superlike-card-phone">Phone number</label>
                    <input
                      id="superlike-card-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="Phone number"
                      value={billingPhone}
                      onChange={e => setBillingPhone(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Opening secure checkout…' : 'Continue to secure card payment'}
                    </button>
                    <p className="tier-secure-note">
                      Your card details are entered securely on Paystack. VELO never stores your card number or CVV.
                    </p>
                  </form>
                )}

                {checkoutError && (
                  <p className="banner-error" role="alert">
                    {checkoutError}
                  </p>
                )}
                {checkoutMessage && (
                  <p className="banner-notice" role="status">
                    {checkoutMessage}
                  </p>
                )}
                <p className="tier-secure-note">
                  Payments are encrypted and Super Likes are added after provider confirmation.
                  {displayCurrency !== 'KES' ? ` Displayed in ${displayCurrency}; processed securely in KES.` : ''}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function FirstImpressionPackSheet({
  recipientName,
  onPurchased,
  onOpenPlatinum,
  onClose,
}: {
  recipientName?: string;
  onPurchased?: (newRemaining: number) => void;
  onOpenPlatinum?: () => void;
  onClose: () => void;
}) {
  const [pack, setPack] = useState<1 | 5>(1);
  const [step, setStep] = useState<'plan' | 'checkout'>('plan');
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [airtelPhone, setAirtelPhone] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [mpesaCheckoutRequestId, setMpesaCheckoutRequestId] = useState('');
  const [mpesaStatus, setMpesaStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [mpesaResultMessage, setMpesaResultMessage] = useState('');
  const [paystackReference, setPaystackReference] = useState('');
  const [paystackStatus, setPaystackStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [paystackMessage, setPaystackMessage] = useState('');
  const [showPaymentBurst, setShowPaymentBurst] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<string>('KES');
  const [localizedPacks, setLocalizedPacks] = useState<
    Array<{ count: number; formatted: string; unitFormatted: string }>
  >([]);

  const defaultPacks = [
    { count: 1 as const, tag: 'Instant Unlock', save: '', unit: 'KES49.00', total: 'KES49.00' },
    { count: 5 as const, tag: 'Save 19%', save: 'Best Value', unit: 'KES39.80/ea', total: 'KES199.00' },
  ];
  const packs = defaultPacks.map(item => {
    const localized = localizedPacks.find(entry => entry.count === item.count);
    return localized ? { ...item, unit: localized.unitFormatted, total: localized.formatted } : item;
  });
  const activePack = packs.find(item => item.count === pack) ?? packs[0];

  useEffect(() => {
    let active = true;
    async function loadPrefill() {
      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        if (active && session.user.email) {
          setEmail(curr => curr || session.user.email || '');
        }
        const response = await fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        const data = await response.json().catch(() => null);
        if (!active || !response.ok || !data) return;
        if (typeof data.currency === 'string' && data.currency) {
          setDisplayCurrency(data.currency);
        }
        if (Array.isArray(data.firstImpressionPacks)) {
          setLocalizedPacks(data.firstImpressionPacks);
        }
        const prefill = data.prefill as { email?: string; phone?: string; fullName?: string } | undefined;
        if (prefill) {
          if (prefill.email) setEmail(curr => curr || prefill.email || '');
          if (prefill.fullName) setFullName(curr => curr || prefill.fullName || '');
          if (prefill.phone) {
            setPhoneNumber(curr => curr || prefill.phone || '');
            setAirtelPhone(curr => curr || prefill.phone || '');
            setBillingPhone(curr => curr || prefill.phone || '');
          }
        }
      } catch {
        // Keep KES fallbacks
      }
    }
    void loadPrefill();
    return () => { active = false; };
  }, []);

  async function getSessionInfo() {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Please sign in again before purchasing First Impressions.');
    return { supabase, token: session.access_token, userEmail: session.user.email || '' };
  }

  async function startMpesaCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token } = await getSessionInfo();
      const response = await fetch('/api/payments/daraja/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: 'first_impressions',
          firstImpressionsCount: pack,
          phoneNumber: phoneNumber.trim(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start M-Pesa checkout.');
      if (!data.checkoutRequestId) throw new Error('Safaricom did not return a transaction tracking ID.');
      setMpesaCheckoutRequestId(String(data.checkoutRequestId));
      setMpesaStatus('pending');
      setMpesaResultMessage(data.message || 'Enter your M-Pesa PIN on your phone to unlock immediately.');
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
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/daraja/status?checkoutRequestId=' + encodeURIComponent(mpesaCheckoutRequestId),
          { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not check payment status.');
        if (stopped) return;
        if (data.status === 'succeeded') {
          const { data: rem } = await supabase.rpc('get_first_impressions_remaining');
          const nextRemaining = Math.max(pack, Number(rem ?? pack));
          setMpesaStatus('succeeded');
          setMpesaResultMessage('Priority First Impressions unlocked.');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            onPurchased?.(nextRemaining);
            onClose();
          }, 1800);
          return;
        }
        if (data.status === 'failed' || data.status === 'cancelled') {
          setMpesaStatus('failed');
          setMpesaResultMessage(data.providerResultDescription || 'M-Pesa payment was not completed.');
          return;
        }
      } catch {
        // Keep polling
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [mpesaCheckoutRequestId, mpesaStatus, pack, onPurchased, onClose]);

  async function startPaystackCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token, userEmail } = await getSessionInfo();
      const response = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: 'first_impressions',
          firstImpressionsCount: pack,
          email: (email.trim() || userEmail).trim(),
          fullName: fullName.trim(),
          phoneNumber: method === 'airtel' ? airtelPhone.trim() : billingPhone.trim(),
          paymentMethod: method,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start Paystack checkout.');
      if (method === 'card') {
        if (!data.authorizationUrl) throw new Error('Paystack did not return a card checkout link.');
        window.location.assign(data.authorizationUrl);
        return;
      }
      if (!data.reference) throw new Error('Paystack did not return a payment reference.');
      setPaystackReference(String(data.reference));
      setPaystackStatus('pending');
      setPaystackMessage(data.displayText || 'Approve the prompt on your Airtel Money phone.');
      setCheckoutBusy(false);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not start Paystack checkout.');
      setCheckoutBusy(false);
    }
  }

  useEffect(() => {
    if (!paystackReference || paystackStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/paystack/status?reference=' + encodeURIComponent(paystackReference),
          { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }
        );
        const data = await response.json().catch(() => ({}));
        if (!stopped && response.ok && data.status === 'succeeded') {
          const { data: rem } = await supabase.rpc('get_first_impressions_remaining');
          const nextRemaining = Math.max(pack, Number(rem ?? pack));
          setPaystackStatus('succeeded');
          setPaystackMessage('Priority First Impressions unlocked.');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            onPurchased?.(nextRemaining);
            onClose();
          }, 1800);
          return;
        }
        if (!stopped && response.ok && (data.status === 'failed' || data.status === 'cancelled')) {
          setPaystackStatus('failed');
          setPaystackMessage('Payment was not completed. Retry or switch method.');
          return;
        }
      } catch {
        // Keep polling
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [paystackReference, paystackStatus, pack, onPurchased, onClose]);

  return (
    <div
      className="upsell-fs-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !checkoutBusy) onClose();
      }}
    >
      <section className="upsell-fs-sheet is-theme-super" role="dialog" aria-modal="true" aria-label="Priority First Impressions">
        {showPaymentBurst && (
          <div className="mpesa-success-overlay" role="status" aria-live="assertive">
            <div className="mpesa-success-burst" aria-hidden="true"><span>✓</span></div>
            <h2>Unlocked!</h2>
            <p>{pack} Priority First Impression{pack === 1 ? '' : 's'} ready to send.</p>
          </div>
        )}

        <header className="upsell-fs-topbar">
          <button type="button" className="upsell-fs-close" onClick={onClose} aria-label="Close" disabled={checkoutBusy}>×</button>
        </header>

        <div className="upsell-fs-body">
          <div className="upsell-fs-hero">
            <BlueStar3DIcon />
            <h2 className="upsell-fs-title">
              Send a <em className="upsell-serif-em">Priority Opener</em>
            </h2>
            <p className="upsell-fs-subtitle">
              {recipientName
                ? `Message ${recipientName} directly before matching and pin your note at the top.`
                : 'Message someone special before matching and land straight at the top of their Likes.'}
            </p>
          </div>

          <div className="upsell-pack-stack" role="radiogroup" aria-label="Priority First Impression pack">
            {packs.map(item => {
              const selected = pack === item.count;
              return (
                <button
                  key={item.count}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`upsell-pack-card is-blue${selected ? ' active' : ''}`}
                  onClick={() => {
                    setPack(item.count);
                    setCheckoutError('');
                    trackCheckoutEvent('first_impression_pack_selected', { count: item.count });
                  }}
                  disabled={checkoutBusy}
                >
                  <div className="upsell-pack-left">
                    <div className="upsell-pack-meta">
                      {item.tag && <span className="upsell-pack-kicker is-blue">{item.tag}</span>}
                      {item.save && <span className="upsell-save-pill">{item.save}</span>}
                    </div>
                    <strong className="upsell-pack-name">
                      {item.count} Priority First Impression{item.count === 1 ? '' : 's'}
                    </strong>
                  </div>
                  <strong className="upsell-pack-price tabular-nums">{item.total}</strong>
                </button>
              );
            })}
          </div>

          {onOpenPlatinum && (
            <>
              <div className="upsell-or-divider" aria-hidden="true"><span>or</span></div>
              <div className="upsell-alt-tier-card">
                <div className="upsell-alt-tier-left">
                  <span className="upsell-alt-tier-badge">
                    <VeloMark size={17} variant="mono" boxed={false} />
                    <strong>Get VELO Platinum</strong>
                  </span>
                  <span>Includes 3 Free Priority First Impressions Every Week</span>
                </div>
                <button
                  type="button"
                  className="upsell-select-pill"
                  onClick={() => {
                    onClose();
                    onOpenPlatinum();
                  }}
                >
                  Select
                </button>
              </div>
            </>
          )}
        </div>

        <footer className="upsell-fs-footer">
          <button
            type="button"
            className="upsell-cta-dark tabular-nums"
            disabled={checkoutBusy}
            onClick={() => {
              setStep('checkout');
              setMethod(null);
              setCheckoutError('');
              setCheckoutMessage('');
            }}
          >
            Continue for {activePack.total}
          </button>
        </footer>

        {step === 'checkout' && (
          <div className="plan-checkout-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !checkoutBusy) setStep('plan'); }}>
            <div className="plan-checkout-drawer" role="dialog" aria-modal="true" aria-label="Secure checkout">
              <span className="my-boosts-handle" aria-hidden="true" />
              <div className="tier-checkout-content">
                <button type="button" className="tier-back-link" onClick={() => { setStep('plan'); setMethod(null); setCheckoutError(''); }} disabled={checkoutBusy}>
                  ← Back to packs
                </button>
                <span className="eyebrow-line">VELO SECURE CHECKOUT</span>
                <h2>Choose how to pay</h2>
                <p className="tier-checkout-summary">
                  {pack} Priority First Impression{pack === 1 ? '' : 's'} · <strong className="tabular-nums">{activePack.total}</strong>
                </p>

                <div className="tier-payment-methods">
                  <button type="button" className={'tier-payment-method' + (method === 'mpesa' ? ' selected' : '')} onClick={() => { setMethod('mpesa'); setCheckoutError(''); setPaystackStatus('idle'); }}>
                    <span className="tier-method-icon">M</span>
                    <span><strong>M-Pesa</strong><small>Pay on your phone</small></span>
                    <span className="tier-method-radio">{method === 'mpesa' ? '●' : '○'}</span>
                  </button>
                  <button type="button" className={'tier-payment-method' + (method === 'card' ? ' selected' : '')} onClick={() => { setMethod('card'); setCheckoutError(''); setPaystackStatus('idle'); }}>
                    <span className="tier-method-icon card">▰</span>
                    <span><strong>Debit or credit card</strong><small>Paystack secure checkout</small></span>
                    <span className="tier-method-radio">{method === 'card' ? '●' : '○'}</span>
                  </button>
                  <button type="button" className={'tier-payment-method' + (method === 'airtel' ? ' selected' : '')} onClick={() => { setMethod('airtel'); setCheckoutError(''); setPaystackStatus('idle'); }}>
                    <span className="tier-method-icon">A</span>
                    <span><strong>Airtel Money</strong><small>Pay on your Airtel line</small></span>
                    <span className="tier-method-radio">{method === 'airtel' ? '●' : '○'}</span>
                  </button>
                </div>

                {method === 'mpesa' && mpesaStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Check your phone</strong>
                    <p>{mpesaResultMessage}</p>
                    <small>Waiting for Safaricom to confirm…</small>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Transaction not completed</strong>
                    <p>{mpesaResultMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button type="button" className="btn-secondary" onClick={() => { setMpesaStatus('idle'); setMpesaCheckoutRequestId(''); }}>Retry M-Pesa</button>
                      <button type="button" className="btn-dark-pill" onClick={() => { setMpesaStatus('idle'); setMpesaCheckoutRequestId(''); setMethod('card'); }}>Switch to Card</button>
                    </div>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startMpesaCheckout}>
                    <label htmlFor="fi-mpesa-phone">M-Pesa phone number</label>
                    <input id="fi-mpesa-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending payment request…' : `Pay ${activePack.total} with M-Pesa`}
                    </button>
                  </form>
                )}

                {method === 'airtel' && paystackStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Approve Airtel Money</strong>
                    <p>{paystackMessage}</p>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Payment not completed</strong>
                    <p>{paystackMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button type="button" className="btn-secondary" onClick={() => { setPaystackStatus('idle'); setPaystackReference(''); }}>Retry Airtel</button>
                      <button type="button" className="btn-dark-pill" onClick={() => { setPaystackStatus('idle'); setPaystackReference(''); setMethod('card'); }}>Switch to Card</button>
                    </div>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="fi-airtel-email">Email address</label>
                    <input id="fi-airtel-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="fi-airtel-phone">Airtel Money phone number</label>
                    <input id="fi-airtel-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={airtelPhone} onChange={e => setAirtelPhone(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending prompt…' : `Pay ${activePack.total} with Airtel Money`}
                    </button>
                  </form>
                )}

                {method === 'card' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="fi-card-name">Full name</label>
                    <input id="fi-card-name" autoComplete="name" placeholder="Name on your account" value={fullName} onChange={e => setFullName(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="fi-card-email">Email address</label>
                    <input id="fi-card-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="fi-card-phone">Phone number</label>
                    <input id="fi-card-phone" type="tel" autoComplete="tel" placeholder="Phone number" value={billingPhone} onChange={e => setBillingPhone(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Opening secure checkout…' : 'Continue to secure card payment'}
                    </button>
                  </form>
                )}

                {checkoutError && <p className="banner-error" role="alert">{checkoutError}</p>}
                {checkoutMessage && <p className="banner-notice" role="status">{checkoutMessage}</p>}
                {displayCurrency !== 'KES' && (
                  <p className="tier-secure-note">Displayed in {displayCurrency}; processed securely in KES.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function CallCreditsSheet({
  callMode = 'audio',
  partnerName,
  onPurchased,
  onOpenPlus,
  onClose,
}: {
  callMode?: 'audio' | 'video';
  partnerName?: string;
  onPurchased?: (newRemaining: number) => void;
  onOpenPlus?: () => void;
  onClose: () => void;
}) {
  const [pack, setPack] = useState<1 | 5 | 15>(1);
  const [step, setStep] = useState<'plan' | 'checkout'>('plan');
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [airtelPhone, setAirtelPhone] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [mpesaCheckoutRequestId, setMpesaCheckoutRequestId] = useState('');
  const [mpesaStatus, setMpesaStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [mpesaResultMessage, setMpesaResultMessage] = useState('');
  const [paystackReference, setPaystackReference] = useState('');
  const [paystackStatus, setPaystackStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [paystackMessage, setPaystackMessage] = useState('');
  const [showPaymentBurst, setShowPaymentBurst] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<string>('KES');
  const [localizedPacks, setLocalizedPacks] = useState<
    Array<{ count: number; formatted: string; unitFormatted: string }>
  >([]);

  const defaultPacks = [
    { count: 1 as const, tag: 'Pay per call', save: '', unit: 'KES20.00', total: 'KES20.00' },
    { count: 5 as const, tag: 'Save 35%', save: 'Popular', unit: 'KES13.00/ea', total: 'KES65.00' },
    { count: 15 as const, tag: 'Save 50%', save: 'Best Value', unit: 'KES9.93/ea', total: 'KES149.00' },
  ];
  const packs = defaultPacks.map(item => {
    const localized = localizedPacks.find(entry => entry.count === item.count);
    return localized ? { ...item, unit: localized.unitFormatted, total: localized.formatted } : item;
  });
  const activePack = packs.find(item => item.count === pack) ?? packs[0];

  useEffect(() => {
    let active = true;
    async function loadPrefill() {
      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        if (active && session.user.email) {
          setEmail(curr => curr || session.user.email || '');
        }
        const response = await fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        const data = await response.json().catch(() => null);
        if (!active || !response.ok || !data) return;
        if (typeof data.currency === 'string' && data.currency) {
          setDisplayCurrency(data.currency);
        }
        if (Array.isArray(data.callPacks)) {
          setLocalizedPacks(data.callPacks);
        }
        const prefill = data.prefill as { email?: string; phone?: string; fullName?: string } | undefined;
        if (prefill) {
          if (prefill.email) setEmail(curr => curr || prefill.email || '');
          if (prefill.fullName) setFullName(curr => curr || prefill.fullName || '');
          if (prefill.phone) {
            setPhoneNumber(curr => curr || prefill.phone || '');
            setAirtelPhone(curr => curr || prefill.phone || '');
            setBillingPhone(curr => curr || prefill.phone || '');
          }
        }
      } catch {
        // Keep KES fallbacks
      }
    }
    void loadPrefill();
    return () => { active = false; };
  }, []);

  async function getSessionInfo() {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Please sign in again before purchasing call credits.');
    return { supabase, token: session.access_token, userEmail: session.user.email || '' };
  }

  async function startMpesaCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token } = await getSessionInfo();
      const response = await fetch('/api/payments/daraja/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: 'call_credits',
          callCreditsCount: pack,
          phoneNumber: phoneNumber.trim(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start M-Pesa checkout.');
      if (!data.checkoutRequestId) throw new Error('Safaricom did not return a transaction tracking ID.');
      setMpesaCheckoutRequestId(String(data.checkoutRequestId));
      setMpesaStatus('pending');
      setMpesaResultMessage(data.message || 'Enter your M-Pesa PIN on your phone to unlock calling right away.');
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
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/daraja/status?checkoutRequestId=' + encodeURIComponent(mpesaCheckoutRequestId),
          { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not check payment status.');
        if (stopped) return;
        if (data.status === 'succeeded') {
          const { data: access } = await supabase.rpc('get_my_call_access');
          const nextRemaining = Math.max(
            pack,
            Number((access as { call_credits?: number } | null)?.call_credits ?? pack)
          );
          setMpesaStatus('succeeded');
          setMpesaResultMessage('Call credits added! Starting your call…');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            onPurchased?.(nextRemaining);
            onClose();
          }, 1500);
          return;
        }
        if (data.status === 'failed' || data.status === 'cancelled') {
          setMpesaStatus('failed');
          setMpesaResultMessage(data.providerResultDescription || 'M-Pesa payment was not completed.');
          return;
        }
      } catch {
        // Keep polling
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [mpesaCheckoutRequestId, mpesaStatus, pack, onPurchased, onClose]);

  async function startPaystackCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy) return;
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const { token, userEmail } = await getSessionInfo();
      const response = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: 'call_credits',
          callCreditsCount: pack,
          email: (email.trim() || userEmail).trim(),
          fullName: fullName.trim(),
          phoneNumber: method === 'airtel' ? airtelPhone.trim() : billingPhone.trim(),
          paymentMethod: method,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start Paystack checkout.');
      if (method === 'card') {
        if (!data.authorizationUrl) throw new Error('Paystack did not return a card checkout link.');
        window.location.assign(data.authorizationUrl);
        return;
      }
      if (!data.reference) throw new Error('Paystack did not return a payment reference.');
      setPaystackReference(String(data.reference));
      setPaystackStatus('pending');
      setPaystackMessage(data.displayText || 'Approve the prompt on your Airtel Money phone.');
      setCheckoutBusy(false);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not start Paystack checkout.');
      setCheckoutBusy(false);
    }
  }

  useEffect(() => {
    if (!paystackReference || paystackStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const { supabase, token } = await getSessionInfo();
        const response = await fetch(
          '/api/payments/paystack/status?reference=' + encodeURIComponent(paystackReference),
          { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }
        );
        const data = await response.json().catch(() => ({}));
        if (!stopped && response.ok && data.status === 'succeeded') {
          const { data: access } = await supabase.rpc('get_my_call_access');
          const nextRemaining = Math.max(
            pack,
            Number((access as { call_credits?: number } | null)?.call_credits ?? pack)
          );
          setPaystackStatus('succeeded');
          setPaystackMessage('Call credits added! Starting your call…');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            onPurchased?.(nextRemaining);
            onClose();
          }, 1500);
          return;
        }
        if (!stopped && response.ok && (data.status === 'failed' || data.status === 'cancelled')) {
          setPaystackStatus('failed');
          setPaystackMessage('Payment was not completed. Retry or switch method.');
          return;
        }
      } catch {
        // Keep polling
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [paystackReference, paystackStatus, pack, onPurchased, onClose]);

  return (
    <div
      className="upsell-fs-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !checkoutBusy) onClose();
      }}
    >
      <section className="upsell-fs-sheet is-theme-super" role="dialog" aria-modal="true" aria-label="Voice & Video Call Credits">
        {showPaymentBurst && (
          <div className="mpesa-success-overlay" role="status" aria-live="assertive">
            <div className="mpesa-success-burst" aria-hidden="true"><span>✓</span></div>
            <h2>Calls Unlocked!</h2>
            <p>{pack} Voice & Video Call{pack === 1 ? '' : 's'} ready.</p>
          </div>
        )}

        <header className="upsell-fs-topbar">
          <button type="button" className="upsell-fs-close" onClick={onClose} aria-label="Close" disabled={checkoutBusy}>×</button>
        </header>

        <div className="upsell-fs-body">
          <div className="upsell-fs-hero">
            <CallVibe3DIcon mode={callMode} />
            <h2 className="upsell-fs-title">
              Private <em className="upsell-serif-em">{callMode === 'video' ? 'Video' : 'Voice'}</em> Calls
            </h2>
            <p className="upsell-fs-subtitle">
              {partnerName
                ? `Start a 5-min private ${callMode === 'video' ? 'video' : 'voice'} Vibe Check with ${partnerName}. Unanswered calls refund automatically.`
                : 'Talk or video chat inside VELO without sharing your phone number. Unanswered calls refund automatically.'}
            </p>
          </div>

          <div className="upsell-pack-stack" role="radiogroup" aria-label="Call credits pack">
            {packs.map(item => {
              const selected = pack === item.count;
              return (
                <button
                  key={item.count}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`upsell-pack-card is-blue${selected ? ' active' : ''}`}
                  onClick={() => {
                    setPack(item.count);
                    setCheckoutError('');
                    trackCheckoutEvent('call_pack_selected', { count: item.count, mode: callMode });
                  }}
                  disabled={checkoutBusy}
                >
                  <div className="upsell-pack-left">
                    <div className="upsell-pack-meta">
                      {item.tag && <span className="upsell-pack-kicker is-blue">{item.tag}</span>}
                      {item.save && <span className="upsell-save-pill">{item.save}</span>}
                    </div>
                    <strong className="upsell-pack-name">
                      {item.count} Voice or Video Call{item.count === 1 ? '' : 's'}
                    </strong>
                    {item.count > 1 && (
                      <small style={{ fontSize: 12, color: '#52525b' }} className="tabular-nums">
                        {item.unit} per call
                      </small>
                    )}
                  </div>
                  <strong className="upsell-pack-price tabular-nums">{item.total}</strong>
                </button>
              );
            })}
          </div>

          {onOpenPlus && (
            <>
              <div className="upsell-or-divider" aria-hidden="true"><span>or</span></div>
              <div className="upsell-alt-tier-card">
                <div className="upsell-alt-tier-left">
                  <span className="upsell-alt-tier-badge">
                    <VeloMark size={17} variant="brand" boxed={false} />
                    <strong>Get VELO Plus</strong>
                  </span>
                  <span>Unlimited Voice & Video Calls · From KES 79</span>
                </div>
                <button
                  type="button"
                  className="upsell-select-pill"
                  onClick={() => {
                    onClose();
                    onOpenPlus();
                  }}
                >
                  Select
                </button>
              </div>
            </>
          )}
        </div>

        <footer className="upsell-fs-footer">
          <button
            type="button"
            className="upsell-cta-dark tabular-nums"
            disabled={checkoutBusy}
            onClick={() => {
              setStep('checkout');
              setMethod(null);
              setCheckoutError('');
              setCheckoutMessage('');
            }}
          >
            Continue for {activePack.total}
          </button>
        </footer>

        {step === 'checkout' && (
          <div className="plan-checkout-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !checkoutBusy) setStep('plan'); }}>
            <div className="plan-checkout-drawer" role="dialog" aria-modal="true" aria-label="Secure checkout">
              <span className="my-boosts-handle" aria-hidden="true" />
              <div className="tier-checkout-content">
                <button type="button" className="tier-back-link" onClick={() => { setStep('plan'); setMethod(null); setCheckoutError(''); }} disabled={checkoutBusy}>
                  ← Back to packs
                </button>
                <span className="eyebrow-line">VELO SECURE CHECKOUT</span>
                <h2>Choose how to pay</h2>
                <p className="tier-checkout-summary">
                  {pack} Call Credit{pack === 1 ? '' : 's'} · <strong className="tabular-nums">{activePack.total}</strong>
                </p>

                <div className="tier-payment-methods">
                  <button type="button" className={'tier-payment-method' + (method === 'mpesa' ? ' selected' : '')} onClick={() => { setMethod('mpesa'); setCheckoutError(''); setPaystackStatus('idle'); }}>
                    <span className="tier-method-icon">M</span>
                    <span><strong>M-Pesa</strong><small>Pay on your phone</small></span>
                    <span className="tier-method-radio">{method === 'mpesa' ? '●' : '○'}</span>
                  </button>
                  <button type="button" className={'tier-payment-method' + (method === 'card' ? ' selected' : '')} onClick={() => { setMethod('card'); setCheckoutError(''); setPaystackStatus('idle'); }}>
                    <span className="tier-method-icon card">▰</span>
                    <span><strong>Debit or credit card</strong><small>Paystack secure checkout</small></span>
                    <span className="tier-method-radio">{method === 'card' ? '●' : '○'}</span>
                  </button>
                  <button type="button" className={'tier-payment-method' + (method === 'airtel' ? ' selected' : '')} onClick={() => { setMethod('airtel'); setCheckoutError(''); setPaystackStatus('idle'); }}>
                    <span className="tier-method-icon">A</span>
                    <span><strong>Airtel Money</strong><small>Pay on your Airtel line</small></span>
                    <span className="tier-method-radio">{method === 'airtel' ? '●' : '○'}</span>
                  </button>
                </div>

                {method === 'mpesa' && mpesaStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Check your phone</strong>
                    <p>{mpesaResultMessage}</p>
                    <small>Waiting for Safaricom to confirm…</small>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Transaction not completed</strong>
                    <p>{mpesaResultMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button type="button" className="btn-secondary" onClick={() => { setMpesaStatus('idle'); setMpesaCheckoutRequestId(''); }}>Retry M-Pesa</button>
                      <button type="button" className="btn-dark-pill" onClick={() => { setMpesaStatus('idle'); setMpesaCheckoutRequestId(''); setMethod('card'); }}>Switch to Card</button>
                    </div>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startMpesaCheckout}>
                    <label htmlFor="call-mpesa-phone">M-Pesa phone number</label>
                    <input id="call-mpesa-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending payment request…' : `Pay ${activePack.total} with M-Pesa`}
                    </button>
                  </form>
                )}

                {method === 'airtel' && paystackStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Approve Airtel Money</strong>
                    <p>{paystackMessage}</p>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Payment not completed</strong>
                    <p>{paystackMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button type="button" className="btn-secondary" onClick={() => { setPaystackStatus('idle'); setPaystackReference(''); }}>Retry Airtel</button>
                      <button type="button" className="btn-dark-pill" onClick={() => { setPaystackStatus('idle'); setPaystackReference(''); setMethod('card'); }}>Switch to Card</button>
                    </div>
                  </div>
                )}

                {method === 'airtel' && paystackStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="call-airtel-email">Email address</label>
                    <input id="call-airtel-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="call-airtel-phone">Airtel Money phone number</label>
                    <input id="call-airtel-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={airtelPhone} onChange={e => setAirtelPhone(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Sending prompt…' : `Pay ${activePack.total} with Airtel Money`}
                    </button>
                  </form>
                )}

                {method === 'card' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="call-card-name">Full name</label>
                    <input id="call-card-name" autoComplete="name" placeholder="Name on your account" value={fullName} onChange={e => setFullName(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="call-card-email">Email address</label>
                    <input id="call-card-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="call-card-phone">Phone number</label>
                    <input id="call-card-phone" type="tel" autoComplete="tel" placeholder="Phone number" value={billingPhone} onChange={e => setBillingPhone(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy}>
                      {checkoutBusy ? 'Opening secure checkout…' : 'Continue to secure card payment'}
                    </button>
                  </form>
                )}

                {checkoutError && <p className="banner-error" role="alert">{checkoutError}</p>}
                {checkoutMessage && <p className="banner-notice" role="status">{checkoutMessage}</p>}
                {displayCurrency !== 'KES' && (
                  <p className="tier-secure-note">Displayed in {displayCurrency}; processed securely in KES.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

type MembershipDurationPrice = {
  durationDays: number;
  amountMinor?: number;
  displayAmount?: number;
  displayCurrency: string;
  formatted: string;
};

type MembershipPrice = {
  tier: VeloTierId;
  durations: MembershipDurationPrice[];
};

const FALLBACK_TIER_STARTING: Record<VeloTierId, string> = {
  plus: 'KES79.00',
  gold: 'KES149.00',
  platinum: 'KES249.00',
};

function formatPerWeekPrice(price?: MembershipDurationPrice): string {
  if (!price) return '';
  if (typeof price.displayAmount !== 'number' || !Number.isFinite(price.displayAmount)) {
    return price.formatted;
  }
  if (price.durationDays === 1) {
    return `${price.formatted} · 24h`;
  }
  if (price.durationDays === 3) {
    return `${price.formatted} · 3 days`;
  }
  const weeks = price.durationDays === 7 ? 1 : price.durationDays === 30 ? 4 : 26;
  const perWeek = price.displayAmount / weeks;
  try {
    const formatter = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: price.displayCurrency || 'KES',
      maximumFractionDigits: 2,
    });
    return `${formatter.format(perWeek)}/wk`;
  } catch {
    return `${price.displayCurrency || 'KES'}${perWeek.toFixed(2)}/wk`;
  }
}

function computeSavePercent(durations: MembershipDurationPrice[] | undefined, days: number): string {
  if (days === 1) return 'Try tonight';
  if (days === 3) return 'Fri–Sun';
  if (days === 7) return '';
  const weekly = durations?.find(item => item.durationDays === 7)?.displayAmount;
  const target = durations?.find(item => item.durationDays === days)?.displayAmount;
  if (typeof weekly === 'number' && typeof target === 'number' && weekly > 0) {
    const weeks = days === 30 ? 4 : 26;
    const perWeek = target / weeks;
    const pct = Math.round((1 - perWeek / weekly) * 100);
    if (pct >= 5 && pct < 95) return `Save ${pct}%`;
  }
  return days === 30 ? 'Save 50%' : 'Save 75%';
}

type CheckoutMethod = 'mpesa' | 'card' | 'airtel';

const DURATION_LIST = [1, 3, 7, 30, 180] as const;

export function TierPerksSheet({
  initialTier = 'gold',
  initialDuration = 7,
  promptReason,
  onPurchaseSuccess,
  onClose,
}: {
  initialTier?: VeloTierId;
  initialDuration?: 1 | 3 | 7 | 30 | 180;
  promptReason?: string;
  onPurchaseSuccess?: () => void;
  onClose: () => void;
}) {
  const [tier, setTier] = useState<VeloTierId>(initialTier);
  const [duration, setDuration] = useState<number>(initialDuration);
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
  const [airtelPhone, setAirtelPhone] = useState('');
  const [paystackReference, setPaystackReference] = useState('');
  const [paystackStatus, setPaystackStatus] = useState<'idle' | 'pending' | 'succeeded' | 'failed'>('idle');
  const [paystackMessage, setPaystackMessage] = useState('');
  const [showPaymentBurst, setShowPaymentBurst] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<string>('KES');
  const [autoRenew, setAutoRenew] = useState(true);

  const carouselRef = useRef<HTMLDivElement>(null);
  const isProgrammaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setTier(initialTier);
  }, [initialTier]);

  useEffect(() => {
    setDuration(initialDuration);
    const idx = DURATION_LIST.indexOf(initialDuration);
    const track = carouselRef.current;
    if (!track || idx < 0) return;
    const card = track.children[idx] as HTMLElement | undefined;
    if (!card) return;
    isProgrammaticScrollRef.current = true;
    card.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 160);
  }, [initialDuration]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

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
          if (typeof data.currency === 'string' && data.currency) {
            setDisplayCurrency(data.currency);
          }
          const prefill = data.prefill as { email?: string; phone?: string; fullName?: string } | undefined;
          const fallbackEmail = prefill?.email || session.user.email || '';
          if (fallbackEmail) setEmail(curr => curr || fallbackEmail);
          if (prefill?.fullName) setFullName(curr => curr || prefill.fullName || '');
          if (prefill?.phone) {
            setPhoneNumber(curr => curr || prefill.phone || '');
            setAirtelPhone(curr => curr || prefill.phone || '');
            setBillingPhone(curr => curr || prefill.phone || '');
          }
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

  const tierDetails: Record<
    VeloTierId,
    {
      label: string;
      badge: string;
      headline: string;
      color: string;
      markVariant: 'brand' | 'gold' | 'mono';
      perks: Array<{ title: string; sub?: string }>;
    }
  > = {
    plus: {
      label: 'VELO Plus',
      badge: 'PLUS',
      headline: 'Unlimited Likes. Unlimited Voice & Video Calls. Unlimited Passport™. Go Incognito.',
      color: '#e11d48',
      markVariant: 'brand',
      perks: [
        { title: 'Unlimited Voice & Video Calls', sub: 'Start 5-minute private Vibe Checks anytime without per-call fees.' },
        { title: 'Unlimited Likes' },
        { title: 'Unlimited Passport™ Mode', sub: 'Match and chat with people anywhere in the world.' },
        { title: 'Go Incognito', sub: 'Only people you already liked can see your profile.' },
        { title: 'Control Your Profile', sub: 'Only show what you want them to know.' },
        { title: 'Control Who Sees You', sub: 'Manage who you’re seen by in Swipe.' },
        { title: 'Hide Ads' },
      ],
    },
    gold: {
      label: 'VELO Gold',
      badge: 'GOLD',
      headline: 'See Who Likes You. Unlimited Calls & Rewinds. Super Likes. Free Boost.',
      color: '#d97706',
      markVariant: 'gold',
      perks: [
        { title: 'See Who Likes You', sub: 'Match instantly with people who already liked you.' },
        { title: 'Unlimited Voice & Video Calls', sub: 'Start 5-minute private Vibe Checks anytime without per-call fees.' },
        { title: 'Unlimited Rewinds', sub: 'Go back and undo your last swipe anytime.' },
        { title: '2 Free Super Likes per week', sub: 'Stand out and get noticed faster.' },
        { title: '1 Free Boost per month', sub: 'Available on 1 month or longer plans.' },
        { title: 'Unlimited Likes' },
        { title: 'Unlimited Passport™ Mode', sub: 'Match and chat with people anywhere in the world.' },
        { title: 'Go Incognito', sub: 'Only people you already liked can see your profile.' },
        { title: 'Control Your Profile & Who Sees You' },
        { title: 'Hide Ads' },
      ],
    },
    platinum: {
      label: 'VELO Platinum',
      badge: 'PLATINUM',
      headline: 'Priority Likes. Unlimited Calls. Message Before Matching. Everything in VELO Gold.',
      color: '#111827',
      markVariant: 'mono',
      perks: [
        { title: 'Priority Likes', sub: 'Your Likes are seen sooner by people you like.' },
        { title: 'Unlimited Voice & Video Calls', sub: 'Start 5-minute private Vibe Checks anytime without per-call fees.' },
        { title: '3 Free First Impressions per week', sub: 'Stand out with a message before matching.' },
        { title: '3 Free Super Likes per week' },
        { title: 'See Who Likes You' },
        { title: 'Unlimited Rewinds' },
        { title: '1 Free Boost per month', sub: 'Available on 1 month or longer plans.' },
        { title: 'Unlimited Likes' },
        { title: 'Unlimited Passport™ Mode' },
        { title: 'Go Incognito & Hide Ads' },
      ],
    },
  };

  const current = tierDetails[tier];
  const currentPlan = plans.find(plan => plan.tier === tier);
  const selectedPrice = currentPlan?.durations.find(item => item.durationDays === duration);
  const durationNames: Record<number, string> = {
    1: '24h Pass',
    3: 'Weekend Pass',
    7: '1 Week',
    30: '1 Month',
    180: '6 Months',
  };
  const durationKickers: Record<number, string> = {
    1: 'Micro-Pass',
    3: 'Flexible',
    7: 'Popular',
    30: '',
    180: 'Best Value',
  };

  function selectDurationAndScroll(days: number) {
    setDuration(days);
    setCheckoutError('');
    if (days === 1 || days === 3) {
      void Promise.resolve(
        createClient().rpc('log_funnel_event', {
          p_event_type: 'micro_pass_selected',
          p_meta: { tier, days },
        })
      ).catch(() => undefined);
    }
    const idx = DURATION_LIST.indexOf(days as 1 | 3 | 7 | 30 | 180);
    const track = carouselRef.current;
    if (!track || idx < 0) return;
    const card = track.children[idx] as HTMLElement | undefined;
    if (!card) return;
    isProgrammaticScrollRef.current = true;
    card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 360);
  }

  function handleCarouselScroll() {
    if (isProgrammaticScrollRef.current) return;
    const track = carouselRef.current;
    if (!track) return;
    const center = track.scrollLeft + track.clientWidth / 2;
    let closestIdx = 0;
    let closestDist = Infinity;
    for (let i = 0; i < track.children.length; i += 1) {
      const child = track.children[i] as HTMLElement;
      const childCenter = child.offsetLeft + child.offsetWidth / 2;
      const dist = Math.abs(childCenter - center);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    const nextDays = DURATION_LIST[closestIdx];
    if (nextDays && nextDays !== duration) {
      setDuration(nextDays);
    }
  }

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
      const data = await response.json().catch(() => ({}));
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
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not check payment status.');

        if (stopped) return;
        if (data.status === 'succeeded') {
          setMpesaStatus('succeeded');
          setMpesaResultMessage('Transaction successfully completed.');
          setCheckoutMessage('');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            if (onPurchaseSuccess) {
              onPurchaseSuccess();
              onClose();
            } else {
              window.location.reload();
            }
          }, 2200);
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
  }, [mpesaCheckoutRequestId, mpesaStatus, onPurchaseSuccess, onClose]);

  async function startPaystackCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckoutError('');
    setCheckoutMessage('');
    setCheckoutBusy(true);
    try {
      const token = await getSessionToken();
      const response = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier,
          durationDays: duration,
          email: email.trim(),
          fullName: fullName.trim(),
          phoneNumber: method === 'airtel' ? airtelPhone.trim() : billingPhone.trim(),
          paymentMethod: method,
          autoRenew: method === 'card' ? autoRenew : false,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not start Paystack checkout.');
      if (method === 'card') {
        if (!data.authorizationUrl) throw new Error('Paystack did not return a card checkout link.');
        window.location.assign(data.authorizationUrl);
        return;
      }
      if (!data.reference) throw new Error('Paystack did not return a payment reference.');
      setPaystackReference(String(data.reference));
      setPaystackStatus('pending');
      if (method === 'airtel') {
        setPaystackMessage(data.displayText || 'Approve the payment prompt on your Airtel Money phone.');
      }
      setCheckoutBusy(false);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Could not start Paystack checkout.');
      setCheckoutBusy(false);
    }
  }

  useEffect(() => {
    if (!paystackReference || paystackStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const token = await getSessionToken();
        const response = await fetch('/api/payments/paystack/status?reference=' + encodeURIComponent(paystackReference), {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
        });
        const data = await response.json().catch(() => ({}));
        if (!stopped && response.ok && data.status === 'succeeded') {
          setPaystackStatus('succeeded');
          setPaystackMessage('Payment confirmed. Your membership is now active.');
          setShowPaymentBurst(true);
          window.setTimeout(() => {
            if (onPurchaseSuccess) {
              onPurchaseSuccess();
              onClose();
            } else {
              window.location.reload();
            }
          }, 2200);
          return;
        }
        if (!stopped && response.ok && (data.status === 'failed' || data.status === 'cancelled')) {
          setPaystackStatus('failed');
          setPaystackMessage('The payment was not completed. You can try again or choose another method.');
          return;
        }
      } catch {
        // Keep polling while the provider confirmation is pending.
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [paystackReference, paystackStatus, onPurchaseSuccess, onClose]);

  return (
    <div
      className="upsell-fs-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !checkoutBusy) onClose();
      }}
    >
      <section
        className={`upsell-fs-sheet is-tier-${tier}`}
        role="dialog"
        aria-modal="true"
        aria-label={step === 'plan' ? current.label : 'Secure checkout'}
      >
        {showPaymentBurst && (
          <div className="mpesa-success-overlay" role="status" aria-live="assertive">
            <div className="mpesa-confetti" aria-hidden="true">
              {Array.from({ length: 24 }, (_, i) => (
                <i key={i} />
              ))}
            </div>
            <div className="mpesa-success-burst" aria-hidden="true">
              <span>✓</span>
            </div>
            <h2>Payment successful!</h2>
            <p>Your {current.label} membership is now active.</p>
          </div>
        )}

        <header className="upsell-fs-topbar is-centered">
          <button
            type="button"
            className="upsell-fs-close"
            onClick={onClose}
            aria-label="Close"
            disabled={checkoutBusy}
          >
            ×
          </button>
          <div className="plan-brand-header">
            <VeloMark size={20} variant={current.markVariant} boxed={false} />
            <span className="plan-brand-word">VELO</span>
            <span className={`plan-tier-tag is-${tier}`}>{current.badge}</span>
          </div>
          <span className="upsell-fs-spacer" aria-hidden="true" />
        </header>

        <div className="upsell-fs-body is-plan-body">
          <div className="plan-tier-switcher" role="tablist" aria-label="Switch VELO tier">
            {(['plus', 'gold', 'platinum'] as VeloTierId[]).map(item => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={tier === item}
                className={`plan-tier-switch-btn${tier === item ? ` active is-${item}` : ''}`}
                onClick={() => {
                  setTier(item);
                  setCheckoutError('');
                }}
              >
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </button>
            ))}
          </div>

          {promptReason && <p className="tier-prompt-banner plan-prompt-banner">{promptReason}</p>}

          <h2 className="plan-hero-headline">{current.headline}</h2>

          <p className="plan-section-label">Select a Plan</p>

          <div
            ref={carouselRef}
            className="plan-carousel-track"
            onScroll={handleCarouselScroll}
            role="radiogroup"
            aria-label="Billing duration"
          >
            {DURATION_LIST.map(days => {
              const price = currentPlan?.durations.find(item => item.durationDays === days);
              const selected = duration === days;
              const saveText = computeSavePercent(currentPlan?.durations, days);
              const kicker = durationKickers[days];
              return (
                <button
                  key={days}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`plan-carousel-card is-${tier}${selected ? ' selected' : ''}`}
                  onClick={() => selectDurationAndScroll(days)}
                  disabled={loadingPrices && !price}
                >
                  <div className="plan-card-top">
                    <span className={`plan-card-kicker${kicker ? '' : ' is-empty'}`}>
                      {kicker || 'Flexible'}
                    </span>
                    {selected && (
                      <span className={`plan-card-check is-${tier}`} aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <strong className="plan-card-duration">{durationNames[days]}</strong>
                  <div className="plan-card-bottom">
                    <span className="plan-card-weekly tabular-nums">
                      {loadingPrices
                        ? 'Loading…'
                        : price
                          ? formatPerWeekPrice(price)
                          : 'Sign in'}
                    </span>
                    {saveText && <span className="plan-card-save-pill">{saveText}</span>}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="plan-carousel-dots" role="tablist" aria-label="Plan duration pages">
            {DURATION_LIST.map(days => (
              <button
                key={days}
                type="button"
                role="tab"
                aria-selected={duration === days}
                aria-label={durationNames[days]}
                className={`plan-dot${duration === days ? ' active' : ''}`}
                onClick={() => selectDurationAndScroll(days)}
              />
            ))}
          </div>

          <div className="plan-included-box">
            <span className="plan-included-label">Included with {current.label}</span>
            <ul className="plan-included-list">
              {current.perks.map(perk => (
                <li key={perk.title} className="plan-included-item">
                  <span className="plan-included-tick" aria-hidden="true">
                    ✓
                  </span>
                  <div>
                    <strong>{perk.title}</strong>
                    {perk.sub && <p>{perk.sub}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {checkoutError && step === 'plan' && (
            <p className="banner-error" role="alert" style={{ marginTop: 12 }}>
              {checkoutError}
            </p>
          )}

          <p className="plan-terms-copy">
            By tapping Continue, you confirm your plan selection and agree to our{' '}
            <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>. Secure payment via M-Pesa, card, or Airtel Money on the next step.
          </p>
        </div>

        <footer className="upsell-fs-footer">
          <button
            type="button"
            className="upsell-cta-dark tabular-nums"
            disabled={loadingPrices || !selectedPrice}
            onClick={() => {
              setStep('checkout');
              setCheckoutError('');
              setMethod(null);
            }}
          >
            {loadingPrices
              ? 'Loading prices…'
              : selectedPrice
                ? `Continue for ${selectedPrice.formatted} total`
                : 'Price unavailable'}
          </button>
        </footer>

        {step === 'checkout' && (
          <div
            className="plan-checkout-overlay"
            role="presentation"
            onMouseDown={e => {
              if (e.target === e.currentTarget && !checkoutBusy) {
                setStep('plan');
                setMethod(null);
                setCheckoutError('');
              }
            }}
          >
            <div className="plan-checkout-drawer" role="dialog" aria-modal="true" aria-label="Secure checkout">
              <span className="my-boosts-handle" aria-hidden="true" />
              <div className="tier-checkout-content">
                <button
                  type="button"
                  className="tier-back-link"
                  onClick={() => {
                    setStep('plan');
                    setMethod(null);
                    setCheckoutError('');
                  }}
                  disabled={checkoutBusy}
                >
                  ← Back to plan
                </button>
                <span className="eyebrow-line">VELO SECURE CHECKOUT</span>
                <h2>Choose how to pay</h2>
                <p className="tier-checkout-summary">
                  {current.label} · {durationNames[duration]}{' '}
                  <strong className="tabular-nums">{selectedPrice?.formatted || ''}</strong>
                </p>
                <div className="tier-payment-methods">
                  <button
                    type="button"
                    className={'tier-payment-method' + (method === 'mpesa' ? ' selected' : '')}
                    onClick={() => {
                      setMethod('mpesa');
                      setCheckoutError('');
                      setCheckoutMessage('');
                      setPaystackStatus('idle');
                      setPaystackReference('');
                    }}
                  >
                    <span className="tier-method-icon">M</span>
                    <span>
                      <strong>M-Pesa</strong>
                      <small>Pay securely on your phone</small>
                    </span>
                    <span className="tier-method-radio">{method === 'mpesa' ? '●' : '○'}</span>
                  </button>
                  <button type="button" className={'tier-payment-method' + (method === 'card' ? ' selected' : '')} onClick={() => { setMethod('card'); setCheckoutError(''); setCheckoutMessage(''); setPaystackStatus('idle'); setPaystackReference(''); }}>
                    <span className="tier-method-icon card">▰</span><span><strong>Debit or credit card</strong><small>Paystack card-only checkout</small></span><span className="tier-method-radio">{method === 'card' ? '●' : '○'}</span>
                  </button>
                  <button type="button" className={'tier-payment-method' + (method === 'airtel' ? ' selected' : '')} onClick={() => { setMethod('airtel'); setCheckoutError(''); setCheckoutMessage(''); setPaystackStatus('idle'); setPaystackReference(''); }}>
                    <span className="tier-method-icon">A</span><span><strong>Airtel Money</strong><small>Get a payment prompt on your Airtel line</small></span><span className="tier-method-radio">{method === 'airtel' ? '●' : '○'}</span>
                  </button>
                </div>

                {method === 'mpesa' && mpesaStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Check your phone</strong>
                    <p>
                      {mpesaResultMessage ||
                        'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.'}
                    </p>
                    <small>Waiting for Safaricom to confirm your payment…</small>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Transaction not completed</strong>
                    <p>{mpesaResultMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_retry_clicked', { sku: tier, days: duration, method: 'mpesa' });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                        }}
                      >
                        Retry M-Pesa
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'mpesa', to: 'card', sku: tier, days: duration });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                          setMethod('card');
                        }}
                      >
                        Switch to Card
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'mpesa', to: 'airtel', sku: tier, days: duration });
                          setMpesaStatus('idle');
                          setMpesaCheckoutRequestId('');
                          setMpesaResultMessage('');
                          setMethod('airtel');
                        }}
                      >
                        Airtel Money
                      </button>
                    </div>
                  </div>
                )}

                {method === 'mpesa' && mpesaStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startMpesaCheckout}>
                    <label htmlFor="velo-mpesa-phone">M-Pesa phone number</label>
                    <input
                      id="velo-mpesa-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="07XX XXX XXX"
                      value={phoneNumber}
                      onChange={e => setPhoneNumber(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy || !selectedPrice}>
                      {checkoutBusy
                        ? 'Sending payment request…'
                        : 'Pay ' + (selectedPrice?.formatted || '') + ' with M-Pesa'}
                    </button>
                  </form>
                )}

                {method === 'airtel' && paystackStatus === 'pending' && (
                  <div className="mpesa-waiting-panel" role="status" aria-live="polite">
                    <span className="mpesa-waiting-spinner" aria-hidden="true" />
                    <strong>Approve the Airtel Money prompt</strong>
                    <p>{paystackMessage}</p>
                    <small>Waiting for Paystack to confirm your payment…</small>
                  </div>
                )}
                {method === 'airtel' && paystackStatus === 'failed' && (
                  <div className="mpesa-failed-panel" role="alert">
                    <strong>Payment not completed</strong>
                    <p>{paystackMessage}</p>
                    <div className="checkout-recovery-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_retry_clicked', { sku: tier, days: duration, method: 'airtel' });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                        }}
                      >
                        Retry Airtel
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'airtel', to: 'card', sku: tier, days: duration });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                          setMethod('card');
                        }}
                      >
                        Switch to Card
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          trackCheckoutEvent('checkout_method_switched', { from: 'airtel', to: 'mpesa', sku: tier, days: duration });
                          setPaystackStatus('idle');
                          setPaystackReference('');
                          setMethod('mpesa');
                        }}
                      >
                        M-Pesa
                      </button>
                    </div>
                  </div>
                )}
                {method === 'airtel' && paystackStatus === 'idle' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="velo-airtel-email">Email address</label>
                    <input id="velo-airtel-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required disabled={checkoutBusy} />
                    <label htmlFor="velo-airtel-phone">Airtel Money phone number</label>
                    <input id="velo-airtel-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={airtelPhone} onChange={e => setAirtelPhone(e.target.value)} required disabled={checkoutBusy} />
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy || !selectedPrice}>{checkoutBusy ? 'Sending Airtel prompt…' : 'Pay ' + (selectedPrice?.formatted || '') + ' with Airtel Money'}</button>
                  </form>
                )}
                {method === 'card' && (
                  <form className="tier-checkout-form" onSubmit={startPaystackCheckout}>
                    <label htmlFor="velo-card-name">Full name</label>
                    <input
                      id="velo-card-name"
                      autoComplete="name"
                      placeholder="Name on your account"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="velo-card-email">Email address</label>
                    <input
                      id="velo-card-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label htmlFor="velo-card-phone">Phone number</label>
                    <input
                      id="velo-card-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="Phone number"
                      value={billingPhone}
                      onChange={e => setBillingPhone(e.target.value)}
                      required
                      disabled={checkoutBusy}
                    />
                    <label className="tier-autorenew-row" htmlFor="velo-card-autorenew">
                      <input
                        id="velo-card-autorenew"
                        type="checkbox"
                        checked={autoRenew}
                        onChange={e => setAutoRenew(e.target.checked)}
                        disabled={checkoutBusy}
                      />
                      <span>Auto-renew on expiry so you keep benefits uninterrupted (cancel anytime)</span>
                    </label>
                    <button type="submit" className="btn-dark-pill" disabled={checkoutBusy || !selectedPrice}>
                      {checkoutBusy ? 'Opening secure checkout…' : 'Continue to secure card payment'}
                    </button>
                    <p className="tier-secure-note">
                      Your card details are entered securely on Paystack. VELO never stores your card number or CVV.
                    </p>
                  </form>
                )}

                {checkoutError && (
                  <p className="banner-error" role="alert">
                    {checkoutError}
                  </p>
                )}
                {checkoutMessage && (
                  <p className="banner-notice" role="status">
                    {checkoutMessage}
                  </p>
                )}
                <p className="tier-secure-note">
                  Payments are encrypted and membership activates after provider confirmation.
                  {displayCurrency !== 'KES' ? ` Displayed in ${displayCurrency}; processed securely in KES.` : ''}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

const COMPARE_TIERS: VeloTierId[] = ['plus', 'gold', 'platinum'];

function LockSmallIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17 10h-1V7a4 4 0 0 0-8 0v3H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2Zm-7-3a2 2 0 1 1 4 0v3h-4V7Z" />
    </svg>
  );
}

export function MySubscriptionSheet({
  currentTier = 'free',
  initialTier = 'plus',
  onSelectTier,
  onClose,
}: {
  currentTier?: 'free' | VeloTierId;
  initialTier?: VeloTierId;
  onSelectTier: (tier: VeloTierId) => void;
  onClose: () => void;
}) {
  const [activeTier, setActiveTier] = useState<VeloTierId>(initialTier);
  const [startingPrices, setStartingPrices] = useState<Record<VeloTierId, string>>(FALLBACK_TIER_STARTING);
  const heroTrackRef = useRef<HTMLDivElement>(null);
  const isProgrammaticRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const idx = COMPARE_TIERS.indexOf(initialTier);
    const track = heroTrackRef.current;
    if (track && idx > 0) {
      const child = track.children[idx] as HTMLElement | undefined;
      if (child) child.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
    }
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, [initialTier]);

  useEffect(() => {
    let active = true;
    async function loadPrices() {
      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const response = await fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!active || !Array.isArray(data.plans)) return;
        const next: Record<VeloTierId, string> = { ...FALLBACK_TIER_STARTING };
        for (const plan of data.plans as MembershipPrice[]) {
          const minPrice = plan.durations?.find(d => d.durationDays === 7)?.formatted;
          if (minPrice && (plan.tier === 'plus' || plan.tier === 'gold' || plan.tier === 'platinum')) {
            next[plan.tier] = minPrice;
          }
        }
        setStartingPrices(next);
      } catch {
        // Keep KES fallback display when offline or guest preview
      }
    }
    void loadPrices();
    return () => { active = false; };
  }, []);

  function scrollToTier(target: VeloTierId) {
    setActiveTier(target);
    const idx = COMPARE_TIERS.indexOf(target);
    const track = heroTrackRef.current;
    if (!track || idx < 0) return;
    const card = track.children[idx] as HTMLElement | undefined;
    if (!card) return;
    isProgrammaticRef.current = true;
    card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticRef.current = false;
    }, 360);
  }

  function handleHeroScroll() {
    if (isProgrammaticRef.current) return;
    const track = heroTrackRef.current;
    if (!track) return;
    const center = track.scrollLeft + track.clientWidth / 2;
    let closestIdx = 0;
    let closestDist = Infinity;
    for (let i = 0; i < track.children.length; i += 1) {
      const child = track.children[i] as HTMLElement;
      const dist = Math.abs(child.offsetLeft + child.offsetWidth / 2 - center);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    const nextTier = COMPARE_TIERS[closestIdx];
    if (nextTier && nextTier !== activeTier) {
      setActiveTier(nextTier);
    }
  }

  const tierMeta: Record<VeloTierId, { badge: string; tagline: string; markVariant: 'brand' | 'gold' | 'mono' }> = {
    plus: { badge: 'PLUS', tagline: 'Unlimited Likes & private browsing', markVariant: 'brand' },
    gold: { badge: 'GOLD', tagline: 'See Who Likes You & weekly perks', markVariant: 'gold' },
    platinum: { badge: 'PLATINUM', tagline: 'Priority Likes & First Impressions', markVariant: 'mono' },
  };

  const groups: Array<{
    title: string;
    items: Array<{ title: string; sub?: string; tiers: VeloTierId[] }>;
  }> = [
    {
      title: 'Upgrade Your Likes',
      items: [
        { title: 'Unlimited Likes', tiers: ['plus', 'gold', 'platinum'] },
        { title: 'See Who Likes You', tiers: ['gold', 'platinum'] },
        {
          title: 'Priority Likes',
          sub: 'Your Likes will be seen sooner with Priority Likes.',
          tiers: ['platinum'],
        },
      ],
    },
    {
      title: 'Enhance Your Experience',
      items: [
        { title: 'Unlimited Rewinds', tiers: ['gold', 'platinum'] },
        {
          title: '1 Free Boost per month',
          sub: 'Free monthly Boost only available for 1 month or longer subscriptions.',
          tiers: ['gold', 'platinum'],
        },
        {
          title: `${activeTier === 'platinum' ? '3' : '2'} Free Super Likes per week`,
          tiers: ['gold', 'platinum'],
        },
        {
          title: '3 Free First Impressions per week',
          sub: 'Stand out with a message before matching.',
          tiers: ['platinum'],
        },
      ],
    },
    {
      title: 'Premium Discovery',
      items: [
        {
          title: 'Unlimited Passport™ Mode*',
          sub: 'Match and chat with people anywhere in the world.',
          tiers: ['plus', 'gold', 'platinum'],
        },
      ],
    },
    {
      title: 'Take Control',
      items: [
        {
          title: 'Go Incognito',
          sub: 'Only people you already liked can see your profile.',
          tiers: ['plus', 'gold', 'platinum'],
        },
        {
          title: 'Control Your Profile',
          sub: 'Only show what you want them to know.',
          tiers: ['plus', 'gold', 'platinum'],
        },
        {
          title: 'Control Who Sees You',
          sub: 'Manage who you’re seen by.',
          tiers: ['plus', 'gold', 'platinum'],
        },
        { title: 'Hide Ads', tiers: ['plus', 'gold', 'platinum'] },
      ],
    },
  ];

  const activeStartPrice = startingPrices[activeTier] ?? FALLBACK_TIER_STARTING[activeTier];

  return (
    <div
      className="upsell-fs-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="upsell-fs-sheet is-theme-compare" role="dialog" aria-modal="true" aria-label="My Subscription">
        <header className="upsell-fs-topbar is-centered is-compare">
          <button type="button" className="upsell-fs-close" onClick={onClose} aria-label="Close">
            ×
          </button>
          <h2 className="sub-compare-heading">My Subscription</h2>
          <span className="upsell-fs-spacer" aria-hidden="true" />
        </header>

        <div className="upsell-fs-body is-compare-body">
          <div
            ref={heroTrackRef}
            className="sub-compare-hero-track"
            onScroll={handleHeroScroll}
            role="tablist"
            aria-label="VELO membership tiers"
          >
            {COMPARE_TIERS.map(tierId => {
              const meta = tierMeta[tierId];
              const isCurrent = currentTier === tierId;
              return (
                <button
                  key={tierId}
                  type="button"
                  role="tab"
                  aria-selected={activeTier === tierId}
                  className={`sub-compare-hero-card is-${tierId}${activeTier === tierId ? ' active' : ''}`}
                  onClick={() => scrollToTier(tierId)}
                >
                  <div className="sub-compare-hero-brand">
                    <VeloMark size={24} variant={meta.markVariant} boxed={false} />
                    <span className="sub-compare-hero-word">VELO</span>
                    <span className={`plan-tier-tag is-${tierId}`}>{meta.badge}</span>
                  </div>
                  <span className="sub-compare-hero-sub">
                    {isCurrent ? 'Your current active plan' : meta.tagline}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="plan-carousel-dots" aria-hidden="false" role="tablist" aria-label="Tier slides">
            {COMPARE_TIERS.map(tierId => (
              <button
                key={tierId}
                type="button"
                role="tab"
                aria-selected={activeTier === tierId}
                aria-label={`VELO ${tierId}`}
                className={`plan-dot${activeTier === tierId ? ' active' : ''}`}
                onClick={() => scrollToTier(tierId)}
              />
            ))}
          </div>

          <div className="sub-compare-groups">
            {groups.map(group => (
              <div key={group.title} className="plan-included-box is-compare-box">
                <span className="plan-included-label">{group.title}</span>
                <ul className="plan-included-list">
                  {group.items.map(item => {
                    const included = item.tiers.includes(activeTier);
                    return (
                      <li
                        key={item.title}
                        className={`plan-included-item${included ? '' : ' is-locked'}`}
                      >
                        <span className={included ? 'plan-included-tick' : 'plan-included-lock'} aria-hidden="true">
                          {included ? '✓' : <LockSmallIcon />}
                        </span>
                        <div>
                          <strong>{item.title}</strong>
                          {item.sub && <p>{item.sub}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          <p className="plan-terms-copy" style={{ marginBottom: 8 }}>
            *Passport™ Mode lets you change your discovery city. View full details in our{' '}
            <Link href="/terms">Terms</Link>.
          </p>
        </div>

        <footer className="upsell-fs-footer is-compare-footer">
          <button
            type="button"
            className="upsell-cta-dark is-uppercase tabular-nums"
            onClick={() => {
              onClose();
              onSelectTier(activeTier);
            }}
          >
            STARTING AT {activeStartPrice}
          </button>
        </footer>
      </section>
    </div>
  );
}

export function ProfileUpgradeDock({
  tier = 'free',
  boostActive = false,
  superLikesCount = 0,
  boostsCount = 0,
  onOpenBanner,
  onOpenSuperLikes,
  onOpenBoosts,
  onOpenSubscriptions,
}: {
  tier?: 'free' | VeloTierId;
  boostActive?: boolean;
  superLikesCount?: number;
  boostsCount?: number;
  onOpenBanner: () => void;
  onOpenSuperLikes: () => void;
  onOpenBoosts: () => void;
  onOpenSubscriptions: () => void;
}) {
  const isFree = tier === 'free';
  const badgeLabel = isFree ? 'PLUS' : tier.toUpperCase();
  const markVariant = tier === 'gold' ? 'gold' : tier === 'platinum' ? 'mono' : 'brand';

  return (
    <aside className="profile-upgrade-dock" aria-label="Membership & boosts">
      <div className="profile-upgrade-dock-inner">
        <button
          type="button"
          className={`profile-dock-banner is-${isFree ? 'plus' : tier}`}
          onClick={onOpenBanner}
        >
          <div className="profile-dock-banner-copy">
            <div className="profile-dock-banner-head">
              <VeloMark size={15} variant={markVariant} boxed={false} />
              <span className="profile-dock-brand">VELO</span>
              <span className={`plan-tier-tag is-xs is-${isFree ? 'plus' : tier}`}>{badgeLabel}</span>
              <strong className="profile-dock-headline">
                {isFree ? 'Unlimited Likes' : 'Active Plan'}
              </strong>
            </div>
            <span className="profile-dock-sub">
              {isFree
                ? 'You are out of Likes. Unlock more now.'
                : `VELO ${tier.charAt(0).toUpperCase() + tier.slice(1)} benefits are active.`}
            </span>
          </div>
          <span className="profile-dock-arrow" aria-hidden="true">
            →
          </span>
        </button>

        <div className="profile-dock-pills">
          <button type="button" className="profile-dock-pill" onClick={onOpenSuperLikes}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="#0ea5e9" aria-hidden="true">
              <path d="M12 2.5 14.9 8.4l6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" />
            </svg>
            <span className="tabular-nums">{superLikesCount} Super Likes</span>
          </button>

          <button type="button" className="profile-dock-pill" onClick={onOpenBoosts}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="#9333ea" aria-hidden="true">
              <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
            </svg>
            <span className="tabular-nums">{boostActive ? 'Boost Active' : `${boostsCount} Boosts`}</span>
          </button>

          <button type="button" className="profile-dock-pill" onClick={onOpenSubscriptions}>
            <VeloMark size={13} variant="brand" boxed={false} />
            <span>Subscriptions</span>
          </button>
        </div>
      </div>
    </aside>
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
  const effectiveCityFilter = passportUnlocked ? selectedCityFilter : '';
  const [customCity, setCustomCity] = useState(effectiveCityFilter);

  function handleLockedPassport() {
    onClose();
    onRequireUpgrade?.();
  }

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
        <span className="eyebrow-line">
          {passportUnlocked ? 'Passport Mode · Active' : 'Passport Mode · VELO Plus'}
        </span>
        <h2>Change Location</h2>
        <p className="report-lead">
          {passportUnlocked
            ? 'Swipe and connect with members in any city without changing your real neighborhood.'
            : 'Passport Mode lets you swipe and match in any city. Upgrade to VELO Plus, Gold, or Platinum to unlock it.'}
        </p>

        <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            className={`location-row-card${effectiveCityFilter === '' ? ' active' : ''}`}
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
            <span style={{ color: 'var(--brand)', fontWeight: 800 }}>
              {effectiveCityFilter === '' ? '✓' : '📍'}
            </span>
          </button>

          {PASSPORT_CITIES.map(cityName => {
            const active = effectiveCityFilter.toLowerCase() === cityName.toLowerCase();
            return (
              <button
                key={cityName}
                type="button"
                className={`location-row-card${active ? ' active' : ''}`}
                style={passportUnlocked ? undefined : { opacity: 0.78 }}
                onClick={() => {
                  if (!passportUnlocked) {
                    handleLockedPassport();
                    return;
                  }
                  onSelectCity(cityName);
                  onClose();
                }}
              >
                <div>
                  <strong style={{ display: 'block', fontSize: 14 }}>{cityName}</strong>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {passportUnlocked ? 'Passport City' : 'VELO Plus · Gold · Platinum'}
                  </span>
                </div>
                <span style={{ color: passportUnlocked ? 'var(--brand)' : 'var(--ink-muted)', fontWeight: 800 }}>
                  {active ? '✓' : passportUnlocked ? '✈️' : '🔒'}
                </span>
              </button>
            );
          })}
        </div>

        {passportUnlocked ? (
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={e => {
              e.preventDefault();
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
        ) : (
          <button
            type="button"
            className="btn-dark-pill"
            style={{ width: '100%' }}
            onClick={handleLockedPassport}
          >
            Unlock Passport Mode · View Plans
          </button>
        )}
      </section>
    </div>
  );
}
