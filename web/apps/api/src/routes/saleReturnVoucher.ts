import { rowPicture } from '../modules/images/rowPicture.js';
import { withVoucherDeleteFacts } from '../modules/shared/voucherDeleteFacts.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import {
  createSaleReturn,
  deleteSaleReturn,
  editSaleReturn,
  getSaleReturn,
  saleForReturn,
  type SaleReturnInput,
} from '../modules/sales/salesReturn.js';
import { requiredVersion } from '../modules/vouchers/version.js';
import { saleReturnTaxesTx } from '../modules/sales/saleReturnTax.js';
import {
  returnBillsTx,
  saleReturnEntryHelpsTx,
  tagDayRateTx,
} from '../modules/sales/saleReturnHelps.js';
import { tagStonesTx } from '../modules/sales/saleReturnStones.js';
import { withTxBudget } from '../modules/shared/txBudget.js';

/**
 * Sales Return, "New return" form (TR_SALE_RTN): create, Import from a sale, read, edit and delete one voucher.
 * Moved out of routes/txn.ts with the edit route (WP-27, N242, G254) to keep that file within its size budget.
 *
 * The edit is the desktop's save in mode `E` (TR_SALE_RTN.cs:12496-13541: rewrite under the same number, keep the
 * creator, log the changed columns). The read returns `version`; the edit sends it as `expectedVersion` and a stale
 * one is `409 voucher-version-conflict` (N51, D17), so two operators cannot overwrite each other's save.
 */
export function registerSaleReturnVoucherRoutes(
  app: FastifyInstance,
  h: Pick<CrmRouteHelpers, 'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'mainUserOf'>,
): void {
  const { prisma, auth, guard, scopeOf, run, body, mainUserOf } = h;
  const amount = (value: unknown): number | undefined =>
    value != null ? Number(value) : undefined;
  const returnInput = (req: FastifyRequest, b: Record<string, any>): SaleReturnInput => ({
    scope: scopeOf(req),
    acCode: b.acCode,
    acName: b.acName,
    billNo: b.billNo,
    origVchNo: b.origVchNo,
    origBook: b.origBook,
    origYear: b.origYear,
    description: b.description,
    chequeNo: b.chequeNo,
    cardAc: b.cardAc,
    vchDate: b.vchDate,
    discountAmount: b.discountAmount,
    taxRatePct: b.taxRatePct,
    taxAmount: b.taxAmount,
    taxCode: b.taxCode,
    interState: !!b.interState,
    cashAmt: amount(b.cashAmt),
    chequeAmt: amount(b.chequeAmt),
    cardAmt: amount(b.cardAmt),
    upiAmt: amount(b.upiAmt),
    kasar: amount(b.kasar),
    cashAc: b.cashAc,
    bankAc: b.bankAc,
    kasarAc: b.kasarAc,
    empCode: b.empCode,
    // G202: the items handed out on the same voucher (the top grid, SL_DETL).
    issuedLines: b.issuedLines,
    own: b.own,
    // N183 (G194): TR_SALE_RTN.cs:9966 stores MCo_User on a new voucher; on an edit this is the editor, and the
    // writer keeps the stored creator (TR_SALE_RTN.cs:10181).
    mainUser: mainUserOf(req),
  });

  app.post('/sales-returns', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const b = body(req);
    return run(reply, 201, () =>
      createSaleReturn(prisma, { ...returnInput(req, b), requestedVchNo: b.vchNo }, b.lines ?? []),
    );
  });
  // G05: the original SALE book is the request's validated book (`coBook`), never a literal SAL.
  // `remaining=1` is the single-item picker (TR_SALE_RTN.cs:3882); without it the whole bill is imported and a bill
  // that already has a return is refused (TR_SALE_RTN.cs:16534-16540, WP-27 D6/D7).
  app.get('/sales-returns/import', auth as any, async (req, reply) => {
    const qs = (req.query as any) || {};
    const scope = scopeOf(req);
    if (!scope.coBook) {
      return reply.code(400).send({
        error: 'SaleValidationError',
        message: 'Select the book of the original sale before importing it.',
      });
    }
    return run(reply, 200, () =>
      saleForReturn(prisma, {
        scope,
        origVchNo: qs.vchNo,
        origBook: scope.coBook,
        // The bill's year from the bill help; not the session year (`coYear`).
        origYear: qs.billYear,
        remaining: qs.remaining === '1' || qs.remaining === 'true',
      }),
    );
  });
  // The form's opening reads: the user's employee (TR_SALE_RTN.cs:9978-9980) and both grids' column setups.
  app.get('/sales-returns/entry-helps', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = scopeOf(req);
    // `pictureOf` answers a row's picture (:15276-15345; SRT-030).
    const asked = req.query as Record<string, string | undefined>;
    if (asked.pictureOf) return run(reply, 200, () => rowPicture(prisma, scope, asked));
    return run(reply, 200, () =>
      withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
        saleReturnEntryHelpsTx(tx, scope, mainUserOf(req)),
      ),
    );
  });
  // BtnIsuNo_Click (TR_SALE_RTN.cs:16585-16604): the sales bills of every year.
  app.get('/sales-returns/bills', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = scopeOf(req);
    return run(reply, 200, () =>
      withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => ({
        rows: await returnBillsTx(tx, scope),
      })),
    );
  });
  // The stones (TR_SALE_RTN.cs:9058-9195) and the day rate (:8855-8943) of a tag picked in the top grid.
  app.get(
    '/sales-returns/tag-stones',
    {
      ...(auth as any),
      schema: {
        querystring: {
          type: 'object',
          required: ['tagNo', 'vchSrno', 'vchDate'],
          properties: {
            tagNo: { type: 'string', minLength: 1, maxLength: 20 },
            vchSrno: { type: 'number' },
            vchDate: { type: 'string', format: 'date' },
          },
        },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const scope = scopeOf(req);
      const q = req.query as { tagNo: string; vchSrno: number; vchDate: string };
      const tag = { tagNo: q.tagNo.trim(), vchSrno: Number(q.vchSrno), vchDate: q.vchDate };
      return run(reply, 200, () =>
        withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => ({
          stones: await tagStonesTx(tx, scope, tag.tagNo, tag.vchSrno),
          rate: await tagDayRateTx(tx, scope, tag),
        })),
      );
    },
  );
  // B211: the return's tax list and the code a new voucher opens with: GST code '10' on a tax-invoice book, none on
  // any other (TR_SALE_RTN.cs:10017-10031). The Sales Invoice's `GET /sales/taxes` shape, so the screen shares its field.
  app.get(
    '/sales-returns/taxes',
    {
      ...(auth as any),
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['coBook'],
          properties: {
            coBook: { type: 'string', minLength: 1, maxLength: 3 },
            coYear: { type: 'string', pattern: '^[0-9]{4}-[0-9]{4}$' },
            lcCode: { type: 'string', minLength: 1, maxLength: 2 },
          },
        },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const scope = scopeOf(req);
      return run(reply, 200, () =>
        withTxBudget(prisma, scope.tenantId, 'read', (tx: any) => saleReturnTaxesTx(tx, scope)),
      );
    },
  );
  app.get('/sales-returns/:vchNo', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    // B393: with the Lock Date and the voucher's own USER_DELETE, as the delete route honours it.
    return run(reply, 200, () =>
      withVoucherDeleteFacts(prisma, scopeOf(req), (req.params as any).vchNo, () =>
        getSaleReturn(prisma, scopeOf(req), (req.params as any).vchNo),
      ),
    );
  });
  app.put('/sales-returns/:vchNo', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    const b = body(req);
    return run(reply, 200, async () =>
      editSaleReturn(
        prisma,
        returnInput(req, b),
        b.lines ?? [],
        (req.params as any).vchNo,
        requiredVersion(b.expectedVersion),
      ),
    );
  });
  app.delete('/sales-returns/:vchNo', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    return run(reply, 200, async () =>
      deleteSaleReturn(prisma, {
        scope: scopeOf(req),
        vchNo: (req.params as any).vchNo,
        deleteUser: mainUserOf(req),
        // N51 (D17), like the Sale and Purchase deletes: the version read before the delete.
        expectedVersion: requiredVersion((req.query as any)?.expectedVersion),
      }),
    );
  });
}
