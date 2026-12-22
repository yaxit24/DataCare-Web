import { describe, expect, it } from 'vitest';
import { approvalDiscountAmount, blankApprovalLine } from '../components/ApprovalGrid';
import { DEFAULT_APPROVAL_ROW_SETTINGS, workApprovalRow } from '../lib/approvalRow';

/**
 * Approval Isu row arithmetic (B215). Expected values come from the desktop, TR_APR_ISU.cs CommPassTotal
 * (:3955-3992 Net, :4008-4067 Fine, :4184-4196 ItAmt, :4228-4270 LbrAmt) and the Win(2) example on desktop 018/00001:
 * Gr 5.25, Ls 0.25, Lbr 450 G gives Net 5.000, Fine 5.000, LbrAmt 2362 (2362.5 rounds half to even).
 */
const work = (patch: Record<string, string>, base = blankApprovalLine()) => {
  const next = { ...base, ...patch };
  return workApprovalRow(next, base, DEFAULT_APPROVAL_ROW_SETTINGS);
};

describe('workApprovalRow', () => {
  it('works Net, Fine and LbrAmt of the desktop example', () => {
    const row = work({ itCode: 'ORG', grossWt: '5.25', lessWt: '0.25', labourRate: '450' });
    expect(row.netWt).toBe('5');
    expect(row.fineWt).toBe('5');
    expect(row.labourType).toBe('G');
    expect(row.labourAmount).toBe('2362.00');
  });
  it('Fine is (Net + Ght) x (Touch + West) / 100', () => {
    const row = work({ netWt: '10', touch: '91.6' });
    expect(row.fineWt).toBe('9.16');
  });
  it('labour by L Type: P pcs, N net (+ght), K per kilo', () => {
    const base = { netWt: '10', grossWt: '10', ghtWt: '1', pcs: '3', labourRate: '100' };
    expect(work({ ...base, labourType: 'P' }).labourAmount).toBe('300.00');
    expect(work({ ...base, labourType: 'N' }).labourAmount).toBe('1100.00');
    expect(work({ ...base, labourType: 'K' }).labourAmount).toBe('1.00');
    const noGht = workApprovalRow(
      { ...blankApprovalLine(), ...base, labourType: 'N' },
      blankApprovalLine(),
      { ...DEFAULT_APPROVAL_ROW_SETTINGS, labourIncludesGhat: false },
    );
    expect(noGht.labourAmount).toBe('1000.00');
  });
  it('Lbr% gives the labour rate from the item rate (TR_APR_ISU.cs:4200-4207)', () => {
    // 6000 x 2.5 / 100 = 150 a gram; 10 g net on L Type N = 1500.
    const row = work({ netWt: '10', rate: '6000', labourPct: '2.5', labourType: 'N' });
    expect(row.labourRate).toBe('150');
    expect(row.labourAmount).toBe('1500.00');
  });
  it('item amount by rate type', () => {
    expect(work({ netWt: '10', rate: '6000' }).amount).toBe('60000.00');
    expect(work({ netWt: '10', rate: '60000', rateType: 'K' }).amount).toBe('600.00');
    expect(work({ netWt: '10', rate: '600', rateType: '1' }).amount).toBe('600.00');
    expect(work({ netWt: '1', pcs: '2', rate: '50', rateType: 'P' }).amount).toBe('100.00');
  });
  it('Fine is 0 for Net 0 with Touch, and a typed Fine survives a Rate edit', () => {
    expect(work({ touch: '91.6', ghtWt: '1' }).fineWt).toBe('0');
    const base = { ...blankApprovalLine(), netWt: '10', touch: '90', fineWt: '8' };
    const edited = workApprovalRow({ ...base, rate: '100' }, base, DEFAULT_APPROVAL_ROW_SETTINGS);
    expect(edited.fineWt).toBe('8');
    expect(edited.amount).toBe('1000.00');
  });
  it('no item amount without Fine', () => {
    expect(work({ rate: '100', pcs: '2', rateType: 'P' }).amount).toBe('');
  });
});

describe('approvalDiscountAmount', () => {
  const base = blankApprovalLine();
  it('discounts Mrp when Mrp is set (TR_APR_ISU.cs:4290-4297)', () => {
    expect(
      approvalDiscountAmount({ ...base, mrp: '1000', discountPct: '10', labourAmount: '500' }),
    ).toBe(100);
  });
  it('discounts the labour amount when Mrp is 0 (:3936-3941)', () => {
    expect(approvalDiscountAmount({ ...base, discountPct: '10', labourAmount: '500' })).toBe(50);
  });
});
