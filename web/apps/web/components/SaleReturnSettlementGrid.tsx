import type { SaleReturnSettlement } from '@datacare/core';
import type { BalanceLabel } from '../lib/acBalance';

const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Ac Cr Amt (the items taken back), Ac Dr Amt (the items given), their difference and the party's balance with this
 * voucher, between the employee's boxes and the totals grid (TR_SALE_RTN tAcCrAmt, tAcDrAmt, LClAmt, :16306-16330).
 */
export function SaleReturnAccountFigures({
  settlement,
  closing,
}: {
  settlement: SaleReturnSettlement;
  closing: BalanceLabel;
}) {
  const difference = Math.abs(settlement.returnedNet - settlement.issuedNet);
  return (
    <div className="return-figures">
      <div className="field">
        <label htmlFor="sale-return-ac-cr">Ac Cr Amt</label>
        <input id="sale-return-ac-cr" readOnly value={money(settlement.returnedNet)} />
      </div>
      <div className="field">
        <label htmlFor="sale-return-ac-dr">Ac Dr Amt</label>
        <input id="sale-return-ac-dr" readOnly value={money(settlement.issuedNet)} />
      </div>
      <div className="muted" data-testid="sale-return-side">
        {money(difference)} : {settlement.side === 'payment' ? 'Cr Amt' : 'Dr Amt'}
      </div>
      <div aria-label="Closing balance" data-tone={closing.tone} style={{ fontWeight: 600 }}>
        {closing.text}
      </div>
    </div>
  );
}
