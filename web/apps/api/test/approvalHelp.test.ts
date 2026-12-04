import { describe, expect, it } from 'vitest';
import { approvalExportSheet } from '../src/modules/tour/approvalHelp.js';
import { returnHeaderSource, returnLineSource } from '../src/modules/tour/approvalRows.js';

describe('Approval Isu / Rtn Excel export (btnExel_Click, TR_APR_ISU.cs:8194-8290)', () => {
  it('writes the visible grid columns 0-34 in column order with the desktop captions', () => {
    const sheet = approvalExportSheet('Approval Issu', [
      { itCode: 'R01', tagNo: 'T1', pcs: 1, grossWt: 10.5, netWt: 10, touch: 91.6, fineWt: 9.16 },
      { itCode: 'R02', tagNo: 'N', pcs: 2, grossWt: 5, netWt: 5, touch: 75, karigarName: 'K1' },
    ]);
    // Captions from TR_APR_ISU.cs:3066-3166, ordered by grid column index (0, 5, 6, 7-10, 13-34).
    expect(sheet.columns.map((column) => column.header)).toEqual([
      'Sr',
      'TagNo',
      'ItCode',
      'Counter',
      'Design',
      'Size',
      'HmId',
      'BagWt',
      'Pcs',
      'GrWt',
      'LsWt',
      'NetWt',
      'Ght%',
      'GhtWt',
      'Touch',
      'West%',
      'Fine',
      'ItRate',
      'ItAmt',
      'Lbr%',
      'LType',
      'LbrRate',
      'LbrAmt',
      'OthAmt',
      'Mrp',
      'LDisc%',
      'LDiscAmt',
      'NetAmt',
      'KrCode',
    ]);
    expect(sheet.rows[0]).toMatchObject({
      sr: 1,
      tagNo: 'T1',
      itCode: 'R01',
      grossWt: 10.5,
      fineWt: 9.16,
    });
    // A loose line (TAG_NO 'N') shows a blank tag, as DISPLAY_DATA does (:5857-5859).
    expect(sheet.rows[1]).toMatchObject({ sr: 2, tagNo: '', karigarName: 'K1', ghtPct: '' });
    expect(sheet.columns.find((column) => column.key === 'netWt')?.format).toBe('0.000');
  });
});

describe('Approval Rtn line source (TR_APR_ISU.cs:6133, :6174-6237)', () => {
  it('prefers the line own Isu No, then the voucher Isu No', () => {
    const header = returnHeaderSource(
      { origBook: 'TUR', origYear: '', origVchNo: '7' },
      '2026-2027',
    );
    expect(header).toEqual({ year: '2026-2027', book: 'TUR', no: '00007' });
    expect(
      returnLineSource(
        { itCode: 'A', isuNo: '3', isuDbcd: 'TU2', isuYrcd: '2025-2026' },
        header,
        '2026-2027',
      ),
    ).toEqual({
      year: '2025-2026',
      book: 'TU2',
      no: '00003',
    });
    expect(returnLineSource({ itCode: 'A' }, header, '2026-2027')).toEqual(header);
    expect(returnHeaderSource({ origBook: 'TUR', origVchNo: '' }, '2026-2027')).toBeUndefined();
    expect(returnLineSource({ itCode: 'A' }, undefined, '2026-2027')).toBeUndefined();
  });
});
