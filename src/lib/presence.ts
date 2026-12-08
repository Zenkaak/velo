'use client';

import { useEffect, useState } from 'react';

const ONLINE_WINDOW_MS = 3 * 60 * 1000; // 3 minutes from last heartbeat counts as online
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type Listener = (ids: ReadonlySet<string>) => void;

let currentOnlineIds: Set<string> = new Set();
const listeners = new Set<Listener>();

export function setOnlineUsersSnapshot(ids: Iterable<string>) {
  const next = new Set<string>();
  for (const id of ids) {
    if (typeof id === 'string' && id) next.add(id);
  }
  if (next.size === currentOnlineIds.size) {
    let same = true;
    for (const id of next) {
      if (!currentOnlineIds.has(id)) {
        same = false;
        break;
      }
    }
    if (same) return;
  }
  currentOnlineIds = next;
  for (const listener of listeners) {
    listener(currentOnlineIds);
  }
}

export function clearOnlineUsersSnapshot() {
  if (currentOnlineIds.size === 0) return;
  currentOnlineIds = new Set();
  for (const listener of listeners) {
    listener(currentOnlineIds);
  }
}

export function useOnlineUsers(): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => currentOnlineIds);

  useEffect(() => {
    setIds(currentOnlineIds);
    const handler: Listener = next => setIds(new Set(next));
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return ids;
}

export function isUserOnline(
  lastActiveAt?: string | null,
  isRealtimePresent = false,
  nowMs = Date.now()
): boolean {
  if (isRealtimePresent) return true;
  if (!lastActiveAt) return false;
  const ts = new Date(lastActiveAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= ONLINE_WINDOW_MS;
}

export type PresenceDisplay = {
  isOnline: boolean;
  isRecent: boolean;
  label: string;
};

export function formatPresenceStatus(
  lastActiveAt?: string | null,
  isRealtimePresent = false,
  nowMs = Date.now()
): PresenceDisplay {
  if (isRealtimePresent) {
    return { isOnline: true, isRecent: true, label: 'Online' };
  }
  if (!lastActiveAt) {
    return { isOnline: false, isRecent: false, label: '' };
  }
  const ts = new Date(lastActiveAt).getTime();
  if (!Number.isFinite(ts)) {
    return { isOnline: false, isRecent: false, label: '' };
  }
  const diff = Math.max(0, nowMs - ts);
  if (diff <= ONLINE_WINDOW_MS) {
    return { isOnline: true, isRecent: true, label: 'Online' };
  }
  if (diff < HOUR_MS) {
    const mins = Math.max(1, Math.floor(diff / 60_000));
    return { isOnline: false, isRecent: true, label: `Active ${mins}m ago` };
  }
  if (diff < DAY_MS) {
    const hours = Math.max(1, Math.floor(diff / HOUR_MS));
    return { isOnline: false, isRecent: true, label: `Active ${hours}h ago` };
  }
  if (diff < 7 * DAY_MS) {
    const days = Math.max(1, Math.floor(diff / DAY_MS));
    return { isOnline: false, isRecent: false, label: `Active ${days}d ago` };
  }
  return { isOnline: false, isRecent: false, label: '' };
}
