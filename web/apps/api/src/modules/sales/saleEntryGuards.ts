import { salePanRequired } from '@datacare/core';
import { SaleValidationError } from './sales.js';
import { isWalkInAccount } from '../masters/walkInParty.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * What the Sales screen refuses while a bill is typed or saved (NextDm TR_SALE.cs), checked again by the server:
 * the PAN of a large tax bill (:14944-14963), an item of another metal than the book's (:12234, :12659) and a line
 * dropped from a saved bill without the delete right (:11827-11831).
 */
type Scope = Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>;
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const tagOf = (value: unknown): string => (text(value) === 'N' ? '' : text(value).toUpperCase());

/** Set by the sale routes from the session, never from the request; absent for the imports and the replay. */
export interface SaleEntryRights {
  canDeleteRows: boolean;
}

/** One stored item row of the bill being edited, read before the edit replaces it. */
export interface StoredSaleLine {
  itCode: string;
  tagNo: string;
}

/**
 * TR_SALE.cs:14944-14963 (TR_SALE_HM.cs:10981-10999 the same): Net Amt, before discount and tax, at or above
 * PAN_CARD_VAL on a tax book. The cash party is asked for a named party; a named party needs its PAN. The party is read by
 * company and code, and one without a master row is not refused, as on the desktop.
 */
export async function assertSalePanTx(
  tx: any,
  scope: Scope,
  bill: {
    acCode: string;
    net: number;
    panCardVal: number;
    bookType: string;
    quotation: boolean;
  },
): Promise<void> {
  if (!salePanRequired(bill)) return;
  if (isWalkInAccount(bill.acCode))
    throw new SaleValidationError(
      `Please Select Party Account Because Bill Value > ${bill.panCardVal}`,
    );
  const [party]: Row[] = await tx.$queryRawUnsafe(
    `SELECT "AC_PANNO" AS pan FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3::text
      ORDER BY ("LC_CODE"::text=$4) DESC, row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    String(bill.acCode),
    scope.lcCode,
  );
  if (party && !text(party.pan))
    throw new SaleValidationError(
      `Please Insert Party PanNo in Party mast...BIll Value > ${bill.panCardVal}`,
    );
}

/** The bill's item rows as stored. */
export async function storedSaleLinesTx(
  tx: any,
  params: readonly unknown[],
): Promise<StoredSaleLine[]> {
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE","TAG_NO" FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
    ...params,
  );
  return rows.map((r) => ({ itCode: text(r.IT_CODE), tagNo: tagOf(r.TAG_NO) }));
}

/** :11827-11831 Ctrl+D on an edit without the delete right. Wh Sales has the same check (wholesaleDetailRows.ts). */
export function assertSaleRowsKept(
  stored: readonly StoredSaleLine[],
  sent: number,
  rights: SaleEntryRights | undefined,
): void {
  if (rights && !rights.canDeleteRows && sent < stored.length)
    throw new SaleValidationError('You Have No Rights.....');
}

export const saleItemTypeMessage = (code: string, bookType: string): string =>
  `${code} is not in this book: the book takes ${bookType === 'G' ? 'gold' : bookType === 'S' ? 'silver' : `type ${bookType}`} items only`;

/**
 * A book of one item type (BOOK_DATA.ITM_TYPE other than 'A', FormItmType :13721-13728) finds only the tags and items of
 * that type (:12234-12249, :12659-12663), so no other can be typed on its bills. A line brought in from an order or an
 * approval is not looked up there, and a line the saved bill already has stays.
 */
export async function assertSaleItemTypesTx(
  tx: any,
  scope: Scope,
  itmType: string,
  lines: ReadonlyArray<{ itCode?: unknown; tagNo?: unknown; ordNo?: unknown; isuNo?: unknown }>,
  stored: readonly StoredSaleLine[],
): Promise<void> {
  if (!itmType || itmType === 'A') return;
  const typed = lines.filter((l) => {
    if (!text(l.itCode) || text(l.ordNo) || text(l.isuNo)) return false;
    const tag = tagOf(l.tagNo);
    return !stored.some((s) => (tag ? s.tagNo === tag : s.itCode === text(l.itCode) && !s.tagNo));
  });
  if (!typed.length) return;
  const items: Row[] = await tx.$queryRawUnsafe(
    `SELECT btrim("IT_CODE"::text) AS code,upper(btrim(coalesce("IT_TYPE"::text,''))) AS type FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("IT_CODE"::text)=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    [...new Set(typed.map((l) => text(l.itCode)))],
  );
  for (const line of typed) {
    const item = items.find((i) => i.code === text(line.itCode));
    if (item && item.type !== itmType)
      throw new SaleValidationError(
        saleItemTypeMessage(tagOf(line.tagNo) || text(line.itCode), itmType),
      );
  }
}
