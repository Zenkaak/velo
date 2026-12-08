'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { loadMemberSettings } from '@/lib/member-settings';
import { clearOnlineUsersSnapshot, setOnlineUsersSnapshot } from '@/lib/presence';

const HEARTBEAT_MS = 120_000;

function isMemberRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith('/discover') ||
    pathname.startsWith('/matches') ||
    pathname.startsWith('/messages') ||
    pathname.startsWith('/notifications') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/dashboard')
  );
}

/**
 * Maintains lightweight Supabase Realtime presence and periodic last_active_at
 * heartbeats for authenticated members, honoring the member's activeStatus setting.
 */
export default function PresenceBootstrap() {
  const pathname = usePathname();
  const activeRoute = isMemberRoute(pathname);

  useEffect(() => {
    if (!activeRoute) return;

    let cancelled = false;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    let presenceChannel: ReturnType<typeof supabase.channel> | null = null;
    let heartbeatTimer: number | null = null;
    let currentUserId = '';
    let sharePresence = true;

    async function touchLastActive(uid: string) {
      if (!uid || !sharePresence || document.visibilityState !== 'visible') return;
      try {
        await supabase
          .from('profiles')
          .update({ last_active_at: new Date().toISOString() })
          .eq('id', uid);
      } catch {
        // Non-blocking heartbeat
      }
    }

    async function start() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (cancelled || !session?.user?.id) {
          clearOnlineUsersSnapshot();
          return;
        }
        currentUserId = session.user.id;

        const memberSettings = await loadMemberSettings(supabase, currentUserId).catch(() => null);
        if (cancelled) return;
        const rawSettings = memberSettings?.settings as { activeStatus?: unknown } | undefined;
        sharePresence = rawSettings?.activeStatus !== false;

        const channel = supabase.channel('velo-online', {
          config: { presence: { key: currentUserId } },
        });

        const syncPresence = () => {
          const state = channel.presenceState();
          const onlineIds = Object.keys(state).filter(key => {
            const entries = state[key];
            return Array.isArray(entries) && entries.length > 0;
          });
          setOnlineUsersSnapshot(onlineIds);
        };

        channel
          .on('presence', { event: 'sync' }, syncPresence)
          .on('presence', { event: 'join' }, syncPresence)
          .on('presence', { event: 'leave' }, syncPresence)
          .subscribe(status => {
            if (status === 'SUBSCRIBED' && !cancelled && sharePresence && document.visibilityState === 'visible') {
              void channel.track({ online_at: new Date().toISOString() }).catch(() => undefined);
            }
          });

        presenceChannel = channel;
        void touchLastActive(currentUserId);
        heartbeatTimer = window.setInterval(() => {
          void touchLastActive(currentUserId);
        }, HEARTBEAT_MS);
      } catch {
        // Ignore transient connection issues
      }
    }

    const handleVisibility = () => {
      if (!presenceChannel || !currentUserId) return;
      if (document.visibilityState === 'visible') {
        if (sharePresence) {
          void presenceChannel
            .track({ online_at: new Date().toISOString() })
            .catch(() => undefined);
          void touchLastActive(currentUserId);
        }
      } else {
        void presenceChannel.untrack().catch(() => undefined);
      }
    };

    const startTimer = window.setTimeout(() => {
      if (!cancelled) void start();
    }, 450);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (presenceChannel) {
        const ch = presenceChannel;
        presenceChannel = null;
        void ch.untrack().catch(() => undefined);
        void supabase.removeChannel(ch);
      }
    };
  }, [activeRoute]);

  return null;
}
