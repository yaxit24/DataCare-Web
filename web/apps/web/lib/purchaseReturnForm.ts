import {
  dotNetRoundDouble,
  emptyPurchaseReturnShadow,
  purchaseReturnRowTotal,
  round,
  type PurchaseReturnRow,
  type PurchaseReturnRowSettings,
  type PurchaseReturnRowShadow,
} from '@datacare/core';

/**
 * Purchase Return editor <-> voucher mapping (TR_KR_ISU, `PURC RETURN` mode; Lite source line numbers).
 *
 * Every cell of a row is worked out as it is typed (`typeCell`, CommPassTotal :3850-4075), and the save sends the cells
 * as they stand, as the desktop stores its grid (:5108-5146). So the figures on the screen are the figures saved.
 *
 * `PUT /purchase-returns/:vchNo` rebuilds the voucher's complete write set from the request, so whatever the screen does
 * not send back is lost (N34 / G47): a loaded line is sent back AS LOADED, with every field the read returned, and only
 * the cells that changed are laid over it.
 */
export interface LineFields {
  itCode: string;
  tagNo: string;
  /** The tag instance (VCH_SRNO). Server-owned identity; never typed by the operator. */
  vchSrno?: number;
  itDesc: string;
  tblCode: string;
  designNo: string;
  pcs: string;
  grossWt: string;
  /** OthWt (column 8). */
  lessWt: string;
  netWt: string;
  ghtWt: string;
  touch: string;
  westPct: string;
  /** LesTch and LesWt (13, 14), behind "All columns". */
  lessTouch: string;
  lossWt: string;
  fineWt: string;
  rate: string;
  /** ItAmt (24). */
  metalAmount: string;
  /** Ltype (25): P pieces, N net, K per kg; blank or G gross. */
  lType: string;
  /** LRate (26). */
  making: string;
  /** LAmt (27). */
  labourAmount: string;
  otherAmount: string;
  netAmount: string;
  bagWt: string;
  /** The hidden rate type, item type and design image cells (34, 33, 48). Undefined until an item is picked. */
  rateType?: string;
  metal?: string;
  designImgId: string;
  lotNo: string;
  itmLot: string;
  ghtPct: string;
  convRate: string;
  convPct: string;
  otherRate: string;
  commissionPct: string;
  commissionAmount: string;
  fineCutPcs: string;
  fineCutGrossWt: string;
  fineCutNetWt: string;
  fineCutFine: string;
  prCode: string;
  urdRateType: string;
}

export interface Line extends LineFields {
  /** The hidden columns 35-39, 46, 47: what the row held when it was last worked out. */
  shadow: PurchaseReturnRowShadow;
  /** The cell being typed and the row before its first keystroke, so each keystroke is worked out from there. */
  edit?: { key: EngineKey; base: Line };
  /** What the server returned for this line, and what the editor first showed from it. */
  loaded?: { view: Record<string, unknown>; editor: LineFields };
}

export type TextKey = Exclude<keyof LineFields, 'vchSrno' | 'rateType' | 'metal' | 'designImgId'>;

type EngineCell = Exclude<keyof PurchaseReturnRow, 'shadow' | 'labourType' | 'rateType'>;
/** The row's calculated cells: their place in the row calculation and their decimals (:3808-3846). */
const ENGINE = {
  pcs: ['pieces', 0],
  grossWt: ['grossWt', 3],
  lessWt: ['otherWt', 3],
  netWt: ['netWt', 3],
  ghtWt: ['ghatWt', 3],
  touch: ['touch', 2],
  westPct: ['westPct', 2],
  lessTouch: ['lessTouch', 2],
  lossWt: ['lossWt', 3],
  fineWt: ['fineWt', 3],
  rate: ['rate', 2],
  metalAmount: ['itemAmount', 2],
  making: ['labourRate', 2],
  labourAmount: ['labourAmount', 2],
  otherAmount: ['otherAmount', 2],
  netAmount: ['netAmount', 2],
} as const satisfies Partial<Record<keyof LineFields, readonly [EngineCell, number]>>;
export type EngineKey = keyof typeof ENGINE;
const ENGINE_KEYS = Object.keys(ENGINE) as EngineKey[];
const isEngineKey = (key: string): key is EngineKey => key in ENGINE;

/** The desktop grid's columns in its order (:2952-3120): the cell, its COL_MAST name, its width and its text length. */
export const gridColumns: ReadonlyArray<{
  key: TextKey;
  name: string;
  width: number;
  maxLength: number;
}> = [
  { key: 'tagNo', name: 'TagNo', width: 96, maxLength: 15 },
  { key: 'itCode', name: 'ItCode', width: 62, maxLength: 5 },
  { key: 'itDesc', name: 'ItName', width: 120, maxLength: 50 },
  { key: 'tblCode', name: 'Counter', width: 48, maxLength: 3 },
  { key: 'designNo', name: 'Design', width: 60, maxLength: 15 },
  { key: 'pcs', name: 'Pcs', width: 40, maxLength: 8 },
  { key: 'grossWt', name: 'GrWt', width: 64, maxLength: 10 },
  { key: 'lessWt', name: 'OthWt', width: 58, maxLength: 10 },
  { key: 'netWt', name: 'NetWt', width: 64, maxLength: 10 },
  { key: 'ghtWt', name: 'GhtWt', width: 58, maxLength: 10 },
  { key: 'touch', name: 'Touch', width: 52, maxLength: 10 },
  { key: 'westPct', name: 'West%', width: 50, maxLength: 10 },
  { key: 'fineWt', name: 'Fine', width: 62, maxLength: 10 },
  { key: 'rate', name: 'Rate', width: 70, maxLength: 10 },
  { key: 'metalAmount', name: 'ItAmt', width: 80, maxLength: 12 },
  { key: 'lType', name: 'Ltype', width: 34, maxLength: 1 },
  { key: 'making', name: 'LRate', width: 62, maxLength: 10 },
  { key: 'labourAmount', name: 'LAmt', width: 70, maxLength: 12 },
  { key: 'otherAmount', name: 'OthAmt', width: 62, maxLength: 12 },
  { key: 'netAmount', name: 'NetAmt', width: 84, maxLength: 12 },
  { key: 'bagWt', name: 'BagWt', width: 58, maxLength: 10 },
];

/** Stored line columns the desktop form has no visible cell for. */
export const extendedLineFields: Array<[TextKey, string]> = [
  ['lessTouch', 'LesTch'],
  ['lossWt', 'LesWt'],
  ['lotNo', 'Lot No'],
  ['itmLot', 'Item Lot'],
  ['ghtPct', 'Ghat %'],
  ['convRate', 'Conv Rate'],
  ['convPct', 'Conv %'],
  ['otherRate', 'Other Rate'],
  ['commissionPct', 'Comm %'],
  ['commissionAmount', 'Comm Amt'],
  ['fineCutPcs', 'Fine-cut Pcs'],
  ['fineCutGrossWt', 'Fine-cut Gross'],
  ['fineCutNetWt', 'Fine-cut Net'],
  ['fineCutFine', 'Fine-cut Fine'],
  ['prCode', 'PR Code'],
  ['urdRateType', 'URD Rate Type'],
];

/** Cells sent as numbers; the fine-cut and commission amounts keep the old wire form. */
const NUMERIC = new Set<string>([
  ...ENGINE_KEYS,
  'bagWt',
  'ghtPct',
  'convRate',
  'convPct',
  'otherRate',
]);
/** The cells whose name on the wire is not their own. */
const WIRE: Partial<Record<TextKey, string>> = { making: 'labourRate', lType: 'labourType' };
/** View fields that are derived or positional and are never sent back. */
const VIEW_LINE_READ_ONLY = new Set(['srNo', 'netAmount', 'stones', 'lType', 'labourFixed']);
/** Stored codes that are sent back even when blank: the writer takes the item master's for one that is absent. */
const KEPT_BLANK = new Set(['rateType', 'metal', 'itDesc', 'labourType']);

export const blank = (): Line => ({
  itCode: '', // desktop grids start empty; a demo default posts to the wrong item
  tagNo: '',
  itDesc: '',
  tblCode: '',
  designNo: '',
  pcs: '',
  grossWt: '',
  lessWt: '',
  netWt: '',
  ghtWt: '',
  touch: '',
  westPct: '',
  lessTouch: '',
  lossWt: '',
  fineWt: '',
  rate: '',
  metalAmount: '',
  lType: '',
  making: '',
  labourAmount: '',
  otherAmount: '',
  netAmount: '',
  bagWt: '',
  designImgId: '',
  lotNo: '',
  itmLot: '',
  ghtPct: '',
  convRate: '',
  convPct: '',
  otherRate: '',
  commissionPct: '',
  commissionAmount: '',
  fineCutPcs: '',
  fineCutGrossWt: '',
  fineCutNetWt: '',
  fineCutFine: '',
  prCode: '',
  urdRateType: '',
  shadow: emptyPurchaseReturnShadow(),
});

/** Display text for a loaded value: zero and absent numbers show as a blank cell. */
export const cell = (value: unknown): string =>
  value == null
    ? ''
    : typeof value === 'number'
      ? value === 0
        ? ''
        : String(value)
      : String(value);
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
/** A figure as the desktop's cell shows it (`0.000`, `0.00`, `0`); zero is a blank cell. */
const figure = (value: unknown, digits: number): string => {
  const rounded = round(num(value), digits);
  return rounded === 0 ? '' : rounded.toFixed(digits);
};
const fixed = (key: EngineKey, value: unknown): string => figure(value, ENGINE[key][1]);

const withoutEdit = (line: Line): Line => {
  const { edit: _edit, ...rest } = line;
  return rest;
};

function toRow(line: Line): PurchaseReturnRow {
  const row = {
    labourType: line.lType,
    rateType: line.rateType ?? '',
    shadow: line.shadow,
  } as PurchaseReturnRow;
  for (const key of ENGINE_KEYS) row[ENGINE[key][0]] = round(num(line[key]), ENGINE[key][1]);
  return row;
}

/** The row's cells after a calculation; a cell whose figure did not move keeps its text, the typed cell always does. */
function calculated(line: Line, cellKey: EngineKey | null, s: PurchaseReturnRowSettings): Line {
  const row = purchaseReturnRowTotal(toRow(line), cellKey ? ENGINE[cellKey][0] : null, s);
  const next: Line = { ...line, shadow: row.shadow };
  for (const key of ENGINE_KEYS) {
    const value = row[ENGINE[key][0]];
    if (key !== cellKey && value !== round(num(line[key]), ENGINE[key][1]))
      next[key] = fixed(key, value);
  }
  return next;
}

/** Leave the cell being typed: its figure shows as the desktop writes it back on LeaveCell (:3808-3846). */
export function leaveCell(line: Line, settings: PurchaseReturnRowSettings): Line {
  if (!line.edit) return line;
  const { key, base } = line.edit;
  const typed = { ...base, [key]: line[key] };
  const row = purchaseReturnRowTotal(toRow(typed), ENGINE[key][0], settings);
  return { ...withoutEdit(line), [key]: fixed(key, row[ENGINE[key][0]]) };
}

/** One keystroke in a cell. */
export function typeCell(
  line: Line,
  key: TextKey,
  value: string,
  settings: PurchaseReturnRowSettings,
): Line {
  if (isEngineKey(key)) {
    const base = line.edit?.key === key ? line.edit.base : leaveCell(line, settings);
    return { ...calculated({ ...base, [key]: value }, key, settings), edit: { key, base } };
  }
  const next: Line = { ...leaveCell(line, settings), [key]: value };
  if (key === 'tagNo' && value !== line.tagNo) next.vchSrno = undefined; // a different tag is a different instance
  if (key === 'itCode' && value !== line.itCode) {
    // The name and the codes of the other item go with it; the pick fills the new ones.
    next.itDesc = '';
    next.rateType = undefined;
    next.metal = undefined;
  }
  return key === 'lType' ? calculated(next, null, settings) : next;
}

/** An item picked or typed: its name, item type and rate type (:3539, :3570-3571); the figures wait for a cell. */
export function pickItem(line: Line, item: Record<string, unknown>): Line {
  if (text(item.code) === line.itCode && line.rateType !== undefined) return line;
  return {
    ...line,
    itCode: text(item.code),
    itDesc: text(item.name).slice(0, 50),
    metal: text(item.IT_TYPE),
    rateType: text(item.RATE_TYPE),
  };
}

/**
 * L Rate and L Amt of a tag picked on a return row. TR_KR_ISU.cs:3430-3431 (PURC RETURN) reads the tag's
 * KR_LBR_RATE / KR_LBR_AMT; the item branch :3457-3458 reads LBR_RATE / LBR_AMT. B232: a tag made by the Purchase
 * tag grid carries its labour only in LBR_* (TR_PURC.cs:12994-12998 saves KR_LBR_RATE from the hidden KrLRate cell,
 * 0 on the Lite grid), and the Lite desktop shows that tag's LBR_RATE on the return (Win(2) ORG00004: LBR_RATE 100,
 * KR_LBR_RATE 0, return row LRate 100.00, r2-pr-row-desk.png). So a zero KR_LBR_RATE takes LBR_RATE / LBR_AMT; a set
 * KR_LBR_RATE (opening and karigar tags) is kept.
 */
export function tagPickLabour(tag: Record<string, unknown>): {
  making: string;
  labourAmount: string;
} {
  return num(tag.KR_LBR_RATE) !== 0
    ? { making: fixed('making', tag.KR_LBR_RATE), labourAmount: fixed('making', tag.KR_LBR_AMT) }
    : { making: fixed('making', tag.LBR_RATE), labourAmount: fixed('making', tag.LBR_AMT) };
}

/**
 * A tag picked on the row (:3405-3465): the karigar weights, touch, fine, labour and other amount, the tag's own rate and
 * item type, and ItAmt from KR_COST, else ITM_MRP, when the tag has an MRP, else from ITM_AMT. The rate stays empty.
 */
/**
 * The RATE_TYPE of a tag pick (TR_KR_ISU.cs:3462). The desktop's tag carries its item's rate type (TR_PURC.cs:10208,
 * :13010); a tag of a web purchase carries that writer's marker instead, A for a typed amount and P for any other. Those
 * two are read from the item, so a gram tag is never priced per piece.
 */
export function tagRateType(tag: Record<string, unknown>): string {
  const own = text(tag.RATE_TYPE);
  return (own === 'P' || own === 'A') && tag.ITEM_RATE_TYPE !== undefined
    ? text(tag.ITEM_RATE_TYPE)
    : own;
}

export function pickTag(
  line: Line,
  tag: Record<string, unknown>,
  settings: PurchaseReturnRowSettings,
): Line {
  const amount =
    num(tag.ITM_MRP) !== 0 ? (num(tag.KR_COST) !== 0 ? tag.KR_COST : tag.ITM_MRP) : tag.ITM_AMT;
  const current = leaveCell(line, settings);
  const next: Line = {
    ...current,
    tagNo: text(tag.code),
    vchSrno: num(tag.VCH_SRNO) || undefined,
    itCode: text(tag.IT_CODE) || current.itCode,
    itDesc: text(tag.IT_NAME) || (text(tag.IT_CODE) ? '' : current.itDesc),
    tblCode: text(tag.TBL_CODE),
    designNo: text(tag.DESIGN_NO),
    designImgId: text(tag.DESIGN_IMG_ID),
    bagWt: figure(tag.BAG_WT, 3),
    pcs: fixed('pcs', tag.ITM_PCS),
    grossWt: fixed('grossWt', tag.ITM_GWT),
    lessWt: fixed('lessWt', tag.KR_OTH_WT),
    netWt: fixed('netWt', tag.KR_NET_WT),
    ghtWt: fixed('ghtWt', tag.ITM_GHT_WT),
    touch: fixed('touch', tag.KR_TOUCH),
    westPct: fixed('westPct', tag.KR_WEST_PRC),
    fineWt: fixed('fineWt', tag.KR_FINE),
    metalAmount: fixed('metalAmount', amount),
    lType: text(tag.LBR_TYPE).slice(0, 1),
    ...tagPickLabour(tag),
    otherAmount: fixed('otherAmount', tag.KR_OTH_AMT),
    rateType: tagRateType(tag),
    metal: text(tag.IT_TYPE),
    shadow: {
      ...current.shadow,
      grossWt: num(tag.ITM_GWT),
      netWt: num(tag.KR_NET_WT),
      touch: num(tag.KR_TOUCH),
      westPct: num(tag.KR_WEST_PRC),
    },
  };
  return calculated(next, null, settings);
}

/**
 * PRT-257: the Enter walk over a picked tag's row blanks a hidden GhtWt cell and the row is worked out again
 * (MSG_PR_EnterCell, TR_KR_ISU.cs:3677-3700; the installer hides it, COL_MAST 'PURC RETURN'), as on Sales and Wh Sales.
 * The hidden BagWt stands after NetAmt, where the walk ends (:3598-3631), so it is kept.
 */
export function walkHiddenReturnCells(
  line: Line,
  hidden: ReadonlySet<string>,
  settings: PurchaseReturnRowSettings,
): Line {
  if (!hidden.has('GHTWT') || !num(line.ghtWt)) return line;
  return leaveCell(typeCell(line, 'ghtWt', '', settings), settings);
}

/** An editor line for a line of `GET /purchase-returns/:vchNo`, remembering exactly what was loaded. */
export function lineFromView(view: Record<string, unknown>): Line {
  const line = blank();
  for (const key of Object.keys(line) as TextKey[]) {
    if (key === ('shadow' as string) || key === 'making' || key === 'lType') continue;
    if (!(key in view)) continue;
    line[key] = isEngineKey(key)
      ? fixed(key, view[key])
      : key === 'bagWt'
        ? figure(view[key], 3)
        : cell(view[key]);
  }
  line.lType = labourCode(view.labourType);
  line.making = fixed('making', view.labourRate);
  line.vchSrno = num(view.vchSrno) || undefined;
  line.rateType = text(view.rateType);
  line.metal = text(view.metal);
  line.shadow = {
    grossWt: num(view.grossWt),
    netWt: num(view.netWt),
    touch: num(view.touch),
    westPct: num(view.westPct),
    rate: num(view.rate),
    itemAmount: num(view.metalAmount),
    lossWt: num(view.lossWt),
  };
  const { shadow: _shadow, ...editor } = line;
  return { ...line, loaded: { view: { ...view }, editor } };
}

const labourCode = (value: unknown): string => {
  const code = text(value);
  return code === 'per_gram' ? 'N' : code === 'per_piece' ? 'P' : code.slice(0, 1);
};

/**
 * The lines of the original purchase put in the grid (tConsiNo_KeyDown, :6840-6903): only lines with a net weight, each
 * with the original's figures as they are (Oth = gross - net, no design). The form then calculates the row the cursor is
 * on, which is the first; the others keep the copied figures.
 */
export function linesFromPurchase(
  views: ReadonlyArray<Record<string, unknown>>,
  settings: PurchaseReturnRowSettings,
): Line[] {
  return views
    .filter((view) => num(view.netWt) > 0)
    .map((view, index) => {
      const gross = num(view.grossWt);
      const net = num(view.netWt);
      const line: Line = {
        ...blank(),
        itCode: text(view.itCode),
        itDesc: text(view.itemName) || text(view.itDesc),
        tagNo: text(view.tagNo),
        vchSrno: num(view.vchSrno) || undefined,
        tblCode: text(view.tblCode),
        bagWt: figure(view.bagWt, 3),
        pcs: fixed('pcs', view.pcs),
        grossWt: fixed('grossWt', gross),
        lessWt: fixed('lessWt', gross - net),
        netWt: fixed('netWt', net),
        ghtWt: fixed('ghtWt', view.ghtWt),
        touch: fixed('touch', view.touch),
        westPct: fixed('westPct', view.westPct),
        fineWt: fixed('fineWt', view.fineWt),
        rate: fixed('rate', view.rate),
        metalAmount: fixed('metalAmount', view.metalAmount),
        lType: text(view.lType) || labourCode(view.labourType),
        making: fixed('making', view.labourRate),
        labourAmount: fixed('labourAmount', view.labourAmount),
        otherAmount: fixed('otherAmount', view.otherAmount),
        rateType: text(view.rateType),
        metal: text(view.metal),
        shadow: {
          ...emptyPurchaseReturnShadow(),
          touch: num(view.touch),
          westPct: num(view.westPct),
        },
      };
      line.netAmount = fixed(
        'netAmount',
        num(line.metalAmount) + num(line.labourAmount) + num(line.otherAmount),
      );
      return index === 0 ? calculated(line, null, settings) : line;
    });
}

/** Keys whose editor value differs from what the editor showed when the line was loaded. */
export function changedLineFields(line: Line): TextKey[] {
  if (!line.loaded) return [];
  const before = line.loaded.editor;
  return (Object.keys(blank()) as string[]).filter((key): key is TextKey => {
    if (key === 'vchSrno' || key === 'shadow' || key === 'designImgId') return false;
    const now = text(line[key as TextKey]);
    const was = text(before[key as TextKey]);
    return NUMERIC.has(key) ? num(now) !== num(was) : now !== was;
  });
}

const wireValue = (key: TextKey, value: string): unknown => (NUMERIC.has(key) ? num(value) : value);

/** The request line for an editor line: every cell as it stands, over the loaded line when there is one. */
export function lineCommand(line: Line): Record<string, unknown> {
  const loaded = line.loaded;
  const command: Record<string, unknown> = {};
  let keys: TextKey[];
  if (loaded) {
    // Blank text is omitted, as a new voucher omits it, so the writer applies the default it applied on create (an
    // untagged line is stored as TAG_NO 'N', which the view shows as blank).
    for (const [key, value] of Object.entries(loaded.view))
      if (
        !VIEW_LINE_READ_ONLY.has(key) &&
        value !== undefined &&
        (value !== '' || KEPT_BLANK.has(key))
      )
        command[key] = value;
    keys = changedLineFields(line);
  } else {
    keys = (Object.keys(blank()) as string[]).filter(
      (key): key is TextKey => key !== 'shadow' && key !== 'designImgId',
    );
  }
  for (const key of keys) {
    const value = text(line[key]);
    if (key === 'netAmount') continue; // always the sum of the three amounts
    const name = WIRE[key] ?? key;
    // A calculated cell is sent even at zero: absent, the writer would work it out. The other blank cells are omitted.
    if (value === '' && !isEngineKey(key) && key !== 'lType') delete command[name];
    else command[name] = wireValue(key, value);
  }
  const itemChanged = !loaded || keys.includes('itCode') || keys.includes('tagNo');
  if (itemChanged) {
    for (const key of ['rateType', 'metal'] as const) {
      if (line[key] === undefined) delete command[key];
      else command[key] = line[key];
    }
    if (line.designImgId) command.designImgId = line.designImgId;
    else delete command.designImgId;
    if (line.tagNo && line.vchSrno) command.vchSrno = line.vchSrno;
    else delete command.vchSrno;
  }
  // A code typed and never resolved leaves the rate type unknown here; the writer prices such a row by the item's own.
  if (line.rateType === undefined && num(line.rate) !== 0) delete command.metalAmount;
  return command;
}

/** The rows a save writes: Net + NetAmt not 0 and an item code (:5090). */
export const isSavedLine = (line: Line): boolean =>
  text(line.itCode) !== '' && round(num(line.netWt) + num(line.netAmount), 3) !== 0;

/** The numbers of rows the operator filled in part that a save leaves out, for the message after it. */
export const skippedRows = (lines: readonly Line[]): number[] =>
  lines.flatMap((line, i) => (!isSavedLine(line) && isTouched(line) ? [i + 1] : []));
const isTouched = (line: Line): boolean =>
  (Object.keys(blank()) as string[]).some(
    (key) => key !== 'shadow' && text(line[key as TextKey]) !== '',
  );

export const TOTAL_KEYS = [
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'ghtWt',
  'fineWt',
  'metalAmount',
  'labourAmount',
  'otherAmount',
  'netAmount',
  'bagWt',
] as const;
export type TotalKey = (typeof TOTAL_KEYS)[number];

/** The total row under the grid (MSG_TOT_FILL, :4078-4127), and the fine a row without an amount still owes in metal. */
export function gridTotals(
  lines: readonly Line[],
): Record<TotalKey, number> & { unpricedGold: number; unpricedSilver: number } {
  const sum = (of: (line: Line) => number, digits: number) =>
    round(
      lines.reduce((total, line) => total + of(line), 0),
      digits,
    );
  const totals = Object.fromEntries(
    TOTAL_KEYS.map((key) => [
      key,
      sum((line) => num(line[key]), key === 'bagWt' ? 3 : ENGINE[key][1]),
    ]),
  ) as Record<TotalKey, number>;
  const unpriced = (metal: string) =>
    sum((line) => (num(line.metalAmount) === 0 && line.metal === metal ? num(line.fineWt) : 0), 3);
  return { ...totals, unpricedGold: unpriced('G'), unpricedSilver: unpriced('S') };
}

/** Disc Amt of a typed percent: of the total labour, not of the net (BILL_TOTAL, :6452-6454). */
export const discountOfLabour = (labour: number, pct: number): string =>
  figure(Number(((labour * pct) / 100).toPrecision(15)), 2);

/** Os Amt = Total - cheque - card - cash - kasar (:6458). */
export const billOutstanding = (total: number, ...paid: number[]): number =>
  dotNetRoundDouble(
    paid.reduce((left, amount) => left - amount, total),
    2,
  );
