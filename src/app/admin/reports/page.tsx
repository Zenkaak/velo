'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';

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
};

export default function AdminReportsPage() {
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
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
      const [reportResult, ...countResults] = await Promise.all([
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
        ...countStatuses.map(status =>
          supabase.from('user_reports').select('id', { count: 'exact', head: true }).eq('status', status)
        ),
      ]);
      if (reportResult.error) {
        setError(reportResult.error.message);
        setLoading(false);
        return;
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
          .select('id, display_name, city, avatar_url')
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
    setSaving(reportId);
    setError('');
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.from('user_reports').update({ status }).eq('id', reportId);
      if (updateError) setError(updateError.message);
      else
        setReports(current =>
          current.map(report => (report.id === reportId ? { ...report, status } : report))
        );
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
            <span className="eyebrow-line">Trust &amp; Safety</span>
            <h1>
              Report <em>review.</em>
            </h1>
            <p className="page-lead">
              Review member reports and record moderation outcomes. Access is limited to designated
              VELO administrators.
            </p>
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
          <p className="status-text">Loading reports…</p>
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
                      <strong>{reported?.display_name ?? 'Profile unavailable'}</strong>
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
                </article>
              );
            })}
          </div>
        )}
      </main>

      <footer className="member-footer">
        <Link className="brand" href="/">
          VELO<span>.</span>
        </Link>
        <span>Trust &amp; Safety</span>
        <span>© {new Date().getFullYear()} VELO</span>
      </footer>
    </div>
  );
}
