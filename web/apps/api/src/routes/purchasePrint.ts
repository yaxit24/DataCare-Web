import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import { getPurchase } from '../modules/purchase/purchase.js';
import { purchasePrintData, purchasePrintHtml } from '../modules/purchase/purchasePrint.js';
import { joinDocumentCopies } from '../modules/documents/documentCopies.js';
import {
  documentRefusal,
  sendVoucherDocument,
  resolvePrintScope,
} from '../modules/documents/voucherPrint.js';
import type { VoucherScope } from '../modules/vouchers/numbering.js';
import type { VoucherDocumentScope } from '../modules/documents/voucherDocument.js';

/**
 * G04 (WP-P1F): the Purchase Invoice print. TR_PURC.BtnPrint_Click picks PurcBillA4Gst on a T book and PurcBillA4
 * otherwise (TR_PURC.cs:13978-14062); `copies` (e.g. "OD") prints every ticked MS_PRINT copy in one document.
 * `GET /purchases/invoice` reads the voucher key from the query, `GET /purchases/:vchNo/print` from the path.
 */
export function registerPurchasePrintRoutes(
  app: FastifyInstance,
  h: Pick<CrmRouteHelpers, 'prisma' | 'auth' | 'guard'> & {
    readScope: (req: FastifyRequest) => VoucherScope;
    standardDocumentCopy: (raw: unknown, reply: FastifyReply) => string | null | undefined;
    documentScope: (req: FastifyRequest, reply: FastifyReply) => VoucherDocumentScope | null;
  },
): void {
  const { prisma, auth, guard, readScope, standardDocumentCopy, documentScope } = h;
  const purchaseDocument = async (
    req: FastifyRequest,
    reply: FastifyReply,
    scope: VoucherDocumentScope,
    filename: string,
  ) => {
    const q = req.query as any;
    const letters = String(q.copies ?? '')
      .trim()
      .toUpperCase()
      .split('')
      .filter(Boolean);
    const labels: Array<string | undefined> = [];
    if (letters.length) {
      for (const letter of letters) {
        const label = standardDocumentCopy(letter, reply);
        if (label === null) return reply;
        labels.push(label);
      }
    } else {
      const label = standardDocumentCopy(q.copy, reply);
      if (label === null) return reply;
      labels.push(label);
    }
    const data = await purchasePrintData(prisma, scope);
    if (!data) return reply.code(404).send({ error: 'bill-not-found' });
    reply.header('X-Print-Template', data.file);
    const html = joinDocumentCopies(labels.map((copy) => purchasePrintHtml(data, { copy })));
    return sendVoucherDocument(reply, html, { format: q.format, filename });
  };
  app.get('/purchases/invoice', auth as any, async (req, reply) => {
    const q = req.query as any;
    const scope = documentScope(req, reply);
    if (!scope) return reply;
    return purchaseDocument(req, reply, scope, `purchase-${q.vchNo ?? ''}`);
  });
  app.get('/purchases/:vchNo/print', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = resolvePrintScope(reply, readScope(req), (req.params as any).vchNo);
    if (!scope) return reply;
    if (await documentRefusal(reply, () => getPurchase(prisma, scope, scope.vchNo))) return reply;
    return purchaseDocument(req, reply, scope, `purchase-${scope.vchNo}`);
  });
}
