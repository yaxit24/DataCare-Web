/** Client types for the Account Ledger report (desktop RP_LEDR). Mirrors the API result contract. */
export type AccountLedgerView = 'summary' | 'detail' | 'voucher-summary' | 'ageing';
export type FineType = 'G' | 'S';

export interface MetalTriple {
  amount: number;
  goldFine: number;
  silverFine: number;
}

export interface SummaryRow {
  srNo: number;
  acCode: string;
  acName: string | null;
  mobile: string | null;
  address?: string | null;
  drAmt: number;
  crAmt: number;
  drGold: number;
  crGold: number;
  drSilver: number;
  crSilver: number;
  refBy: string | null;
  city: string | null;
  khataNo: string | null;
}

export interface DetailRow {
  srNo: number;
  book: string | null;
  bookName: string | null;
  vchNo: string | null;
  vchType: string | null;
  date: string | null;
  billNo: string | null;
  /** Absent in a Voucher Summary row (the desktop hides the column). */
  party?: string | null;
  crAmt: number;
  drAmt: number;
  balAmt: number;
  amtSide: 'Cr' | 'Dr' | '';
  crGold: number;
  drGold: number;
  balGold: number;
  goldSide: 'Cr' | 'Dr' | '';
  crSilver: number;
  drSilver: number;
  balSilver: number;
  silverSide: 'Cr' | 'Dr' | '';
  remark: string | null;
  /** The balance-brought-forward row (desktop "Op Balance"): it opens no voucher. */
  isOpening?: boolean;
}

export interface AgeingRow {
  acCode: string;
  acName: string | null;
  amt15: number;
  amt30: number;
  amt45: number;
  amt60: number;
  amt90: number;
  amt120: number;
  amt150: number;
  amt151: number;
  amt: number;
  wt15: number;
  wt30: number;
  wt45: number;
  wt60: number;
  wt90: number;
  wt120: number;
  wt150: number;
  wt151: number;
  wt: number;
}

export interface AccountLedgerResult {
  view: AccountLedgerView;
  period: { fromDate: string | null; toDate: string | null };
  fineType?: FineType;
  halfMonth?: boolean;
  account?: {
    acCode: string;
    acName: string | null;
    group: string | null;
    city: string | null;
    mobile: string | null;
    address?: string | null;
    refBy?: string | null;
    mainAcCode?: string | null;
  };
  /** CO_SET.LEDR_BILL_COL = 'Y': the Bill / BillNo column shows (G118). */
  billColumn?: boolean;
  opening: MetalTriple;
  rows: Array<SummaryRow | DetailRow | AgeingRow>;
  totals: Record<string, number | string>;
  closing: MetalTriple;
}

/** The selectors of RP_LEDR (RP_LEDR.cs:2300-3200). Blank text means "no condition", as on the desktop. */
export interface LedgerFilters {
  view: AccountLedgerView;
  acCode: string;
  fromDate: string;
  toDate: string;
  withZero: boolean;
  fineType: FineType;
  /** "Type": A to E of AC_MAST.AC_TYPE (cboAcType, RP_LEDR.cs:4565-4571). */
  accountType: string;
  /** "Ac Group": AC_MAST.AC_GR (tAcGrCode). */
  accountGroup: string;
  /** "Khata": AC_MAST.AC_KHATA_NO (tKhataNo). */
  khataNo: string;
  /** "Ref by": the referring account code, AC_MAST.AC_REF_CODE (tRefAc). */
  refAccount: string;
  city: string;
  area: string;
  state: string;
  /** "Opning Balance": the summary shows the balances before the year opening (chkOpBal). */
  openingOnly: boolean;
  /** "Vch Summ": a drill-down from the summary opens the Voucher Summary instead of the Ledger Detail (chkVchSum). */
  vchSummary: boolean;
  /** "Gold Col Show": a silver company's drill-downs show the gold columns (chkGoldCol). */
  goldCol: boolean;
}

/** `GET /reports/account-ledger/defaults` (RP_LEDR.cs:4546-4596). */
export interface LedgerDefaults {
  fromDate: string;
  toDate: string;
  metalType: 'G' | 'S';
  voucherSummary: boolean;
  workType?: 'R' | 'W';
  cities: string[];
  areas: string[];
  states: string[];
  /** CO_SET_NEW.SILVER_THREE_DIGIT = Y: the summary's silver columns read N3, else N2. */
  silverWt3?: boolean;
  /** CO_SET_NEW.RPT_TOT_SHOW = Y: a list opens on its last line. */
  lastLine?: boolean;
}

/** `GET /reports/account-ledger/zoom`: the screen that opens a row's voucher (RP_LEDR.cs:10624-11119). */
export interface LedgerZoomTarget {
  path: string;
  query: Record<string, string>;
  coBook: string;
  vchNo: string;
}
