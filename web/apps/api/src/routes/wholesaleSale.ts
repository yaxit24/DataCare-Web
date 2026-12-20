import { notCarriedOpening } from '../modules/shared/carriedOpening.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { round } from '@datacare/core';
import { formatVoucherNo, type VoucherScope } from '../modules/vouchers/numbering.js';
import { resolvePrintScope, sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import { getWholesaleSale } from '../modules/sales/rateCut.js';
import {
  wholesaleSaleBillHtml,
  type WholesaleBalances,
  type WholesaleBillBand,
} from '../modules/sales/wholesaleSaleBill.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { setSalePrintDefault } from '../modules/sales/salePrintChoice.js';
import { joinDocumentCopies } from '../modules/documents/documentCopies.js';
import {
  WH_INVOICE_TYPES,
  chooseWholesaleTemplate,
  wholesalePrintFiles,
} from '../modules/sales/wholesalePrintChoice.js';
import {
  registerWholesaleLinkRoutes,
  type WholesaleLinkRouteHelpers,
} from './wholesaleSaleLinks.js';

/**
 * Wh Sales print (desktop BtnPrint_Click, TR_WH_SALE.cs:13654-13800): the print right, then WhSalesBill for a WH SALES
 * book. Kept out of `txn.ts`, whose size ceiling only tightens.
 */
export interface WholesaleSaleRouteHelpers extends WholesaleLinkRouteHelpers {
  readScope: (req: FastifyRequest) => VoucherScope;
  standardDocumentCopy: (raw: unknown, reply: FastifyReply) => string | null | undefined;
}

const BAND_COLUMNS = [
  'FINE_RATE',
  'CR_FINE',
  'DR_FINE',
  'KSR_FINE_CR',
  'KSR_FINE_DR',
  'TOT_FINE_CR',
  'TOT_FINE_DR',
  'CR_AMT',
  'DR_AMT',
  'PR_LBR_AMT',
  'SL_LBR_AMT',
  'PR_NET_AMT',
  'SL_NET_AMT',
  'PR_CASH_AMT',
  'SL_CASH_AMT',
  'PR_CARD_AMT',
  'SL_CARD_AMT',
  'PR_CHQ_AMT',
  'SL_CHQ_AMT',
  'PR_KASAR_AMT',
  'SL_KASAR_AMT',
  'PR_BILL_OS',
  'SL_BILL_OS',
] as const;

/** Money (Dr − Cr), gold and silver fine of a party, over the whole ledger or over one voucher's legs. */
const BALANCE_SQL = `SELECT coalesce(sum(coalesce("DR_AMT",0) - coalesce("CR_AMT",0)),0)::float8 AS amount,
    coalesce(sum(CASE WHEN "IT_TYPE"='G' THEN (CASE WHEN "SIGN"='-' THEN -1 ELSE 1 END)*coalesce("FINE_WT",0) ELSE 0 END),0)::float8 AS gold,
    coalesce(sum(CASE WHEN "IT_TYPE"='S' THEN (CASE WHEN "SIGN"='-' THEN -1 ELSE 1 END)*coalesce("FINE_WT",0) ELSE 0 END),0)::float8 AS silver
  FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 AND ${notCarriedOpening()}`;

export function registerWholesaleSaleRoutes(
  app: FastifyInstance,
  helpers: WholesaleSaleRouteHelpers,
): void {
  const { prisma, auth, guard, readScope, standardDocumentCopy, scopeOf, run, body } = helpers;
  registerWholesaleLinkRoutes(app, helpers);
  // G14: the book's PRINT_MAST files with the default selected and DUP_PRINT (PrintVchSet, TR_WH_SALE.cs:11929-11990),
  // and "Set" (BtnTagSet_Click, :17401-17410).
  app.get('/wholesale-sales/print-files', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => wholesalePrintFiles(prisma, scopeOf(req)));
  });
  app.post('/wholesale-sales/print-files/default', auth, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      setSalePrintDefault(prisma, scopeOf(req), String(body(req).file ?? '')),
    );
  });
  app.get('/wholesale-sales/:vchNo/print', auth, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const q = req.query as any;
    // The copy is checked as every voucher print does; the bill prints the Wh InVoiceType (TR_WH_SALE.cs:13824-13841).
    // G14: `copies` (e.g. "OD") prints every ticked MS_PRINT copy in one document.
    const copies = String(q.copies ?? q.copy ?? '')
      .trim()
      .toUpperCase()
      .split('');
    for (const copy of copies) if (standardDocumentCopy(copy, reply) === null) return reply;
    const choice = chooseWholesaleTemplate(q.file);
    let voucherNo: string;
    try {
      voucherNo = formatVoucherNo((req.params as any).vchNo);
    } catch (error) {
      return reply
        .code(400)
        .send({ error: 'invalid-voucher-number', message: (error as Error).message });
    }
    const scope = resolvePrintScope(reply, readScope(req), voucherNo);
    if (!scope) return reply;
    let voucher: any;
    try {
      // getWholesaleSale refuses a book that is not WH SALES (assertRateCutBookGuard).
      voucher = await getWholesaleSale(prisma, scope, voucherNo);
    } catch (error) {
      if (error instanceof Error && /ValidationError$/.test(error.name))
        return reply.code(/not found/.test(error.message) ? 404 : 400).send({
          error: error.name,
          message: error.message,
        });
      throw error;
    }
    const context = await withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
      const [band] = (await tx.$queryRawUnsafe(
        `SELECT ${BAND_COLUMNS.map((c) => `coalesce("${c}",0)::float8 AS "${c}"`).join(',')}
           FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
            AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      )) as WholesaleBillBand[];
      const [book] = await tx.$queryRawUnsafe(
        `SELECT "BOOK_NAME" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
          ORDER BY row_id LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coBook,
      );
      const [company] = await tx.$queryRawUnsafe(
        `SELECT * FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
      );
      const [party] = await tx.$queryRawUnsafe(
        `SELECT * FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
          ORDER BY ("LC_CODE"=$4) DESC,row_id LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        String(voucher.acCode ?? ''),
        scope.lcCode,
      );
      // @OpAmt / @ClAmt and the gold and silver lines: the party's ledger without and with this voucher's legs.
      const [closing] = await tx.$queryRawUnsafe(
        BALANCE_SQL,
        scope.tenantId,
        scope.coCode,
        String(voucher.acCode ?? ''),
      );
      const [own] = await tx.$queryRawUnsafe(
        `${BALANCE_SQL} AND "LC_CODE"=$4 AND "CO_YEAR"=$5 AND "CO_BOOK"=$6 AND "VCH_NO"=$7`,
        scope.tenantId,
        scope.coCode,
        String(voucher.acCode ?? ''),
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      );
      const r2 = (x: number) => round(x, 2);
      const r3 = (x: number) => round(x, 3);
      const balances: WholesaleBalances = {
        closing: { amount: r2(closing.amount), gold: r3(closing.gold), silver: r3(closing.silver) },
        opening: {
          amount: r2(closing.amount - own.amount),
          gold: r3(closing.gold - own.gold),
          silver: r3(closing.silver - own.silver),
        },
      };
      return { band, company, party, balances, bookName: String(book?.BOOK_NAME ?? '') };
    });
    if (!context.band)
      return reply
        .code(404)
        .send({ error: 'wholesale-sale-not-found', message: `voucher not found: ${voucherNo}` });
    reply.header(
      'X-Print-Template',
      `${choice.template}; file=${choice.file}${choice.isDefault ? '; default' : ''}`,
    );
    const band = context.band;
    const bill = (invoiceType?: string) =>
      wholesaleSaleBillHtml(voucher, band, {
        company: context.company,
        party: context.party,
        invoiceType,
        balances: context.balances,
        bookName: context.bookName,
        file: choice.file,
      });
    return sendVoucherDocument(
      reply,
      copies.length
        ? joinDocumentCopies(copies.map((copy) => bill(WH_INVOICE_TYPES[copy])))
        : bill(),
      { format: q.format, filename: `wholesale-sale-${voucherNo}` },
    );
  });
}
