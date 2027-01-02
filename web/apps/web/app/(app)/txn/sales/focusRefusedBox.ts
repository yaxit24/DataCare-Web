import type { RefObject } from 'react';
import { focusSaleGridCell } from '../../../../components/SaleItemRowExtras';
import { SALE_GRID_COLUMN } from '../../../../components/SaleItemsGrid';
import { saleRefusalBox } from '../../../../lib/saleRefusalFocus';
import { EMPLOYEE_ROW } from '../../../../lib/saleTotalsWalk';
import { focusSaleTotals } from './SaleSettlementPanel';
import type { Line } from './saleLine';

/** SAL-553: the cursor goes to the box the refusal is about, once the form is open again. */
export function focusRefusedBox(
  message: string,
  lines: readonly Line[],
  party: RefObject<HTMLElement | null>,
): void {
  const box = saleRefusalBox(message, [...lines]);
  if (!box) return;
  window.requestAnimationFrame(() => {
    if (box === 'party') party.current?.querySelector('input')?.focus();
    else if (box === 'employee') focusSaleTotals(EMPLOYEE_ROW);
    else focusSaleGridCell(box.tag, SALE_GRID_COLUMN.tagNo);
  });
}
