const KEY = 'sale-return-party';
export interface SaleReturnParty {
  acCode: string;
  acName: string;
}

/**
 * SAL-150, TR_SALE.cs:6493-6499: the Sales Return opened from a bill takes its party. The party travels in the new tab's
 * copy of the session storage, not in its address. The desktop also hands the bill's number, which it only looks up in
 * PR_DATA for a return already made (TR_SALE_RTN.cs:15144); no return is stored there, so it always opens a new one.
 */
export function openSaleReturnOf({ acCode, acName }: SaleReturnParty): void {
  if (acCode.trim()) sessionStorage.setItem(KEY, JSON.stringify({ acCode, acName }));
  window.open('/txn/sale-return', '_blank');
  sessionStorage.removeItem(KEY);
}

/** The party handed over, once. */
export function takeSaleReturnParty(): SaleReturnParty | null {
  const stored = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return stored ? (JSON.parse(stored) as SaleReturnParty) : null;
}
