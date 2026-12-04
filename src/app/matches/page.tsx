'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import ReportDialog from '@/components/ReportDialog';

type MatchRow = { id: string; user_one: string; user_two: string; created_at: string };
type Person = {
  id: string;
  display_name: string;
  age: number;
  city: string;
  avatar_url: string | null;
  bio: string | null;
};
type MessageSummary = { match_id: string; sender_id: string; body: string; created_at: string };
type ReadCursor = { match_id: string; last_read_at: string };
type MatchCard = MatchRow & { person: Person; latestMessage: MessageSummary | null; unreadCount: number };

export default function MatchesPage() {
  const router = useRouter();
  const [matches, setMatches] = useState<MatchCard[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busyBlock, setBusyBlock] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [reportingPerson, setReportingPerson] = useState<Person | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Person | null>(null);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError('');
      try {
        const supabase = createClient();
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError || !user) {
          router.replace('/auth');
          return;
        }

        const { data: rows, error: matchError } = await supabase
          .from('matches')
          .select('id, user_one, user_two, created_at')
          .or(`user_one.eq.${user.id},user_two.eq.${user.id}`)
          .order('created_at', { ascending: false });
        if (matchError) throw matchError;

        const matchRows = (rows ?? []) as MatchRow[];
        if (!matchRows.length) {
          setMatches([]);
          return;
        }

        const otherIds = matchRows.map(row => (row.user_one === user.id ? row.user_two : row.user_one));
        const { data: people, error: peopleError } = await supabase
          .from('discover_profiles')
          .select('id, display_name, age, city, avatar_url, bio')
          .in('id', otherIds);
        if (peopleError) throw peopleError;

        const matchIds = matchRows.map(row => row.id);
        const [{ data: messageRows, error: messageError }, { data: readRows, error: readError }] =
          await Promise.all([
            supabase
              .from('messages')
              .select('match_id, sender_id, body, created_at')
              .in('match_id', matchIds)
              .order('created_at', { ascending: false }),
            supabase
              .from('conversation_reads')
              .select('match_id, last_read_at')
              .eq('user_id', user.id)
              .in('match_id', matchIds),
          ]);
        if (messageError) throw messageError;
        if (readError) throw readError;

        const byId = new Map(((people ?? []) as Person[]).map(person => [person.id, person]));
        const latestByMatch = new Map<string, MessageSummary>();
        const unreadByMatch = new Map<string, number>();
        const readByMatch = new Map(
          ((readRows ?? []) as ReadCursor[]).map(row => [row.match_id, row.last_read_at])
        );
        for (const message of (messageRows ?? []) as MessageSummary[]) {
          if (!latestByMatch.has(message.match_id)) latestByMatch.set(message.match_id, message);
          const lastRead = readByMatch.get(message.match_id);
          if (
            message.sender_id !== user.id &&
            (!lastRead || new Date(message.created_at) > new Date(lastRead))
          ) {
            unreadByMatch.set(message.match_id, (unreadByMatch.get(message.match_id) ?? 0) + 1);
          }
        }
        const cards = matchRows.flatMap(row => {
          const otherId = row.user_one === user.id ? row.user_two : row.user_one;
          const person = byId.get(otherId);
          return person
            ? [
                {
                  ...row,
                  person,
                  latestMessage: latestByMatch.get(row.id) ?? null,
                  unreadCount: unreadByMatch.get(row.id) ?? 0,
                },
              ]
            : [];
        });
        cards.sort(
          (a, b) =>
            new Date(b.latestMessage?.created_at ?? b.created_at).getTime() -
            new Date(a.latestMessage?.created_at ?? a.created_at).getTime()
        );
        setMatches(cards);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load your matches.');
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!openMenuId) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.inbox-menu-wrap')) {
        setOpenMenuId(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenuId(null);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || cancelled) return;
      channel = supabase
        .channel('matches-inbox-updates')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
          void load(false);
        })
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load]);

  async function confirmBlock(person: Person) {
    setBusyBlock(true);
    setError('');
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: blockError } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: user.id, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setMatches(current => current.filter(match => match.person.id !== person.id));
      setNotice(`${person.display_name} has been blocked.`);
      setBlockingPerson(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyBlock(false);
    }
  }

  async function submitReport(reason: string, details: string) {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace('/auth');
      throw new Error('Please sign in again.');
    }
    const { error: reportError } = await supabase.from('user_reports').insert({
      reporter_id: user.id,
      reported_id: reportingPerson?.id,
      reason,
      details: details.slice(0, 2000) || null,
    });
    if (reportError) throw reportError;
    setNotice('Your report has been submitted for review.');
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredMatches = normalizedQuery
    ? matches.filter(
        match =>
          match.person.display_name.toLowerCase().includes(normalizedQuery) ||
          match.person.city.toLowerCase().includes(normalizedQuery) ||
          (match.latestMessage?.body.toLowerCase().includes(normalizedQuery) ?? false)
      )
    : matches;
  const newMatches = filteredMatches.filter(match => !match.latestMessage);
  const conversations = filteredMatches.filter(match => Boolean(match.latestMessage));

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main page-main-narrow">
        <div className="page-header">
          <div>
            <h1>Chat</h1>
          </div>
          <Link className="btn-secondary" href="/discover">
            Swipe ↗
          </Link>
        </div>

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="banner-notice" role="status">
            {notice}
          </p>
        )}

        {loading ? (
          <p className="status-text">Loading matches…</p>
        ) : matches.length === 0 ? (
          <div className="empty-state">
            <h2>Get swiping.</h2>
            <p>When you match with other members, they appear here ready to message.</p>
            <Link className="btn-primary" href="/discover">
              Open discovery ↗
            </Link>
          </div>
        ) : (
          <>
            <div className="matches-search-wrap">
              <span className="matches-search-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <input
                type="search"
                aria-label="Search matches"
                className="matches-search-input"
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder={`Search ${matches.length} ${matches.length === 1 ? 'match' : 'matches'}…`}
              />
            </div>

            {newMatches.length > 0 && (
              <section aria-label="New matches">
                <p className="matches-section-label tabular-nums">
                  New Matches · {newMatches.length}
                </p>
                <div className="new-matches-strip">
                  {newMatches.map(match => (
                    <Link
                      key={match.id}
                      href={`/messages/${match.id}`}
                      className="new-match-tile"
                    >
                      <div className="new-match-avatar">
                        {match.person.avatar_url && !brokenImages[match.person.id] ? (
                          <img
                            src={match.person.avatar_url}
                            alt={`${match.person.display_name} portrait`}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [match.person.id]: true }))
                            }
                          />
                        ) : (
                          <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>
                        )}
                      </div>
                      <strong>{match.person.display_name.split(' ')[0]}</strong>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <section aria-label="Messages">
              <p className="matches-section-label tabular-nums">
                Messages · {conversations.length}
              </p>
              {conversations.length > 0 ? (
                <div className="inbox-list">
                  {conversations.map(match => (
                    <article
                      className={match.unreadCount > 0 ? 'inbox-row unread' : 'inbox-row'}
                      key={match.id}
                    >
                      <Link className="inbox-main-link" href={`/messages/${match.id}`}>
                        <div className="inbox-avatar">
                          {match.person.avatar_url && !brokenImages[match.person.id] ? (
                            <img
                              src={match.person.avatar_url}
                              alt={`${match.person.display_name} avatar`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages(current => ({ ...current, [match.person.id]: true }))
                              }
                            />
                          ) : (
                            <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="inbox-copy">
                          <div className="inbox-title-row">
                            <h2 className="tabular-nums">
                              {match.person.display_name}, {match.person.age}
                            </h2>
                            <span className="inbox-city">{match.person.city}</span>
                          </div>
                          <p className="inbox-snippet">
                            {match.latestMessage
                              ? (match.latestMessage.sender_id === match.person.id ? '' : 'You: ') +
                                match.latestMessage.body
                              : 'Say hello'}
                          </p>
                        </div>
                      </Link>

                      <div className="inbox-right">
                        <div className="inbox-meta">
                          {match.latestMessage && (
                            <time className="tabular-nums">
                              {new Date(match.latestMessage.created_at).toLocaleDateString(
                                undefined,
                                {
                                  month: 'short',
                                  day: 'numeric',
                                }
                              )}
                            </time>
                          )}
                          {match.unreadCount > 0 && (
                            <span className="inbox-unread-count tabular-nums">
                              {match.unreadCount > 99 ? '99+' : match.unreadCount} new
                            </span>
                          )}
                        </div>
                        <div className="inbox-menu-wrap">
                          <button
                            type="button"
                            className="inbox-menu-btn"
                            aria-label={`Safety options for ${match.person.display_name}`}
                            aria-expanded={openMenuId === match.id}
                            onClick={() =>
                              setOpenMenuId(current => (current === match.id ? null : match.id))
                            }
                          >
                            ⋯
                          </button>
                          {openMenuId === match.id && (
                            <div className="inbox-popover">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setReportingPerson(match.person);
                                }}
                              >
                                Report
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setBlockingPerson(match.person);
                                }}
                              >
                                Block
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="surface-card">
                  <h2>{normalizedQuery ? 'No matching chats.' : 'Start a conversation.'}</h2>
                  <p>
                    {normalizedQuery
                      ? 'Try searching another name, city, or keyword.'
                      : 'Tap any new match above to send your first message.'}
                  </p>
                </div>
              )}
            </section>
          </>
        )}

        {reportingPerson && (
          <ReportDialog
            personName={reportingPerson.display_name}
            onClose={() => setReportingPerson(null)}
            onSubmit={submitReport}
          />
        )}

        {blockingPerson && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && !busyBlock) setBlockingPerson(null);
            }}
          >
            <section
              className="report-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="match-block-title"
            >
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockingPerson(null)}
                disabled={busyBlock}
                aria-label="Close block confirmation"
              >
                ×
              </button>
              <span className="eyebrow-line">Trust &amp; Safety</span>
              <h2 id="match-block-title">Block {blockingPerson.display_name}?</h2>
              <p className="report-lead">
                This will remove your match and prevent further messages between both accounts.
              </p>
              <div className="report-dialog-foot">
                <span />
                <div className="report-dialog-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setBlockingPerson(null)}
                    disabled={busyBlock}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void confirmBlock(blockingPerson)}
                    disabled={busyBlock}
                  >
                    {busyBlock ? 'Blocking…' : 'Block member'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
