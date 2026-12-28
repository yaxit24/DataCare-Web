import { fineFor, roundHalfEven, tagKarigarBlock } from '@datacare/core';
import { LABOUR_INPUTS, labourAmount, netAfterEdit, weight3 } from './tagOpeningGrid';
import type { TagColumnView } from './tagOpeningColumns';
import { withGrossApplied, type Line } from './tagOpeningLine';

/**
 * How a Tag Opening / Only Tag Entry row is worked out as its cells are entered (TR_TAG_OPBL CommPassTotal, NextDm
 * :6290-7040) and what the row takes from the item, design or order chosen for it.
 */

const n = (value: string | undefined): number => {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const money = (value: number): string => roundHalfEven(value, 0).toFixed(2);

export interface WorkContext {
  /** CO_SET_NEW.LBR_WITH_GHT. */
  lbrWithGht: boolean;
  /** Touch and West% cells the company hides: the cursor empties them as it passes (MSG_EnterCell, :5567-5590). */
  hiddenPurity: ReadonlyArray<'touch' | 'westPct'>;
  /** The MainMrp column is shown (`mSG.ColWidth(48) <> 0`, :6985). */
  mainMrpShown: boolean;
}

/** The cells the Fine column is worked out from (:6527-6594): a stored or typed fine gives way once one changes. */
const FINE_INPUTS = new Set<keyof Line>([
  'grossWt',
  'lessWt',
  'netWt',
  'touch',
  'ghtPct',
  'ghtWt',
  'westPct',
]);
const WEIGHTS = new Set<keyof Line>(['grossWt', 'lessWt', 'netWt']);
/** CommPassTotal recomputes KrFine when KrTouch, KrWst% or KrGht changes, and when KrNwt changes (:6712-6815). */
const KARIGAR_FINE_INPUTS = new Set<keyof Line>([
  'karigarNetWt',
  'karigarTouch',
  'karigarWestPct',
  'karigarGhtWt',
]);

/** GhtWt = net x Ght% / 100 once both are entered (:6495-6502; TOP-040). */
function ghatWeight(line: Line): string {
  const net = n(line.netWt);
  const pct = n(line.ghtPct);
  return net !== 0 && pct !== 0 ? weight3((net * pct) / 100) : line.ghtWt;
}

/**
 * TOP-043: the item and karigar amounts, the cost, the margins and the MRP (:6859-7018), in the desktop's order.
 * - ItAmt with an ItRate: pieces x rate for a piece-rated item, else the karigar's fine x rate (rate type '1' per 10,
 *   'K' per 1000), rounded half to even.
 * - KrLAmt with a KrLRate and a KrNwt, by L Type as LbrAmt.
 * - PrCost and TagCost are KrLAmt + KrOthAmt + ItAmt when that is not zero.
 * - A changed Margin gives Mrp from TagCost, else from PrCost, else (MainMrp shown) from MainMrp; a changed MMargin gives
 *   MainMrp from PrCost.
 * `typing` is the cell being typed in; it keeps its text until it is left.
 */
export function workCosts(line: Line, ctx: WorkContext, typing?: keyof Line): Line {
  const next = { ...line };
  const put = (key: 'itmAmt' | 'karigarLbrAmt' | 'karigarCost' | 'tagCost', value: string) => {
    if (key !== typing) next[key] = value;
  };
  const block = tagKarigarBlock(withGrossApplied(next));
  const fine = block.karigarFine;
  const rate = n(next.rate);
  if (rate !== 0) {
    if (next.rateType === 'P') put('itmAmt', money(n(next.pcs) * rate));
    else if (next.rateType === '1' || next.rateType === 'K') {
      if (fine !== 0) put('itmAmt', money(fine * (rate / (next.rateType === '1' ? 10 : 1000))));
    } else put('itmAmt', money(fine * rate));
  }
  const krNet = block.karigarNetWt;
  if (n(next.karigarLbrRate) !== 0 && krNet !== 0) {
    const amount = labourAmount(
      {
        lbrType: next.lbrType,
        lbrRate: next.karigarLbrRate,
        pcs: next.pcs,
        grossWt: next.grossWt,
        netWt: String(krNet),
        ghtWt: next.karigarGhtWt,
      },
      ctx.lbrWithGht,
    );
    if (amount !== undefined) put('karigarLbrAmt', amount);
  }
  const cost = n(next.karigarLbrAmt) + n(next.karigarOthAmt) + n(next.itmAmt);
  if (cost !== 0) {
    put('karigarCost', cost.toFixed(2));
    put('tagCost', cost.toFixed(2));
  }
  const withMargin = (base: string, pct: string) => money(n(base) * (1 + n(pct) / 100));
  const marginChanged = () => n(next.itmMargin) !== n(next.marginApplied);
  const applyMargin = (base: string) => {
    if (n(base) === 0 || !marginChanged()) return;
    next.marginApplied = next.itmMargin;
    next.mrp = withMargin(base, next.itmMargin);
  };
  applyMargin(next.tagCost);
  if (n(next.tagCost) === 0) applyMargin(next.karigarCost);
  if (ctx.mainMrpShown) {
    if (n(next.karigarCost) !== 0 && n(next.mainMarginPct) !== n(next.mainMarginApplied)) {
      next.mainMarginApplied = next.mainMarginPct;
      next.mainMrp = withMargin(next.karigarCost, next.mainMarginPct);
    }
    applyMargin(next.mainMrp);
  }
  return next;
}

/** The labour amount follows the cells it depends on (B33, :6918-6962). */
const withLabour = (line: Line, ctx: WorkContext): Line => {
  const amount = labourAmount(line, ctx.lbrWithGht);
  return amount === undefined ? line : { ...line, lbrAmt: amount };
};

/** The row after cell `key` was given `value`. KrNwt and KrFine follow a new gross weight when the cell is left. */
export function editCell(line: Line, key: keyof Line, value: string, ctx: WorkContext): Line {
  let next: Line = { ...line, [key]: value };
  if (key === 'tagNo') next.tagNoProposed = undefined;
  if (FINE_INPUTS.has(key)) next.fineWt = '';
  // TOP-023: a weight entered in the walk empties the hidden Touch and West% behind it, so the fine is the net weight.
  if (WEIGHTS.has(key)) for (const hidden of ctx.hiddenPurity) next[hidden] = '';
  const net = netAfterEdit(key, next);
  if (net !== undefined) next.netWt = net;
  if (key !== 'ghtWt') next.ghtWt = ghatWeight(next);
  if (LABOUR_INPUTS.has(key) || key === 'ghtPct') next = withLabour(next, ctx);
  if (
    KARIGAR_FINE_INPUTS.has(key) ||
    (key !== 'grossWt' && tagKarigarBlock(next).karigarNetWt !== tagKarigarBlock(line).karigarNetWt)
  )
    next.karigarFine = '';
  return workCosts(next, ctx, key);
}

/** Leaving a cell fills KrNwt and KrFine (:6679-6826) and works the amounts out. */
export function leaveCell(left: Line, ctx: WorkContext): Line {
  const line = withGrossApplied(left);
  const block = tagKarigarBlock(line);
  const cell = (current: string, worked: number) =>
    worked === 0 && !current.trim() ? current : worked.toFixed(3);
  return workCosts(
    {
      ...line,
      ghtWt: ghatWeight(line),
      karigarNetWt: cell(line.karigarNetWt, block.karigarNetWt),
      karigarFine: cell(line.karigarFine, block.karigarFine),
    },
    ctx,
  );
}

/** What GET /stock/tag-opening/items?itCode= answers for the grid (modules/stock/tagOpeningLinks.ts). */
export interface ItemFacts {
  itCode: string;
  itName: string;
  lbrRate: number;
  lbrPct: number;
  touch: number;
  westPct: number;
  rateType: string;
  prCode: string;
  tagType: string;
  bagWt: number;
  tagHead: string;
  nextSerial: number;
}

/** NextDm :8019, :8048 (TOP-024). */
export const ITEM_GROUP_CHANGE =
  'You Cant Change ItCode In Edit Mode Please Tag Transfer And Generate New Tag...';

/** A saved tag's item moves only within its group, the first two characters of the code (:8015-8053). */
export const leavesGroup = (line: Line, code: string): boolean =>
  !!line.vchSrno && line.savedItCode.slice(0, 2) !== code.slice(0, 2);

/**
 * TOP-026: the number a row takes when its item is entered (NewTagNo, :9516-9628): the item's next serial, or one more
 * than the highest a grid row already has. An item without a product code gets none here.
 */
export function proposedTagNo(item: ItemFacts, others: readonly Line[]): string {
  if (!item.prCode) return '';
  const serials = others.map(({ tagNo }) => {
    const rest = tagNo.startsWith(item.tagHead) ? tagNo.slice(item.tagHead.length) : '';
    return /^\d{5}$/.test(rest) ? Number(rest) : 0;
  });
  const serial = Math.max(item.nextSerial, ...serials.map((taken) => taken + 1));
  return `${item.tagHead}${String(serial).padStart(5, '0')}`.slice(0, 15);
}

/**
 * The rows on the screen when the company's settings arrive: a new row without a labour type takes the company's, as every
 * new row does (:5460), also when its item was typed before the answer (B354); it was saved with a blank type.
 */
export const withCompanyLabour = (lines: readonly Line[], companyLbrType: string): Line[] =>
  lines.map((line) =>
    line.lbrType || line.vchSrno ? line : { ...line, lbrType: companyLbrType || 'G' },
  );

/**
 * The row at `index` after its item was entered (:8054-8140). The desktop reads the item before the cursor moves on; here the
 * answer comes later, so a cell typed since `asked`, the row as it was then, stays.
 */
export function withItem(
  lines: readonly Line[],
  index: number,
  item: ItemFacts,
  companyLbrType: string,
  columns: readonly TagColumnView[],
  ctx: WorkContext,
  asked: Line = lines[index]!,
): Line {
  const line = lines[index]!;
  const untouched = (key: 'bagWt' | 'lbrType') => line[key] === asked[key];
  const renumber = line.prCode !== item.prCode || line.tagType !== item.tagType;
  const next: Line = {
    ...line,
    itCode: item.itCode,
    prCode: item.prCode,
    tagType: item.tagType,
    rateType: item.rateType,
  };
  if (line.vchSrno) {
    // Another product or tag type takes a new number at the save, under the same tag id (:8080-8086).
    if (renumber && line.itCode !== line.savedItCode) next.tagNo = '';
    return next;
  }
  if (!line.tagNo || (line.tagNoProposed && renumber)) {
    next.tagNo = proposedTagNo(
      item,
      lines.filter((_, at) => at !== index),
    );
    next.tagNoProposed = next.tagNo !== '' || undefined;
  }
  // The bag weight goes into the last row while its column shows (:8059-8066).
  if (
    index === lines.length - 1 &&
    columns.some((column) => column.key === 'bagWt') &&
    untouched('bagWt')
  )
    next.bagWt = weight3(item.bagWt);
  if (untouched('lbrType'))
    next.lbrType = item.rateType.toUpperCase() === 'P' ? 'P' : companyLbrType;
  for (const key of ['lbrRate', 'lbrPct', 'touch', 'westPct'] as const)
    if (item[key] !== 0 && n(line[key]) === 0) next[key] = item[key].toFixed(2);
  next.fineWt = '';
  return workCosts(withLabour(next, ctx), ctx);
}

/** The row's fine: the stored or typed one while it stands, else the formula. */
export const rowFine = (line: Line): number =>
  line.fineWt.trim()
    ? n(line.fineWt)
    : fineFor('tagOpening', {
        netWt: n(line.netWt),
        touch: n(line.touch),
        ghtWt: n(line.ghtWt),
        westPct: n(line.westPct),
      });

/**
 * TOP-052: the total line under the grid (MSG_TOT_FILL, :5406-5448): pieces, the weights, the fine and the amounts.
 * Mrp is totalled to three decimals on the desktop, as printed there.
 */
const TOTAL_DECIMALS: Partial<Record<TagColumnView['key'], number>> = {
  pcs: 0,
  bagWt: 3,
  grossWt: 3,
  lessWt: 3,
  netWt: 3,
  karigarOthWt: 3,
  karigarNetWt: 3,
  karigarGhtWt: 3,
  karigarFine: 3,
  ghtWt: 3,
  fine: 3,
  lbrAmt: 2,
  othAmt: 2,
  karigarLbrAmt: 2,
  karigarOthAmt: 2,
  itmAmt: 2,
  karigarCost: 2,
  tagCost: 2,
  mrp: 3,
};
export function columnTotal(lines: readonly Line[], key: TagColumnView['key']): string {
  const decimals = TOTAL_DECIMALS[key];
  if (decimals === undefined) return '';
  const total = lines.reduce(
    (sum, line) => sum + (key === 'fine' ? rowFine(line) : n(line[key])),
    0,
  );
  return total.toFixed(decimals);
}
