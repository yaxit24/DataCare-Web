'use client';
import { useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, get } from '../../../../lib/api';
import type { HelpColumn, HelpName } from '../../../../lib/msHelp';
import { HelpDialog } from '../../../../components/HelpDialog';
import { SALE_GRID_COLUMN } from '../../../../components/SaleItemsGrid';
import type { Line } from './saleLine';

type Row = Record<string, string | number>;
type Kind = 'loose' | 'orderTags' | 'orderRates';
const column = (key: string, name: HelpName, width: number): HelpColumn => ({ key, name, width });

const HELPS: Record<Kind, { label: string; columns: HelpColumn[]; at: number }> = {
  /** SAL-060, TR_SALE.cs:12234-12342. */
  loose: {
    label: 'Loose pieces',
    at: SALE_GRID_COLUMN.tagNo,
    columns: [
      ...[column('tagNo', 'TagNoL', 120), column('itName', 'ItNameL', 300)],
      ...[column('itCode', 'ItCodeL', 100), column('designNo', 'DesignNoL', 120)],
      ...[column('grossWt', 'GrWtR', 100), column('netWt', 'NetWtR', 100)],
      column('mrp', 'MrpR', 110),
    ],
  },
  /** SAL-082, :11891-11909. */
  orderTags: {
    label: 'Order tags',
    at: SALE_GRID_COLUMN.tagNo,
    columns: [
      ...[column('ordNo', 'OrdNoL', 90), column('acName', 'AcNameL', 275)],
      ...[column('tagNo', 'TagNoL', 110), column('designNo', 'DesignNoL', 100)],
      ...[column('itName', 'ItNameL', 200), column('itCode', 'ItCodeL', 80)],
      ...[column('grossWt', 'GrWtR', 100), column('netWt', 'NetWtR', 100)],
      ...[column('mrp', 'MrpR', 110), column('tagStkLess', 'TagStkLessL', 100)],
    ],
  },
  /** SAL-102, :12069-12088. */
  orderRates: {
    label: 'Order rates',
    at: SALE_GRID_COLUMN.rate,
    columns: [
      ...[column('acName', 'AcNameL', 250), column('orderDt', 'OrderDtL', 100)],
      ...[column('orderNo', 'OrderNoL', 100), column('itemName', 'ItemNameL', 140)],
      ...[column('designNo', 'DesignL', 130), column('grossWt', 'GrWtR', 100)],
      ...[column('rate', 'RateR', 100), column('lbrRate', 'LbrRateR', 100)],
      ...[column('lbrAmt', 'LbrAmtR', 100), column('ghtWt', 'GhtWtR', 100)],
      column('rateFix', 'RatFixL', 75),
    ],
  },
};

const text = (value: unknown): string => String(value ?? '').trim();
const cell = (row: number, column: number): HTMLInputElement | null =>
  document.querySelector(`[data-grid-row="${row}"][data-grid-column="${column}"] input`);

/**
 * The item row's helps that need the bill: N in TagNo picks a loose piece taken back into stock, F1 in TagNo a tag of the
 * party's sales orders, F1 in Rate an order's rate. A picked piece or tag fills the row as a scanned one (`scan`).
 */
export function useSaleRowHelps(bill: {
  acCode: string;
  itType: string;
  scan: (row: number, picked: Record<string, unknown>) => Promise<boolean>;
  setLine: (row: number, key: keyof Line, value: string) => void;
  patchLine: (row: number, patch: Partial<Line>) => void;
  lines: Line[];
  onError: (message: string) => void;
}) {
  const [help, setHelp] = useState<{ kind: Kind; row: number; rows: Row[] } | null>(null);
  // At once, on drawn cells (`flushSync` below): a move on a later frame takes the cursor from an operator who went on.
  const focus = (row: number, column: number) => {
    cell(row, column)?.focus();
    cell(row, column)?.select();
  };
  const read = async (path: string): Promise<Row[] | null> => {
    try {
      return await get<Row[]>(path);
    } catch (e) {
      bill.onError(
        e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed',
      );
      return null;
    }
  };
  const itType = encodeURIComponent(bill.itType);
  const party = encodeURIComponent(bill.acCode);

  const fill = async (row: number, picked: Row) => {
    const from = document.activeElement;
    const filled = await bill.scan(row, { code: text(picked.tagNo), VCH_SRNO: picked.vchSrno });
    if (!filled) return focus(row, SALE_GRID_COLUMN.tagNo);
    if (picked.ordNo)
      // SAL-083, :11938-11951: the bill line names the order line it delivers.
      bill.patchLine(row, {
        ...{ ordNo: text(picked.ordNo), ordYrcd: text(picked.ordYrcd) },
        ...{ ordDbcd: text(picked.ordDbcd), ordSrno: Number(picked.ordSrno) || undefined },
      });
    // The filled row's item is its next stop, unless the scan opened a new row or the operator moved on.
    const active = document.activeElement;
    if (!active || active === from || active === document.body) focus(row, SALE_GRID_COLUMN.itCode);
  };
  /** True while a key goes to the tag box itself: its own help of the tags in stock. */
  const toBox = useRef(false);
  const tagHelp = (row: number) => {
    const box = cell(row, SALE_GRID_COLUMN.tagNo);
    toBox.current = true;
    box?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'F1', bubbles: true }));
    toBox.current = false;
  };
  /** SAL-060: without a loose piece the tag help opens (:12237-12263), one is taken at once, several are listed. */
  const loose = async (row: number) => {
    const pieces = await read(`/sales/loose-pieces?itType=${itType}`);
    if (!pieces) return;
    if (pieces.length === 1) return fill(row, pieces[0]!);
    if (pieces.length) setHelp({ kind: 'loose', row, rows: pieces });
    else tagHelp(row);
  };
  const orderHelp = async (kind: 'orderTags' | 'orderRates', row: number) => {
    const path =
      kind === 'orderTags'
        ? `/sales/order-tags?acCode=${party}&itType=${itType}`
        : `/sales/order-rates?acCode=${party}`;
    const rows = await read(path);
    if (rows) setHelp({ kind, row, rows });
  };
  /** SAL-103, :12090-12107: a fixed rate only, the labour rate always, labour amount and ghat into empty cells. */
  const takeRate = (row: number, picked: Row) => {
    const line = bill.lines[row];
    if (text(picked.rateFix) === 'Y') bill.setLine(row, 'rate', text(picked.rate));
    bill.setLine(row, 'making', text(picked.lbrRate));
    if (!Number(line?.lbrAmt || 0) && Number(picked.lbrAmt))
      bill.setLine(row, 'lbrAmt', text(picked.lbrAmt));
    if (!Number(line?.ghtWt || 0) && Number(picked.ghtWt))
      bill.setLine(row, 'ghtWt', text(picked.ghtWt));
  };
  return {
    /** The grid's capture handler: these keys come before the cells' own. */
    onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
      if (toBox.current || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement;
      const at = target.closest<HTMLElement>('[data-grid-row][data-grid-column]');
      if (!at || !(target instanceof HTMLInputElement) || target.closest('[role="dialog"]')) return;
      const row = Number(at.dataset.gridRow);
      const inTag = Number(at.dataset.gridColumn) === SALE_GRID_COLUMN.tagNo;
      const inRate = Number(at.dataset.gridColumn) === SALE_GRID_COLUMN.rate;
      const take = (run: () => Promise<unknown>) => {
        event.preventDefault();
        event.stopPropagation();
        void run();
      };
      if (event.key === 'Enter' && inTag && text(target.value).toUpperCase() === 'N')
        take(() => loose(row));
      else if (event.key === 'F1' && inTag) take(() => orderHelp('orderTags', row));
      else if (event.key === 'F1' && inRate) take(() => orderHelp('orderRates', row));
    },
    dialog: help ? (
      <HelpDialog<Row>
        label={HELPS[help.kind].label}
        testId="sales-row-help"
        columns={HELPS[help.kind].columns}
        rows={help.rows}
        rowKey={(r) => text(r.tagNo ?? r.orderNo)}
        onClose={() => {
          flushSync(() => setHelp(null));
          focus(help.row, HELPS[help.kind].at);
        }}
        onPick={(picked) => {
          flushSync(() => {
            setHelp(null);
            if (help.kind === 'orderRates') takeRate(help.row, picked);
          });
          if (help.kind !== 'orderRates') return void fill(help.row, picked);
          focus(help.row, SALE_GRID_COLUMN.rate);
        }}
      />
    ) : null,
  };
}
