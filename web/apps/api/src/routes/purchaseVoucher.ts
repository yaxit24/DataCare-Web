import { openOrderIssues } from '../modules/purchase/purchaseTagOrders.js';
import { withVoucherDeleteFacts } from '../modules/shared/voucherDeleteFacts.js';
import { nextPurchaseLotNo } from '../modules/purchase/purchaseLotNumber.js';
import { saveWholesaleTouch } from '../modules/sales/wholesaleLinks.js';
import { deleteStrayPurchase } from '../modules/purchase/strayLink.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import { deletePurchase, editPurchase, getPurchase } from '../modules/purchase/purchase.js';
import { requiredVersion } from '../modules/vouchers/version.js';
import { purchaseEntryHelps } from '../modules/purchase/purchaseBookRules.js';
import { resolveSettingsBehaviorTx } from '../modules/shared/settingsBehavior.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { purchaseItemInfo } from '../modules/purchase/purchaseItemInfo.js';
import { previewPurchaseTagNoTx } from '../modules/purchase/purchaseTagGrid.js';
import { oldGoldWindowHelps, opensPurchase } from '../modules/rbac/oldGoldWindowReads.js';
import type { Principal } from '../modules/rbac/authorization.js';

/**
 * A saved purchase, and a saved consignment purchase (TR_PURC): read, update and delete. The read returns the voucher's
 * `version`; an update sends it in the body and a delete in the query as `expectedVersion`, and a stale one is
 * `409 voucher-version-conflict` (N51, D17, G170). Moved out of routes/txn.ts with the version token.
 */
export function registerPurchaseVoucherRoutes(
  app: FastifyInstance,
  h: Pick<
    CrmRouteHelpers,
    'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'mainUserOf'
  > & {
    purchaseInput: (req: FastifyRequest, b: Record<string, any>) => any;
  },
): void {
  const { prisma, auth, guard, scopeOf, run, body, mainUserOf, purchaseInput } = h;
  /** B389: false when the reader came in through a sale's right (the Old Gold window): it gets only what that draws. */
  const purchaseReader = (req: FastifyRequest) =>
    opensPurchase(prisma, scopeOf(req), (req as { principal?: Principal }).principal);
  const read = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    // B393: with the Lock Date and the voucher's own USER_DELETE, as the delete route honours it.
    return run(reply, 200, () =>
      withVoucherDeleteFacts(prisma, scopeOf(req), (req.params as any).vchNo, () =>
        getPurchase(prisma, scopeOf(req), (req.params as any).vchNo),
      ),
    );
  };
  const update = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'update')) return;
    const b = body(req);
    return run(reply, 200, async () =>
      editPurchase(
        prisma,
        purchaseInput(req, b),
        b.lines ?? [],
        (req.params as any).vchNo,
        requiredVersion(b.expectedVersion),
      ),
    );
  };
  const remove = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'delete')) return;
    return run(reply, 200, async () =>
      deletePurchase(prisma, {
        scope: scopeOf(req),
        vchNo: (req.params as any).vchNo,
        deleteUser: mainUserOf(req),
        expectedVersion: requiredVersion((req.query as any)?.expectedVersion),
      }),
    );
  };
  app.post(
    '/purchases/:vchNo/delete-stray-link',
    {
      ...(auth as any),
      // Fastify's default AJV removes unknown keys; reject them before schema validation instead.
      preValidation: async (req, reply) => {
        const query = req.query as Record<string, unknown>;
        const body = req.body;
        if (
          Object.keys(query).some((key) => !['coBook', 'expectedVersion'].includes(key)) ||
          (body !== undefined &&
            (body === null ||
              typeof body !== 'object' ||
              Array.isArray(body) ||
              Object.keys(body).length))
        ) {
          return reply
            .code(400)
            .send({ error: 'invalid-request', message: 'Unexpected stray-link deletion fields' });
        }
      },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['vchNo'],
          properties: { vchNo: { type: 'string', minLength: 1, maxLength: 10 } },
        },
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['coBook', 'expectedVersion'],
          properties: {
            coBook: { type: 'string', minLength: 1, maxLength: 3 },
            expectedVersion: { type: 'string', minLength: 1 },
          },
        },
        body: { type: 'object', additionalProperties: false, properties: {} },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'delete')) return;
      return run(reply, 200, () =>
        deleteStrayPurchase(prisma, {
          scope: scopeOf(req),
          vchNo: (req.params as any).vchNo,
          deleteUser: mainUserOf(req),
          expectedVersion: requiredVersion((req.query as any)?.expectedVersion),
        }),
      );
    },
  );
  // Literal paths: the route registry, its tests and docs_check read them from this file.
  // The entry helps of a new voucher, read once: the proposed employee (G01, MsEmpAsUser, TR_PURC.cs:12083-12087), the tax
  // row's help by code (B113, TR_PURC.cs:15211) and the narration box's F1 list (U14, TR_PURC.cs:14857-14869).
  app.get('/purchases/entry-helps', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    // G355: no `duplicatePrint` here. The Lite desktop Purchase opens MS_PRINT without MsDupPrintStatus
    // (TR_PURC.cs:13541-13551 of the NextDm copy), so CO_SET.DUP_PRINT does not tick Duplicate on this screen.
    return run(reply, 200, async () => {
      const helps = await purchaseEntryHelps(prisma, scopeOf(req), mainUserOf(req));
      return (await purchaseReader(req)) ? helps : oldGoldWindowHelps(helps);
    });
  });
  // The item cell of the grid (TR_PURC.cs:6560-6700, :6757-6776): the item's own defaults, its stock and the day's rates.
  app.get(
    '/purchases/item-info',
    {
      ...(auth as any),
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['date'],
          properties: {
            itCode: { type: 'string', maxLength: 15 },
            date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            itmType: { type: 'string', maxLength: 1 },
            acCode: { type: 'string', maxLength: 10 },
          },
        },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const q = req.query as {
        itCode?: string;
        date: string;
        itmType?: string;
        acCode?: string;
      };
      return run(reply, 200, async () => {
        // B389: the party's short name and TDS flag belong to the Purchase screen, not to the Old Gold window.
        const full = await purchaseReader(req);
        return purchaseItemInfo(prisma, scopeOf(req), full ? q : { ...q, acCode: undefined });
      });
    },
  );
  // PUR-111: F1 in OrdNo of a tag row lists the order lines a karigar still has (TR_PURC.cs:10016-10060).
  app.get('/purchases/order-issues', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as { q?: string };
    return run(reply, 200, () => openOrderIssues(prisma, scopeOf(req), String(q.q ?? '')));
  });
  // PUR-075, PUR-076: F1 in LotNo or ItmLot makes the next number (TR_PURC.cs:6472-6479); `others` is the grid's other
  // rows as JSON [{itCode,lot}].
  app.get('/purchases/next-lot-no', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    return run(reply, 200, async () => {
      let others: unknown = [];
      try {
        others = JSON.parse(q.others || '[]');
      } catch {
        others = [];
      }
      return nextPurchaseLotNo(prisma, scopeOf(req), {
        kind: q.kind === 'item' ? 'item' : 'lot',
        itCode: String(q.itCode ?? '').trim(),
        own: String(q.own ?? '').trim(),
        date: String(q.date ?? ''),
        others: Array.isArray(others) ? others.slice(0, 500) : [],
      });
    });
  });
  // PUR-078: F1 on Touch, West % or LRate saves the party's default for the item (TR_PURC.cs:6481-6518), the statements
  // of TR_WH_SALE.cs:10345-10382.
  app.post('/purchases/touch', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const { acCode, itCode, column, value, touch } = body(req);
    return run(reply, 200, () =>
      saveWholesaleTouch(prisma, scopeOf(req), { acCode, itCode, column, value, touch }),
    );
  });
  // G200: the TagNo NewTagNo fills when Enter leaves a tag-grid row's ItCode (TR_PURC.cs:9302, :11177-11302); `taken` is
  // the grid's other rows as JSON [{itCode,tagNo,tagSrno}], whose serials push the number past them (:11280-11295).
  app.get('/purchases/next-tag-no', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as { itCode?: string; taken?: string };
    return run(reply, 200, async () => {
      let taken: unknown = [];
      try {
        taken = JSON.parse(q.taken || '[]');
      } catch {
        taken = [];
      }
      const scope = scopeOf(req);
      return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) =>
        previewPurchaseTagNoTx(
          tx,
          scope,
          String(q.itCode ?? '').trim(),
          Array.isArray(taken) ? taken.slice(0, 500) : [],
          (await resolveSettingsBehaviorTx(tx, scope)).vbImport,
        ),
      );
    });
  });
  app.get('/purchases/:vchNo', auth as any, read);
  app.put('/purchases/:vchNo', auth as any, update);
  app.delete('/purchases/:vchNo', auth as any, remove);
  app.get('/consignment-purchases/:vchNo', auth as any, read);
  app.put('/consignment-purchases/:vchNo', auth as any, update);
  app.delete('/consignment-purchases/:vchNo', auth as any, remove);
}
