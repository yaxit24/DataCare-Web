/**
 * MAIN_STOCK.ENTRY_TIME of a stock row a writer posts (B131).
 *
 * 91 of the desktop's 102 MAIN_STOCK statements copy the time of the line they post, `A.VCH_TIME`: Sale_Stk
 * (Ac_Stock.cs:114, :116), Purc_Stk (:140), SaleReturn_Stk (:247), Purc_Rtn_Stk (:331) and the rest. Every voucher
 * form writes that time as the voucher date and the time of day, `mVchDate.Text + " " + mTime.Text` (TR_SALE.cs:15472,
 * TR_PURC.cs:13148, TR_SALE_RTN.cs:13108, TR_KR_ISU.cs:5211, TR_INOUT.cs:8648). Nine copy the line's date instead,
 * `A.VCH_DATE` (Item_Lot_Stk :42, InWord_Stk :379, the MFG_IDTL rows :478-:538), and Itm_Opbl_Stk writes the day
 * before the year opens (:15, :17). The web column holds the date only (MAIN_STOCK.ENTRY_TIME is a `date`), so what is
 * stored is the voucher's day.
 *
 * The rule, applied by the posting layer to every MAIN_STOCK row of a write set (posting.ts):
 *   - a value the writer supplies wins (Item Opening's day before the year, the rate cut's voucher date);
 *   - otherwise the voucher's VCH_TIME as its rows carry it, the same time AC_DATA.ENTRY_TIME copies (Ac_Ledr.cs:64);
 *   - a voucher whose rows carry no VCH_TIME gives the row its own VCH_DATE: the date of the time the desktop writes,
 *     and the very value of the nine VCH_DATE statements.
 */
export function withStockEntryTime(
  row: Record<string, unknown>,
  voucherTime: Date | string | null,
): Record<string, unknown> {
  if (row.ENTRY_TIME != null) return row;
  const entryTime = voucherTime ?? row.VCH_DATE ?? null;
  return entryTime == null ? row : { ...row, ENTRY_TIME: entryTime };
}
