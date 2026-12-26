'use client';
import { useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';
import type { SaleReturnGridRules } from '@datacare/core';
import { useGridKeyboard } from './GridKeyboard';
import { GridModeToggle } from './ExtendedGrid';
import { LookupPicker } from './LookupPicker';
import { focusSaleStoneCell, SaleStoneGrid } from './SaleStoneGrid';
import {
  applyReceivedStones,
  designChosen,
  itemChosen,
  leaveReceivedCell,
  RECEIVED_COLUMNS,
  RECEIVED_HIDDEN,
  receivedFigure,
  receivedLength,
  type ReceivedColumn,
  type ReceivedKey,
  type ReceivedLine,
} from '../lib/saleReturnReceived';
import { recalcReturnStone } from '../lib/saleReturnStones';
import { gridColumns, type GridColumnSetup } from '../lib/gridColumnSetup';
import { ROW_REMOVE_QUESTION } from '../lib/saleReturnIssued';

/**
 * The Sales Return's "Receive Item" grid (NextDm TR_SALE_RTN MSG_PR, :3560-3748) with its Total row (MSG_PR_TOT) and the
 * stone grid of the row the cursor is on (MSG_RTN_IDTL, :2905-3027).
 *
 * Typing works the row out from what it was when the cell was entered (lib/saleReturnReceived.ts leaveReceivedCell), so
 * the figures move at once and are the desktop's when the cell is left; the cell itself shows the typed text until then.
 */
export const RECEIVED_STONES = 'sale-return-received-stones';

/** The columns whose sum the Total row shows (MSG_PR_TOT_FILL, :5084-5117). */
const TOTALLED: ReadonlySet<ReceivedKey> = new Set<ReceivedKey>([
  'pcs',
  'grossWt',
  'otherWt',
  'netWt',
  'ghtWt',
  'fineWt',
  'metalAmount',
  'labourAmount',
  'otherAmount',
  'mrp',
  'totalAmount',
  'netAmount',
]);
/** The stable names of the two boxes the page's help and the tests address. */
const LABEL: Partial<Record<ReceivedKey, string>> = { itCode: 'Item', tagNo: 'Tag' };
const labelOf = (column: ReceivedColumn) => LABEL[column.key] ?? column.caption;

export function focusReceivedCell(row: number, key: ReceivedKey): boolean {
  const input = document.querySelector<HTMLInputElement>(
    `[data-received-row="${row}"] [data-received-cell="${key}"] input:not([readonly])`,
  );
  if (!input) return false;
  input.focus();
  input.select();
  return true;
}

export function SaleReturnReceivedGrid({
  lines,
  setLines,
  rules,
  newLine,
  fresh,
  setup,
  onBillLineHelp,
  onTagTyped,
  onEscape,
}: {
  lines: ReceivedLine[];
  setLines: Dispatch<SetStateAction<ReceivedLine[]>>;
  rules: SaleReturnGridRules;
  newLine: () => ReceivedLine;
  /** A new voucher (EntryMode not E): a design pick brings its touch, wastage and labour (:4065-4083). */
  fresh: boolean;
  /** COL_MAST 'SALES RETURNE'. */
  setup: readonly GridColumnSetup[];
  /** F1 on a blank item cell; true when the bill's lines were listed (:3872-3874). */
  onBillLineHelp: (row: number) => boolean;
  /** The cursor leaves a Tag cell that was typed in. The cell is plain text (:4137-4361 has no Tag branch). */
  onTagTyped: (row: number, tag: string) => void;
  /** Esc leaves the grid for the totals (:14984-15040). */
  onEscape: () => void;
}) {
  const [full, setFull] = useState(false);
  const [active, setActive] = useState(0);
  const [draft, setDraft] = useState<{
    row: number;
    key: ReceivedKey;
    text: string;
    before: ReceivedLine;
  } | null>(null);
  const columns = [
    ...gridColumns(RECEIVED_COLUMNS, setup),
    ...(full ? RECEIVED_HIDDEN.map((column) => ({ ...column, title: column.caption })) : []),
  ];
  const at = Math.min(active, lines.length - 1);
  const change = (row: number, next: (line: ReceivedLine) => ReceivedLine) =>
    setLines((rows) => rows.map((line, index) => (index === row ? next(line) : line)));
  const type = (row: number, key: ReceivedKey, text: string) => {
    const before = draft?.row === row && draft.key === key ? draft.before : lines[row]!;
    setDraft({ row, key, text, before });
    change(row, () => leaveReceivedCell(before, key, text, rules));
  };
  const append = () => setLines((rows) => [...rows, newLine()]);
  const remove = (row: number) => {
    setDraft(null);
    setLines((rows) => (rows.length === 1 ? [newLine()] : rows.filter((_, i) => i !== row)));
  };
  const gridKeys = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: append,
    onRemoveRow: (row) => {
      if (!window.confirm(ROW_REMOVE_QUESTION)) return false;
      remove(row);
      return true;
    },
    onEscape,
  });
  /** GrWt Enter: 0 is refused unless the item is priced by pieces (:4312-4316), then the row's stones (:4318-4324). */
  const grossKey = (event: KeyboardEvent, row: number) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    const line = lines[row]!;
    if (!line.itCode.trim()) return;
    event.preventDefault();
    if (Number(line.grossWt || 0) === 0) {
      if (line.rateType.trim().toUpperCase() !== 'P') return;
      focusReceivedCell(row, 'netWt');
      return;
    }
    focusSaleStoneCell(line.stones.length, 'IT_CODE', RECEIVED_STONES);
  };
  const input = (line: ReceivedLine, row: number, column: ReceivedColumn) => {
    const { key } = column;
    const editing = draft?.row === row && draft.key === key;
    const right = column.places !== undefined;
    return (
      <input
        aria-label={`${labelOf(column)} row ${row + 1}`}
        style={{ width: column.width, textAlign: right ? 'right' : 'left' }}
        value={editing ? draft.text : line[key]}
        inputMode={right ? 'decimal' : undefined}
        maxLength={receivedLength(column)}
        // B214: a blank Tag makes a new tag at save (NewTagNo, :4596-4722); N keeps it loose.
        placeholder={key === 'tagNo' ? 'new tag' : undefined}
        // NetAmt is worked out whatever is typed in it (:4993, :5074).
        readOnly={key === 'netAmount'}
        onChange={(event) =>
          type(
            row,
            key,
            right ? event.target.value : event.target.value.toUpperCase().replaceAll("'", ''),
          )
        }
        onBlur={() => {
          if (!editing) return;
          setDraft(null);
          if (key === 'tagNo') onTagTyped(row, draft.text.trim());
        }}
      />
    );
  };
  const cell = (line: ReceivedLine, row: number, column: ReceivedColumn) => {
    switch (column.key) {
      case 'itCode':
        return (
          <LookupPicker
            entity="items"
            ariaLabel={`Item row ${row + 1}`}
            value={line.itCode}
            onChange={(value) => change(row, (now) => ({ ...now, itCode: value }))}
            onPick={(item) => change(row, (now) => itemChosen(now, item))}
            resolveTypedCode
            maxLength={receivedLength(column)}
            style={{ width: column.width }}
          />
        );
      case 'tblCode':
        return (
          // The counter master and its help (:4181-4200).
          <LookupPicker
            entity="counters"
            required
            ariaLabel={`Counter row ${row + 1}`}
            value={line.tblCode}
            maxLength={receivedLength(column)}
            onChange={(value) => change(row, (now) => ({ ...now, tblCode: value }))}
            style={{ width: column.width }}
          />
        );
      case 'designNo':
        return (
          // F1 lists the Design Book of the item's product (:4029-4083); any other text stands.
          <LookupPicker
            entity="item-designs"
            searchPath={`/lookup/item-designs?itCode=${encodeURIComponent(line.itCode.trim())}`}
            ariaLabel={`Design row ${row + 1}`}
            value={line.designNo}
            onChange={(value) => change(row, (now) => ({ ...now, designNo: value }))}
            onPick={(design) => change(row, (now) => designChosen(now, design, fresh, rules))}
            freeText
            maxLength={receivedLength(column)}
            placeholder="F1"
            style={{ width: column.width }}
          />
        );
      default:
        return input(line, row, column);
    }
  };
  const total = (key: ReceivedKey) =>
    receivedFigure(
      key,
      lines.reduce((sum, line) => sum + (Number(line[key]) || 0), 0),
    );
  return (
    <div className="desk-parts" data-testid="sale-return-received">
      <GridModeToggle
        full={full}
        setFull={setFull}
        extendedCount={RECEIVED_HIDDEN.length}
        testId="sale-return-grid-mode"
        skipTab
      />
      {/* U02: MSG_PR (:2676, 1159x86) scrolls in its own box. */}
      <div className="desk-items short">
        <table
          className="grid"
          aria-label="Receive Item"
          style={{ fontSize: 13 }}
          onKeyDown={gridKeys}
        >
          <thead>
            <tr>
              <th>Sr</th>
              {columns.map((column) => (
                <th key={column.key} className={column.places === undefined ? undefined : 'num'}>
                  {column.title}
                </th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, row) => (
              <tr key={row} data-received-row={row} onFocusCapture={() => setActive(row)}>
                <td>{row + 1}</td>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    data-received-cell={column.key}
                    className={column.places === undefined ? undefined : 'num'}
                    onKeyDown={(event) => {
                      if (column.key === 'grossWt') grossKey(event, row);
                      if (column.key !== 'itCode' || event.key !== 'F1') return;
                      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
                      if (line.itCode.trim() || !onBillLineHelp(row)) return;
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                  >
                    {cell(line, row, column)}
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove received row ${row + 1}`}
                    // The question of Ctrl+D (:3835-3837).
                    onClick={() => window.confirm(ROW_REMOVE_QUESTION) && remove(row)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid="sale-return-received-total">
              <td></td>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={column.places === undefined ? undefined : 'num'}
                  data-total={column.key}
                >
                  {column.key === 'designNo'
                    ? 'Total :'
                    : TOTALLED.has(column.key)
                      ? total(column.key)
                      : ''}
                </td>
              ))}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      {lines[at] && (
        <div className="desk-stones">
          <SaleStoneGrid
            line={at + 1}
            label={`Received stones line ${at + 1}`}
            testId={RECEIVED_STONES}
            recalc={recalcReturnStone}
            stones={lines[at].stones}
            onChange={(stones) => change(at, (now) => applyReceivedStones(now, stones, rules))}
            onExit={() => void focusReceivedCell(at, 'netWt')}
          />
        </div>
      )}
    </div>
  );
}
