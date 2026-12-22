import { round, valueOldGoldLine } from '@datacare/core';
import { oldGoldRowAmount } from './oldGoldRow';
import { applyOldMetalAmount } from './saleResidual';

/**
 * One row of the in-bill old gold / silver grid (desktop MSG_OLD, TR_SALE.cs:7336-7929): ItCode, ItName, Pcs, GrWt, LsWt,
 * NetWt, Touch, Fine, Rate, RTyp and NetAmt, as typed. Fine is worked out; NetAmt too unless typed.
 */
export interface OgRow {
  metal: 'G' | 'S';
  itCode: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  description: string;
  otherWt: string;
  conversionPct: string;
  conversionWt: string;
  rateType: string;
  /** NetAmt as typed; blank = worked out from the rate. */
  amount?: string;
  /** Column 14, the item's IT_TYPE (:7594): G is gold, any other silver (:19098-19123). */
  itType?: string;
  prCost?: number;
}

/** A new row: only RTyp "F" is set (CommPassAdd_Old, :7425-7431). */
export const ogBlank = (): OgRow => ({
  metal: 'G',
  itCode: '',
  pcs: '',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '',
  description: '',
  otherWt: '',
  conversionPct: '',
  conversionWt: '',
  rateType: 'F',
});

export type OldMetalToday = { gold: number; silver: number };
const n = (v: unknown): number => {
  const x = Number(v || 0);
  return Number.isFinite(x) ? x : 0;
};
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));

const REPRICED = new Set<keyof OgRow>([
  'grossWt',
  'otherWt',
  'netWt',
  'touch',
  'rate',
  'rateType',
  'conversionPct',
  'conversionWt',
]);

/**
 * One cell edit as CommPassTotal_Old follows it (:7818-7929): GrWt or LsWt gives NetWt = GrWt - LsWt; a change of a
 * weight, the touch, the rate or RTyp prices the row again from its rate, so a typed NetAmt is dropped when the row has
 * one. On an N row of item OG / OS the touch then follows the day's rate (:7909-7917).
 */
export function editOldGoldRow(
  row: OgRow,
  key: keyof OgRow,
  value: string,
  today: OldMetalToday,
): OgRow {
  let next: OgRow = { ...row, [key]: value };
  if (key === 'grossWt' || key === 'otherWt') {
    const net = round(n(next.grossWt) - n(next.otherWt), 3);
    next = { ...next, netWt: net ? String(net) : '' };
  }
  if (!REPRICED.has(key)) return next;
  if (n(next.rate) !== 0) next = { ...next, amount: '' };
  return key === 'touch' || oldGoldRowAmount(next) === 0 ? next : applyOldMetalAmount(next, today);
}

/**
 * NetAmt typed over (:7799-7810, :7896-7906): the rate becomes NetAmt / NetWt on an N row, NetAmt / Fine on an F one, and
 * the amount stands as typed. Emptied, or typed as 0, the row is priced from the rate it had (:7885-7893).
 */
export function typeOldGoldAmount(
  row: OgRow,
  value: string,
  before: { rate: string; touch: string },
  today: OldMetalToday,
): OgRow {
  if (n(value) === 0) return { ...row, ...before, amount: '' };
  return applyOldMetalAmount({ ...row, touch: before.touch, rate: '', amount: value }, today);
}

/** The Fine cell (:7833-7839). */
export const oldGoldRowFine = (row: OgRow): number =>
  valueOldGoldLine({ netWt: n(row.netWt), touch: n(row.touch) }).fine;

/** An item found for the row: its code, name and type (:7584-7594). */
export function oldGoldItemPicked(row: OgRow, item: Record<string, unknown>): OgRow {
  const itType = String(item.IT_TYPE ?? '').trim();
  return {
    ...row,
    itCode: String(item.code ?? row.itCode),
    description: String(item.name ?? ''),
    itType,
    metal: itType === 'G' || itType === '' ? 'G' : 'S',
  };
}

/** The exchange rows' total, as the writer values them (whole rupees, or the typed amounts). */
export const oldGoldValue = (rows: OgRow[]): number =>
  round(
    rows.reduce((s, o) => s + oldGoldRowAmount(o), 0),
    2,
  );

/** GET /sales/:vchNo `oldGold[]` as grid rows. */
export const ogRowsFromView = (view: { oldGold?: any[] }): OgRow[] =>
  (view.oldGold ?? []).map((row: any) => ({
    metal: row.metal === 'S' ? 'S' : 'G',
    itCode: String(row.itCode ?? ''),
    pcs: str(row.pcs),
    grossWt: str(row.grossWt),
    netWt: str(row.netWt),
    touch: str(row.touch),
    rate: str(row.rate),
    description: String(row.description ?? ''),
    otherWt: str(row.otherWt),
    conversionPct: str(row.conversionPct),
    conversionWt: str(row.conversionWt),
    rateType: String(row.rateType ?? ''),
    amount: str(row.amount),
    itType: String(row.itType ?? ''),
    prCost: Number(row.prCost ?? 0),
  }));

/** The request's `oldGold[]`: a row with a net weight or an amount is written (:15636). */
export const oldGoldBody = (rows: OgRow[]) =>
  rows
    .filter((o) => n(o.netWt) !== 0 || oldGoldRowAmount(o) !== 0)
    .map((o) => ({
      itCode: o.itCode || (o.metal === 'S' ? 'OS' : 'OG'),
      pcs: n(o.pcs),
      grossWt: n(o.grossWt),
      netWt: n(o.netWt),
      touch: n(o.touch),
      metal: o.metal,
      description: o.description || undefined,
      rate: n(o.rate),
      otherWt: n(o.otherWt),
      conversionPct: n(o.conversionPct),
      conversionWt: n(o.conversionWt),
      rateType: o.rateType || undefined,
      amount: oldGoldRowAmount(o),
      itType: o.itType || undefined,
      prCost: o.prCost || undefined,
    }));
