import { findBuiltInAccountTx } from '../modules/masters/builtInAccounts.js';
import { withVoucherDeleteFacts } from '../modules/shared/voucherDeleteFacts.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import { createSale, deleteSale, editSale } from '../modules/sales/sales.js';
import {
  getSaleWithLinkedPurchases,
  LinkedPurchaseForbiddenError,
  linkedSaleHookFor,
  purchaseViewCheck,
} from '../modules/sales/linkedOldPurchaseSale.js';
import {
  approvalSaleBill,
  saleApprovalHelp,
  saleApprovalImport,
} from '../modules/sales/approvalImport.js';
import { saleTagScan } from '../modules/sales/saleTagScan.js';
import { saleItemPick } from '../modules/sales/saleItemPick.js';
import { saleCreditNoteHelp } from '../modules/sales/saleCreditNotes.js';
import { saleMinLabourWarning } from '../modules/sales/saleSaveChecks.js';
import { listPendingOrders } from '../modules/sales/orderCancel.js';
import { saleSettlementAccounts } from '../modules/sales/saleSettlementAccounts.js';
import { registerSaleHelpRoutes } from './saleHelps.js';
import { requiredVersion } from '../modules/vouchers/version.js';
import { salePrintFiles, setSalePrintDefault } from '../modules/sales/salePrintChoice.js';
import { resolveUrdPurchaseBookTx, UrdBookValidationError } from '../modules/purchase/urdBook.js';
import { saleTaxesTx } from '../modules/shared/taxPolicy.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { companyIsUaeTx, employeeForUserTx } from '../modules/purchase/purchaseBookRules.js';
import {
  readSalesColumnCaptionsTx,
  readSalesHiddenColumnsTx,
} from '../modules/sales/saleLiteMrp.js';
import { reissueOrderDesign } from '../modules/sales/salesOrder.js';
import { usedUpiTypesTx } from '../modules/sales/salesOrderColumns.js';
import { readRowChangeTx } from '../modules/sales/saleRowChange.js';
import {
  hallmarkSettlementAccounts,
  settlementKind,
} from '../modules/sales/hallmarkSettlementAccounts.js';

/**
 * The retail sale (TR_SALE): create, read, update and delete. The read returns the voucher's `version`; an update sends
 * it in the body and a delete in the query as `expectedVersion`, and a stale one is `409 voucher-version-conflict`
 * (N51, D17, G170). Moved out of routes/txn.ts with the version token, to keep that file within its size budget.
 *
 * Owner decision 2B: POST and PUT take `linkedOldPurchase: { gold?, silver?, action?: 'add', remove? }` and write the
 * URD purchase in the sale's transaction (linkedOldPurchaseSale.ts); changing a stored one needs Purchase Edit, removing
 * one (named in `remove`, B394) Purchase Delete, refused 403 naming it.
 */
export function registerSaleVoucherRoutes(
  app: FastifyInstance,
  h: Pick<
    CrmRouteHelpers,
    'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'mainUserOf' | 'dataTypeOf'
  > & {
    saleInput: (req: FastifyRequest, b: Record<string, any>) => any;
    purchaseInputOf: (req: FastifyRequest, b: Record<string, any>) => Record<string, any>;
    formCapabilities: (req: FastifyRequest, form: string) => Promise<{ canDelete: boolean }>;
    sess: (req: FastifyRequest) => {
      tenantId: string;
      sub: string;
      coCode: string;
      loginCoCode: string;
    };
  },
): void {
  const { prisma, auth, guard, scopeOf, body, mainUserOf, purchaseInputOf, sess } = h;
  // B13: the deployment's edition decides the desktop's MsSoftType-gated refusals (saleSaveChecks.ts).
  const saleInput = (req: FastifyRequest, b: Record<string, any>) => ({
    ...h.saleInput(req, b),
    taxAmount: b.taxAmount,
    edition: (app as any).editionPolicy?.code ?? undefined,
  });
  // `run` answers the domain errors and rethrows the rest; the linked purchase's missing right is a 403.
  const run = async (reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) => {
    try {
      return await h.run(reply, okCode, fn);
    } catch (e) {
      if (!(e instanceof LinkedPurchaseForbiddenError)) throw e;
      return reply
        .code(403)
        .send({ error: 'forbidden', form: e.form, action: e.action, message: e.message });
    }
  };
  const sessionOf = (req: FastifyRequest, lcCode: string) => {
    const s = sess(req);
    return { ...s, loginName: s.sub, lcCode };
  };
  const linkedHookOf = (req: FastifyRequest, b: Record<string, any>, input: any) =>
    linkedSaleHookFor(
      input,
      b.linkedOldPurchase,
      (x) => purchaseInputOf(req, x),
      sessionOf(req, input.scope.lcCode),
      b.oldMetalOff,
    );
  registerSaleHelpRoutes(app, h);
  app.post('/sales', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const b = body(req);
    return run(reply, 201, () => {
      const input = { ...saleInput(req, b), entryRights: { canDeleteRows: true } };
      return createSale(prisma, input, b.lines ?? [], linkedHookOf(req, b, input));
    });
  });
  // WP-26 (D6): the PRINT_MAST file list of the sale book and its "Set" default (TR_SALE.cs:13933, :20618-20624).
  app.get('/sales/print-files', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => salePrintFiles(prisma, scopeOf(req)));
  });
  app.post('/sales/print-files/default', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      setSalePrintDefault(prisma, scopeOf(req), String(body(req).file ?? '')),
    );
  });
  // Owner decision 2B: what the Old Gold / Silver row's URD purchase book resolves to (urdBook.ts), or the message
  // telling the operator how to create one; read under the Sales right, as the operator may not open Settings.
  app.get('/sales/urd-books', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = scopeOf(req);
    return run(reply, 200, () =>
      withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
        const resolve = async (metal: 'G' | 'S') => {
          try {
            const { coBook, bookName } = await resolveUrdPurchaseBookTx(tx, scope, metal);
            return { coBook, bookName };
          } catch (error) {
            if (error instanceof UrdBookValidationError) return { error: error.message };
            throw error;
          }
        };
        return {
          resolved: { gold: await resolve('G'), silver: await resolve('S') },
          lcCode: scope.lcCode,
        };
      }),
    );
  });
  // B100: the bill's tax help and the code a new bill opens with (taxPolicy.saleTaxesTx; TR_SALE.cs:18668,
  // :14168-14184). Read under the Sales right, as the desktop's tax help needs no Tax master right.
  app.get(
    '/sales/taxes',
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
        withTxBudget(prisma, scope.tenantId, 'read', (tx: any) => saleTaxesTx(tx, scope)),
      );
    },
  );
  // B17: the Hallmark Sale totals grid's Cheque / Card / Scheme account help (TR_SALE_HM.cs:13306-13338); with
  // form=sale, the Sales totals grid's (U210, TR_SALE.cs:18618-18650), whose card row adds group 02.
  app.get(
    '/sales/settlement-accounts',
    {
      ...(auth as any),
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['kind'],
          properties: {
            kind: { type: 'string', enum: ['bank', 'card', 'scheme'] },
            form: { type: 'string', enum: ['hallmark', 'sale'] },
            q: { type: 'string', maxLength: 50 },
            limit: { type: 'string', pattern: '^[0-9]{1,2}$' },
          },
        },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const q = req.query as { kind: string; form?: string; q?: string; limit?: string };
      const term = q.q ?? '';
      const limit = Number(q.limit ?? 20);
      return run(reply, 200, () => {
        const kind = settlementKind(q.kind);
        return q.form === 'sale'
          ? saleSettlementAccounts(prisma, scopeOf(req), { kind, q: term, limit })
          : hallmarkSettlementAccounts(prisma, scopeOf(req), kind, term, limit);
      });
    },
  );
  // The Sales Order totals grid's Cheque / Card account help: the same groups as Hallmark Sale's (NextDm
  // TR_SALE_ORD.cs:10930-10966, 02 22 03 23 and 19 22 23), under the order's own right.
  app.get('/sales-orders/settlement-accounts', auth as any, async (req, reply) => {
    const q = (req.query as { kind?: string; q?: string; limit?: string }) ?? {};
    return run(reply, 200, () =>
      hallmarkSettlementAccounts(
        prisma,
        scopeOf(req),
        settlementKind(q.kind),
        String(q.q ?? '').slice(0, 50),
        Number(q.limit ?? 20),
      ),
    );
  });
  // F1 in DelDate, "This Design Re Isu For Ghat...?" (TR_SALE_ORD.cs:7297-7303): the row's design can be issued again.
  app.post('/sales-orders/:vchNo/design-issue', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      reissueOrderDesign(
        prisma,
        scopeOf(req),
        String((req.params as { vchNo: string }).vchNo),
        Number((body(req) as { srNo?: unknown }).srNo),
      ),
    );
  });
  // TR_SALE.cs:20562-20590 "A" (Approval Help): the open APR ISU vouchers of the session location.
  app.get('/sales/approval-help', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => saleApprovalHelp(prisma, scopeOf(req)));
  });
  // TR_SALE.cs:12487-12640 (B35/B36): the grid cells a scanned tag fills, priced from the day's rate.
  app.get('/sales/tag-scan', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    return run(reply, 200, () =>
      saleTagScan(prisma, scopeOf(req), {
        tagNo: String(q.tagNo ?? ''),
        vchSrno: q.vchSrno == null ? undefined : String(q.vchSrno),
        vchDate: String(q.vchDate ?? ''),
      }),
    );
  });
  // TR_SALE.cs:12700-12790: the cells a chosen item fills (day rate, labour rate and Lbr%).
  app.get('/sales/item-pick', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    return run(reply, 200, () =>
      saleItemPick(prisma, scopeOf(req), {
        itCode: String(q.itCode ?? ''),
        vchDate: String(q.vchDate ?? ''),
      }),
    );
  });
  // TR_SALE.cs:6529-6559: the party's open sales returns for the credit-note grid. `vchNo` is the bill being edited.
  app.get('/sales/credit-notes', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    return run(reply, 200, () =>
      saleCreditNoteHelp(prisma, scopeOf(req), {
        acCode: String(q.acCode ?? ''),
        vchNo: String(q.vchNo ?? ''),
        q: String(q.q ?? ''),
      }),
    );
  });
  // TR_SALE.cs:7293-7356 (G105): the pending orders an Ord No help lists, with their open advance.
  app.get('/sales/pending-orders', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => listPendingOrders(prisma, scopeOf(req)));
  });
  // TR_SALE.cs:13113-13130 (B14): the Lbr% cell's minimum-percentage warning.
  app.get('/sales/min-labour', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    return run(reply, 200, () =>
      saleMinLabourWarning(prisma, scopeOf(req), {
        itCode: String(q.itCode ?? ''),
        grossWt: String(q.grossWt ?? ''),
        labourPct: String(q.labourPct ?? ''),
      }),
    );
  });
  // G108, TR_SALE.cs:14110-14114: with CO_SET_NEW.EMP_AS_USER = 'Y' a new bill's Employee is the logged-in user's
  // (EMP_MAST.USER_NAME, MS_OPNCOMP.cs:1438-1446); null otherwise. Read under the Sales right.
  app.get('/sales/entry-helps', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = scopeOf(req);
    return run(reply, 200, () =>
      withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => ({
        employee: await employeeForUserTx(tx, scope, mainUserOf(req)),
        // B157: the Sales grid columns the company hides (COL_MAST 'SALES', TR_SALE.cs:8963-8979 NextDm).
        hiddenColumns: [...(await readSalesHiddenColumnsTx(tx, scope.tenantId, scope.coCode))],
        columnCaptions: await readSalesColumnCaptionsTx(tx, scope.tenantId, scope.coCode),
        // SAL-105: the stone grid's own setup (:8038-8053).
        hiddenStoneColumns: [
          ...(await readSalesHiddenColumnsTx(tx, scope.tenantId, scope.coCode, 'TAG_IDTL')),
        ],
        // B265: CO_SET.SL_ROW_CHANGE 'Y' (TR_SALE.cs:12716-12733): a tag on the last row opens a new row, not walked.
        rowChange: await readRowChangeTx(tx, scope),
        // chkRateUnFix is drawn for a UAE company only (TR_SALE.cs:13741-13744).
        rateUnfixOffered: await companyIsUaeTx(tx, scope),
        // The UpiType help and check (TR_SALE.cs:6965-6993): the types used before.
        upiTypes: await usedUpiTypesTx(tx, scope.tenantId),
        // C13: the counter party of a new bill, 00045 or WALKIN, whichever the company has.
        cashParty: (await findBuiltInAccountTx(tx, scope, 'WALKIN'))?.ac ?? null,
        // The deployment's edition (APP_EDITION), which gates the Lite walk of the hidden cells (issue #480 D2).
        edition: (app as any).editionPolicy?.code ?? null,
      })),
    );
  });
  // TR_SALE.cs:20008-20050, :20120-20520: the open lines of one approval, as Sales Invoice lines.
  app.get('/sales/approval-import', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    return run(reply, 200, () =>
      saleApprovalImport(prisma, scopeOf(req), {
        // Not year/book: those names are the session scope keys (businessScope.ts enforceRequestScope).
        year: String(q.aprYear ?? ''),
        book: String(q.aprBook ?? ''),
        vchNo: String(q.aprNo ?? ''),
        vchDate: String(q.vchDate ?? ''),
      }),
    );
  });
  // The import and the save in one request: createSale's transaction locks and closes every source line, so a
  // refusal leaves neither a sale nor a closed approval behind.
  app.post('/tour/:vchNo/bill', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const b = body(req);
    return run(reply, 201, async () => {
      const bill = await approvalSaleBill(prisma, saleInput(req, b), (req.params as any).vchNo, b);
      return createSale(prisma, bill.input, bill.lines);
    });
  });
  app.get('/sales/:vchNo', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    // Owner decision 2B: the linked URD purchases come back with the sale, in the purchase reopen view.
    // B393: with the Lock Date and the voucher's own USER_DELETE, as the delete route honours it.
    return run(reply, 200, () =>
      withVoucherDeleteFacts(prisma, scopeOf(req), (req.params as any).vchNo, () =>
        getSaleWithLinkedPurchases(
          prisma,
          scopeOf(req),
          (req.params as any).vchNo,
          purchaseViewCheck(sessionOf(req, scopeOf(req).lcCode)),
        ),
      ),
    );
  });
  app.put('/sales/:vchNo', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    const b = body(req);
    return run(reply, 200, async () => {
      // TR_SALE.cs:11827: dropping a saved line needs the delete right. The Hallmark Sale has no such check.
      const { canDelete } = await h.formCapabilities(req, 'Sales/Sales Invoice');
      const input = saleInput(req, b);
      input.entryRights = { canDeleteRows: canDelete || input.hallmarkForm === true };
      return editSale(
        prisma,
        input,
        b.lines ?? [],
        (req.params as any).vchNo,
        requiredVersion(b.expectedVersion),
        linkedHookOf(req, b, input),
      );
    });
  });
  app.delete('/sales/:vchNo', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    return run(reply, 200, async () =>
      deleteSale(prisma, {
        scope: scopeOf(req),
        vchNo: (req.params as any).vchNo,
        deleteUser: mainUserOf(req),
        expectedVersion: requiredVersion((req.query as any)?.expectedVersion),
      }),
    );
  });
}
