'use client';
import type { KeyboardEvent } from 'react';
import { salesOrderLineNet, salesOrderRowKept, type Row } from '../lib/salesOrderForm';
import { hiddenOrderColumns, orderColumnCaption, type OrderColumn } from '../lib/salesOrderEntry';
import { LookupPicker } from './LookupPicker';
import { TAG_BY_ITEM_PATH } from '../lib/lookupHelp';
import { SalesOrderDeliveryCell } from './SalesOrderDeliveryCell';

const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface OrderGridTotals {
  pcs: number;
  gross: number;
  less: number;
  net: number;
  metal: number;
  labour: number;
  other: number;
  gridTotal: number;
}

/**
 * The Sales Order's item grid (TR_SALE_ORD MSG) in the desktop's Enter order (:7894-7900, l-so-grid-desk.png), with the
 * company's captions and hidden columns (COL_MAST SALE_ORDER, :5444-5460). U02: it scrolls in its own box.
 */
export function SalesOrderItemGrid({
  rows,
  columns,
  ready,
  total,
  totals,
  tagLookup,
  onKeyDown,
  onRowFocus,
  onCell,
  onFocusCell,
  onLeave,
  onTagText,
  onTagPick,
  onItemPick,
  onDayRate,
  onStones,
  designRef,
  onDesign,
  onRemove,
  onRemark,
  onReissue,
}: {
  rows: Row[];
  columns: readonly OrderColumn[];
  ready: boolean;
  total: number;
  totals: OrderGridTotals;
  /** BOOK_INOUT 'I': the TagNo cell reads the stock; on another book it takes any text (:7492; SOR-039). */
  tagLookup: boolean;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onRowFocus: (index: number) => void;
  onCell: (index: number, field: keyof Row, value: string) => void;
  onFocusCell: (index: number) => void;
  onLeave: (index: number, field: keyof Row, next?: EventTarget | null) => void;
  onTagText: (index: number, tagNo: string) => void;
  onTagPick: (index: number, picked: Record<string, unknown>) => void;
  onItemPick: (index: number, item: Record<string, unknown>) => void;
  onDayRate: (index: number) => void;
  onStones: (index: number) => void;
  designRef: (row: Row, element: HTMLInputElement | null) => void;
  onDesign: (index: number) => void;
  onRemove: (index: number) => void;
  /** Enter in Size goes to the Remark box under the grid (:7802-7806; SOR-031). */
  onRemark: () => void;
  /** F1 in DelDate (SOR-073). */
  onReissue: (index: number) => void;
}) {
  const hidden = hiddenOrderColumns(columns);
  const shown = (name: string) => !hidden.has(name);
  const head = (name: string, numeric = true) =>
    shown(name) && (
      <th className={numeric ? 'num' : undefined}>{orderColumnCaption(columns, name)}</th>
    );
  const foot = (name: string, value: string) => shown(name) && <td className="num">{value}</td>;
  const lead = ['TagNo', 'ItCode', 'Design', 'Size'].filter(shown).length;
  return (
    <div className="desk-items">
      <table className="grid" onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {head('TagNo', false)}
            {head('ItCode', false)}
            {head('Design', false)}
            {head('Size', false)}
            {head('Pcs')}
            {head('GrWt')}
            {head('LsWt')}
            {head('NetWt')}
            {head('RtFix', false)}
            {head('ItRate')}
            {head('ItAmt')}
            {head('LType', false)}
            {head('LbrRate')}
            {head('LbrAmt')}
            {head('OthAmt')}
            {head('DelDate', false)}
            {head('TotAmt')}
            {head('Tax%')}
            {head('NetAmt')}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const tagged = !!r.tagNo.trim();
            const numberCell = (
              name: string,
              field: keyof Row,
              label: string,
              width: number,
              extra?: {
                readOnly?: boolean;
                onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
              },
            ) =>
              shown(name) && (
                <td className="num">
                  <input
                    aria-label={`${label} item ${i + 1}`}
                    inputMode="decimal"
                    onFocus={() => onFocusCell(i)}
                    onBlur={(event) => onLeave(i, field, event.relatedTarget)}
                    // :5673-5735: 8 characters in Pcs, 10 in the other number cells.
                    maxLength={field === 'pcs' ? 8 : 10}
                    value={String(r[field] ?? '')}
                    onChange={(e) => onCell(i, field, e.target.value)}
                    style={{ width, textAlign: 'right' }}
                    {...extra}
                  />
                </td>
              );
            const flagCell = (name: string, field: 'rateFix' | 'labourType', label: string) =>
              shown(name) && (
                <td>
                  <input
                    aria-label={`${label} item ${i + 1}`}
                    maxLength={1}
                    value={r[field]}
                    onChange={(e) => onCell(i, field, e.target.value.toUpperCase())}
                    style={{ width: 34, textAlign: 'center' }}
                  />
                </td>
              );
            return (
              <tr key={r.clientKey} onFocus={() => onRowFocus(i)}>
                {shown('TagNo') && (
                  <td>
                    {/* U248: the TagNo cell comes first (TR_SALE_ORD.cs:7490-7690). A number not in stock opens the help
                        (:7500-7531), one in stock twice the help over those (:7548-7577; SOR-042, SOR-044). */}
                    <LookupPicker
                      entity="available-tags"
                      searchPath={TAG_BY_ITEM_PATH}
                      ariaLabel={`Tag item ${i + 1}`}
                      value={r.tagNo}
                      onChange={(v) => onTagText(i, v)}
                      onPick={(picked) => onTagPick(i, picked)}
                      maxLength={15}
                      freeText={!tagLookup}
                      asksWhichRow
                      resolveTypedCode={tagLookup}
                      style={{ width: 100 }}
                    />
                  </td>
                )}
                {shown('ItCode') && (
                  <td>
                    {/* ItCode and Pcs of a tag's row are the tag's own (:5646-5649, :5681-5684). */}
                    <LookupPicker
                      entity="items"
                      ariaLabel={`Item code ${i + 1}`}
                      value={r.itCode}
                      maxLength={5}
                      onChange={(v) => onCell(i, 'itCode', v)}
                      onPick={(item) => onItemPick(i, item)}
                      readOnly={tagged}
                      style={{ width: 90 }}
                    />
                  </td>
                )}
                {shown('Design') && (
                  <td>
                    <input
                      aria-label={`Design item ${i + 1}`}
                      ref={(element) => designRef(r, element)}
                      onKeyDown={(event) => {
                        if (event.key === 'F1') {
                          event.preventDefault();
                          event.stopPropagation();
                          onDesign(i);
                        }
                      }}
                      value={r.designNo}
                      maxLength={20}
                      onChange={(e) => onCell(i, 'designNo', e.target.value)}
                      style={{ width: 70 }}
                    />
                    <button
                      type="button"
                      onClick={() => onDesign(i)}
                      disabled={!r.itCode}
                      aria-label={`Choose design item ${i + 1}`}
                      title="Choose design (F1)"
                    >
                      …
                    </button>
                  </td>
                )}
                {shown('Size') && (
                  <td>
                    <input
                      aria-label={`Size item ${i + 1}`}
                      value={r.itmSize}
                      maxLength={20}
                      onChange={(e) => onCell(i, 'itmSize', e.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onRemark();
                      }}
                      style={{ width: 50 }}
                    />
                  </td>
                )}
                {numberCell('Pcs', 'pcs', 'Pieces', 44, { readOnly: tagged })}
                {numberCell('GrWt', 'grossWt', 'Gross weight', 64, {
                  onKeyDown: (event) => {
                    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    event.stopPropagation();
                    // Enter stays on a zero weight and goes on to the stones otherwise (:7832-7899).
                    if (Number(event.currentTarget.value)) onStones(i);
                  },
                })}
                {numberCell('LsWt', 'lessWt', 'Less weight', 56)}
                {numberCell('NetWt', 'netWt', 'Net weight', 64)}
                {flagCell('RtFix', 'rateFix', 'Rate fix')}
                {numberCell('ItRate', 'rate', 'Rate', 70, {
                  onKeyDown: (event) => {
                    if (event.key !== 'F1') return;
                    event.preventDefault();
                    event.stopPropagation();
                    onDayRate(i);
                  },
                })}
                {numberCell('ItAmt', 'itemAmount', 'Item amount', 80)}
                {flagCell('LType', 'labourType', 'Labour type')}
                {numberCell('LbrRate', 'labourRate', 'Labour rate', 60)}
                {numberCell('LbrAmt', 'labourAmount', 'Labour amount', 70)}
                {numberCell('OthAmt', 'otherAmount', 'Other amount', 60)}
                {shown('DelDate') && (
                  <td>
                    <SalesOrderDeliveryCell
                      label={`Delivery date item ${i + 1}`}
                      value={r.orderDeliveryDate}
                      onChange={(iso) => onCell(i, 'orderDeliveryDate', iso)}
                      onReissue={() => onReissue(i)}
                    />
                  </td>
                )}
                {numberCell('TotAmt', 'lineTotalAmount', 'Total amount', 80)}
                {numberCell('Tax%', 'taxPct', 'Tax percent', 46)}
                {shown('NetAmt') && (
                  <td className="num" aria-label={`Net amount item ${i + 1}`}>
                    {salesOrderRowKept(r) && ready ? money(rowNet(r)) : '—'}
                  </td>
                )}
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove item ${i + 1}`}
                    onClick={() => onRemove(i)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={lead} style={{ textAlign: 'right', fontWeight: 600 }}>
              Total :
            </td>
            {foot('Pcs', String(totals.pcs))}
            {foot('GrWt', totals.gross.toFixed(3))}
            {foot('LsWt', totals.less.toFixed(3))}
            {foot('NetWt', totals.net.toFixed(3))}
            {foot('RtFix', '')}
            {foot('ItRate', '')}
            {foot('ItAmt', money(totals.metal))}
            {foot('LType', '')}
            {foot('LbrRate', '')}
            {foot('LbrAmt', money(totals.labour))}
            {foot('OthAmt', money(totals.other))}
            {foot('DelDate', '')}
            {foot('TotAmt', money(totals.gridTotal))}
            {foot('Tax%', '')}
            {shown('NetAmt') && (
              <td className="num">
                <b>{ready ? money(total) : 'Calculated on save'}</b>
              </td>
            )}
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Invalid transient input is rejected when the form is submitted. */
function rowNet(row: Row): number {
  try {
    return salesOrderLineNet(row);
  } catch {
    return 0;
  }
}
