import { dotNetRoundDouble, round } from './money.js';

/**
 * One row of the Purchase Return grid, as the desktop works it out (TR_KR_ISU.CommPassTotal, Lite source
 * TR_KR_ISU.cs:3850-4075, `PURC RETURN` mode). A figure of 0 is the desktop's blank or zero cell.
 *
 * The form does not calculate the whole row again on every change. Hidden columns (35-39, 46, 47) remember the value a
 * visible cell had at the last calculation, and a step runs only when its cell differs from that memory. So a new gross
 * weight changes net, fine and labour, but the item amount stays until the rate is typed (PRT-083).
 */
export interface PurchaseReturnRow {
  pieces: number; // 6
  grossWt: number; // 7
  otherWt: number; // 8
  netWt: number; // 9
  ghatWt: number; // 10
  touch: number; // 11
  westPct: number; // 12
  lessTouch: number; // 13
  lossWt: number; // 14
  fineWt: number; // 15
  rate: number; // 23
  itemAmount: number; // 24
  /** The raw LBR_TYPE: P pieces, N net + ghat, K the same per kg; blank and any other code charge on gross. */
  labourType: string; // 25
  labourRate: number; // 26
  labourAmount: number; // 27
  otherAmount: number; // 28
  netAmount: number; // 29
  /** The item's or the tag's RATE_TYPE: P per piece, 1 per 10 g, K per kg, anything else per gram of fine. */
  rateType: string; // 34
  shadow: PurchaseReturnRowShadow;
}

/** The hidden columns: what each cell held when the row was last calculated. */
export interface PurchaseReturnRowShadow {
  grossWt: number; // 35
  netWt: number; // 36
  touch: number; // 37
  westPct: number; // 38
  rate: number; // 39
  itemAmount: number; // 46
  lossWt: number; // 47
}

export interface PurchaseReturnRowSettings {
  /** ITM_RATE_ROF: the decimals of a rate worked back from a typed ItAmt. */
  itemRateDecimals: number;
  /** LBR_RATE_GEN = 'Y': a typed NetAmt also works the L Rate back. */
  labourRateFromNet: boolean;
}

export const emptyPurchaseReturnShadow = (): PurchaseReturnRowShadow => ({
  grossWt: 0,
  netWt: 0,
  touch: 0,
  westPct: 0,
  rate: 0,
  itemAmount: 0,
  lossWt: 0,
});

/** VB `Format(value, "0.00…")` on a double: 15 significant digits, then half away from zero. */
const format = (value: number, digits: number): number =>
  Number.isFinite(value) ? round(Number(value.toPrecision(15)), digits) : 0;
/** `Format(Math.Round(value, digits), "0.00")`. A division by an empty cell reads back as 0 (`Val("Infinity")`). */
const rounded = (value: number, digits: number): number =>
  Number.isFinite(value) ? format(dotNetRoundDouble(value, digits), 2) : 0;
const code = (value: string): string => value.trim().toUpperCase();

/** ItAmt of a Rate (:3943-3957), whole rupees: per piece, or on fine per gram, per 10 g or per kg. */
export function purchaseReturnItemAmount(
  row: Pick<PurchaseReturnRow, 'rateType' | 'pieces' | 'fineWt' | 'rate'>,
): number {
  switch (code(row.rateType)) {
    case 'P':
      return rounded(row.pieces * row.rate, 0);
    case '1':
      return rounded(row.fineWt * (row.rate / 10), 0);
    case 'K':
      return rounded(row.fineWt * (row.rate / 1000), 0);
    default:
      return rounded(row.fineWt * row.rate, 0);
  }
}

function rateOf(row: PurchaseReturnRow, amount: number, digits: number): number {
  switch (code(row.rateType)) {
    case 'P':
      return rounded(amount / row.pieces, digits);
    case '1':
      return rounded((amount / row.fineWt) * 10, digits);
    case 'K':
      return rounded((amount / row.fineWt) * 1000, digits);
    default:
      return rounded(amount / row.fineWt, digits);
  }
}

/** L Amt of an L Rate (:3962-3977): whole rupees, half to even; LBR_WITH_GHT is not read by this form (PRT-093). */
export function purchaseReturnLabourAmount(
  row: Pick<
    PurchaseReturnRow,
    'labourType' | 'labourRate' | 'pieces' | 'grossWt' | 'netWt' | 'ghatWt'
  >,
): number {
  switch (code(row.labourType)) {
    case 'P':
      return rounded(row.pieces * row.labourRate, 0);
    case 'N':
      return rounded((row.netWt + row.ghatWt) * row.labourRate, 0);
    case 'K':
      return rounded((row.netWt + row.ghatWt) * (row.labourRate / 1000), 0);
    default:
      return rounded(row.grossWt * row.labourRate, 0);
  }
}

function labourRateOf(row: PurchaseReturnRow): number {
  switch (code(row.labourType)) {
    case 'P':
      return rounded(row.labourAmount / row.pieces, 2);
    case 'N':
      return rounded(row.labourAmount / (row.netWt + row.ghatWt), 2);
    case 'K':
      return rounded((row.labourAmount / (row.netWt + row.ghatWt)) * 1000, 2);
    default:
      return rounded(row.labourAmount / row.grossWt, 2);
  }
}

/** Calculate the row after a change. `cell` is the cell being typed (the desktop's `mSG.Col`). */
export function purchaseReturnRowTotal(
  input: PurchaseReturnRow,
  cell: string | null,
  settings: PurchaseReturnRowSettings,
): PurchaseReturnRow {
  const row: PurchaseReturnRow = { ...input, shadow: { ...input.shadow } };
  const sh = row.shadow;
  const purity = row.touch + row.westPct;
  const priced = (): boolean => purity !== 0 && row.netWt !== 0;
  const fineOfPurity = (): number =>
    format(((row.netWt + row.ghatWt) * purity) / 100 - row.lossWt, 3);

  if (row.grossWt !== sh.grossWt) {
    sh.grossWt = row.grossWt;
    row.netWt = format(row.grossWt - row.otherWt, 3);
  }
  if (row.otherWt !== 0 && row.grossWt !== 0) row.netWt = format(row.grossWt - row.otherWt, 3);
  if (row.lessTouch !== 0) row.lossWt = format((row.netWt * row.lessTouch) / 100, 3);
  if (row.lossWt !== sh.lossWt) {
    sh.lossWt = row.lossWt;
    row.fineWt = priced() ? fineOfPurity() : format(row.netWt - row.lossWt, 3);
  }
  if (row.netWt !== sh.netWt) {
    sh.netWt = row.netWt;
    row.fineWt = priced() ? fineOfPurity() : format(row.netWt - row.lossWt, 3);
  }
  if (row.touch !== sh.touch) {
    sh.touch = row.touch;
    if (priced()) row.fineWt = fineOfPurity();
  }
  if (row.westPct !== sh.westPct) {
    sh.westPct = row.westPct;
    if (priced()) row.fineWt = fineOfPurity();
  }
  if (purity === 0) row.fineWt = format(row.netWt + row.ghatWt - row.lossWt, 3);

  if (row.rate !== sh.rate && row.fineWt + row.pieces !== 0) {
    row.itemAmount = purchaseReturnItemAmount(row);
    sh.rate = row.rate;
  }
  if (row.labourRate !== 0) row.labourAmount = purchaseReturnLabourAmount(row);

  if (cell === 'itemAmount' && row.itemAmount !== sh.itemAmount && row.fineWt + row.pieces !== 0) {
    row.rate = rateOf(row, row.itemAmount, settings.itemRateDecimals);
    sh.rate = row.rate;
    sh.itemAmount = row.itemAmount;
  }
  if (cell === 'netAmount') {
    const typed = row.netAmount;
    if (row.labourAmount !== 0) {
      row.labourAmount = Math.max(0, format(typed - row.otherAmount - row.itemAmount, 2));
      if (settings.labourRateFromNet && row.labourAmount !== 0) row.labourRate = labourRateOf(row);
    } else {
      row.itemAmount = format(typed - row.otherAmount, 2);
      if (row.itemAmount !== 0 && row.grossWt + row.pieces !== 0)
        row.rate = rateOf(row, row.itemAmount, 2);
    }
  }
  row.netAmount = format(row.labourAmount + row.otherAmount + row.itemAmount, 2);
  return row;
}
