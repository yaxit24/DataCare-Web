'use client';
import { useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { atTextEnd, atTextStart } from '../../../../lib/gridCaret';
import { openRowGrid } from '../../../../lib/rowGridKeys';
import {
  arrowTotalsCell,
  EMPLOYEE_ROW,
  nextTotalsCell,
  type TotalsCellAt,
} from '../../../../lib/saleTotalsWalk';
import { EmployeeName } from '../../../../components/EmployeeName';
import { LookupPicker } from '../../../../components/LookupPicker';
import { SaleOrderAdvanceField } from '../../../../components/SaleOrderAdvanceField';
import { SaleSettlementAmount } from '../../../../components/SaleSettlementAmount';
import { SaleTaxField, SaleTcsCode, type SaleTax } from '../../../../components/SaleTaxField';
import { SaleTdsAmount } from '../../../../components/SaleTdsAmount';
import { SaleTotalsLine, type SaleTotalsRow } from './SaleTotalsLine';

type Metal = 'G' | 'S';
/** A box of the page: its value and its setter. */
type Box = readonly [string, (value: string) => void];
export interface SaleSettlementProps {
  /** The figures of MSG2_TOTAL, in its row order. */
  figures: SaleTotalsRow[];
  /** MSG2_TOTAL rows 1 to 4. */
  discountPct: Box;
  discountAmount: Box;
  tax: SaleTax;
  taxAmount: Box;
  /** Row 3: the TCS heads (codes 20 and 00), the picked code, its % and the rupees (:18489-18553, :18014). */
  tcs: { code: string; pick: (code: string, pct: string) => void; pct: Box; amount: Box };
  /** Row 4: TDS under SL_TDS_TAX (or on a bill that has one), else the typed round-off; neither on an unfixed sale. */
  tds?: { code: Box; pct: Box; amount: number };
  roundOff?: Box;
  /** Rows 6 and 7 with their accounts; `bankLocked` is ESTMATE_BANK_LOCK (G205). */
  cheque: Box;
  chequeAc: Box;
  chequeNo: Box;
  card: Box;
  cardAc: Box;
  bankLocked: boolean;
  /** Row 8: the order advance, and the credit notes beside it. */
  order: { no: Box; amount: Box; onBook: (book: string) => void; onError: (m: string) => void };
  creditNote: Box;
  /** Rows 9 and 10: the old metal taken in, and where a typed amount goes (:18756-18842). */
  old: { amounts: Record<Metal, number>; open: (metal: Metal, typed: number) => boolean };
  scheme: Box;
  schemeAc: Box;
  /** Row 12: Cash, with the UPI total beside it (the sum of the UPI rows, :15086). */
  cash: Box;
  cashRef: RefObject<HTMLInputElement | null>;
  upi: string;
  cashPaid: Box;
  kasar: Box;
  /** After the totals: tEmpCode, tBankName, tCrDays, tVchDesc, then Save (:17648, :19225, :20357). */
  employee: Box;
  bankName: Box;
  crDays: Box;
  description: Box;
  /** The rest of the bill's boxes, folded, under the employee's line. */
  children?: ReactNode;
}

const UPGRADE =
  'This Function Not Working in Your Software Virson Please Upgrad Advance or Enterprise Then Try'; // :18282
const CELL = 'input:not([type="checkbox"]), select, [data-totals-label]';

/** The boxes of a totals row in column order of `columns` (1 name, 2 per cent or number, 3 amount). */
function Cells({ row, columns, children }: { row: number; columns: string; children: ReactNode }) {
  return (
    <div className="desk-totals-row" data-totals-row={row} data-totals-columns={columns}>
      {children}
    </div>
  );
}
const cellsOf = (wrap: HTMLElement): Array<[HTMLElement, TotalsCellAt]> => {
  const columns = String(wrap.dataset.totalsColumns).split(',').map(Number);
  const boxes = [...wrap.querySelectorAll<HTMLElement>(CELL)].filter(
    (box) => !box.closest('[role="dialog"]'),
  );
  return columns.flatMap((column, i) =>
    boxes[i] ? [[boxes[i], { row: Number(wrap.dataset.totalsRow), column }]] : [],
  );
};

/** Cursor to the Discount amount: where Esc in the item grid goes (SAL-655, TR_SALE.cs:16215-16225). */
export function focusSaleTotals(row = 1, column = 3): void {
  for (const wrap of document.querySelectorAll<HTMLElement>(`[data-totals-row="${row}"]`)) {
    const found = cellsOf(wrap).find(([, at]) => at.column === column);
    if (!found) continue;
    found[0].focus();
    if (found[0] instanceof HTMLInputElement) found[0].select();
    return;
  }
}

/**
 * The totals grid MSG2_TOTAL of the Sales form (TR_SALE.cs:17726-17875): one line a row, with its caption, its boxes and
 * its amount, at the right of the form (U483), and with its keys: Enter and the arrows
 * (lib/saleTotalsWalk, SAL-482, SAL-484), Esc to Employee (SAL-657, :16235-16239), F1 on UPI and on the credit note to
 * their rows (SAL-130, :18319-18337), F1 on the Discount caption (SAL-485, :18315), the cells' lengths (SAL-488,
 * :17914-17952), and Employee, Bank Name, Cr Days and Vch Desc before Save (SAL-445).
 */
export function SaleSettlementPanel(p: SaleSettlementProps) {
  const root = useRef<HTMLDivElement>(null);
  /** An old metal amount being typed; it opens its grid or purchase on Enter and is never the amount itself. */
  const [typed, setTyped] = useState<{ metal: Metal; text: string } | null>(null);

  const all = () =>
    [...(root.current?.querySelectorAll<HTMLElement>('[data-totals-row]') ?? [])].flatMap(cellsOf);
  const go = (to: (exists: (at: TotalsCellAt) => boolean) => TotalsCellAt | null): boolean => {
    const cells = all();
    const find = (at: TotalsCellAt) =>
      cells.find(([, c]) => c.row === at.row && c.column === at.column)?.[0];
    const at = to((c) => !!find(c));
    const box = at && find(at);
    if (!box) return false;
    box.focus();
    if (box instanceof HTMLInputElement) box.select();
    return true;
  };
  const enter = (at: TotalsCellAt) => {
    if (go((exists) => nextTotalsCell(at, exists))) return;
    document.querySelector<HTMLElement>('.voucher-actions [data-mnemonic="save"]')?.focus();
  };
  /** An account picked in a row's help: on to the row's number, else the next row (:18421-18424, :18943). */
  const settled = (row: number) => () => {
    const from = document.activeElement;
    window.requestAnimationFrame(() => {
      const active = document.activeElement;
      // An operator who has moved on keeps the cursor.
      if (!active || active === document.body || active === from) enter({ row, column: 1 });
    });
  };
  /** The key of an amount that opens something first; true when it did (:18660-18677, :18756-18842). */
  const opens = ({ row, column }: TotalsCellAt): boolean => {
    if (column !== 3) return false;
    if (row === 8 && Number(p.order.amount[0] || 0) !== 0 && !p.order.no[0].trim())
      return go(() => ({ row: 8, column: 2 }));
    if (row !== 9 && row !== 10) return false;
    const metal: Metal = row === 9 ? 'G' : 'S';
    const amount = Number(typed?.metal === metal ? typed.text || 0 : p.old.amounts[metal]);
    setTyped(null);
    return p.old.open(metal, amount);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const target = event.target as HTMLElement;
    if (target.closest('[role="dialog"]') || target.getAttribute('aria-expanded') === 'true')
      return;
    const at = all().find(([box]) => box === target)?.[1];
    if (!at) return;
    const take = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.key === 'Enter') {
      take();
      if (!opens(at)) enter(at);
    } else if (event.key === 'Escape' && at.row <= 14) {
      take();
      go(() => ({ row: EMPLOYEE_ROW, column: 3 }));
    } else if (event.key === 'F1' && at.column === 1) {
      if (at.row === 1) window.alert(UPGRADE);
      else if (at.row === 8) openRowGrid('crnt');
      else if (at.row === 12) openRowGrid('upi');
      else return;
      take();
    } else if (event.key.startsWith('Arrow')) {
      // A list box keeps Up and Down for its own choice.
      const list = target instanceof HTMLSelectElement;
      if (list && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return;
      if (event.key === 'ArrowLeft' && !atTextStart(target)) return;
      if (event.key === 'ArrowRight' && !atTextEnd(target)) return;
      if (at.row > 14) return;
      take();
      go((exists) => arrowTotalsCell(at, event.key, exists));
    }
  };

  const field = (label: string, [value, set]: Box, max: number, extra: object = {}) => (
    <div className={`field${max === 10 || max === 3 ? ' short' : max > 12 ? ' long' : ''}`}>
      <label>{label}</label>
      <input value={value} maxLength={max} onChange={(e) => set(e.target.value)} {...extra} />
    </div>
  );
  const oldMetal = (metal: Metal, row: number, label: string) => {
    const amount = p.old.amounts[metal];
    const text = typed?.metal === metal ? typed.text : amount ? amount.toFixed(2) : '';
    return (
      <Cells row={row} columns="3">
        {field(label, [text, (value) => setTyped({ metal, text: value })], 12, {
          inputMode: 'decimal',
          // A 0 counts however the box is left (MSG2_TOTAL_LeaveCell writes the cell).
          onBlur: () => {
            if (typed?.metal === metal && Number(typed.text || 0) === 0) p.old.open(metal, 0);
            setTyped(null);
          },
        })}
      </Cells>
    );
  };
  /** A row of the list; one the bill does not have (Hallmark) is left out. */
  const line = (caption: string, boxes?: ReactNode) => {
    const row = p.figures.find(([name]) => name === caption);
    return row ? <SaleTotalsLine row={row}>{boxes}</SaleTotalsLine> : boxes;
  };
  return (
    <div className="desk-settle" ref={root} onKeyDown={onKeyDown}>
      <div className="panel sale-totals" role="group" aria-label="Totals">
        {line('Net Amt')}
        {line(
          'Disc Amt',
          <>
            <Cells row={1} columns="1,2,3">
              <div className="field short">
                {/* The row's name, a cell of its own on the desktop: the arrows reach it and F1 answers there. */}
                <label data-totals-label tabIndex={-1}>
                  Discount %
                </label>
                <input
                  value={p.discountPct[0]}
                  maxLength={10}
                  onChange={(e) => p.discountPct[1](e.target.value)}
                />
              </div>
              {field('Discount ₹', p.discountAmount, 12)}
            </Cells>
          </>,
        )}
        {line(
          'Tax Amt',
          <>
            <Cells row={2} columns="1,2,3">
              <SaleTaxField tax={p.tax} />
              {field('Tax ₹', p.taxAmount, 12, { inputMode: 'decimal' })}
            </Cells>
          </>,
        )}
        {line('Hallmark Amt')}
        {line(
          'Tcs Amt',
          <>
            <Cells row={3} columns="1,2,3">
              <SaleTcsCode rows={p.tax.rows} code={p.tcs.code} onPick={p.tcs.pick} />
              {field('TCS %', p.tcs.pct, 10)}
              {field('TCS ₹', p.tcs.amount, 12, { inputMode: 'decimal' })}
            </Cells>
          </>,
        )}
        {line(
          p.tds ? 'Tds Amt' : 'Rof Amt',
          <>
            {p.tds && (
              <Cells row={4} columns="1,2,3">
                {field('TDS Code', p.tds.code, 50)}
                {field('TDS %', p.tds.pct, 10)}
                <SaleTdsAmount amount={p.tds.amount} />
              </Cells>
            )}
            {p.roundOff && (
              <Cells row={4} columns="3">
                {field('Round Off', p.roundOff, 12)}
              </Cells>
            )}
          </>,
        )}
        {line('Total Amt')}
        {line(
          'Cheque Amt',
          <>
            <Cells row={6} columns="3,1">
              <SaleSettlementAmount
                {...{ label: 'Cheque ₹', kind: 'cheque', accountLabel: 'Cheque Bank A/c' }}
                {...{ amount: p.cheque[0], onAmount: p.cheque[1], locked: p.bankLocked }}
                {...{ account: p.chequeAc[0], onAccount: p.chequeAc[1], onSettled: settled(6) }}
              />
            </Cells>
            <Cells row={6} columns="2">
              {field('Cheque No', p.chequeNo, 10, { style: { width: 72 } })}
            </Cells>
          </>,
        )}
        {line(
          'Card Amt',
          <>
            <Cells row={7} columns="3,1">
              <SaleSettlementAmount
                {...{ label: 'Card ₹', kind: 'card', accountLabel: 'Card A/c' }}
                {...{ amount: p.card[0], onAmount: p.card[1], locked: p.bankLocked }}
                {...{ account: p.cardAc[0], onAccount: p.cardAc[1], onSettled: settled(7) }}
              />
            </Cells>
          </>,
        )}
        {line(
          'Crnt / Ord Amt',
          <>
            <Cells row={8} columns="2,3">
              <SaleOrderAdvanceField
                {...{ ordNo: p.order.no[0], onOrdNo: p.order.no[1], onOrdBook: p.order.onBook }}
                {...{ ordAmt: p.order.amount[0], onOrdAmt: p.order.amount[1] }}
                onError={p.order.onError}
              />
            </Cells>
            <Cells row={8} columns="1">
              {field('Current Adjustment', p.creditNote, 12, { placeholder: 'credit note' })}
            </Cells>
          </>,
        )}
        {line('Old Gold Amt', <>{oldMetal('G', 9, 'Old Gold ₹')}</>)}
        {line('Old Silver Amt', <>{oldMetal('S', 10, 'Old Silver ₹')}</>)}
        {line(
          'Scheme Amt',
          <>
            <Cells row={11} columns="3,1">
              <SaleSettlementAmount
                {...{ label: 'Scheme Amount', kind: 'scheme', accountLabel: 'Scheme A/c' }}
                {...{ amount: p.scheme[0], onAmount: p.scheme[1] }}
                {...{ account: p.schemeAc[0], onAccount: p.schemeAc[1], onSettled: settled(11) }}
              />
            </Cells>
          </>,
        )}
        {line(
          'Upi / Cash Amt',
          <>
            <Cells row={12} columns="3,1">
              {field('Cash ₹', p.cash, 12, { ref: p.cashRef, 'data-testid': 'sales-cash' })}
              {/* TR_SALE.cs:15086, :17919: the UPI figure is the total of the UPI rows; F1 opens them. */}
              {field('UPI ₹', [p.upi, () => undefined], 12, {
                placeholder: 'UPI',
                ...{ readOnly: true, 'aria-readonly': true, title: 'F1: the UPI rows' },
              })}
            </Cells>
          </>,
        )}
        {line(
          'Cash Paid Amt',
          <>
            <Cells row={13} columns="3">
              {field('Cash Paid', p.cashPaid, 12)}
            </Cells>
          </>,
        )}
        {line(
          'Kasar Amt',
          <>
            <Cells row={14} columns="3">
              {field('Kasar ₹', p.kasar, 12)}
            </Cells>
          </>,
        )}
        {line('Os Amt')}
      </div>
      <div className="panel sale-foot">
        <Cells row={EMPLOYEE_ROW} columns="3">
          <div className="field">
            <label>Employee</label>
            {/* tEmpCode_KeyDown (TR_SALE.cs:17877-17920): a code EMP_MAST does not have, blank included, opens the employee help (B141). */}
            <LookupPicker
              entity="employees"
              value={p.employee[0]}
              onChange={p.employee[1]}
              ariaLabel="Employee"
              required
            />
            <EmployeeName code={p.employee[0]} />
          </div>
        </Cells>
        <Cells row={EMPLOYEE_ROW + 1} columns="3">
          {field('Bank Name', p.bankName, 50)}
        </Cells>
        <Cells row={EMPLOYEE_ROW + 2} columns="3">
          {field('CrDay', p.crDays, 3)}
        </Cells>
        <Cells row={EMPLOYEE_ROW + 3} columns="3">
          {field('Vch Desc', p.description, 250)}
        </Cells>
        {p.children}
      </div>
    </div>
  );
}
