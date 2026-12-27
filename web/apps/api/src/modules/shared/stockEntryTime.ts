/**
 * MAIN_STOCK.ENTRY_TIME of a stock row a writer posts (B131).
 *
 * 91 of the desktop's 102 MAIN_STOCK statements copy the time of the line they post, `A.VCH_TIME`: Sale_Stk
 * (Ac_Stock.cs:114, :116), Purc_Stk (:140), SaleReturn_Stk (:247), Purc_Rtn_Stk (:331) and the rest. Every voucher
 * form writes that time as the voucher date and the time of day, `mVchDate.Text + " " + mTime.Text` (TR_SALE.cs:15472,
 * TR_PURC.cs:13148, TR_SALE_RTN.cs:13108, TR_KR_ISU.cs:5211, TR_INOUT.cs:8648). Nine copy the line's date instead,
 * `A.VCH_DATE` (Item_Lot_Stk :42, InWord_Stk :379, the MFG_IDTL rows :478-:538), and Itm_Opbl_Stk writes the day
 * before the year opens (:15, :17). The web column was a `date` until migration 20261227120000, so a row saved before it
 * holds the voucher's day at midnight.
 *
 * The rule, applied by the posting layer to every MAIN_STOCK row of a write set (posting.ts):
 *   - a value the writer supplies wins (Item Opening's day before the year, the rate cut's voucher date);
 *   - otherwise the voucher's VCH_TIME as its rows carry it, the same time AC_DATA.ENTRY_TIME copies (Ac_Ledr.cs:64);
 *   - a voucher whose rows carry no VCH_TIME gives the row its own VCH_DATE. That is the desktop's own value for the
 *     builders that copy `A.VCH_DATE` (the Item Lot rows: ITM_LOT_DETL has no VCH_TIME) and for Itm_Opbl_Stk, which
 *     writes one date into VCH_DATE and ENTRY_TIME. The other writers with no VCH_TIME are not Lite menus: Counter
 *     Trfr and Tag Wt Change (edition B) post no source row at all, and Fine Sales / Fine Purc (edition E) do not
 *     store the time the desktop writes on CUT_DATA, CUT_DETL and CUT_STK_DETL (TR_FINE_SL_PR.cs:4564, :4594,
 *     :4649). For those the voucher date is the date part of the desktop's VCH_TIME, so the stored day is the same.
 */

type Row = Record<string, unknown>;

/** One table's rows of a write set (posting.ts VoucherWrite). */
interface Write {
  table: string;
  rows: Row[];
}

/**
 * The voucher's VCH_TIME as its rows carry it: the first valid Date, or the first text longer than a bare date
 * ("YYYY-MM-DD hh:mm:ss"), in write order; null when no row carries one. AC_DATA.ENTRY_TIME copies the same value.
 */
export function voucherTimeOf(writes: readonly Write[]): Date | string | null {
  for (const write of writes)
    for (const row of write.rows) {
      const value = row.VCH_TIME;
      if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
      if (typeof value === 'string' && value.trim().length > 10) return value;
    }
  return null;
}

/** One stock row with its ENTRY_TIME, by the rule above; the row is never changed in place. */
export function withStockEntryTime(row: Row, voucherTime: Date | string | null): Row {
  if (row.ENTRY_TIME != null) return row;
  const entryTime = voucherTime ?? row.VCH_DATE ?? null;
  return entryTime == null ? row : { ...row, ENTRY_TIME: entryTime };
}

/** The write set with every MAIN_STOCK row given its ENTRY_TIME; every other table, and the input, unchanged. */
export function withStockEntryTimes<W extends Write>(writes: readonly W[]): W[] {
  const voucherTime = voucherTimeOf(writes);
  return writes.map((write) =>
    write.table === 'MAIN_STOCK'
      ? { ...write, rows: write.rows.map((row) => withStockEntryTime(row, voucherTime)) }
      : write,
  );
}
