import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  exportCsv,
  exportTable,
  stockDefaults,
  stockMovements,
  stockSummary,
  stockZoom,
  itemLedger,
  itemLedgerItems,
  StockReportError,
  type StockSession,
} from '../modules/reports/stockReport/index.js';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import { stockPrint, stockPrintHtml } from '../modules/reports/stockReport/print.js';
import {
  itemLedgerPrintHtml,
  itemLedgerSheet,
} from '../modules/reports/stockReport/itemLedgerPrint.js';
import {
  PlaywrightPdfRenderer,
  pdfRenderFailure,
  renderToPdf,
  type PdfRenderer,
} from '../modules/reports/render.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { renderXlsx } from '../modules/reports/xlsx.js';
import { authorizeForm, FormForbiddenError } from '../modules/rbac/authorization.js';

/**
 * Report -> Stock Report: the desktop RP_STOCK form (MDI_FORM.cs:8881-8890), on its own route.
 *
 *   GET /reports/stock-report/defaults    form defaults: From, To, Item Type, Gross Wise Weight (RP_STOCK.cs:3705-3647)
 *   GET /reports/stock-report             dimension=item|product|group|design|safe|counter|trading|size + filters
 *   GET /reports/stock-report/movements   the movements behind one summary cell (double click, RP_STOCK.cs:2816)
 *   GET /reports/stock-report/export.csv  the summary as shown, with the "Total :" row   (Print right)
 *   GET /reports/stock-report/export.xlsx the same as Excel                                (Print right)
 *   GET /reports/stock-report/export.pdf  the same as a printed document                   (Print right)
 *
 * Company, location and year come from the session; the query may only narrow them. The Tag Stock report
 * (RP_TAG) stays on /reports/tag-stock.
 */
export interface StockReportRouteHelpers {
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
  };
  /** The PDF renderer of the Crystal-layout prints (tests inject a capturing one). */
  pdfRenderer?: PdfRenderer;
  /** The shared PDF writer (the same one the other reports print through). */
  sendReportPdf?: (
    req: FastifyRequest,
    reply: FastifyReply,
    slug: string,
    form: string,
    result: unknown,
  ) => Promise<unknown>;
}

export function registerStockReportRoutes(app: FastifyInstance, h: StockReportRouteHelpers): void {
  const { prisma, auth, guard, readScope, pdfRenderer } = h;
  /** CO_NAME and @CoAdd1 (CO_ADD1 + ' ' + CO_ADD2 + ' ' + CO_CITY) of ItemLedger.xml. */
  const coAdd1 = (s: StockSession): Promise<{ name: string; address: string }> =>
    withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
      const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_CITY" AS city
           FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
        s.tenantId,
        s.coCode,
      );
      const r = rows[0] ?? {};
      const t = (v: unknown): string => String(v ?? '').trim();
      return { name: t(r.n), address: [t(r.a1), t(r.a2), t(r.city)].join(' ').trim() };
    });
  const session = (req: FastifyRequest): StockSession => {
    const s = readScope(req);
    return {
      tenantId: s.tenantId,
      coCode: s.coCode,
      lcCode: s.lcCode ?? '',
      coYear: s.coYear ?? '',
    };
  };
  const query = (req: FastifyRequest) => (req.query ?? {}) as Record<string, unknown>;
  const fail = (reply: FastifyReply, error: unknown): boolean => {
    if (error instanceof StockReportError) {
      void reply
        .code(error.statusCode)
        .send({ error: error.code, message: error.message, ...error.details });
      return true;
    }
    return false;
  };

  app.get('/reports/stock-report/defaults', auth as any, async (req, reply) => {
    return reply.send(await stockDefaults(prisma, session(req)));
  });

  app.get('/reports/stock-report', auth as any, async (req, reply) => {
    try {
      return reply.send(await stockSummary(prisma, session(req), query(req)));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/stock-report/movements', auth as any, async (req, reply) => {
    try {
      return reply.send(await stockMovements(prisma, session(req), query(req)));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  /** A double click on a movement row (RP_STOCK.cs:5218): which entry screen opens that voucher, or why none does. */
  app.get('/reports/stock-report/zoom', auth as any, async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, unknown>;
    const coBook = String(q.coBook ?? '').slice(0, 3);
    const vchNo = String(q.vchNo ?? '').slice(0, 10);
    const state = req as unknown as {
      principal?: any;
      session?: { tenantId: string; lcCode?: string };
    };
    const s = session(req);
    const canView = async (form: string): Promise<boolean> => {
      try {
        await authorizeForm(prisma, {
          tenantId: s.tenantId,
          coCode: s.coCode,
          lcCode: s.lcCode,
          principal: state.principal,
          form,
          action: 'read',
        } as any);
        return true;
      } catch (error) {
        if (error instanceof FormForbiddenError) return false;
        throw error;
      }
    };
    return reply.send(await stockZoom(prisma, s, coBook, vchNo, canView));
  });

  /**
   * Print (RP_STOCK.cs:4015-4246 BtnPrint_Click): the dimension's own template (GroupStkRpt / ProdStkRpt / ItemStkRpt /
   * TableStkGwtRpt / SafeStkSumm) read from MAIN_STOCK (stockReport/print.ts), as a PDF; `format=html` answers the page.
   */
  app.get('/reports/stock-report/export.pdf', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const { format, ...rest } = query(req);
      const doc = await stockPrint(prisma, session(req), rest);
      return sendVoucherDocument(reply, stockPrintHtml(doc), {
        format,
        filename: 'stock-report',
        preferCSSPageSize: true,
      });
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  /** The InOut picker's item list for an Item Type (RP_STOCK.cs:5879). */
  app.get('/reports/stock-report/item-ledger/items', auth as any, async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, unknown>;
    return reply.send(await itemLedgerItems(prisma, session(req), String(q.itemType ?? '')));
  });

  /**
   * The item ledger of the ticked items (RP_STOCK.cs:5946-5976), as data and as a PDF. The InOut button
   * (BtnDelete_Click :5855) and its Ok (btnOk_Click :5924) never read UserPrint, so View is the only right.
   */
  app.get('/reports/stock-report/item-ledger', auth as any, async (req, reply) => {
    try {
      return reply.send(await itemLedger(prisma, session(req), query(req)));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });
  // G120: the page is the Crystal ItemLedger layout (stockReport/itemLedgerPrint.ts); format=html answers it unrendered.
  app.get('/reports/stock-report/item-ledger.pdf', auth as any, async (req, reply) => {
    try {
      const { format, ...rest } = query(req);
      const s = session(req);
      const html = itemLedgerPrintHtml(await itemLedger(prisma, s, rest), await coAdd1(s));
      if (format === 'html') return reply.type('text/html; charset=utf-8').send(html);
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
        .header('content-disposition', 'inline; filename="stock-ledger.pdf"')
        .send(pdf);
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });
  app.get('/reports/stock-report/item-ledger.xlsx', auth as any, async (req, reply) => {
    try {
      const out = await renderXlsx(
        [itemLedgerSheet(await itemLedger(prisma, session(req), query(req)))],
        'stock-ledger',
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

  const fileName = (dimension: string, from: string, to: string) =>
    `stock-report-${dimension}-${from}-${to}`;

  app.get('/reports/stock-report/export.csv', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const result = await stockSummary(prisma, session(req), query(req));
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header(
          'content-disposition',
          `attachment; filename="${fileName(result.dimension, result.fromDate, result.toDate)}.csv"`,
        )
        .send(exportCsv(result));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/stock-report/export.xlsx', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      // U148: Excel with no report on screen (BtnSave_Click, NextDm RP_STOCK.cs:3232-3245): after the Print right the
      // desktop writes "Sheet 1 content" in A1 and then the headers and cells of an empty grid, i.e. nothing more.
      if ((req.query as Record<string, unknown> | undefined)?.blank === '1') {
        const out = await renderXlsx(
          [
            {
              name: 'Sheet1',
              columns: [{ header: 'Sheet 1 content', key: 'c0', type: 'text' as const, width: 16 }],
              rows: [],
            },
          ],
          'stock-report',
        );
        return reply
          .header('content-type', out.contentType)
          .header('content-disposition', `attachment; filename="${out.fileName}"`)
          .send(out.buffer);
      }
      const result = await stockSummary(prisma, session(req), query(req));
      const table = exportTable(result);
      const keys = table.header.map((_, i) => `c${i}`);
      const out = await renderXlsx(
        [
          {
            name: 'Stock Report',
            columns: table.header.map((header, i) => ({
              header,
              key: keys[i]!,
              // The desktop writes numeric grid values as numbers rounded to three decimals (RP_STOCK.cs:3306).
              type: i === 1 || i === 2 ? ('text' as const) : ('number' as const),
              format: header.endsWith('Wt') ? '0.000' : '0',
              width: i === 1 ? 28 : 12,
            })),
            rows: table.lines.map((line) => Object.fromEntries(line.map((v, i) => [keys[i]!, v]))),
          },
        ],
        fileName(result.dimension, result.fromDate, result.toDate),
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
