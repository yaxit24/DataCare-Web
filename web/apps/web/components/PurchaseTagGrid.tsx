'use client';

import { useRef, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';
import { dotNetRoundDouble, round } from '@datacare/core';
import { get } from '../lib/api';
import { useGridKeyboard } from './GridKeyboard';
import { ItemPicker, LookupPicker, type LookupRow } from './LookupPicker';
import type { PurchaseColumnSetup } from './PurchaseEntryForm';
import {
  blankTagExtras,
  grossFromHuIds,
  PurchaseTagHuIds,
  tagExtrasBody,
  tagExtrasFromView,
  withOrder,
  type PurchaseTagExtras,
} from './PurchaseTagHuIds';
import {
  findLabourCode,
  PurchaseTagStones,
  tagCellsFromStones,
  type TagLabourCode,
} from './PurchaseTagStones';
import {
  blankSubDetailRow,
  stoneRowFromApi,
  subDetailInputs,
  type SubDetailRow,
} from './SubDetailGrid';

/**
 * G200 (WP-T1G): the Purchase tag grid (TR_PURC `MSG`), reached with Esc from the item grid. One row per new tag, in the
 * desktop's cell order (TR_PURC.cs:8695-8860 with the Lite COL_MAST TAG_DETL columns shown): ItCode, TagNo, Counter,
 * Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LCode, LType, LbrRate, LbrAmt, OthAmt, PrCost, Mrp, Image, KrCod. Enter
 * walks the cells and the last one opens the next row; Esc goes on to the totals. Each row belongs to the item line the
 * operator came from (the request carries it under that line, purchaseTagGrid.ts on the API).
 */
export interface PurchaseTagRow extends PurchaseTagExtras {
  /** Index of the item line in the page's grid. */
  line: number;
  itCode: string;
  tagNo: string;
  /** The tag number was filled by NewTagNo (not typed), so a new item clears it (TR_PURC.cs:10544-10549). */
  autoTag?: boolean;
  tagSrno?: number;
  vchSrno?: number;
  tblCode: string;
  designNo: string;
  itmSize: string;
  huid: string;
  pcs: string;
  grossWt: string;
  lessWt: string;
  /** NetWt typed over GrWt - LsWt (blank = computed). */
  netWt: string;
  lbrCode: string;
  lType: string;
  lbrRate: string;
  /** LbrAmt typed; used when LbrRate is 0 (CommPassTotal recomputes it otherwise). */
  lbrAmt: string;
  otherAmount: string;
  cost: string;
  mrp: string;
  image: string;
  krCode: string;
  /** The item's RATE_TYPE, once the row's item was read. */
  rateType?: string;
  /** The item a stored tag was saved with. */
  savedItem?: string;
  /** The item code whose defaults the row has. */
  itemFor?: string;
  /** The labour code the row's cells were filled from; while one stands, LbrRate, LbrAmt and Mrp are read-only. */
  labourFrom?: string;
  /** DESIGN_IMG_ID of the design picked in the help (:9983). */
  designImgId?: string;
  /** MSG_IDTL, the tag's stones. */
  stones?: SubDetailRow[];
}

const n = (v: string) => Number(v || 0) || 0;
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
const s = (v: unknown) => (v == null ? '' : String(v));

/**
 * A new tag row (CommPassAdd, TR_PURC.cs:9022-9090): Pcs 1, LType MsLbrType, Image N; from the second row on, ItCode and
 * the COL_RPT 'Y' cells of the template (Counter, Size, Pcs, LType, LbrRate, Image, KrCod) are copied from the row above.
 */
export function blankTagRow(
  line: number,
  defaultLType: string,
  above?: PurchaseTagRow,
): PurchaseTagRow {
  return {
    ...blankTagExtras(),
    line,
    itCode: above?.itCode ?? '',
    tagNo: '',
    tblCode: above?.tblCode ?? '',
    designNo: '',
    itmSize: above?.itmSize ?? '',
    huid: '',
    pcs: above?.pcs || '1',
    grossWt: '',
    lessWt: '',
    netWt: '',
    lbrCode: '',
    lType: above?.lType || defaultLType,
    lbrRate: above?.lbrRate ?? '',
    lbrAmt: '',
    otherAmount: '',
    cost: '',
    mrp: '',
    image: above?.image || 'N',
    krCode: above?.krCode ?? '',
  };
}

/**
 * A tag row with a weight or an amount of its own (what the save keeps, TR_PURC.cs:13335). A new row only copies cells of
 * the row above, so until then it is no tag: it stands in no total and Esc takes it away.
 */
export const tagRowCounts = (row: PurchaseTagRow): boolean =>
  !!row.vchSrno ||
  (!!row.itCode.trim() && n(row.grossWt) + n(row.mrp) + n(row.otherAmount) !== 0) ||
  (row.lType.toUpperCase() === 'P' && n(row.lbrAmt) !== 0) ||
  (row.lType.toUpperCase() === 'P' && row.rateType === 'P' && tagLabour(row) !== 0);

/** NetWt = GrWt - LsWt (TR_PURC.cs:9706, :9722) unless typed. */
export function tagNet(row: PurchaseTagRow): number {
  if (row.netWt !== '') return n(row.netWt);
  return round(n(row.grossWt) - n(row.lessWt), 3);
}

/** LbrAmt (TR_PURC.cs:9960-10020): Math.Round(basis x LbrRate, 0); the typed amount when LbrRate is 0. */
export function tagLabour(row: PurchaseTagRow): number {
  const rate = n(row.lbrRate);
  if (rate === 0) return n(row.lbrAmt);
  const t = row.lType.toUpperCase();
  if (t === 'P') return dotNetRoundDouble(n(row.pcs) * rate, 0);
  if (t === 'N') return dotNetRoundDouble(tagNet(row) * rate, 0);
  if (t === 'K') return dotNetRoundDouble(tagNet(row) * (rate / 1000), 0);
  return dotNetRoundDouble(n(row.grossWt) * rate, 0);
}

/**
 * The row after its labour code was found (TR_PURC.cs:10408-10478): another code than the row's first clears LbrRate,
 * LbrAmt and Mrp, then the category's first two characters name the cell the value fills: 01 LbrRate, 03 LbrAmt (LbrRate
 * goes), 06 LType K with LbrRate, 07 Mrp. 02, 04 and 05 are Lbr%, West% and Ght%, which this grid does not show.
 */
export function withLabourCode(row: PurchaseTagRow, found: TagLabourCode): PurchaseTagRow {
  const next: PurchaseTagRow = { ...row, lbrCode: found.code, labourFrom: found.code };
  if (row.labourFrom !== found.code) Object.assign(next, { lbrRate: '', lbrAmt: '', mrp: '' });
  const value = found.value ? String(round(found.value, 2)) : '';
  switch (found.category.trim().slice(0, 2)) {
    case '01':
      return { ...next, lbrRate: value };
    case '03':
      return { ...next, lbrRate: '', lbrAmt: value };
    case '06':
      return { ...next, lType: 'K', lbrRate: value };
    case '07':
      return { ...next, mrp: value };
    default:
      return next;
  }
}

/** TR_PURC.cs:10185, word for word. */
export const TAG_ITEM_LOCKED =
  'You Cant Change ItCode In Edit Mode Please Tag Transfer And Generate New Tag...';
/** A stored tag keeps its item; a code that starts with the same two letters is let through (TR_PURC.cs:10181-10191). */
export const tagItemLocked = (row: PurchaseTagRow): boolean =>
  !!row.vchSrno &&
  !!row.savedItem &&
  row.itCode.trim().slice(0, 2) !== row.savedItem.trim().slice(0, 2);

/** A design picked in the help brings its size and karigar, and a non-zero labour rate (TR_PURC.cs:9957-9983). */
export function withDesign(row: PurchaseTagRow, picked: LookupRow): PurchaseTagRow {
  const next = {
    ...{ ...row, designNo: String(picked.code ?? ''), itmSize: String(picked.size ?? '') },
    ...{ krCode: String(picked.krName ?? ''), designImgId: String(picked.designImgId ?? '') },
  };
  if (!row.vchSrno && Number(picked.labourRate ?? 0))
    next.lbrRate = String(round(Number(picked.labourRate), 2));
  return next;
}

/** The stored tags of a reopened voucher (GET /purchases/:vchNo `lines[i].tags`) as grid rows. */
export function tagRowsFromView(lines: any[], defaultLType: string): PurchaseTagRow[] {
  const rows = lines.flatMap((line: any, i: number) =>
    (line.tags ?? []).map((t: any): PurchaseTagRow => ({
      ...tagExtrasFromView(t),
      line: i,
      itCode: s(t.itCode),
      savedItem: s(t.itCode),
      tagNo: s(t.tagNo),
      tagSrno: Number(t.tagSrno ?? 0) || undefined,
      vchSrno: Number(t.vchSrno ?? 0) || undefined,
      tblCode: s(t.tblCode),
      designNo: s(t.designNo),
      itmSize: s(t.itmSize),
      huid: s(t.huid),
      pcs: str(t.pcs),
      grossWt: str(t.grossWt),
      lessWt: str(t.lessWt),
      // A stored net equal to GrWt - LsWt is the computed one; any other was typed.
      netWt:
        round(Number(t.grossWt ?? 0) - Number(t.lessWt ?? 0), 3) === Number(t.netWt ?? 0)
          ? ''
          : str(t.netWt),
      lbrCode: s(t.lbrCode),
      labourFrom: s(t.lbrCode) || undefined,
      lType: s(t.labourType),
      lbrRate: str(t.labourRate),
      lbrAmt: str(t.labourAmount),
      otherAmount: str(t.otherAmount),
      cost: str(t.cost),
      mrp: str(t.mrp),
      image: 'N',
      krCode: s(t.krCode),
      designImgId: s(t.designImgId),
      stones: (t.stones ?? []).map((stone: Record<string, unknown>) => stoneRowFromApi(stone)),
    })),
  );
  return [...rows, blankTagRow(Math.max(lines.length - 1, 0), defaultLType, rows.at(-1))];
}

/**
 * The photograph of a tag row: TAG_IMAGE_DATA is keyed by the row's TagNo and VCH_SRNO (TR_PURC.cs:13951, :15562, :15817). A
 * row gets its serial at the save on the web, so a tag not saved yet has no photograph to show or take.
 */
export function tagPhotoKey(row: PurchaseTagRow | undefined): {
  entityKey: string;
  instance: number;
} {
  const tagNo = row?.tagNo.trim() ?? '';
  return row?.vchSrno && tagNo
    ? { entityKey: tagNo, instance: row.vchSrno }
    : { entityKey: '', instance: 0 };
}

/**
 * U490 (decided by the Mac, 1 Jan 2027; not on the desktop): the net weight of the purchase that enters no stock. A line
 * with WthStk N puts nothing into stock (Purc_Stk moves only 'Y', Ac_Stock.cs:140), its tags do (:142), so what the tags
 * leave over is in no stock. A blank cell is saved as Y (TR_PURC.cs:13149-13155) unless the line has tags.
 */
export function weightNotInStock(
  lines: ReadonlyArray<{
    itCode: string;
    tagNo: string;
    withStock: string;
    grid: { netWt: number };
  }>,
  rows: readonly PurchaseTagRow[],
): number {
  const left = lines.reduce((sum, line, i) => {
    if (!line.itCode.trim() || line.tagNo.trim()) return sum;
    const tags = rows.filter((r) => r.line === i && tagRowCounts(r));
    const stock = line.withStock.trim().toUpperCase() || (tags.length ? 'N' : 'Y');
    if (stock === 'Y') return sum;
    return sum + Math.max(0, line.grid.netWt - tags.reduce((t, r) => t + tagNet(r), 0));
  }, 0);
  return round(left, 3);
}

/** The request `tags` of item line `line`: its rows with an ItCode (an empty row is the grid's open last row). */
export function tagsBodyFor(rows: PurchaseTagRow[], line: number) {
  const mine = rows.filter((r) => r.line === line && r.itCode.trim());
  if (!mine.length) return undefined;
  return mine.map((r) => ({
    ...tagExtrasBody(r),
    itCode: r.itCode.trim(),
    tagNo: r.tagNo.trim() || undefined,
    tagSrno: r.tagNo.trim() ? r.tagSrno : undefined,
    vchSrno: r.vchSrno,
    tblCode: r.tblCode || undefined,
    designNo: r.designNo || undefined,
    itmSize: r.itmSize || undefined,
    huid: r.huid || undefined,
    pcs: n(r.pcs),
    grossWt: n(r.grossWt),
    lessWt: n(r.lessWt) || undefined,
    netWt: r.netWt !== '' ? n(r.netWt) : undefined,
    lbrCode: r.lbrCode || undefined,
    labourType: r.lType || undefined,
    labourRate: n(r.lbrRate),
    labourAmount: n(r.lbrRate) ? undefined : n(r.lbrAmt) || undefined,
    otherAmount: n(r.otherAmount) || undefined,
    cost: n(r.cost) || undefined,
    mrp: n(r.mrp) || undefined,
    krCode: r.krCode || undefined,
    designImgId: r.designNo ? r.designImgId || undefined : undefined,
    stones: r.stones?.length ? subDetailInputs(r.stones) : undefined,
  }));
}

/**
 * Rows whose item line is gone (removed, or dropped as empty from the request) go to the first line the request keeps,
 * so no typed tag is lost.
 */
export function regroupTagRows(rows: PurchaseTagRow[], keptLines: number[]): PurchaseTagRow[] {
  if (!keptLines.length) return rows;
  return rows.map((r) => (keptLines.includes(r.line) ? r : { ...r, line: keptLines[0]! }));
}

/** Esc from the item grid: the tag grid's open last row belongs to `line`, or a new one does (TR_PURC.cs:13504-13513). */
export function withOpenTagRow(
  rows: PurchaseTagRow[],
  line: number,
  defaultLType: string,
): PurchaseTagRow[] {
  const last = rows.at(-1);
  return last && !last.itCode.trim()
    ? [...rows.slice(0, -1), { ...last, line, lType: last.lType || defaultLType }]
    : [...rows, blankTagRow(line, defaultLType, last)];
}

/** Tag-row line indexes after item line `removed` is taken out of the grid. */
export function tagRowsAfterLineRemoved(rows: PurchaseTagRow[], removed: number): PurchaseTagRow[] {
  return rows.map((r) => (r.line > removed ? { ...r, line: r.line - 1 } : r));
}

type Cell = {
  key: keyof PurchaseTagRow;
  label: string;
  width: number;
  num?: boolean;
};
const CELLS: Cell[] = [
  { key: 'itmSize', label: 'Size', width: 44 },
  { key: 'huid', label: 'HuId', width: 64 },
  { key: 'pcs', label: 'Pcs', width: 32, num: true },
  { key: 'grossWt', label: 'GrWt', width: 56, num: true },
  { key: 'lessWt', label: 'LsWt', width: 48, num: true },
];

const FIGURE_CELLS: ReadonlyArray<
  readonly [key: keyof PurchaseTagRow, label: string, width: number]
> = [
  ['lbrRate', 'LbrRate', 52],
  ['lbrAmt', 'LbrAmt', 60],
  ['otherAmount', 'OthAmt', 56],
  ['cost', 'PrCost', 60],
  ['mrp', 'Mrp', 60],
];

/** The cells a labour code locks (TR_PURC.cs:8926-8937). */
const LOCKED = new Set<keyof PurchaseTagRow>(['lbrRate', 'lbrAmt', 'mrp']);

export function PurchaseTagGrid({
  rows,
  setRows,
  currentLine,
  current,
  setCurrent,
  lineItem,
  defaultLType,
  onEscape,
  onImage,
  vchDate,
  columns = {},
  stoneColumns = {},
}: {
  rows: PurchaseTagRow[];
  setRows: Dispatch<SetStateAction<PurchaseTagRow[]>>;
  /** The item line the operator came from: a new row belongs to it. */
  currentLine: number;
  /** The row the cursor was last on: its stones and photograph show (MSG_RowColChange, TR_PURC.cs:13820-13975). */
  current: number;
  setCurrent: (row: number) => void;
  /** ItCode of an item line (the first row's ItCode is typed; this only labels the line). */
  lineItem: (line: number) => string;
  defaultLType: string;
  onEscape: () => void;
  /** Enter on Image with Y: the camera for this row's tag (TR_PURC.cs:10515-10530). */
  onImage: (row: PurchaseTagRow) => void;
  /** The bill's date, which the item is read at. */
  vchDate: string;
  /** The company's setup of this grid and of its stones, COL_MAST 'TAG_DETL' and 'TAG_IDTL' (TR_PURC.cs:8618, :7691). */
  columns?: PurchaseColumnSetup;
  stoneColumns?: PurchaseColumnSetup;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const active = Math.min(current, rows.length - 1);
  const shown = (label: string) => columns[label.toUpperCase()]?.shown !== false;
  /** OrdNo is off in the template (COL_MAST TAG_DETL), so it shows only where the company switched it on. */
  const orderShown = columns.ORDNO?.shown === true;
  const caption = (label: string) => columns[label.toUpperCase()]?.caption || label;
  const patch = (i: number, change: (row: PurchaseTagRow) => PurchaseTagRow) =>
    setRows((rs) => rs.map((r, j) => (j === i ? change(r) : r)));
  const focusCell = (label: string, i: number) => {
    const box = gridRef.current?.querySelector<HTMLInputElement>(
      `input[aria-label="Tag ${label} row ${i + 1}"]`,
    );
    box?.focus();
    box?.select();
  };
  const set = (i: number, key: keyof PurchaseTagRow, value: string) =>
    setRows((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        const next = { ...r, [key]: value } as PurchaseTagRow;
        if (key === 'tagNo') next.autoTag = false;
        // GrWt or LsWt typed: NetWt = GrWt - LsWt again (CommPassTotal, TR_PURC.cs:9700-9722).
        if (key === 'grossWt' || key === 'lessWt') next.netWt = '';
        if (key === 'itCode' && r.autoTag && value !== r.itCode) {
          next.tagNo = '';
          next.tagSrno = undefined;
          next.autoTag = false;
        }
        if (key === 'designNo' && !value) next.designImgId = '';
        if (key === 'lbrCode' && !value) next.labourFrom = undefined;
        if (key === 'lType') next.lType = value.trim().toUpperCase().slice(0, 1);
        return next;
      }),
    );
  /** NewTagNo when the cursor leaves a row's ItCode with a blank TagNo (TR_PURC.cs:9302-9304). */
  async function fillTagNo(i: number) {
    const row = rows[i];
    if (!row || !row.itCode.trim() || row.tagNo.trim()) return;
    const taken = rows
      .filter((r, j) => j !== i && r.tagNo.trim())
      .map((r) => ({ itCode: r.itCode, tagNo: r.tagNo, tagSrno: r.tagSrno }));
    try {
      const made = await get<{ tagNo: string; tagSrno: number }>(
        `/purchases/next-tag-no?itCode=${encodeURIComponent(row.itCode.trim())}&taken=${encodeURIComponent(JSON.stringify(taken))}`,
      );
      if (!made.tagNo) return;
      setRows((rs) =>
        rs.map((r, j) =>
          j === i && !r.tagNo.trim() && r.itCode === row.itCode
            ? { ...r, tagNo: made.tagNo, tagSrno: made.tagSrno, autoTag: true }
            : r,
        ),
      );
    } catch {
      // The number is given at save when the preview cannot be read (purchaseTagGrid.ts numbers a blank TagNo).
    }
  }
  /** A new row takes the item's labour rate into an empty LbrRate, and LType P for a per-piece item (:10215-10240). */
  async function takeItem(i: number) {
    const row = rows[i];
    const itCode = row?.itCode.trim() ?? '';
    if (!row || !itCode || row.itemFor === itCode) return;
    try {
      const { item } = await get<{
        item: { rateType: string; labourRate: number } | null;
      }>(
        `/purchases/item-info?date=${encodeURIComponent(vchDate)}&itCode=${encodeURIComponent(itCode)}`,
      );
      if (!item) return;
      setRows((rs) =>
        rs.map((r, j) => {
          if (j !== i || r.itCode.trim() !== itCode) return r;
          const next = { ...r, rateType: item.rateType, itemFor: itCode };
          if (r.vchSrno) return next;
          if (item.rateType === 'P' && i === rs.length - 1) next.lType = 'P';
          if (item.labourRate && !n(r.lbrRate)) next.lbrRate = String(item.labourRate);
          return next;
        }),
      );
    } catch {
      // The operator types the cells.
    }
  }
  /** LCode left or entered: the code's cells, or the box again when the labour master has no such code. */
  async function takeLabour(i: number) {
    const code = rows[i]?.lbrCode.trim() ?? '';
    if (!code || rows[i]!.labourFrom === code) return;
    const found = await findLabourCode(code).catch(() => null);
    if (found) patch(i, (r) => (r.lbrCode.trim() === code ? withLabourCode(r, found) : r));
  }
  /** LsWt left on a tag with stones: their con weight is the cell again (CommPassTotal_Idtl, TR_PURC.cs:9068-9073). */
  const keepStoneWeight = (i: number) =>
    patch(i, (r) => {
      const { lessWt } = tagCellsFromStones(r.stones ?? []);
      return lessWt === undefined || lessWt === r.lessWt ? r : { ...r, lessWt, netWt: '' };
    });
  const handleKey = useGridKeyboard({
    rowCount: rows.length,
    // Enter on KrCod of the last row: the new row, with the cursor on its ItCode (Row + 1, Col 2, TR_PURC.cs:10531-10549).
    onAppendRow: () => {
      setRows((rs) => [...rs, blankTagRow(currentLine, defaultLType, rs.at(-1))]);
      setTimeout(() => focusCell('ItCode', rows.length));
    },
    onRemoveRow: (row) => {
      setRows((rs) =>
        rs.length === 1 ? [blankTagRow(currentLine, defaultLType)] : rs.filter((_, j) => j !== row),
      );
      return true;
    },
    onEscape: () => {
      // The open last row that was never filled goes, so its copied cells and its number do not stay on the bill (U312).
      setRows((rs) => (rs.length > 1 && !tagRowCounts(rs.at(-1)!) ? rs.slice(0, -1) : rs));
      onEscape();
    },
  });
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const input = event.target as HTMLElement;
    const row = input.closest('tr');
    const i = row?.parentElement ? Array.from(row.parentElement.children).indexOf(row) : -1;
    const cell = input.getAttribute('data-cell');
    // A filled HuId goes on to its weight, under the grid (TR_PURC.cs:10330-10335).
    if (event.key === 'Enter' && cell === 'huid' && rows[i]?.huid.trim()) {
      event.preventDefault();
      setCurrent(i);
      requestAnimationFrame(() => {
        const weight = gridRef.current?.querySelector<HTMLInputElement>('[aria-label="Tag HuWt"]');
        weight?.focus();
        weight?.select();
      });
      return;
    }
    if (event.key === 'Enter' && cell === 'image' && rows[i]?.image.trim().toUpperCase() === 'Y') {
      setCurrent(i);
      onImage(rows[i]!);
    }
    if (event.key === 'F1' && cell === 'grossWt') {
      event.preventDefault();
      const total = rows[i] ? grossFromHuIds(rows[i]) : null;
      if (total !== null) set(i, 'grossWt', total);
      return;
    }
    // GrWt cannot be passed at zero unless the item is per piece (TR_PURC.cs:10338-10343).
    if (
      event.key === 'Enter' &&
      input.getAttribute('data-cell') === 'grossWt' &&
      rows[i]?.itCode.trim() &&
      !n(rows[i]!.grossWt) &&
      rows[i]!.rateType !== 'P'
    ) {
      event.preventDefault();
      return;
    }
    // GrWt goes on to the tag's stones, on their empty last row (TR_PURC.cs:10400-10407).
    if (
      event.key === 'Enter' &&
      input.getAttribute('data-cell') === 'grossWt' &&
      rows[i]?.itCode.trim()
    ) {
      event.preventDefault();
      setCurrent(i);
      patch(i, (r) => ({
        ...r,
        stones:
          !r.stones?.length || r.stones.at(-1)?.itCode
            ? [...(r.stones ?? []), blankSubDetailRow()]
            : r.stones,
      }));
      requestAnimationFrame(() => {
        const boxes = document.querySelectorAll<HTMLInputElement>(
          '[data-testid="purchase-tag-stones"] input[aria-label^="ItCode row "]',
        );
        boxes[boxes.length - 1]?.focus();
      });
      return;
    }
    handleKey(event);
  }
  const leading = CELLS.filter((c) => shown(c.label));
  const trailing = FIGURE_CELLS.filter(([, label]) => shown(label));
  /** MSG_TOT (TR_PURC.cs:8680-8727), of the rows with an item. */
  const typed = rows.filter(tagRowCounts);
  const sum = (of: (r: PurchaseTagRow) => number, digits: number, key?: string) => {
    const total = round(
      typed.reduce((t, r) => t + of(r), 0),
      digits,
    );
    return (
      <td key={key} className="num">
        {total ? total.toFixed(digits) : ''}
      </td>
    );
  };
  const box = (i: number, key: keyof PurchaseTagRow, label: string, width: number, num = false) => (
    <input
      aria-label={`Tag ${label} row ${i + 1}`}
      data-cell={key}
      // Enter stops on the number and on a locked figure too (U321).
      data-enter-stop
      // The number comes from NewTagNo and is not typed (TR_PURC.cs:8885-8898).
      // A labour code locks the figures it filled (:8926-8937).
      readOnly={
        key === 'tagNo' || (key !== 'lbrCode' && LOCKED.has(key) && !!rows[i]!.lbrCode.trim())
      }
      onBlur={key === 'lessWt' ? () => keepStoneWeight(i) : undefined}
      style={{ width, textAlign: num ? 'right' : undefined }}
      value={String(rows[i]![key] ?? '')}
      onChange={(e) => set(i, key, e.target.value)}
    />
  );
  return (
    <div style={{ marginTop: 4 }} ref={gridRef}>
      <h3 style={{ margin: '0 0 4px' }}>Tags</h3>
      {/* U02: MSG_PR (TR_PURC.cs:4586, 1156x85) scrolls in its own box. */}
      <div className="desk-items short">
        <table
          className="grid"
          data-testid="purchase-tag-grid"
          onKeyDown={onKeyDown}
          onFocus={(event) => {
            const row = (event.target as HTMLElement).closest('tbody > tr');
            if (row?.parentElement) setCurrent(Array.from(row.parentElement.children).indexOf(row));
          }}
        >
          <thead>
            <tr>
              <th className="num">Sr</th>
              {orderShown && <th>{caption('OrdNo')}</th>}
              <th>ItCode</th>
              <th>TagNo</th>
              {shown('Counter') && <th>{caption('Counter')}</th>}
              {shown('Design') && <th>{caption('Design')}</th>}
              {leading.map((c) => (
                <th key={c.key} className={c.num ? 'num' : undefined}>
                  {caption(c.label)}
                </th>
              ))}
              <th className="num">NetWt</th>
              {shown('LCode') && <th>{caption('LCode')}</th>}
              {shown('LType') && <th>{caption('LType')}</th>}
              {trailing.map(([, label]) => (
                <th key={label} className="num">
                  {caption(label)}
                </th>
              ))}
              {shown('Image') && <th>{caption('Image')}</th>}
              {shown('KrCod') && <th>{caption('KrCod')}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} title={lineItem(r.line) ? `Item line ${r.line + 1}` : undefined}>
                <td className="num">{i + 1}</td>
                {orderShown && (
                  <td>
                    <LookupPicker
                      entity="order-issues"
                      searchPath="/purchases/order-issues"
                      ariaLabel={`Tag OrdNo row ${i + 1}`}
                      value={r.ordNo}
                      onChange={(v) => set(i, 'ordNo', v)}
                      onPick={(picked) => patch(i, (row) => withOrder(row, picked))}
                      freeText
                      maxLength={10}
                      style={{ width: 64 }}
                    />
                  </td>
                )}
                <td
                  onBlur={() => {
                    if (tagItemLocked(r)) {
                      window.alert(TAG_ITEM_LOCKED);
                      set(i, 'itCode', r.savedItem!);
                      return;
                    }
                    void fillTagNo(i);
                    void takeItem(i);
                  }}
                >
                  <ItemPicker
                    ariaLabel={`Tag ItCode row ${i + 1}`}
                    value={r.itCode}
                    onChange={(v) => set(i, 'itCode', v)}
                    style={{ width: 64 }}
                  />
                </td>
                <td>{box(i, 'tagNo', 'TagNo', 92)}</td>
                {shown('Counter') && (
                  <td>
                    <LookupPicker
                      entity="counters"
                      ariaLabel={`Tag Counter row ${i + 1}`}
                      value={r.tblCode}
                      onChange={(v) => set(i, 'tblCode', v)}
                      style={{ width: 44 }}
                      required
                    />
                  </td>
                )}
                {shown('Design') && (
                  <td>
                    <LookupPicker
                      entity="item-designs"
                      searchPath={`/lookup/item-designs?itCode=${encodeURIComponent(r.itCode.trim())}`}
                      ariaLabel={`Tag Design row ${i + 1}`}
                      value={r.designNo}
                      onChange={(v) => set(i, 'designNo', v)}
                      onPick={(picked) => patch(i, (row) => withDesign(row, picked))}
                      freeText
                      style={{ width: 70 }}
                    />
                  </td>
                )}
                {leading.map((c) => (
                  <td key={c.key} className={c.num ? 'num' : undefined}>
                    {box(i, c.key, c.label, c.width, c.num)}
                  </td>
                ))}
                <td className="num">
                  <input
                    aria-label={`Tag NetWt row ${i + 1}`}
                    style={{ width: 56, textAlign: 'right' }}
                    value={r.netWt !== '' ? r.netWt : r.grossWt ? String(tagNet(r)) : ''}
                    onChange={(e) => set(i, 'netWt', e.target.value)}
                  />
                </td>
                {shown('LCode') && (
                  <td onBlur={() => void takeLabour(i)}>
                    <LookupPicker
                      entity="labour"
                      ariaLabel={`Tag LCode row ${i + 1}`}
                      value={r.lbrCode}
                      onChange={(v) => set(i, 'lbrCode', v.slice(0, 4))}
                      onPick={(picked) =>
                        patch(i, (row) =>
                          withLabourCode(row, {
                            code: String(picked.code).trim(),
                            category: String(picked.name ?? ''),
                            value: Number(picked.LBR_VAL ?? 0) || 0,
                          }),
                        )
                      }
                      style={{ width: 40 }}
                    />
                  </td>
                )}
                {shown('LType') && (
                  <td>
                    <input
                      aria-label={`Tag LType row ${i + 1}`}
                      style={{ width: 26, textAlign: 'center' }}
                      maxLength={1}
                      value={r.lType}
                      onChange={(e) => set(i, 'lType', e.target.value)}
                    />
                  </td>
                )}
                {trailing.map(([key, label, width]) => (
                  <td key={key} className="num">
                    {key === 'lbrAmt' ? (
                      <input
                        aria-label={`Tag LbrAmt row ${i + 1}`}
                        style={{ width, textAlign: 'right' }}
                        readOnly={!!r.lbrCode.trim()}
                        value={n(r.lbrRate) ? String(tagLabour(r) || '') : r.lbrAmt}
                        onChange={(e) => set(i, 'lbrAmt', e.target.value)}
                      />
                    ) : (
                      box(i, key, label, width, true)
                    )}
                  </td>
                ))}
                {shown('Image') && <td>{box(i, 'image', 'Image', 24)}</td>}
                {shown('KrCod') && (
                  <td>
                    <LookupPicker
                      entity="karigar-codes"
                      ariaLabel={`Tag KrCod row ${i + 1}`}
                      value={r.krCode}
                      onChange={(v) => set(i, 'krCode', v)}
                      freeText
                      style={{ width: 48 }}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid="purchase-tag-totals">
              <th
                colSpan={
                  3 + Number(orderShown) + Number(shown('Counter')) + Number(shown('Design'))
                }
              >
                Total
              </th>
              {leading.map((c) => {
                const digits = c.key === 'pcs' ? 0 : 3;
                return c.num ? (
                  sum((r) => n(String(r[c.key] ?? '')), digits, c.key)
                ) : (
                  <td key={c.key} />
                );
              })}
              {sum(tagNet, 3)}
              {shown('LCode') && <td />}
              {shown('LType') && <td />}
              {trailing.map(([key]) =>
                sum(
                  key === 'lbrAmt' ? tagLabour : (r) => (key === 'lbrRate' ? 0 : n(String(r[key]))),
                  2,
                  key,
                ),
              )}
              {shown('Image') && <td />}
              {shown('KrCod') && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
      {rows[active] && (
        <PurchaseTagHuIds
          row={rows[active]}
          onChange={(cells) => patch(active, (r) => ({ ...r, ...cells }))}
          onDone={() => focusCell(shown('Pcs') ? 'Pcs' : 'GrWt', active)}
        />
      )}
      {/* A row without an item has no stones: the grid takes its place on the form once the tag is entered. */}
      {(rows[active]?.itCode.trim() || !!rows[active]?.stones?.length) && (
        <PurchaseTagStones
          rows={rows[active]?.stones ?? []}
          columns={stoneColumns}
          newTag={!rows[active]?.vchSrno}
          parentLabel={`tag ${rows[active]?.tagNo || `row ${active + 1}`}`}
          onRows={(stones, cells) =>
            patch(active, (r) => ({
              ...{ ...r, stones, ...cells },
              // NetWt = GrWt - LsWt when the stones set LsWt (TR_PURC.cs:8297-8301).
              ...(cells?.lessWt !== undefined ? { netWt: '' } : {}),
            }))
          }
          onBack={() => focusCell(shown('LsWt') ? 'LsWt' : 'NetWt', active)}
          onRemoved={() => window.alert('Record is Deleted....')}
        />
      )}
    </div>
  );
}
