import type { Metadata } from 'next';
import VeloLandingPage from '@/components/VeloLandingPage';

export const metadata: Metadata = {
  title: 'How VELO Works — Real Dates, Verified People',
  description:
    'Explore how VELO verifies members, keeps matching fair, and helps mutual matches turn conversations into safe real-life dates.',
};

export default function HowItWorksPage() {
  return <VeloLandingPage />;
}
