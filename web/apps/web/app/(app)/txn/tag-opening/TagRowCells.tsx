'use client';

import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import { LABOUR_CODE_LOCKS, type TagColumnKey, type TagColumnView } from './tagOpeningColumns';

/** The text of each main-row cell, by line field (the page's line carries these and more). */
export type TagRowValues = Record<Exclude<TagColumnKey, 'fine'>, string> & {
  lbrCodeApplied: string;
};
type EditedKey = Exclude<TagColumnKey, 'fine'>;

export interface TagRowCellsProps {
  columns: readonly TagColumnView[];
  line: TagRowValues;
  /** The row's place in the grid (0-based). */
  row: number;
  /** The Fine column's text: worked out from the row, or the stored fine. */
  fine: string;
  /** The item help of the item cell (narrowed by the Item Type combo, U21). */
  itemSearchPath: string;
  /** The page's grid-cell attributes, so the shared grid keyboard finds each cell. */
  gridCell: (row: number, column: number) => Record<string, unknown>;
  onChange: (key: EditedKey, value: string) => void;
  onItemPick: (picked: LookupRow) => void;
  onLabourPick: (picked: LookupRow) => void;
  /** A cell takes the cursor: the row owns the image and stone panels, and a net weight cell takes the scale. */
  onFocusCell: (key: EditedKey) => void;
  /** A cell that works the row out is left (CommPassTotal, TR_TAG_OPBL.cs:5849). */
  onBlurCell: (key: EditedKey) => void;
}

/**
 * The cells of one tag row, as the company's column setup shows them (TR_TAG_OPBL MSG_CLEAR, :5060-5230, :5385-5400):
 * ItCode and LCode are lookups, Fine is the worked-out weight, every other cell is a box. With a labour code on the row
 * Lbr%, LbrRate, LbrAmt and Mrp take no typing (MSG_EnterCell, :5754-5764), yet stay a stop of the Enter walk, as the
 * desktop's read-only box does.
 */
export function TagRowCells({
  columns,
  line,
  row,
  fine,
  itemSearchPath,
  gridCell,
  onChange,
  onItemPick,
  onLabourPick,
  onFocusCell,
  onBlurCell,
}: TagRowCellsProps) {
  // A labour code the master gave (picked, or saved with the row) locks the cells it fills; text still being typed does not.
  const hasLabourCode = line.lbrCodeApplied !== '' && line.lbrCodeApplied === line.lbrCode;
  return (
    <>
      {columns.map((column) => {
        const { key } = column;
        if (key === 'fine')
          return (
            <td key={key} className="num" data-testid={`tag-opening-fine-row-${row + 1}`}>
              {fine}
            </td>
          );
        const cell = {
          ...gridCell(row, column.cell),
          className: column.numeric ? 'num' : undefined,
        };
        if (key === 'itCode')
          return (
            <td key={key} {...cell} onFocus={() => onFocusCell(key)}>
              <LookupPicker
                entity="items"
                searchPath={itemSearchPath}
                ariaLabel={`Item code row ${row + 1}`}
                value={line.itCode}
                onChange={(value) => onChange(key, value)}
                onPick={onItemPick}
                // Enter on a blank item cell opens the item help (TR_TAG_OPBL.cs:8101-8118), as the voucher grids do.
                required
                style={{ width: column.width }}
              />
            </td>
          );
        if (key === 'lbrCode')
          return (
            <td key={key} {...cell} onFocus={() => onFocusCell(key)}>
              {/* The desktop opens the labour help only for a code it does not find (:8993-9020). */}
              <LookupPicker
                entity="labour"
                ariaLabel={`Tag opening lbrCode row ${row + 1}`}
                value={line.lbrCode}
                onChange={(value) => onChange(key, value)}
                onPick={onLabourPick}
                openOnFocus={false}
                placeholder="F1"
                style={{ width: column.width }}
              />
            </td>
          );
        const locked = hasLabourCode && LABOUR_CODE_LOCKS.has(key);
        return (
          <td key={key} {...cell}>
            <input
              aria-label={
                key === 'tagNo' ? `Tag no row ${row + 1}` : `Tag opening ${key} row ${row + 1}`
              }
              placeholder={key === 'tagNo' ? 'auto' : undefined}
              // The counter cell is a 3-character box (TR_TAG_OPBL.cs:5712-5714), as BAR_DETL.TBL_CODE is; the labour type
              // one character (:5700).
              maxLength={key === 'tblCode' ? 3 : key === 'lbrType' ? 1 : undefined}
              value={line[key]}
              // A locked cell shows its value and stays a stop of the Enter walk; it takes no typing.
              aria-readonly={locked || undefined}
              title={locked ? 'Given by the labour code' : undefined}
              onChange={(e) => {
                if (locked) return;
                onChange(key, key === 'lbrType' ? e.target.value.toUpperCase() : e.target.value);
              }}
              // TR_TAG_OPBL reads the scale only while the net-weight cell is current, and works the row out when a
              // weight, counter or design cell is left.
              onFocus={() => onFocusCell(key)}
              onBlur={column.tracksRow ? () => onBlurCell(key) : undefined}
              style={{
                width: column.width,
                textAlign: column.numeric ? 'right' : undefined,
                background: locked ? '#f0f3f7' : undefined,
              }}
            />
          </td>
        );
      })}
    </>
  );
}
