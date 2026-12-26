import { describe, expect, it, vi } from 'vitest';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_SERVER } from 'next/constants.js';

vi.mock('../scripts/clearRouteCache.mjs', () => ({ clearRouteCache: vi.fn() }));

const headersOf = async (phase: string) => {
  const { default: config } = await import('../next.config.mjs');
  const [rule] = await config(phase).headers();
  return {
    source: rule!.source,
    headers: new Map(rule!.headers.map((h: { key: string; value: string }) => [h.key, h.value])),
  };
};

describe('the browser policy of the pages', () => {
  it('keeps scripts, frames and forms to the app itself', async () => {
    const { source, headers } = await headersOf(PHASE_PRODUCTION_SERVER);
    // The API's own answers carry the API's own headers.
    expect(new RegExp(`^${source}$`).test('/api/sales')).toBe(false);
    for (const page of ['/', '/login', '/txn/sales-invoice', '/apiary'])
      expect(new RegExp(`^${source}$`).test(page)).toBe(true);
    const policy = String(headers.get('Content-Security-Policy')).split('; ');
    expect(policy).toEqual(
      expect.arrayContaining([
        "default-src 'self'",
        "connect-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ]),
    );
    expect(policy.join(' ')).not.toMatch(/unsafe-eval|https?:|\*/);
    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('Strict-Transport-Security')).toMatch(/^max-age=\d+$/);
  });

  it('gives the development server what its reload needs', async () => {
    const { headers } = await headersOf(PHASE_DEVELOPMENT_SERVER);
    expect(headers.get('Content-Security-Policy')).toMatch(/'unsafe-eval'.*ws:/);
  });
});

describe('requests passed on to the API (B1-01)', () => {
  it('takes the largest backup file and waits for a long restore', async () => {
    const { default: config, apiPassThrough } = await import('../next.config.mjs');
    const { restoreRequestLimit } = await import('../../api/src/modules/ops/backupLimits');
    expect(config(PHASE_PRODUCTION_SERVER).experimental).toEqual(apiPassThrough());
    expect(apiPassThrough({}).middlewareClientMaxBodySize).toBe(restoreRequestLimit({}));
    const raised = { DATACARE_COMPANY_BACKUP_MAX_BYTES: String(512 * 1024 * 1024) };
    expect(apiPassThrough(raised).middlewareClientMaxBodySize).toBe(restoreRequestLimit(raised));
    // A smaller backup limit does not shut out a Data Import file of 32 MB, sent as base64.
    const lowered = { DATACARE_COMPANY_BACKUP_MAX_BYTES: String(1024 * 1024) };
    expect(apiPassThrough(lowered).middlewareClientMaxBodySize).toBeGreaterThan(
      (32 * 1024 * 1024 * 4) / 3,
    );
    expect(() => apiPassThrough({ DATACARE_COMPANY_BACKUP_MAX_BYTES: '256MB' })).toThrow();
    expect(apiPassThrough({}).proxyTimeout).toBeGreaterThanOrEqual(10 * 60 * 1000);
  });
});
