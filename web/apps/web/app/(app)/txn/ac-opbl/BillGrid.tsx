'use client';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { billGridKeyDown } from './billGridKeys';
import {
  BILL_COLUMNS,
  TEXT_FIELDS,
  blankBill,
  fixed,
  recalc,
  type Bill,
  type BillField,
  type BillTotals,
} from './bills';

/**
 * The bill-wise grid of Party Opening (the MSG grid and its TEXT_ENTRY overlay, TR_AC_OPBL.cs:1562-1675, :3034-3142):
 * one input or select per cell, the totals under it (MSG_TOT_FILL) and the desktop's keys (billGridKeys.ts). The page owns
 * the rows; this component edits them through `setBills` and puts `boxRef` on the section that scrolls, which the page
 * uses to find the grid's first cell.
 */
export function BillGrid({
  bills,
  setBills,
  billDate,
  totals,
  boxRef,
}: {
  bills: Bill[];
  setBills: Dispatch<SetStateAction<Bill[]>>;
  billDate: string;
  totals: BillTotals;
  boxRef: RefObject<HTMLElement | null>;
}) {
  const { coYear } = useBusinessScope();
  // Desktop grids are keyboard-driven (TEXT_ENTRY_KeyDown, TR_AC_OPBL.cs:3034-3142): arrows move between cells,
  // Enter advances and adds a row after the last cell of the last row, Ctrl/Cmd+D removes a row.
  const handleGridKey = useGridKeyboard({
    rowCount: bills.length,
    columnCount: BILL_COLUMNS.length,
    onAppendRow: () =>
      setBills((rows) => [...rows, blankBill(billDate, rows[rows.length - 1]?.itType || 'A')]),
    onRemoveRow: (row) => {
      setBills((rows) =>
        rows.length === 1 ? [blankBill(billDate)] : rows.filter((_, i) => i !== row),
      );
      return true;
    },
    onEscape: () => {}, // billGridKeyDown intercepts Esc, so the shared keys never see it
  });
  // TR_AC_OPBL.cs:2905-2916 (TR_AC_OPBL_KeyPress): every typed character is upper-cased and an apostrophe is swallowed.
  const setBill = (i: number, field: BillField, raw: string) => {
    const value = TEXT_FIELDS.includes(field) ? raw.toUpperCase().replace(/'/g, '') : raw;
    setBills((rows) => rows.map((b, j) => (j === i ? recalc({ ...b, [field]: value }, field) : b)));
  };
  return (
    <section
      ref={boxRef}
      className="panel"
      style={{ overflowX: 'auto' }}
      aria-label="Bill-wise opening"
    >
      <h2>Bills</h2>
      <table className="grid" onKeyDown={(e) => billGridKeyDown(e, handleGridKey)}>
        <thead>
          <tr>
            <th>Sr.</th>
            {BILL_COLUMNS.map((c) => (
              <th key={c.field} className={c.num !== undefined ? 'num' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bills.map((b, i) => (
            <tr key={b.key}>
              <td>{i + 1}</td>
              {BILL_COLUMNS.map((c, ci) => (
                <td
                  key={c.field}
                  data-grid-row={i}
                  data-grid-column={ci}
                  className={c.num !== undefined ? 'num' : undefined}
                >
                  {c.field === 'itType' || c.field === 'sign' ? (
                    <select
                      aria-label={`${c.label} row ${i + 1}`}
                      value={b[c.field]}
                      onChange={(e) => setBill(i, c.field, e.target.value)}
                    >
                      {(c.field === 'itType' ? ['G', 'S', 'A'] : ['C', 'D']).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  ) : c.field === 'vchDate' ? (
                    // U08: the typed dd/MM/yyyy box; Enter runs SetDate (DC_Main.cs:1561-1683) and moves to the next cell.
                    <DesktopDateInput
                      id={`bill-vch-date-${i}`}
                      label={`${c.label} row ${i + 1}`}
                      bare
                      value={b.vchDate}
                      coYear={coYear}
                      onChange={(iso) => setBill(i, 'vchDate', iso)}
                      onAdvance={() => {
                        const next = (document.activeElement as HTMLElement | null)?.closest(
                          'td',
                        )?.nextElementSibling;
                        next?.querySelector<HTMLElement>('input,select')?.focus();
                      }}
                    />
                  ) : (
                    <input
                      aria-label={`${c.label} row ${i + 1}`}
                      type="text"
                      inputMode={c.num !== undefined ? 'decimal' : undefined}
                      value={b[c.field]}
                      onChange={(e) => setBill(i, c.field, e.target.value)}
                      style={{
                        width: c.width,
                        textAlign: c.num !== undefined ? 'right' : undefined,
                      }}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={7} style={{ textAlign: 'right', fontWeight: 600 }}>
              Total :
            </td>
            <td className="num">{fixed(totals.grossWt, 3)}</td>
            <td className="num">{fixed(totals.netWt, 3)}</td>
            <td colSpan={3}></td>
            <td className="num">{fixed(totals.goldFine, 3)}</td>
            <td className="num">{fixed(totals.silverFine, 3)}</td>
            <td></td>
            <td className="num">{fixed(totals.dmWt, 2)}</td>
            <td className="num">{fixed(totals.dmAmt, 2)}</td>
            <td className="num">{fixed(totals.amount, 2)}</td>
            <td>{totals.amount < 0 ? 'D' : totals.amount > 0 ? 'C' : ''}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
