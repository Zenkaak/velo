import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VELO — Meet with intention',
  description: 'A more thoughtful way to meet someone meaningful.',
  manifest: '/manifest.json',
};

export const viewport = { themeColor: '#100d10' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
