import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import { editPaymentLines, editReceiptLines } from '../modules/finance/finance.js';
import { renderCheque } from '../modules/finance/chequePrint.js';
import { chequeVoucherHtml, chequeVoucherSlips } from '../modules/finance/cashBankCheque.js';
import { cashBankF1List } from '../modules/finance/cashBankList.js';
import type { VoucherDocumentScope } from '../modules/documents/voucherDocument.js';

/**
 * TR_CASH grid routes (WP-V1): the edit of a whole grid voucher (Save in edit mode rewrites the grid,
 * TR_CASH.cs:2995-3069) and the cheque print (btnChqPrint, :3641-3697).
 */
export function registerCashBankGridRoutes(
  app: FastifyInstance,
  h: Pick<
    CrmRouteHelpers,
    'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'mainUserOf'
  > & {
    documentScope: (req: FastifyRequest, reply: FastifyReply) => VoucherDocumentScope | null;
  },
): void {
  const { prisma, guard, scopeOf, run, body, mainUserOf, documentScope } = h;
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
      lines: b.lines ?? [],
    };
  };
  // B107: the F1 voucher help of TR_CASH, one line per CASH_DATA row (TR_CASH.cs:3406-3434).
  const f1List = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => cashBankF1List(prisma, scopeOf(req)));
  };
  app.get('/receipts/list', auth, f1List);
  app.get('/payments/list', auth, f1List);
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
