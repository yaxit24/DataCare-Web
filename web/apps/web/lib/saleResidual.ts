import {
  round,
  oldMetalRateTypeError,
  oldMetalTouchFromAmount,
  valueOldGoldLine,
  vbVal,
} from '@datacare/core';

/**
 * WP-26 (N243, G255): what the Sales Invoice screen carries beyond its own fields so a reopened voucher saves back
 * unchanged (TR_SALE `DISPLAY_DATA`): the UPI, credit-note and order grids, the member-commission header and the
 * header overrides the reopen used to drop. Kept out of `txn/sales/page.tsx` (size budget).
 */
export interface UpiRow {
  acCode: string;
  acName: string;
  type: string;
  upiId: string;
  amount: string;
}
export interface CreditNoteRow {
  crntNo: string;
  amount: string;
  rest: Record<string, string>;
}
export interface OrderRow {
  ordNo: string;
  ordBook: string;
  amount: string;
  rest: Record<string, string>;
}
export interface SaleResidual {
  memberCommissionAc: string;
  withoutCommissionBill: boolean;
  upiRows: UpiRow[];
  creditNotes: CreditNoteRow[];
  orders: OrderRow[];
}

/** The credit-note help of a bill: its party's open sales returns, the bill's own use not counted. */
export const creditNotePath = (bill: { acCode: string; coBook: string; vchNo: string }): string =>
  `/sales/credit-notes?coBook=${encodeURIComponent(bill.coBook)}&acCode=${encodeURIComponent(bill.acCode)}&vchNo=${encodeURIComponent(bill.vchNo)}`;

/**
 * TR_SALE.cs:6552-6559, :6578-6582: the pick stores the note's key and fills the amount with what is still open. Leaving the
 * box of a row that has its note already keeps the amount.
 */
export const creditNotePicked = (
  note: Record<string, unknown>,
  row: CreditNoteRow,
): CreditNoteRow => ({
  crntNo: s(note.vchNo),
  amount: row.crntNo === s(note.vchNo) && row.amount ? row.amount : amt(note.open),
  rest: {
    crntYear: s(note.year),
    crntBook: s(note.book),
    crntAcCode: s(note.acCode),
    crntHdVchNo: s(note.hdVchNo),
  },
});

export const emptySaleResidual = (): SaleResidual => ({
  memberCommissionAc: '',
  withoutCommissionBill: false,
  upiRows: [],
  creditNotes: [],
  orders: [],
});

const s = (v: unknown) => (v == null ? '' : String(v));
const amt = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
const n = (v: string) => vbVal(v); // Val(cell.Text), B338
export const sumRows = (rows: Array<{ amount: string }>) =>
  Math.round(rows.reduce((t, r) => t + n(r.amount), 0) * 100) / 100;

export function saleResidualFromView(view: any): SaleResidual {
  const rest = (row: Record<string, unknown>, skip: string[]) =>
    Object.fromEntries(
      Object.entries(row)
        .filter(([k]) => !skip.includes(k))
        .map(([k, v]) => [k, s(v)]),
    );
  return {
    memberCommissionAc: s(view.memberCommissionAc),
    withoutCommissionBill: !!view.withoutCommissionBill,
    upiRows: (view.upiRows ?? []).map((r: any) => ({
      acCode: s(r.acCode),
      acName: s(r.acName),
      type: s(r.type),
      upiId: s(r.upiId),
      amount: amt(r.amount),
    })),
    creditNotes: (view.creditNotes ?? []).map((r: any) => ({
      crntNo: s(r.crntNo),
      amount: amt(r.amount),
      rest: rest(r, ['crntNo', 'amount']),
    })),
    orders: (view.orders ?? []).map((r: any) => ({
      ordNo: s(r.ordNo),
      ordBook: s(r.ordBook),
      amount: amt(r.amount),
      rest: rest(r, ['ordNo', 'ordBook', 'amount']),
    })),
  };
}

/**
 * The reopened header override (rate unfix) the save sends back (study gap 1). The tax code is the tax field's
 * (components/SaleTaxField.tsx, B100), no longer a free override box.
 */
export const headerExtraFromView = (view: any): Record<string, string> => ({
  ...(view.rateUnfix ? { rateUnfix: 'Y' } : {}),
});

/** Request fields; grids with rows only, so a voucher without them keeps the legacy single figures. */
export function saleResidualBody(r: SaleResidual) {
  return Object.fromEntries(Object.entries(residualFields(r)).filter(([, v]) => v !== undefined));
}
function residualFields(r: SaleResidual) {
  const upi = r.upiRows.filter((u) => u.acCode.trim() !== '' && n(u.amount) !== 0);
  return {
    memberCommissionAc: r.memberCommissionAc || undefined,
    withoutCommissionBill: r.withoutCommissionBill || undefined,
    upiRows: r.upiRows.length ? upi.map((u) => ({ ...u, amount: n(u.amount) })) : undefined,
    upiAmt: r.upiRows.length ? sumRows(upi) : undefined,
    creditNotes: r.creditNotes.length
      ? r.creditNotes
          .filter((c) => n(c.amount) !== 0) // TR_SALE.cs:15715
          .map((c) => ({ ...c.rest, crntNo: c.crntNo, amount: n(c.amount) }))
      : undefined,
    currentAdjustmentAmount: r.creditNotes.length ? sumRows(r.creditNotes) : undefined,
    orders: r.orders.length
      ? r.orders
          .filter((o) => n(o.amount) !== 0) // TR_SALE.cs:15519
          .map((o) => ({
            ...o.rest,
            ordNo: o.ordNo,
            ordBook: o.ordBook || undefined,
            amount: n(o.amount),
          }))
      : undefined,
  };
}

/** TR_SALE.cs:7324-7326: the same book and order number on another row. */
export const duplicateOrderMessage = (rows: OrderRow[], index: number): string | null =>
  rows.some(
    (r, i) =>
      i !== index &&
      r.ordNo.trim() !== '' &&
      r.ordNo.trim() === rows[index]?.ordNo.trim() &&
      r.ordBook === rows[index]?.ordBook,
  )
    ? 'Duplicate Order No'
    : null;

/** The open order a typed number names: in the row's own book, or the only open order of that number. */
export function pendingOrderOf<T extends { ordNo: string; ordBook: string }>(
  orders: readonly T[],
  typed: string,
  book: string,
): T | undefined {
  const no = typed.trim();
  if (!no) return undefined;
  const same = orders.filter(
    (o) =>
      (!book || o.ordBook === book) &&
      (o.ordNo === no || (/^\d+$/.test(no) && Number(o.ordNo) === Number(no))),
  );
  return same.length === 1 ? same[0] : undefined;
}

/**
 * TR_SALE.cs:6965-6993: a UpiType is known when a saved bill or another row of this one has it. A blank one always is:
 * the loop over the grid (:6975-6981) reaches the row itself, whose cell is still blank, so Enter moves on (U317).
 */
export const upiTypeKnown = (
  rows: readonly UpiRow[],
  index: number,
  used: readonly string[],
): boolean => {
  if (!(rows[index]?.type ?? '').trim()) return true;
  const same = (type: string) =>
    type.trim().toUpperCase() === (rows[index]?.type ?? '').trim().toUpperCase();
  return used.some(same) || rows.some((r, i) => i !== index && same(r.type));
};

/** Os Amt on the screen, as the save stores it (TR_SALE.cs:19155; the cash party's 0 of :19125-19138). */
export function saleOutstanding(
  bill: {
    total: number;
    paid: number;
    scheme: number;
    kasar: number;
    orderAdvance: number;
    creditNote: number;
    cashPaid: number;
  },
  cashPartyOldMetalAbove: boolean,
): number {
  if (cashPartyOldMetalAbove) return 0;
  const left = bill.total - bill.paid - bill.scheme - bill.kasar - bill.orderAdvance;
  return round(left - bill.creditNote + bill.cashPaid, 2);
}

/** TR_SALE.cs:7667-7669 on the old-metal rate type cell. */
export const oldMetalRateTypeMessage = (value: string) => oldMetalRateTypeError(value);

/**
 * TR_SALE.cs:7965-7993 after an old-metal amount or rate cell: a typed amount with no rate gives the rate, and on a
 * net-wise `OG`/`OS` row the touch is back-calculated from today's rate (two decimals).
 */
export function applyOldMetalAmount<
  T extends {
    itCode: string;
    rateType: string;
    netWt: string;
    touch: string;
    rate: string;
    amount?: string;
  },
>(row: T, today: { gold: number; silver: number }): T {
  const v = valueOldGoldLine({
    netWt: n(row.netWt),
    touch: n(row.touch),
    rate: n(row.rate),
    amount: n(row.amount ?? ''),
    rateType: row.rateType || undefined,
  });
  const touch = oldMetalTouchFromAmount({
    itCode: row.itCode,
    rateType: row.rateType,
    netWt: n(row.netWt),
    amount: v.amount,
    todayGoldRate: today.gold,
    todaySilverRate: today.silver,
  });
  return {
    ...row,
    rate: v.rate ? String(v.rate) : row.rate,
    ...(touch ? { touch: String(touch.touch) } : {}),
  };
}

/** One reopened sale line as the screen's grid row (moved from txn/sales/page.tsx, size budget). */
export function saleLineFromView(line: any): Record<string, unknown> {
  const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
  // Stored figures the writer would otherwise re-derive go back as stored, zero included (lossless reopen).
  const raw = (v: unknown) => (v == null ? '' : String(v));
  return {
    stones: line.stones,
    itCode: String(line.itCode ?? ''),
    tagNo: String(line.tagNo ?? ''),
    vchSrno: Number(line.vchSrno ?? 0) || undefined,
    pcs: str(line.pcs),
    grossWt: str(line.grossWt),
    netWt: str(line.netWt),
    touch: str(line.touch),
    rate: str(line.rate),
    // Reopen restores LBR_RATE, column 83 and ITM_AMT (PR #241), and ITM_FINE, so an unchanged save is identical
    // (TR_SALE.cs:21091-21096, :14365-14412).
    // Column 26 whatever the basis (B114, B36): LBR_TYPE goes back as column 25, a rate-less amount as column 27.
    making: line.labourType !== 'fixed' && Number(line.labourRate) ? str(line.labourRate) : '',
    lbrType: String(line.labourBasis ?? ''),
    // The stored (or approval's) column 25 is the row's own, blank included (TR_SALE.cs:15425, :20249).
    lbrTypeFromCompany: false,
    lbrAmt:
      line.labourType === 'fixed' || (!Number(line.labourRate) && Number(line.labourAmount))
        ? str(line.labourFixed ?? line.labourAmount)
        : '',
    lbrPctApplied: str(line.labourPct),
    // U209: a row with its own Tax% reopens with cells 35-37 as stored and 93 'Y' (TR_SALE.cs:14578-14580, :14625);
    // its LbrAmt is the stored one, not rate x basis (lib/saleLineTotals.ts).
    ...(Number(line.taxPct)
      ? {
          taxPct: str(line.taxPct),
          totHeld: raw(line.totAmount),
          netHeld: raw(line.netAmount),
          taxApplied: true,
          totalsAt: '',
          ...(Number(line.labourAmount)
            ? { lbrHeld: true, lbrAmt: String(line.labourAmount) }
            : {}),
        }
      : {}),
    metalAmount: raw(line.metalAmount),
    fineWt: raw(line.fineWt),
    designNo: String(line.designNo ?? ''),
    itmSize: String(line.itmSize ?? ''),
    lessWt: str(line.lessWt),
    lbrPct: str(line.labourPct),
    othAmt: str(line.otherAmount),
    // Counter, HuId, West%, GhtWt and Mrp come back too (TR_SALE.cs:14375-14430), shown or hidden: a cell left out here
    // would be saved empty by the next save (C10).
    tblCode: String(line.tblCode ?? ''),
    huid: String(line.huid ?? ''),
    westPct: str(line.westPct),
    ghtWt: str(line.ghtWt),
    mrp: str(line.mrp),
    metal: String(line.metal ?? ''),
    bagWt: str(line.bagWt),
    tagGrossWt: str(line.tagGrossWt),
    tagNetWt: str(line.tagNetWt),
    ghtPct: str(line.ghtPct),
    style: String(line.style ?? ''),
    itemLot: String(line.itemLot ?? ''),
    remark: String(line.remark ?? ''),
    discountPct: str(line.discountPct),
    discountAmount: str(line.discountAmount),
    ghatAmount: str(line.ghatAmount),
    rateWith: String(line.rateWith ?? ''),
    rateType: String(line.rateType ?? ''),
    tagCost: str(line.tagCost),
    karigarNetWt: raw(line.karigarNetWt),
    karigarTouch: raw(line.karigarTouch),
    karigarWestPct: raw(line.karigarWestPct),
    karigarFine: raw(line.karigarFine),
    karigarName: String(line.karigarName ?? ''),
    employeeCode: String(line.employeeCode ?? ''),
    prCode: String(line.prCode ?? ''),
    orderTagStockAdd: String(line.orderTagStockAdd ?? ''),
    designImageId: String(line.designImageId ?? ''),
    hallmarkId2: String(line.hallmarkId2 ?? ''),
    hallmarkId3: String(line.hallmarkId3 ?? ''),
    hallmarkId4: String(line.hallmarkId4 ?? ''),
    hallmarkIdWt: str(line.hallmarkIdWt),
    hallmarkId2Wt: str(line.hallmarkId2Wt),
    hallmarkId3Wt: str(line.hallmarkId3Wt),
    hallmarkId4Wt: str(line.hallmarkId4Wt),
    labourType: line.labourType,
    labourRate: Number(line.labourRate ?? 0) || undefined,
    labourFixed: Number(line.labourFixed ?? 0) || undefined,
    ordNo: String(line.ordNo ?? '') || undefined,
    ordYrcd: String(line.ordYrcd ?? '') || undefined,
    ordDbcd: String(line.ordDbcd ?? '') || undefined,
    ordSrno: Number(line.ordSrno ?? 0) || undefined,
    isuNo: String(line.isuNo ?? '') || undefined,
    isuYrcd: String(line.isuYrcd ?? '') || undefined,
    isuDbcd: String(line.isuDbcd ?? '') || undefined,
    isuSrno: Number(line.isuSrno ?? 0) || undefined,
  };
}

/** A reopened stored figure goes back as typed (zero included); a blank cell lets the writer derive it. */
export const cell = (v: string | undefined): number | undefined =>
  v == null || String(v).trim() === '' ? undefined : Number(v);

const FINE_INPUTS = new Set(['grossWt', 'lessWt', 'netWt', 'touch', 'westPct', 'ghtWt', 'ghtPct']);
/** A weight or touch edit drops the reopened ITM_FINE, as column 13 is recomputed on the desktop (TR_SALE.cs CommPassTotal). */
export function keepFine<T extends { fineWt?: string }>(row: T, key: unknown): T {
  return FINE_INPUTS.has(String(key)) ? { ...row, fineWt: '' } : row;
}
