/**
 * TR_WH_SALE — the one desktop form behind both "Wh Sales" (F6) and "Rate Cut" (Ctrl+F6).
 *
 * The desktop opens the same form from two menus and scopes it to a book family: `CurBookHelp("WH SALES")` or
 * `CurBookHelp("RATE CUT")` (MDI_FORM.cs:14188-14210, :16107-16121). The web keeps one form
 * (components/WholesaleVoucherForm.tsx) on two pages, each posting only to its own resource and books.
 *
 * This module is the form's pure half — state, the desktop's cell cascades, the request payload, the preview and
 * the reopen mapping — so it can be tested without a browser. The preview runs the SAME `@datacare/core`
 * arithmetic the API posts with (`wholesaleIssueLine` / `wholesaleReceiveLine` / `wholesaleGridTotals` /
 * `settleMoneyMetal` / `wholesaleBand`) on the SAME payload the form sends, so what the operator sees is what
 * posts.
 */
import {
  commPassTotalIdtl,
  detailRowIsWritten,
  rollupWholesaleDetails,
  round,
  settleMoneyMetal,
  toIsoDate,
  wholesaleBand,
  wholesaleGridTotals,
  wholesaleGrossFromPieces,
  wholesaleIssueLine,
  wholesaleLessWeight,
  wholesaleReceiveLine,
  type SettlementResult,
  type WholesaleBand,
  type WholesaleGridTotals,
  type WholesaleLineInput,
  type WholesaleLineResult,
  type WholesaleLineSettings,
} from '@datacare/core';
import { openingDay } from './localDate';
import { savedFigure } from './savedFigure';
import { settleAnchor, type SettleAnchor } from './wholesaleSettle';
import { companyFlag, companySetting, type CompanySettingValues } from './companySettings';

export type WholesaleWorkflow = 'wholesale-sale' | 'rate-cut' | 'wholesale-quotation' | 'tour-sale';

export interface WholesaleWorkflowConfig {
  title: string;
  /** API resource. Each refuses a book of the other family (`assertRateCutBookGuard`). */
  endpoint: '/wholesale-sales' | '/rate-cut' | '/wholesale-quotations' | '/tour-sales';
  /** `BOOK_DATA.MAIN_BOOK` the book picker offers. */
  mainBook: 'WH SALES' | 'RATE CUT' | 'WH QUOT' | 'TOUR SALES';
  /** Where the desktop opens it from. */
  desktop: string;
  testId: string;
}

export const WHOLESALE_WORKFLOWS: Record<WholesaleWorkflow, WholesaleWorkflowConfig> = {
  'wholesale-sale': {
    title: 'Wh Sales',
    endpoint: '/wholesale-sales',
    mainBook: 'WH SALES',
    desktop: 'Wh Sales (F6)',
    testId: 'wholesale-sale',
  },
  'rate-cut': {
    title: 'Rate Cut',
    endpoint: '/rate-cut',
    mainBook: 'RATE CUT',
    desktop: 'Rate Cut (Ctrl+F6)',
    testId: 'rate-cut',
  },
  'wholesale-quotation': {
    title: 'Wholesale Quotation',
    endpoint: '/wholesale-quotations',
    mainBook: 'WH QUOT',
    desktop: 'Wh Quotation — TR_WH_SALE',
    testId: 'wholesale-quotation',
  },
  'tour-sale': {
    title: 'Tour Sales',
    endpoint: '/tour-sales',
    mainBook: 'TOUR SALES',
    desktop: 'Tour Sales — TR_TOUR_SALE',
    testId: 'tour-sale',
  },
};

// ────────────────────────────────────────────────────────────────────────────
// STATE
// ────────────────────────────────────────────────────────────────────────────

/** One grid row, as typed. Every cell is a string so a blank stays distinguishable from 0. */
export interface VoucherLine {
  tagNo: string;
  /** The tag instance picked (`VCH_SRNO`); sent with the tag so the save reserves exactly that one. */
  vchSrno: string;
  itCode: string;
  itemName: string;
  tblCode: string;
  designNo: string;
  itemSize: string;
  hallmarkId: string;
  hallmarkIdWt: string;
  karigarName: string;
  prCode: string;
  lotNo: string;
  itemLot: string;
  pcs: string;
  grossWt: string;
  othWt: string;
  netWt: string;
  ghtPct: string;
  ghtWt: string;
  touch: string;
  westPct: string;
  lessTouch: string;
  lessWt: string;
  hallmarkFine: string;
  convRate: string;
  convPct: string;
  rate: string;
  /** Item `RATE_TYPE`: '' leaves it to the item master; G per gram, 1 per 10 g, K per kg, P per piece. */
  rateType: string;
  lbrType: string;
  /** A new row's labour basis is the company's until the operator picks one (CommPassAdd col 34, :8362). */
  lbrTypeFromCompany: boolean;
  lbrRate: string;
  lbrAmt: string;
  othAmt: string;
  otherRate: string;
  otherFine: string;
  mrp: string;
  taxPct: string;
  tagCost: string;
  tagGrossWt: string;
  tagNetWt: string;
  silverFine: string;
  mcxRate: string;
  adjustWt: string;
  issueLcCode: string;
  issueYear: string;
  issueBook: string;
  issueNo: string;
  issueSrno: string;
  /** The fine the tag or the saved voucher brought (TR_WH_SALE.cs:10697, :12497). */
  storedFine: string;
  /** Weight and purity as they were when `storedFine` was taken; any edit to them drops it. */
  storedFineKey: string;
  /** B148: the item amount the row holds (a reopened ITM_AMT, or kept by the hidden-cell walk), with its cells. */
  storedItemAmount: string;
  /** `itemAmountKey` when `storedItemAmount` was taken; any edit to those cells drops it. */
  storedItemAmountKey: string;
  /**
   * The figures came from a tag or a saved voucher. A blank numeric cell then posts as 0: omitting it would let
   * the server fill the tag's own value back in, so the row saved would not be the row on screen.
   */
  explicit: boolean;
  /** The line's typed item-detail rows (`MSG_IDTL`, WP-30): loose lines only; a tagged line takes its stones from the tag. */
  details: DetailRow[];
  /**
   * `details` are the line's own rows copied from its source — the Approval import's APR_IDTL rows, or the stored
   * SL_IDTL rows of the quotation or the reopened voucher (B144) — on a tagged or loose line. They are sent and saved
   * as they came (the desktop writes DtIdtl back as stored, TR_WH_SALE.cs:13175-13250); editing them in the panel
   * makes them typed rows again.
   */
  detailsCopied: boolean;
  /**
   * G357: copied rows (`detailsCopied`) the operator then edited in the panel. The desktop opens the stone grid from
   * GrWt (TR_WH_SALE.cs:11259-11285) and goes back to OthWt (:7398-7405), so the server walks the hidden cells only from
   * there and Style, Color and BagWt keep what the line came with.
   */
  stonesEdited?: boolean;
  /** Grid col 62 (OLD_SRNO), kept from the approval line (:16702) or the stored line (:12448, :17709); '' for a new row. */
  oldSrNo: string;
  /**
   * Col 47 KrNwt as the approval (:16864), the quotation (:17762) or the stored line (:12514) brought it, saved back as
   * KR_NET_WT (:13128); '' lets the server derive it, and a gross edit clears it (:9194 sets it from the gross).
   */
  krNetWt: string;
  /**
   * B146: cols 11 BagWt, 33 Lbr%, 50 KrTouch, 51 KrWst% and 52 KrFine as the Approval import (:16757, :16836,
   * :16868-16876) or the reopen (:12467, :12515-12520) brought them; no grid arithmetic sets them, and the save writes
   * them back (:13095, :13111, :13129-13131). '' leaves the column to the server.
   */
  bagWt: string;
  lbrPrc: string;
  krTouch: string;
  krWestPct: string;
  krFine: string;
  /** Col 14 PsWt: not saved; Pcs × PsWt is the GrWt (:9156-9160). Col 13 BagTot is not saved either; it only leaves NetWt. */
  pieceWt: string;
  bagTot: string;
  fixWestPct: string;
  /** Cols 7, 8 and 88: filled by the tag, saved with the row (TR_WH_SALE.cs:13076-13100). */
  itemStyle: string;
  itemColor: string;
  designImgId: string;
  /** HuId 2-4 with their weights, as the tag or the stored line brought them. */
  hallmarkId2: string;
  hallmarkId2Wt: string;
  hallmarkId3: string;
  hallmarkId3Wt: string;
  hallmarkId4: string;
  hallmarkId4Wt: string;
  /** Col 96: the item whose master values the row holds; the same code entered again fills nothing (:11092-11096). */
  pickedItCode: string;
  /** Somebody changed the rows in the panel. A tag's own rows are only shown until then: the save reads them itself. */
  detailsTyped: boolean;
  /** A new row nobody has typed in; it may already hold the columns the company repeats (COL_RPT, :8375-8390). */
  spare?: boolean;
}

/** One `MSG_IDTL` row as typed (strings, so a blank stays distinguishable from 0). */
export interface DetailRow {
  itCode: string;
  itemName: string;
  dmCode: string;
  dmName: string;
  dmColor: string;
  dmSize: string;
  dmOrigin: string;
  dmRemark: string;
  dmSfNo: string;
  pcs: string;
  pcsWt: string;
  /** col 12 KrWt and col 13 KrLs%: they only decide the weight (:7511-7517); the weight is what is stored. */
  krWt: string;
  krLessPrc: string;
  grossWt: string;
  tagWt: string;
  conPct: string;
  /** Col 25 ConWt as stored: only a copied row sends it; a typed row's is computed. */
  conWt: string;
  krConPct: string;
  rateType: string;
  rate: string;
  itAmt: string;
  discPct: string;
  discAmt: string;
  lbrRate: string;
  lbrAmt: string;
  netAmt: string;
  itType: string;
}

export type DetailField = Exclude<keyof DetailRow, 'itemName'>;

export const blankDetail = (): DetailRow => ({
  itCode: '',
  itemName: '',
  dmCode: '',
  dmName: '',
  dmColor: '',
  dmSize: '',
  dmOrigin: '',
  dmRemark: '',
  dmSfNo: '',
  pcs: '',
  pcsWt: '',
  krWt: '',
  krLessPrc: '',
  grossWt: '',
  tagWt: '',
  conPct: '',
  conWt: '',
  krConPct: '',
  rateType: '',
  rate: '',
  itAmt: '',
  discPct: '',
  discAmt: '',
  lbrRate: '',
  lbrAmt: '',
  netAmt: '',
  itType: '',
});

export type LineField = Exclude<
  keyof VoucherLine,
  | 'lbrTypeFromCompany'
  | 'explicit'
  | 'details'
  | 'detailsCopied'
  | 'stonesEdited'
  | 'oldSrNo'
  | 'krNetWt'
  | 'krTouch'
  | 'krWestPct'
  | 'krFine'
  | 'pickedItCode'
  | 'detailsTyped'
  | 'spare'
>;

export const blankLine = (): VoucherLine => ({
  tagNo: '',
  vchSrno: '',
  itCode: '',
  itemName: '',
  tblCode: '',
  designNo: '',
  itemSize: '',
  hallmarkId: '',
  hallmarkIdWt: '',
  karigarName: '',
  prCode: '',
  lotNo: '',
  itemLot: '',
  pcs: '',
  grossWt: '',
  othWt: '',
  netWt: '',
  ghtPct: '',
  ghtWt: '',
  touch: '',
  westPct: '',
  lessTouch: '',
  lessWt: '',
  hallmarkFine: '',
  convRate: '',
  convPct: '',
  rate: '',
  rateType: '',
  lbrType: '',
  lbrTypeFromCompany: true,
  lbrRate: '',
  lbrAmt: '',
  othAmt: '',
  otherRate: '',
  otherFine: '',
  mrp: '',
  taxPct: '',
  tagCost: '',
  tagGrossWt: '',
  tagNetWt: '',
  silverFine: '',
  mcxRate: '',
  adjustWt: '',
  issueLcCode: '',
  issueYear: '',
  issueBook: '',
  issueNo: '',
  issueSrno: '',
  storedFine: '',
  storedFineKey: '',
  storedItemAmount: '',
  storedItemAmountKey: '',
  explicit: false,
  details: [],
  detailsCopied: false,
  oldSrNo: '',
  krNetWt: '',
  bagWt: '',
  lbrPrc: '',
  krTouch: '',
  krWestPct: '',
  krFine: '',
  pieceWt: '',
  bagTot: '',
  fixWestPct: '',
  itemStyle: '',
  itemColor: '',
  designImgId: '',
  hallmarkId2: '',
  hallmarkId2Wt: '',
  hallmarkId3: '',
  hallmarkId3Wt: '',
  hallmarkId4: '',
  hallmarkId4Wt: '',
  pickedItCode: '',
  detailsTyped: false,
});

export interface VoucherHeader {
  vchDate: string;
  billNo: string;
  acCode: string;
  acName: string;
  mobile: string;
  add1: string;
  add2: string;
  add3: string;
  city: string;
  empCode: string;
  vchDesc: string;
  /** `nCrDays`: the party's AC_CR_DAYS on a new voucher (TR_WH_SALE.cs:14623), then as typed. */
  crDays: string;
  /** `cboItemTyp` Gold / Silver (the header IT_TYPE). */
  itType: 'G' | 'S';
  /** `nFineRate`, `nConvRate`, `nConvPrc`: the rate the fine is cut at. */
  fineRate: string;
  convRate: string;
  convPct: string;
  /**
   * `nWestPrc`, the header West % (U237). TR_WH_SALE never writes it on save and neither CLEAR_DATA (:11964-12155) nor
   * DISPLAY_DATA (:12156) touches the box, so it stays until the operator changes it (`carryWestPct`, WHS-018). Enter on it
   * seeds the issue grid's last row, every new issue row takes it and a picked tag's West % is overwritten by it
   * (`:8372-8374`, `:10686-10692`, `:17335-17355`).
   */
  westPct: string;
  /** "Ac Amt Dr / Cr" and "Ac Fine Dr / Cr" (nAcDrAmt, nAcCrAmt, nAcDrFine, nAcCrFine). */
  settleDrAmt: string;
  settleCrAmt: string;
  settleDrFine: string;
  settleCrFine: string;
  /** "Ksr Fine Dr" / "Ksr Fine Cr" (nFineKsrDr, nFineKsrCr): fine kasar, added into Tot Fine Dr / Cr. */
  ksrFineDr: string;
  ksrFineCr: string;
}

/** One column of the settlement band: rows Cheque, Card, Order (information only, SL/PR_ADV_AMT), Cash and Kasar. */
export interface VoucherTender {
  advance: string;
  cheque: string;
  card: string;
  cash: string;
  kasar: string;
}

export interface VoucherState {
  /** The rate-cut boxes as last entered or loaded (lib/wholesaleSettle.ts). */
  settle: SettleAnchor;
  /** The saved voucher's own time, for the balance before it; '' on a new voucher. */
  vchTime: string;
  header: VoucherHeader;
  issued: VoucherLine[];
  received: VoucherLine[];
  /** Band column 4, captioned "Received": the SL_* tender, API `pay`. */
  receivedTender: VoucherTender;
  /** Band column 3, captioned "Payment": the PR_* tender, API `receivedPay`. */
  paymentTender: VoucherTender;
  /** One bank account with its cheque number, and one card account, per voucher (BANK_AC, CHQ_NO, CARD_AC). */
  bankAc: string;
  chqNo: string;
  cardAc: string;
  /** The version the saved voucher was opened with; an edit or a delete sends it back (N51). */
  version: string;
}

/** The operator's local calendar day, not UTC's: before 05:30 IST the UTC date is still yesterday. */
export function todayLocal(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const blankTender = (): VoucherTender => ({
  cheque: '',
  card: '',
  advance: '',
  cash: '',
  kasar: '',
});

const blankHeader = (vchDate: string): VoucherHeader => ({
  vchDate,
  billNo: '',
  acCode: '',
  acName: '',
  mobile: '',
  add1: '',
  add2: '',
  add3: '',
  city: '',
  // The Employee a new voucher proposes comes from the entry helps (B219), as the desktop's CLEAR_DATA fills
  // tEmpCode from the company settings (TR_WH_SALE.cs:12013-12020, :12146-12150).
  empCode: '',
  vchDesc: '',
  crDays: '',
  itType: 'G',
  fineRate: '',
  convRate: '',
  // Conv % "99.50" is the desktop's own default for every new voucher (TR_WH_SALE.cs:12013).
  convPct: '99.50',
  westPct: '',
  settleDrAmt: '',
  settleCrAmt: '',
  settleDrFine: '',
  settleCrFine: '',
  ksrFineDr: '',
  ksrFineCr: '',
});

export const blankVoucher = (vchDate = openingDay()): VoucherState => ({
  header: blankHeader(vchDate),
  settle: settleAnchor(blankHeader(vchDate)),
  vchTime: '',
  issued: [blankLine()],
  received: [blankLine()],
  receivedTender: blankTender(),
  paymentTender: blankTender(),
  bankAc: '',
  chqNo: '',
  cardAc: '',
  version: '',
});

// ────────────────────────────────────────────────────────────────────────────
// COMPANY SETTINGS
// ────────────────────────────────────────────────────────────────────────────

export interface WholesaleSettings {
  line: WholesaleLineSettings;
  /** `MsRatePar` from CO_SET.RATE_PAR: T per 10 g, K per kg, anything else per gram. */
  ratePar: 'G' | 'T' | 'K';
}

/**
 * The settings the grid honours: `CO_SET_NEW.LBR_WITH_GHT` (blank is 'Y', MS_OPNCOMP.cs:1224-1226),
 * `CO_SET.LBR_TYPE` (blank is 'G', :733-735) and `CO_SET.RATE_PAR` (blank is 'G', :672). Until `/settings`
 * answers, the desktop's blank defaults apply — the same the server falls back to.
 */
export function wholesaleSettings(values: CompanySettingValues | null): WholesaleSettings {
  const first = (column: string) =>
    String(companySetting(values, column) ?? '')
      .trim()
      .toUpperCase()
      .slice(0, 1);
  const labourType = first('LBR_TYPE');
  const ratePar = first('RATE_PAR');
  return {
    line: {
      labourIncludesGhat: companyFlag(values, 'LBR_WITH_GHT', 'Y'),
      companyLabourType: ['G', 'N', 'K', 'P'].includes(labourType) ? labourType : 'G',
    },
    ratePar: ratePar === 'T' || ratePar === 'K' ? ratePar : 'G',
  };
}

/** `lblRate`: "10gm Rate", "Kg Rate" or "1gm Rate" by the company's rate basis (TR_WH_SALE.cs:12086-12099). */
export function fineRateCaption(ratePar: WholesaleSettings['ratePar']): string {
  if (ratePar === 'T') return '10gm Rate';
  if (ratePar === 'K') return 'Kg Rate';
  return '1gm Rate';
}

// ────────────────────────────────────────────────────────────────────────────
// CELL CASCADES (the desktop recomputes a dependent cell when its source changes)
// ────────────────────────────────────────────────────────────────────────────

export const n = (value: string | undefined): number => {
  const x = Number(String(value ?? '').trim() || 0);
  return Number.isFinite(x) ? x : 0;
};
export const filled = (value: string | undefined): boolean => String(value ?? '').trim() !== '';
const digits3 = (x: number): string => String(round(x, 3));

/**
 * The weight and purity a stored fine depends on: the cells whose change makes the grid recompute it (issue
 * col 26 from cols 15-21 and 24, TR_WH_SALE.cs:9436-9660; receive col 15 from cols 8-14, :6872-6906). A hallmark
 * fine is not here because the arithmetic itself drops a stored fine once one is entered (:9540).
 */
export function fineKey(line: VoucherLine, side: 'issue' | 'receive'): string {
  return [
    line.grossWt,
    line.othWt,
    line.netWt,
    line.ghtPct,
    line.ghtWt,
    line.touch,
    line.westPct,
    side === 'issue' ? line.fixWestPct : '',
    side === 'issue' ? line.lessWt : line.lessTouch,
  ]
    .map((value) => String(value ?? '').trim())
    .join('|');
}

const isTagged = (tagNo: string): boolean => !['', 'N'].includes(tagNo.trim().toUpperCase());

/**
 * Apply one typed cell, with the desktop's cascades:
 * - gross or other weight → net = gross − other (`CommPassTotal` col 17, TR_WH_SALE.cs:9190; receive col 10);
 * - a ghat % replaces a typed ghat weight and the reverse (col 19 = col 17 × col 18 / 100);
 * - choosing a labour basis ends the company default;
 * - Pcs × PsWt is the gross while both are filled (:9156-9160), and LTouch gives the issue row's LessWt (:9302-9306);
 * - under a silver company (`bagInto`) BagWt × Pcs is the OthWt, or the BagTot where that column shows (:9196-9222);
 * - retyping a picked tag's number starts the line afresh, since its figures belonged to the old tag.
 */
export function editLine(
  line: VoucherLine,
  field: LineField,
  value: string,
  row: { side: 'issue' | 'receive'; bagInto?: 'othWt' | 'bagTot' | null } = { side: 'issue' },
): VoucherLine {
  if (field === 'tagNo' && line.explicit && value.trim() !== line.tagNo.trim()) {
    // The row keeps its col 62; the new tag brings its own stones (:10113-10148 replace the row's DtIdtl rows).
    return { ...blankLine(), tagNo: value, oldSrNo: line.oldSrNo };
  }
  const next: VoucherLine = { ...line, [field]: value };
  delete next.spare;
  const gross =
    field === 'pcs' || field === 'pieceWt'
      ? wholesaleGrossFromPieces(n(next.pcs), n(next.pieceWt))
      : null;
  if (gross != null) next.grossWt = digits3(gross);
  const grossMoved = field === 'grossWt' || gross != null;
  if (grossMoved) next.krNetWt = '';
  const bag =
    row.bagInto &&
    (field === 'bagWt' || field === 'pcs' || grossMoved) &&
    n(next.bagWt) !== 0 &&
    n(next.grossWt) !== 0;
  if (bag) next[row.bagInto!] = digits3(n(next.bagWt) * n(next.pcs));
  const netMoved = grossMoved || bag || field === 'othWt';
  // B365: the KrFine, TagGwt and TagNwt of a row without a tag are the row's own weights, so what the save stored gives
  // way to the new ones (the live desktop, 034/00010: gross 4 → 5 saves 5 in all three). A tag's stay the tag's.
  if (!isTagged(next.tagNo)) {
    if (grossMoved) Object.assign(next, { krFine: '', tagGrossWt: '' });
    if (netMoved || field === 'netWt') next.tagNetWt = '';
  }
  if (netMoved) {
    next.netWt =
      filled(next.grossWt) || filled(next.othWt)
        ? digits3(n(next.grossWt) - (n(next.othWt) + n(next.bagTot)))
        : '';
  }
  if (row.side === 'issue' && (netMoved || ['netWt', 'lessTouch', 'lessWt'].includes(field))) {
    const less = wholesaleLessWeight(n(next.netWt), n(next.lessTouch));
    if (less != null && n(next.netWt) !== 0) next.lessWt = digits3(less);
  }
  if (field === 'ghtPct' && filled(value)) next.ghtWt = '';
  if (field === 'ghtWt' && filled(value)) next.ghtPct = '';
  if (field === 'lbrType') next.lbrTypeFromCompany = false;
  return next;
}

/** A row that carries something to post. Blank rows are the grid's spare lines and are not sent. */
export function isActiveLine(line: VoucherLine): boolean {
  if (line.spare) return false;
  if (filled(line.tagNo) || filled(line.itCode)) return true;
  return [line.pcs, line.grossWt, line.netWt, line.rate, line.lbrAmt, line.othAmt].some(
    (value) => n(value) !== 0,
  );
}

// ────────────────────────────────────────────────────────────────────────────
// PICKS
// ────────────────────────────────────────────────────────────────────────────

export type Row = Record<string, unknown>;
export const cell = (value: unknown): string => {
  if (value == null) return '';
  if (typeof value === 'number') return value === 0 ? '' : String(value);
  return String(value).trim();
};
export const LABOUR_TYPES = new Set(['', 'G', 'N', 'K', 'P']);
export const RATE_TYPES = new Set(['G', '1', 'K', 'P']);
export const codeOf = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toUpperCase();

/**
 * The West % a new issue row takes from the header box `nWestPrc` (U237): `Strings.Format(Val(nWestPrc), "0.00")`
 * while it is not zero, and nothing at all when the box is blank or zero — the desktop leaves the cell untouched
 * then (TR_WH_SALE.cs:8372-8374, TR_TOUR_SALE.cs:7237).
 */
export const seededWestPct = (text: string): string => {
  const x = n(text);
  return x !== 0 ? money(x) : '';
};

/**
 * WHS-018: a new, saved or opened voucher keeps the West % in the header box (no form code clears nWestPrc), and its
 * spare issue row takes it as CommPassAdd gives it to a row (TR_WH_SALE.cs:8265, :8372-8374).
 */
export function carryWestPct(voucher: VoucherState, westPct: string): VoucherState {
  const spare = voucher.issued.length - 1;
  const seeded = seededWestPct(westPct);
  return {
    ...voucher,
    header: { ...voucher.header, westPct },
    issued: voucher.issued.map((line, index) =>
      index === spare && seeded && !isActiveLine(line) ? { ...line, westPct: seeded } : line,
    ),
  };
}

/**
 * F1 on the header West % of an opened voucher, after "Are You Sure To Update All Item Westage Adjust As Per
 * West % ?" (nWestPrc_KeyDown, TR_WH_SALE.cs:17275-17334): while the box is not zero, every issue row with a touch
 * takes the box added to its West % (col 21, "0.00"); a negative box is taken off only where the row's West %
 * is larger than it, and each other row is refused with "You Cant Adjust Negative West % Please Change West %..."
 * (:17287-17301). The row's fine follows from net × (touch + West %) / 100 (col 26, :17296, :17310), so a stored
 * fine no longer applies. Rows with no touch, and every row when the box is zero, stay as they were.
 */
export function adjustAllWestage(
  lines: VoucherLine[],
  headerWestPct: string,
): { lines: VoucherLine[]; refused: number } {
  const west = n(headerWestPct);
  let refused = 0;
  if (west === 0) return { lines, refused };
  const next = lines.map((line) => {
    if (n(line.touch) === 0) return line;
    const own = n(line.westPct);
    if (west < 0 && !(own > Math.abs(west))) {
      refused += 1;
      return line;
    }
    return { ...line, westPct: money(own + west), storedFine: '', storedFineKey: '' };
  });
  return { lines: next, refused };
}

/**
 * B248, B148: the issue grid's cells the company hides (COL_MAST 'WH_ISU' `YES_NO = 'N'`, TR_WH_SALE.cs:8228-8245 of the
 * NextDm Lite build). Each one is left out of the grid, and the line keeps what the desktop's walked row keeps: Enter
 * moves one column on from the tag to NetAmt (:11356-11358, `MsgLastCol` 41 :8261) and `MSG_EnterCell` blanks every
 * zero-width cell it passes but Counter, Design and Size (:8423-8449). The server does the same on save
 * (apps/api wholesaleHiddenCells.ts, where each effect is cited). By COL_MAST name, the cells the line carries:
 */
export const ISSUE_HIDDEN_CELLS = {
  ghtPct: 'GHT%',
  ghtWt: 'GHTWT',
  lessTouch: 'LTOUCH',
  lessWt: 'LESSWT',
  hallmarkFine: 'HMFINE',
  silverFine: 'SLVRFINE',
  convRate: 'CONRATE',
  convPct: 'CON%',
  itemStyle: 'STYLE',
  itemColor: 'COLOR',
  bagWt: 'BAGWT',
  fixWestPct: 'FIXWST%',
  lbrPrc: 'LBR%',
  lbrType: 'LTYPE',
  lbrRate: 'LBRRATE',
  lbrAmt: 'LBRAMT',
  otherRate: 'ORATE',
  otherFine: 'OFINE',
  mrp: 'MRP',
} as const satisfies Partial<Record<LineField, string>>;

/** Hidden but not blanked by the walk (cols 5, 6, 9, :8426): only left out of the grid. */
export const ISSUE_KEPT_HIDDEN_CELLS = {
  tblCode: 'COUNTER',
  designNo: 'DESIGN',
  itemSize: 'SIZE',
} as const satisfies Partial<Record<LineField, string>>;

/**
 * The cells an item amount depends on. The grid keeps ItAmt while ItRate is unchanged (col 83, TR_WH_SALE.cs:9641);
 * a change of weight or purity resets col 83 too (:9190-9310), and an Mrp prices the row afresh (:9823-9845).
 */
export function itemAmountKey(line: VoucherLine, side: 'issue' | 'receive' = 'issue'): string {
  return [
    fineKey(line, side),
    line.pcs,
    line.rate,
    line.rateType,
    line.convRate,
    line.convPct,
    line.hallmarkFine,
    line.mrp,
  ]
    .map((value) => String(value ?? '').trim())
    .join('|');
}

/**
 * The issue line as the walked desktop row leaves it (B148): each hidden cell before OthAmt blank; a ghat the walk
 * removes drops the stored fine and keeps the item amount the row had (:9336-9369, :9641). A hidden Mrp (col 40) stays
 * on the line while the row is edited: the walk reaches it only after the last shown cell, so every pass until then
 * prices the row at it (:9823-9845); the save then writes the row priced at it with ITM_MRP 0, as the server's walk
 * does (apps/api wholesaleHiddenCells.ts). ORate and OFine (cols 38-39) are blank as well.
 */
export function withoutHiddenCells(
  line: VoucherLine,
  hidden: ReadonlySet<string>,
  settings: WholesaleSettings,
): VoucherLine {
  const fields = (Object.keys(ISSUE_HIDDEN_CELLS) as Array<keyof typeof ISSUE_HIDDEN_CELLS>).filter(
    (field) => field !== 'mrp' && hidden.has(ISSUE_HIDDEN_CELLS[field]),
  );
  // Every pass of a row with an Mrp blanks its LbrAmt and OthAmt cells, shown or not (:9837-9841).
  const pricedAtMrp = Boolean(settings.line.mrpPricing) && n(line.mrp) !== 0;
  if (!fields.length && !pricedAtMrp) return line;
  const out: VoucherLine = { ...line };
  for (const field of fields) out[field] = '';
  if (pricedAtMrp) {
    out.lbrAmt = '';
    out.othAmt = '';
  }
  if (fields.includes('lbrType')) out.lbrTypeFromCompany = false;
  const hadGhat = n(line.ghtPct) !== 0 || n(line.ghtWt) !== 0;
  const ghatGone = hadGhat && n(out.ghtPct) === 0 && n(out.ghtWt) === 0 && filled(line.storedFine);
  if (ghatGone) {
    out.storedItemAmount = String(
      wholesaleIssueLine(lineInput(linePayload(line, 'issue'), settings), settings.line).itemAmount,
    );
    out.storedFine = '';
    out.storedFineKey = '';
    out.storedItemAmountKey = itemAmountKey(out);
  }
  return out;
}

// ────────────────────────────────────────────────────────────────────────────
// PAYLOAD (the API's RateCutLine / RateCutInput)
// ────────────────────────────────────────────────────────────────────────────

export type LinePayload = Record<string, unknown> & {
  netWt?: number;
  ghtPct?: number;
  ghtWt?: number;
  fine?: number;
  lbrType?: string;
  rateType?: string;
};

const TEXT_FIELDS = [
  'itCode',
  'itemName',
  'tblCode',
  'designNo',
  'itemSize',
  'hallmarkId',
  'karigarName',
  'prCode',
  'lotNo',
  'itemLot',
  'issueLcCode',
  'itemStyle',
  'itemColor',
  'designImgId',
  'hallmarkId2',
  'hallmarkId3',
  'hallmarkId4',
] as const;

/** Numbers where 0 and "not given" mean the same to the grid arithmetic. */
const NUMBER_FIELDS = [
  'pcs',
  'grossWt',
  'othWt',
  'touch',
  'westPct',
  'lessTouch',
  'lessWt',
  'hallmarkFine',
  'hallmarkIdWt',
  'convRate',
  'convPct',
  'rate',
  'lbrRate',
  'lbrAmt',
  'othAmt',
  'otherRate',
  'otherFine',
  'mrp',
  'taxPct',
  'tagCost',
  'tagGrossWt',
  'tagNetWt',
  'silverFine',
  'mcxRate',
  'adjustWt',
  'fixWestPct',
  'hallmarkId2Wt',
  'hallmarkId3Wt',
  'hallmarkId4Wt',
] as const;

/** Left out when blank on a row without a tag: the server then saves the row's own weights (B365). */
const TAG_WEIGHTS = new Set<string>(['tagGrossWt', 'tagNetWt']);

/** Fields the receive grid does not have (no tags, no hallmark fine or id, no size, style, colour or karigar). */
const ISSUE_ONLY = new Set<string>([
  'hallmarkFine',
  'hallmarkIdWt',
  'itemSize',
  'hallmarkId',
  'karigarName',
  'tagGrossWt',
  'itemStyle',
  'itemColor',
  'designImgId',
  'fixWestPct',
  'hallmarkId2',
  'hallmarkId2Wt',
  'hallmarkId3',
  'hallmarkId3Wt',
  'hallmarkId4',
  'hallmarkId4Wt',
  'lessWt',
]);

/**
 * One row as the API takes it.
 *
 * - A loose row omits a blank cell (the server's derivations stand); a row from a tag or a saved voucher sends
 *   it as 0 (see `VoucherLine.explicit`).
 * - Net, ghat weight and fine are never sent blank: a blank net is gross − other, a blank ghat weight follows the
 *   ghat %, and the fine is sent only while the stored one still applies — otherwise the grid formula decides.
 * - The labour basis is omitted while it is the company's, so the server applies the same `MsLbrType`.
 */
export function linePayload(line: VoucherLine, side: 'issue' | 'receive'): LinePayload {
  const out: LinePayload = {};
  for (const field of TEXT_FIELDS) {
    if (side === 'receive' && ISSUE_ONLY.has(field)) continue;
    const value = line[field].trim();
    if (value) out[field] = value;
  }
  for (const field of NUMBER_FIELDS) {
    if (side === 'receive' && ISSUE_ONLY.has(field)) continue;
    if (filled(line[field])) out[field] = n(line[field]);
    else if (line.explicit && !(TAG_WEIGHTS.has(field) && !isTagged(line.tagNo))) out[field] = 0;
  }
  if (filled(line.netWt)) out.netWt = n(line.netWt);
  if (filled(line.ghtPct)) out.ghtPct = n(line.ghtPct);
  else if (filled(line.ghtWt)) out.ghtWt = n(line.ghtWt);
  else if (line.explicit) out.ghtPct = 0;
  if (filled(line.storedFine) && line.storedFineKey === fineKey(line, side)) {
    out.fine = n(line.storedFine);
  }
  if (filled(line.storedItemAmount) && line.storedItemAmountKey === itemAmountKey(line, side)) {
    (out as Record<string, unknown>).itemAmount = n(line.storedItemAmount);
  }
  if (!line.lbrTypeFromCompany) out.lbrType = line.lbrType.trim().toUpperCase();
  if (filled(line.rateType)) out.rateType = line.rateType.trim().toUpperCase();
  if (side === 'issue') {
    const tagNo = line.tagNo.trim();
    if (tagNo && tagNo.toUpperCase() !== 'N') {
      out.tagNo = tagNo;
      if (filled(line.vchSrno) && n(line.vchSrno) !== 0) out.vchSrno = n(line.vchSrno);
      // Rows typed over the tag's stones, none left included; a tag's own rows are the server's (wholesaleTagStones.ts).
      if (line.detailsTyped)
        (out as Record<string, unknown>).details = writtenDetailRows(line.details).map(
          detailPayload,
        );
    } else if (line.details.length > 0 || line.explicit) {
      // A reopened loose line always sends its rows (an empty list removes them): the server refuses silence.
      (out as Record<string, unknown>).details = writtenDetailRows(line.details).map(detailPayload);
    }
    // Rows copied with the line travel as they came, tagged line or loose (B144): no arithmetic, no roll-up.
    if (line.detailsCopied) {
      (out as Record<string, unknown>).details = line.details.map(copiedDetailPayload);
      (out as Record<string, unknown>).detailsCopied = true;
    } else if (line.stonesEdited) (out as Record<string, unknown>).stonesEdited = true;
    if (filled(line.oldSrNo) && n(line.oldSrNo) > 0)
      (out as Record<string, unknown>).oldSrNo = n(line.oldSrNo);
    if (filled(line.krNetWt)) (out as Record<string, unknown>).krNetWt = n(line.krNetWt);
    for (const field of CARRIED_CELLS)
      if (filled(line[field])) (out as Record<string, unknown>)[field] = n(line[field]);
  }
  // BagWt and Lbr% are typed cells of both grids (cols 11 and 33; 5 and 22).
  for (const field of ['bagWt', 'lbrPrc'] as const)
    if (filled(line[field])) (out as Record<string, unknown>)[field] = n(line[field]);
    else if (line.explicit) (out as Record<string, unknown>)[field] = 0;
  if ([line.issueYear, line.issueBook, line.issueNo, line.issueSrno].some(filled)) {
    out.isuRef = {
      yrcd: line.issueYear.trim() || undefined,
      dbcd: line.issueBook.trim() || undefined,
      no: line.issueNo.trim() || undefined,
      srno: filled(line.issueSrno) ? n(line.issueSrno) : undefined,
    };
  }
  return out;
}

/**
 * The typed rows of a grid. Under a row that was removed, and so stands empty, they keep their own numbers: the desktop
 * saves grid column 0 as SR_NO and leaves the empty row out (TR_WH_SALE.cs:13040, :13058; WHS-140).
 */
function numberedLines(lines: VoucherLine[], side: 'issue' | 'receive'): LinePayload[] {
  const typed = lines.flatMap((line, i) => (isActiveLine(line) ? [{ line, rowNo: i + 1 }] : []));
  const gap = typed.some(({ rowNo }, i) => rowNo !== i + 1);
  return typed.map(({ line, rowNo }) => ({
    ...linePayload(line, side),
    ...(gap ? { srNo: rowNo } : {}),
  }));
}

/** B146: the issue cells only the Approval import and the reopen fill (cols 50, 51, 52). */
const CARRIED_CELLS = ['krTouch', 'krWestPct', 'krFine'] as const;

const amount = (value: string): number | undefined => (filled(value) ? n(value) : undefined);

/** `Strings.Format(Val(text), "0.000")` of the kasar boxes (Enter, TR_WH_SALE.cs:16035): "12.3456" shows "12.346". */
export const formatKasar = (text: string): string => {
  const x = Number(/^\s*[+-]?(\d+\.?\d*|\.\d+)/.exec(text)?.[0] ?? 0);
  return round(Number.isFinite(x) ? x : 0, 3).toFixed(3);
};

/** A detail row through the desktop arithmetic, as the panel shows it and the server will store it. */
export function computeDetail(row: DetailRow) {
  return commPassTotalIdtl({
    pcs: n(row.pcs),
    pcsWt: n(row.pcsWt),
    weight: n(row.grossWt),
    tagWt: n(row.tagWt),
    conPct: n(row.conPct),
    krConPct: n(row.krConPct),
    rateType: row.rateType,
    rate: n(row.rate),
    itAmt: n(row.itAmt),
    discPct: n(row.discPct),
    discAmt: n(row.discAmt),
    lbrRate: n(row.lbrRate),
    lbrAmt: n(row.lbrAmt),
    netAmt: n(row.netAmt),
    itType: row.itType,
  });
}

/** The rows of a tagged line are the tag's own, already in the line's figures: they roll nothing into it. */
const showsTagStones = (line: VoucherLine): boolean =>
  !['', 'N'].includes(line.tagNo.trim().toUpperCase()) && !line.detailsTyped;

/** The rows the save will keep: pieces, weight, tag weight or net amount non-zero (:13175-13190). */
export const writtenDetailRows = (rows: DetailRow[]): DetailRow[] =>
  rows.filter((row) => detailRowIsWritten(computeDetail(row)));

/** The roll-up of the rows into the line's OthWt (16), NetWt (17), OthAmt (37) and SlvrFine (28) cells (:7821-7880). */
export function withRollup(line: VoucherLine): VoucherLine {
  const rows = writtenDetailRows(line.details);
  if (!rows.length) return line;
  const up = rollupWholesaleDetails(rows.map(computeDetail), n(line.grossWt));
  const out = { ...line };
  if (up.othWt != null) {
    out.othWt = String(up.othWt);
    out.netWt = String(up.netWt);
  }
  if (up.othAmt != null) out.othAmt = String(up.othAmt);
  if (up.silverFine != null) out.silverFine = String(up.silverFine);
  return out;
}

/**
 * The line after its rows are edited in the panel: typed rows again (the server recomputes and rolls them up,
 * CommPassTotal_Idtl), and, G357, a copied line remembers that its stones were edited (`stonesEdited`).
 */
export function withEditedDetails(line: VoucherLine, details: DetailRow[]): VoucherLine {
  const stonesEdited = line.stonesEdited === true || line.detailsCopied;
  return withRollup({
    ...line,
    details,
    detailsCopied: false,
    detailsTyped: true,
    ...(stonesEdited ? { stonesEdited } : {}),
  });
}

/** The request form of a detail row (the server recomputes with the same kernel). */
export function detailPayload(row: DetailRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of [
    'itCode',
    'dmCode',
    'dmName',
    'dmColor',
    'dmSize',
    'dmOrigin',
    'dmRemark',
    'dmSfNo',
    'rateType',
    'itType',
  ] as const)
    out[field] = row[field].trim();
  for (const field of [
    'pcs',
    'pcsWt',
    'krLessPrc',
    'grossWt',
    'tagWt',
    'conPct',
    'krConPct',
    'rate',
    'itAmt',
    'discPct',
    'discAmt',
    'lbrRate',
    'lbrAmt',
    'netAmt',
  ] as const)
    out[field] = n(row[field]);
  return out;
}

/** A copied detail row as it came, its stored ConWt included (wholesaleDetailRows.ts `copiedDetail`). */
export function copiedDetailPayload(row: DetailRow): Record<string, unknown> {
  return { ...detailPayload(row), conWt: n(row.conWt) };
}

/** The request body for POST/PUT `/wholesale-sales` or `/rate-cut`. */
export function voucherPayload(
  state: VoucherState,
  scope: { coBook: string; coYear?: string; lcCode?: string },
): Record<string, unknown> {
  const h = state.header;
  const text = (value: string) => value.trim() || undefined;
  // Bill No, Employee, Cr Days, the fine kasar and the advance: a body that leaves one out keeps the stored figure, so an
  // emptied box is sent as blank or 0 (TR_WH_SALE.cs:12940-13003; B349).
  const tender = (t: VoucherTender) => ({
    cash: amount(t.cash),
    chq: amount(t.cheque),
    card: amount(t.card),
    advance: n(t.advance),
    kasar: amount(t.kasar),
  });
  return {
    coBook: scope.coBook,
    coYear: scope.coYear || undefined,
    lcCode: scope.lcCode || undefined,
    vchDate: h.vchDate,
    billNo: h.billNo.trim(),
    acCode: h.acCode.trim(),
    acName: text(h.acName),
    mobile: text(h.mobile),
    add1: text(h.add1),
    add2: text(h.add2),
    add3: text(h.add3),
    city: text(h.city),
    empCode: h.empCode.trim(),
    vchDesc: text(h.vchDesc),
    crDays: n(h.crDays),
    itType: h.itType,
    fineRate: amount(h.fineRate),
    convRate: amount(h.convRate),
    convPct: amount(h.convPct),
    settleDrAmt: amount(h.settleDrAmt),
    settleCrAmt: amount(h.settleCrAmt),
    settleDrFine: amount(h.settleDrFine),
    settleCrFine: amount(h.settleCrFine),
    ksrFineDr: n(h.ksrFineDr),
    ksrFineCr: n(h.ksrFineCr),
    lines: numberedLines(state.issued, 'issue'),
    receivedLines: numberedLines(state.received, 'receive'),
    // BANK_AC / CHQ_NO / CARD_AC are one per voucher; the server applies them to both columns.
    pay: {
      ...tender(state.receivedTender),
      bankAc: text(state.bankAc),
      chqNo: text(state.chqNo),
      cardAc: text(state.cardAc),
    },
    receivedPay: tender(state.paymentTender),
  };
}

// ────────────────────────────────────────────────────────────────────────────
// PREVIEW
// ────────────────────────────────────────────────────────────────────────────

const optional = (value: unknown): number | undefined =>
  value == null || value === '' ? undefined : Number(value);

/**
 * The grid-arithmetic input for a payload row — the mapping `computeLine` applies on the server
 * (apps/api rateCut.ts), with the company labour basis standing in for an omitted one (`withLabourBasis`).
 */
export function lineInput(payload: LinePayload, settings: WholesaleSettings): WholesaleLineInput {
  const p = payload as Record<string, unknown>;
  return {
    pcs: optional(p.pcs),
    grossWt: optional(p.grossWt),
    othWt: optional(p.othWt),
    netWt: optional(p.netWt),
    ghtPct: optional(p.ghtPct),
    ghtWt: optional(p.ghtWt),
    touch: optional(p.touch),
    westPct: optional(p.westPct),
    fixWestPct: optional(p.fixWestPct),
    lessWt: optional(p.lessWt),
    hallmarkFine: optional(p.hallmarkFine),
    lessTouch: optional(p.lessTouch),
    fine: optional(p.fine),
    rate: optional(p.rate),
    rateType: p.rateType == null ? undefined : String(p.rateType),
    convRate: optional(p.convRate),
    convPct: optional(p.convPct),
    lbrType: p.lbrType == null ? settings.line.companyLabourType : String(p.lbrType),
    lbrRate: optional(p.lbrRate),
    lbrAmt: optional(p.lbrAmt),
    othAmt: optional(p.othAmt),
    otherRate: optional(p.otherRate),
    otherFine: optional(p.otherFine),
    taxPct: optional(p.taxPct),
    mrp: optional(p.mrp),
    itemAmount: optional(p.itemAmount),
  };
}

export interface GridPreview {
  /** Aligned with the grid's rows; null for a spare (inactive) row. */
  lines: Array<WholesaleLineResult | null>;
  totals: WholesaleGridTotals;
}

export function previewGrid(
  lines: VoucherLine[],
  side: 'issue' | 'receive',
  settings: WholesaleSettings,
): GridPreview {
  const compute = side === 'receive' ? wholesaleReceiveLine : wholesaleIssueLine;
  const results = lines.map((line) => {
    if (!isActiveLine(line)) return null;
    const payload: Record<string, unknown> = { ...linePayload(line, side) };
    // The detail rows roll into the line as the server does: OthWt (col 16), NetWt (17) and OthAmt (37). Copied
    // rows came with the line's own figures and roll nothing (B144).
    const rows =
      side === 'issue' && !line.detailsCopied && !showsTagStones(line)
        ? writtenDetailRows(line.details)
        : [];
    if (rows.length) {
      const up = rollupWholesaleDetails(rows.map(computeDetail), n(line.grossWt));
      if (up.othWt != null) Object.assign(payload, { othWt: up.othWt, netWt: up.netWt });
      if (up.othAmt != null) payload.othAmt = up.othAmt;
    }
    return compute(lineInput(payload as LinePayload, settings), settings.line);
  });
  return {
    lines: results,
    totals: wholesaleGridTotals(results.filter((r): r is WholesaleLineResult => r !== null)),
  };
}

export interface VoucherPreview {
  issued: GridPreview;
  received: GridPreview;
  settlement: SettlementResult;
  band: WholesaleBand;
}

/** The whole voucher as BILL_TOTAL would show it: grid totals, the derived settlement, and the band. */
export function previewVoucher(state: VoucherState, settings: WholesaleSettings): VoucherPreview {
  const issued = previewGrid(state.issued, 'issue', settings);
  const received = previewGrid(state.received, 'receive', settings);
  const h = state.header;
  const settlement = settleMoneyMetal({
    convRate: n(h.convRate),
    convPct: n(h.convPct),
    fineRate: n(h.fineRate),
    drAmt: n(h.settleDrAmt),
    crAmt: n(h.settleCrAmt),
    drFine: n(h.settleDrFine),
    crFine: n(h.settleCrFine),
    ratePar: settings.ratePar,
  });
  const tender = (t: VoucherTender) => ({
    cash: n(t.cash),
    cheque: n(t.cheque),
    card: n(t.card),
    kasar: n(t.kasar),
  });
  const band = wholesaleBand({
    settlement,
    issued: issued.totals,
    received: received.totals,
    receivedTender: tender(state.receivedTender),
    paymentTender: tender(state.paymentTender),
    ksrFineDr: n(h.ksrFineDr),
    ksrFineCr: n(h.ksrFineCr),
  });
  return { issued, received, settlement, band };
}

// ────────────────────────────────────────────────────────────────────────────
// REOPEN (GET /wholesale-sales/:no or /rate-cut/:no)
// ────────────────────────────────────────────────────────────────────────────

export interface SavedVoucher {
  voucherNo: string;
  vchDate?: string;
  billNo?: string;
  acCode?: string;
  acName?: string;
  mobile?: string;
  add1?: string;
  add2?: string;
  add3?: string;
  city?: string;
  empCode?: string;
  vchDesc?: string;
  crDays?: number;
  vchTime?: string;
  hiddenVoucherNo?: string;
  itType?: string;
  fineRate?: number;
  convRate?: number;
  convPct?: number;
  settleDrAmt?: number;
  settleCrAmt?: number;
  settleDrFine?: number;
  settleCrFine?: number;
  ksrFineDr?: number;
  ksrFineCr?: number;
  version?: string;
  pay?: Row;
  receivedPay?: Row;
  lines?: Row[];
  receivedLines?: Row[];
}

/** A saved row back into the grid: every figure explicit, and its saved fine kept until weight or purity moves. */
/** A stored SL_IDTL row back into the panel (DISPLAY_DATA, TR_WH_SALE.cs:12590-12630). */
export function detailFromSaved(row: Row): DetailRow {
  return {
    ...blankDetail(),
    itCode: cell(row.itCode),
    itemName: cell(row.itemName),
    dmCode: cell(row.dmCode),
    dmName: cell(row.dmName),
    dmColor: cell(row.dmColor),
    dmSize: cell(row.dmSize),
    dmOrigin: cell(row.dmOrigin),
    dmRemark: cell(row.dmRemark),
    dmSfNo: cell(row.dmSfNo),
    pcs: cell(row.pcs),
    pcsWt: cell(row.pcsWt),
    krLessPrc: cell(row.krLessPrc),
    grossWt: cell(row.grossWt),
    tagWt: cell(row.tagWt),
    krWt: cell(row.tagWt),
    conPct: cell(row.conPct),
    conWt: cell(row.conWt),
    krConPct: cell(row.krConPct),
    rateType: cell(row.rateType),
    rate: cell(row.rate),
    itAmt: cell(row.itAmt),
    discPct: cell(row.discPct),
    discAmt: cell(row.discAmt),
    lbrRate: cell(row.lbrRate),
    lbrAmt: cell(row.lbrAmt),
    netAmt: cell(row.netAmt),
    itType: cell(row.itType),
  };
}

/** The cells of a reopened row, "0.000" for weights and "0.00" for the rest (NextDm TR_WH_SALE.cs:12443-12541, :12624-12661). */
const savedWeight = (value: unknown): string => savedFigure(cell(value), 3);
const savedMoney = (value: unknown): string => savedFigure(cell(value), 2);

export function lineFromSaved(row: Row, side: 'issue' | 'receive'): VoucherLine {
  const tag = cell(row.tagNo);
  const ref = (row.isuRef ?? {}) as Row;
  const labourType = codeOf(row.lbrType);
  const rateType = codeOf(row.rateType);
  const line: VoucherLine = {
    ...blankLine(),
    tagNo: side === 'issue' && tag.toUpperCase() !== 'N' ? tag : '',
    vchSrno: side === 'issue' && tag && tag.toUpperCase() !== 'N' ? cell(row.vchSrno) : '',
    itCode: cell(row.itCode),
    itemName: cell(row.itemName),
    tblCode: cell(row.tblCode),
    designNo: cell(row.designNo),
    itemSize: cell(row.itemSize),
    hallmarkId: cell(row.hallmarkId),
    hallmarkIdWt: savedWeight(row.hallmarkIdWt),
    karigarName: cell(row.karigarName),
    prCode: cell(row.prCode),
    lotNo: cell(row.lotNo),
    itemLot: cell(row.itemLot),
    pcs: cell(row.pcs),
    grossWt: savedWeight(row.grossWt),
    othWt: savedWeight(row.othWt),
    netWt: savedWeight(row.netWt),
    // RATE_CUT_ISU / RATE_CUT_REC keep the ghat as a weight only (desktop reopen fills col 19, :12478).
    ghtWt: savedWeight(row.ghtWt),
    touch: savedMoney(row.touch),
    westPct: savedMoney(row.westPct),
    lessTouch: savedMoney(row.lessTouch),
    lessWt: savedWeight(row.lessWt),
    fixWestPct: savedMoney(row.fixWestPct),
    itemStyle: cell(row.itemStyle),
    itemColor: cell(row.itemColor),
    designImgId: cell(row.designImgId),
    hallmarkId2: cell(row.hallmarkId2),
    hallmarkId2Wt: savedWeight(row.hallmarkId2Wt),
    hallmarkId3: cell(row.hallmarkId3),
    hallmarkId3Wt: savedWeight(row.hallmarkId3Wt),
    hallmarkId4: cell(row.hallmarkId4),
    hallmarkId4Wt: savedWeight(row.hallmarkId4Wt),
    pickedItCode: cell(row.itCode),
    hallmarkFine: savedWeight(row.hallmarkFine),
    convRate: savedMoney(row.convRate),
    convPct: savedMoney(row.convPct),
    rate: savedMoney(row.rate),
    rateType: RATE_TYPES.has(rateType) ? rateType : '',
    lbrType: LABOUR_TYPES.has(labourType) ? labourType : '',
    lbrTypeFromCompany: false,
    lbrRate: savedMoney(row.lbrRate),
    lbrAmt: savedMoney(row.lbrAmt),
    othAmt: savedMoney(row.othAmt),
    otherRate: savedMoney(row.otherRate),
    otherFine: savedWeight(row.otherFine),
    mrp: savedMoney(row.mrp),
    taxPct: savedMoney(row.taxPct),
    tagCost: savedMoney(row.tagCost),
    tagGrossWt: savedWeight(row.tagGrossWt),
    tagNetWt: savedWeight(row.tagNetWt),
    silverFine: savedMoney(row.silverFine),
    mcxRate: cell(row.mcxRate),
    adjustWt: cell(row.adjustWt),
    issueLcCode: cell(row.issueLcCode),
    issueYear: cell(ref.yrcd),
    issueBook: cell(ref.dbcd),
    issueNo: cell(ref.no),
    issueSrno: cell(ref.srno),
    storedFine: row.fine == null ? '' : String(row.fine),
    explicit: true,
    // DISPLAY_DATA puts every stored SL_IDTL row back into DtIdtl, under its line's col 62 (:12448), and the save
    // writes them back as they are: a tagged line's too, so an edit keeps the stones the voucher was saved with.
    details:
      side === 'issue' ? ((row.details as Row[] | undefined) ?? []).map(detailFromSaved) : [],
    detailsCopied: side === 'issue' && Array.isArray(row.details),
    oldSrNo: side === 'issue' && Number(row.oldSrNo) > 0 ? String(row.oldSrNo) : '',
    krNetWt: side === 'issue' && row.krNetWt != null ? String(row.krNetWt) : '',
    // B146: DISPLAY_DATA puts cols 11, 33 and 50-52 back (:12467, :12515-12520); the save writes them back.
    bagWt: cell(row.bagWt),
    lbrPrc: cell(row.lbrPrc),
    krTouch: side === 'issue' && row.krTouch != null ? String(row.krTouch) : '',
    krWestPct: side === 'issue' && row.krWestPct != null ? String(row.krWestPct) : '',
    krFine: side === 'issue' && row.krFine != null ? String(row.krFine) : '',
  };
  line.storedFineKey = fineKey(line, side);
  // B148: DISPLAY_DATA puts ITM_AMT back in col 32 with col 83 = ITM_RATE (TR_WH_SALE.cs:12506-12508), so the row
  // keeps its stored item amount until its rate (or weight, purity, Mrp) changes: an Mrp-priced row of a company that
  // hides Mrp saved ITM_MRP 0 and keeps ItAmt = the Mrp.
  // A receive row keeps the amount only while it has no rate (core `wholesaleReceiveLine`).
  if (row.amount != null) {
    line.storedItemAmount = String(row.amount);
    line.storedItemAmountKey = itemAmountKey(line, side);
  }
  return line;
}

export function voucherFromSaved(view: SavedVoucher): VoucherState {
  const text = (value: unknown) => cell(value);
  const tender = (pay: Row | undefined): VoucherTender => ({
    cheque: cell(pay?.chq),
    card: cell(pay?.card),
    advance: cell(pay?.advance),
    cash: cell(pay?.cash),
    kasar: cell(pay?.kasar),
  });
  const issued = (view.lines ?? []).map((row) => lineFromSaved(row, 'issue'));
  const received = (view.receivedLines ?? []).map((row) => lineFromSaved(row, 'receive'));
  const header: VoucherHeader = {
    vchDate: toIsoDate(view.vchDate) || todayLocal(),
    billNo: text(view.billNo),
    acCode: text(view.acCode),
    acName: text(view.acName),
    mobile: text(view.mobile),
    add1: text(view.add1),
    add2: text(view.add2),
    add3: text(view.add3),
    city: text(view.city),
    empCode: text(view.empCode),
    vchDesc: text(view.vchDesc),
    crDays: cell(view.crDays),
    itType: view.itType === 'S' ? 'S' : 'G',
    fineRate: cell(view.fineRate),
    convRate: cell(view.convRate),
    convPct: cell(view.convPct),
    // Never saved: the form keeps the one in its box (carryWestPct).
    westPct: '',
    settleDrAmt: cell(view.settleDrAmt),
    settleCrAmt: cell(view.settleCrAmt),
    settleDrFine: cell(view.settleDrFine),
    settleCrFine: cell(view.settleCrFine),
    ksrFineDr: view.ksrFineDr ? formatKasar(String(view.ksrFineDr)) : '',
    ksrFineCr: view.ksrFineCr ? formatKasar(String(view.ksrFineCr)) : '',
  };
  return {
    header,
    settle: settleAnchor(header),
    vchTime: text(view.vchTime),
    // A spare row after the saved ones, as the desktop grid always leaves one.
    issued: [...issued, blankLine()],
    received: [...received, blankLine()],
    receivedTender: tender(view.pay),
    paymentTender: tender(view.receivedPay),
    bankAc: text(view.pay?.bankAc),
    chqNo: text(view.pay?.chqNo),
    cardAc: text(view.pay?.cardAc),
    version: text(view.version),
  };
}

/** Money and fine as the desktop shows them. */
export const money = (x: number): string => round(x, 2).toFixed(2);
export const weight = (x: number): string => round(x, 3).toFixed(3);
