import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  accountLedgerReport,
  parseAccountLedgerQuery,
  AccountLedgerValidationError,
  AccountNotFoundError,
  type AccountLedgerResult,
} from '../modules/reports/accountLedgerReport.js';
import type { LedgerScope, SummaryRow } from '../modules/reports/accountLedgerShared.js';
import {
  acLedgerHtml,
  acLedgerPrint,
  acLedgerSheet,
  acSummLdrHtml,
  acSummLdrPrint,
  acSummLdrSheet,
  type AcLedgerResult,
  type AcSummLdrResult,
} from '../modules/reports/ledgerAcPrints.js';
import { mainAcSummHtml, mainAcSummPrint } from '../modules/reports/ledgerMainAcPrint.js';
import { parseFinePrintQuery } from '../modules/reports/ledgerFinePrints.js';
import {
  PlaywrightPdfRenderer,
  pdfRenderFailure,
  renderToPdf,
  type PdfRenderer,
} from '../modules/reports/render.js';
import { renderXlsx, type XlsxSheet } from '../modules/reports/xlsx.js';
import type { AccountLedgerRouteHelpers } from './accountLedger.js';

/**
 * The Ledger Report Print button's Crystal layouts (RP_LEDR BtnPrint_Click :6097-6380, G117), read-only, each with
 * /export.pdf (format=html returns the page unrendered) and /export.xlsx:
 *   GET /reports/account-ledger/ac-summ-ldr  the summary grid as AcSummLdr; takes the screen's query
 *   GET /reports/account-ledger/ac-ledger    a drill-down's Print answered No: AcLedger (acCode, fromDate, toDate)
 *   GET /reports/account-ledger/main-ac-summ a drill-down's Main button: the accounts of one Main Account (:11648-11718)
 * The desktop refuses the Print button without the print right ("You Have No Print Rights.....", :6101), so the
 * exports are print routes (routePolicy.ts).
 */

/** The summary rows of the screen's query, as the grid shows them. */
async function summaryFor(
  prisma: any,
  s: LedgerScope,
  query: Record<string, unknown>,
): Promise<{ rows: SummaryRow[]; toDate: string }> {
  const q = parseAccountLedgerQuery({ ...query, view: 'summary' });
  const result = await accountLedgerReport(prisma, s, q);
  return {
    rows: result.rows as SummaryRow[],
    // the title is the To box (RP_LEDR.cs:6175 mToDt.Text); the summary itself runs through today
    toDate: q.toDate ?? result.period.toDate ?? '',
  };
}

export async function resolveAcSummLdr(
  prisma: any,
  s: LedgerScope,
  query: Record<string, unknown>,
): Promise<AcSummLdrResult> {
  const { rows, toDate } = await summaryFor(prisma, s, query);
  return acSummLdrPrint(prisma, s, rows, toDate);
}

/**
 * The page the Print button gives for a screen result: AcSummLdr for the summary, AcLedger inside a drill-down
 * (detail or voucher summary). Any other view keeps the generic report page (null).
 */
export async function ledgerPrintHtml(
  prisma: any,
  s: LedgerScope,
  query: Record<string, unknown>,
  result: AccountLedgerResult,
): Promise<string | null> {
  if (result.view === 'summary') return acSummLdrHtml(await resolveAcSummLdr(prisma, s, query));
  if ((result.view === 'detail' || result.view === 'voucher-summary') && result.account) {
    const q = parseFinePrintQuery(
      'jama-udhar',
      {
        acCode: result.account.acCode,
        fromDate: result.period.fromDate ?? query.fromDate,
        toDate: result.period.toDate ?? query.toDate,
        dataType: query.dataType,
      },
      true,
    );
    return acLedgerHtml(await acLedgerPrint(prisma, s, q));
  }
  return null;
}

export async function sendPrintPdf(
  req: FastifyRequest,
  reply: FastifyReply,
  html: string,
  name: string,
  renderer?: PdfRenderer,
): Promise<unknown> {
  if ((req.query as Record<string, unknown> | undefined)?.format === 'html')
    return reply.type('text/html; charset=utf-8').send(html);
  let pdf: Buffer;
  try {
    pdf = await renderToPdf(
      html,
      renderer ?? new PlaywrightPdfRenderer({ preferCSSPageSize: true }),
    );
  } catch (error) {
    const failure = pdfRenderFailure(error);
    if (failure.retryAfter) reply.header('Retry-After', String(failure.retryAfter));
    return reply.code(failure.status).send(failure.body);
  }
  return reply
    .header('content-type', 'application/pdf')
    .header('content-disposition', `inline; filename="${name}.pdf"`)
    .send(pdf);
}

export function registerLedgerAcPrintRoutes(
  app: FastifyInstance,
  h: AccountLedgerRouteHelpers,
): void {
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
  const toXlsx = async (reply: FastifyReply, sheet: XlsxSheet, name: string) => {
    const out = await renderXlsx([sheet], name);
    return reply
      .header('content-type', out.contentType)
      .header('content-disposition', `attachment; filename="${out.fileName}"`)
      .send(out.buffer);
  };
  const family = <T>(
    base: string,
    resolve: (req: FastifyRequest) => Promise<T>,
    html: (r: T) => string,
    sheet: (r: T) => XlsxSheet,
  ) => {
    const wrap =
      (send: (req: FastifyRequest, reply: FastifyReply, r: T) => unknown) =>
      async (req: FastifyRequest, reply: FastifyReply) => {
        try {
          return await send(req, reply, await resolve(req));
        } catch (error) {
          if (fail(reply, error)) return reply;
          throw error;
        }
      };
    const name = `account-ledger-${base}`;
    return {
      data: wrap((_q, reply, r) => reply.send(r)),
      pdf: wrap((req, reply, r) => sendPrintPdf(req, reply, html(r), name, h.pdfRenderer)),
      xlsx: wrap((_q, reply, r) => toXlsx(reply, sheet(r), name)),
    };
  };
  const summ = family<AcSummLdrResult>(
    'ac-summ-ldr',
    (req) => resolveAcSummLdr(prisma, readScope(req), (req.query ?? {}) as Record<string, unknown>),
    acSummLdrHtml,
    acSummLdrSheet,
  );
  const ledger = family<AcLedgerResult>(
    'ac-ledger',
    (req) =>
      acLedgerPrint(
        prisma,
        readScope(req),
        parseFinePrintQuery('jama-udhar', (req.query ?? {}) as Record<string, unknown>, true),
      ),
    acLedgerHtml,
    acLedgerSheet,
  );
  // Main asks no print right on the desktop (BtnCancel_Click, :11648): a View route.
  app.get('/reports/account-ledger/main-ac-summ/export.pdf', auth as any, async (req, reply) => {
    try {
      const query = { ...((req.query ?? {}) as Record<string, unknown>), view: 'detail' };
      const r = await mainAcSummPrint(prisma, readScope(req), parseAccountLedgerQuery(query));
      return await sendPrintPdf(req, reply, mainAcSummHtml(r), 'main-ac-summ', h.pdfRenderer);
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });
  app.get('/reports/account-ledger/ac-summ-ldr', auth as any, summ.data);
  app.get('/reports/account-ledger/ac-summ-ldr/export.pdf', auth as any, summ.pdf);
  app.get('/reports/account-ledger/ac-summ-ldr/export.xlsx', auth as any, summ.xlsx);
  app.get('/reports/account-ledger/ac-ledger', auth as any, ledger.data);
  app.get('/reports/account-ledger/ac-ledger/export.pdf', auth as any, ledger.pdf);
  app.get('/reports/account-ledger/ac-ledger/export.xlsx', auth as any, ledger.xlsx);
}
