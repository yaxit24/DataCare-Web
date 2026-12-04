import { roundHalfEven } from '@datacare/core';
import { resolveTaxPolicyTx, type ResolvedTaxPolicy } from '../shared/taxPolicy.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * The sale's hallmark charge and its tax (SL_DATA.HM_AMT, HM_TAX_CODE, HM_TAX_PRC, HM_TAX_AMT). Kept out of sales.ts
 * (size budget).
 *
 * - HM_AMT. TR_SALE_HM derives it from the lines: `Math.Round(MSG_TOT[0, 32], 0)`, the sum of each line's HmAmt cell
 *   (grid column 32, saved as SL_DETL.HM_AMT; TR_SALE_HM.cs:13833, :6351, :11264). When any line carries its own
 *   charge (`hallmarkCharge`) the header is that rounded sum; otherwise it is the typed `hallmarkAmount`, as the
 *   Sales Invoice sends it.
 * - Its tax. The Hm Tax row has its own tax, picked by name from the TAX_MAST header rows (TR_SALE_HM.cs:13484-13525),
 *   stored as HM_TAX_CODE and HM_TAX_PRC (:11082-11084) and reopened from them (:10442-10444); the amount is
 *   `Math.Round(HM_AMT × HM_TAX_PRC / 100, MsTaxRof)` (:13836). Sales_Ledr posts leg 12 to that code's TAX_AC
 *   (Ac_Ledr.cs:101, `A.HM_TAX_CODE = D.TAX_CODE ... D.SR_NO = 0`) and Sales_GST writes its component rows
 *   (Ac_Tax.cs:98-102). With no code the rate is the typed `hmTaxPct` or the bill rate, as before.
 * - `SALES_WITH_HMTAX` gates the tax: the company switch that opens TR_SALE_HM for the Sales menu (MDI_FORM.cs:7922;
 *   P4 in sales.ts). The charge itself always posts.
 */
export interface SaleHallmark {
  amount: number;
  taxPct: number;
  tax: number;
  /** The tax split as the web posts it: CGST rounded, SGST the rest; IGST whole inter-state. */
  cgst: number;
  sgst: number;
  igst: number;
  /** HM_TAX_CODE, '' when the tax was not chosen by code. */
  code: string;
  /** The code's TAX_AC; null to post with the bill's tax account. */
  taxAc: string | null;
  /** The code's component rows (SGST/CGST/IGST); null when the tax was not chosen by code. */
  components: ResolvedTaxPolicy['components'] | null;
}

export async function saleHallmarkTx(
  tx: any,
  scope: VoucherScope,
  p: {
    acCode: string;
    hallmarkAmount?: number;
    hmTaxCode?: string;
    hmTaxPct?: number;
    taxRatePct: number;
    lines: ReadonlyArray<{ hallmarkCharge?: unknown }>;
    taxApplies: boolean;
    interState: boolean;
    roundTax: (value: number) => number;
    /** The bill's amount rounding, for a typed header charge. */
    roundAmount: (value: number) => number;
  },
): Promise<SaleHallmark> {
  const charged = p.lines.filter((line) => line.hallmarkCharge != null);
  const amount = charged.length
    ? roundHalfEven(
        charged.reduce((sum, line) => sum + (Number(line.hallmarkCharge) || 0), 0),
        0,
      )
    : p.roundAmount(Number(p.hallmarkAmount) || 0);
  const code = p.taxApplies ? String(p.hmTaxCode ?? '').trim() : '';
  let taxPct = p.taxApplies ? Number(p.hmTaxPct ?? p.taxRatePct) : 0;
  let taxAc: string | null = null;
  let components: SaleHallmark['components'] = null;
  if (code) {
    const policy = await resolveTaxPolicyTx(tx, scope, {
      acCode: p.acCode,
      taxPct: 0,
      taxCode: code,
    });
    taxPct = policy.taxPct;
    taxAc = policy.taxAc;
    components = policy.components;
  }
  const tax = p.roundTax((amount * taxPct) / 100);
  const cgst = p.interState ? 0 : p.roundTax(tax / 2);
  const sgst = p.interState ? 0 : p.roundTax(tax - cgst);
  const igst = p.interState ? tax : 0;
  return { amount, taxPct, tax, cgst, sgst, igst, code, taxAc, components };
}
