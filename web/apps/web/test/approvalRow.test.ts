import { describe, expect, it } from 'vitest';
import {
  approvalDiscountAmount,
  approvalLineFromApi,
  approvalLineInput,
  blankApprovalLine,
  importedApprovalRows,
  lineFromTag,
  reopenedApprovalRows,
  withNetAmount,
  type ApprovalLine,
} from '../components/ApprovalGrid';
import { DEFAULT_APPROVAL_ROW_SETTINGS, workApprovalRow } from '../lib/approvalRow';
import { applyApprovalStones } from '../lib/approvalStones';

/**
 * Approval Isu row arithmetic (B215). Expected values come from the desktop, TR_APR_ISU.cs CommPassTotal
 * (:3955-3992 Net, :4008-4067 Fine, :4184-4196 ItAmt, :4228-4270 LbrAmt) and the Win(2) example on desktop 018/00001:
 * Gr 5.25, Ls 0.25, Lbr 450 G gives Net 5.000, Fine 5.000, LbrAmt 2362 (2362.5 rounds half to even).
 */
const work = (patch: Record<string, string>, base = blankApprovalLine()) => {
  const next = { ...base, ...patch };
  return workApprovalRow(next, base, DEFAULT_APPROVAL_ROW_SETTINGS);
};

describe('the Net cell of an imported row (TR_APR_ISU.cs:7750-7753, :7814-7815, :6932-7028)', () => {
  const issue = [
    { itCode: 'ORG', isuNo: '00001', labourAmount: 100.25 },
    { itCode: 'ORG', isuNo: '00001', labourAmount: 50, mrp: 250.75 },
    { itCode: 'ORG', isuNo: '00001', labourAmount: 50 },
  ].map(approvalLineFromApi);

  it('is worked on row 1, the Mrp on another row, and empty without one', () => {
    const rows = importedApprovalRows(issue);
    expect(rows.map((row) => row.netAmount)).toEqual(['100.3', '250.75', '']);
    expect(rows.map((row) => approvalLineInput(row).netAsImported)).toEqual([
      undefined,
      true,
      true,
    ]);
  });

  it('is worked when the cursor enters the row', () => {
    const entered = withNetAmount(importedApprovalRows(issue)[1]!);
    expect(entered.netAmount).toBe('300.8');
    expect(approvalLineInput(entered)).not.toHaveProperty('netAsImported');
  });

  it('stays as saved on a reopened return, row 1 worked (:5960-5961)', () => {
    const saved = [
      { itCode: 'ORG', isuNo: '00001', labourAmount: 50, netAmount: 0 },
      { itCode: 'ORG', isuNo: '00001', labourAmount: 50, netAmount: 0 },
      { itCode: 'ORG', isuNo: '00001', labourAmount: 50, netAmount: 50 },
    ].map(approvalLineFromApi);
    const rows = reopenedApprovalRows(saved);
    expect(rows.map((row) => row.netAsImported)).toEqual(['', 'Y', '']);
    expect(rows[0]!.netAmount).toBe('50');
  });
});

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

/**
 * V17-02: KrNwt = GrWt - the karigar less weight, which is a cell of its own (col 43; NextDm TR_APR_ISU.cs:3975,
 * :4071-4078, :2973-2974, :5121), never the old gross less the old KrNwt.
 */
describe('the karigar weight of an approval row', () => {
  const gross = (line: ApprovalLine, grossWt: string) =>
    workApprovalRow({ ...line, grossWt }, line, DEFAULT_APPROVAL_ROW_SETTINGS);
  /** fillTag of the grid: the tag's cells, its stones, then CommPassTotal. */
  const picked = (value: Record<string, unknown>, stones: Array<Record<string, string>> = []) => {
    const filled = lineFromTag(blankApprovalLine(), value);
    return workApprovalRow(
      applyApprovalStones(filled, stones),
      filled,
      DEFAULT_APPROVAL_ROW_SETTINGS,
    );
  };

  it('a loose piece that comes with KrNwt 0: 5 g changed to 6 g gives 6.000, not 1.000', () => {
    const loose = picked({ code: 'N', IT_CODE: 'ORG', ITM_GWT: 5, ITM_NWT: 5, KR_NET_WT: 0 });
    expect(gross(loose, '6')).toMatchObject({ karigarNetWt: '6', karigarFine: '6' });
  });

  it('a row typed by hand has its gross as KrNwt and KrFine', () => {
    const typed = { ...blankApprovalLine(), itCode: 'ORG' };
    expect(gross(typed, '6')).toMatchObject({ karigarNetWt: '6', karigarFine: '6' });
  });

  it('a partial return of 4 g gives 4.000 whatever KrNwt the issue saved', () => {
    for (const karigarNetWt of [0, 1, 6]) {
      const issue = approvalLineFromApi({ itCode: 'ORG', grossWt: 6, netWt: 6, karigarNetWt });
      expect(gross(issue, '4')).toMatchObject({ karigarNetWt: '4', karigarFine: '4' });
    }
  });

  it('a tag with KR_OTH_WT 0.250 keeps it: 5.000 gives 4.750, 6.000 gives 5.750 and its fine', () => {
    const tag = picked({
      code: 'T1',
      IT_CODE: 'GR22',
      ITM_GWT: 5,
      ITM_NWT: 5,
      KR_NET_WT: 4.75,
      KR_OTH_WT: 0.25,
      KR_TOUCH: 92,
    });
    expect(tag).toMatchObject({ karigarNetWt: '4.75', karigarFine: '4.37' });
    // 5.750 x 92 / 100 = 5.290.
    expect(gross(tag, '6')).toMatchObject({ karigarNetWt: '5.75', karigarFine: '5.29' });
  });

  it('karigar stones become the less weight, over the one of the tag (:7018-7022)', () => {
    const tag = picked(
      { code: 'T2', IT_CODE: 'GR22', ITM_GWT: 10, ITM_NWT: 9.7, KR_NET_WT: 0, KR_OTH_WT: 0.25 },
      [{ itCode: 'DIA01', conWt: '0.3', karigarConWt: '0.2' }],
    );
    expect(tag).toMatchObject({ karigarNetWt: '9.8', karigarFine: '9.8' });
    expect(gross(tag, '11')).toMatchObject({ karigarNetWt: '10.8', karigarFine: '10.8' });
  });

  it('a reopened row has only its stones to take off: the cell is not saved (:5871-5961)', () => {
    const saved = { itCode: 'GR22', tagNo: 'T1', grossWt: 5, netWt: 5, karigarNetWt: 4.75 };
    expect(gross(approvalLineFromApi(saved), '6').karigarNetWt).toBe('6');
    const withStones = approvalLineFromApi({ ...saved, stones: [{ karigarConWt: 0.25 }] });
    expect(gross(withStones, '6').karigarNetWt).toBe('5.75');
    expect(approvalLineInput(withStones)).not.toHaveProperty('karigarLessWt');
  });

  it('a KrNwt that is 0 and does not move leaves the karigar fine of the row', () => {
    const line = {
      ...blankApprovalLine(),
      grossWt: '5',
      netWt: '5',
      karigarTouch: '92',
      karigarFine: '4.6',
    };
    const priced = workApprovalRow({ ...line, rate: '100' }, line, DEFAULT_APPROVAL_ROW_SETTINGS);
    expect(priced.karigarFine).toBe('4.6');
  });
});
