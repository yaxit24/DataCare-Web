'use client';
import { roundHalfEven, type HallmarkLine } from '@datacare/core';
import type { SaleTax } from '../../../../components/SaleTaxField';

/**
 * The Hm Amt and Hm Tax rows of TR_SALE_HM (MSG2_TOTAL rows 4 and 5).
 *
 * - Hm Amt is `Math.Round(MSG_TOT[0, 32], 0)`, the sum of the lines' HmAmt cells (TR_SALE_HM.cs:13833, :6351). A
 *   reopened bill whose lines carry no charge keeps its stored header figure.
 * - Hm Tax is picked by name from the TAX_MAST header rows, blank by default (TR_SALE_HM.cs:13484-13525); its amount
 *   is `Math.Round(Hm Amt × rate / 100, MsTaxRof)` (:13836). The row is there only when SALES_WITH_HMTAX is 'Y', the
 *   switch that makes the Sales menu open TR_SALE_HM (MDI_FORM.cs:7922); the server applies the same gate.
 */
export function hallmarkChargeOf(lines: HallmarkLine[], storedHeader: string): number {
  const charged = lines.filter((line) => line.hallmarkCharge.trim() !== '');
  if (!charged.length) return Number(storedHeader || 0);
  return roundHalfEven(
    charged.reduce((sum, line) => sum + Number(line.hallmarkCharge || 0), 0),
    0,
  );
}

export function HallmarkTaxField({
  tax,
  code,
  onChange,
  amount,
}: {
  tax: Pick<SaleTax, 'rows'>;
  code: string;
  onChange: (code: string) => void;
  amount: number;
}) {
  const listed = tax.rows.some((row) => row.code === code);
  const pct = tax.rows.find((row) => row.code === code)?.pct ?? 0;
  return (
    <>
      <div className="field">
        <label>Hm Tax</label>
        <select aria-label="Hm Tax" value={code} onChange={(e) => onChange(e.target.value)}>
          <option value="" />
          {code && !listed && <option value={code}>{code}</option>}
          {tax.rows.map((row) => (
            <option key={row.code} value={row.code}>
              {row.name || row.code}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Hm Tax Amt</label>
        <output data-testid="hallmark-hm-tax" style={{ display: 'block', minWidth: 80 }}>
          {pct ? `${pct}% · ` : ''}
          {amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </output>
      </div>
    </>
  );
}

/** The Hm Tax rate of a code, from the bill's tax list. */
export const hallmarkTaxPct = (tax: Pick<SaleTax, 'rows'>, code: string): number =>
  code ? (tax.rows.find((row) => row.code === code)?.pct ?? 0) : 0;
