import { round } from '@datacare/core';

/**
 * U25: the GST halves of one SL_DETL row for the web's own line readers (GSTR-1 HSN, HSN summary, e-invoice).
 *
 * The desktop Sale never writes SL_DETL.ITM_CGST_AMT / ITM_SGST_AMT / ITM_IGST_AMT (TR_SALE.cs:15365-15491; only the
 * E INVOICE book writes them, TR_SL_EBILL.cs:7679-7681), and its line Tax% cell is 0 unless typed (:15437). What a
 * sale line does carry is IT_TAX_AMT, the header tax spread over the lines by NET_AMT (:16138-16164). So a row whose
 * three columns are all 0 is split from IT_TAX_AMT: all IGST when the header has IGST, else two halves; a row that
 * carries its own columns (an E INVOICE voucher) keeps them.
 *
 * `d` is the SL_DETL alias and `h` the SL_DATA alias joined on the voucher key.
 */
export function saleLineGstSql(d: string, h: string): { cgst: string; sgst: string; igst: string } {
  const n = (c: string) => `coalesce(NULLIF(${c}::text,'')::numeric,0)`;
  const own = `(${n(`${d}."ITM_CGST_AMT"`)}+${n(`${d}."ITM_SGST_AMT"`)}+${n(`${d}."ITM_IGST_AMT"`)})`;
  const inter = `${n(`${h}."IGST_TAX"`)}<>0`;
  const tax = n(`${d}."IT_TAX_AMT"`);
  return {
    cgst: `(CASE WHEN ${own}<>0 THEN ${n(`${d}."ITM_CGST_AMT"`)} WHEN ${inter} THEN 0 ELSE round(${tax}/2,2) END)`,
    sgst: `(CASE WHEN ${own}<>0 THEN ${n(`${d}."ITM_SGST_AMT"`)} WHEN ${inter} THEN 0 ELSE ${tax}-round(${tax}/2,2) END)`,
    igst: `(CASE WHEN ${own}<>0 THEN ${n(`${d}."ITM_IGST_AMT"`)} WHEN ${inter} THEN ${tax} ELSE 0 END)`,
  };
}

/** The same split for one row already read (the e-invoice line), with the header's IGST_TAX. */
export function saleLineGst(
  row: Record<string, unknown>,
  header: Record<string, unknown>,
): { cgst: number; sgst: number; igst: number } {
  const v = (x: unknown) => Number(x ?? 0) || 0;
  const cgst = v(row.ITM_CGST_AMT);
  const sgst = v(row.ITM_SGST_AMT);
  const igst = v(row.ITM_IGST_AMT);
  if (cgst + sgst + igst !== 0) return { cgst, sgst, igst };
  const tax = v(row.IT_TAX_AMT);
  if (v(header.IGST_TAX) !== 0) return { cgst: 0, sgst: 0, igst: tax };
  const half = round(tax / 2, 2);
  return { cgst: half, sgst: round(tax - half, 2), igst: 0 };
}

/** The line's GST rate for a reader: its own Tax% cell when typed, else the bill's (SL_DATA.TAX_PRC). */
export function saleLineRateSql(d: string, h: string): string {
  const n = (c: string) => `coalesce(NULLIF(${c}::text,'')::numeric,0)`;
  return `(CASE WHEN ${n(`${d}."TAX_PRC"`)}<>0 THEN ${n(`${d}."TAX_PRC"`)} ELSE ${n(`${h}."TAX_PRC"`)} END)`;
}
