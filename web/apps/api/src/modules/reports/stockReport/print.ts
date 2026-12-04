import { round } from '@datacare/core';
import { withTxBudget } from '../../shared/txBudget.js';
import { escapeHtml } from '../render.js';
import { ddmmyyyy, scopeOf, TITLE_PREFIX, type StockSession } from './index.js';
import { parseStockRequest, type Dimension } from './parse.js';
import { printQuery } from './sql.js';

/**
 * The Stock Report print (desktop RP_STOCK `BtnPrint_Click`, :4015-4246). Every dimension prints one of five Crystal
 * templates, straight from MAIN_STOCK (not from the grid on screen):
 *
 *   Group    GroupStkRpt     main group (@ItemMainGr = ITEM_MAST.IT_TYPE) > GROUP_MAST.GR_NAME > GR_CODE
 *   Product  ProdStkRpt      main group > PRODUCT_MAST.PR_NAME > PR_CODE
 *   Counter  TableStkGwtRpt  MAIN_STOCK.TBL_CODE > main group > PR_CODE, with the Gross Wt columns
 *   Safe     SafeStkSumm     main group > PR_NAME > PR_CODE; every row suppressed, only the main group's own total prints
 *   others   ItemStkRpt      main group > GR_CODE > IT_CODE
 *
 * The group, sort and suppress definitions are read from extraction_output/rpt_xml/<template>.xml: the item, group and
 * product rows are the footers of the innermost group (Section8: code, name, Op / In / Out / Cl Pcs and Net); Section9
 * "Item Group Total" closes a group of ItemStkRpt, Section11 "Main Group Total" closes a main group ("Main Group Total  :"
 * in TableStkGwtRpt), and "Table Total  :" (Section9) closes a counter. Section17 / Section18 (the piece-rate amount
 * lines) are not drawn: nothing in the XML says when they print.
 *
 * Op, In, Out and Cl are the template formulas: Op every row dated before From (signed by ITM_SIGN), In every '+' row
 * and Out every '-' row from From to To whatever its TR_TYPE, Cl every row up to To. The web reads the same rows the
 * screen's filters select (the screen's hidden-item and tag rules included) and adds them up in memory.
 *
 * SafeStkRpt, the layout the desktop opens when the operator answers No to "Safe Wise Summ Report" (:4170-4212), has no
 * file anywhere in the install, so the Safe print is always SafeStkSumm (open question for the owner).
 */
export type StockPrintTemplate =
  'ItemStkRpt' | 'GroupStkRpt' | 'ProdStkRpt' | 'TableStkGwtRpt' | 'SafeStkSumm';

export const stockPrintTemplate = (dimension: Dimension): StockPrintTemplate =>
  dimension === 'group'
    ? 'GroupStkRpt'
    : dimension === 'product'
      ? 'ProdStkRpt'
      : dimension === 'counter'
        ? 'TableStkGwtRpt'
        : dimension === 'safe'
          ? 'SafeStkSumm'
          : 'ItemStkRpt';

/** `@MainGrName` (the template formula); a type the formula does not name prints blank. */
export const MAIN_GROUP_NAMES: Readonly<Record<string, string>> = {
  G: 'Gold',
  D: 'Dimond',
  S: 'Silver',
  C: 'Color Stone',
  E: 'Emetation',
  O: 'Other',
};

export interface StockPrintRow {
  tblCode: string;
  tblName: string;
  itType: string;
  grCode: string;
  grName: string;
  prCode: string;
  prName: string;
  itCode: string;
  itName: string;
  pcsOp: number;
  pcsIn: number;
  pcsOut: number;
  pcsCl: number;
  netOp: number;
  netIn: number;
  netOut: number;
  netCl: number;
  gwtOp: number;
  gwtIn: number;
  gwtOut: number;
  gwtCl: number;
}

const FIGURES = [
  'pcsOp',
  'netOp',
  'gwtOp',
  'pcsIn',
  'netIn',
  'gwtIn',
  'pcsOut',
  'netOut',
  'gwtOut',
  'pcsCl',
  'netCl',
  'gwtCl',
] as const;
export type StockPrintSums = Record<(typeof FIGURES)[number], number>;

const emptySums = (): StockPrintSums =>
  Object.fromEntries(FIGURES.map((k) => [k, 0])) as StockPrintSums;
function sumOf(rows: ReadonlyArray<StockPrintRow>): StockPrintSums {
  const out = emptySums();
  for (const r of rows) for (const k of FIGURES) out[k] = round(out[k] + (Number(r[k]) || 0), 3);
  return out;
}

/** One printed line: a footer of the innermost group (code and name) with its sums. */
export interface StockPrintLine {
  code: string;
  name: string;
  sums: StockPrintSums;
}
export interface StockPrintSubGroup {
  /** The group header text (ItemStkRpt: GR_NAME), blank where the template suppresses it. */
  header: string;
  lines: StockPrintLine[];
  /** "Item Group Total" (ItemStkRpt only). */
  total: StockPrintSums | null;
}
export interface StockPrintMain {
  itType: string;
  name: string;
  subGroups: StockPrintSubGroup[];
  total: StockPrintSums;
}
export interface StockPrintCounter {
  code: string;
  name: string;
  mains: StockPrintMain[];
  total: StockPrintSums;
}
export interface StockPrintModel {
  template: StockPrintTemplate;
  /** Counter print only: the counters; every other template has `mains`. */
  counters: StockPrintCounter[];
  mains: StockPrintMain[];
}

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function bucket<T>(rows: ReadonlyArray<T>, key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}
const sortedKeys = (m: Map<string, unknown>) => [...m.keys()].sort(byKey);
/** The innermost group a template adds its rows up by, and what each line says. */
const lineOf = (
  template: StockPrintTemplate,
): { key: (r: StockPrintRow) => string; line: (rows: StockPrintRow[]) => StockPrintLine } => {
  const pick = (code: keyof StockPrintRow, name: keyof StockPrintRow) => ({
    key: (r: StockPrintRow) => String(r[code]),
    line: (rows: StockPrintRow[]): StockPrintLine => ({
      code: String(rows[0]![code]),
      name: String(rows[0]![name]),
      sums: sumOf(rows),
    }),
  });
  if (template === 'GroupStkRpt') return pick('grCode', 'grName');
  if (template === 'ItemStkRpt') return pick('itCode', 'itName');
  return pick('prCode', 'prName');
};

function mainsOf(template: StockPrintTemplate, rows: StockPrintRow[]): StockPrintMain[] {
  const lines = lineOf(template);
  const byType = bucket(rows, (r) => r.itType);
  return sortedKeys(byType).map((itType): StockPrintMain => {
    const inType = byType.get(itType)!;
    // The group above the lines: ItemStkRpt GR_CODE (header GR_NAME); GroupStkRpt GR_NAME and ProdStkRpt / Safe /
    // Counter PR_NAME carry no totals of their own (their footer is the line).
    const outer =
      template === 'ItemStkRpt'
        ? bucket(inType, (r) => r.grCode)
        : template === 'GroupStkRpt'
          ? bucket(inType, (r) => r.grName)
          : bucket(inType, (r) => r.prName);
    const subGroups = sortedKeys(outer).map((k): StockPrintSubGroup => {
      const inGroup = outer.get(k)!;
      const byLine = bucket(inGroup, lines.key);
      return {
        header: template === 'ItemStkRpt' ? inGroup[0]!.grName : '',
        lines: sortedKeys(byLine).map((lk) => lines.line(byLine.get(lk)!)),
        total: template === 'ItemStkRpt' ? sumOf(inGroup) : null,
      };
    });
    return { itType, name: MAIN_GROUP_NAMES[itType] ?? '', subGroups, total: sumOf(inType) };
  });
}

export function buildStockPrint(
  template: StockPrintTemplate,
  rows: ReadonlyArray<StockPrintRow>,
): StockPrintModel {
  if (template !== 'TableStkGwtRpt')
    return { template, counters: [], mains: mainsOf(template, [...rows]) };
  const byCounter = bucket([...rows], (r) => r.tblCode);
  const counters = sortedKeys(byCounter).map((code): StockPrintCounter => {
    const inCounter = byCounter.get(code)!;
    return {
      code,
      name: inCounter[0]!.tblName,
      mains: mainsOf(template, inCounter),
      total: sumOf(inCounter),
    };
  });
  return { template, counters, mains: [] };
}

export interface StockPrintDocument {
  title: string;
  template: StockPrintTemplate;
  company: string;
  model: StockPrintModel;
}

export async function stockPrint(
  prisma: any,
  session: StockSession,
  rawQuery: Record<string, unknown>,
): Promise<StockPrintDocument> {
  const request = parseStockRequest(rawQuery);
  return withTxBudget(prisma, session.tenantId, 'read', async (tx: any) => {
    const scope = await scopeOf(tx, session);
    const q = printQuery(scope, request.filters);
    const raw: Record<string, unknown>[] = await tx.$queryRawUnsafe(q.text, ...q.values);
    const rows = raw.map((r) => {
      const row: Record<string, unknown> = { ...r };
      for (const k of FIGURES) row[k] = round(Number(r[k]) || 0, 3);
      return row as unknown as StockPrintRow;
    });
    const [co] = await tx.$queryRawUnsafe(
      `SELECT "CO_NAME" AS name FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      session.tenantId,
      session.coCode,
    );
    const template = stockPrintTemplate(request.dimension);
    return {
      // RptTitel = text + From + " To " + To (RP_STOCK.cs:4224).
      title: `${TITLE_PREFIX[request.dimension]}${ddmmyyyy(request.filters.fromDate)} To ${ddmmyyyy(request.filters.toDate)}`,
      template,
      company: String(co?.name ?? ''),
      model: buildStockPrint(template, rows),
    };
  });
}

const qty = (n: number) =>
  String(Math.round(n * 1000) / 1000 === Math.trunc(n) ? Math.trunc(n) : n);
const wt = (n: number) =>
  Number(n).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const td = (text: string, num = false) =>
  `<td${num ? ' class="num"' : ''}>${escapeHtml(text)}</td>`;

/** The columns in the template's header order: Op, In, Out, Cl (Pcs then Net); the counter adds a Gwt after each Net. */
function figureCells(s: StockPrintSums, gross: boolean): string {
  const cells: string[] = [];
  for (const p of ['Op', 'In', 'Out', 'Cl'] as const) {
    cells.push(td(qty(s[`pcs${p}`]), true), td(wt(s[`net${p}`]), true));
    if (gross) cells.push(td(wt(s[`gwt${p}`]), true));
  }
  return cells.join('');
}

export function stockPrintHtml(doc: StockPrintDocument): string {
  const gross = doc.template === 'TableStkGwtRpt';
  const span = 2 + (gross ? 12 : 8);
  const lines: string[] = [];
  const mainRows = (mains: StockPrintMain[], totalLabel: string) => {
    for (const main of mains) {
      const safe = doc.template === 'SafeStkSumm';
      // Section4 (the main group header) prints in every template but the counter's and Safe's, which suppress it.
      if (!gross && !safe)
        lines.push(
          `<tr data-row="main"><th colspan="${span}" class="sub">${escapeHtml(main.name)}</th></tr>`,
        );
      // SafeStkSumm suppresses every group and line, so only the main group's total prints (Section11).
      if (!safe)
        for (const sub of main.subGroups) {
          if (sub.header)
            lines.push(
              `<tr data-row="group"><th colspan="${span}" class="sub">${escapeHtml(sub.header)}</th></tr>`,
            );
          for (const l of sub.lines)
            lines.push(
              `<tr data-row="line">${td(l.code)}${td(l.name)}${figureCells(l.sums, gross)}</tr>`,
            );
          if (sub.total)
            lines.push(
              `<tr data-row="group-total" class="total"><td colspan="2">Item Group Total</td>${figureCells(sub.total, gross)}</tr>`,
            );
        }
      const label = safe ? main.name : totalLabel;
      lines.push(
        `<tr data-row="main-total" class="total"><td colspan="2">${escapeHtml(label)}</td>${figureCells(main.total, gross)}</tr>`,
      );
    }
  };
  if (gross) {
    for (const c of doc.model.counters) {
      lines.push(
        `<tr data-row="counter"><th colspan="${span}">${escapeHtml(c.name || c.code)}</th></tr>`,
      );
      mainRows(c.mains, 'Main Group Total  :');
      lines.push(
        `<tr data-row="counter-total" class="total"><td colspan="2">Table Total  :</td>${figureCells(c.total, true)}</tr>`,
      );
    }
  } else mainRows(doc.model.mains, 'Main Group Total ');
  const head = (
    gross
      ? [
          'Code',
          'Item Name',
          'Op Pcs',
          'Op Net',
          'Op Gwt',
          'In Pcs',
          'In Net',
          'In Gwt',
          'Out Pcs',
          'Out Net',
          'Out Gwt',
          'Cl. Pcs',
          'Cl. Net',
          'Cl. Gwt',
        ]
      : [
          'Code',
          'Item Name',
          'Op Pcs',
          'Op Net',
          'In Pcs',
          'In Net',
          'Out Pcs',
          'Out Net',
          'Cl. Pcs',
          'Cl. Net',
        ]
  )
    .map((h, i) => `<th${i >= 2 ? ' class="num"' : ''}>${escapeHtml(h)}</th>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title><style>
body{font:12px Arial,Helvetica,sans-serif;color:#111;margin:16px}
h1{font-size:15px;margin:0}h2{font-size:17px;margin:2px 0 10px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 5px;white-space:nowrap}
thead th{background:#eee;text-align:left}td.num,th.num{text-align:right}
tr[data-row="counter"] th{background:#dde6f0;text-align:left}th.sub{background:#f2f2f2;text-align:left}
tr.total td{font-weight:bold;background:#f5f5f5}
@page{size:A4 landscape}@media print{body{margin:0}}
</style></head><body data-template="${escapeHtml(doc.template)}">
<h1 data-testid="print-company">${escapeHtml(doc.company)}</h1>
<h2 data-testid="print-title">${escapeHtml(doc.title)}</h2>
<table data-testid="print-table"><thead><tr>${head}</tr></thead><tbody>${lines.join('')}</tbody></table>
</body></html>`;
}
