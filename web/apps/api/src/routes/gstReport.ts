import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PdfRenderer } from '../modules/reports/render.js';
import { pdfRenderFailure, PlaywrightPdfRenderer, renderToPdf } from '../modules/reports/render.js';
import {
  assertGstCsvSection,
  GST_SECTIONS,
  gstReport,
  gstReportHtml,
  gstReportSheet,
  gstWorkbook,
  parseGstReportQuery,
} from '../modules/reports/gstReport.js';
import { gstStatutoryPrint } from '../modules/reports/gstPrintData.js';
import type { GstPrintDoc } from '../modules/reports/gstPrintFigures.js';
import { serializeGstCsv } from '../modules/reports/gstReportCsv.js';
import { GstReportRequestError } from '../modules/reports/gstReportTypes.js';
import { renderXlsx } from '../modules/reports/xlsx.js';

interface GstRouteHelpers {
  prisma: any;
  auth: { preHandler: (req: FastifyRequest, reply: FastifyReply) => Promise<void> };
  scopeOf: (req: FastifyRequest) => {
    tenantId: string;
    coCode: string;
    lcCode: string;
    coYear?: string;
  };
  pdfRenderer?: PdfRenderer;
}

export function registerGstReportRoutes(app: FastifyInstance, helpers: GstRouteHelpers): void {
  const { prisma, auth } = helpers;
  const parse = (req: FastifyRequest, override: Record<string, unknown> = {}) => {
    const scope = helpers.scopeOf(req);
    return parseGstReportQuery(
      {
        tenantId: scope.tenantId,
        coCode: scope.coCode,
        lcCode: scope.lcCode,
        coYear: scope.coYear ?? '',
      },
      { ...((req.query ?? {}) as Record<string, unknown>), ...override },
    );
  };
  const build = async (req: FastifyRequest) => gstReport(prisma, parse(req));
  const handle = async (reply: FastifyReply, operation: () => Promise<unknown>) => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof GstReportRequestError) {
        return reply.code(error.statusCode).send({ error: error.code, ...error.details });
      }
      throw error;
    }
  };

  app.get('/reports/gst-report', auth, async (req, reply) =>
    handle(reply, async () => reply.code(200).send(await build(req))),
  );
  app.get('/reports/gst-report/export.csv', auth, async (req, reply) =>
    handle(reply, async () => {
      const report = await build(req);
      assertGstCsvSection(report);
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${report.fileName}.csv"`)
        .send(serializeGstCsv(report));
    }),
  );
  app.get('/reports/gst-report/export.xlsx', auth, async (req, reply) =>
    handle(reply, async () => {
      const report = await build(req);
      const output = await renderXlsx([gstReportSheet(report)], report.fileName);
      return reply
        .header('content-type', output.contentType)
        .header('content-disposition', `attachment; filename="${output.fileName}"`)
        .send(output.buffer);
    }),
  );
  // "Gsrt1 Csv": every GSTR-1 section B2B..HSN as one workbook; the dates/book/party are the screen's filters.
  app.get('/reports/gst-report/workbook.xlsx', auth, async (req, reply) =>
    handle(reply, async () => {
      const query = (req.query ?? {}) as Record<string, unknown>;
      if (query.view != null || query.section != null) {
        throw new GstReportRequestError('invalid-query', 400, { fields: ['section', 'view'] });
      }
      const {
        view: _view,
        section: _section,
        ...input
      } = parse(req, {
        view: 'gstr1',
        section: 'B2B',
      });
      const reports = await gstWorkbook(prisma, input);
      const output = await renderXlsx(reports.map(gstReportSheet), 'GSTR1');
      return reply
        .header('content-type', output.contentType)
        .header('content-disposition', `attachment; filename="${output.fileName}"`)
        .send(output.buffer);
    }),
  );
  app.get('/reports/gst-report/export.pdf', auth, async (req, reply) =>
    handle(reply, async () => {
      const report = await build(req);
      let pdf: Buffer;
      try {
        pdf = await renderToPdf(
          gstReportHtml(report),
          helpers.pdfRenderer ?? new PlaywrightPdfRenderer(),
        );
      } catch (error) {
        const failure = pdfRenderFailure(error);
        if (failure.retryAfter) reply.header('Retry-After', String(failure.retryAfter));
        return reply.code(failure.status).send(failure.body);
      }
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `inline; filename="${report.fileName}.pdf"`)
        .send(pdf);
    }),
  );

  /**
   * The statutory prints (RP_GST.cs BtnGstr1_Click :1997, BtnPrint_Click :1758, BtnSave_Click :2162): Gstr 1, Gstr 2 and
   * Gstr 3 as documents (PDF, or HTML with `format=html`). The desktop never tests UserPrint on these buttons, so the View
   * right is enough here; Lite's own Gstr buttons are these prints (:2640-2653, :3148-3181, :3479-3485).
   */
  const printQuery = {
    type: 'object',
    additionalProperties: false,
    required: ['doc', 'fromDate', 'toDate'],
    properties: {
      doc: { type: 'string', enum: ['gstr1', 'gstr2', 'gstr3'] },
      section: { type: 'string', maxLength: 8 },
      fromDate: { type: 'string', maxLength: 10 },
      toDate: { type: 'string', maxLength: 10 },
      bookCode: { type: 'string', maxLength: 3 },
      partyCode: { type: 'string', maxLength: 8 },
      format: { type: 'string', enum: ['html', 'pdf'] },
    },
  } as const;
  app.get(
    '/reports/gst-report/print',
    { ...auth, schema: { querystring: printQuery } } as any,
    async (req, reply) =>
      handle(reply, async () => {
        const q = (req.query ?? {}) as Record<string, unknown>;
        const doc = q.doc as GstPrintDoc;
        // The section box picks Gstr 1's heading and records (RP_GST.cs:2025-2130); Gstr 2 and Gstr 3 ignore it.
        const section = typeof q.section === 'string' ? q.section.trim().toUpperCase() : '';
        if (section && !(GST_SECTIONS as readonly string[]).includes(section)) {
          throw new GstReportRequestError('invalid-section', 400, { section });
        }
        // The shared parser checks the dates against the session year and the book and party boxes; its view and
        // section are the grid's, so the print gives it the one view that takes no section.
        const scope = helpers.scopeOf(req);
        const input = parseGstReportQuery(
          { ...scope, coYear: scope.coYear ?? '' },
          {
            view: 'gstr3b',
            fromDate: q.fromDate,
            toDate: q.toDate,
            bookCode: q.bookCode,
            partyCode: q.partyCode,
          },
        );
        const html = await gstStatutoryPrint(
          prisma,
          input,
          doc,
          doc === 'gstr1' ? section : undefined,
        );
        if (q.format === 'html') return reply.type('text/html').send(html);
        let pdf: Buffer;
        try {
          pdf = await renderToPdf(
            html,
            helpers.pdfRenderer ?? new PlaywrightPdfRenderer({ preferCSSPageSize: true }),
          );
        } catch (error) {
          const failure = pdfRenderFailure(error);
          if (failure.retryAfter) reply.header('Retry-After', String(failure.retryAfter));
          return reply.code(failure.status).send(failure.body);
        }
        return reply
          .header('content-type', 'application/pdf')
          .header('content-disposition', `inline; filename="${doc}.pdf"`)
          .send(pdf);
      }),
  );
}
