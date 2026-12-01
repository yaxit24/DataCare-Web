/** The shape GET /reports/cash-book answers (web/apps/api/src/modules/reports/cashBankReport.ts). */
export type CrDr = 'Cr' | 'Dr' | '';

export interface CashBankRow {
  srNo: number;
  /** `opening` is the Op Balance row; every other row is a ledger entry. */
  kind: 'opening' | 'entry';
  book: string;
  coBook: string;
  vchNo: string;
  vchType: string;
  date: string | null;
  party: string;
  area: string;
  drAmt: number;
  crAmt: number;
  balAmt: number;
  side: CrDr;
}

export interface CashBankResult {
  account: { acCode: string; acName: string } | null;
  book: { coBook: string; bookName: string } | null;
  period: { fromDate: string; toDate: string };
  opening: { drAmt: number; crAmt: number; net: number };
  rows: CashBankRow[];
  totals: { drAmt: number; crAmt: number; balAmt: number; side: CrDr };
}

/** What the form's boxes hold: the dates as ISO text, the codes and the names the server last answered. */
export interface CashBankFilters {
  fromDate: string;
  toDate: string;
  acCode: string;
  acName: string;
  bookCode: string;
  bookName: string;
}
