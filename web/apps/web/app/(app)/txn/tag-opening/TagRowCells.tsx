'use client';

import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import type { CellHelpKind } from './tagCellHelp';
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
  /** A cell takes the cursor: the row owns the image and stone panels, and the gross weight cell takes the scale. */
  onFocusCell: (key: EditedKey) => void;
  /** A cell is left: the row is worked out (MSG_LeaveCell, CommPassTotal, NextDm TR_TAG_OPBL.cs:5757-5846). */
  onBlurCell: (key: EditedKey) => void;
  /** F1 in GrWt reads the scale (:7714-7728). */
  onReadScale: () => void;
  /** Enter on Y in the Image cell. */
  onCamera: () => void;
  /** F1 in a cell with a help of its own. */
  onHelp: (kind: CellHelpKind) => void;
  /** Whether the company has the counter code; Enter on any other text opens the counter help (:8748-8771). */
  knownCounter: (code: string) => boolean;
}

/** The entry box's length per cell (MSG_EnterCell, :5608-5745); a number cell takes 10. */
const MAX_LENGTH: Partial<Record<EditedKey, number>> = {
  tagNo: 15,
  ordNo: 10,
  tblCode: 3,
  designNo: 20,
  itmSize: 20,
  // BAR_DETL.ITM_STYLE keeps 20 of the desktop box's 50.
  itmStyle: 20,
  itmColor: 15,
  hallmarkId: 10,
  pcs: 8,
  lbrType: 1,
  image: 1,
  remark: 150,
  karigarName: 5,
};
const HELP_OF: Partial<Record<EditedKey, CellHelpKind>> = {
  tblCode: 'counter',
  karigarName: 'karigar',
  designNo: 'design',
  ordNo: 'order',
};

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
  onReadScale,
  onCamera,
  onHelp,
  knownCounter,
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
                // A code that came down from the row above, or was typed and left, is looked up as the desktop's box does.
                resolveTypedCode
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
        // KrFine is worked out and takes no typing (:5723-5727).
        // The number is always given: TagNo takes no typing (:5637-5641).
        const locked =
          key === 'tagNo' || key === 'karigarFine' || (hasLabourCode && LABOUR_CODE_LOCKS.has(key));
        const help = HELP_OF[key];
        return (
          <td key={key} {...cell}>
            <input
              aria-label={
                key === 'tagNo' ? `Tag no row ${row + 1}` : `Tag opening ${key} row ${row + 1}`
              }
              placeholder={key === 'tagNo' ? 'auto' : undefined}
              maxLength={MAX_LENGTH[key] ?? (column.numeric ? 10 : undefined)}
              value={line[key]}
              // A locked cell shows its value and stays a stop of the Enter walk; it takes no typing.
              aria-readonly={locked || undefined}
              title={
                locked && key !== 'tagNo'
                  ? key === 'karigarFine'
                    ? 'Worked out from the karigar weights'
                    : 'Given by the labour code'
                  : undefined
              }
              onChange={(e) => {
                if (locked) return;
                onChange(
                  key,
                  key === 'lbrType' || key === 'image'
                    ? e.target.value.toUpperCase()
                    : e.target.value,
                );
              }}
              onFocus={() => onFocusCell(key)}
              onBlur={() => onBlurCell(key)}
              onKeyDown={(e) => {
                if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                if (key === 'grossWt' && e.key === 'F1') {
                  e.preventDefault();
                  e.stopPropagation();
                  onReadScale();
                  return;
                }
                // Enter on Y opens the camera for a tag without a photograph (:8934-8949).
                if (key === 'image' && e.key === 'Enter' && line.image === 'Y') onCamera();
                if (!help) return;
                if (
                  e.key === 'F1' ||
                  (e.key === 'Enter' && key === 'tblCode' && !knownCounter(line[key]))
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  onHelp(help);
                }
              }}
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
