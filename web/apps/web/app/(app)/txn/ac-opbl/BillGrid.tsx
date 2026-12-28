'use client';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { REMOVE_ROW_QUESTION } from '../../../../components/PurchaseEntryForm';
import { gridColumns, type GridColumnSetup } from '../../../../lib/gridColumnSetup';
import { billGridKeyDown } from './billGridKeys';
import {
  BILL_COLUMNS,
  FINE_CELLS,
  TEXT_FIELDS,
  blankBill,
  fixed,
  recalc,
  type Bill,
  type BillField,
  type BillTotals,
} from './bills';

/** MSG_TOT_FILL's cells (:1882-1965); Cr/Dr shows the side of the amount. */
function totalCell(field: BillField, totals: BillTotals): string {
  if (field === 'sign') return totals.amount < 0 ? 'D' : totals.amount > 0 ? 'C' : '';
  const column = BILL_COLUMNS.find((c) => c.field === field);
  return field in totals ? fixed(totals[field as keyof BillTotals], column?.num ?? 0) : '';
}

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
  columnSetup,
  refuse,
}: {
  bills: Bill[];
  setBills: Dispatch<SetStateAction<Bill[]>>;
  billDate: string;
  totals: BillTotals;
  boxRef: RefObject<HTMLElement | null>;
  /** COL_MAST of book AC_OPBL: hidden and renamed columns (MSG_CLEAR, TR_AC_OPBL.cs:1634-1650). */
  columnSetup: GridColumnSetup[];
  /** Shows the desktop's message when Enter would leave ItType or Cr/Dr empty. */
  refuse: (message: string) => void;
}) {
  const { coYear } = useBusinessScope();
  const columns = gridColumns(
    BILL_COLUMNS.map((c) => ({ ...c, caption: c.label })),
    columnSetup,
  );
  // Desktop grids are keyboard-driven (TEXT_ENTRY_KeyDown, TR_AC_OPBL.cs:3034-3142): arrows move between cells,
  // Enter advances and adds a row after the last cell of the last row, Ctrl/Cmd+D removes a row.
  const handleGridKey = useGridKeyboard({
    rowCount: bills.length,
    columnCount: columns.length,
    onAppendRow: () =>
      setBills((rows) => [...rows, blankBill(billDate, rows[rows.length - 1]?.itType)]),
    onRemoveRow: (row) => {
      if (!window.confirm(REMOVE_ROW_QUESTION)) return false; // as every other voucher grid asks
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
  // MSG_LeaveCell (:1783-1830): leaving a figure or Cr/Dr works the row's fine out again.
  const leave = (i: number, field: BillField) => {
    if (FINE_CELLS.includes(field))
      setBills((rows) => rows.map((b, j) => (j === i ? recalc(b, field, true) : b)));
  };
  return (
    <section
      ref={boxRef}
      className="panel"
      style={{ overflowX: 'auto' }}
      aria-label="Bill-wise opening"
    >
      <h2>Bills</h2>
      <table className="grid" onKeyDown={(e) => billGridKeyDown(e, handleGridKey, refuse)}>
        <thead>
          <tr>
            <th>Sr.</th>
            {columns.map((c) => (
              <th key={c.field} className={c.num !== undefined ? 'num' : undefined}>
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bills.map((b, i) => (
            <tr key={b.key}>
              <td>{i + 1}</td>
              {columns.map((c, ci) => (
                <td
                  key={c.field}
                  data-grid-row={i}
                  data-grid-column={ci}
                  data-field={c.field}
                  onBlur={() => leave(i, c.field)}
                  className={c.num !== undefined ? 'num' : undefined}
                >
                  {c.field === 'itType' || c.field === 'sign' ? (
                    <select
                      aria-label={`${c.label} row ${i + 1}`}
                      value={b[c.field]}
                      onChange={(e) => setBill(i, c.field, e.target.value)}
                    >
                      {(c.field === 'itType' ? ['', 'G', 'S', 'A'] : ['', 'C', 'D']).map((v) => (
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
                        // The desktop's columns all fit its 1159 px grid (Q-partyop-1-desk.png).
                        width: Math.round(c.width * 0.78),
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
            <td></td>
            {columns.map((c) => (
              <td key={c.field} className={c.num !== undefined ? 'num' : undefined}>
                {c.field === 'itemDesc' ? <b>Total :</b> : totalCell(c.field, totals)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
