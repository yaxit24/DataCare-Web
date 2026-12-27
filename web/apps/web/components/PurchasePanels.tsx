'use client';

import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { formatCell, stoneGridRow, stoneGridTotals, type StoneGridRow } from '@datacare/core';
import { get } from '../lib/api';
import { balanceAsOf, balanceLabel } from '../lib/acBalance';
import { contraTyped } from '../lib/contraKeys';
import { REMOVE_ROW_QUESTION, type PurchaseColumnSetup } from './PurchaseEntryForm';
import SubDetailGrid, { type SubDetailField, type SubDetailRow } from './SubDetailGrid';

/** Parts of the Purchase screen (TR_PURC) beside its item grid: the stone grid, the balance panel and the key rule. */

/**
 * MSG_PR_IDTL's cells in its Enter order with their Column Setup name, COL_MAST 'TAG_IDTL' (TR_PURC.cs:5325-5447). The
 * Dm cells but DmSfNo have a width in the Enterprise edition only, ConWt and ItType in none.
 */
const STONE_COLUMNS: ReadonlyArray<readonly [SubDetailField, string]> = [
  ['itCode', 'ITCODE'],
  ['itName', 'ITNAME'],
  ['dmSfNo', 'DMSFNO'],
  ['pcs', 'PCS'],
  ['pcsWt', 'PCSWT'],
  ['grossWt', 'WEIGHT'],
  ['conPct', 'CON%'],
  ['rateType', 'P/W'],
  ['rate', 'RATE'],
  ['amount', 'ITAMT'],
  ['lbrRate', 'LBRRATE'],
  ['lbrAmount', 'LBRAMT'],
  ['netAmount', 'NETAMT'],
];
/** What the installer's setup hides, until the company's own is read. */
const LITE_STONE_SETUP: PurchaseColumnSetup = Object.fromEntries(
  ['DMSFNO', 'PCSWT', 'LBRRATE', 'LBRAMT'].map((name) => [name, { caption: '', shown: false }]),
);
const FIGURES = [
  'pcs',
  'pcsWt',
  'grossWt',
  'conPct',
  'rate',
  'amount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
  'conWt',
] as const;

const figures = (row: SubDetailRow): StoneGridRow => ({
  rateType: row.rateType,
  ...Object.fromEntries(FIGURES.map((key) => [key, Number(row[key] || 0) || 0])),
});
/** The row after a cell was left: a figure the arithmetic did not change keeps its text. */
function worked(row: SubDetailRow): SubDetailRow {
  const before = figures(row);
  const after = stoneGridRow(before);
  const next = { ...row };
  for (const key of FIGURES)
    if (after[key] !== before[key]) next[key] = after[key] ? String(after[key]) : '';
  return next;
}

/**
 * The stones of the current item line. Leaving a cell works its row out and gives the line its Oth Amt, Oth Wt and net
 * weight (`CommPassTotal_Pr_Idtl`, TR_PURC.cs:5866-5960); an item brings its own rate and con % into empty cells
 * (:5589-5601); a removal asks first (:5488-5513).
 */
export function PurchaseStoneGrid({
  rows,
  onRows,
  onTotals,
  parentLabel,
  canRemove,
  onLeave,
  columns = LITE_STONE_SETUP,
}: {
  rows: SubDetailRow[];
  onRows: (rows: SubDetailRow[]) => void;
  onTotals: (totals: { otherAmount: number; otherWt: number }) => void;
  parentLabel: string;
  /** False: a saved bill and no delete right, "You Have No Rights.....". */
  canRemove: () => boolean;
  /** Enter on an empty ItCode: back to the item row, on the cell after GrWt (TR_PURC.cs:5561-5570). */
  onLeave: () => void;
  columns?: PurchaseColumnSetup;
}) {
  const cells = useMemo(
    () => STONE_COLUMNS.filter(([, name]) => columns[name]?.shown !== false),
    [columns],
  );
  // Enter on an item picks it and leaves its cell in one key press: the leave reads the row as the pick left it.
  const latest = useRef(rows);
  latest.current = rows;
  const settle = (next: SubDetailRow[]) => {
    latest.current = next;
    onRows(next);
    onTotals(stoneGridTotals(next.map(figures)));
  };
  return (
    <div
      style={{ display: 'contents' }}
      data-testid="purchase-line-stones"
      onKeyDownCapture={(event) => {
        const box = event.target as HTMLInputElement;
        if (event.key !== 'Enter' || box.value?.trim()) return;
        if (!/^ItCode row \d+$/.test(box.getAttribute('aria-label') ?? '')) return;
        event.preventDefault();
        event.stopPropagation();
        onLeave();
      }}
    >
      <SubDetailGrid
        rows={rows}
        columns={cells.map(([field]) => field)}
        titles={Object.fromEntries(
          cells.flatMap(([field, name]) => {
            const own = columns[name]?.caption.trim();
            return own ? [[field, own]] : [];
          }),
        )}
        keysOnly
        onRowsChange={(next) => {
          latest.current = next;
          onRows(next);
        }}
        parentLabel={parentLabel}
        onCellCommit={(index) => {
          const now = latest.current;
          const next = now.map((row, i) => (i === index ? worked(row) : row));
          if (next.some((row, i) => FIGURES.some((key) => row[key] !== now[i]![key]))) {
            latest.current = next;
            onRows(next);
          }
          onTotals(stoneGridTotals(next.map(figures)));
        }}
        onCodePick={(index, field, picked) => {
          const row = { ...latest.current[index], [field]: String(picked.code ?? '') };
          if (field === 'dmCode') row.dmName = String(picked.name ?? '');
          else {
            row.itName = String(picked.name ?? '');
            row.itType = String(picked.IT_TYPE ?? '');
            const rate = formatCell(Number(picked.OTH_RATE ?? 0) || 0, 2);
            const con = formatCell(Number(picked.CON_PRC ?? 0) || 0, 3);
            if (!Number(row.rate || 0) && rate) row.rate = String(rate);
            if (!Number(row.conPct || 0) && con) row.conPct = String(con);
          }
          settle(latest.current.map((r, i) => (i === index ? worked(row) : r)));
        }}
        confirmRemove={(proceed) => {
          if (canRemove() && window.confirm(REMOVE_ROW_QUESTION)) proceed();
        }}
        onRowRemoved={settle}
      />
    </div>
  );
}

interface Balance {
  amount: number;
  gold: number;
  silver: number;
}
const UNITS = ['amount', 'gold', 'silver'] as const;
const TONE = { cr: '#1d4ed8', dr: '#b91c1c', nil: 'inherit' } as const;

/**
 * The supplier's balance before this bill and after it (LOpAmt / LOpGold / LOpSilver, TR_PURC.cs:14319-14362, and
 * LClAmt / lClGold / LClSilver, :15095-15242). After it: the opening plus the outstanding of the bill, and on a book of
 * one metal that metal plus the fine of the lines without an amount.
 */
export function PurchaseBalances({
  acCode,
  date,
  time,
  outstanding,
  fine,
  itmType,
}: {
  acCode: string;
  date: string;
  time: string;
  outstanding: number;
  fine: number;
  itmType: string;
}) {
  const [opening, setOpening] = useState<Balance | null>(null);
  const code = acCode.trim();
  const asOf = balanceAsOf(date, time);
  useEffect(() => {
    setOpening(null);
    if (!code || !asOf) return;
    let live = true;
    // The box changes with every key; ask once the operator has stopped typing (PartyBalance, G182).
    const timer = setTimeout(() => {
      get<Balance>(`/party/${encodeURIComponent(code)}/balance?asOf=${encodeURIComponent(asOf)}`)
        .then((b) => live && setOpening(b))
        .catch(() => live && setOpening(null));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [code, asOf]);
  if (!opening) return null;
  const metal = itmType.trim().toUpperCase();
  const closing: Balance = {
    amount: opening.amount + outstanding,
    gold: opening.gold + (metal === 'G' ? fine : 0),
    silver: opening.silver + (metal === 'S' ? fine : 0),
  };
  const labels = (balance: Balance) =>
    UNITS.map((unit) => {
      const digits = unit === 'amount' ? 2 : 3;
      const label = balanceLabel(formatCell(balance[unit], digits), unit);
      const text = unit === 'amount' ? label.text : label.text.replace('Fine', WORD[unit]);
      return (
        <span key={unit} style={{ color: TONE[label.tone], fontWeight: 600 }}>
          {text}
        </span>
      );
    });
  return (
    <div className="row" style={{ gap: 14, fontSize: 12 }}>
      <span className="muted">Opening</span>
      <span data-testid="purchase-opening" style={{ display: 'inline-flex', gap: 10 }}>
        {labels(opening)}
      </span>
      <span className="muted">Closing</span>
      <span data-testid="purchase-closing" style={{ display: 'inline-flex', gap: 10 }}>
        {labels(closing)}
      </span>
    </div>
  );
}
const WORD = { gold: 'Gold', silver: 'Silver' } as const;

/**
 * TR_PURC_KeyPress (TR_PURC.cs:12358-12370): every text box takes capitals, and the apostrophe is swallowed. Put on the
 * form's `onInputCapture`, it changes the typed text before the box's own handler reads it.
 */
export function capitalsAndNoApostrophe(event: FormEvent<HTMLElement>): void {
  const box = event.target;
  if (!(box instanceof HTMLInputElement) || (box.type !== 'text' && box.type !== 'search')) return;
  const typed = contraTyped(box.value);
  if (typed === box.value) return;
  const at = box.selectionStart ?? box.value.length;
  const caret = contraTyped(box.value.slice(0, at)).length;
  // The prototype's setter, not `box.value = …`: React watches that one and would then see no change to report.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, typed);
  box.setSelectionRange(caret, caret);
}
