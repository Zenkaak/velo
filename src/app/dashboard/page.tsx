'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function DashboardPage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    async function routeByRole() {
      try {
        const supabase = createClient();
        const { data: { user }, error } = await supabase.auth.getUser();

        if (!active) return;

        if (error || !user) {
          router.replace('/auth?next=%2Fdashboard');
          return;
        }

        // Admins must land in the administration area, not the member profile.
        // This uses the same trusted app_metadata role checked by middleware
        // and the admin pages themselves.
        router.replace(user.app_metadata?.role === 'admin' ? '/admin/reports' : '/profile');
      } catch {
        if (active) router.replace('/auth?next=%2Fdashboard');
      }
    }

    void routeByRole();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main
      role="status"
      aria-live="polite"
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        color: 'var(--text-primary, inherit)',
      }}
    >
      Opening your VELO dashboard…
    </main>
  );
}
