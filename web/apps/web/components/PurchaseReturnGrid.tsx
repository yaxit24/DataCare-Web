'use client';
import { useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import type { PurchaseReturnRowSettings } from '@datacare/core';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { TAG_BY_ITEM_PATH } from '../lib/lookupHelp';
import { useGridKeyboard } from './GridKeyboard';
import {
  ExtendedBodyCells,
  ExtendedHeaderCells,
  extendedGridColumnCount,
  GridModeToggle,
} from './ExtendedGrid';
import {
  blank,
  extendedLineFields,
  gridColumns,
  gridTotals,
  leaveCell,
  pickItem,
  pickTag,
  TOTAL_KEYS,
  typeCell,
  walkHiddenReturnCells,
  type Line,
  type TextKey,
  type TotalKey,
} from '../lib/purchaseReturnForm';

/** The company's column setup of this grid (COL_MAST 'PURC RETURN', TR_KR_ISU.cs:3154-3181). */
export interface ReturnColumnSetup {
  name: string;
  caption: string;
  shown: boolean;
}

const ROW_QUESTION = 'This Row Record will Removed permantley ?'; // :3250
const ROW_DONE = 'Record is Deleted....'; // :3256
const DUPLICATE_TAG = 'Duplicate Tag No'; // :3360
const TEXT_CELLS = new Set<TextKey>(['tagNo', 'itCode', 'itDesc', 'tblCode', 'designNo', 'lType']);
const DIGITS: Record<TotalKey, number> = {
  pcs: 0,
  grossWt: 3,
  lessWt: 3,
  netWt: 3,
  ghtWt: 3,
  fineWt: 3,
  metalAmount: 2,
  labourAmount: 2,
  otherAmount: 2,
  netAmount: 2,
  bagWt: 3,
};

/** The item grid of Purchase Return (TR_KR_ISU MSG) with its total row (MSG_TOT). */
export function PurchaseReturnGrid({
  lines,
  setLines,
  settings,
  columns,
  rowChange,
  full,
  setFull,
  onRow,
  onEscape,
  onMessage,
}: {
  lines: Line[];
  setLines: Dispatch<SetStateAction<Line[]>>;
  settings: PurchaseReturnRowSettings;
  columns: readonly ReturnColumnSetup[];
  /** SL_ROW_CHANGE 'Y': a picked tag goes straight to a new row (:3470-3482). */
  rowChange: boolean;
  full: boolean;
  setFull: Dispatch<SetStateAction<boolean>>;
  /** The row the cursor is on: the tag image and the item stock label follow it. */
  onRow: (row: number) => void;
  /** Esc goes to the totals (:5341-5367). */
  onEscape: () => void;
  onMessage: (text: string, bad: boolean) => void;
}) {
  const box = useRef<HTMLTableElement>(null);
  const setup = useMemo(
    () => new Map(columns.map((c) => [c.name.trim().toUpperCase(), c])),
    [columns],
  );
  const hidden = useMemo(
    () => new Set([...setup].filter(([, c]) => !c.shown).map(([name]) => name)),
    [setup],
  );
  const shown = useMemo(
    () =>
      gridColumns
        .map((c) => ({ ...c, setup: setup.get(c.name.toUpperCase()) }))
        .filter((c) => full || c.setup?.shown !== false),
    [setup, full],
  );
  const columnCount = extendedGridColumnCount(full, shown.length, extendedLineFields.length);

  const setRow = (row: number, change: (line: Line) => Line) =>
    setLines((rows) => rows.map((line, i) => (i === row ? change(line) : line)));
  const type = (row: number, key: TextKey, value: string) =>
    setRow(row, (line) => typeCell(line, key, value, settings));

  function addRow() {
    setLines((rows) => [...rows, blank()]);
  }
  const focusTag = (row: number) => {
    let tries = 0;
    const attempt = () => {
      const input = box.current?.querySelector<HTMLInputElement>(
        `input[aria-label="TagNo line ${row + 1}"]`,
      );
      if (input) input.focus();
      else if (tries++ < 10) requestAnimationFrame(attempt);
    };
    requestAnimationFrame(attempt);
  };

  function tagPicked(row: number, tag: LookupRow) {
    const line = lines[row];
    if (!line) return;
    // The row already holds this tag (a loaded or imported line, or the pick itself being resolved again on leave).
    if (line.vchSrno && line.tagNo === String(tag.code)) return;
    const serial = Number(tag.VCH_SRNO ?? 0);
    const elsewhere = lines.some(
      (other, i) =>
        i !== row && other.tagNo === String(tag.code) && Number(other.vchSrno ?? 0) === serial,
    );
    if (elsewhere) {
      onMessage(DUPLICATE_TAG, true);
      type(row, 'tagNo', '');
      return;
    }
    // :3470-3482: under SL_ROW_CHANGE a tag on the last row opens a new one, so the walk never crosses its hidden cells.
    const opensRow = rowChange && row === lines.length - 1;
    setRow(row, (current) => {
      const picked = pickTag(current, tag, settings);
      return opensRow ? picked : walkHiddenReturnCells(picked, hidden, settings);
    });
    if (opensRow) {
      addRow();
      focusTag(row + 1);
    }
  }

  /** Ctrl+D and the ×: the desktop asks, then empties the row where it stands; an empty row is not saved (:3248-3262). */
  const askAndEmpty = (row: number) => {
    if (!window.confirm(ROW_QUESTION)) return;
    setRow(row, () => blank());
    onMessage(ROW_DONE, false);
  };

  const gridKey = useGridKeyboard({
    rowCount: lines.length,
    columnCount,
    onAppendRow: addRow,
    onRemoveRow: (row) => {
      askAndEmpty(row);
      return false;
    },
    onEscape,
  });

  const totals = gridTotals(lines);
  const totalText = (key: TextKey): string => {
    if (!(TOTAL_KEYS as readonly string[]).includes(key)) return '';
    const value = totals[key as TotalKey];
    return value === 0 ? '' : value.toFixed(DIGITS[key as TotalKey]);
  };

  return (
    <div className="panel">
      <h2>Returned Items</h2>
      <GridModeToggle
        labels={{ full: 'All columns', compact: 'Main columns' }}
        full={full}
        setFull={setFull}
        extendedCount={extendedLineFields.length}
        testId="purchase-return-grid-mode"
        skipTab
      />
      {/* U02: the item grid (TR_KR_ISU MSG) scrolls in its own box. */}
      <div className="desk-items">
        <table
          ref={box}
          className="grid"
          data-testid="purchase-return-grid"
          onKeyDown={(event) => {
            // :3603-3609: a gross weight of 0 keeps the cursor in the cell, unless the item is charged per piece.
            const at = (event.target as HTMLElement).closest<HTMLElement>('[data-cell="grossWt"]');
            const line = at ? lines[Number(at.dataset.gridRow)] : undefined;
            if (
              event.key === 'Enter' &&
              line &&
              !Number(line.grossWt) &&
              String(line.rateType ?? '').toUpperCase() !== 'P'
            ) {
              event.preventDefault();
              return;
            }
            gridKey(event);
          }}
        >
          <thead>
            <tr>
              <th>Sr</th>
              {shown.map((c) => (
                <th key={c.key} className={TEXT_CELLS.has(c.key) ? undefined : 'num'}>
                  {c.setup?.caption || c.name}
                </th>
              ))}
              <ExtendedHeaderCells full={full} fields={extendedLineFields} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, row) => (
              <tr
                key={row}
                onFocus={() => onRow(row)}
                onBlur={() => setRow(row, (current) => leaveCell(current, settings))}
              >
                <td>{row + 1}</td>
                {shown.map((c, column) => {
                  const label = `${c.name} line ${row + 1}`;
                  const cell = {
                    'data-grid-row': row,
                    'data-grid-column': column,
                    'data-cell': c.key,
                  };
                  if (c.key === 'tagNo')
                    return (
                      <td key={c.key} {...cell}>
                        <LookupPicker
                          // B218: the tag help lists tags in stock (:3318-3330); no original purchase is needed.
                          entity="available-tags"
                          searchPath={TAG_BY_ITEM_PATH}
                          ariaLabel={label}
                          value={line.tagNo}
                          maxLength={c.maxLength}
                          onChange={(value) => type(row, 'tagNo', value)}
                          onPick={(tag) => tagPicked(row, tag)}
                          style={{ width: c.width }}
                        />
                      </td>
                    );
                  if (c.key === 'itCode')
                    return (
                      <td key={c.key} {...cell}>
                        <LookupPicker
                          entity="items"
                          ariaLabel={label}
                          value={line.itCode}
                          maxLength={c.maxLength}
                          onChange={(value) => type(row, 'itCode', value)}
                          onPick={(item) => setRow(row, (current) => pickItem(current, item))}
                          resolveTypedCode
                          style={{ width: c.width }}
                        />
                      </td>
                    );
                  const text = TEXT_CELLS.has(c.key);
                  return (
                    <td key={c.key} className={text ? undefined : 'num'} {...cell}>
                      <input
                        aria-label={label}
                        style={{ width: c.width, textAlign: text ? 'left' : 'right' }}
                        maxLength={c.maxLength}
                        inputMode={text ? undefined : 'decimal'}
                        value={String(line[c.key] ?? '')}
                        onChange={(event) =>
                          type(
                            row,
                            c.key,
                            c.key === 'lType'
                              ? event.target.value.toUpperCase()
                              : event.target.value,
                          )
                        }
                      />
                    </td>
                  );
                })}
                <ExtendedBodyCells
                  full={full}
                  fields={extendedLineFields}
                  line={line}
                  row={row}
                  baseColumns={shown.length}
                  setValue={(at, key, value) => type(at, key, value)}
                  cellProps={(at, column) => ({
                    'data-grid-row': at,
                    'data-grid-column': column,
                  })}
                />
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove line ${row + 1}`}
                    tabIndex={-1}
                    onClick={() => askAndEmpty(row)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot data-testid="purchase-return-grid-total">
            <tr>
              <td></td>
              {shown.map((c) => (
                <td
                  key={c.key}
                  data-total={c.key}
                  className={TEXT_CELLS.has(c.key) ? undefined : 'num'}
                >
                  <b>{c.key === 'itDesc' ? 'Total :' : totalText(c.key)}</b>
                </td>
              ))}
              {full && <td colSpan={extendedLineFields.length}></td>}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
