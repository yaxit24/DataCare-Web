import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import { editPaymentLines, editReceiptLines } from '../modules/finance/finance.js';
import { renderCheque } from '../modules/finance/chequePrint.js';
import {
  chequeVoucherHtml,
  chequeVoucherSlips,
  financeCopyRefusal,
  financeVoucherCopy,
} from '../modules/finance/cashBankCheque.js';
import { financeVoucherData, financeVoucherHtml } from '../modules/finance/financeVoucher.js';
import { cashBankBillHtml } from '../modules/documents/cashBankBill.js';
import { joinDocumentCopies, requestedCopies } from '../modules/documents/documentCopies.js';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import { sentVersion } from '../modules/vouchers/version.js';
import { cashBankF1List } from '../modules/finance/cashBankList.js';
import { cashBankEntryState } from '../modules/finance/cashBankEntryState.js';
import type { VoucherDocumentScope } from '../modules/documents/voucherDocument.js';

/**
 * TR_CASH grid routes (WP-V1): the edit of a whole grid voucher (Save in edit mode rewrites the grid,
 * TR_CASH.cs:2995-3069), the cheque print (btnChqPrint, :3641-3697), and what a blank form opens with: the clock and the
 * book balance (CLEAR_DATA, :2605-2738; WP-V1F round 2).
 */
export function registerCashBankGridRoutes(
  app: FastifyInstance,
  h: Pick<
    CrmRouteHelpers,
    'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'mainUserOf' | 'dataTypeOf'
  > & {
    documentScope: (req: FastifyRequest, reply: FastifyReply) => VoucherDocumentScope | null;
  },
): void {
  const { prisma, guard, scopeOf, run, body, mainUserOf, dataTypeOf, documentScope } = h;
  const auth = h.auth as any;
  // The grid of an edit: the same header boxes and lines the create takes (POST .../multi).
  const gridInput = (req: FastifyRequest) => {
    const b = body(req);
    return {
      scope: scopeOf(req),
      mode: b.mode,
      bankAc: b.bankAc,
      chqNo: b.chqNo,
      vchDate: b.vchDate,
      kasarAc: b.kasarAc,
      empCode: b.empCode,
      mainUser: mainUserOf(req),
      chqPrintName: b.chqPrintName,
      bankName: b.bankName,
      expectedVersion: sentVersion(req.body, req.query),
      own: b.own,
      lines: b.lines, // a missing list is refused, not taken for an emptied grid (gridLines.ts)
    };
  };
  // B107: the F1 voucher help of TR_CASH, one line per CASH_DATA row (TR_CASH.cs:3406-3434).
  const f1List = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => cashBankF1List(prisma, scopeOf(req)));
  };
  app.get('/receipts/list', auth, f1List);
  app.get('/payments/list', auth, f1List);
  // U202, U204: the Time box and the book balance label CLEAR_DATA fills when the form opens and after every save, Delete
  // and New (TR_CASH.cs:2605-2738), for the book named by `?coBook=`. A create sends the clock back as `vchTime`.
  const entryState = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () =>
      cashBankEntryState(prisma, {
        ...scopeOf(req),
        dataType: dataTypeOf(req),
        user: mainUserOf(req),
      }),
    );
  };
  app.get('/receipts/entry-state', auth, entryState);
  app.get('/payments/entry-state', auth, entryState);
  app.put('/receipts/multi/:vchNo', auth, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      editReceiptLines(prisma, gridInput(req), (req.params as any).vchNo),
    );
  });
  app.put('/payments/multi/:vchNo', auth, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      editPaymentLines(prisma, gridInput(req), (req.params as any).vchNo),
    );
  });
  // BtnPrint_Click (TR_CASH.cs:3251-3356): the voucher's CASH_DATA rows as CashBankBill, one receipt per row (B134); each
  // copy asked for is the whole report again with its caption, printed as one document.
  const voucherPrint =
    (kind: 'receipt' | 'payment') => async (req: FastifyRequest, reply: FastifyReply) => {
      const q = (req.query as any) || {};
      const copies = requestedCopies(q, financeVoucherCopy);
      if (!copies) return reply.code(400).send(financeCopyRefusal);
      const scope = documentScope(req, reply);
      if (!scope) return reply;
      const data = await financeVoucherData(prisma, kind, scope);
      if (!data) return reply.code(404).send({ error: 'voucher-not-found' });
      const one = (copy?: string) =>
        data.cashBank
          ? cashBankBillHtml(data.cashBank.rows, { ...data.cashBank, company: data.company, copy })
          : financeVoucherHtml(kind, data.header, data.lines, {
              company: data.company,
              party: data.party,
              copy,
            });
      return sendVoucherDocument(reply, joinDocumentCopies(copies.map(one)), {
        format: q.format,
        filename: `${kind}-${q.vchNo ?? ''}`,
      });
    };
  app.get('/finance/receipt-voucher', auth, voucherPrint('receipt'));
  app.get('/finance/payment-voucher', auth, voucherPrint('payment'));
  app.get('/finance/cheque-print', auth, async (req, reply) => {
    const qy = (req.query as any) || {};
    const autoPrint = qy.autoPrint === 'true' || qy.autoPrint === '1';
    // A saved voucher (G21): one cheque per CASH_DATA row, from the stored cells.
    if (qy.coBook != null || qy.vchNo != null) {
      const scope = documentScope(req, reply);
      if (!scope) return reply;
      const slips = await chequeVoucherSlips(prisma, scope);
      if (!slips) return reply.code(404).send({ error: 'voucher-not-found' });
      return reply.type('text/html').send(chequeVoucherHtml(slips, autoPrint));
    }
    return reply.type('text/html').send(
      renderCheque({
        payee: String(qy.payee ?? ''),
        amount: Number(qy.amount ?? 0),
        date: qy.date,
        chqNo: qy.chqNo,
        acPayee: qy.acPayee === 'true' || qy.acPayee === '1',
        autoPrint,
      }),
    );
  });
}
