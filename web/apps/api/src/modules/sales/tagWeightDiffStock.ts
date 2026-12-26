/**
 * The tag-versus-line weight difference rows of a sale (`CO_SET_NEW.SL_TAG_WT_DIFF` = 'Y', MsSlAndTagWtDiff): the
 * last two statements of `Sale_Stk` (SR_NO 7 / 8, Ac_Stock.cs:125-131) and `Wh_Sale_Stk` (SR_NO 5 / 6, :158-164).
 *
 *   tag above the line → TR_TYPE 'O', '-', VCH_SRNO 111, the line's counter, TAG weight - line weight
 *   line above the tag → TR_TYPE 'I', '+', VCH_SRNO 222, TBL_CODE '',        line weight - TAG weight
 *
 * Both need a tag gross weight and compare gross + net together, so one of the two weights can be negative. Quantity,
 * pieces, rates, amounts and karigar figures are 0. Data Refresh has the same rows (`tag-short`, `tag-over`).
 */

import { round } from '@datacare/core';

type Row = Record<string, any>;

const num = (v: unknown): number => (v == null ? 0 : Number(v));

const ZERO = {
  ITM_QTY: 0,
  ITM_PCS: 0,
  ITM_TOUCH: 0,
  ITM_WEST: 0,
  ITM_FINE: 0,
  ITM_RATE: 0,
  ITM_AMT: 0,
  LBR_RATE: 0,
  LBR_AMT: 0,
  OTH_AMT: 0,
  ITM_MRP: 0,
  NET_AMT: 0,
  KR_NWT: 0,
  KR_TOUCH: 0,
  KR_WEST: 0,
  KR_FINE: 0,
  KR_LBR_AMT: 0,
  KR_OTH_AMT: 0,
  KR_COST: 0,
};

/** `base` holds what every row of the voucher shares: key, dates, book, party, user and data type. */
export function tagWeightDiffRows(
  lines: Row[],
  base: Row,
  section: { short: number; over: number },
  ghatOf: (line: Row) => number,
): Row[] {
  return lines.flatMap((d) => {
    if (num(d.TAG_GWT) === 0) return [];
    const gross = round(num(d.ITM_GWT) - num(d.TAG_GWT), 3);
    const net = round(num(d.ITM_NWT) - num(d.TAG_NWT), 3);
    const both = round(gross + net, 3);
    if (both === 0) return [];
    const short = both < 0;
    return [
      {
        ...base,
        ...ZERO,
        SR_NO: short ? section.short : section.over,
        ISR_NO: num(d.SR_NO),
        IT_CODE: d.IT_CODE ?? null,
        TAG_NO: d.TAG_NO ?? null,
        VCH_SRNO: short ? 111 : 222,
        TBL_CODE: short ? (d.TBL_CODE ?? null) : '',
        TR_TYPE: short ? 'O' : 'I',
        ITM_SIGN: short ? '-' : '+',
        // `0 - x` rather than `-x`: an equal weight stays 0, not -0.
        ITM_GWT: short ? 0 - gross : gross,
        ITM_NWT: short ? 0 - net : net,
        EMP_CODE: '',
        DESIGN_NO: d.DESIGN_NO ?? null,
        ITM_SIZE: d.ITM_SIZE == null ? null : String(d.ITM_SIZE).slice(0, 20),
        ITM_DESC: '',
        GHT_PRC: ghatOf(d),
        ITM_LOT: '',
        ITM_DISC: '0',
      },
    ];
  });
}
