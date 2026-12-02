import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import {
  CASH_BANK_HELP_KEYS,
  CASH_BANK_PRINT_KEYS,
  CASH_BANK_QUERY_KEYS,
  cashBankAccounts,
  cashBankBooks,
  cashBankCompany,
  cashBankReport,
  CashBankRequestError,
  parseCashBankHelpQuery,
  parseCashBankPrintQuery,
  parseCashBankQuery,
  type CashBankScope,
} from '../modules/reports/cashBankReport.js';
import {
  cashBankCsv,
  cashBankPrintHtml,
  cashBankSheet,
} from '../modules/reports/cashBankOutput.js';
import { cashBankPrintData } from '../modules/reports/cashBankPrintData.js';
import { renderXlsx } from '../modules/reports/xlsx.js';
import type { TxBudgetPrisma } from '../modules/shared/txBudget.js';
import { recordUnknownQuery, refuseUnknownQuery } from './strictQuery.js';

/**
 * Report -> Cash Bank: the desktop RP_CASH_BANK form in its "Cash Bank" mode (MDI_FORM.cs:8941-8950), on its own route.
 *
 *   GET /reports/cash-book              the account's ledger over the dates: Op Balance row, running balance, totals
 *   GET /reports/cash-book/accounts     the Party Code help list (RP_CASH_BANK.cs:3640-3670); `q` and `limit` for the
 *                                       type-ahead, `help=Y` for the F1 help (MS_HELP): every row of the help query
 *   GET /reports/cash-book/books        the Book help list (RP_CASH_BANK.cs:4693-4702), asked the same way
 *   GET /reports/cash-book/print        the AcLedger print (BtnPrint_Click :3461): the View right is enough
 *   GET /reports/cash-book/export.pdf   the same print under the address the generic report PDF used; it needs the
 *                                       Print right that address always needed
 *   GET /reports/cash-book/export.xlsx  the grid as Excel (BtnSave_Click :2357): the Print right ("You Have No Print
 *                                       Rights.....", :2389 and :2540)
 *   GET /reports/cash-book/export.csv   the same rows as CSV (a web addition; it takes the Print right like Excel)
 *
 * Company, location, year and Data Type come from the session; the query only names the Party Code, the dates and the
 * book (partyCode, fromDate, toDate, bookCode; Print and its alias also take `format`). Whatever the query leaves out is
 * the form's start state: today's date (inside the session year) and the CASH ON HAND account. A key a route does not
 * name is refused with 400 `invalid-request` (strictQuery.ts), after the right is checked.
 */
export interface CashBankRouteHelpers {
  prisma: TxBudgetPrisma;
  auth: { preHandler: (req: FastifyRequest, reply: FastifyReply) => Promise<void> };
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
    dataType?: string;
  };
}

const text = (maxLength: number) => ({ type: 'string', maxLength }) as const;
const queryProperties = {
  partyCode: text(8),
  fromDate: text(10),
  toDate: text(10),
  bookCode: text(3),
} as const;
const reportQuery = {
  type: 'object',
  additionalProperties: false,
  properties: queryProperties,
} as const;
const printQuery = {
  type: 'object',
  additionalProperties: false,
  properties: { ...queryProperties, format: { type: 'string', enum: ['html', 'pdf'] } },
} as const;
const helpQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    q: text(60),
    limit: { type: 'string', pattern: '^[0-9]{1,3}$' },
    // The F1 help (MS_HELP) asks for the whole help query: `q=&help=Y` (apps/web/lib/lookupHelp.ts).
    help: { type: 'string', enum: ['Y'] },
  },
} as const;

export function registerCashBankReportRoutes(app: FastifyInstance, h: CashBankRouteHelpers): void {
  const { prisma, auth, guard, readScope } = h;

  /** The session's scope; a session without an opened location and year must not run the report unscoped. */
  const scopeOf = (req: FastifyRequest): CashBankScope => {
    const s = readScope(req);
    if (!s.lcCode || !s.coYear) throw new CashBankRequestError('scope-incomplete', 400);
    return {
      tenantId: s.tenantId,
      coCode: s.coCode,
      lcCode: s.lcCode,
      coYear: s.coYear,
      dataType: s.dataType,
    };
  };
  /** Refuse a stray query key first, then run `work`; a refusal of the report is answered with its own status. */
  const run = async (
    req: FastifyRequest,
    reply: FastifyReply,
    work: () => Promise<unknown>,
  ): Promise<unknown> => {
    if (refuseUnknownQuery(req, reply)) return reply;
    try {
      return await work();
    } catch (error) {
      if (error instanceof CashBankRequestError)
        return reply.code(error.statusCode).send({ error: error.code, ...error.details });
      throw error;
    }
  };
  const build = (req: FastifyRequest) =>
    cashBankReport(prisma, scopeOf(req), parseCashBankQuery(req.query));
  const route = (keys: readonly string[], schema: object) => ({
    preHandler: auth.preHandler,
    preValidation: recordUnknownQuery(keys),
    schema: { querystring: schema },
    // Its Party Code and Book boxes are this report's own, parsed above (the shared filter guard has no say here).
    config: { ownsReportFilters: true },
  });

  app.get('/reports/cash-book', route(CASH_BANK_QUERY_KEYS, reportQuery), (req, reply) =>
    run(req, reply, async () => reply.send(await build(req))),
  );

  const help =
    (
      list: (scope: CashBankScope, search: string, limit: number | null) => Promise<unknown>,
    ): ((req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    (req, reply) =>
      run(req, reply, async () => {
        const { search, limit } = parseCashBankHelpQuery(req.query);
        return reply.send(await list(scopeOf(req), search, limit));
      });
  app.get(
    '/reports/cash-book/accounts',
    route(CASH_BANK_HELP_KEYS, helpQuery),
    help((scope, search, limit) => cashBankAccounts(prisma, scope, search, limit)),
  );
  app.get(
    '/reports/cash-book/books',
    route(CASH_BANK_HELP_KEYS, helpQuery),
    help((scope, search, limit) => cashBankBooks(prisma, scope, search, limit)),
  );

  /** BtnPrint_Click: the AcLedger document from the print's own records (cashBankPrintData.ts). */
  const printDocument = (req: FastifyRequest, reply: FastifyReply) =>
    run(req, reply, async () => {
      const { query, format } = parseCashBankPrintQuery(req.query);
      const scope = scopeOf(req);
      const data = await cashBankPrintData(prisma, scope, query);
      const company = await cashBankCompany(prisma, scope);
      return sendVoucherDocument(reply, cashBankPrintHtml(data, { company }), {
        format,
        filename: 'cash-bank-report',
      });
    });
  app.get('/reports/cash-book/print', route(CASH_BANK_PRINT_KEYS, printQuery), printDocument);
  // The generic report PDF answered this address with the placeholder dataset (B02); it now serves the print.
  app.get('/reports/cash-book/export.pdf', route(CASH_BANK_PRINT_KEYS, printQuery), (req, reply) =>
    guard(req, reply, 'print') ? printDocument(req, reply) : reply,
  );

  app.get(
    '/reports/cash-book/export.xlsx',
    route(CASH_BANK_QUERY_KEYS, reportQuery),
    (req, reply) =>
      run(req, reply, async () => {
        if (!guard(req, reply, 'print')) return reply;
        const out = await renderXlsx([cashBankSheet(await build(req))], 'cash-bank');
        return reply
          .header('content-type', out.contentType)
          .header('content-disposition', `attachment; filename="${out.fileName}"`)
          .send(out.buffer);
      }),
  );

  app.get('/reports/cash-book/export.csv', route(CASH_BANK_QUERY_KEYS, reportQuery), (req, reply) =>
    run(req, reply, async () => {
      if (!guard(req, reply, 'print')) return reply;
      // Built before any header is set: a refusal is answered as JSON, not as a half-made CSV.
      const csv = cashBankCsv(await build(req));
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', 'attachment; filename="cash-bank.csv"')
        .send(csv);
    }),
  );
}
