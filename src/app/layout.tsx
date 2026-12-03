import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VELO — Meet with intention',
  description: 'A more thoughtful way to meet someone meaningful.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
