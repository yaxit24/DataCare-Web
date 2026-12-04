import type { FastifyInstance } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import {
  tagOpeningItems,
  tagOpeningStockItem,
  tagRowUse,
} from '../modules/stock/tagOpeningLinks.js';

/**
 * Tag Opening / Only Tag Entry screen helps (WP-M2), beside the voucher routes in txn.ts, under the same
 * 'Inventory/Tag Opening' rights.
 */
export function registerTagOpeningRoutes(app: FastifyInstance, h: CrmRouteHelpers): void {
  const { prisma, auth, guard, scopeOf, run } = h;
  // One route for the item box and its help: with `itCode` the item's name, stock balance and master proposals (U17,
  // TR_TAG_OPBL.cs:12384-12432, :8183-8236); without it the help list narrowed by Item Type (U21, :10137-10146, :8102).
  app.get('/stock/tag-opening/items', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = (req.query as any) ?? {};
    return run(reply, 200, () =>
      q.itCode != null
        ? tagOpeningStockItem(prisma, scopeOf(req), {
            itCode: String(q.itCode),
            vchDate: q.vchDate == null ? undefined : String(q.vchDate),
          })
        : tagOpeningItems(prisma, scopeOf(req), {
            q: q.q == null ? '' : String(q.q),
            itType: q.itType == null ? '' : String(q.itType),
            limit: Number(q.limit) || 20,
            // The help dialog asks for every row (LookupPicker, `help=Y`).
            help: q.help === 'Y',
          }),
    );
  });
  // B18: Ctrl+D on a row of an opened voucher needs the delete right and refuses a tag another voucher issued
  // (TR_TAG_OPBL.cs:7671-7682).
  app.get('/stock/tag-opening/:vchNo/tag-use', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    const q = (req.query as any) ?? {};
    return run(reply, 200, () =>
      tagRowUse(prisma, scopeOf(req), {
        tagNo: String(q.tagNo ?? ''),
        vchSrno: Number(q.vchSrno) || 0,
      }),
    );
  });
}
