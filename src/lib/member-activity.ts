export function formatRelativeActive(lastActiveAt?: string | null) {
  if (!lastActiveAt) return 'Recently Active';
  const ts = new Date(lastActiveAt).getTime();
  if (Number.isNaN(ts)) return 'Recently Active';
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 15) return 'Active now';
  if (mins < 60) return `Active ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Active ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Active yesterday';
  return `Active ${days}d ago`;
}

export function isActiveNow(lastActiveAt?: string | null) {
  if (!lastActiveAt) return false;
  const ts = new Date(lastActiveAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= 24 * 60 * 60 * 1000;
}
