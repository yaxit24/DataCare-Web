'use client';
import { useState, type KeyboardEvent } from 'react';
import { round } from '@datacare/core';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { atTextEnd, atTextStart } from '../lib/gridCaret';
import { saleRowBasis } from '../lib/lineRecalc';
import { saleRowTagged } from '../lib/saleLineEdit';

/**
 * The Sales item grid in the desktop's column and Enter order (U209; TR_SALE.cs MSG columns :8733-8970, Enter walk
 * TEXT_ENTRY_KeyDown :11896-13173): Tag, Item, Design, Size, HuId, Pcs, Gross, Ls Wt, Net Wt, Rate, Amount (column 23,
 * computed or typed over: SAL-012), LType, Making/g, LbrAmt, Oth Amt, then Tot Amt, Tax% and Net Amt (columns 35-37,
 * captions :8950-8958), whose Enter goes to the next row (:13138-13158). The columns of `SALE_SETUP_COLUMNS` stand between
 * them, in their desktop place, when the company's column setup shows them (:8963-8979); a shown one is a stop of the walk.
 *
 * Two Enters leave the row, as the desktop's do: Item Enter goes to the Print Name box under the grid (`tItDesc.Focus()`,
 * :12968; the page's `onItemPick`), and Gross Enter to the stone sub-grid (:13104-13112; the page's `onGrossEnter`), whose
 * blank ItCode Enter comes back to Net Wt (:8243-8251). Gross Enter on 0 stays (:13090-13094). Ls Wt is reached by
 * Left / Right or a click; the stone grid's weights fill it.
 *
 * Each cell keeps the `data-grid-column` number it had before (callers and tests address cells by it); the visual
 * order and the Enter / Left / Right walk follow `SALE_GRID_ENTER_ORDER` instead of the numbers.
 */
export const SALE_GRID_COLUMN = {
  itCode: 0,
  tagNo: 1,
  pcs: 2,
  grossWt: 3,
  netWt: 4,
  touch: 5,
  rate: 6,
  making: 7,
  designNo: 8,
  itmSize: 9,
  lessWt: 10,
  lbrPct: 11,
  othAmt: 12,
  lbrType: 13,
  lbrAmt: 14,
  huid: 15,
  metalAmount: 134,
  // The columns only the company's setup shows (the installer hides them all).
  tblCode: 16,
  style: 17,
  bagWt: 18,
  ghtPct: 19,
  ghtWt: 20,
  westPct: 21,
  fineWt: 22,
  rateWith: 23,
  ghatAmount: 24,
  mrp: 25,
  discountPct: 26,
  discountAmount: 27,
  employeeCode: 28,
  tagCost: 29,
  // U209: columns 35-37 of the desktop grid.
  totAmt: 135,
  taxPct: 136,
  netAmt: 137,
} as const;
export const SALE_GRID_COLUMNS = 30;
/** Every column in the desktop's order (:8690-8958). */
export const SALE_GRID_ORDER = [
  'tagNo',
  'itCode',
  'tblCode',
  'designNo',
  'style',
  'itmSize',
  'huid',
  'bagWt',
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'ghtPct',
  'ghtWt',
  'touch',
  'westPct',
  'fineWt',
  'rateWith',
  'rate',
  'metalAmount',
  'lbrPct',
  'lbrType',
  'making',
  'lbrAmt',
  'ghatAmount',
  'othAmt',
  'mrp',
  'discountPct',
  'discountAmount',
  'employeeCode',
  'totAmt',
  'taxPct',
  'netAmt',
  'tagCost',
] as const;

/**
 * The columns the installer hides, by the COL_NAME a company shows them with (:8690-8958). Style is a column of the
 * larger editions only (:8720-8729) and EmpCod of the largest (:8895-8904).
 */
export const SALE_SETUP_COLUMNS = {
  tblCode: { name: 'Counter', label: 'Counter', width: 48, max: 3 },
  style: { name: 'Style', label: 'Style', width: 64, max: 50, editions: 'AE' },
  bagWt: { name: 'BagWt', label: 'Bag Wt', width: 54, numeric: true },
  ghtPct: { name: 'Ght%', label: 'Ght%', width: 48, numeric: true },
  ghtWt: { name: 'GhtWt', label: 'Ght Wt', width: 54, numeric: true },
  westPct: { name: 'West%', label: 'West%', width: 48, numeric: true },
  fineWt: { name: 'Fine', label: 'Fine', width: 64, numeric: true },
  rateWith: { name: 'RtWith', label: 'Rate With', width: 40, max: 1 },
  ghatAmount: { name: 'GhtAmt', label: 'Ght Amt', width: 64, numeric: true },
  mrp: { name: 'Mrp', label: 'MRP', width: 70, numeric: true },
  discountPct: { name: 'LDisc%', label: 'Line Disc%', width: 48, numeric: true },
  discountAmount: { name: 'LDiscAmt', label: 'Line Disc Amt', width: 64, numeric: true },
  employeeCode: { name: 'EmpCod', label: 'Line Employee', width: 50, max: 5, editions: 'E' },
  tagCost: { name: 'PrCost', label: 'Tag Cost', width: 70, numeric: true },
} as const satisfies Record<
  string,
  { name: string; label: string; width: number; max?: number; numeric?: true; editions?: string }
>;
export type SaleSetupKey = keyof typeof SALE_SETUP_COLUMNS;
const isSetupKey = (key: string): key is SaleSetupKey => key in SALE_SETUP_COLUMNS;

/** Shown by the installer, but a company's setup can hide them, as any named column (:8963-8979). */
const HIDEABLE: ReadonlySet<Key> = new Set<Key>([
  ...(['designNo', 'itmSize', 'huid', 'touch', 'lbrPct'] as const),
  ...(['lbrType', 'making', 'lbrAmt', 'othAmt'] as const),
]);

/** The columns the company shows, in order. Until its setup is read (`setupRead`) the installer's columns stand. */
export function saleGridColumns(
  hidden: ReadonlySet<string>,
  edition: string | null | undefined,
  setupRead: boolean,
): Key[] {
  return SALE_GRID_ORDER.filter((key) => {
    if (HIDEABLE.has(key)) return !hidden.has(heading(key).toUpperCase());
    if (!isSetupKey(key)) return true;
    const column: { name: string; editions?: string } = SALE_SETUP_COLUMNS[key];
    if (!setupRead || hidden.has(column.name.toUpperCase())) return false;
    return !column.editions || column.editions.includes(String(edition ?? '') || '-');
  });
}

/** U209: the row's last stops, Tot Amt, Tax% and Net Amt (TR_SALE.cs:13138: Net Amt Enter starts the next row). */
export const SALE_GRID_TOTALS_ORDER = ['totAmt', 'taxPct', 'netAmt'] as const;

/** The column numbers in walk order. The walk ends at Net Amt (MsgLastCol 37), so PrCost after it is no stop. */
export const saleGridWalk = (columns: readonly Key[]): number[] =>
  columns.filter((key) => key !== 'tagCost').map((key) => SALE_GRID_COLUMN[key]);

/**
 * Where Enter (step 1) or Left (step -1) / Right goes from `column` of `row`: the next cell in walk order whose control
 * is editable; past the row's last one, Enter goes to the next row's first, or appends a row on the last row.
 */
export function planSaleGridStep(
  walk: number[],
  from: { row: number; column: number },
  step: 1 | -1,
  rowCount: number,
  editable: (row: number, column: number) => boolean,
  wrap: boolean,
): { type: 'move'; row: number; column: number } | { type: 'append'; row: number } | null {
  let row = from.row;
  let at = walk.indexOf(from.column);
  if (at < 0) return null;
  for (let guard = 0; guard < walk.length * (rowCount + 1); guard++) {
    at += step;
    if (at < 0 || at >= walk.length) {
      if (!wrap || step < 0) return null;
      if (row >= rowCount - 1) return { type: 'append', row: row + 1 };
      row += 1;
      at = 0;
    }
    const column = walk[at] as number;
    if (editable(row, column)) return { type: 'move', row, column };
  }
  return null;
}

const EDITABLE =
  'input:not([readonly]):not([disabled]), select:not([disabled]), textarea:not([readonly])';
/** The cell's control; a locked cell of a tagged row is still a stop of the walk (TEXT_ENTRY is only read-only there). */
const control = (root: HTMLElement, row: number, column: number) => {
  const at = root.querySelector<HTMLElement>(
    `[data-grid-row="${row}"][data-grid-column="${column}"]`,
  );
  return at?.querySelector<HTMLElement>('locked' in at.dataset ? 'input' : EDITABLE) ?? null;
};
function focusControl(el: HTMLElement) {
  el.focus();
  if (el instanceof HTMLInputElement) el.select();
}
/** The grid row cells this component edits. */
export interface SaleGridLine {
  tagNo: string;
  itCode: string;
  designNo: string;
  itmSize: string;
  huid: string;
  /** MSG column 58, the item's RATE_TYPE (TR_SALE.cs:12833). */
  rateType?: string;
  pcs: string;
  grossWt: string;
  lessWt: string;
  netWt: string;
  touch: string;
  rate: string;
  lbrPct: string;
  lbrType: string;
  lbrTypeFromCompany?: boolean;
  making: string;
  lbrAmt: string;
  othAmt: string;
  /** Column 23 typed over (SAL-012); blank = worked out from the rate. */
  metalAmount: string;
  /** U209: column 36 as stored and the cells 35-37 being typed (lib/saleLineTotals.ts). */
  taxPct?: string;
  /** The columns only the company's setup shows. */
  tblCode?: string;
  style?: string;
  bagWt?: string;
  ghtPct?: string;
  ghtWt?: string;
  westPct?: string;
  fineWt?: string;
  rateWith?: string;
  ghatAmount?: string;
  mrp?: string;
  discountPct?: string;
  discountAmount?: string;
  employeeCode?: string;
  tagCost?: string;
  totalsDraft?: Partial<Record<TotalsKey, string>>;
}
type Key = keyof typeof SALE_GRID_COLUMN;
type TotalsKey = (typeof SALE_GRID_TOTALS_ORDER)[number];
type InputKey = Exclude<Key, TotalsKey | SaleSetupKey>;

const WIDTH: Partial<Record<Key, number>> = {
  pcs: 44,
  grossWt: 64,
  lessWt: 50,
  netWt: 64,
  touch: 56,
  rate: 72,
  metalAmount: 76,
  lbrPct: 44,
  making: 64,
  lbrAmt: 64,
  othAmt: 56,
  totAmt: 76,
  taxPct: 44,
  netAmt: 76,
  designNo: 60,
  itmSize: 44,
  huid: 70,
};
const LABEL: Record<Exclude<Key, SaleSetupKey>, string> = {
  tagNo: 'Tag',
  itCode: 'Item',
  designNo: 'Design',
  itmSize: 'Size',
  huid: 'HuId',
  pcs: 'Pcs',
  grossWt: 'Gross',
  lessWt: 'Ls Wt',
  netWt: 'Net Wt',
  touch: 'Touch%',
  rate: 'Rate',
  metalAmount: 'Amount',
  lbrPct: 'Lbr%',
  lbrType: 'LType',
  making: 'Making/g',
  lbrAmt: 'LbrAmt',
  othAmt: 'Oth Amt',
  totAmt: 'Tot Amt',
  taxPct: 'Tax%',
  netAmt: 'Net Amt',
};
/** SAL-022: the desktop's captions (TR_SALE.cs:8690-8950), which are also the COL_NAME of the company's setup. */
const HEADING: Record<Exclude<Key, SaleSetupKey>, string> = {
  tagNo: 'TagNo',
  itCode: 'ItCode',
  designNo: 'Design',
  itmSize: 'Size',
  huid: 'HuId',
  pcs: 'Pcs',
  grossWt: 'GrWt',
  lessWt: 'LsWt',
  netWt: 'NetWt',
  touch: 'Touch',
  rate: 'ItRate',
  metalAmount: 'ItAmt',
  lbrPct: 'Lbr%',
  lbrType: 'LType',
  making: 'LbrRate',
  lbrAmt: 'LbrAmt',
  othAmt: 'OthAmt',
  totAmt: 'TotAmt',
  taxPct: 'Tax%',
  netAmt: 'NetAmt',
};
const heading = (key: Key) => (isSetupKey(key) ? SALE_SETUP_COLUMNS[key].name : HEADING[key]);
const NUMERIC = new Set<Key>([
  ...(Object.keys(SALE_SETUP_COLUMNS) as SaleSetupKey[]).filter(
    (key) => 'numeric' in SALE_SETUP_COLUMNS[key],
  ),
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'touch',
  'rate',
  'metalAmount',
  'lbrPct',
  'making',
  'lbrAmt',
  'othAmt',
  'totAmt',
  'taxPct',
  'netAmt',
]);

/** SAL-026, SAL-027: MSG_EnterCell's MaxLength (TR_SALE.cs:9193-9242, :9279-9317); every other figure cell takes 10. */
const MAX_LENGTH: Partial<Record<Key, number>> = { designNo: 20, itmSize: 20, huid: 10, pcs: 8 };
const NO_COLUMNS: ReadonlySet<string> = new Set();
const NO_CAPTIONS: Readonly<Record<string, string>> = {};

export function SaleItemsGrid<T extends SaleGridLine>({
  lines,
  calc,
  setLine,
  onTotalsDraft,
  onCellLeave,
  onTagPick,
  onItemPick,
  onTaggedItemEnter,
  itemPath,
  tagPath,
  onGrossEnter,
  onRowFocus,
  onLbrPctBlur,
  netWeightLocked,
  hidden = NO_COLUMNS,
  captions = NO_CAPTIONS,
  companyLabourType,
  edition,
  setupRead,
  onAppendRow,
  onKeyDown,
  onKeyDownCapture,
}: {
  lines: T[];
  calc: (line: T) => { metal: number; labour: number; net: number; tot: number; fine: number };
  setLine: (row: number, key: InputKey | SaleSetupKey, value: string) => void;
  /** U209: a key typed in Tot Amt / Tax% / Net Amt; the figure is taken when the cell is left. */
  onTotalsDraft: (row: number, cell: TotalsKey, value: string) => void;
  /** U209: a cell of `row` was left (CommPassTotal, TR_SALE.cs MSG_LeaveCell): the totals cell, or null for another. */
  onCellLeave: (row: number, cell: TotalsKey | null) => void;
  onTagPick: (row: number, picked: LookupRow) => void;
  /** U209: an item looked up in the Item cell (Enter or a pick); the page fills Print Name and moves to it. */
  onItemPick: (row: number, picked: LookupRow) => void;
  /** SAL-028: Enter on the locked Item cell of a tagged row goes to Print Name, as on any row (:12968). */
  onTaggedItemEnter: (row: number) => void;
  /** The boxes' own lookups, narrowed to the book's item type (lib/lookupHelp saleItemPath, saleTagPath). */
  itemPath?: string;
  tagPath?: string;
  /** U209: Gross Enter with a weight, the stone sub-grid of that row. */
  onGrossEnter: (row: number) => void;
  /** The row the cursor is in (the Print Name box and the stone grid follow it). */
  onRowFocus: (row: number) => void;
  onLbrPctBlur: (line: T) => void;
  netWeightLocked: boolean;
  /** SAL-018, SAL-019: the columns the company hides (COL_MAST 'SALES', TR_SALE.cs:8963-8979), upper case. */
  hidden?: ReadonlySet<string>;
  /** SAL-022: the company's own names of the columns (COL_NEW_NAME, :8963-8979), by the desktop caption in upper case. */
  captions?: Readonly<Record<string, string>>;
  companyLabourType: string;
  /** The company's edition (CO_MAST SOFT_TYPE), and whether its column setup has been read. */
  edition?: string | null;
  setupRead: boolean;
  onAppendRow: () => void;
  /** Everything but Enter / Left / Right (Up, Down, Esc, Ctrl+D): the shared grid keyboard. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  /** The form's helps on a cell's key (N or F1 in Tag, F1 in Rate), before the cell's own. */
  onKeyDownCapture?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const columns = saleGridColumns(hidden, edition, setupRead);
  const walk = saleGridWalk(columns);
  // SAL-030: Ctrl+I opens the locked cell the cursor is in, until it is left (TR_SALE.cs:11814-11822).
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const locked = (l: T, row: number, key: 'itCode' | 'pcs') =>
    saleRowTagged(l) && unlocked !== `${row}:${key}`;
  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const at = target.closest<HTMLElement>('[data-grid-row][data-grid-column]');
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const key = event.key;
    if (at && 'locked' in at.dataset) {
      if (event.ctrlKey && key.toLowerCase() === 'i') {
        event.preventDefault();
        setUnlocked(`${at.dataset.gridRow}:${at.dataset.locked}`);
        return;
      }
      if (key === 'Enter' && plain && at.dataset.locked === 'itCode') {
        event.preventDefault();
        onTaggedItemEnter(Number(at.dataset.gridRow));
        return;
      }
    }
    const horizontal =
      // SAL-041: a cell just entered has its text selected and one press leaves it (TR_SALE.cs:12112-12160).
      (key === 'ArrowLeft' && atTextStart(target)) || (key === 'ArrowRight' && atTextEnd(target));
    // A cell off the Enter path (PrCost) keeps the shared grid keys.
    const offPath = at != null && !walk.includes(Number(at.dataset.gridColumn));
    if (!at || offPath || !plain || event.defaultPrevented || (key !== 'Enter' && !horizontal)) {
      onKeyDown(event);
      return;
    }
    // An open lookup list owns Enter (it picks a row first).
    if (key === 'Enter' && target.getAttribute('aria-expanded') === 'true') return;
    const root = event.currentTarget;
    const plan = planSaleGridStep(
      walk,
      { row: Number(at.dataset.gridRow), column: Number(at.dataset.gridColumn) },
      key === 'ArrowLeft' ? -1 : 1,
      lines.length,
      (row, column) => control(root, row, column) != null,
      key === 'Enter',
    );
    const fromRow = Number(at.dataset.gridRow);
    if (key === 'Enter' && Number(at.dataset.gridColumn) === SALE_GRID_COLUMN.grossWt) {
      event.preventDefault();
      // Gross 0 stays unless the item is priced per piece (MSG column 58 = RATE_TYPE 'P', TR_SALE.cs:13089-13093).
      const perPiece = String(lines[fromRow]?.rateType ?? '').trim() === 'P';
      if (Number((target as HTMLInputElement).value || 0) !== 0 || perPiece) onGrossEnter(fromRow);
      return;
    }
    if (!plan) return;
    event.preventDefault();
    if (plan.type === 'move') {
      const el = control(root, plan.row, plan.column);
      if (el) focusControl(el);
      return;
    }
    onAppendRow();
    const first = walk[0] as number;
    let tries = 0;
    const retry = () => {
      // The operator moved on before the new row mounted: a deliberate move wins over the pending append focus.
      const active = document.activeElement;
      if (active && active !== target && active !== document.body) return;
      const el = control(root, plan.row, first);
      if (el) focusControl(el);
      else if (tries++ < 10) window.requestAnimationFrame(retry);
    };
    window.requestAnimationFrame(retry);
  };
  const cell = (row: number, key: Key) => ({
    'data-grid-row': row,
    'data-grid-column': SALE_GRID_COLUMN[key],
    ...(key === 'pcs' && locked(lines[row]!, row, 'pcs') ? { 'data-locked': 'pcs' } : {}),
    className: NUMERIC.has(key) ? 'num' : undefined,
  });
  const input = (l: T, i: number, key: InputKey, extra: Record<string, unknown> = {}) => (
    <td key={key} {...cell(i, key)}>
      <input
        aria-label={`${LABEL[key]} line ${i + 1}`}
        style={{ width: WIDTH[key] ?? 60, textAlign: NUMERIC.has(key) ? 'right' : undefined }}
        maxLength={MAX_LENGTH[key] ?? 10}
        value={l[key]}
        onChange={(e) => setLine(i, key, e.target.value)}
        {...extra}
      />
    </td>
  );
  /** A row that counts: the next row, whose Pcs is 1 before anything is entered, does not (U316). */
  const entered = (l: T) =>
    !!(l.itCode.trim() || l.tagNo.trim()) ||
    [l.grossWt, l.netWt, l.mrp].some((v) => Number(v || 0));
  const sum = (pick: (line: T, figures: ReturnType<typeof calc>) => number) =>
    lines.filter(entered).reduce((total, line) => total + (pick(line, calc(line)) || 0), 0);
  /** SAL-024, SAL-025: MSG_TOT, the live sums under the grid (MSG_TOT_FILL, TR_SALE.cs:9007-9057). */
  const total = (key: Key): string => {
    const own = (places: number) =>
      sum((l) => Number((l as Partial<Record<Key, string>>)[key] || 0)).toFixed(places);
    switch (key) {
      case columns.includes('designNo') ? 'designNo' : 'itCode':
        return 'Total :';
      case 'pcs':
        return own(0);
      case 'grossWt':
      case 'lessWt':
      case 'netWt':
      case 'bagWt':
      case 'ghtWt':
        return own(3);
      case 'fineWt':
        return sum((l, c) => Number(l.fineWt || 0) || c.fine).toFixed(3);
      case 'metalAmount':
        return sum((_, c) => c.metal).toFixed(2);
      case 'lbrAmt':
        return sum((_, c) => c.labour).toFixed(2);
      case 'othAmt':
      case 'ghatAmount':
      case 'mrp':
      case 'tagCost':
        return own(2);
      case 'totAmt':
        return sum((_, c) => c.tot).toFixed(2);
      case 'netAmt':
        return sum((_, c) => c.net).toFixed(2);
      default:
        return '';
    }
  };
  const setupCell = (l: T, i: number, key: SaleSetupKey, fine: number) => {
    const column: { label: string; width: number; max?: number } = SALE_SETUP_COLUMNS[key];
    return (
      <td key={key} {...cell(i, key)}>
        <input
          aria-label={`${column.label} line ${i + 1}`}
          style={{ width: column.width, textAlign: NUMERIC.has(key) ? 'right' : undefined }}
          maxLength={column.max ?? 10}
          value={l[key] ?? ''}
          placeholder={key === 'fineWt' && fine ? fine.toFixed(3) : undefined}
          onChange={(e) => setLine(i, key, e.target.value)}
        />
      </td>
    );
  };
  return (
    <table className="grid">
      <thead>
        <tr>
          <th className="num">Sr</th>
          {columns.map((key) => (
            <th key={key} className={NUMERIC.has(key) ? 'num' : undefined}>
              {captions[heading(key).toUpperCase()] || heading(key)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody
        data-testid="sales-items-grid"
        onKeyDown={handleKey}
        onKeyDownCapture={onKeyDownCapture}
        onFocus={(e) => {
          const row = (e.target as HTMLElement).closest<HTMLElement>('[data-grid-row]');
          if (row) onRowFocus(Number(row.dataset.gridRow));
        }}
        onBlur={(e) => {
          const at = (e.target as HTMLElement).closest<HTMLElement>(
            '[data-grid-row][data-grid-column]',
          );
          if (!at) return;
          if (!at.contains(e.relatedTarget as Node | null)) setUnlocked(null);
          const column = Number(at.dataset.gridColumn);
          const cell =
            SALE_GRID_TOTALS_ORDER.find((key) => SALE_GRID_COLUMN[key] === column) ?? null;
          onCellLeave(Number(at.dataset.gridRow), cell);
        }}
      >
        {lines.map((l, i) => {
          const c = calc(l);
          const show = (key: Key) => {
            if (isSetupKey(key)) return setupCell(l, i, key, c.fine);
            switch (key) {
              case 'tagNo':
                return (
                  <td key={key} {...cell(i, 'tagNo')}>
                    <LookupPicker
                      entity="available-tags"
                      searchPath={tagPath}
                      ariaLabel={`Tag line ${i + 1}`}
                      maxLength={15}
                      value={l.tagNo}
                      onChange={(v) => setLine(i, 'tagNo', v)}
                      style={{ width: 110 }}
                      onPick={(r) => onTagPick(i, r)}
                      // U238, TR_SALE.cs:12369-12399: Enter looks the tag up in stock; one that is not opens the list of
                      // tags in stock and the cursor stays in the cell.
                      resolveTypedCode
                      // SAL-059, :12311-12342: a number on several pieces in stock asks which one.
                      asksWhichRow
                    />
                  </td>
                );
              case 'itCode':
                return (
                  <td
                    key={key}
                    {...cell(i, 'itCode')}
                    data-locked={locked(l, i, 'itCode') ? 'itCode' : undefined}
                  >
                    <LookupPicker
                      readOnly={locked(l, i, 'itCode')}
                      entity="items"
                      searchPath={itemPath}
                      ariaLabel={`Item line ${i + 1}`}
                      maxLength={5}
                      value={l.itCode}
                      onChange={(v) => setLine(i, 'itCode', v)}
                      style={{ width: 80 }}
                      // TR_SALE.cs:12890-12930: Enter looks the code up, a blank or unknown code opens the item help.
                      required
                      resolveTypedCode
                      advanceOnPick={false}
                      onPick={(r) => onItemPick(i, r)}
                    />
                  </td>
                );
              case 'pcs':
                return input(l, i, 'pcs', { readOnly: locked(l, i, 'pcs') });
              case 'netWt':
                return input(l, i, 'netWt', {
                  readOnly: netWeightLocked,
                  'aria-readonly': netWeightLocked,
                  title: netWeightLocked
                    ? 'Net weight is locked by company setting SL_NWT_LOCK'
                    : undefined,
                });
              case 'metalAmount':
                // Column 23, ITM_AMT: worked out, or typed over and then the rate follows (SAL-012, SAL-202).
                return input(l, i, 'metalAmount', {
                  value: l.metalAmount || (c.metal ? String(c.metal) : ''),
                  inputMode: 'decimal',
                });
              case 'lbrType':
                return (
                  <td key={key} {...cell(i, 'lbrType')}>
                    <select
                      aria-label={`LType line ${i + 1}`}
                      value={saleRowBasis(l, companyLabourType)}
                      onChange={(e) => setLine(i, 'lbrType', e.target.value)}
                    >
                      <option value="">-</option>
                      {/* A stored code outside G / N / K / P (an approval's 'W') stays as it came (TR_SALE.cs:20249). */}
                      {[...new Set(['G', 'N', 'K', 'P', saleRowBasis(l, companyLabourType)])]
                        .filter(Boolean)
                        .map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                    </select>
                  </td>
                );
              case 'lbrAmt':
                // Column 27, LBR_AMT: worked out from the rate, or typed over (TR_SALE.cs:10963-11010, U475).
                return input(l, i, 'lbrAmt', {
                  value: l.lbrAmt || (c.labour ? c.labour.toFixed(2) : ''),
                  inputMode: 'decimal',
                });
              case 'lbrPct':
                return input(l, i, 'lbrPct', { onBlur: () => onLbrPctBlur(l) });
              case 'totAmt':
              case 'taxPct':
              case 'netAmt': {
                const shown =
                  key === 'taxPct' ? String(l.taxPct ?? '') : c[key === 'totAmt' ? 'tot' : 'net'];
                return (
                  <td key={key} {...cell(i, key)}>
                    <input
                      aria-label={`${LABEL[key]} line ${i + 1}`}
                      style={{ width: WIDTH[key], textAlign: 'right' }}
                      inputMode="decimal"
                      value={l.totalsDraft?.[key] ?? (shown === 0 ? '' : String(shown))}
                      onChange={(e) => onTotalsDraft(i, key, e.target.value)}
                    />
                  </td>
                );
              }
              default:
                return input(l, i, key);
            }
          };
          return (
            <tr key={i}>
              <td className="num">{i + 1}</td>
              {columns.map(show)}
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr data-testid="sales-items-total">
          <td></td>
          {columns.map((key) => (
            <td key={key} className={NUMERIC.has(key) ? 'num' : undefined} data-total={key}>
              {total(key)}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}

/**
 * TR_SALE.cs:10440, :10482: leaving Gross or Ls Wt sets Net Wt = Gross - Ls Wt ("0.000"). Answers the new Net Wt for an
 * edit of `key`, or undefined when the edit does not touch it.
 */
export function derivedNetWt(
  row: { grossWt: string; lessWt: string },
  key: string,
): string | undefined {
  if (key !== 'grossWt' && key !== 'lessWt') return undefined;
  if (String(row.grossWt ?? '').trim() === '') return undefined;
  const net = Number(row.grossWt || 0) - Number(row.lessWt || 0);
  return Number.isFinite(net) ? String(round(net, 3)) : undefined;
}
