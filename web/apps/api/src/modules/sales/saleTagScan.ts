import { roundHalfEven, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import { businessToday } from '../shared/businessClock.js';
import { TagNotAvailableError } from '../stock/stock.js';
import { SaleValidationError } from './sales.js';

/**
 * The Sales Invoice tag scan (TR_SALE.cs:12487-12640, B35/B36): the cells one BAR_DETL instance fills in a grid row.
 *
 * The desktop reads `SELECT A.*,B.IT_NAME,B.GR_CODE,B.RATE_TYPE As RateType ... FROM BAR_DETL AS A LEFT JOIN ITEM_MAST`
 * for the tag and its VCH_SRNO (:12487) and copies counter, design, style, size, HUID, bag, pcs, gross, less, net, ghat,
 * touch, wastage, labour (Lbr%, type, rate, amount), other amount, MRP, karigar figures, tag cost, product and the tag
 * serial into the row (:12505-12640). Only VK142NEVK copies the tag's ITM_RATE (:12541-12544); every other shop prices
 * a tag without MRP from the day's rate (:12545-12579).
 */

type Scope = { tenantId: string; coCode: string; lcCode: string };
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

/**
 * The rate column (22) of a scanned tag, TR_SALE.cs:12545-12579. Only a tag with no MRP on a row with no MRP is priced,
 * and only when a rate view is loaded (DC_Main.RtView: today's RATE_MAST rows, MS_OPNCOMP.cs:1366-1386, or those of the
 * date last saved, MS_RATE.cs:2005): on the web, when the voucher date or today has rates (B285). The rate
 * is the group's RATE_MAST.GR_RATE on the voucher date, else the rate view's; RateType G is GR_RATE / 10 at two
 * places, K is GR_RATE x 10 at none, 1 is GR_RATE at none (.NET Math.Round, half to even). A positive rate of any other
 * type leaves the cell as it was; no rate blanks it.
 *
 * Returns `undefined` when the cell is not touched, `null` when it is blanked, else the rate.
 */
export function tagScanRate(
  rateType: string,
  mrp: number,
  rateViewLoaded: boolean,
  voucherDateRate: number | undefined,
  rateViewRate: number | undefined,
): number | null | undefined {
  if (mrp !== 0 || !rateViewLoaded) return undefined;
  const rate = voucherDateRate ?? rateViewRate ?? 0;
  if (!(rate > 0)) return null;
  if (rateType === 'G') return roundHalfEven(rate / 10, 2);
  if (rateType === 'K') return roundHalfEven(rate * 10, 0);
  if (rateType === '1') return roundHalfEven(rate, 0);
  return undefined;
}

/** The grid cells of a scanned tag, in the Sale request's line vocabulary. */
export interface SaleTagScan {
  found: boolean;
  tagNo: string;
  vchSrno: number;
  itCode: string;
  itName: string;
  tblCode: string;
  designNo: string;
  style: string;
  itmSize: string;
  huid: string;
  bagWt: number;
  pcs: number;
  grossWt: number;
  lessWt: number;
  netWt: number;
  ghtPct: number;
  ghtWt: number;
  touch: number;
  westPct: number;
  rateType: string;
  /** The tag's own BAR_DETL.ITM_RATE, ITM_AMT and ITM_OTH_WT: the Sales Order's tag cell copies them as saved (TR_SALE_ORD.cs:7560-7590, :7606). */
  itmRate: number;
  itmAmount: number;
  tagLessWt: number;
  /** Column 22: see `tagScanRate`. */
  rate: number | null | undefined;
  labourPct: number;
  /** BAR_DETL.LBR_TYPE as stored (G/N/K/P), copied only when not blank (:12586-12589). */
  labourCode: string;
  labourRate: number;
  labourAmount: number;
  otherAmount: number;
  mrp: number;
  /** Column 43: the tag's KR_NET_WT + KR_GHT_WT (:12594). */
  karigarNetWt: number;
  karigarTouch: number;
  karigarWestPct: number;
  karigarFine: number;
  karigarName: string;
  tagCost: number;
  prCode: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: number;
  hallmarkId2Wt: number;
  hallmarkId3Wt: number;
  hallmarkId4Wt: number;
  designImageId: string;
  /**
   * Column 75, the Print Name box (tItDesc) the save writes as ITM_REMARK (TR_SALE.cs:15449): the tag's ITM_REMARK when
   * it has one, else the item name (:12487-12500; the three registration-only branches there are not ported).
   */
  remark: string;
  /**
   * U209: the tag's BAR_IDTL rows, as the scan loads them into the stone sub-grid (TR_SALE.cs:12683-12712: `SELECT A.*,
   * B.IT_NAME FROM BAR_IDTL ... WHERE TAG_NO, VCH_SRNO`), in the SL_IDTL vocabulary of the Sale request's `stones`.
   */
  stones: Row[];
}

/**
 * Read one tag instance as the desktop's scan does. `vchSrno` picks the instance the operator chose in the help
 * (:12441-12481); without it the first instance of the tag is read, as the desktop does when only one is in stock.
 */
export async function saleTagScan(
  prisma: any,
  scope: Scope,
  query: { tagNo: string; vchSrno?: string; vchDate: string },
): Promise<SaleTagScan | { found: false; tagNo: string }> {
  const tagNo = text(query.tagNo).toUpperCase();
  if (!tagNo) throw new SaleValidationError('tagNo is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(query.vchDate)))
    throw new SaleValidationError('vchDate must be YYYY-MM-DD');
  const vchDate = toIsoDate(query.vchDate);
  const serial = text(query.vchSrno);
  if (serial && !/^\d+$/.test(serial)) throw new SaleValidationError('vchSrno must be a number');
  const today = businessToday();
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."TAG_NO",coalesce(a."VCH_SRNO",0)::float8 vch_srno,a."IT_CODE",i."IT_NAME",i."GR_CODE",
              i."RATE_TYPE" rate_type,a."TBL_CODE",a."DESIGN_NO",a."ITM_STYLE",a."ITM_SIZE",a."HM_ID",
              coalesce(a."BAG_WT",0)::float8 bag_wt,coalesce(a."ITM_PCS",0)::float8 pcs,
              coalesce(a."ITM_GWT",0)::float8 gwt,coalesce(a."ITM_OTH_WT",0)::float8 oth_wt,
              coalesce(a."ITM_NWT",0)::float8 nwt,coalesce(a."ITM_RATE",0)::float8 itm_rate,
              coalesce(a."ITM_AMT",0)::float8 itm_amt,coalesce(a."ITM_GHT_PRC",0)::float8 ght_prc,
              coalesce(a."ITM_GHT_WT",0)::float8 ght_wt,coalesce(a."ITM_TOUCH",0)::float8 touch,
              coalesce(a."ITM_WEST_PRC",0)::float8 west,coalesce(a."LBR_PRC",0)::float8 lbr_prc,a."LBR_TYPE",
              coalesce(a."LBR_RATE",0)::float8 lbr_rate,coalesce(a."LBR_AMT",0)::float8 lbr_amt,
              coalesce(a."OTH_AMT",0)::float8 oth_amt,coalesce(a."ITM_MRP",0)::float8 mrp,
              coalesce(a."KR_NET_WT",0)::float8 kr_net,coalesce(a."KR_GHT_WT",0)::float8 kr_ght,
              coalesce(a."KR_TOUCH",0)::float8 kr_touch,coalesce(a."KR_WEST_PRC",0)::float8 kr_west,
              coalesce(a."KR_FINE",0)::float8 kr_fine,a."KR_NAME",coalesce(a."TAG_COST",0)::float8 tag_cost,
              a."PR_CODE",a."HM_ID2",a."HM_ID3",a."HM_ID4",coalesce(a."HM_ID_WT",0)::float8 hm_wt,
              coalesce(a."HM_ID2_WT",0)::float8 hm2_wt,coalesce(a."HM_ID3_WT",0)::float8 hm3_wt,
              coalesce(a."HM_ID4_WT",0)::float8 hm4_wt,a."DESIGN_IMG_ID",a."ITM_REMARK"
         FROM "BAR_DETL" a
         LEFT JOIN LATERAL (SELECT m."IT_NAME",m."GR_CODE",m."RATE_TYPE" FROM "ITEM_MAST" m
                             WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."IT_CODE"=a."IT_CODE"
                             LIMIT 1) i ON true
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND upper(a."TAG_NO")=$4
          AND ($5::text='' OR coalesce(a."VCH_SRNO",0)=$5::numeric)
          -- Without the picked serial, the instance still in stock (TR_SALE.cs:12441-12447 groups MAIN_STOCK by
          -- VCH_SRNO, HAVING the signed balance > 0), the newest first as the help orders it.
          AND ($5::text<>'' OR ${barTagAvailableSql('a')})
        ORDER BY a."VCH_DATE" DESC NULLS LAST,a."VCH_SRNO" DESC,a.row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tagNo,
      serial,
    );
    const tag = rows[0];
    if (!tag) return { found: false as const, tagNo };
    const rates: Row[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE"::date::text d,"GR_CODE" gr,"GR_RATE"::float8 rate FROM "RATE_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_DATE"::date IN ($4::date,$5::date)
        ORDER BY "SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      vchDate,
      today,
    );
    const group = text(tag.GR_CODE);
    const rateOn = (day: string) =>
      rates.find((r) => text(r.d) === day && text(r.gr) === group)?.rate as number | undefined;
    const gross = num(tag.gwt);
    const net = num(tag.nwt);
    // :12523-12529: a tag whose gross and net differ with no less weight shows the difference as less weight.
    const less =
      num(tag.oth_wt) === 0 && gross !== net ? roundHalfEven(gross - net, 3) : num(tag.oth_wt);
    const mrp = num(tag.mrp);
    const stoneRows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."IT_CODE",i."IT_NAME",a."DM_CODE",a."DM_NAME",a."DM_COLOR",a."DM_SIZE",a."DM_ORIGIN",a."DM_REMARK",
              a."DM_SFNO",coalesce(a."IT_PCS",0)::float8 "IT_PCS",coalesce(a."IT_GWT",0)::float8 "IT_GWT",
              coalesce(a."KR_WT",0)::float8 "KR_WT",coalesce(a."IT_CON_PRC",0)::float8 "IT_CON_PRC",
              a."IT_RATE_TYPE",coalesce(a."IT_RATE",0)::float8 "IT_RATE",coalesce(a."IT_AMT",0)::float8 "IT_AMT",
              coalesce(a."IT_LBR_RATE",0)::float8 "IT_LBR_RATE",coalesce(a."IT_LBR_AMT",0)::float8 "IT_LBR_AMT",
              coalesce(a."IT_NET_AMT",0)::float8 "IT_NET_AMT",coalesce(a."IT_CON_WT",0)::float8 "IT_CON_WT",
              coalesce(a."KR_CON_WT",0)::float8 "KR_CON_WT",a."IT_TYPE"
         FROM "BAR_IDTL" a
         LEFT JOIN LATERAL (SELECT m."IT_NAME" FROM "ITEM_MAST" m
                             WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."IT_CODE"=a."IT_CODE"
                             LIMIT 1) i ON true
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."TAG_NO"=$4
          AND coalesce(a."VCH_SRNO",0)=$5
        ORDER BY a."SR_NO",a."ISR_NO",a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(tag.TAG_NO),
      num(tag.vch_srno),
    );
    const stones = stoneRows.map((row) => {
      const out: Row = {};
      for (const [key, value] of Object.entries(row))
        out[key] = typeof value === 'number' ? value : text(value);
      return out;
    });
    return {
      found: true,
      tagNo: text(tag.TAG_NO),
      vchSrno: num(tag.vch_srno),
      itCode: text(tag.IT_CODE),
      itName: text(tag.IT_NAME),
      tblCode: text(tag.TBL_CODE),
      designNo: text(tag.DESIGN_NO),
      style: text(tag.ITM_STYLE),
      itmSize: text(tag.ITM_SIZE),
      huid: text(tag.HM_ID),
      bagWt: num(tag.bag_wt),
      pcs: num(tag.pcs),
      grossWt: gross,
      lessWt: less,
      netWt: net,
      ghtPct: num(tag.ght_prc),
      ghtWt: num(tag.ght_wt),
      touch: num(tag.touch),
      westPct: num(tag.west),
      rateType: text(tag.rate_type),
      itmRate: num(tag.itm_rate),
      itmAmount: num(tag.itm_amt),
      tagLessWt: num(tag.oth_wt),
      rate: tagScanRate(text(tag.rate_type), mrp, rates.length > 0, rateOn(vchDate), rateOn(today)),
      labourPct: num(tag.lbr_prc),
      labourCode: text(tag.LBR_TYPE).toUpperCase(),
      labourRate: num(tag.lbr_rate),
      labourAmount: num(tag.lbr_amt),
      otherAmount: num(tag.oth_amt),
      mrp,
      karigarNetWt: roundHalfEven(num(tag.kr_net) + num(tag.kr_ght), 3),
      karigarTouch: num(tag.kr_touch),
      karigarWestPct: num(tag.kr_west),
      karigarFine: num(tag.kr_fine),
      karigarName: text(tag.KR_NAME),
      tagCost: num(tag.tag_cost),
      prCode: text(tag.PR_CODE),
      hallmarkId2: text(tag.HM_ID2),
      hallmarkId3: text(tag.HM_ID3),
      hallmarkId4: text(tag.HM_ID4),
      hallmarkIdWt: num(tag.hm_wt),
      hallmarkId2Wt: num(tag.hm2_wt),
      hallmarkId3Wt: num(tag.hm3_wt),
      hallmarkId4Wt: num(tag.hm4_wt),
      designImageId: text(tag.DESIGN_IMG_ID),
      remark: text(tag.ITM_REMARK) || text(tag.IT_NAME),
      stones,
    };
  });
}

/** SAL-528, TR_SALE.cs:14827-14834: a tag on the grid without its serial is refused with the desktop's words. */
export const tagWithoutId =
  (tagNo: string, vchSrno: number | null | undefined) =>
  (error: unknown): never => {
    if (error instanceof TagNotAvailableError && vchSrno == null)
      throw new TagNotAvailableError(
        tagNo,
        ` ${tagNo}  This TagNo Has No Tag Id Please Re Enter This Tag and Try...`,
      );
    throw error;
  };
