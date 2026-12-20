import { Decimal as DecimalJs } from 'decimal.js';
import { round } from './money.js';

/**
 * Hallmark Sale editor ↔ voucher mapping (N40 / G45).
 *
 * A hallmark sale is an `SL_DATA` sale. `PUT /sales/:vchNo` rebuilds the voucher's complete write set
 * from the request, so whatever the editor does not send is lost. The screen used to restore about 13 of
 * the 60-odd line fields `GET /sales/:vchNo` returns, and none of the header fields it does not display.
 * An unchanged save therefore blanked HUID 2–4 and their weights, order and issue references,
 * descriptors and line discounts. It also moved the voucher to today's date, because an omitted `vchDate`
 * means "today".
 *
 * Rule: a loaded voucher is sent back AS LOADED, and only what the operator changed is overlaid.
 *  - Every field the view returns is passed through, including the ones this screen does not display.
 *  - A changed field takes the editor's value; a field cleared to blank is omitted, so the server applies
 *    its default.
 *  - `fineWt` and `metalAmount` are server derivations that the writer also accepts as overrides
 *    (sales.ts `lineFine`, `computeLine`). If an input they depend on changes, the loaded value is dropped
 *    so the server derives it again, unless the operator typed a new value into that cell.
 * A new voucher is built from the editor alone, exactly as before.
 */

export interface HallmarkLine {
  itCode: string;
  tagNo: string;
  /** The tag instance (BAR_DETL.VCH_SRNO) a picked or imported tag carries; the writer matches the approval by it. */
  vchSrno: string;
  huid: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  making: string;
  lessWt: string;
  ghtPct: string;
  ghtWt: string;
  westPct: string;
  fineWt: string;
  rateWith: string;
  rateType: string;
  metalAmount: string;
  labourType: string;
  labourPct: string;
  labourFixed: string;
  otherAmount: string;
  discountPct: string;
  ghatAmount: string;
  mrp: string;
  designNo: string;
  itmSize: string;
  style: string;
  itemLot: string;
  bagWt: string;
  remark: string;
  tblCode: string;
  tagGrossWt: string;
  tagNetWt: string;
  tagCost: string;
  karigarName: string;
  karigarNetWt: string;
  karigarTouch: string;
  karigarWestPct: string;
  karigarFine: string;
  employeeCode: string;
  prCode: string;
  ordNo: string;
  ordYrcd: string;
  ordDbcd: string;
  ordSrno: string;
  isuNo: string;
  isuYrcd: string;
  isuDbcd: string;
  isuSrno: string;
  designImageId: string;
  orderTagStockAdd: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  /** SL_DETL.HM_AMT, the line's HmAmt cell (TR_SALE_HM grid column 32); the header HM_AMT is their rounded sum. */
  hallmarkCharge: string;
  /** The line as the server returned it and as the editor first showed it. Absent on a new line. */
  loaded?: { view: Record<string, unknown>; editor: HallmarkLineFields };
}

export type HallmarkLineFields = Omit<HallmarkLine, 'loaded'>;
type FieldKey = keyof HallmarkLineFields;

/**
 * P7: fields deliberately NOT exposed on this grid, having been checked against the writer.
 *
 * Five have NO COLUMN IN SL_DETL at all despite the interface carrying a column comment
 * (ITM_MARGIN, TAG_LBR_PRC, TAG_LBR_RATE, TAG_LBR_AMT, TAG_OTH_AMT) — verified against
 * information_schema. Four more are declared on the contract but never read by the writer
 * (otherWt, itType, tagType, dataTransfer). Three are internal serials the server assigns
 * (tagSrNo, oldSrNo). chSrno is carried, not shown: an imported approval line needs it (G16). `margin` is additionally server-derived on purpose: sales.ts:1866
 * notes a client-supplied cost would let the margin be manipulated.
 *
 * Exposing any of them would give the operator a cell that silently discards what they type, which is
 * worse than not showing the column — and it would inflate the depth metric with dead surface.
 * fineWt, metalAmount and labourFixed ARE exposed, because the writer honours each as an override.
 */
/**
 * Numeric line cells. A blank cell is omitted, never sent as 0: an explicit zero is an override at the
 * writer and would defeat the server's own derivation.
 */
export const NUMERIC_EXTENDED = new Set<string>([
  'lessWt',
  'ghtPct',
  'ghtWt',
  'westPct',
  'fineWt',
  'metalAmount',
  'labourPct',
  'labourFixed',
  'otherAmount',
  'discountPct',
  'ghatAmount',
  'mrp',
  'bagWt',
  'tagGrossWt',
  'tagNetWt',
  'tagCost',
  'karigarNetWt',
  'karigarTouch',
  'karigarWestPct',
  'karigarFine',
  'hallmarkIdWt',
  'hallmarkId2Wt',
  'hallmarkId3Wt',
  'hallmarkId4Wt',
  'ordSrno',
  'isuSrno',
]);
const NUMERIC_BASE = new Set<string>([
  'pcs',
  'grossWt',
  'netWt',
  'touch',
  'rate',
  'hallmarkCharge',
]);

export const extendedLineFields: Array<[FieldKey, string]> = [
  ['lessWt', 'Ls Wt'],
  ['ghtPct', 'Ght%'],
  ['ghtWt', 'GhtWt'],
  ['westPct', 'West%'],
  ['fineWt', 'Fine'],
  ['rateWith', 'RtWith'],
  ['rateType', 'RateType'],
  ['metalAmount', 'ItAmt'],
  ['labourType', 'LType'],
  ['labourPct', 'Lbr%'],
  ['labourFixed', 'LbrFix'],
  ['otherAmount', 'OthAmt'],
  ['discountPct', 'LDisc%'],
  ['ghatAmount', 'GhtAmt'],
  ['mrp', 'Mrp'],
  ['designNo', 'Design'],
  ['itmSize', 'Size'],
  ['style', 'Style'],
  ['itemLot', 'ItmLot'],
  ['bagWt', 'BagWt'],
  ['remark', 'Remark'],
  ['tblCode', 'TblCode'],
  ['tagGrossWt', 'TagGwt'],
  ['tagNetWt', 'TagNwt'],
  ['tagCost', 'TagCost'],
  ['karigarName', 'KrCode'],
  ['karigarNetWt', 'KrNwt'],
  ['karigarTouch', 'KrTouch'],
  ['karigarWestPct', 'KrWst%'],
  ['karigarFine', 'KrFine'],
  ['employeeCode', 'EmpCod'],
  ['prCode', 'PrCost'],
  ['ordNo', 'OrdNo'],
  ['ordYrcd', 'OrdYr'],
  ['ordDbcd', 'OrdBk'],
  ['ordSrno', 'OrdSr'],
  ['isuNo', 'IsuNo'],
  ['isuYrcd', 'IsuYr'],
  ['isuDbcd', 'IsuBk'],
  ['isuSrno', 'IsuSr'],
  ['designImageId', 'Image'],
  ['orderTagStockAdd', 'OrdStk'],
  ['hallmarkId2', 'HmId2'],
  ['hallmarkId3', 'HmId3'],
  ['hallmarkId4', 'HmId4'],
  ['hallmarkIdWt', 'HmIdWt'],
  ['hallmarkId2Wt', 'HmId2Wt'],
  ['hallmarkId3Wt', 'HmId3Wt'],
  ['hallmarkId4Wt', 'HmId4Wt'],
];

export const blankHallmarkLine = (): HallmarkLine => ({
  itCode: 'GOLD',
  tagNo: '',
  vchSrno: '',
  huid: '',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '',
  making: '',
  lessWt: '',
  ghtPct: '',
  ghtWt: '',
  westPct: '',
  fineWt: '',
  rateWith: '',
  rateType: '',
  metalAmount: '',
  labourType: '',
  labourPct: '',
  labourFixed: '',
  otherAmount: '',
  discountPct: '',
  ghatAmount: '',
  mrp: '',
  designNo: '',
  itmSize: '',
  style: '',
  itemLot: '',
  bagWt: '',
  remark: '',
  tblCode: '',
  tagGrossWt: '',
  tagNetWt: '',
  tagCost: '',
  karigarName: '',
  karigarNetWt: '',
  karigarTouch: '',
  karigarWestPct: '',
  karigarFine: '',
  employeeCode: '',
  prCode: '',
  ordNo: '',
  ordYrcd: '',
  ordDbcd: '',
  ordSrno: '',
  isuNo: '',
  isuYrcd: '',
  isuDbcd: '',
  isuSrno: '',
  designImageId: '',
  orderTagStockAdd: '',
  hallmarkId2: '',
  hallmarkId3: '',
  hallmarkId4: '',
  hallmarkIdWt: '',
  hallmarkId2Wt: '',
  hallmarkId3Wt: '',
  hallmarkId4Wt: '',
  hallmarkCharge: '',
});

/** Display text for a loaded value: zero and absent numbers show as a blank cell, as the desktop grid does. */
const cell = (value: unknown): string =>
  value == null
    ? ''
    : typeof value === 'number'
      ? value === 0
        ? ''
        : String(value)
      : String(value);
const n = (value: string): number => Number(value || 0);

/** View fields that are derived or positional and must never be sent back. */
const VIEW_LINE_READ_ONLY = new Set(['srNo', 'netAmount']);
/** Inputs to the writer's fine and metal-amount derivations. */
const DERIVATION_INPUTS: FieldKey[] = [
  'itCode',
  'pcs',
  'grossWt',
  'netWt',
  'lessWt',
  'touch',
  'ghtWt',
  'ghtPct',
  'westPct',
  'rate',
  'rateWith',
  'rateType',
];
const DERIVED_OVERRIDES: FieldKey[] = ['fineWt', 'metalAmount'];

/** The editor line for a line returned by `GET /sales/:vchNo`, remembering exactly what was loaded. */
export function hallmarkLineFromView(view: Record<string, unknown>): HallmarkLine {
  const fields = blankHallmarkLine();
  for (const key of Object.keys(fields) as FieldKey[]) {
    if (key === 'making' || key === 'pcs') continue;
    if (key in view) fields[key] = cell(view[key]);
  }
  fields.pcs = cell(view.pcs) || '1';
  fields.making = view.labourType === 'per_gram' ? cell(view.labourRate) : '';
  const editor = { ...fields };
  delete (editor as Partial<HallmarkLine>).loaded;
  return { ...fields, loaded: { view: { ...view }, editor } };
}

/** The request line a new (never loaded) editor line produces. */
function freshLineCommand(line: HallmarkLineFields): Record<string, unknown> {
  return {
    itCode: line.itCode,
    tagNo: line.tagNo || undefined,
    ...(line.vchSrno.trim() ? { vchSrno: n(line.vchSrno) } : {}),
    pcs: n(line.pcs),
    grossWt: n(line.grossWt),
    netWt: n(line.netWt),
    touch: n(line.touch),
    rate: n(line.rate),
    huid: line.huid || undefined,
    ...(line.making ? { labourType: 'per_gram', labourRate: n(line.making) } : {}),
    ...(line.hallmarkCharge.trim() ? { hallmarkCharge: n(line.hallmarkCharge) } : {}),
    ...Object.fromEntries(
      extendedLineFields
        .map(([key]) => [key, String(line[key] ?? '').trim()] as const)
        .filter(([, value]) => value !== '')
        .map(([key, value]) => [key, NUMERIC_EXTENDED.has(key) ? Number(value) : value]),
    ),
  };
}

/** Keys whose editor value differs from what the editor showed when the line was loaded. */
export function changedLineFields(line: HallmarkLine): FieldKey[] {
  if (!line.loaded) return [];
  const before = line.loaded.editor;
  return (Object.keys(before) as FieldKey[]).filter(
    (key) => String(line[key] ?? '').trim() !== String(before[key] ?? '').trim(),
  );
}

/** The request line for an editor line: the loaded line as loaded, with only the operator's changes. */
export function hallmarkLineCommand(line: HallmarkLine): Record<string, unknown> {
  const { loaded, ...fields } = line;
  if (!loaded) return freshLineCommand(fields);
  // Blank text is omitted, exactly as a new voucher omits it, so the writer applies the same default it
  // applied on create (an untagged line is stored as TAG_NO 'N', which the view shows as blank).
  const command: Record<string, unknown> = Object.fromEntries(
    Object.entries(loaded.view).filter(
      ([key, value]) => !VIEW_LINE_READ_ONLY.has(key) && value !== undefined && value !== '',
    ),
  );
  const changed = new Set(changedLineFields(line));
  for (const key of changed) {
    if (key === 'making') continue;
    const value = String(fields[key] ?? '').trim();
    if (value === '') delete command[key];
    else command[key] = NUMERIC_EXTENDED.has(key) || NUMERIC_BASE.has(key) ? Number(value) : value;
  }
  if (changed.has('making')) {
    if (fields.making.trim()) {
      command.labourRate = n(fields.making);
      if (!fields.labourType.trim()) command.labourType = 'per_gram';
    } else {
      delete command.labourRate;
      if (command.labourType === 'per_gram' && !fields.labourType.trim()) delete command.labourType;
    }
  }
  // A changed input invalidates the loaded fine and metal amount, unless the operator typed new ones.
  if (DERIVATION_INPUTS.some((key) => changed.has(key))) {
    for (const key of DERIVED_OVERRIDES) if (!changed.has(key)) delete command[key];
  }
  return command;
}

/**
 * Header fields this screen edits, as the editor holds them: the party, the tax, and the totals grid of TR_SALE_HM
 * (MSG2_TOTAL rows 2-16, TR_SALE_HM.cs:13095-13105). The hidden column 4 of the cheque, card and scheme rows holds the
 * picked account (BANK_AC, CARD_AC, SCHM_AC) and column 2 of the cheque row the cheque number (:11120-11123).
 */
export interface HallmarkHeader {
  acCode: string;
  acName: string;
  /** TAX_MAST.TAX_CODE of the bill tax (MSG2_TOTAL[2, 4], TR_SALE_HM.cs:10316-10328); blank = no tax. */
  taxCode: string;
  taxRatePct: string;
  discountAmount: string;
  interState: boolean;
  hallmarkAmount: string;
  /** HM_TAX_CODE: the hallmark charge's own tax (TR_SALE_HM.cs:13484-13525, :11082); blank = none. */
  hmTaxCode: string;
  cashAmt: string;
  cardAmt: string;
  upiAmt: string;
  chequeAmt: string;
  bankAc: string;
  chequeNo: string;
  bankName: string;
  cardAc: string;
  schemeAc: string;
  schemeAmount: string;
  cashPaid: string;
  kasarAmount: string;
  /** EMP_CODE of the voucher (tEmpCode, TR_SALE_HM.cs:11164). */
  empCode: string;
  /** VCH_DESC, the Narration box (tVchDesc, :11165). */
  description: string;
}

/** Everything the server returned on load, and what the editor first showed from it. */
export interface LoadedHallmarkSale {
  view: Record<string, unknown>;
  header: HallmarkHeader;
}

/**
 * Header fields of `GET /sales/:vchNo` that `PUT /sales/:vchNo` accepts under the same name
 * (routes/txn.ts `saleInput`). They are passed back unchanged, including the ones this screen does not
 * display: date, bill number, salesperson, address, TCS/TDS, issue references.
 *
 * `taxCode` travels back too (B113): the bill tax is resolved by its code, never by its rate, so a second tax master
 * at the same rate cannot make the edit ambiguous. Provisioned companies hold each code's parent row at
 * `TAX_MAST.SR_NO = 0` (G82), which is the row the by-code resolver reads.
 */
const VIEW_HEADER_PASSTHROUGH = [
  'acCode',
  'acName',
  'billNo',
  'vchDate',
  'discountAmount',
  'discountPct',
  'taxCode',
  'hmTaxCode',
  'taxRatePct',
  'interState',
  'rateUnfix',
  'cashAmt',
  'cardAmt',
  'upiAmt',
  'chequeAmt',
  'bankAc',
  'hallmarkAmount',
  'tcsAmount',
  'tcsPct',
  'tcsCode',
  'tdsCode',
  'tdsPct',
  'tdsAmount',
  'kasarAmount',
  'orderRef',
  'crDays',
  'empCode',
  'cardAc',
  'chequeNo',
  'bankName',
  'cardCommissionAmount',
  'cashPaid',
  'schemeAc',
  'schemeAmount',
  'pointValue',
  'address1',
  'address2',
  'address3',
  'city',
  'mobile',
  'issueNo',
  'issueYear',
  'issueBook',
  'description',
  'ornamentIssued',
] as const;

export function hallmarkHeaderFromView(view: Record<string, unknown>): HallmarkHeader {
  return {
    acCode: String(view.acCode ?? ''),
    acName: String(view.acName ?? ''),
    taxCode: String(view.taxCode ?? '').trim(),
    taxRatePct: cell(view.taxRatePct) || '0',
    discountAmount: cell(view.discountAmount),
    interState: !!view.interState,
    hallmarkAmount: cell(view.hallmarkAmount),
    hmTaxCode: String(view.hmTaxCode ?? '').trim(),
    cashAmt: cell(view.cashAmt),
    cardAmt: cell(view.cardAmt),
    upiAmt: cell(view.upiAmt),
    chequeAmt: cell(view.chequeAmt),
    bankAc: String(view.bankAc ?? ''),
    chequeNo: String(view.chequeNo ?? ''),
    bankName: String(view.bankName ?? ''),
    cardAc: String(view.cardAc ?? ''),
    schemeAc: String(view.schemeAc ?? ''),
    schemeAmount: cell(view.schemeAmount),
    cashPaid: cell(view.cashPaid),
    kasarAmount: cell(view.kasarAmount),
    empCode: String(view.empCode ?? ''),
    description: String(view.description ?? ''),
  };
}

/** A blank editor header: the walk-in party, no tax until the book's opening tax is known. */
export const blankHallmarkHeader = (): HallmarkHeader => ({
  acCode: 'WALKIN',
  acName: '',
  taxCode: '',
  taxRatePct: '0',
  discountAmount: '',
  interState: false,
  hallmarkAmount: '',
  hmTaxCode: '',
  cashAmt: '',
  cardAmt: '',
  upiAmt: '',
  chequeAmt: '',
  bankAc: '',
  chequeNo: '',
  bankName: '',
  cardAc: '',
  schemeAc: '',
  schemeAmount: '',
  cashPaid: '',
  kasarAmount: '',
  empCode: '',
  description: '',
});

const amountOrUndefined = (v: string) => (v.trim() ? n(v) : undefined);
const textOrUndefined = (v: string) => v.trim() || undefined;

/** The new-voucher header. A blank cell is omitted, so the writer applies its own default. */
function freshHeader(header: HallmarkHeader): Record<string, unknown> {
  return {
    acCode: header.acCode,
    acName: header.acName || undefined,
    taxCode: textOrUndefined(header.taxCode),
    taxRatePct: Number(header.taxRatePct),
    interState: header.interState,
    discountAmount: header.discountAmount ? Number(header.discountAmount) : undefined,
    hallmarkAmount: amountOrUndefined(header.hallmarkAmount),
    hmTaxCode: textOrUndefined(header.hmTaxCode),
    cashAmt: amountOrUndefined(header.cashAmt),
    cardAmt: amountOrUndefined(header.cardAmt),
    upiAmt: amountOrUndefined(header.upiAmt),
    chequeAmt: amountOrUndefined(header.chequeAmt),
    bankAc: textOrUndefined(header.bankAc),
    chequeNo: textOrUndefined(header.chequeNo),
    bankName: textOrUndefined(header.bankName),
    cardAc: textOrUndefined(header.cardAc),
    schemeAc: textOrUndefined(header.schemeAc),
    schemeAmount: amountOrUndefined(header.schemeAmount),
    cashPaid: amountOrUndefined(header.cashPaid),
    kasarAmount: amountOrUndefined(header.kasarAmount),
    empCode: textOrUndefined(header.empCode),
    description: textOrUndefined(header.description),
  };
}

/**
 * TR_SALE_HM has no credit-note grid and its save stores CRNT_ADJ_AMT = 0 (TR_SALE_HM.cs:11091), so every hallmark
 * command clears the credit notes: a Sales Invoice bill reopened and saved here loses them, as the desktop does.
 */
const NO_CREDIT_NOTE = Object.freeze({ creditNotes: [] as unknown[], currentAdjustmentAmount: 0 });

/**
 * U25: every hallmark command tells the shared sale save it comes from TR_SALE_HM, whose after-save spread writes
 * SL_DETL.IT_TAX_AMT only (TR_SALE_HM.cs:11660-11683): the bill discount is not spread into IT_DISC_AMT.
 */
const HALLMARK_FORM = Object.freeze({ hallmarkForm: true });

/** The figures of the totals grid that settle the bill (TR_SALE_HM MSG2_TOTAL rows 6-15), as numbers. */
export interface HallmarkSettlement {
  total: number;
  upi: number;
  cheque: number;
  card: number;
  order: number;
  oldGold: number;
  oldSilver: number;
  scheme: number;
  cash: number;
  cashPaid: number;
  kasar: number;
}

/**
 * The Os Amt row (MSG2_TOTAL[16, 3], stored as SL_DATA.BILL_OS, TR_SALE_HM.cs:11117):
 * Total − UPI − Cheque − Card − Order − Old Gold − Old Silver − Scheme − Cash + Cash Paid − Kasar,
 * formatted "0.00" (TR_SALE_HM.cs:13966, :13971).
 */
export function hallmarkBillOutstanding(s: HallmarkSettlement): number {
  const paid = [
    s.upi,
    s.cheque,
    s.card,
    s.order,
    s.oldGold,
    s.oldSilver,
    s.scheme,
    s.cash,
    s.kasar,
  ];
  const owed = paid.reduce((rest, value) => rest.minus(value), new DecimalJs(s.total));
  return round(owed.plus(s.cashPaid), 2);
}

/**
 * The `POST /sales` or `PUT /sales/:vchNo` body for the editor's state.
 *
 * `oldGold` is the in-bill exchange rows (MSG_OLD → SL_PR_DETL) as the screen's grid builds them; `extra` the request
 * fields of the screen's other grids (UPI, order advance, approval import, linked URD purchase), which override the
 * loaded voucher's.
 */
export function hallmarkSaleCommand(input: {
  scope: { coBook: string; coYear: string; lcCode: string };
  header: HallmarkHeader;
  oldGold?: Array<Record<string, unknown>>;
  extra?: Record<string, unknown>;
  lines: HallmarkLine[];
  loaded?: LoadedHallmarkSale;
}): Record<string, unknown> {
  const lines = input.lines
    .filter((line) => line.loaded || (line.itCode && (line.netWt || line.rate)))
    .map(hallmarkLineCommand);
  const oldGold = input.oldGold?.length ? input.oldGold : undefined;
  if (!input.loaded) {
    return {
      ...input.scope,
      ...freshHeader(input.header),
      oldGold,
      ...input.extra,
      ...NO_CREDIT_NOTE,
      ...HALLMARK_FORM,
      lines,
    };
  }
  const { view, header: before } = input.loaded;
  const command: Record<string, unknown> = Object.fromEntries(
    VIEW_HEADER_PASSTHROUGH.filter((key) => view[key] !== undefined && view[key] !== '').map(
      (key) => [key, view[key]],
    ),
  );
  const fresh = freshHeader(input.header);
  for (const key of Object.keys(before) as Array<keyof HallmarkHeader>) {
    if (input.header[key] === before[key]) continue;
    if (fresh[key] === undefined) delete command[key];
    else command[key] = fresh[key];
  }
  return {
    ...input.scope,
    ...command,
    oldGold,
    ...input.extra,
    ...NO_CREDIT_NOTE,
    ...HALLMARK_FORM,
    lines,
  };
}
