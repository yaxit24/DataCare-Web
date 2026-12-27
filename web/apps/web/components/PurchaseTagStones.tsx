'use client';

import { useMemo, useRef } from 'react';
import {
  formatCell,
  purchaseTagStoneRow,
  purchaseTagStoneTotals,
  type PurchaseTagStoneRow,
} from '@datacare/core';
import { get } from '../lib/api';
import { REMOVE_ROW_QUESTION, type PurchaseColumnSetup } from './PurchaseEntryForm';
import SubDetailGrid, {
  blankSubDetailRow,
  isSubDetailRowFilled,
  SUB_DETAIL_COLUMNS,
  type SubDetailField,
  type SubDetailRow,
} from './SubDetailGrid';

/** MSG_IDTL's cells in its Enter order (TR_PURC.cs:7568-7678) with the COL_MAST name that hides one ('TAG_IDTL'). */
const STONE_CELLS: ReadonlyArray<readonly [field: SubDetailField, column: string]> = [
  ['itCode', 'ITCODE'],
  ['itName', 'ITNAME'],
  ['dmCode', 'DMCODE'],
  ['dmName', 'DMNAME'],
  ['dmColor', 'DMCOLOR'],
  ['dmSize', 'DMSIZE'],
  ['dmOrigin', 'DMORIGIN'],
  ['dmRemark', 'DMREMARK'],
  ['dmSfNo', 'DMSFNO'],
  ['pcs', 'PCS'],
  ['pcsWt', 'PCSWT'],
  ['karigarWt', 'KRWT'],
  ['karigarLessPct', 'KRLS%'],
  ['grossWt', 'WEIGHT'],
  ['conPct', 'CON%'],
  ['rateType', 'P/W'],
  ['rate', 'RATE'],
  ['amount', 'ITAMT'],
  ['karigarConPct', 'KRCON%'],
  ['karigarRateType', 'KRP/W'],
  ['karigarRate', 'PRATE'],
  ['karigarAmount', 'PAMT'],
  ['lbrRate', 'LBRRATE'],
  ['lbrAmount', 'LBRAMT'],
  ['netAmount', 'NETAMT'],
];
const FIGURES = [
  'pcs',
  'pcsWt',
  'karigarWt',
  'karigarLessPct',
  'grossWt',
  'conPct',
  'rate',
  'amount',
  'karigarConPct',
  'karigarRate',
  'karigarAmount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
  'conWt',
  'karigarConWt',
  'oldKrWt',
  'oldGrWt',
] as const;

const figures = (row: SubDetailRow): PurchaseTagStoneRow => ({
  rateType: row.rateType,
  ...Object.fromEntries(FIGURES.map((key) => [key, Number(row[key] || 0) || 0])),
});
const shown = (columns: PurchaseColumnSetup, name: string) => columns[name]?.shown !== false;

/** The row after a cell was left; a figure the arithmetic did not change keeps its text. */
export function workedTagStone(row: SubDetailRow, columns: PurchaseColumnSetup): SubDetailRow {
  const before = figures(row) as Record<string, number>;
  const after = purchaseTagStoneRow(figures(row), {
    karigarConPct: shown(columns, 'KRCON%'),
    karigarWt: shown(columns, 'KRWT'),
  }) as Record<string, number>;
  const next = { ...row };
  for (const key of FIGURES)
    if (after[key] !== before[key]) next[key] = after[key] ? String(after[key]) : '';
  return next;
}

/** The LsWt and OthAmt cells the stones give their tag row (a zero total leaves the cell alone). */
export function tagCellsFromStones(rows: readonly SubDetailRow[]): {
  lessWt?: string;
  otherAmount?: string;
} {
  const totals = purchaseTagStoneTotals(rows.map(figures));
  return {
    ...(totals.lessWt !== undefined ? { lessWt: String(totals.lessWt) } : {}),
    ...(totals.otherAmount !== undefined ? { otherAmount: String(totals.otherAmount) } : {}),
  };
}

/**
 * The item's own cells of a stone row (TR_PURC.cs:7863-7885): item type, Con% into an empty cell, and on a tag row added
 * here (`MSG[53]` = 'A', set by CommPassAdd :8744; a reopened tag has 'E', :12246; U337) its OTH_RATE: a fixed price (F)
 * into an empty NetAmt, any other into an empty Rate, and its type into an empty P/W.
 */
export function stoneItemCells(
  row: SubDetailRow,
  item: { itType?: unknown; conPct?: unknown; rate?: unknown; rateType?: unknown },
  newTag: boolean,
): SubDetailRow {
  const next: SubDetailRow = { ...row, itType: String(item.itType ?? '') };
  const con = formatCell(Number(item.conPct ?? 0) || 0, 3);
  if (!Number(row.conPct || 0) && con) next.conPct = String(con);
  if (!newTag) return next;
  const rate = formatCell(Number(item.rate ?? 0) || 0, 2);
  const type = String(item.rateType ?? '').trim();
  if (type === 'F') {
    if (!Number(row.netAmount || 0) && rate) next.netAmount = String(rate);
  } else {
    if (!Number(row.rate || 0) && rate) next.rate = String(rate);
    if (type && !row.rateType?.trim()) next.rateType = type;
  }
  return next;
}

/**
 * The stones of the current tag row. Enter on the tag's GrWt comes here, on the empty last row (TR_PURC.cs:10401-10406),
 * and Enter on an empty ItCode goes back to the tag's LsWt (:7820-7827).
 */
export function PurchaseTagStones({
  rows,
  onRows,
  newTag,
  parentLabel,
  columns,
  onBack,
  onRemoved,
}: {
  rows: SubDetailRow[];
  /** The rows, and the tag cells they give when the row was worked out. */
  onRows: (rows: SubDetailRow[], cells?: ReturnType<typeof tagCellsFromStones>) => void;
  /** The tag row is not saved yet. */
  newTag: boolean;
  parentLabel: string;
  columns: PurchaseColumnSetup;
  onBack: () => void;
  onRemoved: () => void;
}) {
  const cells = useMemo(
    () => STONE_CELLS.filter(([, name]) => shown(columns, name)).map(([field]) => field),
    [columns],
  );
  const titles = useMemo(
    () =>
      Object.fromEntries(
        STONE_CELLS.map(([field, name]) => [
          field,
          columns[name]?.caption ||
            (field === 'karigarRate'
              ? 'PRate'
              : field === 'karigarAmount'
                ? 'PAmt'
                : SUB_DETAIL_COLUMNS[field].label),
        ]),
      ),
    [columns],
  );
  const list = rows.length ? rows : [blankSubDetailRow()];
  // Enter on an item picks it and leaves its cell in one key press, before the picked row is drawn: leaving the cell
  // works out the row as the pick left it, not the drawn one, which would take the item's Rate and P/W away again.
  const latest = useRef(list);
  latest.current = list;
  const settle = (next: SubDetailRow[]) => {
    latest.current = next;
    onRows(next, tagCellsFromStones(next));
  };
  return (
    <div
      data-testid="purchase-tag-stones"
      onKeyDownCapture={(event) => {
        const box = event.target as HTMLInputElement;
        if (event.key !== 'Enter' || !/^ItCode row /.test(box.getAttribute('aria-label') ?? ''))
          return;
        if (box.value.trim()) return;
        event.preventDefault();
        event.stopPropagation();
        onBack();
      }}
    >
      <SubDetailGrid
        rows={list}
        columns={cells}
        titles={titles}
        testId="purchase-tag-stone"
        keysOnly
        onRowsChange={(next) => {
          latest.current = next;
          onRows(next);
        }}
        parentLabel={parentLabel}
        onCellCommit={(index) => {
          const now = latest.current[index];
          if (!now || !isSubDetailRowFilled(now)) return;
          settle(
            latest.current.map((row, i) => (i === index ? workedTagStone(row, columns) : row)),
          );
        }}
        onCodePick={(index, field, picked) => {
          const row = { ...latest.current[index], [field]: String(picked.code ?? '') };
          if (field === 'dmCode') {
            row.dmName = String(picked.name ?? '');
            const rate = formatCell(Number(picked.SL_RATE ?? 0) || 0, 2);
            if (!Number(row.rate || 0) && rate) row.rate = String(rate); // :7937-7940
            settle(latest.current.map((r, i) => (i === index ? workedTagStone(row, columns) : r)));
            return;
          }
          row.itName = String(picked.name ?? '');
          const filled = stoneItemCells(
            row,
            {
              ...{ itType: picked.IT_TYPE, conPct: picked.CON_PRC },
              ...{ rate: picked.OTH_RATE, rateType: picked.OTH_RATE_TYPE },
            },
            newTag,
          );
          settle(latest.current.map((r, i) => (i === index ? workedTagStone(filled, columns) : r)));
        }}
        confirmRemove={(proceed) => {
          if (window.confirm(REMOVE_ROW_QUESTION)) proceed();
        }}
        onRowRemoved={(next) => {
          settle(next);
          onRemoved();
        }}
      />
    </div>
  );
}

/** A labour code of the LCode cell (LBR_MAST): its category's first two characters name the cell its value fills. */
export interface TagLabourCode {
  code: string;
  category: string;
  value: number;
}

export async function findLabourCode(code: string): Promise<TagLabourCode | null> {
  const typed = code.trim();
  if (!typed) return null;
  const rows = await get<Array<{ code: string; name: string; LBR_VAL?: unknown }>>(
    `/lookup/labour?q=${encodeURIComponent(typed)}&limit=20`,
  );
  const row = rows.find((r) => String(r.code).trim() === typed);
  return row
    ? { code: typed, category: String(row.name ?? ''), value: Number(row.LBR_VAL ?? 0) || 0 }
    : null;
}
