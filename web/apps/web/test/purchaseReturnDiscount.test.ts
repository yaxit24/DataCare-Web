import { expect, it } from 'vitest';
import {
  blankReturnTotals,
  enterDiscountPct,
  returnDiscount,
} from '../components/PurchaseReturnTotals';

it('B355: the discount amount of a percent stands when the percent is emptied (TR_KR_ISU.cs:6452-6455)', () => {
  const typed = { ...blankReturnTotals(), discountPct: '2' };
  expect(returnDiscount(typed, 200)).toBe('4.00');
  const emptied = { ...enterDiscountPct(typed, 200), discountPct: '' };
  expect(returnDiscount(emptied, 200)).toBe('4.00');
});
