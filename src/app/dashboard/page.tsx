'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function DashboardPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const supabase = createClient();
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!active) return;
      if (error || !user) {
        router.replace('/auth');
        return;
      }
      setEmail(user.email ?? '');
    })();
    return () => { active = false; };
  }, [router]);

  return (
    <main className="auth-shell">
      <Link className="brand auth-brand" href="/">VELO<span>.</span></Link>
      <section className="auth-card">
        <div className="eyebrow">WELCOME TO VELO</div>
        <h1>Your next chapter starts here.</h1>
        <p className="auth-sub">You’re signed in{email ? ` as ${email}` : ''}. Let’s make your profile feel like you.</p>
        <Link className="button button-primary auth-submit" href="/profile">Set up your profile ↗</Link>
        <p className="auth-foot">Thoughtful connections begin with a thoughtful introduction.</p>
      </section>
    </main>
  );
}
