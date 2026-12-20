import type { Tx } from '@datacare/db';
import { quoteIdent } from '../security/sql.js';
import { tableColumnsTx } from '../shared/schemaCatalog.js';
import type { StockSettings } from './stockRefreshSpecs.js';

/**
 * The corrections the desktop's Stock button makes to the voucher lines BEFORE it rebuilds the stock
 * (`btnStock_Click`, `MS_UPDATE.cs:2680-2898`), applied by the check to the lines it reads (WP-D3F, G109). The three it
 * makes to the rebuilt stock rows AFTER (`:2829`, `:2830`, `:3047`) are applied to the rows the check builds
 * (`stockRefresh.ts`).
 *
 * The check builds the stock rows from the lines as stored. Where the desktop would first change a value a stock row
 * is built from, the check makes the same change in what it reads (never in the database), so the rows it expects are
 * the rows the desktop would write, and a voucher whose stored stock was built from the uncorrected value is reported
 * as different. Where the desktop's result is not set by the line itself (it updates every line of a tag from one of
 * them, in an order SQL Server does not fix, or it renumbers a serial of 0) the line is marked, and its voucher is
 * reported `unverified` with the desktop line: never a match, never a guess.
 *
 * `CORRECTIONS` says, for each of the button's UPDATE statements, what the check does with it; the coverage test proves
 * the list is exactly the button's UPDATE statements. `correctedSourceTx` is the SQL: one read-only sub-select per source
 * table, with the corrected value in place of the stored one and the reasons a line is not settled in `__unsure`.
 *
 * Deliberate differences from the desktop text: the corrections read and change only the session's tenant and company
 * (the desktop's `OR TBL_CODE = ''` and its unaliased `UPDATE APR_DETL ... FROM APR_DETL AS B` reach every company of
 * the database, a weakness not to port). A value compares without trailing blanks, as SQL Server compares; a line is
 * matched to its tag by the exact tag number, so the lookup can use the tag index.
 */

/**
 * `applied`: the check makes the same change to the line before it builds the stock.
 * `unverified`: the desktop's result depends on the order it visits rows or renumbers a serial; such a voucher is not checked.
 * `no-stock`: it changes a column no stock builder reads.
 * `not-lite`: it changes only rows of voucher types the Lite edition does not make.
 * `edition`: it runs only in the Advance and Enterprise editions (`MsSoftType` A or E).
 * `vendor`: it runs only for one customer's registration (`SSRegSrNo`).
 * `never-run`: the statement is assigned and never executed.
 */
export type CorrectionEffect =
  'applied' | 'unverified' | 'no-stock' | 'not-lite' | 'edition' | 'vendor' | 'never-run';

export interface CorrectionStatement {
  /** `MS_UPDATE.cs` line of the UPDATE. */
  line: number;
  effect: CorrectionEffect;
  /** What it changes, for the maintainer. */
  desktop: string;
}

type Row = readonly [line: number, effect: CorrectionEffect, desktop: string];
const ROWS: readonly Row[] = [
  [
    2695,
    'applied',
    'BAR_DETL.ITM_FINE = net x (touch + wastage) / 100 where the fine is 0 or less',
  ],
  [2697, 'applied', "SL_DETL_RTN.ITM_FINE = that fine for the tag's return lines"],
  [2704, 'no-stock', "BAR_DETL.TAG_SRNO = 1 in book '218'"],
  [2705, 'applied', "BAR_DETL.TAG_NO = 'N' where blank"],
  [2708, 'no-stock', 'BAR_DETL.TAG_SRNO from the last 4 characters of the tag'],
  [2712, 'no-stock', 'BAR_DETL.TAG_SRNO from the last 5 characters of the tag'],
  [2715, 'applied', 'BAR_DETL.KR_NET_WT = ITM_NWT where 0'],
  [
    2721,
    'applied',
    'BAR_DETL karigar net, touch, wastage and fine from the tag where the karigar fine is 0 or less',
  ],
  [2726, 'applied', "RATE_CUT_ISU.KR_FINE = the tag's karigar fine"],
  [2728, 'applied', "SL_DETL.KR_FINE = the tag's karigar fine"],
  [2732, 'edition', 'BAR_DETL.DATA_TYPE from the book of the sale'],
  [2734, 'edition', 'BAR_DETL.DATA_TYPE from the book of the wholesale'],
  [2736, 'edition', 'BAR_DETL.DATA_TYPE from the book of the tag cancel'],
  [2738, 'edition', 'BAR_DETL.DATA_TYPE from the book of the labour issue'],
  [2740, 'edition', 'BAR_DETL.DATA_TYPE from the book of the sales order'],
  [2742, 'edition', 'BAR_DETL.DATA_TYPE from the book of the karigar voucher'],
  [2745, 'no-stock', "BAR_DETL.EMP_ISU = 'N' where blank"],
  [2746, 'applied', "BAR_DETL.DATA_TYPE = 'A' where blank"],
  [2747, 'not-lite', "LBR_ISU_DETL.TAG_NO = 'N' where blank"],
  [2748, 'not-lite', "KR_DETL.TAG_NO = 'N' where blank"],
  [2749, 'applied', "APR_DETL.TAG_NO = 'N' where blank"],
  [2750, 'no-stock', "BAR_DETL.APR_ISU = 'N' where blank"],
  [2751, 'applied', "BAR_CAN_DETL.TAG_NO = 'N' where blank"],
  [2752, 'applied', "BAR_CAN_DETL.TAG_NO = 'N' where 5 characters or fewer"],
  [
    2760,
    'unverified',
    'BAR_DETL.VCH_SRNO renumbered where 0, with PR_CODE, IT_TYPE, TAG_TYPE from the item',
  ],
  [2761, 'unverified', 'BAR_IDTL.VCH_SRNO renumbered where its tag is renumbered'],
  [2765, 'unverified', 'BAR_DETL PR_CODE, IT_TYPE and TAG_TYPE from the item where blank'],
  [2780, 'no-stock', 'MAIN_STOCK.VCH_SRNO of an out row with serial 0 (the row is rebuilt next)'],
  [2781, 'applied', 'SL_DETL.VCH_SRNO from the tag where its stock row has serial 0'],
  [2782, 'applied', 'BAR_CAN_DETL.VCH_SRNO from the tag where its stock row has serial 0'],
  [2783, 'applied', 'RATE_CUT_ISU.VCH_SRNO from the tag where its stock row has serial 0'],
  [2784, 'not-lite', 'LBR_ISU_DETL.VCH_SRNO from the tag where its stock row has serial 0'],
  [2785, 'applied', 'APR_DETL.VCH_SRNO from the tag where its stock row has serial 0'],
  [2791, 'not-lite', "APR_DETL flags of tagged 'EMP ISU' lines reset"],
  [2793, 'not-lite', "APR_DETL issue reference of 'EMP ISU' lines of book '505' cleared"],
  [2795, 'no-stock', "BAR_DETL.EMP_ISU = 'N' for every tag"],
  [2797, 'unverified', "APR_DETL.OLD_SRNO = SR_NO, every line, when tagged 'EMP REC' lines exist"],
  [2799, 'not-lite', "APR_DETL.ITM_PCS of tagged 'EMP ISU' lines from the tag"],
  [2801, 'unverified', "APR_DETL issue flags and pieces from the 'EMP REC' lines that return them"],
  [2803, 'not-lite', "APR_DETL 'EMP ISU' flags from 'TOUR SALES' lines"],
  [2805, 'no-stock', "BAR_DETL.EMP_ISU = 'Y' for tags still on an 'EMP ISU' line"],
  [2809, 'applied', 'SL_DETL.TAG_GWT = ITM_GWT where 0 (stock view NEW only)'],
  [2811, 'applied', 'SL_DETL.TAG_NWT = ITM_NWT where 0 (stock view NEW only)'],
  [2814, 'not-lite', "LBR_REC_DETL.TAG_NO = 'N' where blank"],
  [2817, 'vendor', "BAR_CAN_DETL.TBL_POSTING = 'Y' in book '133' (registration VK178NEVK)"],
  [2826, 'edition', 'MAIN_STOCK.DATA_TYPE from the tag after the rebuild'],
  [2829, 'applied', "MAIN_STOCK.ITM_SIZE = '' where NULL, after the rebuild"],
  [2830, 'applied', "MAIN_STOCK.DESIGN_NO = '' where NULL, after the rebuild"],
  [2840, 'vendor', 'MAIN_STOCK.KR_NWT = ITM_NWT (registration VS021NPVS)'],
  [2841, 'vendor', 'MAIN_STOCK.KR_FINE = ITM_NWT (registration VS021NPVS)'],
  [
    2876,
    'no-stock',
    'BAR_DETL.TAG_SRNO from characters 5-8 of the tag (VB import, location not 00)',
  ],
  [2883, 'vendor', 'BAR_DETL.TAG_SRNO from characters 3-6 of the tag (registration HM573NUPK)'],
  [2886, 'no-stock', 'BAR_DETL.TAG_SRNO from characters 4-7 of the tag (VB import)'],
  [2892, 'never-run', 'BAR_DETL.TAG_SRNO from the last 5 characters (assigned, never executed)'],
  [2896, 'applied', "SL_DETL.TBL_CODE = '001' where blank"],
  [2898, 'unverified', 'BAR_DETL.VCH_SRNO = VCH_NO + CO_BOOK + OLD_SRNO where NULL or 0'],
  [3047, 'applied', "MAIN_STOCK.TBL_CODE = '001' where NULL or blank, after the rebuild"],
];

/** Every UPDATE of the Stock button before and after the rebuild, in source order. */
export const CORRECTIONS: readonly CorrectionStatement[] = ROWS.map(([line, effect, desktop]) => ({
  line,
  effect,
  desktop,
}));

// ---- The SQL -------------------------------------------------------------------------------------------------------

/** The current value of a column of the line being corrected, as an expression. */
type Col = (column: string) => string;

interface Fix {
  /** The `MS_UPDATE.cs` lines it reproduces. */
  lines: readonly number[];
  /** The lines the desktop changes, in the values before this statement. */
  when?: (c: Col) => string;
  /** The new values, each computed from the values before this statement (an UPDATE reads the old row). */
  set?: Readonly<Record<string, (c: Col) => string>>;
  /** The desktop's result for this line is not set by the line: it is marked and its voucher is not checked. */
  unsure?: (c: Col) => string;
  /** The statement runs only under this setting. */
  runs?: (s: StockSettings) => boolean;
}

const q = (alias: string, column: string) => `${alias}.${quoteIdent(column)}`;
/** SQL Server compares text without trailing blanks. */
const same = (a: string, b: string) => `rtrim(${a})=rtrim(${b})`;
/** The scope binds: $1 tenant, $2 company, $3 location, $4 year. */
const SESSION = (alias: string) =>
  `${alias}.tenant_id=$1 AND ${q(alias, 'CO_CODE')}=$2 AND ${q(alias, 'LC_CODE')}=$3`;
const SESSION_YEAR = (alias: string) => `${SESSION(alias)} AND ${q(alias, 'CO_YEAR')}=$4`;

/** The tag rows (BAR_DETL) of a tag and serial in the session year. */
const tagRows = (s: string, c: Col) =>
  `${SESSION_YEAR(s)} AND ${q(s, 'TAG_NO')}=${c('TAG_NO')} AND ${q(s, 'VCH_SRNO')}=${c('VCH_SRNO')}`;
/** `MS_UPDATE.cs:2681`: a tag whose fine weight the desktop recomputes. */
const fineMissing = (r: (column: string) => string) =>
  `(${r('ITM_TOUCH')}+${r('ITM_WEST_PRC')})<>0 AND ${r('ITM_FINE')}<=0`;
/** `MS_UPDATE.cs:2689-2692`: net x (touch + wastage) / 100, 0 without a net weight. */
const fineOf = (r: (column: string) => string) =>
  `round((CASE WHEN coalesce(${r('ITM_NWT')},0)<>0 THEN ${r('ITM_NWT')}*(${r('ITM_TOUCH')}+${r('ITM_WEST_PRC')})/100.0 ELSE 0 END)::numeric,3)`;
const stored = (alias: string) => (column: string) => q(alias, column);

/** A tag row's fine weight after `:2695`, from its own values. */
const fineAfter = (r: (column: string) => string) =>
  `CASE WHEN ${fineMissing(r)} THEN ${fineOf(r)} ELSE ${r('ITM_FINE')} END`;
/** A tag row's karigar fine after `:2721`, from its own values, in the session year only (the statements' scope). */
const karigarFineAfter = (alias: string) => {
  const r = stored(alias);
  return `CASE WHEN ${q(alias, 'CO_YEAR')}=$4 AND (${fineAfter(r)})<>0 AND ${r('KR_FINE')}<=0 THEN ${fineAfter(r)} ELSE ${r('KR_FINE')} END`;
};
/** Another tag row shares this tag and serial, and one of them is corrected: the desktop sets them all from one. */
const sharedTag = (c: Col, corrected: (r: (column: string) => string) => string) =>
  `EXISTS (SELECT 1 FROM "BAR_DETL" s WHERE ${tagRows('s', c)} AND s.row_id<>${c('row_id')}
     AND ((${corrected(stored('s'))}) OR (${corrected(c)})))`;

/** A tag row changed by `:2695` or `:2721`, from its own values. */
const tagCorrected = (r: (column: string) => string) =>
  `((${fineMissing(r)}) OR ((${fineAfter(r)})<>0 AND ${r('KR_FINE')}<=0))`;

/** `:2726`, `:2728`: the karigar fine of the tag the line carries (any year of the location). */
const tagKarigarFine = (c: Col): Fix => {
  const match = `FROM "BAR_DETL" b WHERE ${SESSION('b')} AND ${q('b', 'TAG_NO')}=${c('TAG_NO')} AND ${q('b', 'VCH_SRNO')}=${c('VCH_SRNO')}`;
  return {
    lines: [],
    when: () => `EXISTS (SELECT 1 ${match})`,
    set: { KR_FINE: () => `(SELECT min(${karigarFineAfter('b')}) ${match})` },
    // Two tags with another karigar fine, or a tag the desktop corrects from another row of the same tag first.
    unsure: () =>
      `(SELECT count(DISTINCT coalesce((${karigarFineAfter('b')})::text,'~')) ${match})>1
       OR EXISTS (SELECT 1 ${match} AND ${q('b', 'CO_YEAR')}=$4 AND EXISTS (SELECT 1 FROM "BAR_DETL" s
         WHERE ${SESSION_YEAR('s')} AND ${q('s', 'TAG_NO')}=${q('b', 'TAG_NO')} AND ${q('s', 'VCH_SRNO')}=${q('b', 'VCH_SRNO')}
           AND s.row_id<>b.row_id AND (${tagCorrected(stored('s'))} OR ${tagCorrected(stored('b'))})))`,
  };
};

/**
 * `:2771-2785`: a line whose stored out row (sign '-', serial 0) names a tag takes the serial of the tag row of the same
 * tag and gross weight. The desktop takes the first such tag row SQL Server returns, so two serials are unsure.
 */
const serialFromTag = (c: Col, withBook: boolean): Fix => {
  const out = `EXISTS (SELECT 1 FROM "MAIN_STOCK" m WHERE ${SESSION_YEAR('m')}
     AND ${q('m', 'TAG_NO')}=${c('TAG_NO')} AND rtrim(${q('m', 'TAG_NO')})<>'N' AND ${q('m', 'ITM_SIGN')}='-'
     AND ${q('m', 'VCH_SRNO')}=0 AND ${q('m', 'ITM_GWT')}=${c('ITM_GWT')}
     ${withBook ? `AND ${same(q('m', 'BOOK_NAME'), c('BOOK_NAME'))}` : ''})`;
  const tag = `FROM "BAR_DETL" b WHERE ${SESSION_YEAR('b')} AND ${q('b', 'TAG_NO')}=${c('TAG_NO')}
     AND ${q('b', 'ITM_GWT')}=${c('ITM_GWT')}`;
  return {
    lines: [],
    when: () => `${out} AND EXISTS (SELECT 1 ${tag})`,
    set: { VCH_SRNO: () => `(SELECT min(${q('b', 'VCH_SRNO')}) ${tag})` },
    unsure: () =>
      `${out} AND ((SELECT count(DISTINCT ${q('b', 'VCH_SRNO')}) ${tag})>1
         OR EXISTS (SELECT 1 ${tag} AND coalesce(${q('b', 'VCH_SRNO')},0)=0))`,
  };
};

const BLANK_TAG = (c: Col) => `(${c('TAG_NO')} IS NULL OR rtrim(${c('TAG_NO')})='')`;

/** The fixes of each source table, in the order the desktop runs them. */
function fixesOf(table: string): Array<(c: Col) => Fix> {
  switch (table) {
    case 'BAR_DETL':
      return [
        (c) => ({
          lines: [2695],
          when: () => fineMissing(c),
          set: { ITM_FINE: () => fineOf(c) },
          unsure: () => sharedTag(c, fineMissing),
        }),
        // :2705 runs unless MsRendomTag is 'Y'; the web has no random-tag setting, which the desktop reads as 'N'
        // (MS_OPNCOMP.cs:1288-1290).
        (c) => ({
          lines: [2705],
          when: () => `rtrim(${c('TAG_NO')})=''`,
          set: { TAG_NO: () => `'N'` },
        }),
        (c) => ({
          lines: [2715],
          when: () => `${c('KR_NET_WT')}=0`,
          set: { KR_NET_WT: () => c('ITM_NWT') },
        }),
        (c) => ({
          lines: [2721],
          when: () => `${c('ITM_FINE')}<>0 AND ${c('KR_FINE')}<=0`,
          set: {
            KR_NET_WT: () => c('ITM_NWT'),
            KR_TOUCH: () => c('ITM_TOUCH'),
            KR_WEST_PRC: () => c('ITM_WEST_PRC'),
            KR_FINE: () => c('ITM_FINE'),
          },
          unsure: () => sharedTag(c, (r) => `(${fineAfter(r)})<>0 AND ${r('KR_FINE')}<=0`),
        }),
        (c) => ({
          lines: [2746],
          when: () => `(${c('DATA_TYPE')} IS NULL OR rtrim(${c('DATA_TYPE')})='')`,
          set: { DATA_TYPE: () => `'A'` },
        }),
        (c) => ({
          lines: [2760, 2898],
          unsure: () => `coalesce(${c('VCH_SRNO')},0)=0`,
        }),
      ];
    case 'BAR_IDTL':
      return [
        (c) => ({
          lines: [2761],
          unsure: () =>
            `coalesce(${c('VCH_SRNO')},0)=0 AND EXISTS (SELECT 1 FROM "BAR_DETL" r WHERE ${SESSION('r')}
               AND ${q('r', 'TAG_NO')}=${c('TAG_NO')} AND ${q('r', 'CO_BOOK')}=${c('CO_BOOK')}
               AND ${q('r', 'VCH_NO')}=${c('VCH_NO')} AND coalesce(${q('r', 'VCH_SRNO')},0)=0)`,
        }),
      ];
    case 'SL_DETL_RTN': {
      const sel = (c: Col) =>
        `FROM "BAR_DETL" s WHERE ${tagRows('s', c)} AND ${fineMissing(stored('s'))}`;
      return [
        (c) => ({
          lines: [2697],
          when: () => `EXISTS (SELECT 1 ${sel(c)})`,
          set: { ITM_FINE: () => `(SELECT min(${fineOf(stored('s'))}) ${sel(c)})` },
          unsure: () => `(SELECT count(DISTINCT ${fineOf(stored('s'))}) ${sel(c)})>1`,
        }),
      ];
    }
    case 'SL_DETL':
      return [
        (c) => ({ ...tagKarigarFine(c), lines: [2728] }),
        (c) => ({ ...serialFromTag(c, true), lines: [2781] }),
        (c) => ({
          lines: [2809],
          runs: (s) => s.stockView === 'NEW',
          when: () => `${c('TAG_GWT')}=0`,
          set: { TAG_GWT: () => c('ITM_GWT') },
        }),
        (c) => ({
          lines: [2811],
          runs: (s) => s.stockView === 'NEW',
          when: () => `${c('TAG_NWT')}=0`,
          set: { TAG_NWT: () => c('ITM_NWT') },
        }),
        (c) => ({
          lines: [2896],
          when: () =>
            `((rtrim(${c('TAG_NO')})='N' AND ${c('TBL_CODE')} IS NULL) OR rtrim(${c('TBL_CODE')})='')`,
          set: { TBL_CODE: () => `'001'` },
        }),
      ];
    case 'RATE_CUT_ISU':
      return [
        (c) => ({ ...tagKarigarFine(c), lines: [2726] }),
        (c) => ({ ...serialFromTag(c, true), lines: [2783] }),
      ];
    case 'BAR_CAN_DETL':
      return [
        (c) => ({ lines: [2751], when: () => BLANK_TAG(c), set: { TAG_NO: () => `'N'` } }),
        (c) => ({
          lines: [2752],
          when: () => `length(rtrim(${c('TAG_NO')}))<=5 AND rtrim(${c('TAG_NO')})<>'N'`,
          set: { TAG_NO: () => `'N'` },
        }),
        (c) => ({ ...serialFromTag(c, true), lines: [2782] }),
      ];
    case 'APR_DETL':
      return [
        (c) => ({ lines: [2749], when: () => BLANK_TAG(c), set: { TAG_NO: () => `'N'` } }),
        (c) => ({ ...serialFromTag(c, false), lines: [2785] }),
        // :2797 renumbers OLD_SRNO of EVERY approval line, and :2801 resets the issues an 'EMP REC' line returns, as soon
        // as a tagged 'EMP REC' line exists: a voucher type the Lite edition does not make, so it is not reproduced.
        (c) => ({
          lines: [2797, 2801],
          unsure: () =>
            `EXISTS (SELECT 1 FROM "APR_DETL" e WHERE ${SESSION('e')} AND rtrim(${q('e', 'BOOK_NAME')})='EMP REC'
               AND rtrim(${q('e', 'TAG_NO')})<>'N')`,
        }),
      ];
    default:
      return [];
  }
}

/** The source tables the desktop corrects before it rebuilds. */
export const CORRECTED_TABLES: readonly string[] = [
  'BAR_DETL',
  'BAR_IDTL',
  'SL_DETL_RTN',
  'SL_DETL',
  'RATE_CUT_ISU',
  'BAR_CAN_DETL',
  'APR_DETL',
];

/** Every `MS_UPDATE.cs` line the SQL below reproduces or marks, for the coverage test. */
export const FIXED_LINES: readonly number[] = CORRECTED_TABLES.flatMap((table) =>
  fixesOf(table).flatMap((fix) => [...fix((column) => column).lines]),
);

/**
 * The columns of a source table the desktop's corrections set under the company's settings (an Apply writes these
 * back to the lines it rebuilds the stock of, as the desktop's UPDATEs leave them). Empty for a table it does not correct.
 */
export function correctedColumnsOf(table: string, settings: StockSettings): string[] {
  const columns = new Set<string>();
  for (const make of fixesOf(table)) {
    const fix = make((column) => column);
    if (fix.runs && !fix.runs(settings)) continue;
    for (const column of Object.keys(fix.set ?? {})) columns.add(column);
  }
  return [...columns].sort();
}

const COLUMNS_CACHE = new Map<string, string[]>();

/**
 * The table as the desktop's builders would read it after its corrections: a read-only sub-select with every column
 * of the table (the corrected value in place of the stored one) and `__unsure`, the desktop lines of any correction
 * whose result is not settled for the row (blank when settled). A table the desktop does not correct is read as stored.
 */
export async function correctedSourceTx(
  tx: Tx,
  table: string,
  settings: StockSettings,
): Promise<string> {
  const source = quoteIdent(table);
  if (!CORRECTED_TABLES.includes(table)) return source;
  let columns = COLUMNS_CACHE.get(table);
  if (!columns) {
    columns = [...(await tableColumnsTx(tx, table))].filter((c) => c !== 'tenant_id').sort();
    COLUMNS_CACHE.set(table, columns);
  }
  const known = new Set(columns);
  const current = new Map<string, string>(
    columns.map((column) => [column, column === 'row_id' ? 't.row_id' : q('t', column)]),
  );
  const col: Col = (column) => {
    const expression = current.get(column);
    if (!expression) throw new Error(`${table}.${column} is not a column of the table`);
    return expression;
  };
  const unsure: string[] = [];
  for (const make of fixesOf(table)) {
    const fix = make(col);
    if (fix.runs && !fix.runs(settings)) continue;
    // Every expression of one statement reads the values before it, as an UPDATE does.
    const when = fix.when?.(col);
    const doubt = fix.unsure?.(col);
    const next: Array<[string, string]> = [];
    for (const [column, value] of Object.entries(fix.set ?? {})) {
      if (!known.has(column)) continue;
      next.push([
        column,
        `(CASE WHEN ${when ?? 'true'} THEN ${value(col)} ELSE ${col(column)} END)`,
      ]);
    }
    if (doubt) unsure.push(`CASE WHEN ${doubt} THEN 'MS_UPDATE.cs:${fix.lines.join(',')}' END`);
    for (const [column, expression] of next) current.set(column, expression);
  }
  const list = columns.map((column) =>
    column === 'row_id' ? 't.row_id' : `${col(column)} AS ${quoteIdent(column)}`,
  );
  const reasons = unsure.length ? `concat_ws(' ',${unsure.join(',')})` : `''`;
  return `(SELECT t.tenant_id,${list.join(',')},${reasons} AS "__unsure" FROM ${source} t)`;
}
