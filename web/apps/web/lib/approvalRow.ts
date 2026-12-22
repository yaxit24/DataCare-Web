import { round, roundHalfEven } from '@datacare/core';
import type { ApprovalLine } from '../components/ApprovalGrid';
import { companyFlag, companySetting, type CompanySettingValues } from './companySettings';

/**
 * Approval Isu row arithmetic: `CommPassTotal` of TR_APR_ISU.cs:3724-4314, run when a cell is left.
 * The desktop keeps cells as text; so do the grid lines, so every result is written back as a string.
 */
export interface ApprovalRowSettings {
  /** `MsLbrType` (CO_SET.LBR_TYPE, blank is 'G'): the L Type of a new row (:3413). */
  companyLabourType: string;
  /** `MsLbrWithGht <> 'N'` (blank is 'Y'): a Net labour basis adds the ghat weight (:4247-4262). */
  labourIncludesGhat: boolean;
  /** `MsLbrRof` (CO_SET.LBR_ROF): decimals of a rate derived from Lbr% (:4207). */
  labourRateDecimals: number;
}

export const DEFAULT_APPROVAL_ROW_SETTINGS: ApprovalRowSettings = {
  companyLabourType: 'G',
  labourIncludesGhat: true,
  labourRateDecimals: 2,
};

export function approvalRowSettings(values: CompanySettingValues | null): ApprovalRowSettings {
  const type = String(companySetting(values, 'LBR_TYPE') ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  const rof = Number(companySetting(values, 'LBR_ROF'));
  return {
    companyLabourType: ['G', 'N', 'K', 'P'].includes(type) ? type : 'G',
    labourIncludesGhat: companyFlag(values, 'LBR_WITH_GHT', 'Y'),
    labourRateDecimals: Number.isInteger(rof) && rof >= 0 && rof <= 6 ? rof : 2,
  };
}

const n = (value: string) => {
  const x = Number(String(value ?? '').trim() || 0);
  return Number.isFinite(x) ? x : 0;
};
const text = (value: number, decimals: number) => String(round(value, decimals));
const isBlank = (value: string) => value.trim() === '';

/** The cells whose change runs the row calculation (CommPassTotal runs after any cell of the row). */
export const APPROVAL_WORK_FIELDS = new Set<keyof ApprovalLine>([
  'itCode',
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'touch',
  'westPct',
  'ghtWt',
  'rate',
  'rateType',
  'labourPct',
  'labourType',
  'labourRate',
  'otherAmount',
  'mrp',
  'discountPct',
]);

/**
 * One pass of CommPassTotal over `next`; `previous` is the row before the edit (the desktop's "Gross changed" cache,
 * col 66, is the gross of the last pass).
 */
export function workApprovalRow(
  next: ApprovalLine,
  previous: ApprovalLine,
  settings: ApprovalRowSettings,
): ApprovalLine {
  const line = { ...next };
  const gross = n(line.grossWt);
  const less = n(line.lessWt);
  const grossChanged = gross !== n(previous.grossWt);

  // Net = Gr - Ls when Gross changed (:3955-3992) or both are set (:3993-4000).
  if (grossChanged || (less !== 0 && gross !== 0)) line.netWt = text(gross - less, 3);
  // KrNwt = GrWt - the karigar less weight, a cell of its own (col 43): when Gross changed (:3975) or both are set
  // (:4071-4078). It is never what the row's KrNwt lacks to the gross: a loose piece can come with KrNwt 0.
  const krLess = n(line.karigarLessWt);
  if (grossChanged || (krLess !== 0 && gross !== 0)) line.karigarNetWt = text(gross - krLess, 3);

  const net = n(line.netWt);
  const ght = n(line.ghtWt);
  // Fine (:4008-4067): worked when Net, Touch or West changed or Touch + West is 0; a typed Fine survives other edits.
  const purity = n(line.touch) + n(line.westPct);
  const fineInputsChanged =
    net !== n(previous.netWt) ||
    n(line.touch) !== n(previous.touch) ||
    n(line.westPct) !== n(previous.westPct);
  if (purity === 0 || fineInputsChanged || isBlank(line.fineWt))
    line.fineWt = text(purity === 0 ? net + ght : net !== 0 ? ((net + ght) * purity) / 100 : 0, 3);
  // KrFine (:4082-4159): KrNwt by the karigar's purity, KrNwt itself without one; a KrNwt of 0 that did not move
  // leaves the figure of the row.
  const krPurity = n(line.karigarTouch) + n(line.karigarWestPct);
  const krNet = n(line.karigarNetWt);
  if (krPurity === 0) {
    if (krNet !== n(line.karigarFine)) line.karigarFine = text(krNet, 3);
  } else if (krNet !== 0) line.karigarFine = text((krNet * krPurity) / 100, 3);
  else if (n(previous.karigarNetWt) !== 0) line.karigarFine = '0';

  // ItAmt by RATE_TYPE (:4163-4196), only for a row with Rate and Fine: P pieces, 1 per 10 g, K per kg, anything else per gram; Math.Round(x, 0).
  const rate = n(line.rate);
  if (rate !== 0 && n(line.fineWt) !== 0) {
    const basis =
      line.rateType === 'P'
        ? n(line.pcs) * rate
        : line.rateType === '1'
          ? net * (rate / 10)
          : line.rateType === 'K'
            ? net * (rate / 1000)
            : net * rate;
    line.amount = roundHalfEven(basis, 0).toFixed(2);
  }

  // Lbr% derives the rate from the item rate (:4200-4220).
  if (n(line.labourPct) !== 0 && rate !== 0)
    line.labourRate = text(
      roundHalfEven((rate * n(line.labourPct)) / 100, settings.labourRateDecimals),
      settings.labourRateDecimals,
    );

  // L Type of a row that has an item: the company setting (:3413).
  if (isBlank(line.labourType) && line.itCode.trim()) line.labourType = settings.companyLabourType;

  // LbrAmt by L Type (:4228-4270); a row with no labour rate keeps the amount typed in the cell.
  const lbrRate = n(line.labourRate);
  if (lbrRate !== 0) {
    const withGht = net + (settings.labourIncludesGhat ? ght : 0);
    const basis =
      line.labourType === 'P'
        ? n(line.pcs) * lbrRate
        : line.labourType === 'N'
          ? withGht * lbrRate
          : line.labourType === 'K'
            ? ((net + ght) * lbrRate) / 1000
            : gross * lbrRate;
    line.labourAmount = roundHalfEven(basis, 0).toFixed(2);
  }
  return line;
}
