import type { FastifyInstance } from 'fastify';
import {
  getShopSettings,
  saveShopColumns,
  saveShopSettings,
} from '../modules/settings/shopSettings.js';
import type { CrmRouteHelpers } from './crm.js';

/** Company → Settings (O1, owner decision, 31 Dec): administrators only, reading as well (routePolicy ADMIN_ONLY). */
export function registerShopSettingsRoutes(
  app: FastifyInstance,
  h: Pick<CrmRouteHelpers, 'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body'>,
): void {
  const { prisma, auth, guard, scopeOf, run, body } = h;
  app.get('/shop-settings', auth as any, async (req, reply) =>
    run(reply, 200, () => getShopSettings(prisma, scopeOf(req) as any)),
  );
  app.post('/shop-settings', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () => saveShopSettings(prisma, scopeOf(req) as any, body(req)));
  });
  app.post('/shop-settings/columns', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () => saveShopColumns(prisma, scopeOf(req) as any, body(req).columns));
  });
}
