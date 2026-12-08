'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

const PushNotificationBootstrap = dynamic(
  () => import('@/components/PushNotificationBootstrap'),
  { ssr: false }
);
const PresenceBootstrap = dynamic(
  () => import('@/components/PresenceBootstrap'),
  { ssr: false }
);

function shouldMountMemberBootstraps(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith('/discover') ||
    pathname.startsWith('/matches') ||
    pathname.startsWith('/messages') ||
    pathname.startsWith('/notifications') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/admin')
  );
}

/**
 * Keeps push notification & Realtime presence chunks (and Supabase client code)
 * completely out of the public landing, auth, and policy route bundles.
 */
export default function MemberSessionBootstraps() {
  const pathname = usePathname();
  if (!shouldMountMemberBootstraps(pathname)) return null;

  return (
    <>
      <PushNotificationBootstrap />
      <PresenceBootstrap />
    </>
  );
}
