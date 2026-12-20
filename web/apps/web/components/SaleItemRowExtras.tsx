'use client';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { SALE_GRID_COLUMN } from './SaleItemsGrid';
import { focusSaleStoneCell, SaleStoneGrid } from './SaleStoneGrid';
import { saleStoneTotals, type SaleStone } from '../lib/saleStones';

/**
 * U209: what the Sales item row reaches outside the grid on its Enter path — the Print Name box under the grid (tItDesc,
 * column 75 = ITM_REMARK, TR_SALE.cs:12959-12968, :19656-19665) and the stone sub-grid of the row the cursor is on
 * (MSG_IDTL, :8003-8640; components/SaleStoneGrid).
 */

/** Focus an item-grid cell's control (an editable input, or a select); false when there is none. */
export function focusSaleGridCell(row: number, column: number): boolean {
  const at = `[data-grid-row="${row}"][data-grid-column="${column}"]`;
  const el = document.querySelector<HTMLInputElement | HTMLSelectElement>(
    `${at} input:not([readonly]), ${at} select`,
  );
  if (!el) return false;
  el.focus();
  if (el instanceof HTMLInputElement) el.select();
  return true;
}

interface RowLine {
  remark: string;
  rateType: string;
  grossWt: string;
  karigarNetWt: string;
  stones?: SaleStone[];
  stonesEdited?: boolean;
}

export function useSaleItemRow<L extends RowLine>(
  lines: L[],
  setLines: Dispatch<SetStateAction<L[]>>,
  editLine: (line: L, key: 'lessWt' | 'othAmt', value: string) => L,
) {
  const [activeRow, setActiveRow] = useState(0);
  const printNameRef = useRef<HTMLInputElement>(null);
  return {
    activeRow,
    setActiveRow,
    printNameRef,
    /**
     * An item found in the Item cell fills a blank Print Name with its name and the cursor goes to the Print Name box
     * (:12959-12968). A pick that lands after the operator left the cell moves nothing.
     */
    itemPicked(i: number, picked: Record<string, unknown>) {
      const name = String(picked.name ?? '');
      // Column 58 takes the item's RATE_TYPE (:12833); a blank Print Name its name (:12959-12961).
      const rateType = String(picked.RATE_TYPE ?? '').trim();
      setLines((ls) =>
        ls.map((l, j) => (j === i ? { ...l, rateType, remark: l.remark || name } : l)),
      );
      const active = document.activeElement;
      if (!active?.closest(`[data-grid-row="${i}"][data-grid-column="${SALE_GRID_COLUMN.itCode}"]`))
        return;
      setActiveRow(i);
      window.requestAnimationFrame(() => {
        printNameRef.current?.focus();
        printNameRef.current?.select();
      });
    },
    /** Gross Enter: the stone grid's blank row (:13104-13112). */
    grossEntered(i: number) {
      setActiveRow(i);
      const at = lines[i]?.stones?.length ?? 0;
      window.requestAnimationFrame(() => focusSaleStoneCell(at));
    },
    /** CommPassTotal_Idtl (:8610-8640): the stone rows' totals write Ls Wt / Net Wt, KrNwt and Oth Amt. */
    applyStones(i: number, stones: SaleStone[]) {
      setLines((ls) =>
        ls.map((l, j) => {
          if (j !== i) return l;
          let next: L = { ...l, stones, stonesEdited: true };
          const totals = saleStoneTotals(stones, l.grossWt);
          if (totals.lessWt !== undefined) next = editLine(next, 'lessWt', totals.lessWt);
          if (totals.karigarNetWt !== undefined)
            next = { ...next, karigarNetWt: totals.karigarNetWt };
          if (totals.othAmt !== undefined) next = editLine(next, 'othAmt', totals.othAmt);
          return next;
        }),
      );
    },
  };
}

export function SaleItemRowExtras<L extends RowLine>({
  lines,
  row,
  onRemark,
}: {
  lines: L[];
  row: ReturnType<typeof useSaleItemRow<L>>;
  onRemark: (i: number, value: string) => void;
}) {
  const at = row.activeRow;
  return (
    <>
      <div className="row" style={{ marginTop: 6 }}>
        <div className="field">
          <label htmlFor="sales-print-name">Print Name</label>
          <input
            id="sales-print-name"
            ref={row.printNameRef}
            aria-label="Print Name"
            style={{ width: 260 }}
            value={lines[at]?.remark ?? ''}
            onChange={(e) => onRemark(at, e.target.value)}
            onKeyDown={(e) => {
              // tItDesc_KeyDown: Enter goes on to the row (Counter, then Design; :19656-19665).
              if (e.key !== 'Enter') return;
              e.preventDefault();
              focusSaleGridCell(at, SALE_GRID_COLUMN.designNo);
            }}
          />
        </div>
      </div>
      {lines[at] ? (
        <SaleStoneGrid
          line={at + 1}
          stones={lines[at]?.stones ?? []}
          onChange={(stones) => row.applyStones(at, stones)}
          onExit={() =>
            focusSaleGridCell(at, SALE_GRID_COLUMN.netWt) ||
            focusSaleGridCell(at, SALE_GRID_COLUMN.rate)
          }
        />
      ) : null}
    </>
  );
}
