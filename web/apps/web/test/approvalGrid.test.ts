import { describe, expect, it } from 'vitest';
import {
  approvalLineFromApi,
  approvalLineInput,
  approvalLinesWithStableIds,
  approvalDiscountAmount,
  approvalNetAmount,
  blankApprovalLine,
} from '../components/ApprovalGrid';
import { approvalColumnTotal } from '../lib/approvalGridColumns';
import { approvalStoneInput } from '../lib/approvalStones';

const EMPTY_STONE = approvalStoneInput({});

describe('approval grid round trip', () => {
  it('reopens a stored zero-piece line as zero rather than the new-row default of one', () => {
    // TR_APR_ISU.cs:3414-3426 defaults only a newly added row; DISPLAY_DATA :5841-5913 restores ITM_PCS.
    expect(approvalLineFromApi({ itCode: 'GOLD', pcs: 0 }).pcs).toBe('0');
  });

  it('allocates new line and stone IDs above retained maxima', () => {
    // TR_APR_ISU.cs:3414-3421 appends after the stable grid serial instead of reusing a gap.
    const retained = { ...blankApprovalLine(), oldSrNo: '2' };
    expect(
      approvalLinesWithStableIds([retained, blankApprovalLine()]).map((line) => line.oldSrNo),
    ).toEqual(['2', '3']);
    expect(
      approvalLineInput(retained, [
        { isrNo: 2, itCode: 'DIA01', netAmount: 2 },
        { itCode: 'DIA01', netAmount: 3 },
      ]).stones,
    ).toEqual([
      { ...EMPTY_STONE, isrNo: 2, itCode: 'DIA01', netAmount: 2 },
      { ...EMPTY_STONE, isrNo: 3, itCode: 'DIA01', netAmount: 3 },
    ]);
  });

  it('sends the grid cells and stones the operator emptied, so an edit does not keep the saved ones', () => {
    // The desktop save deletes the rows and writes the grid (TR_APR_ISU.cs:6101-6258, :6330-6377): an emptied cell is
    // saved empty. The API keeps a field it does not get.
    const emptied = approvalLineInput({ ...blankApprovalLine(), itCode: 'GOLD', grossWt: '10' });
    expect(emptied).toMatchObject({
      grossWt: 10,
      lessWt: 0,
      labourAmount: 0,
      otherAmount: 0,
      designNo: '',
      karigarName: '',
      tagNo: '', // B353: the tag as well
      stones: [],
    });
    // The columns the grid does not show are left to the server.
    expect(emptied).not.toHaveProperty('lotNo');
    expect(emptied).not.toHaveProperty('itName');
    expect(emptied).not.toHaveProperty('reopened');
  });

  it('totals the filled rows only', () => {
    // MSG_TOT_FILL (TR_APR_ISU.cs:3359-3396): 10.500 + 2.250 = 12.750; the trailing row with its Pcs of 1 is no row (U261).
    const lines = [
      { ...blankApprovalLine(), itCode: 'A', pcs: '2', grossWt: '10.5' },
      { ...blankApprovalLine(), itCode: 'B', pcs: '3', grossWt: '2.25' },
      blankApprovalLine(),
    ];
    expect(approvalColumnTotal(lines, 'grossWt')).toBe(12.75);
    expect(approvalColumnTotal(lines, 'pcs')).toBe(5);
  });

  it('derives LDisc amount and displays NET_AMT at one decimal', () => {
    // TR_APR_ISU.cs:3936-3942: 20.05 × 10% = 2.01; 100.04 + 20.05 + .02 - 2.01
    // is formatted as 118.1 before save.
    const line = approvalLineFromApi({
      amount: 100.04,
      labourAmount: 20.05,
      otherAmount: 0.02,
      discountPct: 10,
    });
    expect(approvalDiscountAmount(line)).toBe(2.01);
    expect(approvalNetAmount(line)).toBe(118.1);
  });
});
