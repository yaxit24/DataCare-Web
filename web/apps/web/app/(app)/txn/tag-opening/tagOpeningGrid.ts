import { round, roundHalfEven } from '@datacare/core';

/**
 * The Tag Opening grid's own cell arithmetic (TR_TAG_OPBL CommPassTotal), kept beside the page so it can be read
 * against the desktop lines it copies.
 */

const v = (text: string | undefined): number => {
  const parsed = Number(text || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Weights and fine show as the desktop formats them, "0.000" (U29). */
export const weight3 = (value: number): string => round(value, 3).toFixed(3);

/**
 * B33: NetWt = GrWt - LsWt as the cell is left (TR_TAG_OPBL.cs:6527, :6539-6546, :4939). A new gross always refigures
 * the net; a new Ls Wt does once there is a gross. Returns the net cell, or undefined when it stays as typed.
 */
export function netAfterEdit(
  field: string,
  next: { grossWt: string; lessWt: string },
): string | undefined {
  if (
    (field === 'grossWt' && v(next.grossWt) !== 0) ||
    (field === 'lessWt' && v(next.grossWt) !== 0)
  )
    return weight3(v(next.grossWt) - v(next.lessWt));
  return undefined;
}

/**
 * B33: the labour amount (col 33) once there is a labour rate (TR_TAG_OPBL.cs:6918-6962), by labour type (col 31):
 * P pieces x rate; N net x rate (net + ghat when LBR_WITH_GHT is not 'N'); K (net + ghat) x rate / 1000; any other
 * type gross x rate. .NET Math.Round(x, 0) rounds half to even. Returns undefined when the rate is zero (the cell is
 * left as it stands).
 */
export function labourAmount(
  line: {
    lbrType: string;
    lbrRate: string;
    pcs: string;
    grossWt: string;
    netWt: string;
    ghtWt: string;
  },
  lbrWithGht: boolean,
): string | undefined {
  const rate = v(line.lbrRate);
  if (rate === 0) return undefined;
  const type = (line.lbrType || '').trim().toUpperCase();
  const net = v(line.netWt);
  const ght = v(line.ghtWt);
  const amount =
    type === 'P'
      ? v(line.pcs) * rate
      : type === 'N'
        ? (lbrWithGht ? net + ght : net) * rate
        : type === 'K'
          ? (net + ght) * (rate / 1000)
          : v(line.grossWt) * rate;
  return roundHalfEven(amount, 0).toFixed(2);
}

/** The cells the labour amount depends on. */
export const LABOUR_INPUTS = new Set([
  'lbrType',
  'lbrRate',
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'ghtWt',
]);

/**
 * The item master's proposals for a row whose item was just chosen (TR_TAG_OPBL.cs:8168-8236): the labour type (P for
 * a piece-rated item, else the company's CO_SET.LBR_TYPE), and the master's labour rate, labour %, touch and wastage
 * into cells the operator left blank, formatted "0.00".
 */
export function itemProposals(
  line: { lbrType: string; lbrRate: string; lbrPct: string; touch: string; westPct: string },
  item: { lbrRate: number; lbrPct: number; touch: number; westPct: number; rateType?: string },
  companyLbrType: string,
): Partial<Record<'lbrType' | 'lbrRate' | 'lbrPct' | 'touch' | 'westPct', string>> {
  const out: Partial<Record<'lbrType' | 'lbrRate' | 'lbrPct' | 'touch' | 'westPct', string>> = {
    lbrType: (item.rateType ?? '').toUpperCase() === 'P' ? 'P' : companyLbrType,
  };
  const fill = (key: 'lbrRate' | 'lbrPct' | 'touch' | 'westPct', value: number) => {
    if (value !== 0 && v(line[key]) === 0) out[key] = round(value, 2).toFixed(2);
  };
  fill('lbrRate', item.lbrRate);
  fill('lbrPct', item.lbrPct);
  fill('touch', item.touch);
  fill('westPct', item.westPct);
  return out;
}
