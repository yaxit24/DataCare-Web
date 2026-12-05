/**
 * The pure line arithmetic of the purchase writer (fine, metal, labour, net) and the typed Tax Amt check, kept out of
 * `purchase.ts` (size ceiling). `purchase.ts` re-exports `lineFine` and `computeLine`.
 */
import { normalizePurchaseExplicitFine, purchaseLineAmounts } from '@datacare/core';
import { fineFor } from '../shared/finePolicy.js';
import type { RoundingPolicy } from '../shared/roundingPolicy.js';
import type { LineAmountType } from '../shared/settingsBehavior.js';
import type { PurchaseLineInput } from './purchase.js';
import { PurchaseValidationError } from './purchaseValidation.js';

/** Resolve a purchase line's 3dp fine: standard items use (net+ght)×(touch+west)/100;
 * old-gold/Kun inputs use the TR_PURC.cs:7310-7317 less-touch + Kun-fine policy. */
export function lineFine(line: PurchaseLineInput): number {
  const explicitFine = normalizePurchaseExplicitFine(line.fineWt);
  if (explicitFine != null) return explicitFine;
  const workflow =
    line.lesTouch != null || line.kunFine != null ? 'purchaseOldGold' : 'purchaseItem';
  return fineFor(workflow, line);
}

/** Compute a purchase line's metal/labour/net (pure). */
export function computeLine(
  line: PurchaseLineInput,
  policy?: RoundingPolicy,
  amountType: LineAmountType = '',
  /** CO_SET_NEW.LBR_WITH_GHT; defaults to the desktop's blank default of true. */
  labourWithGhat: boolean = true,
): {
  fine: number;
  metal: number;
  labour: number;
  net: number;
} {
  const fine = lineFine(line);
  const amounts = purchaseLineAmounts(
    {
      pieces: line.pcs,
      grossWt: line.grossWt,
      netWt: line.netWt,
      ghatWt: line.ghtWt,
      fineWt: fine,
      rate: line.rate,
      rateType: line.rateType,
      urdRateType: line.urdRateType,
      itemAmount: line.metalAmount,
      labourType: line.labourType,
      labourRate: line.labourRate,
      labourPct: line.labourPct,
      labourFixed: line.labourFixed,
      labourAmount: line.labourAmount,
      otherAmount: line.otherAmount,
    },
    amountType,
    policy,
    labourWithGhat,
  );
  return { fine, metal: amounts.item, labour: amounts.labour, net: amounts.net };
}

/** B217: a typed Tax Amt counts only on a bill that carries tax; it must be a finite, non-negative amount. */
export function typedPurchaseTax(value: number | undefined, taxPct: number): number | undefined {
  if (value == null || !taxPct) return undefined;
  if (!Number.isFinite(value) || value < 0)
    throw new PurchaseValidationError('taxAmount must be a non-negative amount');
  return value;
}
