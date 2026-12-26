import { round } from '@datacare/core';
import type { VoucherHeader, VoucherState } from './wholesaleVoucher';

/**
 * The rate-cut boxes of TR_WH_SALE (nAcDrAmt, nAcCrAmt, nAcDrFine, nAcCrFine, nConvPrc, nConvRate, nFineRate).
 *
 * The state holds only what was typed or stored; a figure the desktop works out into an empty box is shown in that box and
 * worked out again by the save (`settleMoneyMetal`). What is left for this module is when a rate already in its box no
 * longer stands (TR_WH_SALE.cs:15853-15983, :16104-16154): changing the amount or the fine of a pair that held both, or
 * clearing or changing Convrt Rate, empties the rate, so amount, fine and rate always agree.
 */
export type SettleMoneyField = 'settleDrAmt' | 'settleCrAmt' | 'settleDrFine' | 'settleCrFine';
export type SettleField = SettleMoneyField | 'convPct' | 'convRate' | 'fineRate';

/** `OldAcDrAmt`, `OldAcCrAmt`, `OldAcDrFine`, `OldAcCrFine`, `OldConRate`: each box as last entered or loaded. */
export type SettleAnchor = Record<SettleMoneyField | 'convRate', number> & {
  /** The rate box as last entered or loaded, put back while a box is being typed back to its old figure. */
  rate: string;
};

/** The amount a fine is cut at, and the reverse: Ac Amt Dr with Ac Fine Cr, Ac Amt Cr with Ac Fine Dr. */
const PAIR: Record<SettleMoneyField, SettleMoneyField> = {
  settleDrAmt: 'settleCrFine',
  settleCrFine: 'settleDrAmt',
  settleCrAmt: 'settleDrFine',
  settleDrFine: 'settleCrAmt',
};
const FINE = new Set<SettleField>(['settleDrFine', 'settleCrFine']);

const n = (text: string): number => Number(text.trim() || 0) || 0;

export const settleAnchor = (header: VoucherHeader): SettleAnchor => ({
  settleDrAmt: n(header.settleDrAmt),
  settleCrAmt: n(header.settleCrAmt),
  settleDrFine: n(header.settleDrFine),
  settleCrFine: n(header.settleCrFine),
  convRate: n(header.convRate),
  rate: header.fineRate,
});

/** One box typed into. */
export function setSettleField(
  state: VoucherState,
  field: SettleField,
  value: string,
): VoucherState {
  const anchor = state.settle;
  const header = { ...state.header, [field]: value };
  if (field === 'fineRate') {
    // A new rate empties the figures nobody typed, and they are worked out again (:16017-16036).
    for (const box of Object.keys(PAIR) as SettleMoneyField[]) if (!anchor[box]) header[box] = '';
    return { ...state, header };
  }
  if (field === 'convPct') {
    if (n(header.convRate) !== 0) header.fineRate = '';
  } else if (field === 'convRate') {
    header.fineRate = n(value) === anchor.convRate ? anchor.rate : '';
    // Typing a first rate does not empty the box: Convrt Rate takes its place on its own (:15328-15334).
    if (anchor.convRate === 0 && n(value) === 0) header.fineRate = anchor.rate;
  } else {
    const changed = anchor[field] !== 0 && n(value) !== anchor[field];
    header.fineRate = changed && anchor[PAIR[field]] !== 0 ? '' : anchor.rate;
  }
  return { ...state, header };
}

/**
 * Enter on the rate writes it with two decimals (:16038). A rate that was not typed anew changes nothing else: the figures
 * worked out before (`worked`, as their boxes show them) stay as they are, though the rounded rate would give others.
 */
export function enterRate(
  state: VoucherState,
  text: string,
  worked: Partial<Record<SettleMoneyField, string>>,
): VoucherState {
  if (state.header.fineRate !== state.settle.rate) return setSettleField(state, 'fineRate', text);
  const header = { ...state.header, fineRate: text };
  for (const box of Object.keys(PAIR) as SettleMoneyField[])
    if (!header[box].trim() && worked[box]) header[box] = worked[box]!;
  return { ...state, header };
}

/** Enter on, or leaving, a box: what it holds becomes the figure the next change is compared with. */
export function commitSettleField(state: VoucherState, field: SettleField): VoucherState {
  const settle = { ...state.settle, rate: state.header.fineRate };
  if (field !== 'convPct' && field !== 'fineRate') settle[field] = n(state.header[field]);
  return { ...state, settle };
}

/** Enter also writes the box as "0.00", a fine as "0.000" (:15858, :15891); an empty box stays empty while it is zero. */
export function formattedSettleText(field: SettleField, text: string): string {
  const places = FINE.has(field) ? 3 : 2;
  return n(text) === 0 ? '' : round(n(text), places).toFixed(places);
}
