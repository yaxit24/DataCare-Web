import { round } from '@datacare/core';

const num = (v: unknown): number => Number(v ?? 0) || 0;

/**
 * B253/B257: the sale line's karigar net weight when the request names none - grid cell 43 KrNwt = Gr Wt (cell 12)
 * minus KrOthWt (cell 42), set when the gross weight is entered (TR_SALE.cs:10444; NextDm TR_SALE.cs:8566).
 * KrOthWt is the total of the stone grid's cell 21, which CommPassTotal_Idtl computes per stone as KrWt (cell 20,
 * defaulted to the stone's Gr Wt cell 11 when 0) x the stone's Con % (cell 12 = IT_CON_PRC), "0.000" each
 * (NextDm TR_SALE.cs:8487-8507), then sums into cell 42 (:8545-8566). Cell 21 is never saved (SL_IDTL save
 * :15424-15445 has no KR_CON_WT), so a stored KR_CON_WT is not read. With no stones KrNwt is the gross weight.
 * Saved as SL_DETL.KR_NET_WT (:15440).
 */
export function saleKarigarNetWt(line: {
  grossWt?: number;
  stones?: Record<string, unknown>[];
}): number {
  const krOthWt = (line.stones ?? []).reduce((n, s) => {
    const krWt = num(s.KR_WT) !== 0 ? num(s.KR_WT) : num(s.IT_GWT);
    const conPrc = num(s.IT_CON_PRC);
    return n + (krWt !== 0 && conPrc !== 0 ? round(krWt * conPrc, 3) : 0);
  }, 0);
  return round(num(line.grossWt) - round(krOthWt, 3), 3);
}
