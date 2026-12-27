'use client';

import { round } from '@datacare/core';
import { useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { LookupPicker } from './LookupPicker';
import {
  orderBillPreview,
  orderTaxChoices,
  orderTaxKey,
  shownOrderTax,
  type OrderTax,
  type OrderTaxes,
} from '../lib/salesOrderEntry';

const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The Save button of the order form (the shared `data-save-mnemonic`). */
export function focusSave(from: HTMLElement) {
  from.closest('form')?.querySelector<HTMLButtonElement>('[data-save-mnemonic]')?.focus();
}

/** Puts the cursor in a totals cell with its text selected (TEXT_ENTRY_2.SelectAll). */
export function focusOrderCell(id: string): void {
  const cell = document.getElementById(id);
  cell?.focus();
  if (cell instanceof HTMLInputElement) cell.select();
}

/** The amounts of the Old Gold and Old Silver rows: the old metal grid's totals, or the linked purchases' on a T book. */
export interface OrderMetalTotals {
  goldFine: string;
  goldAmount: string;
  silverFine: string;
  silverAmount: string;
}
type Metal = 'G' | 'S';
const METAL_ROWS = [
  { metal: 'G', label: 'Old Gold', amount: 'oldGoldAmount', fine: 'oldGoldFine' },
  { metal: 'S', label: 'Old Silver', amount: 'oldSilverAmount', fine: 'oldSilverFine' },
] as const;
const TENDER_ROWS = [
  { kind: 'bank', label: 'Cheque', account: 'bankAc', amount: 'chequeAmount' },
  { kind: 'card', label: 'Card', account: 'cardAc', amount: 'cardAmount' },
] as const;

/**
 * The Sales Order totals grid (TR_SALE_ORD MSG2_TOTAL, eleven rows, :10671-10693): Net, Tax, Total, Upi / Cash, Cheque,
 * Card, Old Gold, Old Silver, Scheme, Tot Adv and Panding. Esc from the item grid comes to the Tax row (C1-08, U222).
 *
 * SOR-159, Enter (:10943-11289): Tax, cash, cheque, card, old gold, old silver, scheme, the advance's rate and fine, then
 * the employee. A cheque or card amount first asks for its account (:11066-11078); once that is found the amount goes on.
 * An amount in Old Gold or Old Silver opens the old metal grid, or the URD purchase on a T book (:11131-11207). F1 on the
 * UPI amount opens the UPI grid (:10868-10878).
 *
 * B210: the Tax row is a list of the company's tax heads (the cell's F1 help, :11013); picking one sets its rate and code
 * (:11023-11026); the rate cell itself is read-only (EnterCell, :10762-10770). A new order opens with the tax the book
 * gives (salesOrderDefaults.ts), TAX FREE on a book that is not a tax invoice.
 */
export function SalesOrderTotals({
  taxes,
  taxCode,
  taxPct,
  lineNet,
  advance,
  otherAdvance,
  ready,
  taxRef,
  onTax,
  onAdvance,
  advanceRef,
  hasItems,
  header,
  onHeader,
  onRateCut,
  opening,
  bankLocked,
  upiAmount,
  onUpi,
  metals,
  metalGrid,
  onMetal,
}: {
  taxes: OrderTaxes | null;
  taxCode: string;
  taxPct: string;
  lineNet: number;
  advance: string;
  /** Cheque, card, UPI, old metal and scheme amounts (Tot Adv Amt, :11368). */
  otherAdvance: number;
  ready: boolean;
  taxRef?: Ref<HTMLSelectElement>;
  onTax: (tax: OrderTax) => void;
  onAdvance: (amount: string) => void;
  advanceRef?: Ref<HTMLInputElement>;
  /** The order's lines came to an amount (row 0 of the grid); Panding stays blank without it (:11334-11336). */
  hasItems: boolean;
  /** The order's header fields: the cheque, card and scheme rows and the rate cut. */
  header: Record<string, string>;
  onHeader: (field: string, value: string) => void;
  /** Row 9: the advance turned into fine gold at a rate, RCUT_RATE and RCUT_FINE (:10911-10927). */
  onRateCut: (rate: string, fine: string) => void;
  /** The party's balance without this order's own advance, credit positive; null while no party is picked. */
  opening: number | null;
  /** SOR-162: ESTMATE_BANK_LOCK keeps the cheque and card amounts shut (:10780-10784). */
  bankLocked: boolean;
  upiAmount: string;
  onUpi: () => void;
  metals: OrderMetalTotals;
  /** The old metal grid of a book that is not a T book has a button in its rows. */
  metalGrid: boolean;
  /** Enter on an amount in an old metal row, or its button; false when nothing opens and the cursor goes on. */
  onMetal: (metal: Metal, typed: number) => boolean;
}) {
  const rateLeft = useRef<string | null>(null);
  /** RowChang: the row's account was just found, so its amount goes on (:10975, :11079-11087). */
  const accountFound = useRef<string | null>(null);
  /** What is typed in an old metal amount: it only opens the grid, whose totals come back (BILL_TOTAL, :11343-11366). */
  const [typedMetal, setTypedMetal] = useState<{ metal: Metal; text: string } | null>(null);
  const rows = orderTaxChoices(taxes);
  const shown = shownOrderTax(taxes, taxCode, taxPct);
  const value = shown ? orderTaxKey(shown) : taxCode ? `${taxCode}|?` : '';
  const bill = orderBillPreview(lineNet, taxPct);
  const totalAdvance = (Number(advance) || 0) + otherAdvance;
  const rateCut = { rate: header.rateCutRate ?? '', fine: header.rateCutFine ?? '' };
  // LClAmt (:11338-11362): the opening balance and the advance.
  const closing = opening == null ? null : opening + totalAdvance;
  /** Leaving the rate: fine = advance / rate to 3 decimals, blank when either is 0. */
  const leaveRate = (typed: string) => {
    const rate = Number(typed) || 0;
    // Only a changed rate: the fine beside it can be typed, and a later advance leaves it (:10911-10927).
    if (rateLeft.current === typed) return;
    onRateCut(
      rate ? rate.toFixed(2) : '',
      rate && totalAdvance ? round(totalAdvance / rate, 3).toFixed(3) : '',
    );
  };
  /** Enter goes to the next cell of the walk. */
  const next = (event: KeyboardEvent<HTMLElement>, id: string) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    focusOrderCell(id);
  };
  const cell = { width: '100%', minWidth: 70, textAlign: 'right' } as const;
  const opener = (label: string, open: () => void) => (
    <button type="button" className="ghost" tabIndex={-1} aria-label={label} onClick={open}>
      …
    </button>
  );
  return (
    <div className="panel" data-testid="sales-order-totals" style={{ flex: '0 1 520px' }}>
      <table className="grid order-totals">
        <tbody>
          <tr>
            <th>Net Amt</th>
            <td />
            <td />
            <td className="num">
              <output aria-label="Net Amt">{ready ? money(bill.net) : '—'}</output>
            </td>
          </tr>
          <tr>
            <th>
              <label htmlFor="sales-order-tax-code">Tax</label>
            </th>
            <td>
              <select
                id="sales-order-tax-code"
                ref={taxRef}
                value={value}
                style={{ width: '100%' }}
                onChange={(event) => {
                  const picked = rows.find((row) => orderTaxKey(row) === event.target.value);
                  if (picked) onTax(picked);
                }}
                onKeyDown={(event) => next(event, 'sales-order-advance')}
              >
                {!taxCode && <option value="" />}
                {taxCode && !shown && <option value={value}>{taxCode}</option>}
                {rows.map((row) => (
                  <option key={orderTaxKey(row)} value={orderTaxKey(row)}>
                    {row.name || row.code}
                  </option>
                ))}
              </select>
            </td>
            <td>
              <input
                id="sales-order-tax"
                aria-label="Tax %"
                value={taxPct}
                readOnly
                tabIndex={-1}
                style={cell}
              />
            </td>
            <td className="num">
              <output aria-label="Tax Amt">{ready ? money(bill.tax) : '—'}</output>
            </td>
          </tr>
          <tr>
            <th>Total Amt</th>
            <td />
            <td />
            <td className="num">
              <output aria-label="Total Amt">{ready ? money(bill.total) : '—'}</output>
            </td>
          </tr>
          <tr>
            <th>Upi / Cash Amt</th>
            <td>
              <span style={{ display: 'flex', gap: 2 }}>
                <input
                  id="sales-header-upiAmount"
                  aria-label="UPI Amt"
                  title="F1: the UPI entry"
                  value={upiAmount}
                  readOnly
                  style={cell}
                  onKeyDown={(event) => {
                    if (event.key !== 'F1') return next(event, 'sales-order-advance');
                    event.preventDefault();
                    event.stopPropagation();
                    onUpi();
                  }}
                />
                {opener('UPI entry', onUpi)}
              </span>
            </td>
            <td />
            <td>
              <input
                id="sales-order-advance"
                aria-label="Upi / Cash Amt"
                inputMode="decimal"
                ref={advanceRef}
                value={advance}
                style={cell}
                onChange={(event) => onAdvance(event.target.value)}
                onKeyDown={(event) => next(event, 'sales-header-chequeAmount')}
              />
            </td>
          </tr>
          {TENDER_ROWS.map(({ kind, label, account, amount }) => (
            <tr key={kind}>
              <th>{label} Amt</th>
              <td>
                <LookupPicker
                  id={`sales-header-${account}`}
                  entity="accounts"
                  searchPath={`/sales-orders/settlement-accounts?kind=${kind}`}
                  ariaLabel={kind === 'bank' ? 'Bank A/c' : 'Card A/c'}
                  value={header[account] ?? ''}
                  onChange={(code) => onHeader(account, code)}
                  onPick={() => {
                    accountFound.current = kind;
                  }}
                  required
                  resolveTypedCode
                />
              </td>
              <td>
                {kind === 'bank' && (
                  <input
                    id="sales-header-chequeNo"
                    aria-label="Cheque No"
                    maxLength={10}
                    value={header.chequeNo ?? ''}
                    style={{ width: '100%', minWidth: 70 }}
                    onChange={(event) => onHeader('chequeNo', event.target.value)}
                    onKeyDown={(event) => next(event, 'sales-header-chequeAmount')}
                  />
                )}
              </td>
              <td>
                <input
                  id={`sales-header-${amount}`}
                  aria-label={`${label} Amt`}
                  inputMode="decimal"
                  readOnly={bankLocked}
                  value={header[amount] ?? ''}
                  style={cell}
                  onChange={(event) => onHeader(amount, event.target.value)}
                  onKeyDown={(event) => {
                    const ask =
                      Number(event.currentTarget.value) !== 0 && accountFound.current !== kind;
                    if (event.key === 'Enter' && !ask) accountFound.current = null;
                    next(
                      event,
                      ask
                        ? `sales-header-${account}`
                        : kind === 'bank'
                          ? 'sales-header-cardAmount'
                          : 'sales-header-oldGoldAmount',
                    );
                  }}
                />
              </td>
            </tr>
          ))}
          {METAL_ROWS.map(({ metal, label, amount, fine }) => {
            const total = metal === 'G' ? metals.goldAmount : metals.silverAmount;
            return (
              <tr key={metal}>
                <th>{label} Amt</th>
                <td>{metalGrid && opener(`${label} entry`, () => void onMetal(metal, 0))}</td>
                <td>
                  <input
                    id={`sales-header-${fine}`}
                    aria-label={`${label} Fine`}
                    value={metal === 'G' ? metals.goldFine : metals.silverFine}
                    readOnly
                    tabIndex={-1}
                    style={cell}
                  />
                </td>
                <td>
                  <input
                    id={`sales-header-${amount}`}
                    aria-label={`${label} Amt`}
                    title="Enter on an amount opens the old metal entry"
                    inputMode="decimal"
                    value={typedMetal?.metal === metal ? typedMetal.text : total}
                    style={cell}
                    onChange={(event) => setTypedMetal({ metal, text: event.target.value })}
                    onBlur={() => {
                      // B366: a typed 0 takes the linked purchase's amount off the order (a T book has no grid here).
                      if (typedMetal?.metal === metal && !metalGrid && !Number(typedMetal.text))
                        onMetal(metal, 0);
                      setTypedMetal(null);
                    }}
                    onKeyDown={(event) => {
                      const typed = Number(event.currentTarget.value) || 0;
                      if (event.key === 'Enter' && typed !== 0 && onMetal(metal, typed)) {
                        event.preventDefault();
                        event.stopPropagation();
                        return;
                      }
                      next(
                        event,
                        metal === 'G'
                          ? 'sales-header-oldSilverAmount'
                          : 'sales-header-schemeAmount',
                      );
                    }}
                  />
                </td>
              </tr>
            );
          })}
          <tr>
            <th>
              <label htmlFor="sales-header-schemeAmount">Scheme Amt</label>
            </th>
            <td />
            <td />
            <td>
              <input
                id="sales-header-schemeAmount"
                inputMode="decimal"
                value={header.schemeAmount ?? ''}
                style={cell}
                onChange={(event) => onHeader('schemeAmount', event.target.value)}
                onKeyDown={(event) => next(event, 'sales-order-ratecut-rate')}
              />
            </td>
          </tr>
          <tr>
            <th>Tot Adv Amt</th>
            <td>
              <input
                id="sales-order-ratecut-rate"
                aria-label="Tot Adv Rate"
                inputMode="decimal"
                value={rateCut.rate}
                style={cell}
                onFocus={(event) => {
                  rateLeft.current = event.target.value;
                }}
                onChange={(event) => onRateCut(event.target.value, rateCut.fine)}
                onBlur={(event) => leaveRate(event.target.value)}
                onKeyDown={(event) => next(event, 'sales-order-ratecut-fine')}
              />
            </td>
            <td>
              <input
                id="sales-order-ratecut-fine"
                aria-label="Fine"
                inputMode="decimal"
                value={rateCut.fine}
                style={cell}
                onChange={(event) => onRateCut(rateCut.rate, event.target.value)}
                onKeyDown={(event) => next(event, 'sales-header-empCode')}
              />
            </td>
            <td className="num">
              <output aria-label="Tot Adv Amt">{money(totalAdvance)}</output>
            </td>
          </tr>
          <tr>
            <th>Panding Amt</th>
            <td colSpan={2}>
              {closing != null && (
                <>
                  Closing balance{' '}
                  <output aria-label="Closing balance">
                    {closing
                      ? `${money(Math.abs(closing))} : ${closing > 0 ? 'Cr' : 'Dr'} Amt`
                      : ': Amt'}
                  </output>
                </>
              )}
            </td>
            <td className="num">
              <output aria-label="Panding Amt">
                {ready ? (hasItems ? money(bill.total - totalAdvance) : '') : '—'}
              </output>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
