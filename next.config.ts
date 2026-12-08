import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  return {
    output: 'standalone',
    compress: true,
    poweredByHeader: false,
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    experimental: {
      optimizePackageImports: ['@supabase/supabase-js'],
    },
    images: {
      formats: ['image/avif', 'image/webp'],
      qualities: [65, 72, 75, 78, 82, 85],
      minimumCacheTTL: 86400,
      remotePatterns: [
        { protocol: 'https', hostname: 'gsjjxdcbjrkpsjjootte.supabase.co' },
      ],
    },
    async headers() {
      return [
        {
          source: '/portraits/:path*',
          headers: [
            { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' },
          ],
        },
        {
          source: '/assets/:path*',
          headers: [
            { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' },
          ],
        },
        {
          source: '/sw.js',
          headers: [
            { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
            { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
            { key: 'Service-Worker-Allowed', value: '/' },
            { key: 'X-Content-Type-Options', value: 'nosniff' },
          ],
        },
        {
          source: '/manifest.json',
          headers: [
            { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
            { key: 'Cache-Control', value: 'no-cache, must-revalidate' },
          ],
        },
      ];
    },
  };
}
