'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import { ReportsSkeleton } from '@/components/VeloLoader';

type Report = {
  id: string;
  reporter_id: string;
  reported_id: string;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  created_at: string;
};
type Profile = {
  id: string;
  display_name: string | null;
  city: string | null;
  avatar_url: string | null;
  moderation_status?: 'active' | 'warned' | 'suspended' | null;
};

type FunnelSummary = {
  window_days: number;
  likes: number;
  matches: number;
  first_messages: number;
  five_msg_convos: number;
  date_invites_sent: number;
  date_invites_accepted: number;
  safety_checkins_created: number;
  weekly_reveals_claimed: number;
  speed_dates_joined: number;
  safety_signals_total: number;
  duplicate_photo_flags: number;
  throttled_accounts: number;
};

export default function AdminReportsPage() {
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [funnel, setFunnel] = useState<FunnelSummary | null>(null);
  const [filter, setFilter] = useState('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({
    open: 0,
    reviewing: 0,
    resolved: 0,
    dismissed: 0,
  });

  const load = useCallback(async () => {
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
      if (user.app_metadata?.role !== 'admin') {
        setError('You do not have permission to access moderation.');
        setLoading(false);
        return;
      }
      const countStatuses = ['open', 'reviewing', 'resolved', 'dismissed'];
      const [reportResult, funnelRes, ...countResults] = await Promise.all([
        filter === 'all'
          ? supabase
              .from('user_reports')
              .select('id, reporter_id, reported_id, reason, details, status, created_at')
              .order('created_at', { ascending: false })
              .limit(100)
          : supabase
              .from('user_reports')
              .select('id, reporter_id, reported_id, reason, details, status, created_at')
              .eq('status', filter)
              .order('created_at', { ascending: false })
              .limit(100),
        Promise.resolve(supabase.rpc('get_funnel_health_summary', { p_days: 30 })).catch(() => ({ data: null, error: true })),
        ...countStatuses.map(status =>
          supabase.from('user_reports').select('id', { count: 'exact', head: true }).eq('status', status)
        ),
      ]);
      if (reportResult.error) {
        setError(reportResult.error.message);
        setLoading(false);
        return;
      }
      if (!funnelRes.error && funnelRes.data && typeof funnelRes.data === 'object') {
        setFunnel(funnelRes.data as FunnelSummary);
      }
      setStatusCounts(
        Object.fromEntries(countStatuses.map((status, index) => [status, countResults[index].count ?? 0]))
      );
      const rows = (reportResult.data ?? []) as Report[];
      setReports(rows);
      const ids = [...new Set(rows.flatMap(row => [row.reporter_id, row.reported_id]))];
      if (ids.length) {
        const { data: people } = await supabase
          .from('profiles')
          .select('id, display_name, city, avatar_url, moderation_status')
          .in('id', ids);
        setProfiles(Object.fromEntries((people ?? []).map(person => [person.id, person as Profile])));
      } else {
        setProfiles({});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }, [filter, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateStatus(reportId: string, status: Report['status']) {
    const previousStatus = reports.find(r => r.id === reportId)?.status;
    setSaving(reportId);
    setError('');
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.from('user_reports').update({ status }).eq('id', reportId);
      if (updateError) {
        setError(updateError.message);
      } else {
        setReports(current =>
          filter === 'all'
            ? current.map(report => (report.id === reportId ? { ...report, status } : report))
            : current.filter(report => report.id !== reportId)
        );
        if (previousStatus && previousStatus !== status) {
          setStatusCounts(curr => ({
            ...curr,
            [previousStatus]: Math.max(0, (curr[previousStatus] ?? 0) - 1),
            [status]: (curr[status] ?? 0) + 1,
          }));
        }
      }
    } finally {
      setSaving('');
    }
  }

  async function moderateMember(reportId: string, reportedId: string, action: 'warn' | 'suspend' | 'unsuspend') {
    const previousStatus = reports.find(r => r.id === reportId)?.status;
    setSaving(reportId);
    setError('');
    try {
      const supabase = createClient();
      const { error: modError } = await supabase.rpc('admin_moderate_member', {
        p_report_id: reportId,
        p_action: action,
        p_report_status: 'resolved',
        p_note: null,
      });
      if (modError) {
        setError(modError.message);
        return;
      }
      const nextModStatus: Profile['moderation_status'] =
        action === 'suspend' ? 'suspended' : action === 'warn' ? 'warned' : 'active';
      setProfiles(curr => {
        const existing = curr[reportedId];
        if (!existing) return curr;
        return { ...curr, [reportedId]: { ...existing, moderation_status: nextModStatus } };
      });
      setReports(current =>
        filter === 'all'
          ? current.map(report => (report.id === reportId ? { ...report, status: 'resolved' } : report))
          : current.filter(report => report.id !== reportId)
      );
      if (previousStatus && previousStatus !== 'resolved') {
        setStatusCounts(curr => ({
          ...curr,
          [previousStatus]: Math.max(0, (curr[previousStatus] ?? 0) - 1),
          resolved: (curr.resolved ?? 0) + 1,
        }));
      }
    } finally {
      setSaving('');
    }
  }

  return (
    <div className="member-shell">
      <MemberNav isAdmin />
      <main className="page-main">
        <div className="page-header">
          <div>
            <h1>Moderation</h1>
            <p className="page-lead">Member safety reports</p>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setLoading(true);
              void load();
            }}
          >
            Refresh ↻
          </button>
        </div>

        <div className="admin-overview" aria-label="Report status summary">
          {(['open', 'reviewing', 'resolved', 'dismissed'] as const).map(status => (
            <button
              type="button"
              key={status}
              className={filter === status ? 'admin-stat selected' : 'admin-stat'}
              onClick={() => {
                setLoading(true);
                setFilter(status);
              }}
            >
              <span>{status.replace(/^./, letter => letter.toUpperCase())}</span>
              <strong className="tabular-nums">{statusCounts[status] ?? 0}</strong>
            </button>
          ))}
        </div>

        {funnel && (
          <section className="v5-admin-funnel" aria-label="30-day match-to-date funnel">
            <div className="v5-admin-funnel-head">
              <strong>Match-to-Date Funnel (30d)</strong>
              <span>
                Auto-shield: {funnel.safety_signals_total} signals · {funnel.duplicate_photo_flags} duplicate photos · {funnel.throttled_accounts} throttled
              </span>
            </div>
            <div className="v5-admin-funnel-grid">
              <div className="v5-funnel-cell"><span>Likes</span><strong className="tabular-nums">{funnel.likes}</strong></div>
              <div className="v5-funnel-cell"><span>Matches</span><strong className="tabular-nums">{funnel.matches}</strong></div>
              <div className="v5-funnel-cell"><span>1st Msg</span><strong className="tabular-nums">{funnel.first_messages}</strong></div>
              <div className="v5-funnel-cell"><span>5+ Msg Chats</span><strong className="tabular-nums">{funnel.five_msg_convos}</strong></div>
              <div className="v5-funnel-cell"><span>Date Invites</span><strong className="tabular-nums">{funnel.date_invites_sent}</strong></div>
              <div className="v5-funnel-cell"><span>Accepted Dates</span><strong className="tabular-nums">{funnel.date_invites_accepted}</strong></div>
              <div className="v5-funnel-cell"><span>Safety Check-Ins</span><strong className="tabular-nums">{funnel.safety_checkins_created}</strong></div>
              <div className="v5-funnel-cell"><span>Weekly Reveals</span><strong className="tabular-nums">{funnel.weekly_reveals_claimed}</strong></div>
            </div>
          </section>
        )}

        <div className="admin-toolbar">
          <div className="admin-filters" role="tablist" aria-label="Filter reports by status">
            {['open', 'reviewing', 'resolved', 'dismissed', 'all'].map(value => (
              <button
                type="button"
                key={value}
                role="tab"
                aria-selected={filter === value}
                className={filter === value ? 'selected' : ''}
                onClick={() => {
                  setLoading(true);
                  setFilter(value);
                }}
              >
                {value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <ReportsSkeleton count={3} />
        ) : reports.length === 0 ? (
          <div className="empty-state">
            <h2>No reports in this view.</h2>
            <p>New member reports matching this filter will appear here.</p>
          </div>
        ) : (
          <div className="admin-report-list">
            {reports.map(report => {
              const reporter = profiles[report.reporter_id];
              const reported = profiles[report.reported_id];
              return (
                <article className="admin-report" key={report.id}>
                  <div className="admin-report-top">
                    <span className="eyebrow-line">{report.reason.replaceAll('_', ' ')}</span>
                    <span className="admin-status-text">{report.status}</span>
                  </div>
                  <div className="admin-report-people">
                    <div>
                      <small>Reported member</small>
                      <strong>
                        {reported?.display_name ?? 'Profile unavailable'}{' '}
                        {reported?.moderation_status && reported.moderation_status !== 'active' && (
                          <span className={`admin-mod-pill is-${reported.moderation_status}`}>
                            {reported.moderation_status === 'suspended' ? 'Suspended' : 'Warned'}
                          </span>
                        )}
                      </strong>
                      <span>{reported?.city ?? 'Location not set'}</span>
                    </div>
                    <div>
                      <small>Reported by</small>
                      <strong>{reporter?.display_name ?? 'Member unavailable'}</strong>
                      <span className="tabular-nums">
                        {new Date(report.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  {report.details && <p className="admin-report-details">{report.details}</p>}
                  <div className="admin-report-actions">
                    <label htmlFor={`status-${report.id}`}>Update status</label>
                    <select
                      id={`status-${report.id}`}
                      value={report.status}
                      disabled={saving === report.id}
                      onChange={event =>
                        void updateStatus(report.id, event.target.value as Report['status'])
                      }
                    >
                      <option value="open">Open</option>
                      <option value="reviewing">Reviewing</option>
                      <option value="resolved">Resolved</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={saving === report.id}
                      onClick={() => void updateStatus(report.id, 'resolved')}
                    >
                      Resolve
                    </button>
                  </div>
                  <div className="admin-mod-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={saving === report.id}
                      onClick={() => void moderateMember(report.id, report.reported_id, 'warn')}
                    >
                      Warn member
                    </button>
                    {reported?.moderation_status === 'suspended' ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={saving === report.id}
                        onClick={() => void moderateMember(report.id, report.reported_id, 'unsuspend')}
                      >
                        Restore account
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-danger"
                        disabled={saving === report.id}
                        onClick={() => void moderateMember(report.id, report.reported_id, 'suspend')}
                      >
                        Suspend from discovery
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
