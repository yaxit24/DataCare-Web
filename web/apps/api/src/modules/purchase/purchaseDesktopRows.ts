/**
 * Figures and rows the plain Purchase save takes from TR_PURC and its stock routines, kept out of `purchase.ts` (size
 * ceiling). Citations are to unified/src/csharp_nextdm/DataCareNext.
 */
import { formatCell, formatCell2, round } from '@datacare/core';
import type { VoucherScope } from '../vouchers/numbering.js';
import { PurchaseValidationError } from './purchaseValidation.js';

type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);

/**
 * A line's net, column 41: item + labour + other + commission, or the Mrp when one is typed (TR_PURC.cs:7318-7325,
 * :7391-7395). PR_DETL.NET_AMT holds it and the bill's net is its sum.
 */
export function purchaseLineNet(
  line: { mrp?: number; commissionAmount?: number },
  componentNet: number,
): number {
  return num(line.mrp) !== 0
    ? formatCell2(num(line.mrp))
    : formatCell2(componentNet + formatCell2(num(line.commissionAmount)));
}

/**
 * What a stored line posts: NET_AMT, less an other amount that was turned into fine at its own rate. Such an amount is
 * settled in metal: PrOthAmtLess takes it off PR_DATA.NET_AMT and OTH_AMT (TR_PURC.cs:7541-7544, :12607, :15063), so
 * the line legs leave it out too and the voucher balances.
 */
export function purchaseDetailCharges(d: Row): { net: number; labour: number; other: number } {
  const other = num(d.ITM_OTH_RATE) !== 0 ? 0 : num(d.OTH_AMT);
  const stored =
    d.NET_AMT == null ? round(num(d.ITM_AMT) + num(d.LBR_AMT) + num(d.OTH_AMT), 2) : num(d.NET_AMT);
  return { net: round(stored - (num(d.OTH_AMT) - other), 2), labour: num(d.LBR_AMT), other };
}

/**
 * PR_DATA.PARTY_FINE = PurcAcFine + the OFine total (TR_PURC.cs:12579): the fine and other fine of the lines without an
 * item amount (:7547-7550), plus the other fine of every line. A bill of priced and unpriced lines keeps the metal of
 * the unpriced ones.
 */
export function purchasePartyFine(
  lines: ReadonlyArray<{ fine: number; metal: number; otherFine?: number }>,
): number {
  let fine = 0;
  let other = 0;
  for (const line of lines) {
    if (line.metal === 0) fine += line.fine + num(line.otherFine);
    other += num(line.otherFine);
  }
  return formatCell(formatCell(fine, 3) + formatCell(other, 3), 3);
}

/**
 * The Purc_Stk columns of a loose line the ledger rows do not share (Ac_Stock.cs:131): counter, design and ghat % of
 * the line, the weights less the fine-cut part, NET_AMT = A.NET_AMT, and a cost only for a per-piece item. A blank
 * piece count stays 0.
 */
export function purchaseStockColumns(d: Row, tagged: boolean): Row {
  if (tagged) return { ITM_PCS: num(d.ITM_PCS) };
  return {
    TBL_CODE: text(d.TBL_CODE),
    DESIGN_NO: text(d.DESIGN_NO),
    GHT_PRC: num(d.ITM_GHT_PRC),
    ITM_PCS: num(d.ITM_PCS) - num(d.FINE_CUT_PCS),
    ITM_GWT: formatCell(num(d.ITM_GWT) - num(d.FINE_CUT_GWT), 3),
    ITM_NWT: formatCell(num(d.ITM_NWT) - num(d.FINE_CUT_NWT), 3),
    ITM_FINE: formatCell(num(d.ITM_FINE) - num(d.FINE_CUT_FINE), 3),
    NET_AMT: num(d.NET_AMT),
    KR_COST: text(d.RATE_TYPE) === 'P' ? num(d.NET_AMT) : 0,
  };
}

/**
 * ITM_LOT_DETL: one row per item line with an item code, an ItmLot and a gross weight (TR_PURC.cs:13145-13214). The save
 * has no test of ITM_WITH_LOT_STK here; without the setting the lot cell stays blank.
 */
export function purchaseItemLotRows(details: readonly Row[]): Row[] {
  return details
    .filter((d) => text(d.IT_CODE) && text(d.ITM_LOT) && num(d.ITM_GWT) !== 0)
    .map((d) => ({
      ...{ CO_CODE: d.CO_CODE, LC_CODE: d.LC_CODE, CO_YEAR: d.CO_YEAR, CO_BOOK: d.CO_BOOK },
      ...{ VCH_NO: d.VCH_NO, HD_VCH_NO: d.HD_VCH_NO, VCH_DATE: d.VCH_DATE },
      STK_DATE: (d.VCH_DATE as Date).toISOString().slice(0, 10),
      ...{
        VCH_TYPE: d.VCH_TYPE,
        INOUT_TYPE: d.INOUT_TYPE,
        ENTRY_TYPE: 'P',
        BOOK_NAME: d.BOOK_NAME,
      },
      ...{ SR_NO: d.SR_NO, IT_CODE: d.IT_CODE, LOT_NO: text(d.ITM_LOT) },
      ...{ TBL_CODE: text(d.TBL_CODE), DESIGN_NO: text(d.DESIGN_NO), ITM_SIZE: '' },
      ...{ ITM_PCS: d.ITM_PCS, ITM_GWT: d.ITM_GWT, ITM_OTH_WT: d.ITM_OTH_WT, ITM_NWT: d.ITM_NWT },
      ...{ ITM_TOUCH: d.ITM_TOUCH, ITM_WEST_PRC: d.ITM_WEST_PRC, ITM_FINE: d.ITM_FINE },
      ...{
        KR_NET_WT: d.ITM_NWT,
        KR_TOUCH: d.ITM_TOUCH,
        KR_WEST_PRC: d.ITM_WEST_PRC,
        KR_FINE: d.ITM_FINE,
      },
      ...{ LBR_PRC: d.LBR_PRC, LBR_TYPE: d.LBR_TYPE, LBR_RATE: d.LBR_RATE, LBR_AMT: d.LBR_AMT },
      ...{ OTH_AMT: d.OTH_AMT, ITM_RATE: d.ITM_RATE, ITM_AMT: d.ITM_AMT },
      ...{ ITM_REMARK: text(d.IT_DESC), KR_CODE: '', IT_TYPE: d.IT_TYPE, PR_CODE: text(d.PR_CODE) },
      ...{ DATA_TRFR: 'N', DATA_TYPE: 'A', DESIGN_IMG_ID: 'N', MAIN_USER: d.MAIN_USER },
    }));
}

/**
 * The first DM_DATA statement of Dm_Purc_Detl (Ac_Stock.cs:755): one row, MAIN_SRNO 1 and ENTRY_TYPE 'L', per
 * WITH_STOCK 'Y' line of a PURCHASE book whose item is marked for other detail posting (ITEM_MAST.OTH_DETL_POSTING
 * 'Y'). The second statement (:757) copies a tag's stones from BAR_IDTL: purchaseTagStones.ts.
 */
export async function purchaseDiamondRowsTx(
  tx: { $queryRawUnsafe: (...args: any[]) => Promise<any> },
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  mainBook: string,
  details: readonly Row[],
): Promise<Row[]> {
  const lines = details.filter((d) => text(d.WITH_STOCK) === 'Y');
  if (mainBook !== 'PURCHASE' || !lines.length) return [];
  const found: Array<{ it: string }> = await tx.$queryRawUnsafe(
    `SELECT btrim("IT_CODE"::text) AS it FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND upper(btrim(coalesce("OTH_DETL_POSTING"::text,'')))='Y' AND "IT_CODE"::text = ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    [...new Set(lines.map((d) => text(d.IT_CODE)))],
  );
  const posts = new Set(found.map((r) => r.it));
  return lines
    .filter((d) => posts.has(text(d.IT_CODE)))
    .map((d) => ({
      ...{ CO_CODE: d.CO_CODE, LC_CODE: d.LC_CODE, CO_YEAR: d.CO_YEAR, CO_BOOK: d.CO_BOOK },
      ...{ VCH_NO: d.VCH_NO, MAIN_SRNO: 1, SR_NO: d.SR_NO, ISR_NO: 1, VCH_DATE: d.VCH_DATE },
      ...{ ENTRY_TYPE: 'L', BOOK_NAME: d.VCH_TYPE, AC_CODE: d.AC_CODE, IT_CODE: d.IT_CODE },
      ...{ DM_CODE: d.IT_CODE, DM_ORIGIN: '', DM_REMARK: '', DM_SIZE: '', DM_COLOR: '' },
      ...{ DM_LOT_NO: '', DM_PCS: d.ITM_PCS, DM_WT: d.ITM_GWT, DM_SIGN: '+', DM_RATE: d.ITM_RATE },
      ...{ DM_AMT: d.ITM_AMT, EMP_CODE: '', TAG_NO: 'N', VCH_SRNO: 0, MAIN_IT_CODE: d.IT_CODE },
      ...{ INOUT_TYPE: 'P', TBL_CODE: text(d.TBL_CODE) },
    }));
}

/** The party leg pair of a TDS taken off the supplier needs the code's TAX_MAST account (Ac_Ledr.cs:436-438). */
export function requirePurchaseTds(amount: number, code: string, account: string): void {
  if (amount !== 0 && !account)
    throw new PurchaseValidationError(
      code
        ? `TDS code ${code} has no tax account in the Tax master`
        : 'TDS amount needs a TDS code',
    );
}

export interface SoldPurchaseTag {
  tagNo: string;
  itCode: string;
  pcs: number;
  grossWt: number;
  netWt: number;
}

/**
 * G364: the refusal of a purchase edit that changes or drops a sold tag, in plain words (what, which tag, what to do; Z10).
 * The rest of the purchase (rate, party, another line) stays changeable.
 */
export const soldTagKeptMessage = (tagNo: string): string =>
  `Tag ${tagNo} is already sold or issued, so its weight, pieces and item cannot be changed and its line cannot be ` +
  'removed. Nothing was saved. The rate, the party and the other lines can still be changed.';

/**
 * An edit of a purchase after one of its tags was sold. TR_PURC does not look at the sale: it rewrites BAR_DETL and the
 * purchase's own '+' MAIN_STOCK rows and leaves the sale's '-' row (TR_PURC.cs:12390-13380). The web allows the edit too,
 * but the sold tag itself must come back with the same number, item, pieces and weights: the sale took exactly those out
 * of stock, and a changed or missing '+' row would leave a stock balance for a tag that is gone.
 */
export function assertSoldTagsKept(
  sold: readonly SoldPurchaseTag[],
  lines: ReadonlyArray<{
    itCode?: unknown;
    tagNo?: unknown;
    pcs?: unknown;
    grossWt?: unknown;
    netWt?: unknown;
    tags?: ReadonlyArray<{
      itCode?: unknown;
      tagNo?: unknown;
      pcs?: unknown;
      grossWt?: unknown;
      lessWt?: unknown;
      netWt?: unknown;
    }> | null;
  }>,
): void {
  if (!sold.length) return;
  const sent = new Map<string, { itCode: string; pcs: number; grossWt: number; netWt: number }>();
  for (const line of lines) {
    if (text(line.tagNo))
      sent.set(text(line.tagNo), {
        ...{ itCode: text(line.itCode), pcs: num(line.pcs) },
        ...{ grossWt: num(line.grossWt), netWt: num(line.netWt) },
      });
    for (const tag of line.tags ?? [])
      if (text(tag.tagNo))
        sent.set(text(tag.tagNo), {
          ...{ itCode: text(tag.itCode) || text(line.itCode), pcs: num(tag.pcs) },
          grossWt: num(tag.grossWt),
          netWt:
            tag.netWt == null || tag.netWt === ''
              ? num(tag.grossWt) - num(tag.lessWt)
              : num(tag.netWt),
        });
  }
  for (const tag of sold) {
    const now = sent.get(tag.tagNo);
    if (
      !now ||
      now.itCode !== tag.itCode ||
      now.pcs !== tag.pcs ||
      round(now.grossWt, 3) !== round(tag.grossWt, 3) ||
      round(now.netWt, 3) !== round(tag.netWt, 3)
    )
      // G364 (WEB-CHANGE, decided by the Mac, 1 Jan 2027): the desktop saves a sold tag's new weight and leaves the tag
      // at -1.000 g in stock; the web keeps the sold tag as it is and says so in plain words (Z10).
      throw new PurchaseValidationError(soldTagKeptMessage(tag.tagNo));
  }
}
