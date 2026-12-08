import type { Metadata, Viewport } from 'next';
import { Figtree, Lora } from 'next/font/google';
import Script from 'next/script';
import PWABootstrap from '@/components/PWABootstrap';
import MemberSessionBootstraps from '@/components/MemberSessionBootstraps';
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

const siteUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://velo.app';

const veloStructuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'VELO',
  applicationCategory: 'SocialNetworkingApplication',
  operatingSystem: 'All',
  description:
    'Meet 3D-verified people worldwide with free Verified-Only filters, IRL windows, 3-minute voice speed dates, and curated city date spots.',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'VELO',
  title: 'VELO — Real Chemistry Dating, Verified Worldwide',
  description:
    'Meet 3D-verified people worldwide with free Verified-Only filters, IRL windows, 3-minute voice speed dates, and curated city date spots.',
  openGraph: {
    title: 'VELO — Real Chemistry Dating, Verified Worldwide',
    description:
      'Meet 3D-verified people worldwide with free Verified-Only filters, IRL windows, 3-minute voice speed dates, and curated city date spots.',
    type: 'website',
    siteName: 'VELO',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 675,
        alt: 'VELO — Verified real-world dating across global cities',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VELO — Real Chemistry Dating, Verified Worldwide',
    description:
      'Meet 3D-verified people worldwide with free Verified-Only filters, IRL windows, 3-minute voice speed dates, and curated city date spots.',
    images: ['/og-image.jpg'],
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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(veloStructuredData) }}
        />
        <Script
          id="velo-pwa-capture"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){if(typeof window==='undefined')return;window.__veloDeferredInstallPrompt=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__veloDeferredInstallPrompt=e;});try{var p=window.location.pathname;if(p==='/'||p===''){var s=(window.matchMedia&&(window.matchMedia('(display-mode: standalone)').matches||window.matchMedia('(display-mode: minimal-ui)').matches||window.matchMedia('(display-mode: fullscreen)').matches))||window.navigator.standalone===true||(document.referrer&&document.referrer.indexOf('android-app://')===0)||window.location.search.indexOf('source=pwa')!==-1;if(s){window.location.replace('/auth?source=pwa');}}}catch(e){}})();`,
          }}
        />
        <ThemeBootstrap />
        <PWABootstrap />
        <MemberSessionBootstraps />
        {children}
      </body>
    </html>
  );
}
