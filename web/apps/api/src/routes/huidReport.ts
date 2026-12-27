import { withTxBudget } from '../modules/shared/txBudget.js';
import { zoomHandler, zoomQuerySchema } from '../modules/reports/voucherZoom.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  authorizeForm,
  FormForbiddenError,
  type Principal,
} from '../modules/rbac/authorization.js';
import {
  huidTagReport,
  parseHuidTagQuery,
  HuidTagReportValidationError,
  type HuidTagReport,
} from '../modules/reports/huidTagReport.js';
import {
  huidPrintHtml,
  huidPrintLines,
  type HuidPrintNames,
} from '../modules/reports/huidPrint.js';
import { printCompany } from '../modules/reports/rpAll/printHtml.js';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import { gridSortOf, sortedReport } from '../modules/reports/gridSortQuery.js';
import { toCsv } from '../modules/reports/reportCsv.js';
import { renderXlsx, type XlsxColumn, type XlsxSheet } from '../modules/reports/xlsx.js';

/**
 * WP-18 HuId Report routes — the desktop RP_HUID screen and its Excel / CSV / PDF outputs (Lite "HuId
 * Report" menu, MDI_FORM.cs:9032-9041). A dedicated plugin, exactly like the account ledger's, so the
 * dataset resolver in modules/reports/huidTagReport.ts feeds the screen and every export from one code
 * path and they can never disagree.
 *
 *   GET /reports/huid                 (view=stock|in|out, from, to, itemType, product, group, tagNo,
 *                                     acCode, hallmark, search) → {view, from, to, columns, rows, totals}
 *   GET /reports/huid/export.csv
 *   GET /reports/huid/export.xlsx
 *   GET /reports/huid/export.pdf
 *
 * Business scope (tenant/company/location/year) always comes from the session via readScope; the query may
 * only narrow the report. The desktop's Print button checks no right (RP_HUID.cs:2189-2191) while its
 * Excel button refuses without one (`You Have No Print Rights.....`, RP_HUID.cs:1359-1361); the web
 * deliberately gates every export on the print right (owner decision, cases.md `rights.print-refused-*`),
 * and refuses with the desktop's refusal shape `{error:'forbidden', action:'print'}` so the screen can
 * show the desktop's own message text.
 */
export interface HuidReportRouteHelpers {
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
  /** Whether the user may open a form (the voucher zoom checks the target menu's View right). */
  mayRead: (req: FastifyRequest, form: string) => Promise<boolean>;
}

const HUID_FORM = 'Reports/HuId Report';

/** The number columns of the list: the ones with a footer and the tag id. */
const huidNumeric = (c: { key: string; total: boolean }): boolean => c.total || c.key === 'tagId';

/** Column metadata so exported codes/dates stay text and weights keep their three-decimal scale. */
function xlsxColumnsOf(result: HuidTagReport): XlsxColumn[] {
  return result.columns
    .filter((c) => !c.hidden)
    .map((c): XlsxColumn => {
      if (c.key === 'qty')
        return { header: c.header, key: c.key, type: 'number', format: '0', width: 8 };
      if (c.total)
        return { header: c.header, key: c.key, type: 'number', format: '0.000', width: 12 };
      return { header: c.header, key: c.key, type: 'text', width: c.key === 'itRemark' ? 24 : 14 };
    });
}

function sheetOf(result: HuidTagReport): XlsxSheet {
  return {
    name: `HuId ${result.view}`,
    columns: xlsxColumnsOf(result),
    rows: result.rows as unknown as Record<string, unknown>[],
    totals: result.totals as unknown as Record<string, unknown>,
  };
}

export function registerHuidReportRoutes(app: FastifyInstance, h: HuidReportRouteHelpers): void {
  const { prisma, auth, guard, readScope, mayRead } = h;

  /** Send a domain error as its HTTP status; rethrow anything else for the global handler. */
  const fail = (reply: FastifyReply, error: unknown): boolean => {
    if (error instanceof HuidTagReportValidationError) {
      void reply.code(400).send({ error: 'validation', message: error.message });
      return true;
    }
    return false;
  };

  /** The product and group names of the printed rows, read live like the desktop's report joins. */
  const printNames = async (
    req: FastifyRequest,
    result: HuidTagReport,
  ): Promise<HuidPrintNames> => {
    const s = readScope(req);
    const prCodes = [...new Set(result.rows.map((r) => r.prCode).filter((c): c is string => !!c))];
    const grCodes = [...new Set(result.rows.map((r) => r.grCode).filter((c): c is string => !!c))];
    const read = async (table: string, code: string, name: string, codes: string[]) => {
      if (!codes.length) return new Map<string, string>();
      const found: Array<{ code: string; name: string | null }> = await withTxBudget(
        prisma,
        s.tenantId,
        'read',
        (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT "${code}" AS code, "${name}" AS name FROM "${table}"
              WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "${code}" = ANY($3::text[])`,
            s.tenantId,
            s.coCode,
            codes,
          ),
      );
      return new Map(found.map((r) => [String(r.code), String(r.name ?? '')]));
    };
    return {
      products: await read('PRODUCT_MAST', 'PR_CODE', 'PR_NAME', prCodes),
      groups: await read('GROUP_MAST', 'GR_CODE', 'GR_NAME', grCodes),
    };
  };

  const resolve = async (req: FastifyRequest): Promise<HuidTagReport> => {
    const q = parseHuidTagQuery((req.query ?? {}) as Record<string, unknown>);
    const s = readScope(req);
    // readScope marks location and year optional (a session without an Open Company selection has
    // neither); the report must not run silently unscoped, so a missing one is a client error.
    if (!s.lcCode || !s.coYear)
      throw new HuidTagReportValidationError('session scope is incomplete');
    const report = await huidTagReport(
      prisma,
      { tenantId: s.tenantId, coCode: s.coCode, lcCode: s.lcCode, coYear: s.coYear },
      q,
    );
    // A click on a column heading (RP_HUID.cs:2019-2120); the print sorts by its template (printResultOf).
    const asked = (req.query ?? {}) as Record<string, unknown>;
    const order = gridSortOf(asked.sort, asked.dir, report.columns);
    if (order === undefined)
      throw new HuidTagReportValidationError('sort must be a column of the list');
    return sortedReport(
      report,
      order,
      report.columns.some((c) => c.key === order?.key && huidNumeric(c)),
    );
  };

  /**
   * The print gate. The route's policy classifies GET as a read, so the central preHandler has already
   * proved the view right; the export itself needs the desktop's print right (USER_SET.FRM_PRINT,
   * read at RP_HUID.cs:1414 and tested by the desktop's Excel button at :1359), so it is re-checked here
   * and refused with the shape every report export uses, `{error:'forbidden', form, action:'print'}`
   * (txn.ts guard). Admins keep their bootstrap bypass (authorization.ts).
   */
  const requirePrint = async (req: FastifyRequest, reply: FastifyReply): Promise<boolean> => {
    if (!guard(req, reply, 'print')) return false;
    const state = req as {
      session?: { tenantId: string; coCode: string; lcCode: string };
      principal?: Principal;
    };
    const session = state.session;
    const principal = state.principal;
    if (!session || !principal) return true; // unreachable behind `auth`; defense in depth only
    try {
      await authorizeForm(prisma, {
        tenantId: session.tenantId,
        coCode: session.coCode,
        lcCode: session.lcCode,
        principal,
        form: HUID_FORM,
        action: 'print',
      });
      return true;
    } catch (error) {
      if (error instanceof FormForbiddenError) {
        // RP_HUID.cs:1359-1361.
        const message = 'You Have No Print Rights.....';
        void reply
          .code(403)
          .send({ error: 'forbidden', form: HUID_FORM, action: 'print', message });
        return false;
      }
      throw error;
    }
  };

  // The screen dataset. View right through the route policy; a 400 names the first invalid input.
  // RP_HUID.cs:1562-1573; MS_OPNCOMP.cs:481-484 (blank metal defaults to Gold).
  app.get(
    '/reports/huid/defaults',
    { ...auth, schema: { querystring: { type: 'object', additionalProperties: false } } } as any,
    async (req) => {
      const scope = readScope(req);
      const [company]: Array<{ metal: string | null }> = await withTxBudget(
        prisma,
        scope.tenantId,
        'read',
        (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT "METAL_TYPE" AS metal FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
            scope.tenantId,
            scope.coCode,
          ),
      );
      return { itemType: (company?.metal?.trim() || 'G') === 'G' ? 'G' : 'S' };
    },
  );

  app.get('/reports/huid', auth as any, async (req, reply) => {
    try {
      return reply.send(await resolve(req));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/huid/export.csv', auth as any, async (req, reply) => {
    if (!(await requirePrint(req, reply))) return;
    try {
      const result = await resolve(req);
      const columns = result.columns.filter((c) => !c.hidden).map((c) => c.key);
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="huid-${result.view}.csv"`)
        .send(
          toCsv(result.rows as unknown as Record<string, unknown>[], {
            columns,
            totals: result.totals as unknown as Record<string, unknown>,
          }),
        );
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/huid/export.xlsx', auth as any, async (req, reply) => {
    if (!(await requirePrint(req, reply))) return;
    try {
      const result = await resolve(req);
      const out = await renderXlsx([sheetOf(result)], `huid-${result.view}`);
      return reply
        .header('content-type', out.contentType)
        .header('content-disposition', `attachment; filename="${out.fileName}"`)
        .send(out.buffer);
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  // DGV_DoubleClick: the screen that opens the voucher of the row.
  app.get(
    '/reports/huid/zoom',
    { ...auth, schema: zoomQuerySchema } as any,
    zoomHandler({
      disableWhenMerged: true,
      prisma,
      mayRead,
      scopeOf: (req) => {
        const s = readScope(req);
        return { tenantId: s.tenantId, coCode: s.coCode, lcCode: s.lcCode ?? '' };
      },
    }),
  );

  app.get('/reports/huid/export.pdf', auth as any, async (req, reply) => {
    if (!(await requirePrint(req, reply))) return;
    try {
      const result = await resolve(req);
      // The desktop title (RP_HUID.cs:2192 `Tag Wise Huid Report As on Date ` + the To date).
      const lines = huidPrintLines(result, await printNames(req, result));
      const title = `Tag Wise Huid Report As on Date ${result.to.split('-').reverse().join('/')}`;
      const { name, addressPhone } = await printCompany(prisma, readScope(req));
      const company = { name, address: addressPhone };
      return sendVoucherDocument(reply, huidPrintHtml({ company, title, lines }), {
        format: (req.query as Record<string, unknown>).format,
        filename: 'huid-report',
        preferCSSPageSize: true,
      });
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });
}
