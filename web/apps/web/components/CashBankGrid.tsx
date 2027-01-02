'use client';
import { useRef, type KeyboardEventHandler } from 'react';
import { PartyPicker, type LookupRow } from './LookupPicker';
import { DesktopDateInput } from './DesktopDateInput';
import { useBusinessScope } from './BusinessScope';
import { amountEnterStays, cashBankTyped } from '../lib/cashBankEntry';
import { CashAmountInput } from './CashAmountInput';
import { plainEnter } from '../lib/contraKeys';
import { keptScreens } from '../lib/keptScreens';
import { pendingLookups } from '../lib/pendingLookups';
import { AcBalanceLabel } from './AcBalanceLabel';

/**
 * The TR_CASH grid (MSG, TR_CASH.cs:1729-1830). A cash book shows Sr, AcCode, Ac Name, Amount, Kasar and Remark; a
 * bank book also shows Chq No and Clearing Dt before the amount and Charges before the kasar (:1754-1772). The
 * Chq Ac Name and Bank Name boxes under the grid belong to the current row (:2299, :2830, :3699-3736).
 *
 * The cursor takes the desktop's walk (U203): AcCode, then the It Desc box under the grid (`tItDesc_KeyDown`, TR_CASH.cs:3757-3797),
 * in a bank book the Bank Name and Chq Ac Name boxes (:3699-3755) and the Chq No and Clearing Dt cells, then Amount, Charges and
 * Kasar, then the next row's AcCode (TEXT_ENTRY_KeyDown, :2222-2326). Ac Name is never a stop, but a click or an arrow key
 * reaches it and another name can be typed over the account's (:1940-1943). The columns are drawn in that
 * order so the shared grid Enter walk (`useGridKeyboard`) takes it; only the boxes under the grid need a hand-over. The Remark cell
 * after Kasar shows what the It Desc box holds and takes no Enter (U318).
 * Every text box holds capitals without apostrophes, as every key typed on the form does (TR_CASH_KeyPress, :2862-2875; U211).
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

/**
 * U241: a blank grid row as `CommPassAdd` makes one (TR_CASH.cs:1861-1868, run by MSG_CLEAR :1811): every cell empty and
 * the Clearing Dt cell holding the voucher date, so a bank book's new row shows the date the save would store. A cash
 * book never sends the cell (`gridLinesBody`), so the date is harmless there, as it is on the desktop.
 */
export const blankLine = (vchDate: string): MLine => ({ ...mblank(), clrDate: vchDate });

/** The It Desc box under the grid (tItDesc, TR_CASH.cs:1639-1647), the narration of the row the cursor is in. */
const IT_DESC = 'Row it desc';

/** Move the cursor to the box with this aria-label and select its text, as a cursor arriving in a box does. */
function goTo(label: string) {
  const box = document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
  box?.focus();
  box?.select();
}

export function CashBankGrid({
  lines,
  setLines,
  payee,
  onBlankRow,
  bank,
  totals,
  activeRow,
  onActiveRow,
  onKeyDown,
  balanceAc,
  onBalanceAc,
  vchDate,
  vchTime,
}: {
  lines: MLine[];
  setLines: (update: (rows: MLine[]) => MLine[]) => void;
  /** The Chq Ac Name of the last row after its party is picked (TR_CASH.cs:2297-2300, `payeeAfterPick`). */
  payee: (accountName: string, current: string) => string;
  /** Ctrl+D and the row's button: blank the row in place (TR_CASH.cs:2104-2126). */
  onBlankRow: (row: number) => void;
  /** The bank book layout: Chq No, Clearing Dt and Charges columns, and the Chq Ac Name / Bank Name boxes. */
  bank: boolean;
  totals: { amount: string; kasar: string };
  activeRow: number;
  onActiveRow: (row: number) => void;
  onKeyDown: KeyboardEventHandler<HTMLTableElement>;
  /**
   * U262: the account whose balance the `LOpAmt` label under the grid shows. The desktop writes the label on a party pick
   * (TR_CASH.cs:2275-2289) and on a reopen for row 1 (DISPLAY_DATA, :2786-2804); CLEAR_DATA blanks it to ": Amt" (:2664).
   * Moving between rows leaves it alone.
   */
  balanceAc: string;
  onBalanceAc: (acCode: string) => void;
  /** The voucher's date and Time box: the balance is read before them (`MsAcBal(code, mVchDate + " " + mTime)`). */
  vchDate: string;
  vchTime: string;
}) {
  const { coYear } = useBusinessScope();
  const set = (i: number, k: keyof MLine, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  /** U498: the Ac Name typed in a row while its account was still looked up; the answer leaves it, if it is still there. */
  const typedAhead = useRef(new Map<string, string>());
  /** TR_CASH.cs:2275-2300: a found party fills Ac Name and writes its balance into LOpAmt. */
  const fillParty = (i: number, r: LookupRow) => {
    const name = String(r.name || '');
    onBalanceAc(String(r.code));
    const row = `${i} ${String(r.code).trim()}`;
    const typed = typedAhead.current.get(row);
    typedAhead.current.delete(row);
    setLines((ls) =>
      ls.map((x, j) =>
        j === i
          ? {
              ...x,
              partyName: typed && typed === x.partyName ? typed : name,
              // TR_CASH.cs:2297-2300: only the last row's pick names the payee, and only in a BANK PAY book.
              chqPrintName: i === ls.length - 1 ? payee(name, x.chqPrintName) : x.chqPrintName,
            }
          : x,
      ),
    );
  };
  const active = lines[Math.min(activeRow, lines.length - 1)];
  const activeIndex = Math.min(activeRow, lines.length - 1);
  return (
    <div style={{ overflow: 'auto', marginTop: 8 }}>
      <table className="grid desk-box" onKeyDown={onKeyDown}>
        <thead>
          <tr>
            <th>Sr</th>
            <th>AcCode</th>
            <th>Ac Name</th>
            {bank && <th>Chq No</th>}
            {bank && <th>Clearing Dt</th>}
            <th className="num">Amount</th>
            {bank && <th className="num">Charges</th>}
            <th className="num">Kasar</th>
            <th>Remark</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} onFocusCapture={() => onActiveRow(i)}>
              <td className="c">{i + 1}</td>
              <td
                onKeyDown={(e) => {
                  const box = e.target as HTMLInputElement;
                  // Enter on a code that is filled goes to the It Desc box (:2301-2303; U318).
                  if (plainEnter(e) && !e.defaultPrevented && l.partyAc.trim()) {
                    e.preventDefault();
                    goTo(IT_DESC);
                    return;
                  }
                  if (e.key !== 'ArrowRight' || box.selectionStart !== box.value.length) return;
                  e.preventDefault();
                  goTo(`Line ${i + 1} name`);
                }}
              >
                <PartyPicker
                  newAccountGroup="" // TR_CASH.cs:2254-2260: the group is the operator's
                  maxLength={8} // TR_CASH.cs:1933
                  value={l.partyAc}
                  onChange={(v) => set(i, 'partyAc', v)}
                  advanceOnPick={false}
                  onPick={(r) => {
                    // A code left with Tab or the mouse is looked up too, and then the cursor is elsewhere already.
                    const here = document.activeElement?.getAttribute('aria-label');
                    fillParty(i, r);
                    if (here === `Line ${i + 1} party`) goTo(IT_DESC);
                  }}
                  // The help only fills the row; the cursor stays in the cell (:2262-2273).
                  onHelpPick={(r) => fillParty(i, r)}
                  ariaLabel={`Line ${i + 1} party`}
                  resolveTypedCode
                  style={{ width: 120 }}
                />
              </td>
              <td>
                {/* Filled by the pick, and typed over when the voucher needs another name: 50 letters, stored as the row's
                    AC_NAME (TR_CASH.cs:1940-1943, :3040). tabIndex -1 keeps it out of the Enter walk from AcCode. */}
                <input
                  aria-label={`Line ${i + 1} name`}
                  value={l.partyName}
                  maxLength={50}
                  tabIndex={-1}
                  onChange={(e) => {
                    const name = cashBankTyped(e.target.value);
                    if (pendingLookups.pending(keptScreens.owner()))
                      typedAhead.current.set(`${i} ${l.partyAc.trim()}`, name);
                    set(i, 'partyName', name);
                  }}
                  onKeyDown={(e) => {
                    const to = e.key === 'ArrowUp' ? i : e.key === 'ArrowDown' ? i + 2 : 0;
                    // Enter goes on to the next cell the grid shows, Chq No or Amount (:2328-2332).
                    if (plainEnter(e)) goTo(`Line ${i + 1} ${bank ? 'chq no' : 'amount'}`);
                    else if (to >= 1 && to <= lines.length) goTo(`Line ${to} name`);
                    else return;
                    e.preventDefault();
                  }}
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
                  {/* U08: the typed date box with SetDate on Enter, then the Amount cell (the next tab stop). */}
                  <DesktopDateInput
                    bare
                    id={`cash-grid-clr-${i}`}
                    label={`Line ${i + 1} clearing date`}
                    value={l.clrDate}
                    coYear={coYear}
                    onChange={(iso) => set(i, 'clrDate', iso)}
                    onAdvance={() => goTo(`Line ${i + 1} amount`)}
                  />
                </td>
              )}
              <td className="num">
                <CashAmountInput
                  label={`Line ${i + 1} amount`}
                  value={l.amount}
                  onChange={(v) => set(i, 'amount', v)}
                  // TEXT_ENTRY_KeyDown column 5 (TR_CASH.cs:2305-2310): Enter on an Amount of zero keeps the cursor in the cell.
                  onKeyDown={(e) => {
                    if (plainEnter(e) && amountEnterStays(l.amount)) e.preventDefault();
                  }}
                  width={90}
                />
              </td>
              {bank && (
                <td className="num">
                  <CashAmountInput
                    label={`Line ${i + 1} charges`}
                    value={l.charges}
                    onChange={(v) => set(i, 'charges', v)}
                    width={70}
                  />
                </td>
              )}
              <td className="num">
                <CashAmountInput
                  label={`Line ${i + 1} kasar`}
                  value={l.kasar}
                  onChange={(v) => set(i, 'kasar', v)}
                  width={70}
                />
              </td>
              <td>
                {/* Column 9, after Kasar: Enter never reaches it, Kasar is the row's last stop (:2311-2327). */}
                <input
                  aria-label={`Line ${i + 1} remark`}
                  value={l.itDesc}
                  maxLength={240}
                  tabIndex={-1}
                  onChange={(e) => set(i, 'itDesc', cashBankTyped(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' || e.currentTarget.selectionEnd !== 0) return;
                    e.preventDefault();
                    goTo(`Line ${i + 1} kasar`);
                  }}
                  style={{ width: 240 }}
                />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}></td>
            <td style={{ fontWeight: 600 }}>Total :</td>
            {bank && <td colSpan={2}></td>}
            <td className="num" aria-label="Total amount">
              <b>{totals.amount}</b>
            </td>
            {bank && <td></td>}
            <td className="num" aria-label="Total kasar">
              <b>{totals.kasar}</b>
            </td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      <div style={{ marginTop: 6, textAlign: 'right' }} data-testid="cash-grid-party-balance">
        {/* LOpAmt (TR_CASH.cs:1600-1609) under the grid: "7785.00 : Cr Amt" blue, "3610.00 : Dr Amt" red, ": Amt". */}
        <AcBalanceLabel acCode={balanceAc} date={vchDate} time={vchTime} unit="amount" />
      </div>
      {active && (
        <div className="row" style={{ marginTop: 6 }}>
          <div className="field">
            <label>It Desc</label>
            <textarea
              aria-label={IT_DESC}
              value={active.itDesc}
              maxLength={240}
              rows={2}
              onChange={(e) => set(activeIndex, 'itDesc', cashBankTyped(e.target.value))}
              // tItDesc_KeyDown (TR_CASH.cs:3747-3772): a bank book goes on to Bank Name, a cash book to the row's Amount.
              onKeyDown={(e) => {
                if (!plainEnter(e)) return;
                e.preventDefault();
                goTo(bank ? 'Row bank name' : `Line ${activeIndex + 1} amount`);
              }}
              style={{ width: 535, resize: 'none' }}
            />
          </div>
        </div>
      )}
      {bank && active && (
        <div className="row" style={{ marginTop: 6 }} data-testid="cash-grid-row-details">
          {/* tbankName_KeyDown and tChqPrintName_KeyDown (TR_CASH.cs:3699-3755): It Desc, Bank Name, Chq Ac Name, then the row's Chq No. */}
          <div className="field">
            <label>Bank Name</label>
            <input
              aria-label="Row bank name"
              value={active.bankName}
              maxLength={50}
              onChange={(e) => set(activeIndex, 'bankName', cashBankTyped(e.target.value))}
              onKeyDown={(e) => {
                if (!plainEnter(e)) return;
                e.preventDefault();
                goTo('Row chq ac name');
              }}
              style={{ width: 220 }}
            />
          </div>
          <div className="field">
            <label>Chq Ac Name</label>
            <input
              aria-label="Row chq ac name"
              value={active.chqPrintName}
              maxLength={50}
              onChange={(e) => set(activeIndex, 'chqPrintName', cashBankTyped(e.target.value))}
              onKeyDown={(e) => {
                if (!plainEnter(e)) return;
                e.preventDefault();
                goTo(`Line ${activeIndex + 1} chq no`);
              }}
              style={{ width: 300 }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
