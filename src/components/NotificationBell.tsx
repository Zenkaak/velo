'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

export default function NotificationBell() {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { count: unread, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', user.id)
        .is('read_at', null);
      if (!error) setCount(unread ?? 0);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    void refresh();
    let supabase: ReturnType<typeof createClient> | undefined;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | undefined;
    let cancelled = false;
    try {
      supabase = createClient();
      void supabase.auth
        .getUser()
        .then(({ data: { user } }) => {
          if (!user || cancelled || !supabase) return;
          channel = supabase
            .channel('notification-bell')
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${user.id}` },
              () => { void refresh(); }
            )
            .subscribe();
        })
        .catch(() => undefined);
    } catch {
      // Ignore missing backend configuration
    }
    return () => {
      cancelled = true;
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [refresh]);

  return (
    <Link
      className="member-link"
      href="/notifications"
      aria-label={count ? `Alerts, ${count} unread` : 'Alerts'}
    >
      {count > 0 ? `Alerts (${count > 99 ? '99+' : count})` : 'Alerts'}
    </Link>
  );
}
