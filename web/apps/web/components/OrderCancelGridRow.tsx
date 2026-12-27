'use client';
import { useRef, useState } from 'react';
import { isOrderCounterParty, round } from '@datacare/core';
import { LookupPicker } from './LookupPicker';

/** One row of the Order Cancel grid (MSG, TR_SL_ORD_ADJ.cs:2140-2218). */
export interface Row {
  ordNo: string;
  ordYear: string;
  ordBook: string;
  acCode: string;
  acName: string;
  itDesc: string;
  /** The OrdAmt cell, and the open advance the order help put there. */
  ordAmt: string;
  openAmt: number;
  adjAmt: string;
  kasarAmt: string;
  paidAc: string;
  paidAcName: string;
}
export const r2 = (value: number) => round(value, 2);
export const f2 = (value: number) => r2(value).toFixed(2);
export const n = (v: string | number) => Number(v || 0) || 0;
export const paidOf = (row: Row) => r2(n(row.adjAmt) - n(row.kasarAmt));

/**
 * Sr, OrdNo, AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt, PaidAmt, PaiidAc, Paid Ac Name. OrdNo opens the
 * pending-order help, which fills the row; every cell can be typed over (MSG_EnterCell, MSG_LeaveCell :2286-2390).
 *
 * U263: every column is a stop of the Enter walk, as TEXT_ENTRY_KeyDown moves Col + 1 from each cell (TR_SL_ORD_ADJ.cs:2774-2779;
 * only Enter on a zero AdjAmt stays, :2733-2739, and Paid Ac Name goes on to the next row, :2740-2758).
 *
 * ORC-017: AcCode looks the code up on Enter and fills Ac Name from the master, except for 00020, whose name is the
 * operator's; a code not found opens the account help (:2615-2692). A typed PaidAmt gives way to AdjAmt - KsarAmt when the
 * cell is left (:2385, :2447), and a typed Paid Ac Name is not saved (:3553), both as on the desktop.
 */
export function OrderCancelGridRow({
  row: r,
  index: i,
  setRow,
  onCellKey,
}: {
  row: Row;
  index: number;
  setRow: (i: number, patch: Partial<Row>) => void;
  onCellKey: (e: React.KeyboardEvent, i: number, column: string) => void;
}) {
  // Enter and a typed code fill Ac Name; only leaving the cell keeps a name the operator typed.
  const acAsked = useRef(false);
  const [paidTyped, setPaidTyped] = useState<string | null>(null);
  return (
    <tr key={i}>
      <td className="c">{i + 1}</td>
      <td>
        <input
          aria-label={`OrdNo row ${i + 1}`}
          data-cell={`ord-${i}`}
          value={r.ordNo}
          maxLength={8}
          readOnly={!!r.ordYear}
          onChange={(e) => setRow(i, { ordNo: e.target.value })}
          onKeyDown={(e) => onCellKey(e, i, 'ord')}
          placeholder="F1"
          style={{ width: 62 }}
        />
      </td>
      <td
        data-cell={`ac-${i}`}
        onKeyDownCapture={(e) => {
          if (e.key === 'Enter') acAsked.current = true;
        }}
        onKeyDown={(e) => onCellKey(e, i, 'ac')}
      >
        <LookupPicker
          entity="accounts"
          newAccountGroup=""
          value={r.acCode}
          onChange={(code) => {
            acAsked.current = true;
            setRow(i, { acCode: code });
          }}
          onPick={(picked) => {
            if (!acAsked.current) return;
            acAsked.current = false;
            if (!isOrderCounterParty(picked.code)) setRow(i, { acName: String(picked.name || '') });
            // Enter has moved on to Ac Name: its new text is selected, so typing replaces it.
            requestAnimationFrame(() => {
              const at = document.activeElement;
              if (at instanceof HTMLInputElement && at.dataset.cell === `name-${i}`) at.select();
            });
          }}
          ariaLabel={`AcCode row ${i + 1}`}
          placeholder=" "
          maxLength={8}
          resolveTypedCode
          required
          style={{ width: 74 }}
        />
      </td>
      <td>
        <input
          aria-label={`Ac Name row ${i + 1}`}
          data-cell={`name-${i}`}
          value={r.acName}
          maxLength={50}
          onChange={(e) => setRow(i, { acName: e.target.value })}
          onKeyDown={(e) => onCellKey(e, i, 'name')}
          style={{ width: 116 }}
        />
      </td>
      <td>
        <input
          aria-label={`It Desc row ${i + 1}`}
          data-cell={`desc-${i}`}
          value={r.itDesc}
          maxLength={150}
          onChange={(e) => setRow(i, { itDesc: e.target.value })}
          onKeyDown={(e) => onCellKey(e, i, 'desc')}
          style={{ width: 104 }}
        />
      </td>
      <td className="num">
        <input
          aria-label={`OrdAmt row ${i + 1}`}
          data-cell={`ordamt-${i}`}
          value={r.ordAmt}
          inputMode="decimal"
          maxLength={10}
          onChange={(e) => setRow(i, { ordAmt: e.target.value })}
          onBlur={() => r.ordAmt && setRow(i, { ordAmt: f2(n(r.ordAmt)) })}
          onKeyDown={(e) => onCellKey(e, i, 'ordamt')}
          style={{ width: 84, textAlign: 'right' }}
        />
      </td>
      <td className="num">
        <input
          aria-label={`AdjAmt row ${i + 1}`}
          data-cell={`adj-${i}`}
          value={r.adjAmt}
          inputMode="decimal"
          maxLength={10}
          onChange={(e) => setRow(i, { adjAmt: e.target.value })}
          onBlur={() => r.adjAmt && setRow(i, { adjAmt: f2(n(r.adjAmt)) })}
          onKeyDown={(e) => onCellKey(e, i, 'adj')}
          style={{ width: 84, textAlign: 'right' }}
        />
      </td>
      <td className="num">
        <input
          aria-label={`KsarAmt row ${i + 1}`}
          data-cell={`kasar-${i}`}
          value={r.kasarAmt}
          inputMode="decimal"
          maxLength={10}
          onChange={(e) => setRow(i, { kasarAmt: e.target.value })}
          onBlur={() => r.kasarAmt && setRow(i, { kasarAmt: f2(n(r.kasarAmt)) })}
          onKeyDown={(e) => onCellKey(e, i, 'kasar')}
          style={{ width: 84, textAlign: 'right' }}
        />
      </td>
      <td className="num">
        <input
          aria-label={`PaidAmt row ${i + 1}`}
          data-cell={`paid-${i}`}
          value={paidTyped ?? (r.ordNo || r.acCode ? f2(paidOf(r)) : '')}
          inputMode="decimal"
          maxLength={10}
          onChange={(e) => setPaidTyped(e.target.value)}
          onBlur={() => setPaidTyped(null)}
          onKeyDown={(e) => onCellKey(e, i, 'paid')}
          style={{ width: 84, textAlign: 'right' }}
        />
      </td>
      <td data-cell={`paidac-${i}`} onKeyDown={(e) => onCellKey(e, i, 'paidac')}>
        <LookupPicker
          entity="accounts"
          newAccountGroup="" // TR_SL_ORD_ADJ.cs:2713-2719
          value={r.paidAc}
          onChange={(code) => setRow(i, { paidAc: code, paidAcName: '' })}
          onPick={(picked) => setRow(i, { paidAcName: String(picked.name || '') })}
          ariaLabel={`PaiidAc row ${i + 1}`}
          placeholder="account…"
          advanceOnPick={false}
          style={{ width: 76 }}
        />
      </td>
      <td>
        <input
          aria-label={`Paid Ac Name row ${i + 1}`}
          data-cell={`paidname-${i}`}
          value={r.paidAcName}
          maxLength={50}
          onChange={(e) => setRow(i, { paidAcName: e.target.value })}
          onKeyDown={(e) => onCellKey(e, i, 'paidname')}
          style={{ width: 92 }}
        />
      </td>
    </tr>
  );
}
