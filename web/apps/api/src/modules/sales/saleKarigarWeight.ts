import { round } from '@datacare/core';

const num = (v: unknown): number => Number(v ?? 0) || 0;

/**
 * B253: the sale line's karigar net weight when the request names none - grid cell 43 KrNwt = Gr Wt (cell 12) minus
 * KrOthWt (cell 42), set when the gross weight is entered (TR_SALE.cs:10444). KrOthWt is the total of the stone
 * grid's KrConWt (MSG_IDTL cell 21, KrWt x the stone's conversion, :8573, summed into cell 42 at :8623-8636 and
 * :16868); with no stones it is 0 and KrNwt is the gross weight. Saved as SL_DETL.KR_NET_WT (:15440).
 */
export function saleKarigarNetWt(line: {
  grossWt?: number;
  stones?: Record<string, unknown>[];
}): number {
  const krOthWt = (line.stones ?? []).reduce((n, s) => n + num(s.KR_CON_WT), 0);
  return round(num(line.grossWt) - round(krOthWt, 3), 3);
}
