import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AccountLedgerValidationError,
  AccountNotFoundError,
} from '../modules/reports/accountLedgerShared.js';
import { parseFinePrintQuery } from '../modules/reports/ledgerFinePrints.js';
import { ledgerSumm, type SummKind, type SummResult } from '../modules/reports/ledgerSumm.js';
import { summPrintHtml } from '../modules/reports/ledgerSummPrint.js';
import { summSheet, withWtSheet } from '../modules/reports/ledgerSummPdf.js';
import { ledgerWithWt, withWtHtml, type WithWtResult } from '../modules/reports/ledgerWithWt.js';
import { PlaywrightPdfRenderer, pdfRenderFailure, renderToPdf } from '../modules/reports/render.js';
import { renderXlsx } from '../modules/reports/xlsx.js';
import type { AccountLedgerRouteHelpers } from './accountLedger.js';

/**
 * Ledger Report voucher-wise Gold and Silver summaries and the Print "Hz Repor With Gold and Silver" report (WP-R1J),
 * read-only, each with /export.pdf and /export.xlsx; the page is the Crystal layout (ledgerSummPrint.ts):
 *   GET /reports/account-ledger/gold-summ     Gold_Summ   RP_LEDR.cs:8437  (JmUdFineHzSummVch / JmUdFineHzSumm)
 *   GET /reports/account-ledger/silver-summ   Silver_Summ RP_LEDR.cs:8659  (JmUdFineSlSum / JmUdFineSlHz)
 *   GET /reports/account-ledger/with-wt       BtnPrint    RP_LEDR.cs:6226  (AcWithWtSumm / AcWithWtGold)
 * The Yes/No question is the `hz` query value (Y = Yes); `vchSumm=Y` is the ticked "Vch Summ" box.
 */
export function registerLedgerSummRoutes(app: FastifyInstance, h: AccountLedgerRouteHelpers): void {
  const { prisma, auth, readScope } = h;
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
  const toPdf = async (req: FastifyRequest, reply: FastifyReply, html: string, name: string) => {
    if ((req.query as Record<string, unknown> | undefined)?.format === 'html')
      return reply.type('text/html; charset=utf-8').send(html);
    let pdf: Buffer;
    try {
      pdf = await renderToPdf(html, new PlaywrightPdfRenderer({ preferCSSPageSize: true }));
    } catch (error) {
      const failure = pdfRenderFailure(error);
      if (failure.retryAfter) reply.header('Retry-After', String(failure.retryAfter));
      return reply.code(failure.status).send(failure.body);
    }
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `inline; filename="${name}.pdf"`)
      .send(pdf);
  };
  const toXlsx = async (
    reply: FastifyReply,
    sheet: Parameters<typeof renderXlsx>[0][number],
    name: string,
  ) => {
    const out = await renderXlsx([sheet], name);
    return reply
      .header('content-type', out.contentType)
      .header('content-disposition', `attachment; filename="${out.fileName}"`)
      .send(out.buffer);
  };

  const summ = (kind: SummKind) => {
    const resolve = (req: FastifyRequest): Promise<SummResult> => {
      const query = (req.query ?? {}) as Record<string, unknown>;
      const q = parseFinePrintQuery(kind === 'gold' ? 'gold-fine' : 'silver-fine', query);
      return ledgerSumm(prisma, readScope(req), kind, q, q.hz);
    };
    const wrap =
      (send: (req: FastifyRequest, reply: FastifyReply, r: SummResult) => unknown) =>
      async (req: FastifyRequest, reply: FastifyReply) => {
        try {
          return await send(req, reply, await resolve(req));
        } catch (error) {
          if (fail(reply, error)) return reply;
          throw error;
        }
      };
    return {
      data: wrap((_q, reply, r) => reply.send(r)),
      pdf: wrap((req, reply, r) =>
        toPdf(req, reply, summPrintHtml(r), `account-ledger-${kind}-summ`),
      ),
      xlsx: wrap((_q, reply, r) => toXlsx(reply, summSheet(r), `account-ledger-${kind}-summ`)),
    };
  };
  const gold = summ('gold');
  const silver = summ('silver');
  app.get('/reports/account-ledger/gold-summ', auth as any, gold.data);
  app.get('/reports/account-ledger/gold-summ/export.pdf', auth as any, gold.pdf);
  app.get('/reports/account-ledger/gold-summ/export.xlsx', auth as any, gold.xlsx);
  app.get('/reports/account-ledger/silver-summ', auth as any, silver.data);
  app.get('/reports/account-ledger/silver-summ/export.pdf', auth as any, silver.pdf);
  app.get('/reports/account-ledger/silver-summ/export.xlsx', auth as any, silver.xlsx);

  const withWt = (req: FastifyRequest): Promise<WithWtResult> => {
    const query = (req.query ?? {}) as Record<string, unknown>;
    const q = parseFinePrintQuery('jama-udhar', query);
    return ledgerWithWt(
      prisma,
      readScope(req),
      q,
      ['Y', 'y', '1', 'true'].includes(String(query.vchSumm ?? '')),
    );
  };
  const wrapWt =
    (send: (req: FastifyRequest, reply: FastifyReply, r: WithWtResult) => unknown) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        return await send(req, reply, await withWt(req));
      } catch (error) {
        if (fail(reply, error)) return reply;
        throw error;
      }
    };
  app.get(
    '/reports/account-ledger/with-wt',
    auth as any,
    wrapWt((_q, reply, r) => reply.send(r)),
  );
  app.get(
    '/reports/account-ledger/with-wt/export.pdf',
    auth as any,
    wrapWt((req, reply, r) => toPdf(req, reply, withWtHtml(r), 'account-ledger-with-wt')),
  );
  app.get(
    '/reports/account-ledger/with-wt/export.xlsx',
    auth as any,
    wrapWt((_q, reply, r) => toXlsx(reply, withWtSheet(r), 'account-ledger-with-wt')),
  );
}
