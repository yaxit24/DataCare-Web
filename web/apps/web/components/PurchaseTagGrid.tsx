'use client';

import type { Dispatch, KeyboardEvent, SetStateAction } from 'react';
import { dotNetRoundDouble, round } from '@datacare/core';
import { get } from '../lib/api';
import { useGridKeyboard } from './GridKeyboard';
import { ItemPicker, LookupPicker } from './LookupPicker';

/**
 * G200 (WP-T1G): the Purchase tag grid (TR_PURC `MSG`), reached with Esc from the item grid. One row per new tag, in the
 * desktop's cell order (TR_PURC.cs:8695-8860 with the Lite COL_MAST TAG_DETL columns shown): ItCode, TagNo, Counter,
 * Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LCode, LType, LbrRate, LbrAmt, OthAmt, PrCost, Mrp, Image, KrCod. Enter
 * walks the cells and the last one opens the next row; Esc goes on to the totals. Each row belongs to the item line the
 * operator came from (the request carries it under that line, purchaseTagGrid.ts on the API).
 */
export interface PurchaseTagRow {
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
  /** The item code whose defaults the row has. */
  itemFor?: string;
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

/** The stored tags of a reopened voucher (GET /purchases/:vchNo `lines[i].tags`) as grid rows. */
export function tagRowsFromView(lines: any[], defaultLType: string): PurchaseTagRow[] {
  const rows = lines.flatMap((line: any, i: number) =>
    (line.tags ?? []).map((t: any): PurchaseTagRow => ({
      line: i,
      itCode: s(t.itCode),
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
      lType: s(t.labourType),
      lbrRate: str(t.labourRate),
      lbrAmt: str(t.labourAmount),
      otherAmount: str(t.otherAmount),
      cost: str(t.cost),
      mrp: str(t.mrp),
      image: 'N',
      krCode: s(t.krCode),
    })),
  );
  return [...rows, blankTagRow(Math.max(lines.length - 1, 0), defaultLType, rows.at(-1))];
}

/** The request `tags` of item line `line`: its rows with an ItCode (an empty row is the grid's open last row). */
export function tagsBodyFor(rows: PurchaseTagRow[], line: number) {
  const mine = rows.filter((r) => r.line === line && r.itCode.trim());
  if (!mine.length) return undefined;
  return mine.map((r) => ({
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
  { key: 'designNo', label: 'Design', width: 70 },
  { key: 'itmSize', label: 'Size', width: 44 },
  { key: 'huid', label: 'HuId', width: 64 },
  { key: 'pcs', label: 'Pcs', width: 32, num: true },
  { key: 'grossWt', label: 'GrWt', width: 56, num: true },
  { key: 'lessWt', label: 'LsWt', width: 48, num: true },
];

export function PurchaseTagGrid({
  rows,
  setRows,
  currentLine,
  lineItem,
  defaultLType,
  onEscape,
  vchDate,
}: {
  rows: PurchaseTagRow[];
  setRows: Dispatch<SetStateAction<PurchaseTagRow[]>>;
  /** The item line the operator came from: a new row belongs to it. */
  currentLine: number;
  /** ItCode of an item line (the first row's ItCode is typed; this only labels the line). */
  lineItem: (line: number) => string;
  defaultLType: string;
  onEscape: () => void;
  /** The bill's date, which the item is read at. */
  vchDate: string;
}) {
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
      const { item } = await get<{ item: { rateType: string; labourRate: number } | null }>(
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
  const handleKey = useGridKeyboard({
    rowCount: rows.length,
    onAppendRow: () => setRows((rs) => [...rs, blankTagRow(currentLine, defaultLType, rs.at(-1))]),
    onRemoveRow: (row) => {
      setRows((rs) =>
        rs.length === 1 ? [blankTagRow(currentLine, defaultLType)] : rs.filter((_, j) => j !== row),
      );
      return true;
    },
    onEscape,
  });
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const input = event.target as HTMLElement;
    const row = input.closest('tr');
    const i = row?.parentElement ? Array.from(row.parentElement.children).indexOf(row) : -1;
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
    handleKey(event);
  }
  /** MSG_TOT (TR_PURC.cs:8680-8727), of the rows with an item. */
  const typed = rows.filter((r) => r.itCode.trim());
  const sum = (of: (r: PurchaseTagRow) => number, digits: number) => {
    const total = round(
      typed.reduce((t, r) => t + of(r), 0),
      digits,
    );
    return <td className="num">{total ? total.toFixed(digits) : ''}</td>;
  };
  const box = (i: number, key: keyof PurchaseTagRow, label: string, width: number, num = false) => (
    <input
      aria-label={`Tag ${label} row ${i + 1}`}
      data-cell={key}
      // The number comes from NewTagNo and is not typed (TR_PURC.cs:8885-8898).
      readOnly={key === 'tagNo'}
      style={{ width, textAlign: num ? 'right' : undefined }}
      value={String(rows[i]![key] ?? '')}
      onChange={(e) => set(i, key, e.target.value)}
    />
  );
  return (
    <div style={{ marginTop: 8 }}>
      <h3 style={{ margin: '0 0 4px' }}>Tags</h3>
      {/* U02: MSG_PR (TR_PURC.cs:4586, 1156x85) scrolls in its own box. */}
      <div className="desk-items short">
        <table className="grid" data-testid="purchase-tag-grid" onKeyDown={onKeyDown}>
          <thead>
            <tr>
              <th className="num">Sr</th>
              <th>ItCode</th>
              <th>TagNo</th>
              <th>Counter</th>
              {CELLS.map((c) => (
                <th key={c.key} className={c.num ? 'num' : undefined}>
                  {c.label}
                </th>
              ))}
              <th className="num">NetWt</th>
              <th>LCode</th>
              <th>LType</th>
              <th className="num">LbrRate</th>
              <th className="num">LbrAmt</th>
              <th className="num">OthAmt</th>
              <th className="num">PrCost</th>
              <th className="num">Mrp</th>
              <th>Image</th>
              <th>KrCod</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} title={lineItem(r.line) ? `Item line ${r.line + 1}` : undefined}>
                <td className="num">{i + 1}</td>
                <td
                  onBlur={() => {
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
                {CELLS.map((c) => (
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
                <td>{box(i, 'lbrCode', 'LCode', 40)}</td>
                <td>
                  <input
                    aria-label={`Tag LType row ${i + 1}`}
                    style={{ width: 26, textAlign: 'center' }}
                    maxLength={1}
                    value={r.lType}
                    onChange={(e) => set(i, 'lType', e.target.value)}
                  />
                </td>
                <td className="num">{box(i, 'lbrRate', 'LbrRate', 52, true)}</td>
                <td className="num">
                  <input
                    aria-label={`Tag LbrAmt row ${i + 1}`}
                    style={{ width: 60, textAlign: 'right' }}
                    value={n(r.lbrRate) ? String(tagLabour(r) || '') : r.lbrAmt}
                    onChange={(e) => set(i, 'lbrAmt', e.target.value)}
                  />
                </td>
                <td className="num">{box(i, 'otherAmount', 'OthAmt', 56, true)}</td>
                <td className="num">{box(i, 'cost', 'PrCost', 60, true)}</td>
                <td className="num">{box(i, 'mrp', 'Mrp', 60, true)}</td>
                <td>{box(i, 'image', 'Image', 24)}</td>
                <td>{box(i, 'krCode', 'KrCod', 48)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid="purchase-tag-totals">
              <th colSpan={7}>Total</th>
              {sum((r) => n(r.pcs), 0)}
              {sum((r) => n(r.grossWt), 3)}
              {sum((r) => n(r.lessWt), 3)}
              {sum(tagNet, 3)}
              <td colSpan={3} />
              {sum(tagLabour, 2)}
              {sum((r) => n(r.otherAmount), 2)}
              {sum((r) => n(r.cost), 2)}
              {sum((r) => n(r.mrp), 2)}
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
