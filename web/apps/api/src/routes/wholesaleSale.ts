import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { formatVoucherNo, type VoucherScope } from '../modules/vouchers/numbering.js';
import { resolvePrintScope, sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import { getRateCut, getWholesaleSale } from '../modules/sales/rateCut.js';
import { rateCutBillHtml, wholesaleBillSummHtml } from '../modules/sales/wholesaleBillLayouts.js';
import {
  wholesaleSaleBillHtml,
  type WholesaleBillBand,
} from '../modules/sales/wholesaleSaleBill.js';
import { wholesaleBalancesTx } from '../modules/sales/wholesaleBalances.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { addPrintFile, setSalePrintDefault } from '../modules/sales/salePrintChoice.js';
import { billPictures } from '../modules/sales/wholesaleBillPictures.js';
import { joinDocumentCopies } from '../modules/documents/documentCopies.js';
import {
  WH_INVOICE_TYPES,
  chooseWholesaleTemplate,
  wholesalePrintFiles,
} from '../modules/sales/wholesalePrintChoice.js';
import {
  printedCompany,
  wholesaleHuidHtml,
  wholesaleImageHtml,
} from '../modules/sales/wholesaleExtraPrints.js';
import {
  registerWholesaleLinkRoutes,
  type WholesaleLinkRouteHelpers,
} from './wholesaleSaleLinks.js';

/**
 * Wh Sales print (desktop BtnPrint_Click, TR_WH_SALE.cs:13654-13800): the print right, then WhSalesBill for a WH SALES
 * book. Kept out of `txn.ts`, whose size ceiling only tightens.
 */
export interface WholesaleSaleRouteHelpers extends WholesaleLinkRouteHelpers {
  readScope: (req: FastifyRequest) => VoucherScope & { dataType?: string };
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

export function registerWholesaleSaleRoutes(
  app: FastifyInstance,
  helpers: WholesaleSaleRouteHelpers,
): void {
  const { prisma, auth, guard, readScope, standardDocumentCopy, scopeOf, run, body } = helpers;
  registerWholesaleLinkRoutes(app, helpers);
  // G14: the book's PRINT_MAST files with the default selected and DUP_PRINT (PrintVchSet, TR_WH_SALE.cs:11929-11990),
  // and "Set" (BtnTagSet_Click, :17401-17410).
  // WP-W1 (G14): Rate Cut is TR_WH_SALE on a RATE CUT book (MDI_FORM.cs:8112-8118), so the same file list, Set and
  // print under its own right; its default file is RateCutItmBill (:11975-11984).
  const printFiles = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => wholesalePrintFiles(prisma, scopeOf(req)));
  };
  const printDefault = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      setSalePrintDefault(prisma, scopeOf(req), String(body(req).file ?? '')),
    );
  };
  // F1 in the box a double click on the form opens (tNewPrint_KeyDown, :17308-17332; WHS-055).
  const printNew = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () => addPrintFile(prisma, scopeOf(req), String(body(req).file ?? '')));
  };
  app.post('/wholesale-sales/print-files', auth, printNew);
  app.post('/rate-cut/print-files', auth, printNew);
  app.get('/wholesale-sales/print-files', auth, printFiles);
  app.post('/wholesale-sales/print-files/default', auth, printDefault);
  app.get('/rate-cut/print-files', auth, printFiles);
  app.post('/rate-cut/print-files/default', auth, printDefault);
  const printVoucher =
    (load: typeof getWholesaleSale, label: 'wholesale-sale' | 'rate-cut') =>
    async (req: FastifyRequest, reply: FastifyReply) => {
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
        // getWholesaleSale / getRateCut refuse a book of the other family (assertRateCutBookGuard).
        voucher = await load(prisma, scope, voucherNo);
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
        // OpAmt / ClAmt and the gold and silver lines: the ledger before, and up to, the voucher's own time.
        const balances = await wholesaleBalancesTx(
          tx,
          { ...scope, dataType: readScope(req).dataType },
          voucherNo,
          String(voucher.acCode ?? ''),
        );
        // WhSalesBillSumm groups by ITEM_MAST.IT_TYPE.
        const codes = [...(voucher.lines ?? []), ...(voucher.receivedLines ?? [])].map((l: any) =>
          String(l.itCode ?? ''),
        );
        const items: Array<{ IT_CODE: string; IT_TYPE: string | null }> = codes.length
          ? await tx.$queryRawUnsafe(
              `SELECT "IT_CODE","IT_TYPE" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=ANY($3::text[])`,
              scope.tenantId,
              scope.coCode,
              codes,
            )
          : [];
        const itemTypes = Object.fromEntries(
          items.map((i) => [i.IT_CODE, String(i.IT_TYPE ?? '')]),
        );
        return {
          band,
          company,
          party,
          balances,
          itemTypes,
          bookName: String(book?.BOOK_NAME ?? ''),
        };
      });
      if (!context.band)
        return reply
          .code(404)
          .send({ error: `${label}-not-found`, message: `voucher not found: ${voucherNo}` });
      // A voucher with no issue or receive line prints RateCutBill whatever the file (TR_WH_SALE.cs:13782-13786).
      const noLines = !(voucher.lines ?? []).length && !(voucher.receivedLines ?? []).length;
      const chosen = noLines
        ? { file: 'RateCutBill', template: 'rate-cut-bill', isDefault: false }
        : choice;
      reply.header(
        'X-Print-Template',
        `${chosen.template}; file=${chosen.file}${chosen.isDefault ? '; default' : ''}`,
      );
      const band = context.band;
      const layout = {
        company: context.company,
        party: context.party,
        balances: context.balances,
        bookName: context.bookName,
        itemTypes: context.itemTypes,
      };
      const bill = (invoiceType?: string) =>
        chosen.template === 'rate-cut-bill'
          ? rateCutBillHtml(voucher, band, { ...layout, invoiceType })
          : chosen.template === 'wh-sales-bill-summ'
            ? wholesaleBillSummHtml(voucher, layout)
            : wholesaleSaleBillHtml(voucher, band, { ...layout, invoiceType, file: chosen.file });
      const captions = copies.length ? copies.map((copy) => WH_INVOICE_TYPES[copy]) : [undefined];
      // The HuId Prn box, and the Itm Img box of a company with WH_BILL_IMG = Y (:11830-11833), print their own layout in
      // place of the bill; with both ticked the picture print follows the HuId print (:13730-13737, :13808-13815).
      const pictures =
        q.pictures === '1'
          ? await billPictures(prisma, scope, [
              ...(voucher.lines ?? []),
              ...(voucher.receivedLines ?? []),
            ])
          : null;
      const huid = q.huid === '1';
      const documents: string[] = [];
      if (huid) {
        const company = await printedCompany(prisma, scope, context.company);
        documents.push(
          ...captions.map((invoiceType) =>
            wholesaleHuidHtml(voucher, { ...layout, company, invoiceType }),
          ),
        );
      }
      if (pictures) documents.push(wholesaleImageHtml(voucher, pictures, layout));
      if (!documents.length) documents.push(...captions.map((caption) => bill(caption)));
      if (huid || pictures)
        reply.header(
          'X-Print-Template',
          [huid && 'WhHuidPrint', pictures && 'WhSalesImage'].filter(Boolean).join('+'),
        );
      return sendVoucherDocument(reply, joinDocumentCopies(documents), {
        format: q.format,
        filename: `${label}-${voucherNo}`,
      });
    };
  app.get('/wholesale-sales/:vchNo/print', auth, printVoucher(getWholesaleSale, 'wholesale-sale'));
  app.get('/rate-cut/:vchNo/print', auth, printVoucher(getRateCut, 'rate-cut'));
}
