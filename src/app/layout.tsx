import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VELO — Meet people worth knowing',
  description: 'A modern dating community built for real introductions, mutual interest, and private conversations.',
  manifest: '/manifest.json',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport = { themeColor: '#FFFFFF' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      style={{
        '--font-velo-sans': 'Arial, sans-serif',
        '--font-velo-display': 'Arial, sans-serif',
      } as React.CSSProperties}
    >
      <body>{children}</body>
    </html>
  );
}
