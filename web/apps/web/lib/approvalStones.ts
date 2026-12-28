import { round, roundHalfEven, tagCancelStone, tagCancelStoneEffect } from '@datacare/core';
import type { ApprovalLine } from '../components/ApprovalGrid';
import type { SubDetailField, SubDetailRow } from '../components/SubDetailGrid';

/**
 * The stone grid of Approval Isu and Approval Rtn (`MSG_IDTL`, TR_APR_ISU.cs:2389-2527): leaving a stone cell works the
 * stone and passes the row's sums up (`CommPassTotal_Idtl`, :2902-2988). It is Tag Cancel's routine (core
 * tagCancelLine.ts) but for one line: here a KrWt does not fill an empty Weight.
 */

/** The columns of :2394-2496 with a width, in the grid's order (ConWt, KrConWt and ItType are carried without one). */
export const APPROVAL_STONE_COLUMNS: readonly SubDetailField[] = [
  'itCode',
  'itName',
  'dmCode',
  'dmName',
  'dmSize',
  'dmSfNo',
  'pcs',
  'grossWt',
  'karigarWt',
  'conPct',
  'rateType',
  'rate',
  'amount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
];

const n = (value: unknown): number => {
  const x = Number(String(value ?? '').trim() || 0);
  return Number.isFinite(x) ? x : 0;
};
/** A worked cell: the figure, or empty for 0, as the grid shows a stone read back from the server. */
const cell = (value: number): string => (value === 0 ? '' : String(value));

const cellsOf = (stone: SubDetailRow) => ({
  pcs: n(stone.pcs),
  grossWt: n(stone.grossWt),
  karigarWt: n(stone.karigarWt),
  conPct: n(stone.conPct),
  rateType: String(stone.rateType ?? '')
    .trim()
    .toUpperCase(),
  rate: n(stone.rate),
  amount: n(stone.amount),
  lbrRate: n(stone.lbrRate),
  lbrAmount: n(stone.lbrAmount),
  netAmount: n(stone.netAmount),
  conWt: n(stone.conWt),
  karigarConWt: n(stone.karigarConWt),
});

/** One stone after its cell was left (:2905-2951). */
export function workApprovalStone(stone: SubDetailRow): SubDetailRow {
  const worked = tagCancelStone(cellsOf(stone), { weightFromKarigar: false });
  return {
    ...stone,
    ...(stone.itCode === undefined ? {} : { itCode: stone.itCode.trim().toUpperCase() }),
    ...(stone.rateType === undefined ? {} : { rateType: stone.rateType.trim().toUpperCase() }),
    karigarWt: cell(worked.karigarWt),
    amount: cell(worked.amount),
    lbrAmount: cell(worked.lbrAmount),
    netAmount: cell(worked.netAmount),
    conWt: cell(worked.conWt),
    karigarConWt: cell(worked.karigarConWt),
  };
}

/**
 * The stones of a tag just picked, worked as `MSG_RowColChange` shows them (:6985-7013, run by the pick at :5204-5215):
 * ItAmt is `Math.Round(rate x weight or pieces, 0)` here, not the "0.00" of a typed cell. `rates` are the party's own
 * stone rates (TOUCH_MAST AC_RATE by AC_IT_CODE), which replace the tag's rate on an issue (:5172-5194).
 */
export function approvalTagStones(
  stones: readonly SubDetailRow[],
  rates: Readonly<Record<string, number>> = {},
): SubDetailRow[] {
  return stones.map((stone) => {
    const own = rates[String(stone.itCode ?? '').trim()];
    const rate = own === undefined ? n(stone.rate) : own;
    const type = String(stone.rateType ?? '')
      .trim()
      .toUpperCase();
    const pcs = n(stone.pcs);
    const weight = n(stone.grossWt);
    let amount = n(stone.amount);
    if (rate !== 0) {
      if (type === '') {
        if (weight !== 0) amount = roundHalfEven(rate * weight, 0);
        else if (pcs !== 0) amount = roundHalfEven(rate * pcs, 0);
      } else amount = roundHalfEven(rate * (type === 'P' ? pcs : weight), 0);
    }
    const net = amount + n(stone.lbrAmount);
    return {
      ...stone,
      rate: cell(rate),
      amount: cell(amount),
      netAmount: cell(net !== 0 ? net : n(stone.netAmount)),
    };
  });
}

/**
 * The stones of a picked tag when the party's own rates arrive. The desktop reads them before the operator can type
 * (:5172-5194), so whatever was typed meanwhile stands: a stone of the pick (known by its number) whose item and rate are
 * still the pick's gets the party's rate and is worked from its cells as they are now; every other stone and cell stays.
 * `undefined` when no stone takes a rate.
 */
export function repriceTagStones(
  current: readonly SubDetailRow[],
  picked: readonly SubDetailRow[],
  rates: Readonly<Record<string, number>>,
): SubDetailRow[] | undefined {
  let priced = false;
  const same = (stone: SubDetailRow, tag: SubDetailRow, fields: readonly SubDetailField[]) =>
    fields.every((field) => (stone[field] ?? '') === (tag[field] ?? ''));
  const rows = current.map((stone) => {
    const tag = stone.isrNo
      ? picked.find((from) => from.isrNo === stone.isrNo && same(stone, from, ['itCode', 'rate']))
      : undefined;
    const own = tag && rates[String(tag.itCode ?? '').trim()];
    if (!tag || own === undefined) return stone;
    priced = true;
    // An untouched stone is worked as the pick works it, a typed one as its left cell does.
    if (same(stone, tag, APPROVAL_STONE_COLUMNS)) return approvalTagStones([stone], rates)[0]!;
    const { amount, netAmount } = workApprovalStone({ ...stone, rate: cell(own) });
    return { ...stone, rate: cell(own), amount, netAmount };
  });
  return priced ? rows : undefined;
}

/** OthAmt as the row's stones give it (:2979-2988); 0 when they give none. */
export const stonesOtherAmount = (stones: readonly SubDetailRow[]): number =>
  round(
    stones.reduce((sum, stone) => sum + n(stone.netAmount), 0),
    2,
  );

/**
 * The karigar less weight (col 43) of a row read back or taken from an issue: the desktop does not save the cell
 * (:6158-6240) and fills it only from the row's stones when the cursor enters the row (:7018-7022), so a row without
 * karigar stone weight has none, whatever its tag had.
 */
export function approvalKarigarLess(stones: unknown): string {
  if (!Array.isArray(stones)) return '';
  return cell(
    round(
      stones.reduce(
        (sum: number, stone: { karigarConWt?: unknown }) => sum + n(stone.karigarConWt),
        0,
      ),
      3,
    ),
  );
}

/**
 * The row after its stones were worked (:2954-2988): a conversion weight that is not 0 becomes LsWt with NetWt = GrWt -
 * LsWt, a karigar one becomes the karigar less weight (col 43) with KrNwt = GrWt - it, and a net amount that is not 0 becomes OthAmt. A sum of 0 leaves the cells as they are,
 * so taking the last stone off keeps the row's figures, as on the desktop.
 */
export function applyApprovalStones(
  line: ApprovalLine,
  stones: readonly SubDetailRow[],
  only?: 'weights',
): ApprovalLine {
  const cells = stones.map(cellsOf);
  const effect = tagCancelStoneEffect(
    {
      grossWt: n(line.grossWt),
      lessWt: n(line.lessWt),
      netWt: n(line.netWt),
      krOthWt: n(line.karigarLessWt),
      krNetWt: n(line.karigarNetWt),
      othAmt: n(line.otherAmount),
    },
    cells,
  );
  const next = { ...line };
  if (cells.reduce((sum, stone) => sum + stone.conWt, 0) !== 0) {
    next.lessWt = String(effect.lessWt);
    next.netWt = String(effect.netWt);
  }
  if (cells.reduce((sum, stone) => sum + stone.karigarConWt, 0) !== 0) {
    next.karigarLessWt = String(effect.krOthWt);
    next.karigarNetWt = String(effect.krNetWt);
  }
  if (only !== 'weights' && cells.reduce((sum, stone) => sum + stone.netAmount, 0) !== 0)
    next.otherAmount = effect.othAmt.toFixed(2);
  return next;
}

const STONE_TEXT = ['dmCode', 'dmName', 'dmSize', 'dmSfNo', 'rateType'] as const;
const STONE_NUMBERS = [
  'pcs',
  'grossWt',
  'karigarWt',
  'conPct',
  'rate',
  'amount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
  'conWt',
  'karigarConWt',
] as const;

/** A stone as the API takes it: the grid's emptied cells go as 0 or '', since a field left out keeps its saved figure. */
export function approvalStoneInput(stone: Record<string, unknown>): Record<string, unknown> {
  return {
    ...Object.fromEntries(STONE_TEXT.map((field) => [field, ''])),
    ...Object.fromEntries(STONE_NUMBERS.map((field) => [field, 0])),
    itCode: '',
    ...stone,
  };
}
