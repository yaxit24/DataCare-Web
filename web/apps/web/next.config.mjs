import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_SERVER } from 'next/constants.js';
import { clearRouteCache } from './scripts/clearRouteCache.mjs';

/** @type {import('next').NextConfig} */
const API = process.env.API_ORIGIN || 'http://localhost:4000';
/**
 * The browser policy of every page. Everything comes from the app's own address, and no other site can show a page in a
 * frame. Next writes its page data as inline scripts and the prerendered pages have no per-request nonce, so
 * script-src keeps 'unsafe-inline'; connect-src and form-action still keep a script from sending anything elsewhere. The API's
 * documents (/api) carry their own, stricter policy (apps/api/src/modules/shared/documentPolicy.ts).
 */
export const pagePolicy = (development) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${development ? ' ws: wss:' : ''}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'self' blob:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
const pageHeaders = (development) => [
  { key: 'Content-Security-Policy', value: pagePolicy(development) },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  // Read by browsers over https only; a shop on plain http is not affected.
  { key: 'Strict-Transport-Security', value: 'max-age=15552000' },
];

/**
 * Everything the browser sends to the API passes this server, which on its own cuts a request at 10 MB and gives up after
 * 30 seconds without an answer: a shop with photos could not restore its backup (B1-01), and a long save would look
 * failed while it went on. The API holds the real limits, per route. The most any of them takes is a backup file
 * (apps/api/src/modules/ops/backupLimits.ts, the same variable) and the 64 KiB around it.
 * @param {Record<string, string | undefined>} env
 */
export function apiPassThrough(env = process.env) {
  const backup = Number(env.DATACARE_COMPANY_BACKUP_MAX_BYTES?.trim() || 256 * 1024 * 1024);
  if (!Number.isSafeInteger(backup) || backup <= 0)
    throw new Error('DATACARE_COMPANY_BACKUP_MAX_BYTES must be a whole number of bytes');
  // Not below 48 MiB: a Data Import file of 32 MB travels as base64.
  return {
    middlewareClientMaxBodySize: Math.max(backup, 48 * 1024 * 1024) + 64 * 1024,
    proxyTimeout: 10 * 60 * 1000,
  };
}

const nextConfig = {
  reactStrictMode: true,
  experimental: apiPassThrough(),
  // Parallel local test stacks (scripts/ci-local.mjs) each need a build with their own API origin, so each builds
  // into its own folder. Unset everywhere else: the default `.next`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // The pnpm workspace (web/) is the root for build file tracing. Without this, Next.js infers the root from
  // whichever lockfile it finds first above the app, which on a developer machine can be an unrelated one.
  outputFileTracingRoot: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  async rewrites() {
    // Proxy API calls through the Next origin so httpOnly auth cookies stay same-origin.
    return [{ source: '/api/:path*', destination: `${API}/:path*` }];
  },
};

/**
 * N205 (G218): the production server starts from an empty route cache. The build clears it (N186), but a build that
 * turbo restores from its cache replays the build's log without running that step, so the pages a previous server
 * cached survived and a fresh `next start` served them (`x-nextjs-cache: HIT` with a chunk from an older build).
 */
export default function config(phase) {
  if (phase === PHASE_PRODUCTION_SERVER) clearRouteCache();
  const development = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    ...nextConfig,
    headers: async () => [{ source: '/((?!api/).*)', headers: pageHeaders(development) }],
  };
}
