'use client';
import type { Row } from '../lib/salesOrderForm';
import { hiddenOrderColumns, orderColumnCaption, type OrderColumn } from '../lib/salesOrderEntry';
import { leaveOrderStone, pickOrderStone } from '../lib/salesOrderRowCalc';
import SubDetailGrid, {
  SUB_DETAIL_COLUMNS,
  type SubDetailField,
  type SubDetailRow,
} from './SubDetailGrid';

/** MSG_IDTL's columns in its order (TR_SALE_ORD.cs:4614-4686); ConWt, KrWt, KrConWt and ItType have no width there. */
const STONE_COLUMNS: readonly SubDetailField[] = [
  'itCode',
  'itName',
  'dmCode',
  'dmName',
  'dmSize',
  'dmSfNo',
  'pcs',
  'grossWt',
  'conPct',
  'rateType',
  'rate',
  'amount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
];

/**
 * The stone grid of one Sales Order row (TR_SALE_ORD MSG_IDTL). A cell leave works the stone out and carries the con
 * weight and the amounts to the row (:5086-5215); Ctrl+D asks, removes and works the row out again (:4745-4775).
 */
export function SalesOrderStones({
  row,
  index,
  columns,
  nextSerial,
  onChange,
}: {
  row: Row;
  index: number;
  /** COL_MAST TAG_IDTL: the columns the company hides and their captions (:4690-4706). */
  columns: readonly OrderColumn[];
  /** The next ISR_NO of the row; a removed stone's number is not used again. */
  nextSerial: () => string;
  /** `totals`: the change carries the stones' weight and amount to the row. */
  onChange: (change: (row: Row) => Row, totals: boolean) => void;
}) {
  const hidden = hiddenOrderColumns(columns);
  /** The changed rows with their numbers and, on a saved stone, the names of the changed cells. */
  const merged = (line: Row, rows: SubDetailRow[]): Row => {
    const componentDirty = { ...line.componentDirty };
    const components = rows.map((child) => {
      if (child.isrNo) {
        const saved = line.components.find((stone) => stone.isrNo === child.isrNo);
        const dirty = Object.keys(SUB_DETAIL_COLUMNS).filter(
          (key) =>
            String(saved?.[key as SubDetailField] ?? '') !==
            String(child[key as SubDetailField] ?? ''),
        );
        componentDirty[child.isrNo] = [
          ...new Set([...(componentDirty[child.isrNo] ?? []), ...dirty]),
        ];
        return child;
      }
      const filled = Object.keys(SUB_DETAIL_COLUMNS).some((key) =>
        String(child[key as SubDetailField] ?? '').trim(),
      );
      return filled ? { ...child, isrNo: nextSerial() } : child;
    });
    return { ...line, components, componentDirty };
  };
  const change = (at: number, update: (stone: SubDetailRow) => SubDetailRow, totals: boolean) =>
    onChange(
      (line) =>
        line.components[at]
          ? merged(
              line,
              line.components.map((stone, i) => (i === at ? update(stone) : stone)),
            )
          : line,
      totals,
    );
  return (
    <div
      onKeyDownCapture={(event) => {
        // A blank ItCode goes back to the item row, on LsWt (:4826-4835).
        const target = event.target;
        if (
          event.key !== 'Enter' ||
          !(target instanceof HTMLInputElement) ||
          target.value.trim() ||
          !target.getAttribute('aria-label')?.startsWith('ItCode row')
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        document
          .querySelector<HTMLInputElement>(`input[aria-label="Less weight item ${index + 1}"]`)
          ?.focus();
      }}
    >
      <SubDetailGrid
        rows={row.components.length ? row.components : [{}]}
        onRowsChange={(rows) => onChange((line) => merged(line, rows), false)}
        onCellCommit={(at) => change(at, leaveOrderStone, true)}
        onCodePick={(at, field, picked) =>
          change(at, (stone) => pickOrderStone(stone, field, picked), false)
        }
        confirmRemove={(proceed) => {
          if (window.confirm('This Row Record will Removed permantley ?')) proceed();
        }}
        onRowRemoved={(rows) => {
          onChange((line) => merged(line, rows), true);
          window.alert('Record is Deleted....');
        }}
        titles={Object.fromEntries(
          STONE_COLUMNS.map((field) => [
            field,
            orderColumnCaption(columns, SUB_DETAIL_COLUMNS[field].label),
          ]),
        )}
        columns={STONE_COLUMNS.filter((field) => !hidden.has(SUB_DETAIL_COLUMNS[field].label))}
        parentLabel={`item ${index + 1}`}
        nameFromMaster
        keysOnly
      />
    </div>
  );
}
