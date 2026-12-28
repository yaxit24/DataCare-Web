import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  TagStockValidationError,
  parseTagStockQuery,
  tagStockCsv,
  tagStockReport,
  type TagStockColumn,
  type TagStockReport,
} from '../modules/reports/tagStock.js';
import { zoomHandler, zoomQuerySchema } from '../modules/reports/voucherZoom.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { renderXlsx, type XlsxColumn } from '../modules/reports/xlsx.js';
import {
  buildTagItmSumm,
  buildTagStkRpt,
  tagCoAdd,
  tagItmSummHtml,
  tagStkRptHtml,
  tagStockPrintTitle,
  tagWtChangeHtml,
  wtChangeCoAdd,
  type TagItmSummRow,
  type TagStkRptRow,
  type TagStockPrintKind,
} from '../modules/reports/tagStockPrint.js';
import {
  COUNTER_PRINT_TITLE,
  buildCounterPrint,
  counterNameMap,
  counterPrintHtml,
  counterPrintTemplate,
  type CounterPrintRow,
} from '../modules/reports/tagStockCounterPrint.js';
import {
  checksQuerySchema,
  parseCheckKind,
  tagStockCheck,
} from '../modules/reports/tagStockChecks.js';
import { adjustCheck, readjustTag, type AdjustCheck } from '../modules/reports/tagStockAdjust.js';
import { gridSortOf, sortedReport } from '../modules/reports/gridSortQuery.js';
import { formatDesktopDate } from '@datacare/core';
import {
  buildSummPrint,
  itemGroupMap,
  summPrintHtml,
  type SummPrintRow,
} from '../modules/reports/tagStockSummPrint.js';

/**
 * Report → Tag Stock (desktop RP_TAG, MDI_FORM.cs:8891-8900). The resolver is read-only; the screen, the CSV and
 * the Excel export are the same report object, so they cannot disagree. The session decides tenant, company and
 * year; the query may narrow the location (blank = every location of the company) and the selectors.
 *
 *   GET /reports/tag-stock        List right
 *   GET /reports/tag-stock.csv    Print right (the desktop Excel button, RP_TAG.cs:3257-3263)
 *   GET /reports/tag-stock.xlsx   Print right
 *   GET /reports/tag-stock/print  Print right: the Print window (BtnPrint_Click) and, with kind=summ-product or
 *                                 summ-item, the Summ print (BtnSumm_Click), as an HTML page; kind=counter-summ or
 *                                 counter is the Counter print (BtnDelete_Click, CntrTagSumRpt / CntrTagStkRpt);
 *                                 kind=wt-change is "tag Wt Change" (TagWtChangSplit), which has no line in Lite
 *                                 The list, its CSV and its Excel file take sort=<column>&dir=asc|desc, a click on a
 *                                 column heading; Print groups and sorts by its template, as Crystal does
 *   GET /reports/tag-stock/checks List right: the data checks of the desktop form's difference panel
 *   POST /reports/tag-stock/adjust Edit right: the panel's Adjust (check=) and F1 in TagNo (tagNo=)
 */
export interface TagStockRouteHelpers {
  prisma: any;
  auth: { preHandler: unknown };
  guard: (
    req: FastifyRequest,
    reply: FastifyReply,
    action: 'view' | 'create' | 'update' | 'delete' | 'print',
  ) => boolean;
  scopeOf: (req: FastifyRequest) => {
    tenantId: string;
    coCode: string;
    lcCode: string;
    coYear?: string;
  };
  /** The company name of the session, for the print window's heading. */
  companyName: (req: FastifyRequest) => Promise<string>;
  /** Whether the user may open the form (the voucher zoom checks the target menu's View right). */
  mayRead: (req: FastifyRequest, form: string) => Promise<boolean>;
}

const NUMBER_KINDS: ReadonlySet<string> = new Set(['int', 'wt', 'amt']);

/** One repair: a check of the difference panel, or the tag of the TagNo box. */
const adjustBodySchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    oneOf: [{ required: ['check'] }, { required: ['tagNo'] }],
    properties: {
      check: { type: 'string', enum: ['tag-id-diff', 'tag-not-in-detail'] },
      tagNo: { type: 'string', minLength: 1, maxLength: 15, pattern: '\\S' },
    },
  },
} as const;

const xlsxColumn = (c: TagStockColumn): XlsxColumn => ({
  header: c.header,
  key: c.key,
  type: c.kind === 'int' || c.kind === 'wt' || c.kind === 'amt' ? 'number' : 'text',
  ...(c.kind === 'wt' ? { format: '0.000' } : c.kind === 'amt' ? { format: '0' } : {}),
  width: c.kind === 'text' || c.kind === 'date' ? 14 : 12,
});

export function registerTagStockRoutes(app: FastifyInstance, h: TagStockRouteHelpers): void {
  const { prisma, auth, guard, scopeOf, companyName, mayRead } = h;
  /** @CoAdd of the Crystal pages: CO_ADD1 " " CO_ADD2 " " CO_ADD3 " " CO_CITY " Ph-" CO_PHONE. */
  const coAdd = (
    tenantId: string,
    coCode: string,
    line: (c: Record<string, string | null>) => string = tagCoAdd,
  ): Promise<string> =>
    withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
      const rows: Array<Record<string, string | null>> = await tx.$queryRawUnsafe(
        `SELECT "CO_ADD1" AS add1, "CO_ADD2" AS add2, "CO_ADD3" AS add3, "CO_CITY" AS city, "CO_PHONE" AS phone, "CO_PIN" AS pin
           FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
        tenantId,
        coCode,
      );
      return line(rows[0] ?? {});
    });

  const resolve = async (req: FastifyRequest): Promise<TagStockReport> => {
    const s = scopeOf(req);
    const { sort, dir, ...query } = (req.query ?? {}) as Record<string, unknown>;
    const { tab, filters } = parseTagStockQuery(query);
    // MsDesignHelp = CO_SET_NEW.DESIGN_HELP, Y sorts by design number (RP_TAG.cs:3989-3996; MS_OPNCOMP.cs:978).
    const set: Array<{ help: string | null }> = await withTxBudget(
      prisma,
      s.tenantId,
      'read',
      (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT "DESIGN_HELP" AS help FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
          s.tenantId,
          s.coCode,
        ),
    );
    if (set[0]?.help?.trim() === 'Y') filters.designHelp = true;
    const report = await tagStockReport(
      prisma,
      s.tenantId,
      { CO_CODE: s.coCode, LC_CODE: s.lcCode, CO_YEAR: s.coYear },
      tab,
      filters,
    );
    const order = gridSortOf(sort, dir, report.columns);
    if (order === undefined) throw new TagStockValidationError('sort must be a column of the list');
    return sortedReport(
      report,
      order,
      report.columns.some((c) => c.key === order?.key && NUMBER_KINDS.has(c.kind)),
    );
  };
  const fail = (reply: FastifyReply, error: unknown): boolean => {
    if (error instanceof TagStockValidationError) {
      void reply.code(400).send({ error: 'invalid-request', message: error.message });
      return true;
    }
    return false;
  };
  const slug = (rep: TagStockReport) => (rep.view === 'tag' ? rep.tab : `${rep.tab}-${rep.view}`);

  app.get('/reports/tag-stock', auth as any, async (req, reply) => {
    try {
      return reply.send(await resolve(req));
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  // The It Type the form opens on: Gold when the company metal is G, otherwise Silver (NextDm RP_TAG.cs:3584-3591,
  // DC_Main.MsMetalType = CO_MAST.METAL_TYPE, a blank one is G: MS_OPNCOMP.cs:481-485). Cancel keeps the combo.
  app.get('/reports/tag-stock/defaults', auth as any, async (req) => {
    const s = scopeOf(req);
    const rows: Array<{ metal: string | null }> = await withTxBudget(
      prisma,
      s.tenantId,
      'read',
      (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT "METAL_TYPE" AS metal FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
          s.tenantId,
          s.coCode,
        ),
    );
    return { itType: (rows[0]?.metal?.trim() || 'G') === 'G' ? 'G' : 'S' };
  });

  // The Size list of the form (RP_TAG.cs:3645): distinct non-empty tag sizes of the company and location,
  // sorted as text ("18" < "7" < "8"). Read right of the report, like the report itself.
  app.get('/reports/tag-stock/sizes', auth as any, async (req) => {
    const s = scopeOf(req);
    return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
      const rows: Array<{ size: string }> = await tx.$queryRawUnsafe(
        `SELECT "ITM_SIZE" AS size FROM "BAR_DETL"
          WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND btrim(coalesce("ITM_SIZE",''))<>''
          GROUP BY "ITM_SIZE" ORDER BY "ITM_SIZE" COLLATE "C"`,
        s.coCode,
        s.lcCode,
      );
      return rows.map((r) => r.size);
    });
  });

  app.get('/reports/tag-stock.csv', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const rep = await resolve(req);
      return reply
        .type('text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="tag-stock-${slug(rep)}.csv"`)
        .send(
          tagStockCsv({
            columns: rep.columns,
            rows: rep.rows as unknown as Array<Record<string, unknown>>,
            totals: rep.totals as unknown as Record<string, number>,
          }),
        );
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  // The two data checks of the difference panel (RP_TAG.cs:10169-10185 Zero Tag Id, :3154-3262 Tag Less 2 Time).
  app.get(
    '/reports/tag-stock/checks',
    { ...auth, schema: checksQuerySchema } as any,
    async (req, reply) => {
      try {
        const { check, ...rest } = (req.query ?? {}) as Record<string, unknown>;
        const kind = parseCheckKind(check);
        const s = scopeOf(req);
        const { tab, filters } = parseTagStockQuery(rest);
        return reply.send(
          await tagStockCheck(
            prisma,
            s.tenantId,
            { CO_CODE: s.coCode, LC_CODE: s.lcCode, CO_YEAR: s.coYear },
            kind,
            filters,
            rest.tab ? tab : undefined,
          ),
        );
      } catch (error) {
        if (fail(reply, error)) return reply;
        throw error;
      }
    },
  );

  // BtnAdjust_Click (RP_TAG.cs:9746-9857) and F1 in TagNo (:10669-10692). The desktop checks no right here; a change
  // of saved vouchers needs the form's Edit right on the web (routePolicy.ts).
  app.post(
    '/reports/tag-stock/adjust',
    { ...auth, schema: adjustBodySchema } as any,
    async (req, reply) => {
      if (!guard(req, reply, 'update')) return;
      const body = req.body as { check?: AdjustCheck; tagNo?: string };
      const s = scopeOf(req);
      const at = { coCode: s.coCode, lcCode: s.lcCode };
      return reply.send(
        body.check
          ? await adjustCheck(prisma, s.tenantId, at, body.check)
          : await readjustTag(prisma, s.tenantId, at, String(body.tagNo).trim().toUpperCase()),
      );
    },
  );

  // DGV_DoubleClick (RP_TAG.cs:8917): the screen that opens the voucher of the row.
  app.get(
    '/reports/tag-stock/zoom',
    { ...auth, schema: zoomQuerySchema } as any,
    zoomHandler({ prisma, scopeOf, mayRead }),
  );

  app.get('/reports/tag-stock/print', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const {
        kind: kindRaw,
        printFrom,
        printTo,
        ...query
      } = (req.query ?? {}) as Record<string, unknown>;
      // The rows are the last run's; the title and the last day printed are the From and To boxes as they stand
      // (RP_TAG.cs:8618-8620, :8692; RTG-041).
      const boxes = (ran: { fromDate?: string; toDate?: string }) => {
        if (printFrom === undefined && printTo === undefined) return ran;
        const { filters } = parseTagStockQuery({
          tab: 'in',
          view: 'tag',
          fromDate: printFrom,
          toDate: printTo,
        });
        return { fromDate: filters.fromDate, toDate: filters.toDate };
      };
      if (kindRaw === 'wt-change') {
        // BtnTagWtChange_Click (RP_TAG.cs:10188-10241) reads the form's dates; it needs no report on screen (U153).
        const s = scopeOf(req);
        const { filters } = parseTagStockQuery({ ...query, tab: 'in', view: 'tag' });
        const dated = (iso?: string) => (iso ? formatDesktopDate(iso) : '');
        return reply.type('text/html; charset=utf-8').send(
          tagWtChangeHtml({
            company: await companyName(req),
            address: await coAdd(s.tenantId, s.coCode, wtChangeCoAdd),
            fromDate: dated(filters.fromDate),
            toDate: dated(filters.toDate),
          }),
        );
      }
      if (kindRaw === 'counter' || kindRaw === 'counter-summ') {
        // BtnDelete_Click (RP_TAG.cs:3254-3330): the rows of the last mode, grouped by counter, product and item.
        const summary = kindRaw === 'counter-summ';
        const s = scopeOf(req);
        const { tab, filters } = parseTagStockQuery({ ...query, view: 'tag' });
        const rep = await tagStockReport(
          prisma,
          s.tenantId,
          { CO_CODE: s.coCode, LC_CODE: s.lcCode, CO_YEAR: s.coYear },
          tab,
          filters,
        );
        const { toDate } = boxes(filters);
        const model = buildCounterPrint(
          (rep.rows as unknown as Array<CounterPrintRow & { vchDate?: string | null }>).filter(
            (r) => !toDate || !r.vchDate || r.vchDate.slice(0, 10) <= toDate,
          ),
          await counterNameMap(prisma, s.tenantId, s.coCode),
        );
        const dated = (iso?: string) => (iso ? formatDesktopDate(iso) : '');
        return reply.type('text/html; charset=utf-8').send(
          counterPrintHtml({
            company: await companyName(req),
            address: await coAdd(s.tenantId, s.coCode),
            // U290: the CRYSTAL_RPT 'O' title, the text and the To date (NextDm RP_TAG.cs:3279-3286), as the Tag Stock prints.
            title: `${COUNTER_PRINT_TITLE}${dated(toDate)}`,
            template: counterPrintTemplate(summary),
            summary,
            model,
          }),
        );
      }
      const kind: TagStockPrintKind =
        kindRaw === 'summ-product' || kindRaw === 'summ-item' ? kindRaw : 'print';
      // Summ prints the tag rows of the grid on screen (Stk_Insert, RP_TAG.cs:8523), grouped as TagStkSummRpt (Yes,
      // product > group > item) or TagStkItemSumRpt (No, item type > item) (:8847-8851): the grid is the tag view.
      const asked = kind === 'print' ? query : { ...query, view: 'tag' };
      const s = scopeOf(req);
      const { tab, filters } = parseTagStockQuery(asked);
      const rep = await tagStockReport(
        prisma,
        s.tenantId,
        { CO_CODE: s.coCode, LC_CODE: s.lcCode, CO_YEAR: s.coYear },
        tab,
        filters,
      );
      const dates = boxes(filters);
      const { title, template } = tagStockPrintTitle({
        kind,
        view: rep.view,
        lcCode: filters.lcCode,
        fromDate: dates.fromDate,
        toDate: dates.toDate,
      });
      if (kind !== 'print') {
        const groups = await itemGroupMap(prisma, s.tenantId, s.coCode);
        const rows = (rep.rows as unknown as SummPrintRow[]).map((r) => ({
          ...r,
          grCode: groups.get(r.itCode)?.grCode ?? null,
          grName: groups.get(r.itCode)?.grName ?? null,
        }));
        return reply.type('text/html; charset=utf-8').send(
          summPrintHtml({
            company: await companyName(req),
            address: await coAdd(s.tenantId, s.coCode),
            title,
            template,
            model: buildSummPrint(rows, kind === 'summ-product' ? 'product' : 'item', dates.toDate),
          }),
        );
      }
      const company = await companyName(req);
      const address = await coAdd(s.tenantId, s.coCode);
      if (rep.view !== 'tag')
        // G122: the summary grid as TagItmSumm (RP_TAG.cs:8528-8565)
        return reply.type('text/html; charset=utf-8').send(
          tagItmSummHtml({
            company,
            address,
            title,
            model: buildTagItmSumm(rep.rows as unknown as TagItmSummRow[]),
          }),
        );
      // G121: the tag rows as TagStkRpt, grouped product > group > item > tag (RP_TAG.cs:8690-8733)
      const groups = await itemGroupMap(prisma, s.tenantId, s.coCode);
      const rows = (rep.rows as unknown as TagStkRptRow[]).map((r) => ({
        ...r,
        grCode: groups.get(r.itCode)?.grCode ?? null,
        grName: groups.get(r.itCode)?.grName ?? null,
      }));
      return reply
        .type('text/html; charset=utf-8')
        .send(
          tagStkRptHtml({ company, address, title, lines: buildTagStkRpt(rows, dates.toDate) }),
        );
    } catch (error) {
      if (fail(reply, error)) return reply;
      throw error;
    }
  });

  app.get('/reports/tag-stock.xlsx', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const rep = await resolve(req);
      const out = await renderXlsx(
        [
          {
            name: 'Tag Stock',
            columns: rep.columns.map(xlsxColumn),
            rows: rep.rows as unknown as Record<string, unknown>[],
            totals: rep.totals as unknown as Record<string, unknown>,
          },
        ],
        `tag-stock-${slug(rep)}`,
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
