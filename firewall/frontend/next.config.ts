import type { NextConfig } from 'next';
import { FRAME_HEADERS } from './src/config/hosts';
import { tabHref } from './src/config/navigation';

/**
 * File changes made on Windows do not reach a container as events, so docker-compose.dev.yml sets WATCH_POLLING.
 * Nothing else does: polling costs CPU, and on the host the events work.
 */
const POLL_INTERVAL_MS = 1000;

const nextConfig: NextConfig = {
  // The production image runs .next/standalone/server.js (Dockerfile), without the full node_modules.
  output: 'standalone',
  cacheComponents: true,
  partialPrefetching: true,
  // Used by `next dev` only. In the container the server listens on 0.0.0.0, and Next.js then refuses the live-reload
  // connection of a page that was opened as http://127.0.0.1:3001.
  allowedDevOrigins: ['127.0.0.1'],
  headers: async () => [{ source: '/:path*', headers: FRAME_HEADERS }],
  redirects: async () => [{ source: '/rules', destination: tabHref('rules'), permanent: false }],
  ...(process.env.WATCH_POLLING === 'true' && {
    watchOptions: { pollIntervalMs: POLL_INTERVAL_MS },
  }),
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
