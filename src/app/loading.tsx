import { VeloBrandLoader } from '@/components/VeloLoader';

export default function AppLoading() {
  return (
    <div className="velo-route-loading-shell">
      <VeloBrandLoader label="Loading VELO…" />
    </div>
  );
}
