'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { clearVeloLocalCaches } from '@/lib/velo-local';

type MemberNavProps = {
  isAdmin?: boolean;
  variant?: 'light' | 'dark';
};

function TabIcon({
  name,
  filled = false,
}: {
  name: 'swipe' | 'explore' | 'likes' | 'chat' | 'profile';
  filled?: boolean;
}) {
  const props = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: filled ? 'currentColor' : 'none',
    stroke: 'currentColor',
    strokeWidth: filled ? 1.5 : 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'swipe') {
    return (
      <svg {...props}>
        <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
      </svg>
    );
  }
  if (name === 'explore') {
    return (
      <svg {...props}>
        <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
      </svg>
    );
  }
  if (name === 'likes') {
    return (
      <svg {...props}>
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </svg>
    );
  }
  if (name === 'chat') {
    return (
      <svg {...props}>
        <path d="M21 14.5a2.5 2.5 0 0 1-2.5 2.5H8l-5 4V5.5A2.5 2.5 0 0 1 5.5 3h13A2.5 2.5 0 0 1 21 5.5z" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

function MemberNavInner({ isAdmin = false, variant = 'light' }: MemberNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState(0);
  const [adminFlag, setAdminFlag] = useState(isAdmin);

  const refresh = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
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
    let supabase: ReturnType<typeof createClient> | undefined;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | undefined;
    let cancelled = false;
    try {
      supabase = createClient();
      void supabase.auth
        .getSession()
        .then(({ data: { session } }) => {
          const user = session?.user;
          if (!user || cancelled || !supabase) return;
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

  async function signOut() {
    clearVeloLocalCaches();
    try {
      await createClient().auth.signOut();
    } catch {
      // Navigate back to home even when backend env vars are unset
    }
    router.replace('/');
  }

  const isExploreTab = pathname === '/discover' && searchParams.get('tab') === 'explore';

  const navItems: Array<{
    href: string;
    label: string;
    icon: 'swipe' | 'explore' | 'likes' | 'chat' | 'profile';
    active: boolean;
    badge?: number;
  }> = [
    {
      href: '/discover',
      label: 'Swipe',
      icon: 'swipe',
      active: pathname === '/discover' && !isExploreTab,
    },
    {
      href: '/discover?tab=explore',
      label: 'Explore',
      icon: 'explore',
      active: isExploreTab,
    },
    {
      href: '/notifications',
      label: 'Likes',
      icon: 'likes',
      active: pathname === '/notifications',
      badge: unreadCount,
    },
    {
      href: '/matches',
      label: 'Chat',
      icon: 'chat',
      active: pathname.startsWith('/matches') || pathname.startsWith('/messages'),
    },
    {
      href: '/profile',
      label: 'Profile',
      icon: 'profile',
      active: pathname === '/profile' || pathname === '/dashboard',
    },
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
              <TabIcon name={item.icon} filled={item.active} />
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

export default function MemberNav(props: MemberNavProps) {
  return (
    <Suspense fallback={null}>
      <MemberNavInner {...props} />
    </Suspense>
  );
}
