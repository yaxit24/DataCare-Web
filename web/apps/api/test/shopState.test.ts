import { describe, expect, it } from 'vitest';
import {
  OPEN_FOR_THE_BACKUP,
  OPEN_WHEN_READ_ONLY,
  shopStateRefusal,
} from '../src/modules/platform/shopState.js';
import { allRoutes } from './support/allRoutes.js';

describe('a shop that can only be read (S1)', () => {
  it('has every route of the app either open by name or closed', async () => {
    const routes = await allRoutes();
    const keys = new Set(routes.map((route) => route.key));
    expect(routes.length).toBeGreaterThan(900);
    expect([...OPEN_WHEN_READ_ONLY].filter((key) => !keys.has(key))).toEqual([]);
    const open = routes.filter((route) => !shopStateRefusal('read_only', route.key, true));
    const saving = open.filter((route) => route.method !== 'GET').map((route) => route.key);
    expect(saving.sort()).toEqual([...OPEN_WHEN_READ_ONLY].sort());
    for (const key of [
      'POST /backup/restore',
      'POST /companies/:coCode/reset',
      'POST /utilities/data-refresh/:id/apply',
      'POST /sales',
    ])
      expect([keys.has(key), shopStateRefusal('read_only', key, true)?.error]).toEqual([
        true,
        'shop-read-only',
      ]);
  });

  it('closes nothing in another state, and nothing where there is one shop', () => {
    for (const status of ['trialing', 'active', 'grace', undefined] as const)
      expect(shopStateRefusal(status, 'POST /sales', false)).toBeNull();
  });

  it('leaves the backup to an administrator when it is suspended or closed, and nothing to anybody else (S6)', async () => {
    const keys = (await allRoutes()).map((route) => route.key);
    expect([...OPEN_FOR_THE_BACKUP].filter((key) => !keys.includes(key))).toEqual([]);
    for (const status of ['suspended', 'closed'] as const) {
      const open = (isAdmin: boolean) =>
        keys.filter((key) => !shopStateRefusal(status, key, isAdmin) && !key.startsWith('HEAD '));
      expect(open(true).sort()).toEqual([...OPEN_FOR_THE_BACKUP].sort());
      expect(open(false)).toEqual([]);
      expect(shopStateRefusal(status, 'POST /sales', true)?.error).toBe(`shop-${status}`);
    }
  });
});
