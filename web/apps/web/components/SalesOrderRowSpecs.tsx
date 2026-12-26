'use client';
import type { Row } from '../lib/salesOrderForm';
import { hiddenOrderColumns, type OrderColumn } from '../lib/salesOrderEntry';
import { LookupPicker } from './LookupPicker';

/**
 * The columns of the desktop's item grid that the web keeps under the row, in the grid's order (TR_SALE_ORD.cs:5254-5385).
 * SOR-104: a column the company's setup hides is not offered (:5444-5460), as the desktop has no cell to type it in; nor
 * are the columns the desktop never shows (width 0, :5404-5439). Their saved values stay with the row.
 */
const SPEC_COLUMNS: ReadonlyArray<[column: string, field: keyof Row, label: string]> = [
  ['Counter', 'tblCode', 'Counter'],
  ['Color', 'itmColor', 'Colour'],
  ['BagWt', 'bagWt', 'Bag Wt'],
  ['Ght%', 'ghtPct', 'Ghat %'],
  ['GhtWt', 'ghtWt', 'Ghat Wt'],
  ['Touch', 'touch', 'Touch'],
  ['West%', 'westPct', 'Wastage %'],
  ['Lbr%', 'labourPct', 'Labour %'],
  ['Mrp', 'mrp', 'MRP'],
];

export function SalesOrderRowSpecs({
  row,
  index,
  columns,
  onCell,
  onFocusCell,
  onLeave,
}: {
  row: Row;
  index: number;
  columns: readonly OrderColumn[];
  onCell: (field: keyof Row, value: string) => void;
  onFocusCell: () => void;
  onLeave: (field: keyof Row) => void;
}) {
  const hidden = hiddenOrderColumns(columns);
  return (
    <div className="row">
      {SPEC_COLUMNS.filter(([column]) => !hidden.has(column)).map(([column, field, label]) => {
        const id = `sales-line-${index}-${field}`;
        const own = columns.find((setup) => setup.name === column)?.caption;
        return (
          <div className="field" key={field}>
            <label htmlFor={id}>{own && own !== column ? own : label}</label>
            {field === 'tblCode' ? (
              // SOR-055: the Counter cell with its TABLE_MAST help (:7807-7831).
              <LookupPicker
                id={id}
                entity="counters"
                ariaLabel={`Counter item ${index + 1}`}
                value={row.tblCode}
                maxLength={3}
                resolveTypedCode
                onChange={(code) => onCell(field, code)}
                onPick={() => onLeave(field)}
              />
            ) : (
              <input
                id={id}
                aria-label={field === 'touch' ? `Touch item ${index + 1}` : undefined}
                maxLength={field === 'itmColor' ? 15 : undefined}
                value={String(row[field] ?? '')}
                onFocus={onFocusCell}
                onBlur={() => onLeave(field)}
                onChange={(event) => onCell(field, event.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
