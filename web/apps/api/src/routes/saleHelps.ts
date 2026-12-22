import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import {
  saleBillList,
  saleItemStock,
  saleOpeningBalance,
  saleOrderRates,
  saleOrderTags,
  saleRowImage,
  saveSalePartyPan,
} from '../modules/sales/saleHelps.js';
import { saleLoosePieces } from '../modules/sales/saleLoosePieces.js';

/** The Sales form's own helps and labels (modules/sales/saleHelps.ts), read under the Sales right. */
export function registerSaleHelpRoutes(
  app: FastifyInstance,
  h: Pick<CrmRouteHelpers, 'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'dataTypeOf'>,
): void {
  const { prisma, auth, guard, scopeOf, run, body } = h;
  const answer = (
    req: FastifyRequest,
    reply: FastifyReply,
    fn: (q: (key: string) => string) => Promise<unknown>,
  ) => {
    if (!guard(req, reply, 'view')) return;
    const query = req.query as Record<string, unknown>;
    return run(reply, 200, async () => fn((key) => String(query[key] ?? '')));
  };
  app.get('/sales/loose-pieces', auth as any, async (req, reply) =>
    answer(req, reply, (q) => saleLoosePieces(prisma, scopeOf(req), q('itType'))),
  );
  app.get('/sales/order-tags', auth as any, async (req, reply) =>
    answer(req, reply, (q) =>
      saleOrderTags(prisma, scopeOf(req), { acCode: q('acCode'), itType: q('itType') }),
    ),
  );
  app.get('/sales/order-rates', auth as any, async (req, reply) =>
    answer(req, reply, (q) => saleOrderRates(prisma, scopeOf(req), q('acCode'))),
  );
  app.get('/sales/item-stock', auth as any, async (req, reply) =>
    answer(req, reply, (q) =>
      saleItemStock(prisma, scopeOf(req), {
        ...{ itCode: q('itCode'), vchDate: q('vchDate'), tagged: q('tagged') === 'Y' },
      }),
    ),
  );
  app.get('/sales/row-image', auth as any, async (req, reply) =>
    answer(req, reply, async (q) => ({
      image: await saleRowImage(prisma, scopeOf(req), {
        ...{ tagNo: q('tagNo'), vchSrno: Number(q('vchSrno') || 0) },
        ...{ designNo: q('designNo'), designImageId: q('designImageId') },
      }),
    })),
  );
  app.get('/sales/bills', auth as any, async (req, reply) =>
    answer(req, reply, (q) => saleBillList(prisma, scopeOf(req), q('differs') === 'Y')),
  );
  app.get('/sales/opening-balance', auth as any, async (req, reply) =>
    answer(req, reply, (q) =>
      saleOpeningBalance(
        prisma,
        { ...scopeOf(req), dataType: h.dataTypeOf(req) },
        { acCode: q('acCode'), vchDate: q('vchDate'), vchNo: q('vchNo') },
      ),
    ),
  );
  app.post('/sales/party-pan', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const b = body(req);
    return run(reply, 200, () =>
      saveSalePartyPan(prisma, scopeOf(req), {
        acCode: String(b.acCode ?? ''),
        pan: String(b.pan ?? ''),
      }),
    );
  });
}
