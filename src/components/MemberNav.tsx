'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type MemberNavProps = {
  isAdmin?: boolean;
  variant?: 'light' | 'dark';
};

function TabIcon({ name }: { name: 'discover' | 'matches' | 'alerts' | 'overview' | 'profile' }) {
  const props = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'discover') {
    return (
      <svg {...props}>
        <path d="M12 2c.7 3.6-1.4 5.4-3.3 7.1A5.8 5.8 0 0 0 6.5 13.5a5.5 5.5 0 1 0 11 0c0-3.2-1.9-5.8-4.2-8.2-.4-.4-.9-1.8-1.3-3.3z" />
      </svg>
    );
  }
  if (name === 'matches') {
    return (
      <svg {...props}>
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    );
  }
  if (name === 'alerts') {
    return (
      <svg {...props}>
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </svg>
    );
  }
  if (name === 'overview') {
    return (
      <svg {...props}>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" />
    </svg>
  );
}

export default function MemberNav({ isAdmin = false, variant = 'light' }: MemberNavProps) {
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

  const navItems: Array<{
    href: string;
    label: string;
    icon: 'discover' | 'matches' | 'alerts' | 'overview' | 'profile';
    active: boolean;
    badge?: number;
  }> = [
    { href: '/discover', label: 'Swipe', icon: 'discover', active: pathname === '/discover' },
    { href: '/dashboard', label: 'Overview', icon: 'overview', active: pathname === '/dashboard' },
    {
      href: '/notifications',
      label: 'Alerts',
      icon: 'alerts',
      active: pathname === '/notifications',
      badge: unreadCount,
    },
    {
      href: '/matches',
      label: 'Chat',
      icon: 'matches',
      active: pathname.startsWith('/matches') || pathname.startsWith('/messages'),
    },
    { href: '/profile', label: 'Profile', icon: 'profile', active: pathname === '/profile' },
  ];

  const darkClass = variant === 'dark' ? ' is-dark' : '';

  return (
    <>
      <header className={`member-topbar${darkClass}`}>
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
                {item.badge && item.badge > 0 ? (
                  <span className="nav-count tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </Link>
            ))}
            {adminFlag && (
              <Link
                href="/admin/reports"
                className={pathname.startsWith('/admin') ? 'member-link active' : 'member-link'}
              >
                Moderation
              </Link>
            )}
          </nav>
          <button type="button" className="member-signout" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <nav className={`mobile-tabbar${darkClass}`} aria-label="Mobile navigation">
        {navItems.map(item => (
          <Link
            key={item.href}
            href={item.href}
            className={item.active ? 'mobile-tab active' : 'mobile-tab'}
          >
            <span className="mobile-tab-icon">
              <TabIcon name={item.icon} />
              {item.badge && item.badge > 0 ? (
                <span className="mobile-tab-count tabular-nums">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </span>
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
