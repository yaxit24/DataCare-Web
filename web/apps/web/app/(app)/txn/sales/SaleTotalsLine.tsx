import type { ReactNode } from 'react';

/** Label and amount (column 3); the credit note and UPI rows have a first figure in column 1 (:14131, :14138). */
export type SaleTotalsRow = [label: string, amount: number, first?: number];

/**
 * SAL-526, U483: one row of the totals grid MSG2_TOTAL with its label and 0.00 (TR_SALE.cs:17726-17875): the boxes the
 * operator types in, or the amount alone where the desktop's cell is locked. Os Amt is red while owing.
 */
export function SaleTotalsLine({ row, children }: { row: SaleTotalsRow; children?: ReactNode }) {
  const [label, amount, first] = row;
  return (
    <div className={`tile totals-line${children ? '' : ' locked'}`}>
      <div className="muted">{label} :</div>
      {children}
      <div
        className="big kpi"
        style={label === 'Os Amt' ? { color: amount > 0 ? 'var(--err)' : 'var(--ok)' } : undefined}
      >
        {first ? `${first.toFixed(2)} / ` : ''}
        {amount.toFixed(2)}
      </div>
    </div>
  );
}
