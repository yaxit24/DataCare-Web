import { describe, expect, it } from 'vitest';
import { proposedTaxRow, screenTaxProposal, type TaxScreen } from '../lib/bookTaxProposal';

/**
 * B397: a new voucher's tax follows the book ON THE SCREEN. TR_KR_ISU proposes TAX_MAST code 10 only from the form's
 * own book, on a 'T' book (CLEAR_DATA, TR_KR_ISU.cs:4396, :4505-4521); TR_PURC the same, never on 043/044
 * (TR_PURC.cs:12017-12058).
 */
const BOOKS = [
  { CO_BOOK: 'PRT', BOOK_TYPE: 'T' },
  { CO_BOOK: 'PRN', BOOK_TYPE: null },
  { CO_BOOK: '043', BOOK_TYPE: 'T' },
];
const TAXES = [
  { code: '05', pct: 5 },
  { code: '10', pct: 3 },
];

describe('proposedTaxRow', () => {
  it('code 10 on a T book, none on any other book, the URD books or without code 10', () => {
    expect(proposedTaxRow('T', 'PRT', TAXES)).toEqual({ code: '10', pct: '3' });
    expect(proposedTaxRow(' t ', 'PRT', TAXES)).toEqual({ code: '10', pct: '3' });
    expect(proposedTaxRow(null, 'PRN', TAXES)).toEqual({ code: '', pct: '0' });
    expect(proposedTaxRow('F', 'PRN', TAXES)).toEqual({ code: '', pct: '0' });
    expect(proposedTaxRow('T', '043', TAXES)).toEqual({ code: '', pct: '0' });
    expect(proposedTaxRow('T', 'PRT', [{ code: '05', pct: 5 }])).toEqual({ code: '', pct: '0' });
  });
});

describe('screenTaxProposal', () => {
  it('reads the book on the screen at the moment it is applied, not the book a caller started with', () => {
    // The race of B397: a proposal started on PRT (the tax list answering, a Cancel after an await) and applied after
    // the operator chose PRN. The screen object is the one the page updates; the proposal reads it when it lands.
    const screen: TaxScreen = { book: 'PRT', loadedVchNo: '' };
    expect(screenTaxProposal(screen, BOOKS, TAXES)).toEqual({ code: '10', pct: '3' });
    screen.book = 'PRN';
    expect(screenTaxProposal(screen, BOOKS, TAXES)).toEqual({ code: '', pct: '0' });
    screen.book = 'PRT';
    expect(screenTaxProposal(screen, BOOKS, TAXES)).toEqual({ code: '10', pct: '3' });
  });

  it('proposes nothing over an opened voucher, which keeps its stored tax', () => {
    expect(screenTaxProposal({ book: 'PRT', loadedVchNo: '00012' }, BOOKS, TAXES)).toBeNull();
    expect(screenTaxProposal({ book: 'PRN', loadedVchNo: '00012' }, BOOKS, TAXES)).toBeNull();
  });

  it('no tax while the books or the tax list are not read yet, or with no book', () => {
    expect(screenTaxProposal({ book: 'PRT', loadedVchNo: '' }, [], TAXES)).toEqual({
      code: '',
      pct: '0',
    });
    expect(screenTaxProposal({ book: 'PRT', loadedVchNo: '' }, BOOKS, [])).toEqual({
      code: '',
      pct: '0',
    });
    expect(screenTaxProposal({ book: '', loadedVchNo: '' }, BOOKS, TAXES)).toEqual({
      code: '',
      pct: '0',
    });
  });
});
