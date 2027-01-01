import { printed } from '../reports/crystalPage.js';

/**
 * U415: the number format of each field a voucher bill prints, field by field as the .rpt files have it
 * (extraction_output/rpt_formats.json; billFormats.test.ts holds every entry against it). There is no rule for all of
 * them: most amounts have no thousands separator, a few do. The strings are those of `printed`: decimals, `b` a zero
 * prints nothing, `-` a zero prints a dash, `,` groups of three; and `n`, a figure below 0 prints without its minus (the
 * file's NotNegative, U450): a debit balance is `500.00 Dr` there and `-500.00 Dr` where the file keeps the sign.
 */
const GST_BILL = {
  ...{ opAmt: '2n', clAmt: '2bn', srNo: '0', pcs: '0', gwt: '3', nwt: '3', rate: '2', amount: '2' },
  ...{ other: '2-', taxable: '2', stonePcs: '0b', stoneGwt: '2b', stoneRate: '2b', stoneAmt: '2' },
  ...{ sumPcs: '0', sumWt: '3', sumAmt: '2', sumOther: '2', tax: '2-', foot: '2' },
} as const;

const PLAIN_PURCHASE = {
  ...{ srNo: '0,', pcs: '0', wt: '3', touch: '2,', west: '2,', rate: '2,', amount: '2,' },
  ...{ sumPcs: '0', sumWt: '3', sumAmt: '2', foot: '2' },
  ...{ opAmt: '2n', clAmt: '2bn', opGold: '3n', clGold: '3bn' },
} as const;

export const BILL_FORMATS = {
  /** SalesBillA4, SalesBillA4Gst, SalesBillHzGst, PurcBillA4Gst and PrRtnBillGst have the same formats. */
  gstBill: GST_BILL,
  /** The system's own format on SNo and Pcs: 1.00. */
  SalesRtnA4Gst: { ...GST_BILL, srNo: '2,', pcs: '2,' },
  SalesRtnA4: {
    ...{ srNo: '0', pcs: '0,', wt: '3', lbrRate: '2,', amount: '2', received: '2b', foot: '2' },
    ...{ opAmt: '2', clAmt: '2,' },
  },
  SalesBillHz: {
    ...{ srNo: '0', pcs: '0', wt: '3', rate: '2', lbrRate: '2,', oth: '2,', amount: '2' },
    ...{ stonePcs: '0b', stoneGwt: '2b', stoneRate: '2b', stoneAmt: '2b' },
    ...{ foot: '2', opAmt: '2n', clAmt: '2bn' },
  },
  SalesBillVr: {
    ...{ srNo: '0', pcs: '0', wt: '3', rate: '2', lbrRate: '2', oth: '2', amount: '2' },
    ...{ stonePcs: '0b', stoneGwt: '2b', stoneRate: '2b', stoneAmt: '2' },
    ...{ foot: '2', opAmt: '2,', clAmt: '2,' }, // G387: system default, grouped as the View prints it
  },
  /** PurcBillA4 and PrRtnBill. */
  plainPurchase: PLAIN_PURCHASE,
  /** CashBankBill and CashBankBillAc. */
  CashBankBill: { opAmt: '2n', recAmt: '2', clAmt: '2n' },
  RateCutBill: {
    ...{ fine: '3', rate: '2', amount: '2', bal: '2bn', gold: '3bn' },
    ...{ opSilver: '3bn', clSilver: '3b' },
  },
  WhSalesBill: {
    ...{ srNo: '0', pcs: '0,', wt: '3', touch: '2', west: '2,', fine: '3', amount: '2b' },
    ...{ groupGwt: '2,', footFine: '3b', footAmt: '2b', rate: '2' },
    ...{ bal: '2bn', gold: '3bn', opSilver: '3bn', clSilver: '3' },
  },
  /** `total` is the last row, of the whole Issue or Received part. */
  WhSalesBillSumm: { pcs: '0', wt: '3', fine: '3', amount: '2', totalPcs: '2', totalFine: '2' },
  /** OrderBill and OrdVchImg. */
  OrderBill: { labour: '2,', opAmt: '2n', clAmt: '2bn' },
  OrderVch: { opAmt: '2,n', clAmt: '2,n' },
  /** The balances are the file's own 0: the form passes none. */
  OrderCancelVch: { bal: '2n', paid: '2' },
  ContraBill: { amount: '2b' },
  FineJvBill: { fine: '3b' },
  TagCanBill: {
    ...{
      pcs: '0',
      wt: '3',
      rate: '2-',
      amount: '2-',
      oth: '2,', // G387: system default, grouped as the View prints it
      sumPcs: '0',
      sumWt: '3',
      sumAmt: '2',
    },
  },
  TagReNumberVch: {
    ...{ pcs: '0,', gwt: '3', nwt: '3b', amount: '2', sumPcs: '0', sumWt: '3', sumAmt: '2' },
  },
} as const;

export type BillLayout = keyof typeof BILL_FORMATS;

/** A value in one of the formats above. */
export function billFigure(value: unknown, format: string): string {
  const n = Number(value ?? 0) || 0;
  return printed(format.includes('n') ? Math.abs(n) : n, format);
}

/** Prints a value in the format of a field of the layout. */
export function billFigures<L extends BillLayout>(layout: L) {
  const formats = BILL_FORMATS[layout] as Record<string, string>;
  return (field: keyof (typeof BILL_FORMATS)[L] & string, value: unknown): string =>
    billFigure(value, formats[field]!);
}

/** U472: a formula that joins a number to a text writes it with two decimals: `'Tax : ' & TAX_PRC & '%'` is 'Tax : 3.00%'. */
export const percentText = (value: unknown): string => `${(Number(value ?? 0) || 0).toFixed(2)}%`;

const text = (value: unknown): string => String(value ?? '').trim();

/**
 * `@RefNo`: BOOK_SR_NAME & "-" & VCH_NO. G388 (WEB-CHANGE, decided by the Mac, 1 Jan 2027): a book without a series prints
 * the number alone, where the desktop prints nothing (a NULL series) or `-00004` (an empty one).
 */
export const seriesVchNo = (series: unknown, vchNo: unknown): string =>
  text(series) ? `${text(series)}-${String(vchNo ?? '')}` : String(vchNo ?? '');

/** Two address parts as the formulas join them: ' , ' stands between them also where one is empty (U407, U419). */
export const joinedParts = (first: unknown, second: unknown): string =>
  `${text(first)} , ${text(second)}`;

/**
 * U419: the head as the files print it, empty parts and all: CO_ADD1, `@CoAdd2`, `@CoCity` and, on the GST files,
 * `@GstNo`. A company that prints its location's address has it in the same columns already (`documentHeadTx`).
 */
export function headLines(company: any, gst = false): string[] {
  const c = company ?? {};
  return [
    text(c.CO_ADD1),
    joinedParts(c.CO_ADD2, c.CO_ADD3),
    `${text(c.CO_CITY)} Mo : ${text(c.CO_MOBILE)} Ph : ${text(c.CO_PHONE)}`,
    ...(gst ? [`GSTIN : ${text(c.CO_GST_NO)}`] : []),
  ];
}

/** `@AcGstNo` of the GST files behind its caption: the party's number, which may be empty, and its state. */
export const partyGstLine = (party: any): string =>
  `GSTIN : ${text(party?.AC_GSTNO)} State : ${text(party?.AC_STATE)}`;
