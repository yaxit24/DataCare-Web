import { joinDocumentCopies } from '../modules/documents/documentCopies.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  orderReport,
  RpAllRequestError,
  salesReport,
  salesReportBooks,
  type ApprovalResult,
  type RpAllResult,
} from '../modules/reports/rpAll/index.js';
import { exportCsv, exportTable, exportXlsxColumns } from '../modules/reports/rpAll/exportRows.js';
import { rpAllPrintPage } from '../modules/reports/rpAll/printHtml.js';
import { pdfRenderFailure, PlaywrightPdfRenderer, renderToPdf } from '../modules/reports/render.js';
import type { PdfRenderer } from '../modules/reports/render.js';
import { renderXlsx } from '../modules/reports/xlsx.js';

/**
 * Report → Sales Report: the desktop RP_ALL form in its "Sales Report" caption (MDI_FORM.cs:8901-8910,
 * RP_ALL.cs:6676-6698), served by the shared RP_ALL engine (modules/reports/rpAll).
 *
 *   GET /reports/sales-report              mode=report|register|item|group|employee|with-order,
 *                                          returns=yes|no, orderOnly=yes|no, fromDate, toDate, selectors
 *   GET /reports/sales-report/books        the Select Book panel's list (RP_ALL.cs:11421 BookMast)
 *   GET /reports/sales-report/export.csv   the same dataset, every row, as CSV  (Print right)
 *   GET /reports/sales-report/export.xlsx  the same dataset as Excel             (Print right)
 *   GET /reports/sales-report/export.pdf   the same dataset as PDF               (Print right, G54)
 *   GET /reports/sales-report/bills.html   every bill of a bill button as one document (Print right, RSL-056)
 *   GET /reports/approval-report/export.pdf  the Approval Rpt caption's print; its screen and files are in txn.ts
 *   GET /reports/order-report[/export.csv|.xlsx|.pdf]  the Order Report caption, the same way
 *
 * Company, location and year come from the session; the query may only narrow them (filters.ts). Rights are
 * the "Sales Report" caption's (routePolicy.ts → formCatalog alias), refused by the API, not only hidden.
 */
export interface RpAllRouteHelpers {
  prisma: any;
  auth: { preHandler: unknown };
  guard: (
    req: FastifyRequest,
    reply: FastifyReply,
    action: 'view' | 'create' | 'update' | 'delete' | 'print',
  ) => boolean;
  readScope: (req: FastifyRequest) => {
    tenantId: string;
    coCode: string;
    lcCode?: string;
    coYear?: string;
    fromDate?: string;
    toDate?: string;
    filters?: unknown;
    /** The session's data type (txn.ts readScope: `sess(req).dataType`). */
    dataType?: string;
  };
  /** Renders server-built report HTML to PDF (tests inject a fake). */
  pdfRenderer?: PdfRenderer;
}

export function registerRpAllReportRoutes(
  app: FastifyInstance,
  h: RpAllRouteHelpers & { approval: (req: FastifyRequest) => Promise<ApprovalResult> },
): void {
  const { prisma, auth, guard, readScope } = h;

  const scope = (req: FastifyRequest) => {
    const s = readScope(req);
    return {
      tenantId: s.tenantId,
      coCode: s.coCode,
      lcCode: s.lcCode ?? '',
      coYear: s.coYear ?? '',
      // The server session's data type (B10); a query value never reaches here (rpAll/dataType.ts).
      dataType: s.dataType,
    };
  };
  const build = (branch: 'sales' | 'order', req: FastifyRequest): Promise<RpAllResult> => {
    const query = (req.query ?? {}) as Record<string, unknown>;
    return branch === 'order'
      ? orderReport(prisma, scope(req), query)
      : salesReport(prisma, scope(req), query);
  };
  const fail = (reply: FastifyReply, error: unknown): boolean => {
    if (error instanceof RpAllRequestError) {
      void reply
        .code(error.statusCode)
        .send({ error: error.code, message: error.message, ...error.details });
      return true;
    }
    return false;
  };
  const fileName = (r: RpAllResult) =>
    `${r.branch}-report-${r.mode}${r.variant === 'return' ? '-return' : ''}-${r.filters.fromDate}-${r.filters.toDate}`;

  app.get('/reports/sales-report', auth as any, async (req, reply) => {
    try {
      return reply.send(await build('sales', req));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  // BookMast (RP_ALL.cs:11405-11458, called at :6699): the Select Book panel's own list — every book of the
  // session company+location, uncapped, distinct codes. The generic /lookup/books is not changed.
  app.get('/reports/sales-report/books', auth as any, async (req, reply) => {
    try {
      return reply.send(await salesReportBooks(prisma, scope(req)));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/sales-report/export.csv', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const result = await build('sales', req);
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${fileName(result)}.csv"`)
        .send(exportCsv(result));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/sales-report/export.xlsx', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const result = await build('sales', req);
      const table = exportTable(result);
      const out = await renderXlsx(
        [{ name: result.caption, columns: exportXlsxColumns(result), rows: table.lines }],
        fileName(result),
      );
      return reply
        .header('content-type', out.contentType)
        .header('content-disposition', `attachment; filename="${out.fileName}"`)
        .send(out.buffer);
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  /**
   * Sales Bill, Cash/Bank Bill and Wh Summ's bills print every chosen bill in one go (RP_ALL.cs:9049-9064, :9812-9827,
   * :11033-11048). Each bill is its own voucher print, asked for with the caller's session, so the voucher's own Print
   * right and layout hold; the pages are joined in the order of the list. One refused bill refuses the whole print.
   */
  app.get('/reports/sales-report/bills.html', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    let result: RpAllResult;
    try {
      result = await build('sales', req);
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
    if (!result.bills?.length) return reply.code(404).send({ error: 'no-bills' });
    const pages: string[] = [];
    for (const bill of result.bills) {
      const page = await app.inject({
        method: 'GET',
        url: bill.print,
        headers: { cookie: req.headers.cookie ?? '' },
      });
      if (page.statusCode !== 200)
        return reply.code(page.statusCode).type('application/json').send(page.body);
      if (!page.body.includes('<div class="page">'))
        throw new Error(`The print of ${bill.voucherKey} has no page to join.`);
      pages.push(page.body);
    }
    return reply.type('text/html; charset=utf-8').send(joinDocumentCopies(pages));
  });

  app.get('/reports/order-report', auth as any, async (req, reply) => {
    try {
      return reply.send(await build('order', req));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  /**
   * G54: the reports print as PDF from the same result as the screen, in the layout of the desktop's Crystal
   * preview (rpAll/printHtml.ts; RP_ALL.cs:7668-7677 Cr.Action = -1 / ShowReportPreview).
   */
  const pdf =
    <R extends RpAllResult | ApprovalResult>(
      run: (req: FastifyRequest) => Promise<R>,
      name: (result: R) => string,
    ) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      if (!guard(req, reply, 'print')) return;
      let result: R;
      try {
        result = await run(req);
      } catch (error) {
        if (fail(reply, error)) return reply;
        throw error;
      }
      const html = await rpAllPrintPage(prisma, scope(req), result);
      if ((req.query as Record<string, unknown>).format === 'html')
        return reply.type('text/html; charset=utf-8').send(html);
      let out: Buffer;
      try {
        const renderer = h.pdfRenderer ?? new PlaywrightPdfRenderer({ preferCSSPageSize: true });
        out = await renderToPdf(html, renderer);
      } catch (error) {
        const failure = pdfRenderFailure(error);
        if (failure.retryAfter) reply.header('Retry-After', String(failure.retryAfter));
        return reply.code(failure.status).send(failure.body);
      }
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `inline; filename="${name(result)}.pdf"`)
        .send(out);
    };
  app.get(
    '/reports/sales-report/export.pdf',
    auth as any,
    pdf((req) => build('sales', req), fileName),
  );
  app.get(
    '/reports/order-report/export.pdf',
    auth as any,
    pdf((req) => build('order', req), fileName),
  );
  app.get(
    '/reports/approval-report/export.pdf',
    auth as any,
    pdf(h.approval, () => 'approval-report'),
  );

  app.get('/reports/order-report/export.csv', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const result = await build('order', req);
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${fileName(result)}.csv"`)
        .send(exportCsv(result));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/order-report/export.xlsx', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const result = await build('order', req);
      const table = exportTable(result);
      const out = await renderXlsx(
        [{ name: result.caption, columns: exportXlsxColumns(result), rows: table.lines }],
        fileName(result),
      );
      return reply
        .header('content-type', out.contentType)
        .header('content-disposition', `attachment; filename="${out.fileName}"`)
        .send(out.buffer);
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });
}
