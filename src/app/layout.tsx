import type { Metadata, Viewport } from 'next';
import { Figtree, Lora } from 'next/font/google';
import Script from 'next/script';
import PWABootstrap from '@/components/PWABootstrap';
import PushNotificationBootstrap from '@/components/PushNotificationBootstrap';
import ThemeBootstrap from '@/components/ThemeBootstrap';
import './globals.css';

const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-velo-sans',
  display: 'swap',
});

const lora = Lora({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-velo-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  applicationName: 'VELO',
  title: 'VELO — Meet people worth knowing',
  description: 'A modern dating community built for real introductions, mutual interest, and private conversations.',
  openGraph: {
    title: 'VELO — Meet people worth knowing',
    description: 'A modern dating community built for real introductions, mutual interest, and private conversations.',
    type: 'website',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'VELO',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: '/pwa-192x192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0b0e',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${figtree.variable} ${lora.variable}`} suppressHydrationWarning>
      <body className={figtree.className}>
        <Script src="/pwa-capture.js" strategy="beforeInteractive" />
        <ThemeBootstrap />
        <PWABootstrap />
        <PushNotificationBootstrap />
        {children}
      </body>
    </html>
  );
}
