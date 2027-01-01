import type { FastifyReply } from 'fastify';
import {
  formatDesktopDate,
  masterPrintCell,
  masterPrintIsFigure,
  type MasterPrintSpec,
} from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { businessToday } from '../shared/businessClock.js';
import { esc } from './docChrome.js';
import { sendVoucherDocument } from './voucherPrint.js';

/**
 * G30 (WP-P1, D8): the five master prints as server-built web documents.
 *
 * Each master form's Print checks the print right and opens UT_REPORT with its Crystal file and record selection:
 * Party `AcMast` (MS_ACCT.cs:6688-6702), Address `PartyMast` with `{ADD_MAST.CO_CODE}` and `{ADD_MAST.LC_CODE}`
 * (MS_ADD_MAST.cs:3675-3689), Employee `EmpMast` with `{EMP_MAST.CO_CODE}` (MS_EMP.cs:1585-1599), Tax `TaxMast` with
 * `{TAX_MAST.CO_CODE}` (MS_TAX.cs:1958-1972) and Group `GroupMast` with `{GROUP_MAST.CO_CODE}` (MS_GROUP.cs:1810-1824).
 * UT_REPORT loads `Report\<name>.rpt` and applies the formula (UT_REPORT.cs:254-255). The five .rpt files are not in
 * the repository (K01), so D8 applies: the document prints the rows the selection formula picks, in the master's code
 * order, with the columns of the list on the screen (core masterPrints.ts), under the company name and the report's name, and the row count.
 */
export function masterPrintHtml(
  spec: MasterPrintSpec,
  rows: Array<Record<string, unknown>>,
  context: { company: string; date: string },
): string {
  const head = spec.columns
    .map((c) => `<th${masterPrintIsFigure(c) ? ' class="r"' : ''}>${esc(c.caption)}</th>`)
    .join('');
  const body = rows
    .map(
      (row) =>
        '<tr>' +
        spec.columns
          .map(
            (c) =>
              `<td${masterPrintIsFigure(c) ? ' class="r"' : ''}>${esc(masterPrintCell(row, c))}</td>`,
          )
          .join('') +
        '</tr>',
    )
    .join('');
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(spec.title)}</title><style>` +
    `body{font-family:Arial,sans-serif;font-size:10.5px;color:#111;margin:18px;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:16px;margin:0}` +
    `h2{font-size:13px;margin:4px 0 2px}.sub{font-size:10px;color:#444;margin-bottom:10px}` +
    `table{border-collapse:collapse;width:100%}th,td{padding:3px 6px;text-align:left;border-bottom:1px solid #ddd}` +
    `th{border-bottom:1px solid #333;background:#f1f5f9}td.r,th.r{text-align:right}tfoot td{font-weight:700;border-top:1px solid #333}` +
    `@page{size:A4;margin:12mm}@media print{.noprint{display:none}}</style></head><body>` +
    `<div class="noprint" style="margin-bottom:8px"><button onclick="window.print()">Print</button></div>` +
    `<h1>${esc(context.company)}</h1><h2>${esc(spec.title)}</h2>` +
    `<div class="sub">${esc(spec.report)} · ${esc(context.date)}</div>` +
    `<table data-report="${esc(spec.report)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>` +
    `<tfoot><tr><td colspan="${spec.columns.length}">Records : ${rows.length}</td></tr></tfoot></table>` +
    `</body></html>`
  );
}

/**
 * The master print response: `format=html` or `format=pdf` returns the document, no format the rows as JSON (the
 * screen's on-screen list). The company name is CO_MAST.CO_NAME of the session company.
 */
export async function answerMasterPrint(
  reply: FastifyReply,
  prisma: any,
  scope: { tenantId: string; coCode: string },
  format: unknown,
  spec: MasterPrintSpec,
  rows: Array<Record<string, unknown>>,
): Promise<unknown> {
  if (format !== 'html' && format !== 'pdf') return { rows };
  const company = await withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [row]: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("CO_NAME",'') name FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    return String(row?.name ?? '');
  });
  const html = masterPrintHtml(spec, rows, {
    company,
    date: formatDesktopDate(businessToday()),
  });
  return sendVoucherDocument(reply, html, {
    format,
    filename: spec.report,
  });
}
