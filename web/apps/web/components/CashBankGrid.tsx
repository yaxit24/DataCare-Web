'use client';
import type { KeyboardEventHandler } from 'react';
import { LookupPicker } from './LookupPicker';

/**
 * The TR_CASH grid (MSG, TR_CASH.cs:1729-1830). A cash book shows Sr, AcCode, Ac Name, Amount, Kasar and Remark; a
 * bank book also shows Chq No and Clearing Dt before the amount and Charges before the kasar (:1754-1772). The
 * Chq Ac Name and Bank Name boxes under the grid belong to the current row (:2299, :2830, :3699-3736).
 */
export interface MLine {
  partyAc: string;
  partyName: string;
  amount: string;
  kasar: string;
  itDesc: string;
  chqNo: string;
  /** ISO date; empty saves the voucher date (TR_CASH.cs:3022-3029). */
  clrDate: string;
  charges: string;
  chqPrintName: string;
  bankName: string;
}
export const mblank = (): MLine => ({
  partyAc: '',
  partyName: '',
  amount: '',
  kasar: '',
  itDesc: '',
  chqNo: '',
  clrDate: '',
  charges: '',
  chqPrintName: '',
  bankName: '',
});

export function CashBankGrid({
  lines,
  setLines,
  bank,
  totals,
  activeRow,
  onActiveRow,
  onKeyDown,
}: {
  lines: MLine[];
  setLines: (update: (rows: MLine[]) => MLine[]) => void;
  /** The bank book layout: Chq No, Clearing Dt and Charges columns, and the Chq Ac Name / Bank Name boxes. */
  bank: boolean;
  totals: { amount: string; kasar: string };
  activeRow: number;
  onActiveRow: (row: number) => void;
  onKeyDown: KeyboardEventHandler<HTMLTableElement>;
}) {
  const set = (i: number, k: keyof MLine, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const active = lines[Math.min(activeRow, lines.length - 1)];
  const activeIndex = Math.min(activeRow, lines.length - 1);
  return (
    <div style={{ overflow: 'auto', marginTop: 8 }}>
      <table className="grid" onKeyDown={onKeyDown}>
        <thead>
          <tr>
            <th>Party</th>
            <th>Name</th>
            {bank && <th>Chq No</th>}
            {bank && <th>Clearing Dt</th>}
            <th className="num">Amount</th>
            {bank && <th className="num">Charges</th>}
            <th className="num">Kasar</th>
            <th>Remark</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} onFocusCapture={() => onActiveRow(i)}>
              <td>
                <LookupPicker
                  entity="accounts"
                  value={l.partyAc}
                  onChange={(v) => set(i, 'partyAc', v)}
                  // B127: Enter on a blank AcCode opens the party help (TEXT_ENTRY_KeyDown col 1, TR_CASH.cs:2216-2249).
                  required
                  onPick={(r) => {
                    const name = String(r.name || '');
                    setLines((ls) =>
                      ls.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              partyName: name,
                              // TR_CASH.cs:2299 fills the Chq Ac Name box with the account name.
                              chqPrintName: x.chqPrintName.trim() ? x.chqPrintName : name,
                            }
                          : x,
                      ),
                    );
                  }}
                  ariaLabel={`Line ${i + 1} party`}
                  style={{ width: 120 }}
                />
              </td>
              <td>
                <input
                  value={l.partyName}
                  onChange={(e) => set(i, 'partyName', e.target.value)}
                  style={{ width: 130 }}
                />
              </td>
              {bank && (
                <td>
                  <input
                    aria-label={`Line ${i + 1} chq no`}
                    value={l.chqNo}
                    maxLength={10}
                    onChange={(e) => set(i, 'chqNo', e.target.value)}
                    style={{ width: 80 }}
                  />
                </td>
              )}
              {bank && (
                <td>
                  <input
                    type="date"
                    aria-label={`Line ${i + 1} clearing date`}
                    value={l.clrDate}
                    onChange={(e) => set(i, 'clrDate', e.target.value)}
                    style={{ width: 130 }}
                  />
                </td>
              )}
              <td className="num">
                <input
                  aria-label={`Line ${i + 1} amount`}
                  value={l.amount}
                  onChange={(e) => set(i, 'amount', e.target.value)}
                  style={{ width: 90, textAlign: 'right' }}
                />
              </td>
              {bank && (
                <td className="num">
                  <input
                    aria-label={`Line ${i + 1} charges`}
                    value={l.charges}
                    onChange={(e) => set(i, 'charges', e.target.value)}
                    style={{ width: 70, textAlign: 'right' }}
                  />
                </td>
              )}
              <td className="num">
                <input
                  aria-label={`Line ${i + 1} kasar`}
                  value={l.kasar}
                  onChange={(e) => set(i, 'kasar', e.target.value)}
                  style={{ width: 70, textAlign: 'right' }}
                />
              </td>
              <td>
                <input
                  aria-label={`Line ${i + 1} remark`}
                  value={l.itDesc}
                  onChange={(e) => set(i, 'itDesc', e.target.value)}
                  style={{ width: 140 }}
                />
              </td>
              <td>
                <button
                  type="button"
                  className="danger"
                  onClick={() =>
                    setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [mblank()]))
                  }
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td></td>
            <td style={{ fontWeight: 600 }}>Total :</td>
            {bank && <td colSpan={2}></td>}
            <td className="num" aria-label="Total amount">
              <b>{totals.amount}</b>
            </td>
            {bank && <td></td>}
            <td className="num" aria-label="Total kasar">
              <b>{totals.kasar}</b>
            </td>
            <td colSpan={2}></td>
          </tr>
        </tfoot>
      </table>
      {bank && active && (
        <div className="row" style={{ marginTop: 6 }} data-testid="cash-grid-row-details">
          <div className="field">
            <label>Line {activeIndex + 1} · Chq Ac Name</label>
            <input
              aria-label="Row chq ac name"
              value={active.chqPrintName}
              maxLength={50}
              onChange={(e) => set(activeIndex, 'chqPrintName', e.target.value)}
              style={{ width: 300 }}
            />
          </div>
          <div className="field">
            <label>Bank Name</label>
            <input
              aria-label="Row bank name"
              value={active.bankName}
              maxLength={50}
              onChange={(e) => set(activeIndex, 'bankName', e.target.value)}
              style={{ width: 220 }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
