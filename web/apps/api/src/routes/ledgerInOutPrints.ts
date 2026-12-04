import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AccountLedgerValidationError,
  AccountNotFoundError,
} from '../modules/reports/accountLedgerShared.js';
import { parseFinePrintQuery } from '../modules/reports/ledgerFinePrints.js';
import { ledgerInOut, type InOutKind } from '../modules/reports/ledgerInOut.js';
import { inOutSheet } from '../modules/reports/ledgerInOutPdf.js';
import { inOutPrintHtml } from '../modules/reports/ledgerInOutPrint.js';
import { PlaywrightPdfRenderer, pdfRenderFailure, renderToPdf } from '../modules/reports/render.js';
import { renderXlsx } from '../modules/reports/xlsx.js';
import type { AccountLedgerRouteHelpers } from './accountLedger.js';

/**
 * Ledger Report In Out / Ac Sale and Ac Purc prints (WP-R1I, RP_LEDR BtnJmaUdhar and btnPurcRpt), read-only:
 *   GET /reports/account-ledger/in-out    (LedrInOut, or AcSaleWhRpt for a Wh Sales company)
 *   GET /reports/account-ledger/ac-purc   (AcPurcRpt, or AcPurcWhRpt for a Wh Sales company)
 * each with /export.pdf and /export.xlsx. In Out needs the print right (RP_LEDR.cs:9073); Ac Purc has no such check
 * on the desktop (RP_LEDR.cs:10481), so its exports need the view right only.
 */
export function registerLedgerInOutRoutes(
  app: FastifyInstance,
  h: AccountLedgerRouteHelpers,
): void {
  const { prisma, auth, readScope, pdfRenderer } = h;
  // Ac Purc adds PR_DATA.AC_CODE only when the account box is not empty (RP_LEDR.cs:10527): a blank one prints every party.
  const parseQuery = (kind: InOutKind, q: Record<string, unknown>) => {
    const blank = kind === 'ac-purc' && String(q.acCode ?? '').trim() === '';
    const parsed = parseFinePrintQuery('jama-udhar', blank ? { ...q, acCode: '*' } : q);
    return blank ? { ...parsed, acCode: '' } : parsed;
  };
  const resolve = (kind: InOutKind, req: FastifyRequest) =>
    ledgerInOut(
      prisma,
      readScope(req),
      kind,
      parseQuery(kind, (req.query ?? {}) as Record<string, unknown>),
    );
  const fail = (reply: FastifyReply, error: unknown): boolean => {
    if (error instanceof AccountLedgerValidationError) {
      void reply.code(400).send({ error: 'invalid-request', message: error.message });
      return true;
    }
    if (error instanceof AccountNotFoundError) {
      void reply.code(404).send({ error: 'account-not-found', acCode: error.acCode });
      return true;
    }
    return false;
  };
  const wrap =
    (
      kind: InOutKind,
      send: (
        req: FastifyRequest,
        reply: FastifyReply,
        r: Awaited<ReturnType<typeof resolve>>,
      ) => unknown,
    ) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        return await send(req, reply, await resolve(kind, req));
      } catch (error) {
        if (fail(reply, error)) return reply;
        throw error;
      }
    };
  const data = (kind: InOutKind) => wrap(kind, (_req, reply, r) => reply.send(r));
  const pdf = (kind: InOutKind) =>
    wrap(kind, async (req, reply, r) => {
      // The page is the Crystal layout (ledgerInOutPrint.ts); format=html returns it unrendered.
      const html = inOutPrintHtml(r);
      if ((req.query as Record<string, unknown> | undefined)?.format === 'html')
        return reply.type('text/html; charset=utf-8').send(html);
      let pdf: Buffer;
      try {
        pdf = await renderToPdf(
          html,
          pdfRenderer ?? new PlaywrightPdfRenderer({ preferCSSPageSize: true }),
        );
      } catch (error) {
        const failure = pdfRenderFailure(error);
        if (failure.retryAfter) reply.header('Retry-After', String(failure.retryAfter));
        return reply.code(failure.status).send(failure.body);
      }
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `inline; filename="account-ledger-${kind}.pdf"`)
        .send(pdf);
    });
  const xlsx = (kind: InOutKind) =>
    wrap(kind, async (_req, reply, r) => {
      const out = await renderXlsx([inOutSheet(r)], `account-ledger-${kind}`);
      return reply
        .header('content-type', out.contentType)
        .header('content-disposition', `attachment; filename="${out.fileName}"`)
        .send(out.buffer);
    });
  app.get('/reports/account-ledger/in-out', auth as any, data('in-out'));
  app.get('/reports/account-ledger/in-out/export.pdf', auth as any, pdf('in-out'));
  app.get('/reports/account-ledger/in-out/export.xlsx', auth as any, xlsx('in-out'));
  app.get('/reports/account-ledger/ac-purc', auth as any, data('ac-purc'));
  app.get('/reports/account-ledger/ac-purc/export.pdf', auth as any, pdf('ac-purc'));
  app.get('/reports/account-ledger/ac-purc/export.xlsx', auth as any, xlsx('ac-purc'));
}
