import {
  STOCK_TARGETS,
  keyTable,
  type StockAreaCheck,
  type StockRowChange,
  type StockVoucherCheck,
  type StockVoucherStatus,
} from './stockRefresh.js';
import type { StockTarget } from './stockRefreshSpecs.js';

/**
 * The Stock check in the operator's words (WP-D3, WP-D3F; U103): one preview line per voucher that needs attention,
 * naming the rows and the columns, never a table or a source name.
 */

/** What the operator calls the columns a row can differ in. */
const COLUMN_LABEL: Readonly<Record<string, string>> = {
  ITM_PCS: 'pieces',
  ITM_GWT: 'gross weight',
  ITM_NWT: 'net weight',
  ITM_TOUCH: 'touch',
  ITM_WEST: 'wastage',
  ITM_FINE: 'fine',
  ITM_RATE: 'rate',
  ITM_AMT: 'amount',
  NET_AMT: 'net amount',
  LBR_AMT: 'labour',
  OTH_AMT: 'other amount',
  TAG_NO: 'tag',
  VCH_SRNO: 'tag serial',
  IT_CODE: 'item',
  AC_CODE: 'party',
  ITM_SIGN: 'in or out',
  TR_TYPE: 'movement type',
  VCH_DATE: 'date',
  ENTRY_TIME: 'entry time',
  KR_NWT: 'karigar net weight',
  KR_FINE: 'karigar fine',
  KR_COST: 'cost',
  DATA_TYPE: 'data type',
  DM_CODE: 'stone',
  DM_PCS: 'stone pieces',
  DM_WT: 'stone weight',
  DM_RATE: 'stone rate',
  DM_AMT: 'stone amount',
  DM_SIGN: 'in or out',
  LOT_NO: 'lot',
  IT_PCS: 'pieces',
  IT_GWT: 'gross weight',
  IT_NWT: 'net weight',
  IT_SIGN: 'in or out',
};
const columnLabel = (col: string): string =>
  COLUMN_LABEL[col] ?? col.toLowerCase().replace(/_/g, ' ');
/** What the operator calls the rows of each table. */
const ROWS_LABEL: Readonly<Record<StockTarget, string>> = {
  MAIN_STOCK: 'stock row(s)',
  DM_DATA: 'stone row(s)',
  LOT_DETL: 'lot row(s)',
};

const VERDICT: Readonly<Record<StockVoucherStatus, string>> = {
  match: 'matches',
  minor: 'differs only in empty cells or the entry time',
  differs: 'does not match',
  missing: 'has no stock rows',
  orphan: 'has stock rows but no voucher',
  unverified: 'was not checked',
};

/** A line of the preview for one voucher, in the operator's words. */
export function stockSampleOf(area: StockAreaCheck, v: StockVoucherCheck): string {
  const distinct = (changes: StockRowChange[]) =>
    [...new Set(changes.map((c) => c.col))].map(columnLabel);
  const values = v.changed.filter((c) => c.kind === 'value');
  const soft = v.changed.filter((c) => c.kind !== 'value');
  const parts: string[] = [];
  for (const table of STOCK_TARGETS) {
    const missing = v.onlyExpected.filter((k) => keyTable(k) === table).length;
    const extra = v.onlyStored.filter((k) => keyTable(k) === table).length;
    const label = ROWS_LABEL[table];
    if (missing) parts.push(`${missing} ${label} missing`);
    if (extra) parts.push(`${extra} extra ${label}`);
    const changed = values.filter((c) => c.table === table);
    if (changed.length)
      parts.push(
        `${new Set(changed.map((c) => c.key)).size} ${label} changed (${distinct(changed).join(', ')})`,
      );
  }
  if (soft.length) parts.push(`empty or entry time: ${distinct(soft).join(', ')}`);
  return `${area.title} ${v.coBook}/${v.vchNo} ${VERDICT[v.status]}${parts.length ? ` (${parts.join('; ')})` : ''}${v.reason ? ` - ${v.reason}` : ''}`;
}
