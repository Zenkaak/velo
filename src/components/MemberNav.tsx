'use client';

import '@/styles/member.css';
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { clearVeloLocalCaches } from '@/lib/velo-local';
import { getPostSignOutPath } from '@/lib/pwa-install';
import { VeloLogo } from '@/components/VeloLogo';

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
    return filled ? (
      <svg width={22} height={22} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2.25a9.75 9.75 0 1 0 0 19.5 9.75 9.75 0 0 0 0-19.5Zm3.82 5.93a.75.75 0 0 1 .14.8l-1.95 4.88a.75.75 0 0 1-.42.42l-4.88 1.95a.75.75 0 0 1-.97-.97l1.95-4.88a.75.75 0 0 1 .42-.42l4.88-1.95a.75.75 0 0 1 .83.17ZM10.75 13.25l2.8-1.12-1.12 2.8-1.68-1.68Z"
        />
      </svg>
    ) : (
      <svg {...props}>
        <circle cx="12" cy="12" r="9.25" />
        <polygon points="15.8 8.2 13.6 13.6 8.2 15.8 10.4 10.4 15.8 8.2" strokeWidth="1.9" />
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
        <path d="M12 3.5c-4.97 0-9 3.58-9 8 0 2.13.94 4.06 2.46 5.49L4.2 20.4c-.16.43.26.85.7.68l3.78-1.42c1.04.35 2.16.54 3.32.54 4.97 0 9-3.58 9-8s-4.03-8.7-9-8.7Z" />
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
    let supabase: ReturnType<typeof createClient> | undefined;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | undefined;
    let cancelled = false;
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    const onOnline = () => {
      void refresh();
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('online', onOnline);

    const startTimer = window.setTimeout(() => {
      if (cancelled) return;
      void refresh();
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
    }, 650);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('online', onOnline);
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
    router.replace(getPostSignOutPath());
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
          <Link className="brand" href="/discover" aria-label="VELO Discover">
            <VeloLogo size="sm" tone={variant === 'dark' ? 'light' : 'dark'} />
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

      {!pathname.startsWith('/messages/') && (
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
      )}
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
