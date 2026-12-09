'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';

type BatchResult = { batch: number; requested: number; created: number; failed_count: number; failed?: Array<{email:string;error:string}> };

export default function LoadTestAdminPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [created, setCreated] = useState(0);
  const [failed, setFailed] = useState(0);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !user) { router.replace('/auth'); return; }
        if (user.app_metadata?.role !== 'admin') {
          setMessage('Admin access is required.');
          setChecking(false);
          return;
        }
        setAuthorized(true);
      } catch (e) {
        if (active) setMessage(e instanceof Error ? e.message : 'Could not verify admin access.');
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => { active = false; };
  }, [router]);

  async function runSeed() {
    if (running || !authorized) return;
    const confirmed = window.confirm('Create up to 3,000 VELO load-test accounts in the connected test database? Existing accounts will not be deleted.');
    if (!confirmed) return;
    setRunning(true);
    setCompleted(0);
    setCreated(0);
    setFailed(0);
    setErrors([]);
    setMessage('Starting secure admin seed…');
    try {
      const supabase = createClient();
      for (let batch = 0; batch < 30; batch++) {
        const { data, error } = await supabase.functions.invoke('velo-loadtest-seed', { body: { batch } });
        if (error) throw new Error(`Batch ${batch + 1}: ${error.message}`);
        const result = data as BatchResult;
        if (!result || result.batch !== batch) throw new Error(`Batch ${batch + 1}: unexpected response.`);
        setCreated(value => value + (result.created ?? 0));
        setFailed(value => value + (result.failed_count ?? 0));
        if (result.failed?.length) setErrors(current => [...current, ...result.failed!.slice(0, 3).map(item => `${item.email}: ${item.error}`)]);
        setCompleted(batch + 1);
        setMessage(`Processed batch ${batch + 1} of 30`);
      }
      setMessage('Seeding finished. Review the totals below; failed records are listed for diagnosis.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Seeding stopped unexpectedly.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="member-shell">
      <MemberNav isAdmin />
      <main className="page-main">
        <div className="page-header">
          <div>
            <h1>Load-test data</h1>
            <p className="page-lead">Admin-only profile seeding for the VELO test database.</p>
          </div>
        </div>
        {checking ? <p>Verifying admin access…</p> : !authorized ? (
          <p className="banner-error" role="alert">{message || 'Admin access required.'}</p>
        ) : (
          <section className="profile-form-card" style={{maxWidth:720,padding:24}}>
            <h2>3,000 total test profiles</h2>
            <p>2,000 Kenya · 300 United States · 100 United Kingdom · 600 across other countries.</p>
            <p>Database check: 1,700 accounts already exist, so 1,300 remain. Resuming rechecks all 30 batches; existing email accounts are reused and are not duplicated or deleted.</p>
            <div style={{height:8,background:'var(--surface-muted, #e8e8e8)',borderRadius:99,overflow:'hidden',margin:'20px 0'}}>
              <div style={{height:'100%',width:`${completed / 30 * 100}%`,background:'var(--accent, #9b6bff)',transition:'width .2s'}} />
            </div>
            <p aria-live="polite">{message || 'Ready to seed.'}</p>
            <div className="admin-overview" style={{margin:'16px 0'}}>
              <div className="admin-stat"><span>Batches</span><strong>{completed}/30</strong></div>
              <div className="admin-stat"><span>Created</span><strong>{created}</strong></div>
              <div className="admin-stat"><span>Failed</span><strong>{failed}</strong></div>
            </div>
            <button type="button" className="btn-primary" disabled={running} onClick={() => void runSeed()}>
              {running ? 'Seeding…' : 'Resume / reconcile 3,000 total'}
            </button>
            {errors.length > 0 && <div className="banner-error" style={{marginTop:16}}><strong>Sample errors</strong>{errors.map((item,index)=><p key={index}>{item}</p>)}</div>}
          </section>
        )}
      </main>
    </div>
  );
}
