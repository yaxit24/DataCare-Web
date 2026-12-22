import type { HelpColumn } from './msHelp';

/** The two bill helps of the Sales Return: the bill (BtnIsuNo_Click) and one line of it (F1 in the received grid). */

/** B261: a line of the bill whose tag is on no return of it (TR_SALE_RTN.cs:3876). */
export interface BillLineHelpRow extends Record<string, unknown> {
  tagNo: string;
  itName: string;
  grossWt: string;
  netWt: string;
  rate: string;
  labourRate: string;
  itCode: string;
  vchSrno: string;
  line: Record<string, unknown>;
}
/** TagNoL 100, ItNameL 170, ItmGwtW 100, ItmNwtW 100, RateR 110, LbrRateR 100, ItCodeL / VchSrnoM hidden (:3878-3886). */
export const BILL_LINE_HELP_COLUMNS: HelpColumn[] = [
  { key: 'tagNo', name: 'TagNoL', width: 100 },
  { key: 'itName', name: 'ItNameL', width: 170 },
  { key: 'grossWt', name: 'ItmGwtW', width: 100 },
  { key: 'netWt', name: 'ItmNwtW', width: 100 },
  { key: 'rate', name: 'RateR', width: 110 },
  { key: 'labourRate', name: 'LbrRateR', width: 100 },
  { key: 'itCode', name: 'ItCodeL', width: 0 },
  { key: 'vchSrno', name: 'VchSrnoM', width: 0 },
];
const text = (value: unknown) => String(value ?? '').trim();
export const billLineHelpRow = (l: Record<string, unknown>): BillLineHelpRow => ({
  tagNo: text(l.TAG_NO),
  itName: text(l.itemName),
  grossWt: Number(l.grossWt || 0).toFixed(3),
  netWt: Number(l.netWt || 0).toFixed(3),
  rate: Number(l.rate || 0).toFixed(2),
  labourRate: Number(l.labourRate || 0).toFixed(2),
  itCode: text(l.IT_CODE),
  vchSrno: text(l.VCH_SRNO),
  line: l,
});

/** A row of GET /sales-returns/bills. */
export interface SaleBillRow extends Record<string, unknown> {
  vchNo: string;
  vchDate: string;
  partyName: string;
  book: string;
  billAmt: number | string;
  year: string;
  coBook: string;
}
/** VchNo 100, VchDate 120, PartyName 300, Book 150, BillAmt 120, Year and CoBook hidden (:16585-16604). */
export const SALE_BILL_HELP_COLUMNS: HelpColumn[] = [
  { key: 'vchNo', name: 'VchNoL', width: 100 },
  { key: 'vchDate', name: 'VchDateL', width: 120 },
  { key: 'partyName', name: 'PartyNameL', width: 300 },
  { key: 'book', name: 'BookL', width: 150 },
  { key: 'billAmt', name: 'BillAmtR', width: 120 },
  { key: 'year', name: 'YearL', width: 0 },
  { key: 'coBook', name: 'CoBookL', width: 0 },
];
export const saleBillHelpRow = (row: SaleBillRow): SaleBillRow => ({
  ...row,
  billAmt: Number(row.billAmt || 0).toFixed(2),
});
