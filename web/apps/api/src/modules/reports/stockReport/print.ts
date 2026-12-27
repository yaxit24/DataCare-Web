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
 *   Counter  TableStkGwtRpt  MAIN_STOCK.TBL_CODE > main group > PR_CODE (no PR_NAME group), with the Gross Wt columns
 *   Safe     SafeStkSumm     @ItemMainGr and @MainGrName are ITEM_MAST.SAFE_NAME (blank = MAIN, :3652): one total row per
 *                            safe, every group and line suppressed
 *   others   ItemStkRpt      main group > GR_CODE > IT_CODE
 *
 * The group, sort and suppress definitions are read from extraction_output/rpt_xml/<template>.xml: the item, group and
 * product rows are the footers of the innermost group (Section8: code, name, Op / In / Out / Cl Pcs and Net); Section9
 * "Item Group Total" closes a group of ItemStkRpt, Section11 closes a main group ("Main Group Total " in ItemStkRpt,
 * "Item Group Total" in Group and Product, "Main Group Total  :" in TableStkGwtRpt), and "Table Total  :" (Section9)
 * closes a counter. Piece-rate items: SectionAreaConditionFormulas suppress Section8 when ITEM_MAST.RATE_TYPE = 'P' and
 * show Section17 (the same Pcs, with the sums of @PcsOpAmt ... @PcsClAmt in the Net positions) instead; the main group
 * footer swaps Section11 for Section18 the same way. Crystal reads those conditions on the group's last record, the
 * sort being VCH_DATE, so a group takes the rate type of the item moved last.
 *
 * Op, In, Out and Cl are the template formulas: Op every row dated before From (signed by ITM_SIGN), In every '+' row
 * and Out every '-' row from From to To whatever its TR_TYPE, Cl every row up to To. The rows are the desktop's own
 * record selection (RP_STOCK.cs:4121-4165, sql.ts `printWhere`), not the screen's: the account, tag number, item code,
 * design number and hidden-item rule do not narrow the print.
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
  safeName: string;
  rateType: string;
  lastDate: string;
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
  amtOp: number;
  amtIn: number;
  amtOut: number;
  amtCl: number;
}

const FIGURES = [
  'pcsOp',
  'netOp',
  'gwtOp',
  'amtOp',
  'pcsIn',
  'netIn',
  'gwtIn',
  'amtIn',
  'pcsOut',
  'netOut',
  'gwtOut',
  'amtOut',
  'pcsCl',
  'netCl',
  'gwtCl',
  'amtCl',
] as const;
export type StockPrintSums = Record<(typeof FIGURES)[number], number>;

const emptySums = (): StockPrintSums =>
  Object.fromEntries(FIGURES.map((k) => [k, 0])) as StockPrintSums;
function sumOf(rows: ReadonlyArray<StockPrintRow>): StockPrintSums {
  const out = emptySums();
  for (const r of rows) for (const k of FIGURES) out[k] = round(out[k] + (Number(r[k]) || 0), 3);
  return out;
}
/**
 * The template's `ITEM_MAST.RATE_TYPE = 'P'` footer condition: Crystal reads it on the last record of the group, and the
 * records run in VCH_DATE order, so it is the rate type of the item moved last (a later item row wins a tie).
 */
const pieceRate = (rows: ReadonlyArray<StockPrintRow>): boolean => {
  let last: StockPrintRow | undefined;
  for (const r of rows) if (!last || r.lastDate >= last.lastDate) last = r;
  return last?.rateType === 'P';
};

/** One printed line: a footer of the innermost group (code and name) with its sums. */
export interface StockPrintLine {
  code: string;
  name: string;
  sums: StockPrintSums;
  /** RATE_TYPE = 'P': Section17 (amounts in the Net positions) replaces Section8. */
  piece: boolean;
}
export interface StockPrintSubGroup {
  /** The group header text (ItemStkRpt: GR_NAME), blank where the template has none. */
  header: string;
  lines: StockPrintLine[];
  /** "Item Group Total" (ItemStkRpt only). */
  total: StockPrintSums | null;
}
export interface StockPrintMain {
  /** The item type (Item, Group, Product, Counter) or, for SafeStkSumm, the safe. */
  key: string;
  name: string;
  subGroups: StockPrintSubGroup[];
  total: StockPrintSums;
  /** Section18 (Amt) replaces Section11 (Net) in the main group's footer. */
  piece: boolean;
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
      // TableStkGwtRpt has no Section17: its lines are always Section8.
      piece: template !== 'TableStkGwtRpt' && pieceRate(rows),
    }),
  });
  if (template === 'GroupStkRpt') return pick('grCode', 'grName');
  if (template === 'ItemStkRpt') return pick('itCode', 'itName');
  return pick('prCode', 'prName');
};

function mainsOf(template: StockPrintTemplate, rows: StockPrintRow[]): StockPrintMain[] {
  const lines = lineOf(template);
  // The first group of the template: @ItemMainGr, which is ITEM_MAST.IT_TYPE, or the safe in SafeStkSumm.
  const safe = template === 'SafeStkSumm';
  const byMain = bucket(rows, (r) => (safe ? r.safeName : r.itType));
  return sortedKeys(byMain).map((key): StockPrintMain => {
    const inMain = byMain.get(key)!;
    // The group above the lines: ItemStkRpt GR_CODE (header GR_NAME); GroupStkRpt GR_NAME; ProdStkRpt and Safe PR_NAME.
    // TableStkGwtRpt has none: its lines are sorted by PR_CODE alone.
    const outer =
      template === 'ItemStkRpt'
        ? bucket(inMain, (r) => r.grCode)
        : template === 'GroupStkRpt'
          ? bucket(inMain, (r) => r.grName)
          : template === 'TableStkGwtRpt'
            ? bucket(inMain, () => '')
            : bucket(inMain, (r) => r.prName);
    const subGroups = sortedKeys(outer).map((k): StockPrintSubGroup => {
      const inGroup = outer.get(k)!;
      const byLine = bucket(inGroup, lines.key);
      return {
        header: template === 'ItemStkRpt' ? inGroup[0]!.grName : '',
        lines: sortedKeys(byLine).map((lk) => lines.line(byLine.get(lk)!)),
        total: template === 'ItemStkRpt' ? sumOf(inGroup) : null,
      };
    });
    return {
      key,
      name: safe ? key : (MAIN_GROUP_NAMES[key] ?? ''),
      subGroups,
      total: sumOf(inMain),
      piece: !safe && pieceRate(inMain),
    };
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

const td = (text: string, num = false) =>
  `<td${num ? ' class="num"' : ''}>${escapeHtml(text)}</td>`;
/** A line prints a zero as `-`, a total as 0 or 0.000; no figure has a thousands comma (F3-p7-stk-print-desk.png). */
const figure = (n: number, places: number, line: boolean) => {
  const v = round(n, places);
  return td(line && v === 0 ? '-' : v.toFixed(places), true);
};

/**
 * The columns in the template's header order: Op, In, Out, Cl, each Pcs then Net; the counter print has its Gwt between
 * the two (TableStkGwtRpt.xml Section3). A piece-rate footer (Section17 / Section18) shows the amount sums in the Net
 * positions.
 */
function figureCells(s: StockPrintSums, gross: boolean, piece: boolean, line: boolean): string {
  const cells: string[] = [];
  for (const p of ['Op', 'In', 'Out', 'Cl'] as const) {
    cells.push(figure(s[`pcs${p}`], 0, line));
    if (gross) cells.push(figure(s[`gwt${p}`], 3, line));
    cells.push(piece ? figure(s[`amt${p}`], 2, line) : figure(s[`net${p}`], 3, line));
  }
  return cells.join('');
}

const HEAD = ['Op Pcs', 'Op Net', 'In Pcs', 'In Net', 'Out Pcs', 'Out Net', 'Cl. Pcs', 'Cl. Net'];
// prettier-ignore
const HEAD_GROSS = [
  'Op Pcs', 'Op Gwt', 'Op Net', 'In Pcs', 'In Gwt', 'In Net',
  'Out Pcs', 'Out. Gwt', 'Out Net', 'Cl. Pcs', 'Cl. Gwt', 'Cl. Net',
];

export function stockPrintHtml(doc: StockPrintDocument): string {
  const gross = doc.template === 'TableStkGwtRpt';
  const safe = doc.template === 'SafeStkSumm';
  const span = 2 + (gross ? 12 : 8);
  const lines: string[] = [];
  /** Code and Item Name stand after the figures, but before them on the counter print (Section3 of each file). */
  const row = (
    kind: string,
    names: string,
    sums: StockPrintSums,
    { piece = false, cls = '' } = {},
  ) => {
    const cells = figureCells(sums, gross, piece, kind === 'line');
    lines.push(
      `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}${piece ? ' data-piece="Y"' : ''}>${gross ? names + cells : cells + names}</tr>`,
    );
  };
  const head = (kind: string, text: string) =>
    lines.push(
      `<tr data-row="${kind}"><th colspan="${gross ? span : 2}">${escapeHtml(text)}</th>${gross ? '' : '<td></td>'.repeat(span - 2)}</tr>`,
    );
  /** A total's label: under Item Name, with the Code cell empty; one cell on the counter and the safe print. */
  const label = (text: string) =>
    gross
      ? `<td colspan="2" class="num">${escapeHtml(text)}</td>`
      : safe
        ? `<td colspan="2">${escapeHtml(text)}</td>`
        : `<td></td>${td(text)}`;
  const mainRows = (mains: StockPrintMain[]) => {
    for (const main of mains) {
      // Section4 (the main group header) prints in every template but the counter's and Safe's, which suppress it.
      if (!gross && !safe) head('main', main.name);
      // SafeStkSumm suppresses every group and line, so only the safe's total prints (Section11).
      if (!safe)
        for (const sub of main.subGroups) {
          if (sub.header) head('group', sub.header);
          for (const l of sub.lines)
            row('line', td(l.code) + td(l.name), l.sums, { piece: l.piece });
          if (sub.total) row('group-total', label('Item Group Total'), sub.total, { cls: 'total' });
        }
      // Section11 (Net) or, for a piece-rate last record, Section18 (Amt). The label: ItemStkRpt "Main Group Total ";
      // Group and Product Section11 "Item Group Total" and Section18 "Main Group Total "; the counter "Main Group Total  :"
      // (Section18 has no text); SafeStkSumm the safe's name.
      const text = safe
        ? main.name
        : gross
          ? main.piece
            ? ''
            : 'Main Group Total  :'
          : doc.template === 'ItemStkRpt' || main.piece
            ? 'Main Group Total '
            : 'Item Group Total';
      row('main-total', label(text), main.total, { piece: main.piece, cls: 'total' });
    }
  };
  if (gross) {
    for (const c of doc.model.counters) {
      head('counter', c.name || c.code);
      mainRows(c.mains);
      row('counter-total', label('Table Total  :'), c.total, { cls: 'total' });
    }
  } else mainRows(doc.model.mains);
  const figures = (gross ? HEAD_GROSS : HEAD).map((h) => `<th class="num">${h}</th>`).join('');
  const names = '<th>Code</th><th>Item Name</th>';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title><style>
@page{size:A4${gross ? ' landscape' : ''};margin:10mm;@top-right{content:counter(page);font:9pt Arial}}
body{font:9pt Arial,Helvetica,sans-serif;color:#000;margin:0}
h1{font-size:14pt;margin:0;text-align:center}h2{font-size:10pt;margin:2px 0 4px;text-align:center}
table{border-collapse:collapse;width:100%;border:1px solid #000}th,td{padding:3px 5px;white-space:nowrap;text-align:left;font-weight:normal}
thead th{border-bottom:1px solid #000}td.num,th.num{text-align:right}tr{page-break-inside:avoid}
${gross ? '' : 'thead th:nth-child(2n):not(:last-child),tr[data-row="line"] td:nth-child(2n):not(:last-child),tr.total td:nth-child(2n):not(:last-child),tr[data-row="main"] td:nth-child(2n+1):not(:last-child),tr[data-row="group"] td:nth-child(2n+1):not(:last-child){border-right:1px solid #000}'}
tr[data-row="line"] td{border-bottom:1px solid #999}
tr[data-row="main"] th{font-size:10pt;font-weight:bold;color:#000080;border-right:1px solid #000}
tr[data-row="group"] th,tr[data-row="counter"] th{font-weight:bold;color:#800000}tr[data-row="group"] th{border-right:1px solid #000}
tr.total td{font-weight:bold;color:#800000;border-top:1px solid #000}tr[data-row="main-total"] td{color:#000080}
</style></head><body data-template="${escapeHtml(doc.template)}">
<h1 data-testid="print-company">${escapeHtml(doc.company)}</h1>
<h2 data-testid="print-title">${escapeHtml(doc.title)}</h2>
<table data-testid="print-table"><thead><tr>${gross ? names + figures : figures + names}</tr></thead><tbody>${lines.join('')}</tbody></table>
</body></html>`;
}
