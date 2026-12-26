'use client';
import { useEffect, type KeyboardEvent } from 'react';
import { LookupPicker } from './LookupPicker';
import { ORDER_UPI_PATH } from '../lib/lookupHelp';
import { blankUpiRow, type UpiRow } from '../lib/salesOrderForm';

/**
 * G206: the Sales Order's UPI grid, TR_SALE_ORD MSG_UPI (Sr., AcCode, Upi Bank Name, UpiType, Upi Id, UpiAmt). The
 * account is picked from the account master, whose name fills Upi Bank Name. `onChange` receives an updater, so a
 * lookup that answers after the next cell was typed cannot undo that typing.
 *
 * SOR-089: PnlUpi opens with F1 on the UPI amount, on its last row (TR_SALE_ORD.cs:10868-10878); Enter on a blank AcCode
 * closes it and goes to the cash amount (:3814-3828). The rows are saved with the order.
 */
export function SalesOrderUpiGrid({
  rows,
  onChange,
  disabled,
  types,
  onClose,
}: {
  rows: UpiRow[];
  onChange: (update: (rows: UpiRow[]) => UpiRow[]) => void;
  disabled?: boolean;
  /** The UPI types used before, listed in the type cell (:3898). */
  types: readonly string[];
  onClose: () => void;
}) {
  const focusCode = (line: number) =>
    document
      .querySelector<HTMLInputElement>(`input[aria-label="UPI AcCode line ${line}"]`)
      ?.focus();
  useEffect(() => {
    // It opens on the last row, a blank one when every row is filled.
    const last = rows.at(-1);
    const blank = !!last && !last.upiAc.trim() && !Number(last.amount);
    if (!blank) onChange((current) => [...current, blankUpiRow()]);
    const line = rows.length + (blank ? 0 : 1);
    const timer = setTimeout(() => focusCode(line));
    return () => clearTimeout(timer);
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Enter in UpiType and Upi Id goes to the next cell (:3943-3949). */
  const toCell = (event: KeyboardEvent<HTMLInputElement>, label: string) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    const cell = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    cell?.focus();
    cell?.select();
  };
  /** Ctrl+D or the row's button (:3749-3764). */
  const remove = (key: string) => {
    if (!window.confirm('This Row Record will Removed permantley ?')) return;
    onChange((current) => current.filter((row) => row.key !== key));
    window.alert('Please Save This Voucher Then Effect....');
  };
  /** Enter on an amount goes to the next row, a new one after the last (:3925-3942). */
  const nextRow = (index: number) => {
    if (index === rows.length - 1) onChange((current) => [...current, blankUpiRow()]);
    setTimeout(() => focusCode(index + 2));
  };
  const set = (key: string, patch: Partial<UpiRow>) =>
    onChange((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  return (
    <fieldset id="sales-order-upi" style={{ marginTop: 8 }}>
      <legend>UPI</legend>
      <datalist id="sales-order-upi-types">
        {types.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>
      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Sr.</th>
              <th>AcCode</th>
              <th>Upi Bank Name</th>
              <th>UpiType</th>
              <th>Upi Id</th>
              <th className="num">UpiAmt</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={row.key}
                onKeyDownCapture={(event) => {
                  const box = event.target;
                  if (
                    event.key !== 'Enter' ||
                    !(box instanceof HTMLInputElement) ||
                    box.getAttribute('aria-label') !== `UPI AcCode line ${index + 1}` ||
                    box.value.trim()
                  )
                    return;
                  event.preventDefault();
                  event.stopPropagation();
                  onClose();
                }}
                onKeyDown={(event) => {
                  if (!event.ctrlKey || event.key.toLowerCase() !== 'd') return;
                  event.preventDefault();
                  remove(row.key);
                }}
              >
                <td>{index + 1}</td>
                <td>
                  <LookupPicker
                    entity="accounts"
                    searchPath={ORDER_UPI_PATH}
                    ariaLabel={`UPI AcCode line ${index + 1}`}
                    value={row.upiAc}
                    resolveTypedCode
                    onChange={(code) =>
                      set(
                        row.key,
                        code === row.upiAc ? { upiAc: code } : { upiAc: code, upiName: '' },
                      )
                    }
                    onPick={(picked) =>
                      set(row.key, {
                        upiAc: String(picked.code),
                        upiName: String(picked.name ?? ''),
                      })
                    }
                  />
                </td>
                <td data-testid={`upi-name-${index + 1}`}>{row.upiName}</td>
                <td>
                  <input
                    aria-label={`UPI Type line ${index + 1}`}
                    list="sales-order-upi-types"
                    value={row.upiType}
                    maxLength={25}
                    disabled={disabled}
                    onChange={(e) => set(row.key, { upiType: e.target.value })}
                    onKeyDown={(e) => toCell(e, `UPI Id line ${index + 1}`)}
                  />
                </td>
                <td>
                  <input
                    aria-label={`UPI Id line ${index + 1}`}
                    value={row.upiId}
                    maxLength={25}
                    disabled={disabled}
                    onChange={(e) => set(row.key, { upiId: e.target.value })}
                    onKeyDown={(e) => toCell(e, `UPI Amt line ${index + 1}`)}
                  />
                </td>
                <td>
                  <input
                    aria-label={`UPI Amt line ${index + 1}`}
                    inputMode="decimal"
                    value={row.amount}
                    disabled={disabled}
                    onChange={(e) => set(row.key, { amount: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      if (Number(row.amount)) nextRow(index);
                    }}
                    style={{ width: 100, textAlign: 'right' }}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove UPI line ${index + 1}`}
                    disabled={disabled}
                    onClick={() => remove(row.key)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange((current) => [...current, blankUpiRow()])}
      >
        + Add UPI row
      </button>{' '}
      <button type="button" className="ghost" onClick={onClose}>
        Close UPI entry
      </button>
    </fieldset>
  );
}
