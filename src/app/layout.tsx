import type { Metadata, Viewport } from 'next';
import { Figtree, Playfair_Display } from 'next/font/google';
import './globals.css';

const figtree = Figtree({ subsets: ['latin'], display: 'swap' });
const playfairItalic = Playfair_Display({
  subsets: ['latin'],
  weight: ['600', '700'],
  style: ['italic'],
  variable: '--font-accent-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'VELO — Meet people worth knowing',
  description: 'A modern dating community built for real introductions, mutual interest, and private conversations.',
  openGraph: {
    title: 'VELO — Meet people worth knowing',
    description: 'A modern dating community built for real introductions, mutual interest, and private conversations.',
    type: 'website',
  },
  manifest: '/manifest.json',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${figtree.className} ${playfairItalic.variable}`}>
      <body>{children}</body>
    </html>
  );
}
