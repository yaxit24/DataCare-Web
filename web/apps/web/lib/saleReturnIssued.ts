import {
  formatCell,
  round,
  roundHalfEven,
  saleItemAmountWhole,
  saleLiteMrpRow,
  saleReturnIssuedAmountBasis,
  saleReturnLabourAmount,
  saleReturnLabourRateFor,
  saleReturnSettlement,
  salesReturnRoundingPolicy,
  type RoundingPolicy,
  type SaleReturnSettlement,
} from '@datacare/core';
import { returnStonesForSave, returnStoneTotals } from './saleReturnStones';
import type { SaleStone } from './saleStones';

/** The question of Ctrl+D in both grids (TR_SALE_RTN.cs:3837-3840, :7988-7989), in the desktop's words. */
export const ROW_REMOVE_QUESTION = 'This Row Record will Removed permantley ?';

/**
 * G202: the Sales Return's top grid, the items handed out on the same voucher (TR_SALE_RTN MSG: TagNo, ItCode, ItName,
 * Design, Size, HmId, Pcs, GrWt, OthWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt). The writer saves each row
 * to SL_DETL with ENTRY_TYPE 'C' and nets the grid against the items taken back (BILL_TOTAL). The preview below is the
 * same arithmetic the writer runs, from the shared core functions.
 */
export interface IssuedLine {
  tagNo: string;
  /** The tag instance a picked tag came from (BAR_DETL VCH_SRNO), so the save reserves exactly that piece. */
  vchSrno: string;
  itCode: string;
  itName: string;
  designNo: string;
  itmSize: string;
  huid: string;
  pcs: string;
  grossWt: string;
  otherWt: string;
  netWt: string;
  ghtWt: string;
  touch: string;
  westPct: string;
  rate: string;
  /** ItAmt typed by the operator; blank = rate x weight. */
  metalAmount: string;
  labourCode: string;
  labourRate: string;
  /** LbrAmt typed by the operator; blank = rate x the LType basis. */
  labourAmount: string;
  /** The labour keeps its paise: a typed NetAmt gave it, or the row is stored so (SRT-130). */
  exactLabour?: boolean;
  otherAmount: string;
  mrp: string;
  /** Hidden tag columns a picked tag carries (counter, karigar, product, types, cost). */
  extra: Record<string, unknown>;
  /** The row's stones (MSG_IDTL, saved to SL_IDTL). */
  stones: SaleStone[];
  /** A reopened row's stored input (GET /sales-returns/:vchNo `issuedLines`); the grid's cells overlay it on save. */
  saved?: Record<string, unknown>;
}

export const blankIssuedLine = (labourCode = ''): IssuedLine => ({
  tagNo: '',
  vchSrno: '',
  itCode: '',
  itName: '',
  designNo: '',
  itmSize: '',
  huid: '',
  pcs: '1',
  grossWt: '',
  otherWt: '',
  netWt: '',
  ghtWt: '',
  touch: '',
  westPct: '',
  rate: '',
  metalAmount: '',
  labourCode,
  labourRate: '',
  labourAmount: '',
  otherAmount: '',
  mrp: '',
  extra: {},
  stones: [],
});

const num = (value: unknown): number => Number(value || 0) || 0;
const txt = (value: unknown): string => (value == null ? '' : String(value).trim());
const w3 = (value: number): string => (value ? String(round(value, 3)) : '');

/**
 * One cell edit, as CommPassTotal reacts to it (TR_SALE_RTN.cs:6668-6698, :6829-6869, :7060-7144): GrWt or OthWt
 * gives NetWt = GrWt - OthWt; a weight or rate edit drops a typed ItAmt; a typed ItAmt or LbrAmt stays as typed (the
 * rate is derived from it in the preview); an edit of the labour inputs drops a typed LbrAmt; an MRP clears the rate and
 * labour (the line is its MRP). A typed ItAmt gives back the ItRate (:6751-6795).
 */
export function editIssuedLine(
  line: IssuedLine,
  key: keyof IssuedLine,
  value: string,
  amountType = 'N',
): IssuedLine {
  const next: IssuedLine = { ...line, [key]: value };
  if (key === 'grossWt' || key === 'otherWt') {
    const gross = num(key === 'grossWt' ? value : line.grossWt);
    const other = num(key === 'otherWt' ? value : line.otherWt);
    next.netWt = w3(gross - other);
  }
  if (['grossWt', 'otherWt', 'netWt', 'ghtWt', 'pcs', 'rate'].includes(key)) next.metalAmount = '';
  if (['grossWt', 'otherWt', 'netWt', 'ghtWt', 'pcs', 'labourCode', 'labourRate'].includes(key)) {
    next.labourAmount = '';
    next.exactLabour = false;
  }
  // A typed LbrAmt gives its rate back (:7104-7144), so the rate is derived again.
  if (key === 'labourAmount') {
    next.labourRate = '';
    next.exactLabour = false;
  }
  if (key === 'metalAmount') next.rate = issuedRateFor(next, amountType) ?? next.rate;
  if (key === 'mrp' && num(value) !== 0) {
    next.rate = '';
    next.metalAmount = '';
    next.labourRate = '';
    next.labourAmount = '';
    next.otherAmount = '';
  }
  return next;
}

/**
 * SRT-130: a typed NetAmt is the price asked for, and the labour takes the difference: LbrAmt = NetAmt - OthAmt - ItAmt,
 * then its LbrRate when the row had one (CommPassTotal, column 24, TR_SALE_RTN.cs:6982-7090). A row with an MRP keeps the
 * MRP as its net, and a difference below 0 is no labour. Two points differ, so that the row reopens as it was saved: a
 * row left without labour has no rate either, and a K rate is per kg. The desktop keeps the typed LbrAmt too, but works
 * LBR_RATE with / 1000 (:7051; :5024 the same) where :4936 and TR_SALE.cs:11043 have x 1000, so it stores 0, or a tiny
 * figure when labour rates keep decimals; a later pass over the row then works LbrAmt from that figure (:6862).
 */
export function typeIssuedNet(line: IssuedLine, shown: IssuedPreview, typed: string): IssuedLine {
  const net = round(num(typed), 2);
  if (num(line.mrp) !== 0 || typed.trim() === '' || net === shown.net) return line;
  const labour = round(net - num(line.otherAmount) - shown.metal, 2);
  if (labour <= 0) return { ...line, labourAmount: '0', labourRate: '0', exactLabour: false };
  return {
    ...line,
    labourAmount: String(labour),
    labourRate: shown.labourRate === 0 ? '0' : '',
    exactLabour: true,
  };
}

/**
 * The ItRate a typed ItAmt gives back, whole rupees (:6751-6795): by pieces for P, else over the weight (gross when
 * SL_AMT_TYPE is G) with ghat, x 10 for a rate per 10 g and x 1000 per kg. The per-gram branch adds the ghat weight to
 * the quotient, as the desktop's expression does. `undefined` when there is nothing to divide by.
 */
function issuedRateFor(line: IssuedLine, amountType: string): string | undefined {
  const amount = num(line.metalAmount);
  if (amount === 0) return undefined;
  const weight = num(amountType === 'G' ? line.grossWt : line.netWt);
  const ghat = num(line.ghtWt);
  const over = (quantity: number, factor: number, extra = 0) =>
    quantity === 0 ? undefined : String(roundHalfEven((amount / quantity) * factor + extra, 0));
  switch (txt(line.extra.rateType ?? line.saved?.rateType)) {
    case 'P':
      return over(num(line.pcs), 1);
    case '1':
      return over(weight + ghat, 10);
    case 'K':
      return over(weight + ghat, 1000);
    default:
      return over(weight, 1, ghat);
  }
}

/** The stones of the row put in it: OthWt and NetWt, and OthAmt, when their sums are not 0 (:5700-5717). */
export function applyIssuedStones(line: IssuedLine, stones: SaleStone[]): IssuedLine {
  const totals = returnStoneTotals(stones, line.grossWt);
  let next: IssuedLine = { ...line, stones };
  if (totals.otherWt !== undefined)
    next = editIssuedLine(next, 'otherWt', String(formatCell(totals.otherWt, 3)));
  if (totals.otherAmount !== undefined) next = { ...next, otherAmount: String(totals.otherAmount) };
  return next;
}

/** A picked stock tag fills the row from BAR_DETL (TR_SALE_RTN.cs:8861-9097). */
export function issuedLineFromTag(
  line: IssuedLine,
  tag: Record<string, unknown>,
  companyLabourCode: string,
): IssuedLine {
  const value = (key: string) => {
    const v = tag[key];
    return v == null || v === '' || Number(v) === 0 ? '' : String(v);
  };
  return {
    ...line,
    tagNo: txt(tag.code ?? tag.TAG_NO),
    vchSrno: txt(tag.VCH_SRNO),
    itCode: txt(tag.IT_CODE) || line.itCode,
    itName: txt(tag.IT_NAME),
    designNo: txt(tag.DESIGN_NO),
    itmSize: txt(tag.ITM_SIZE),
    huid: txt(tag.HM_ID),
    pcs: value('ITM_PCS') || '1',
    grossWt: value('ITM_GWT'),
    otherWt: value('ITM_OTH_WT'),
    netWt: value('ITM_NWT'),
    ghtWt: value('ITM_GHT_WT'),
    touch: value('ITM_TOUCH'),
    westPct: value('ITM_WEST_PRC'),
    rate: value('ITM_RATE'),
    metalAmount: '',
    labourCode: txt(tag.LBR_TYPE) || companyLabourCode,
    labourRate: value('LBR_RATE'),
    labourAmount: '',
    otherAmount: value('OTH_AMT'),
    mrp: value('ITM_MRP'),
    stones: [],
    extra: {
      tblCode: txt(tag.TBL_CODE) || undefined,
      karigarName: txt(tag.KR_NAME) || undefined,
      prCode: txt(tag.PR_CODE) || undefined,
      rateType: txt(tag.RATE_TYPE) || undefined,
      itType: txt(tag.IT_TYPE) || undefined,
      designImageId: txt(tag.DESIGN_IMG_ID) || undefined,
    },
  };
}

/**
 * SRT-131: the picked tag's MRP on a company that hides the Mrp column (COL_MAST 'SALES'), as the Enter walk leaves it:
 * the MRP is the row's labour amount without a rate, and ItRate, ItAmt, OthAmt and Mrp are blank
 * (TR_SALE_RTN.cs:6951-6991, :6061-6090). The API saves the same row (walkIssuedMrpTx).
 */
export function walkIssuedMrp(line: IssuedLine, hidden: ReadonlySet<string>): IssuedLine {
  const walked = line.tagNo.trim()
    ? saleLiteMrpRow(hidden, {
        mrp: num(line.mrp),
        taxPct: 0,
        discountPct: 0,
        discountAmount: 0,
      })
    : null;
  if (!walked) return line;
  return {
    ...line,
    mrp: '',
    rate: '',
    metalAmount: '',
    otherAmount: '',
    // The 0 keeps the rate at 0: the desktop gives a rate back only to a row that had one (:7026).
    labourRate: '0',
    labourAmount: String(walked.labourAmount),
    // G505: still an Mrp line for the rate question, though the walk blanked the Mrp cell.
    extra: { ...line.extra, mrpTag: line.tagNo },
  };
}

export interface IssuedPreview {
  metal: number;
  labour: number;
  labourRate: number;
  net: number;
}

/**
 * The row's amounts (CommPassTotal): ItAmt = round(((G ? gross : net) + ghat) x rate, 0) by RATE_TYPE (:6799-6825), or
 * the typed ItAmt; LbrAmt = round(LType basis x LbrRate, 0) (:6922-6960), or the typed LbrAmt with its rate given back
 * (:7104-7144); NetAmt = ItAmt + LbrAmt + OthAmt, or the MRP (:7029-7036, IL_1ad3).
 */
export function issuedLinePreview(
  line: IssuedLine,
  policy: RoundingPolicy,
  amountType: string,
  labourWithGhat: boolean,
): IssuedPreview {
  const mrp = num(line.mrp);
  if (mrp !== 0) return { metal: 0, labour: 0, labourRate: 0, net: round(mrp, 2) };
  const weights = {
    pcs: num(line.pcs),
    grossWt: num(line.grossWt),
    netWt: num(line.netWt),
    ghtWt: num(line.ghtWt),
  };
  const rate = num(line.rate);
  const basis = saleReturnIssuedAmountBasis(weights, amountType, line.extra.rateType);
  const metal = line.metalAmount.trim()
    ? round(num(line.metalAmount), 2)
    : basis.quantity > 0 && rate
      ? saleItemAmountWhole(basis, rate)
      : 0;
  const returnPolicy = salesReturnRoundingPolicy(policy);
  const typedLabour = line.labourAmount.trim() !== '';
  const labour = typedLabour
    ? line.exactLabour
      ? round(num(line.labourAmount), 2)
      : returnPolicy.roundLabourAmount(num(line.labourAmount))
    : saleReturnLabourAmount(line.labourCode, weights, num(line.labourRate), labourWithGhat);
  // A reopened row holds both its stored rate and amount; a typed amount alone gives the rate back.
  const labourRate =
    typedLabour && line.labourRate.trim() === ''
      ? saleReturnLabourRateFor(line.labourCode, weights, labour, labourWithGhat, returnPolicy)
      : num(line.labourRate);
  return { metal, labour, labourRate, net: round(metal + labour + num(line.otherAmount), 2) };
}

/** The desktop's save test for a row (TR_SALE_RTN.cs:14789): an item with an MRP, or a weight or other amount. */
export const issuedLineCounts = (line: IssuedLine): boolean =>
  (line.itCode.trim() !== '' && num(line.mrp) !== 0) ||
  num(line.netWt) + num(line.otherAmount) !== 0;

/** The request line for `issuedLines` (POST/PUT /sales-returns). */
export function issuedLinePayload(
  line: IssuedLine,
  preview: IssuedPreview,
): Record<string, unknown> {
  const saved = line.saved;
  const optional = (value: string) => (value.trim() === '' ? undefined : num(value));
  // The derived columns are the grid's (amount, labour) or the writer's (fine, karigar weight and fine): a reopened
  // row keeps every other stored input (its serials, tag cost, karigar touch, counter, types).
  const kept = Object.fromEntries(
    Object.entries(saved ?? {}).filter(
      ([key]) =>
        ![
          'metalAmount',
          'fineWt',
          'labourType',
          'labourRate',
          'labourFixed',
          'labourPct',
          'karigarNetWt',
          'karigarFine',
        ].includes(key),
    ),
  );
  const cleaned: Record<string, unknown> = Object.fromEntries(
    Object.entries({
      ...kept,
      ...line.extra,
      itCode: line.itCode.trim(),
      tagNo: line.tagNo.trim() || undefined,
      vchSrno: optional(line.vchSrno),
      remark: line.itName.trim() || undefined,
      designNo: line.designNo.trim() || undefined,
      itmSize: line.itmSize.trim() || undefined,
      huid: line.huid.trim() || undefined,
      pcs: num(line.pcs),
      grossWt: num(line.grossWt),
      otherWt: num(line.otherWt),
      netWt: num(line.netWt),
      ghtWt: optional(line.ghtWt),
      touch: optional(line.touch),
      westPct: optional(line.westPct),
      rate: num(line.rate),
      metalAmount: line.metalAmount.trim() ? num(line.metalAmount) : undefined,
      // A blank LType prices by the switch's default branch, gross weight (:6936), which is 'G'.
      labourType:
        line.labourCode.trim() ||
        (line.labourRate.trim() !== '' || line.labourAmount.trim() !== '' ? 'G' : undefined),
      labourRate: preview.labourRate,
      labourFixed: line.labourAmount.trim() ? preview.labour : undefined,
      otherAmount: num(line.otherAmount),
      mrp: optional(line.mrp),
    }).filter(([, value]) => value !== undefined),
  );
  return { ...cleaned, stones: returnStonesForSave(line.stones) };
}

/** A reopened item given (GET /sales-returns/:vchNo `issuedLines`) back into the grid; the rest rides in `saved`. */
export function issuedLineFromSaved(saved: Record<string, unknown>): IssuedLine {
  const cell = (value: unknown) => (value == null || Number(value) === 0 ? '' : String(value));
  return {
    ...blankIssuedLine(txt(saved.labourType)),
    tagNo: txt(saved.tagNo),
    vchSrno: cell(saved.vchSrno),
    itCode: txt(saved.itCode),
    itName: txt(saved.remark),
    designNo: txt(saved.designNo),
    itmSize: txt(saved.itmSize),
    huid: txt(saved.huid),
    pcs: saved.pcs == null ? '1' : String(saved.pcs),
    grossWt: cell(saved.grossWt),
    otherWt: cell(saved.otherWt),
    netWt: cell(saved.netWt),
    ghtWt: cell(saved.ghtWt),
    touch: cell(saved.touch),
    westPct: cell(saved.westPct),
    rate: cell(saved.rate),
    // DISPLAY_DATA reloads the stored amounts into the grid: they stand until a cell that prices them is edited.
    metalAmount: cell(saved.metalAmount),
    labourCode: ['G', 'N', 'K', 'P'].includes(txt(saved.labourType)) ? txt(saved.labourType) : '',
    // An amount stored without a rate (SRT-131) reopens at rate 0, so an unchanged save keeps LBR_RATE 0.
    labourRate: cell(saved.labourRate) || (cell(saved.labourFixed) ? '0' : ''),
    labourAmount: cell(saved.labourFixed),
    exactLabour: true,
    otherAmount: cell(saved.otherAmount),
    mrp: cell(saved.mrp),
    extra: {},
    stones: (saved.stones as SaleStone[] | undefined) ?? [],
    saved,
  };
}

/** BILL_TOTAL for the screen: the same function the writer posts (core saleReturnSettlement). */
export function settlementPreview(
  input: {
    issuedNet: number;
    returnedNet: number;
    taxRatePct: number;
    interState: boolean;
    taxAmount?: number;
  },
  policy: RoundingPolicy,
): SaleReturnSettlement {
  return saleReturnSettlement(
    {
      issuedLineNet: input.issuedNet,
      returnedLineNet: input.returnedNet,
      taxRatePct: input.taxRatePct,
      interState: input.interState,
      taxAmount: input.taxAmount,
    },
    salesReturnRoundingPolicy(policy),
  );
}
