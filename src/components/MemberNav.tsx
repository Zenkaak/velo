'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type MemberNavProps = {
  isAdmin?: boolean;
};

export default function MemberNav({ isAdmin = false }: MemberNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState(0);
  const [adminFlag, setAdminFlag] = useState(isAdmin);

  const refresh = useCallback(async () => {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      if (user.app_metadata?.role === 'admin') {
        setAdminFlag(true);
      }
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', user.id)
        .is('read_at', null);
      if (!error) setUnreadCount(count ?? 0);
    } catch {
      // Ignore transient lookup issues
    }
  }, []);

  useEffect(() => {
    void refresh();
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || cancelled) return;
      channel = supabase
        .channel('member-nav-notifications')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${user.id}` },
          () => {
            void refresh();
          }
        )
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refresh]);

  async function signOut() {
    await createClient().auth.signOut();
    router.replace('/');
  }

  const navItems = [
    { href: '/discover', label: 'Discover', active: pathname === '/discover' },
    {
      href: '/matches',
      label: 'Matches',
      active: pathname.startsWith('/matches') || pathname.startsWith('/messages'),
    },
    {
      href: '/notifications',
      label: unreadCount > 0 ? `Alerts (${unreadCount > 99 ? '99+' : unreadCount})` : 'Alerts',
      active: pathname === '/notifications',
    },
    { href: '/dashboard', label: 'Overview', active: pathname === '/dashboard' },
    { href: '/profile', label: 'Profile', active: pathname === '/profile' },
  ];

  if (adminFlag) {
    navItems.push({ href: '/admin/reports', label: 'Moderation', active: pathname.startsWith('/admin') });
  }

  return (
    <>
      <header className="member-topbar">
        <div className="member-topbar-inner">
          <Link className="brand" href="/discover">
            VELO<span>.</span>
          </Link>
          <nav className="member-links" aria-label="Main navigation">
            {navItems.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className={item.active ? 'member-link active' : 'member-link'}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <button type="button" className="member-signout" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {navItems.slice(0, 5).map(item => (
          <Link
            key={item.href}
            href={item.href}
            className={item.active ? 'mobile-tab active' : 'mobile-tab'}
          >
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
