import { withTxBudget } from '../../shared/txBudget.js';
import { crystalPage, printed, type Item } from '../crystalPage.js';
import { formatColumn } from './engine.js';
import { exportTable, printedBands, type ExportableResult } from './exportRows.js';
import { PRINT_FORMS, type PrintForm } from './printForms.js';
import { rpAllReportHtml } from './reportHtml.js';
import type { RpAllBand, RpAllColumn, RpAllGroup, RpAllRow, RpAllValue } from './types.js';

/**
 * The print of an RP_ALL report as the desktop's Crystal preview draws it (RP_ALL.cs:7665-7677): company, address and
 * title on every page, the two heading lines, and each value at the place, size and colour its template gives
 * (printForms.ts, written from the .rpt files). The figures are those of the screen (exportRows.ts).
 */
export interface PrintCompany {
  name: string;
  address: string;
}

export interface PrintableResult extends ExportableResult {
  template: string;
  title: string;
}

/** CO_MAST name and {@CoAdd}: ADD1 + ' ' + ADD2 + ' ' + ADD3 + ' ' + city + '-' + pin (rpt_xml/PurcReport.xml). */
async function printCompany(
  prisma: any,
  scope: { tenantId: string; coCode: string },
): Promise<PrintCompany> {
  const rows: Record<string, unknown>[] = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_ADD3" AS a3, "CO_CITY" AS city, "CO_PIN" AS pin
           FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
      ),
  );
  const r = rows[0] ?? {};
  const t = (v: unknown): string => String(v ?? '').trim();
  const lines = [t(r.a1), t(r.a2), t(r.a3), t(r.city)].filter(Boolean).join(' ');
  return { name: t(r.n), address: [lines, t(r.pin)].filter(Boolean).join('-') };
}

/** The print of a run: the desktop's layout, or the plain table for a list without a template of its own (Sales Bill). */
export async function rpAllPrintPage(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  result: PrintableResult & { caption: string },
): Promise<string> {
  if (!PRINT_FORMS[result.template]) return rpAllReportHtml(result, exportTable(result));
  return rpAllPrintHtml(result, await printCompany(prisma, scope));
}

export function rpAllPrintHtml(result: PrintableResult, company: PrintCompany): string {
  const form: PrintForm = PRINT_FORMS[result.template]!;
  const columns = new Map(result.columns.map((c) => [c.key, c]));
  const columnOf = (item: Item, level?: string): RpAllColumn | undefined =>
    item.content
      .split(',')
      .map((key) => columns.get(key))
      .find((c) => c !== undefined && (level === undefined || c.level === level));

  const isNumber = (item: Item): boolean => {
    const kind = item.kind === 'F' ? columnOf(item)?.kind : undefined;
    return kind !== undefined && kind !== 'text' && kind !== 'date';
  };
  const page = crystalPage(form, isNumber);
  const line = page.line;
  // Some templates start each party, book or employee on a new page (EnableNewPageBefore), but for the first.
  const newPage = new Set(form.newPage);

  // A figure prints in the number format of its field in the template, which is not always the one of the screen's column.
  const textOf = (column: RpAllColumn, value: RpAllValue, item: Item, where: RpAllBand): string =>
    item.format && isNumber(item) && value !== null && value !== undefined
      ? printed(Number(value), item.format)
      : formatColumn(column, value, where);
  const rowValue = (row: RpAllRow) => (item: Item) => {
    const column = columnOf(item, row.level);
    return column ? textOf(column, row.cells[column.key] ?? null, item, 'row') : undefined;
  };
  const totalValue = (totals: Record<string, number>, where: RpAllBand, item: Item) => {
    const column = columnOf(item);
    const total = column && totals[column.key];
    return column && total !== undefined ? textOf(column, total, item, where) : undefined;
  };
  // The first row under a group holds the fields its bands print beside the sums (voucher number, date, tag).
  const firstRow = new Map<string, RpAllRow>();
  const pathKey = (path: readonly string[]) => path.join('\u0000');
  for (const row of result.rows)
    for (let depth = 1; depth <= row.groupPath.length; depth += 1) {
      const key = pathKey(row.groupPath.slice(0, depth));
      if (!firstRow.has(key)) firstRow.set(key, row);
    }
  const groupValue = (group: RpAllGroup, where: RpAllBand) => (item: Item) => {
    if (item.content === '@key') return group.key;
    if (item.content === '@name')
      return group.label.startsWith(`${group.key} `)
        ? group.label.slice(group.key.length + 1)
        : group.label;
    const total = totalValue(group.totals, where, item);
    if (total !== undefined) return total;
    const first = firstRow.get(pathKey(group.groupPath));
    for (const key of item.content.split(',')) {
      const own = group.cells?.[key] ?? group.fields?.[key];
      if (own !== undefined) return own;
      const column = columns.get(key);
      if (column && first?.cells[key] !== undefined)
        return textOf(column, first.cells[key] ?? null, item, 'row');
    }
    return undefined;
  };

  const voucherOf = new Map(
    result.rows.filter((r) => r.level === 'voucher').map((r) => [r.voucherKey, r]),
  );
  let openVoucher: string | undefined;
  const body = printedBands(result)
    .map((band) => {
      if (band.at === 'grand')
        return line('grand', (item) => totalValue(result.totals, 'grand', item));
      if (band.at !== 'row') {
        const name = `${band.at === 'header' ? 'g' : 'f'}${band.group.depth}`;
        return line(name, groupValue(band.group, band.at), {
          newPage: band.at === 'header' && newPage.has(band.group.depth),
        });
      }
      const { row } = band;
      const opens = row.voucherKey !== openVoucher && voucherOf.get(row.voucherKey);
      openVoucher = row.voucherKey;
      return (
        (opens ? line('vhead', rowValue(opens)) : '') +
        line(row.level, rowValue(row)) +
        (row.level === 'voucher' && Number(row.cells.rofAmt ?? 0) !== 0
          ? line('rof', rowValue(row))
          : '')
      );
    })
    .join('');

  return page.html({
    title: result.title,
    heading: {
      '@company': company.name,
      '@address': company.address,
      '@title': result.title,
    },
    body,
  });
}
