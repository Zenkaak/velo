import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VELO — Meet with intention',
  description: 'Meet with intention. Discover meaningful connections in a thoughtful, welcoming dating community.',
  manifest: '/manifest.json',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport = { themeColor: '#100b18' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
