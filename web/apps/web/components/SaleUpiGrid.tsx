'use client';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { get } from '../lib/api';
import type { HelpColumn } from '../lib/msHelp';
import { useRowGrid } from '../lib/rowGridKeys';
import { upiTypeKnown, type UpiRow } from '../lib/saleResidual';
import { HelpDialog } from './HelpDialog';

const ROW_DELETE = 'This Row Record will Removed permantley ?'; // TR_SALE.cs:7539
const SAVE_TO_EFFECT = 'Please Save This Voucher Then Effect....'; // TR_SALE.cs:6921

type AccountRow = { code: string; name: string; group: string };
/** The account help of an unknown AcCode (TR_SALE.cs:6916-6960) and the UpiType help (:6983-6988). */
const ACCOUNT_HELP: HelpColumn[] = [
  { key: 'name', name: 'AcNameL', width: 270 },
  { key: 'code', name: 'AcCodeL', width: 80 },
  { key: 'group', name: 'GroupL', width: 170 },
];
const TYPE_HELP: HelpColumn[] = [{ key: 'type', name: 'UpiTypeL', width: 250 }];

/** The columns with their MaxLength (:6734-6752); the widths keep the grid clear of the totals (U486). */
const COLUMNS = [
  { column: 1, key: 'acCode', label: 'AcCode', title: 'AcCode', max: 10, width: 90 },
  { column: 2, key: 'acName', label: 'Name', title: 'Upi Bank Name', max: 50, width: 170 },
  { column: 3, key: 'type', label: 'Type', title: 'UpiType', max: 25, width: 110 },
  { column: 4, key: 'upiId', label: 'Id', title: 'Upi Id', max: 25, width: 130 },
  { column: 5, key: 'amount', label: 'Amt', title: 'UpiAmt', max: 10, width: 90 },
] as const;

/**
 * The Sales UPI grid MSG_UPI (TR_SALE.cs:6627-7029). Enter on an AcCode that is no account opens the bank account help,
 * on a UpiType nobody used yet the type help (F1 there takes a new type once, :6829-6833), on an amount of 0 nothing,
 * on another amount the next row; Enter on a blank AcCode leaves the grid (`onLeave`).
 */
export function SaleUpiGrid({
  rows,
  usedTypes,
  onChange,
  onMessage,
  onLeave,
}: {
  rows: UpiRow[];
  usedTypes: readonly string[];
  onChange: (update: (rows: UpiRow[]) => UpiRow[]) => void;
  onMessage: (text: string) => void;
  onLeave?: () => void;
}) {
  const grid = useRowGrid('upi');
  const [typeAdd, setTypeAdd] = useState(false);
  const [help, setHelp] = useState<
    { kind: 'account'; row: number; rows: AccountRow[] } | { kind: 'type'; row: number } | null
  >(null);
  const latest = useRef(rows);
  latest.current = rows;
  const set = (i: number, patch: Partial<UpiRow>) =>
    onChange((now) => now.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () =>
    flushSync(() =>
      onChange((now) => [...now, { acCode: '', acName: '', type: '', upiId: '', amount: '' }]),
    );
  /** The AC_MAST name of the row's code (:6962-6963); false when the code is no account. */
  const fillName = async (i: number): Promise<boolean> => {
    const code = latest.current[i]?.acCode.trim() ?? '';
    if (!code) return false;
    const found = await get<Array<{ code: unknown; name: unknown }>>(
      `/lookup/accounts?q=${encodeURIComponent(code)}&limit=20`,
    ).catch(() => null);
    if (!found) return true; // the list did not answer: the save checks the account
    const hit = found.find((r) => String(r.code ?? '').toUpperCase() === code);
    if (latest.current[i]?.acCode.trim() !== code) return Boolean(hit);
    set(i, { acName: String(hit?.name ?? '') });
    return Boolean(hit);
  };
  const enterAccount = async (i: number) => {
    if (await fillName(i)) return grid.focusCell(i, 2);
    const accounts = await get<AccountRow[]>(
      '/sales/settlement-accounts?form=sale&kind=card&limit=50',
    ).catch(() => []);
    setHelp({ kind: 'account', row: i, rows: accounts });
  };
  const onEnter = (i: number, column: number) => {
    const row = rows[i]!;
    if (column === 1) {
      if (!row.acCode.trim()) return onLeave?.();
      return void enterAccount(i);
    }
    if (column === 3 && !typeAdd && !upiTypeKnown(rows, i, usedTypes))
      return setHelp({ kind: 'type', row: i });
    if (column === 3) setTypeAdd(false);
    if (column !== 5) return grid.focusCell(i, column + 1);
    if (Number(row.amount || 0) === 0) return;
    if (i === rows.length - 1) addRow();
    grid.focusCell(i + 1, 1);
  };
  const remove = (i: number) => {
    if (!window.confirm(ROW_DELETE)) return;
    onChange((now) => now.filter((_, j) => j !== i));
    onMessage(SAVE_TO_EFFECT);
  };
  const close = (column: number) => {
    const row = help?.row ?? 0;
    setHelp(null);
    grid.focusCell(row, column);
  };
  return (
    <>
      <table
        ref={grid.root}
        onKeyDownCapture={(event) =>
          grid.onKeyDownCapture(event, {
            rowCount: rows.length,
            columns: [1, 2, 3, 4, 5],
            onEnter,
            onRemove: remove,
          })
        }
      >
        <caption>UPI {typeAdd ? '(add type)' : ''}</caption>
        {rows.length > 0 && (
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className={c.key === 'amount' ? 'num' : undefined}>
                  {c.title}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, i) => (
            <tr key={`upi-${i}`}>
              {COLUMNS.map((c) => (
                <td key={c.key} {...grid.gridCell(i, c.column)}>
                  <input
                    aria-label={`UPI ${c.label} line ${i + 1}`}
                    value={r[c.key]}
                    maxLength={c.max}
                    style={{ width: c.width }}
                    onChange={(e) =>
                      set(i, {
                        [c.key]: c.key === 'acCode' ? e.target.value.toUpperCase() : e.target.value,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key !== 'F1' || c.key !== 'type') return;
                      e.preventDefault();
                      setTypeAdd(true); // TR_SALE.cs:6829-6833
                    }}
                    onBlur={c.key === 'acCode' ? () => void fillName(i) : undefined}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <button type="button" className="ghost" data-add-row="upi" onClick={addRow}>
          + UPI row
        </button>
      )}
      {help?.kind === 'account' && (
        <HelpDialog
          label="UPI account help"
          columns={ACCOUNT_HELP}
          rows={help.rows}
          rowKey={(r) => r.code}
          // SAL-134, TR_SALE.cs:6945-6951: F1 in the help opens the Account master beside the bill.
          onF1={() => {
            close(1);
            window.open('/masters/party', '_blank');
          }}
          onPick={(r) => {
            set(help.row, { acCode: r.code, acName: r.name });
            close(1);
          }}
          onClose={() => close(1)}
        />
      )}
      {help?.kind === 'type' && (
        <HelpDialog
          label="UPI type help"
          columns={TYPE_HELP}
          rows={usedTypes.map((type) => ({ type }))}
          rowKey={(r) => r.type}
          onPick={(r) => {
            set(help.row, { type: r.type });
            close(3);
          }}
          onClose={() => close(3)}
        />
      )}
    </>
  );
}
