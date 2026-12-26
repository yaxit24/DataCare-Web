/**
 * The MAIN_STOCK rows of a sale, as Sale_Stk writes them (Ac_Stock.cs:98-132): one OUT row per SL_DETL line and one
 * IN row per old-metal SL_PR_DETL line, each copied from its source row.
 *
 * SR_NO is the section constant of the non-'P' branch: 3 for the sale line and 4 for old metal (Ac_Stock.cs:114,
 * :116). The 2024-25 data was written by an older build that numbered them 1 and 2; the owner chose the current source.
 */

import { round } from '@datacare/core';
import { FIXED_DATA_TYPE } from '../posting/dataType.js';
import { tagWeightDiffRows } from './tagWeightDiffStock.js';

type Row = Record<string, any>;

export interface SaleStockContext {
  key: Record<string, unknown>;
  vchDate: Date;
  bookPolicy: { vchType: string; bookName: string };
  acCode: string;
  mainUser: string;
}

const num = (v: unknown): number => (v == null ? 0 : Number(v));

/**
 * The stock OUT row of one sale line (Ac_Stock.cs:114): ISR_NO = the line's SR_NO, STK_DATE = VCH_DATE, the book's
 * BOOK_SNAME and MAIN_BOOK, TAG_NO / VCH_SRNO / TBL_CODE, ITM_QTY 1, ITM_PCS, touch, fine, rate and amounts, LBR_RATE,
 * OTH_AMT, ITM_MRP, the karigar columns (KR_NWT = KR_NET_WT, KR_TOUCH, KR_WEST = KR_WEST_PRC, KR_FINE), KR_COST =
 * TAG_COST, EMP_CODE, DESIGN_NO, ITM_SIZE, GHT_PRC = ITM_GHT_PRC, ITM_LOT and ITM_DISC; ITM_WEST, KR_LBR_AMT and
 * KR_OTH_AMT are 0 and ITM_DESC ''. The weights follow the stock-report view (:112-113), which the caller resolves.
 *
 * ITM_DISC (U25) is what the desktop SAVE stores, not what its Stock Refresh rebuilds. Sale_Stk selects
 * `A.IT_DISC_AMT + A.DISC_AMT` (Ac_Stock.cs:106, :114), but TR_SALE posts the stock (`:16127`) before it spreads the
 * header discount into SL_DETL.IT_DISC_AMT (`:16166-16193`, after the commit at `:16136`), and its SL_DETL insert never
 * sets IT_DISC_AMT (`:15376-15489`), which is `NOT NULL DEFAULT 0` (MS_UPDATE.cs:19797, :19816). So the saved row holds
 * the line's own DISC_AMT (grid column 32, `:15429`) on a create and on an edit alike (the edit deletes and re-inserts
 * SL_DETL, `:15168`). A Data Refresh rebuild (`Ac_Stock.Sale_Stk("", "")`, MS_UPDATE.cs:2961) reads the spread value
 * and stores IT_DISC_AMT + DISC_AMT; the web's builder does the same (`stockRefreshSpecs.ts`, Sale_Stk SR_NO 3).
 */
export function saleStockRow(
  d: Row,
  weight: { grossWt: number; netWt: number },
  ctx: SaleStockContext,
): Row {
  return {
    ...ctx.key,
    SR_NO: 3,
    ISR_NO: d.SR_NO,
    VCH_DATE: ctx.vchDate,
    STK_DATE: ctx.vchDate.toISOString().slice(0, 10),
    VCH_TYPE: ctx.bookPolicy.vchType,
    BOOK_NAME: ctx.bookPolicy.bookName,
    AC_CODE: ctx.acCode,
    IT_CODE: d.IT_CODE,
    TAG_NO: d.TAG_NO,
    VCH_SRNO: d.VCH_SRNO,
    TBL_CODE: d.TBL_CODE,
    TR_TYPE: 'S',
    ITM_SIGN: '-',
    // A movement count, not a weight: the literal 1 (Ac_Stock.cs:114).
    ITM_QTY: 1,
    ITM_PCS: d.ITM_PCS,
    ITM_GWT: weight.grossWt,
    ITM_NWT: weight.netWt,
    ITM_TOUCH: d.ITM_TOUCH,
    ITM_WEST: 0,
    ITM_FINE: d.ITM_FINE,
    ITM_RATE: d.ITM_RATE,
    ITM_AMT: d.ITM_AMT,
    LBR_RATE: d.LBR_RATE,
    LBR_AMT: d.LBR_AMT,
    OTH_AMT: d.OTH_AMT,
    ITM_MRP: d.ITM_MRP,
    NET_AMT: d.NET_AMT,
    KR_NWT: d.KR_NET_WT,
    KR_TOUCH: d.KR_TOUCH,
    KR_WEST: d.KR_WEST_PRC,
    KR_FINE: d.KR_FINE,
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    KR_COST: d.TAG_COST,
    EMP_CODE: d.EMP_CODE,
    MAIN_USER: ctx.mainUser,
    DESIGN_NO: d.DESIGN_NO,
    ITM_SIZE: d.ITM_SIZE,
    ITM_DESC: '',
    GHT_PRC: d.ITM_GHT_PRC,
    ITM_LOT: d.ITM_LOT,
    ITM_DISC: String(round(num(d.DISC_AMT), 2)),
  };
}

/**
 * The stock IN row of one old-metal line (Ac_Stock.cs:116): ISR_NO = the line, TAG_NO 'N', TR_TYPE 'P', '+', the
 * line's weights, touch, fine and rate, ITM_AMT = NET_AMT = KR_COST = the line amount, KR_NWT / KR_TOUCH / KR_FINE
 * from the line, every other amount 0.
 */
export function saleOldMetalStockRow(g: Row, ctx: SaleStockContext): Row {
  return {
    ...ctx.key,
    SR_NO: 4,
    ISR_NO: g.SR_NO,
    VCH_DATE: ctx.vchDate,
    STK_DATE: ctx.vchDate.toISOString().slice(0, 10),
    VCH_TYPE: ctx.bookPolicy.vchType,
    BOOK_NAME: ctx.bookPolicy.bookName,
    AC_CODE: ctx.acCode,
    IT_CODE: g.IT_CODE,
    TAG_NO: 'N',
    VCH_SRNO: 0,
    TBL_CODE: '',
    TR_TYPE: 'P',
    ITM_SIGN: '+',
    ITM_QTY: 1,
    ITM_PCS: g.ITM_PCS,
    ITM_GWT: g.ITM_GWT,
    ITM_NWT: g.ITM_NWT,
    ITM_TOUCH: g.ITM_TOUCH,
    ITM_WEST: 0,
    ITM_FINE: g.ITM_FINE,
    ITM_RATE: g.ITM_RATE,
    ITM_AMT: g.NET_AMT,
    LBR_RATE: 0,
    LBR_AMT: 0,
    OTH_AMT: 0,
    ITM_MRP: 0,
    NET_AMT: g.NET_AMT,
    KR_NWT: g.ITM_NWT,
    KR_TOUCH: g.ITM_TOUCH,
    KR_WEST: 0,
    KR_FINE: g.ITM_FINE,
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    KR_COST: g.NET_AMT,
    EMP_CODE: '',
    MAIN_USER: ctx.mainUser,
    DESIGN_NO: '',
    ITM_SIZE: '',
    ITM_DESC: '',
    GHT_PRC: 0,
    ITM_LOT: '',
    ITM_DISC: '0',
  };
}

/**
 * B27: the sale's whole MAIN_STOCK set, by Sale_Stk's two branches (Ac_Stock.cs:104-121).
 *
 * A company of CO_MAST.CO_TYPE 'P' (MCo_Type, :104-110) books the sale line as SR_NO 1 against the item's
 * ITEM_MAST.AC_ITEM with TAG_NO '', VCH_SRNO 0, the line's own ITM_GWT / ITM_NWT, ITM_MRP 0, KR_COST 0, EMP_CODE '',
 * ITM_LOT ''; old metal as SR_NO 2 with KR_COST 0; and no approval stock-back row (the branch returns, :110). Every
 * other company takes the rows 3 / 4 / 5 above, and 7 / 8 under SL_TAG_WT_DIFF (:125-131, tagWeightDiffStock.ts).
 */
export function saleStockSet(input: {
  companyType: string;
  details: Row[];
  oldMetal: Row[];
  weightOf: (index: number) => { grossWt: number; netWt: number };
  acItemOf: (itCode: unknown) => string;
  /** CO_SET_NEW.SL_TAG_WT_DIFF. */
  tagWeightDiff?: boolean;
  ctx: SaleStockContext;
}): Row[] {
  const { ctx } = input;
  if (input.companyType.trim().toUpperCase() === 'P')
    return [
      ...input.details.map((d) => ({
        ...saleStockRow(d, { grossWt: num(d.ITM_GWT), netWt: num(d.ITM_NWT) }, ctx),
        SR_NO: 1,
        IT_CODE: input.acItemOf(d.IT_CODE),
        TAG_NO: '',
        VCH_SRNO: 0,
        ITM_MRP: 0,
        KR_COST: 0,
        EMP_CODE: '',
        ITM_LOT: '',
      })),
      ...input.oldMetal.map((g) => ({ ...saleOldMetalStockRow(g, ctx), SR_NO: 2, KR_COST: 0 })),
    ];
  return [
    ...input.details.map((d, i) => saleStockRow(d, input.weightOf(i), ctx)),
    ...input.details
      .filter((d) => String(d.ISU_NO ?? '').trim() !== '')
      .map((d) => saleApprovalStockRow(d, ctx)),
    ...input.oldMetal.map((g) => saleOldMetalStockRow(g, ctx)),
    ...(input.tagWeightDiff
      ? tagWeightDiffRows(
          input.details,
          {
            ...ctx.key,
            VCH_DATE: ctx.vchDate,
            STK_DATE: ctx.vchDate.toISOString().slice(0, 10),
            VCH_TYPE: ctx.bookPolicy.vchType,
            BOOK_NAME: ctx.bookPolicy.bookName,
            AC_CODE: ctx.acCode,
            MAIN_USER: ctx.mainUser,
          },
          { short: 7, over: 8 },
          (d) => num(d.ITM_GHT_PRC),
        )
      : []),
  ];
}

/** CO_MAST.CO_TYPE of the company and ITEM_MAST.AC_ITEM of the sold items, for `saleStockSet`. */
export async function saleStockFactsTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  itCodes: unknown[],
): Promise<{ companyType: string; acItemOf: (itCode: unknown) => string }> {
  const [company]: Row[] = await tx.$queryRawUnsafe(
    `SELECT upper(btrim(coalesce("CO_TYPE"::text,''))) t FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
      ORDER BY 1 DESC LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const companyType = String(company?.t ?? '');
  if (companyType !== 'P') return { companyType, acItemOf: () => '' };
  const items: Row[] = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE" c,"AC_ITEM" a FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"::text = ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    [...new Set(itCodes.map((c) => String(c ?? '')))],
  );
  const map = new Map(items.map((r) => [String(r.c), r.a == null ? null : String(r.a)]));
  // LEFT JOIN ITEM_MAST: an item without AC_ITEM writes NULL, as the desktop's C.AC_ITEM does.
  return { companyType, acItemOf: (itCode) => map.get(String(itCode ?? '')) as string };
}

/**
 * The approval stock-back row of a line billed from an Approval Isu (Ac_Stock.cs:118-121, Sale_Stk). The APR ISU
 * voucher already took the tag out (Apr_Isu_Stk, Ac_Stock.cs:60-71), so for every SL_DETL line with an ISU_NO the sale
 * puts it back in before its own OUT row takes it out: SR_NO 5, ISR_NO = the line, TR_TYPE 'I', '+', ITM_QTY 1, the
 * line's stored ITM_GWT / ITM_NWT (no stock-report view switch), ITM_WEST 0, ITM_FINE, rate and amounts, NET_AMT, the
 * karigar columns, KR_LBR_AMT / KR_OTH_AMT / KR_COST 0, EMP_CODE '', DESIGN_NO, ITM_SIZE, GHT_PRC = ITM_GHT_PRC,
 * ITM_LOT '' and ITM_DISC 0. The desktop skips it only for two named registrations (VS344NEBU, VS357NEBU).
 * Its DATA_TYPE is the literal 'A' (Ac_Stock.cs:119), not the sale book's type.
 */
export function saleApprovalStockRow(d: Row, ctx: SaleStockContext): Row {
  return {
    [FIXED_DATA_TYPE]: 'A',
    ...saleStockRow(d, { grossWt: num(d.ITM_GWT), netWt: num(d.ITM_NWT) }, ctx),
    SR_NO: 5,
    TR_TYPE: 'I',
    ITM_SIGN: '+',
    KR_COST: 0,
    EMP_CODE: '',
    ITM_LOT: '',
    ITM_DISC: '0',
  };
}
