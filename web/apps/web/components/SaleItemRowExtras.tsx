'use client';
import { useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import { SALE_GRID_COLUMN } from './SaleItemsGrid';
import { focusSaleStoneCell, SaleStoneGrid } from './SaleStoneGrid';
import { saleStoneTotals, type SaleStone } from '../lib/saleStones';
import { salePickedCells, type SaleItemPickCells, type SalePickRow } from '../lib/saleItemPick';
import { get, ApiError } from '../lib/api';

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

interface RowLine extends SalePickRow {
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
  editLine: (
    line: L,
    key: 'lessWt' | 'othAmt' | 'rate' | 'making' | 'lbrPct' | 'lbrType',
    value: string,
  ) => L,
  pick?: { vchDate: string; lbrPctShown: boolean; onError: (message: string) => void },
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
      // Drawn at once, so the cursor finds the name in its box and selects it: drawn after, it stood before what was typed.
      flushSync(() =>
        setLines((ls) =>
          ls.map((l, j) => (j === i ? { ...l, rateType, remark: l.remark || name } : l)),
        ),
      );
      // The day's rate, the item's labour rate and Lbr%, and a per-piece item's LType (:12700-12790).
      const code = String(picked.code ?? '').trim();
      if (pick && code)
        void get<SaleItemPickCells>(
          `/sales/item-pick?itCode=${encodeURIComponent(code)}&vchDate=${encodeURIComponent(pick.vchDate)}`,
        )
          .then((cells) =>
            setLines((ls) =>
              ls.map((l, j) =>
                j === i && l.itCode === code
                  ? salePickedCells(l, cells, {
                      ...{ lastRow: j === ls.length - 1, lbrPctShown: pick.lbrPctShown, editLine },
                    })
                  : l,
              ),
            ),
          )
          .catch((e: unknown) =>
            pick.onError(e instanceof ApiError ? e.body?.message || e.message : 'failed'),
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
    /** SAL-028: Enter on a tagged row's locked item code goes to the Print Name box too (:12968). */
    printNameEntered(i: number) {
      flushSync(() => setActiveRow(i));
      printNameRef.current?.focus();
      printNameRef.current?.select();
    },
    /** Gross Enter: the stone grid's blank row (:13104-13112). */
    grossEntered(i: number) {
      setActiveRow(i);
      const at = lines[i]?.stones?.length ?? 0;
      window.requestAnimationFrame(() => focusSaleStoneCell(at));
    },
    /** CommPassTotal_Idtl (:8610-8640): the stone rows' totals write Ls Wt / Net Wt, KrNwt and Oth Amt. */
    applyStones(i: number, change: (now: readonly SaleStone[]) => SaleStone[]) {
      setLines((ls) =>
        ls.map((l, j) => {
          if (j !== i) return l;
          const stones = change(l.stones ?? []);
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

/**
 * Owner decision, 31 Dec: the desktop's stone grid has no title, and its Con% is a factor, not a percentage
 * (ConWt = Weight x Con%, TR_SALE.cs:8493-8499): 1 takes the whole stone weight off, 0.2 turns carats into grams, and a
 * blank one takes nothing off. The line says so, and warns when the stones weigh more than the item.
 */
function StoneCaption({ row, line }: { row: number; line: RowLine }) {
  const less = Number(saleStoneTotals(line.stones ?? [], line.grossWt).lessWt ?? 0);
  const tooMuch = less > Number(line.grossWt || 0);
  return (
    <div data-testid="stone-caption" style={{ fontSize: 12, lineHeight: '16px' }}>
      <strong>Stone / Less Wt of row {row}</strong>{' '}
      {tooMuch ? (
        <span role="status" style={{ color: '#b91c1c' }}>
          Less Wt {less.toFixed(3)} is more than GrWt. Check Con%.
        </span>
      ) : (
        <span className="muted">Con% 1 = full weight, 0.2 = carat, blank = not taken off</span>
      )}
    </div>
  );
}

export function SaleItemRowExtras<L extends RowLine>({
  lines,
  row,
  onRemark,
  facts,
  hiddenStoneColumns,
}: {
  lines: L[];
  row: ReturnType<typeof useSaleItemRow<L>>;
  onRemark: (i: number, value: string) => void;
  /** The labels and picture of the row, beside its Print Name. */
  facts?: ReactNode;
  /** SAL-105: the stone grid's columns the company hides; undefined until they are read. */
  hiddenStoneColumns?: ReadonlySet<string>;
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
              for (const key of ['designNo', 'itmSize', 'huid', 'pcs', 'grossWt'] as const)
                if (focusSaleGridCell(at, SALE_GRID_COLUMN[key])) break;
            }}
          />
        </div>
        {facts}
      </div>
      {lines[at] ? (
        <SaleStoneGrid
          caption={<StoneCaption row={at + 1} line={lines[at]!} />}
          hidden={hiddenStoneColumns}
          line={at + 1}
          stones={lines[at]?.stones ?? []}
          onChange={(change) => row.applyStones(at, change)}
          onExit={() =>
            focusSaleGridCell(at, SALE_GRID_COLUMN.netWt) ||
            focusSaleGridCell(at, SALE_GRID_COLUMN.rate)
          }
          // TR_SALE.cs:16227-16233: Esc shows the item row's next cell after Gross, LsWt.
          onEscape={() =>
            focusSaleGridCell(at, SALE_GRID_COLUMN.lessWt) ||
            focusSaleGridCell(at, SALE_GRID_COLUMN.rate)
          }
        />
      ) : null}
    </>
  );
}
