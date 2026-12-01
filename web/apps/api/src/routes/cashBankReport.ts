import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import {
  cashBankAccounts,
  cashBankBooks,
  cashBankCompany,
  cashBankReport,
  CashBankRequestError,
  parseCashBankQuery,
  type CashBankScope,
} from '../modules/reports/cashBankReport.js';
import {
  cashBankCsv,
  cashBankPrintHtml,
  cashBankSheet,
} from '../modules/reports/cashBankOutput.js';
import { renderXlsx } from '../modules/reports/xlsx.js';

/**
 * Report -> Cash Bank: the desktop RP_CASH_BANK form in its "Cash Bank" mode (MDI_FORM.cs:8941-8950), on its own route.
 *
 *   GET /reports/cash-book              the account's ledger over the dates: Op Balance row, running balance, totals
 *   GET /reports/cash-book/accounts     the Party Code help list (RP_CASH_BANK.cs:3640-3670)
 *   GET /reports/cash-book/books        the Book help list (RP_CASH_BANK.cs:4693-4702)
 *   GET /reports/cash-book/print        the AcLedger print (BtnPrint_Click :3461): the View right is enough
 *   GET /reports/cash-book/export.xlsx  the grid as Excel (BtnSave_Click :2357): the Print right ("You Have No Print
 *                                       Rights.....", :2389 and :2540)
 *   GET /reports/cash-book/export.csv   the same rows as CSV (a web addition; it also keeps the generic CSV export
 *                                       of the placeholder dataset unreachable)
 *
 * Company, location, year and Data Type come from the session; the query only names the account, the dates and the
 * book. Whatever the query leaves out is the form's start state: today's date and the CASH ON HAND account.
 */
export interface CashBankRouteHelpers {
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
    dataType?: string;
  };
}

const text = (maxLength: number) => ({ type: 'string', maxLength }) as const;
const reportQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    acCode: text(8),
    fromDate: text(10),
    toDate: text(10),
    bookCode: text(3),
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
  const queryOf = (req: FastifyRequest) => (req.query ?? {}) as Record<string, unknown>;
  const run = async (reply: FastifyReply, work: () => Promise<unknown>) => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof CashBankRequestError)
        return reply.code(error.statusCode).send({ error: error.code, ...error.details });
      throw error;
    }
  };
  const build = (req: FastifyRequest) =>
    cashBankReport(prisma, scopeOf(req), parseCashBankQuery(queryOf(req)));

  app.get(
    '/reports/cash-book',
    { ...auth, schema: { querystring: reportQuery } } as any,
    (req, reply) => run(reply, async () => reply.send(await build(req))),
  );

  const helpQuery = {
    type: 'object',
    additionalProperties: false,
    properties: { q: text(60), limit: { type: 'string', pattern: '^[0-9]{1,3}$' } },
  } as const;
  const help =
    (
      list: (scope: CashBankScope, search: string, limit: number) => Promise<unknown>,
    ): ((req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    (req, reply) =>
      run(reply, async () => {
        const { q, limit } = queryOf(req) as { q?: string; limit?: string };
        return reply.send(
          await list(scopeOf(req), String(q ?? ''), Math.min(Number(limit) || 20, 100)),
        );
      });
  app.get(
    '/reports/cash-book/accounts',
    { ...auth, schema: { querystring: helpQuery } } as any,
    help((scope, search, limit) => cashBankAccounts(prisma, scope, search, limit)),
  );
  app.get(
    '/reports/cash-book/books',
    { ...auth, schema: { querystring: helpQuery } } as any,
    help((scope, search, limit) => cashBankBooks(prisma, scope, search, limit)),
  );

  app.get(
    '/reports/cash-book/print',
    {
      ...auth,
      schema: {
        querystring: {
          ...reportQuery,
          properties: {
            ...reportQuery.properties,
            format: { type: 'string', enum: ['html', 'pdf'] },
          },
        },
      },
    } as any,
    (req, reply) =>
      run(reply, async () => {
        const { format, ...rest } = queryOf(req);
        const scope = scopeOf(req);
        const result = await cashBankReport(prisma, scope, parseCashBankQuery(rest));
        const company = await cashBankCompany(prisma, scope);
        return sendVoucherDocument(reply, cashBankPrintHtml(result, { company }), {
          format,
          filename: 'cash-bank-report',
        });
      }),
  );

  app.get(
    '/reports/cash-book/export.xlsx',
    { ...auth, schema: { querystring: reportQuery } } as any,
    (req, reply) =>
      run(reply, async () => {
        if (!guard(req, reply, 'print')) return reply;
        const out = await renderXlsx([cashBankSheet(await build(req))], 'cash-bank');
        return reply
          .header('content-type', out.contentType)
          .header('content-disposition', `attachment; filename="${out.fileName}"`)
          .send(out.buffer);
      }),
  );

  app.get(
    '/reports/cash-book/export.csv',
    { ...auth, schema: { querystring: reportQuery } } as any,
    (req, reply) =>
      run(reply, async () => {
        if (!guard(req, reply, 'print')) return reply;
        return reply
          .header('content-type', 'text/csv; charset=utf-8')
          .header('content-disposition', 'attachment; filename="cash-bank.csv"')
          .send(cashBankCsv(await build(req)));
      }),
  );
}
