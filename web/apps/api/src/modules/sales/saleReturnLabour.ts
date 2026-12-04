import { saleReturnLabourAmount } from '@datacare/core';
import { isDesktopLabourType } from '../shared/labourDesktop.js';
import type { SaleLineInput } from './sales.js';

/**
 * A Sales Return line's labour by its LType, as both grids of TR_SALE_RTN compute it (B222, G202).
 *
 * The desktop grids keep the line's LType (G gross, N net, K per kilogram, P pieces) beside LbrRate and LbrAmt, and
 * compute LbrAmt = Math.Round(basis x LbrRate, 0) by that switch: the items given in CommPassTotal
 * (TR_SALE_RTN.cs:6922-6960), the items taken back in CommPassTotal_Pr (:4975-4993). A typed LbrAmt stays as typed and
 * gives the rate back (:7104-7144); an imported bill line keeps the sold line's LBR_TYPE, LBR_RATE and LBR_AMT
 * (tIsuNo_KeyDown, :16597-16602).
 *
 * The return writer therefore accepts the desktop code itself as `labourType`, with `labourRate` and, for a typed or
 * imported amount, `labourFixed`. The legacy vocabulary (`per_gram`, `per_piece`, `percentage`, `fixed`) keeps its
 * meaning. `computeLine` receives the amount as a fixed labour; LBR_TYPE and LBR_RATE are written from the line.
 */
export function returnLabourCode(line: Pick<SaleLineInput, 'labourType'>): string | undefined {
  const code = String(line.labourType ?? '')
    .trim()
    .toUpperCase();
  return isDesktopLabourType(code) ? code : undefined;
}

export function withReturnLabour(line: SaleLineInput, labourWithGhat: boolean): SaleLineInput {
  const code = returnLabourCode(line);
  if (!code) return line;
  const typed = line.labourFixed != null && String(line.labourFixed) !== '';
  const amount = typed
    ? Number(line.labourFixed) || 0
    : saleReturnLabourAmount(code, line, line.labourRate, labourWithGhat);
  return { ...line, labourType: 'fixed', labourFixed: amount };
}
