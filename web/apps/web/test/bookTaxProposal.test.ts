import { describe, expect, it } from 'vitest';
import {
  createTaxProposer,
  proposedTaxRow,
  screenTaxProposal,
  type TaxScreen,
} from '../lib/bookTaxProposal';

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

/** The proposer as useBookTaxProposal drives it; `applied` lists every proposal in the order it reached the screen. */
function screen() {
  const applied: Array<{ code: string; pct: string }> = [];
  const proposer = createTaxProposer(
    () => BOOKS,
    (proposed) => applied.push(proposed),
  );
  return { proposer, applied };
}
const NONE = { code: '', pct: '0' };
const GST3 = { code: '10', pct: '3' };

describe('createTaxProposer (useBookTaxProposal)', () => {
  it("ordering A: the list arrives, the book changes, then the list effect runs: the last proposal is the new book's", () => {
    // The list answer is drawn with PRT on the screen; its effect is queued. The operator picks PRN (chooseBook:
    // showBook + propose) before React runs that effect. The old effect proposed for the PRT of its render: 3 % on PRN.
    const { proposer, applied } = screen();
    proposer.showBook('PRT');
    proposer.propose(); // the opening pick, before the list: no code 10 yet
    proposer.showBook('PRN');
    proposer.propose();
    proposer.listArrived(TAXES); // the queued effect runs now
    expect(applied).toEqual([NONE, NONE, NONE]);
    expect(applied.at(-1)).toEqual(NONE);
    // What the old effect did: propose for the book it closed over.
    expect(proposedTaxRow('T', 'PRT', TAXES)).toEqual(GST3);
    // And the proposal still works: PRT chosen again proposes code 10.
    proposer.showBook('PRT');
    proposer.propose();
    expect(applied.at(-1)).toEqual(GST3);
  });

  it('ordering B: a clear that finishes after an await proposes for the book shown then', () => {
    const { proposer, applied } = screen();
    proposer.listArrived(TAXES);
    proposer.showBook('PRT');
    proposer.propose();
    proposer.showBook('PRN'); // chosen while /vouchers/neighbour is held
    proposer.propose();
    proposer.propose(); // newReturn after the await
    expect(applied).toEqual([GST3, NONE, NONE]);
  });

  it('(1) a tax the operator picked or typed stays through a late tax list; only the proposal follows the book', () => {
    const { proposer, applied } = screen();
    proposer.showBook('PRN');
    proposer.propose();
    proposer.touch(); // the operator picks code 10 / 3 % on the non-tax book
    proposer.listArrived(TAXES);
    expect(applied).toEqual([NONE]);
    // On the tax book too: a typed rate is not replaced by the late list.
    const other = screen();
    other.proposer.showBook('PRT');
    other.proposer.propose(); // no list yet: no tax
    other.proposer.touch();
    other.proposer.listArrived(TAXES);
    expect(other.applied).toEqual([NONE]);
    // A book chosen (or New / Cancel) proposes afresh, as CLEAR_DATA does.
    other.proposer.showBook('PRN');
    other.proposer.propose();
    other.proposer.showBook('PRT');
    other.proposer.propose();
    expect(other.applied).toEqual([NONE, NONE, GST3]);
  });

  it('(2) an opened voucher keeps its stored tax when a late answer arrives', () => {
    const { proposer, applied } = screen();
    proposer.showBook('PRT');
    proposer.showVoucher('00012');
    proposer.listArrived(TAXES);
    proposer.showBook('PRN');
    proposer.propose();
    expect(applied).toEqual([]);
    // Leaving it (New) proposes for the book on the screen again.
    proposer.showVoucher('');
    proposer.propose();
    expect(applied).toEqual([NONE]);
  });

  it('screenTaxProposal proposes nothing over a chosen tax', () => {
    expect(
      screenTaxProposal({ book: 'PRT', loadedVchNo: '', touched: true }, BOOKS, TAXES),
    ).toBeNull();
  });
});
