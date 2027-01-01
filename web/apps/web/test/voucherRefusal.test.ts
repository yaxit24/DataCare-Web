import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  NO_DELETE_FACTS,
  confirmVoucherDelete,
  deleteFactsFor,
  deleteFactsOf,
  orderDeleteQuestion,
  voucherDeleteRefusal,
} from '../lib/voucherRefusal';
import {
  BAR_REFUSAL_ACTION_SELECTOR,
  REFUSAL_SELECTOR,
  isRefusalAction,
  isSaveAction,
} from '../lib/shellMessage';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
const NO_RIGHTS = 'You Have No Rights.....';
const QUESTION = 'Are You Sure To Delete This Voucher now?';

describe('U493: the delete question of an order', () => {
  it('names the bill and the amount when the advance is in a bill, else it is the plain question', () => {
    for (const view of [null, {}, { advanceInBills: [] }])
      expect(orderDeleteQuestion(view)).toBe(QUESTION);
    const bills = [
      { bill: 'GST/12', amount: 150000 },
      { bill: 'SL 00013', amount: 0.5 },
    ];
    expect(orderDeleteQuestion({ advanceInBills: bills })).toBe(
      `The advance of this order is used: 1,50,000.00 in bill GST/12, 0.50 in bill SL 00013.\n\n${QUESTION}`,
    );
  });
});

describe('B377: Delete refuses before it asks (TR_SALE.cs:16124-16130)', () => {
  it('refuses without the delete right and never asks the question', () => {
    const refuse = vi.fn();
    const ask = vi.fn(() => true);
    expect(confirmVoucherDelete({ canDelete: false }, refuse, ask)).toBe(false);
    expect(refuse).toHaveBeenCalledWith(NO_RIGHTS);
    expect(ask).not.toHaveBeenCalled();
  });

  it('checks the Lock Date first, then the right, as the desktop does', () => {
    expect(
      voucherDeleteRefusal({ canDelete: false, lockDate: '2026-12-31', vchDate: '2026-12-01' }),
    ).toMatch(/^You Cant Save and Delete This Voucher Becouse Lock Date is = /);
    expect(
      voucherDeleteRefusal({ canDelete: false, lockDate: '2026-11-30', vchDate: '2026-12-01' }),
    ).toBe(NO_RIGHTS);
  });

  it("lets the voucher's own USER_DELETE stand in for the session right (UsDelete)", () => {
    expect(voucherDeleteRefusal({ canDelete: false, userDelete: true })).toBeNull();
  });

  it('asks the question with the right and returns its answer', () => {
    const refuse = vi.fn();
    expect(confirmVoucherDelete({ canDelete: true }, refuse, (q) => q === QUESTION)).toBe(true);
    expect(confirmVoucherDelete({ canDelete: true }, refuse, () => false)).toBe(false);
    expect(refuse).not.toHaveBeenCalled();
  });

  it("asks the screen's own question where it has one (MS_RATE.cs:2103)", () => {
    const ask = vi.fn(() => true);
    confirmVoucherDelete(
      { canDelete: true },
      vi.fn(),
      ask,
      'Are You Sure To Delete This Day Rate?',
    );
    expect(ask).toHaveBeenCalledWith('Are You Sure To Delete This Day Rate?');
  });

  it('every Lite voucher Delete that asked first now passes the check before its question', () => {
    // B393: each passes its read's facts (deleteFactsOf) and whether the rights are known.
    const sales = read('app/(app)/txn/sales/page.tsx');
    expect(sales).toContain('const facts = { canDelete, rightsKnown, vchDate, ...loadedFacts };');
    expect(sales).toContain('confirmVoucherDelete(facts, setErr)');
    expect(sales).toContain('setLoadedFacts(deleteFactsOf(view));');
    expect(sales).not.toContain("window.confirm('Are You Sure To Delete This Voucher now?')");
    const purchase = read('app/(app)/txn/purchase/page.tsx');
    expect(purchase.indexOf('...deleteFactsOf(loadedView),')).toBeGreaterThan(0);
    expect(purchase.indexOf('voucherDeleteRefusal({')).toBeLessThan(
      purchase.indexOf('loadedView?.tagUsedInSale) {'),
    );
    const ret = read('app/(app)/txn/sale-return/page.tsx');
    expect(ret).toContain('facts: deleteFactsOf(d),');
    expect(ret).toContain('rightsKnown: printGate.rightsKnown,');
    const order = read('app/(app)/txn/sales-order/page.tsx');
    expect(order).toContain('deleteFactsFor(printGate, f.vchDate, selected.original)');
    expect(order).not.toContain("!confirm('Are You Sure To Delete This Voucher now?')");
    const wh = read('components/WholesaleVoucherForm.tsx');
    expect(wh).toContain('setLoadedFacts(deleteFactsOf(view));');
    expect(wh).toContain('confirmVoucherDelete(facts, setError)');
    expect(wh).not.toContain("window.confirm('Are You Sure To Delete This Voucher now?')");
    expect(read('app/(app)/txn/daily-rate/page.tsx')).toContain(
      'confirmVoucherDelete({ canDelete, rightsKnown }, refuse, undefined, DELETE_DAY_QUESTION)',
    );
  });
});

describe('B377: a Print or Delete refusal is read at 1366x768 without scrolling', () => {
  /** A target whose closest() finds `found` for the selector given, as a click inside that button would. */
  const target = (found: string | null) => ({
    closest: (selector: string) => (found && selector === found ? {} : null),
  });

  it("pins the refusal after a press of the bar's Print or Delete, as after a save (U100)", () => {
    expect(BAR_REFUSAL_ACTION_SELECTOR).toContain('data-mnemonic="print"');
    expect(BAR_REFUSAL_ACTION_SELECTOR).toContain('data-mnemonic="delete"');
    expect(isRefusalAction('click', target(BAR_REFUSAL_ACTION_SELECTOR))).toBe(true);
    expect(isRefusalAction('submit', target(null))).toBe(true);
    // Save is still Save; the other buttons (Load, Cancel, Exit) are not watched.
    expect(isSaveAction('click', target(BAR_REFUSAL_ACTION_SELECTOR))).toBe(false);
    expect(isRefusalAction('click', target(null))).toBe(false);
    expect(isRefusalAction('keydown', target(BAR_REFUSAL_ACTION_SELECTOR))).toBe(false);
  });

  it('the shell watches with it, and the screens keep their own refusal boxes', () => {
    expect(read('components/ShellMessage.tsx')).toContain(
      'if (!isRefusalAction(event.type, target)) return;',
    );
    const bar = read('components/ActionBar.tsx');
    expect(bar).toContain('data-mnemonic="print"');
    expect(bar).toContain('data-mnemonic="delete"');
    expect(REFUSAL_SELECTOR).toBe('div.msg.err, p.msg.err');
    expect(read('app/(app)/txn/sales/page.tsx')).toContain(
      '{err && <div className="msg err">{err}</div>}',
    );
    expect(read('app/(app)/txn/purchase/page.tsx')).toContain(
      '{err && <div className="msg err">{err}</div>}',
    );
  });
});

describe('B378: Wh Sales puts the cursor back in Vch No once the Print Menu closes', () => {
  it('asks for Vch No after a save and waits for the Print Menu, as Sales does (lib/useNumberAfterSave)', () => {
    const wh = read('components/WholesaleVoucherForm.tsx');
    expect(wh).toContain('useNumberAfterSave(voucherNoRef, busy || !!savedNo)');
    expect(wh.indexOf('backToNumber();')).toBeGreaterThan(-1);
    expect(wh.indexOf('backToNumber();')).toBeLessThan(
      wh.indexOf("if (rights.canPrint) setSavedNo(saved.padStart(5, '0'));"),
    );
    expect(read('app/(app)/txn/sales/page.tsx')).toContain(
      'useNumberAfterSave(voucherNoRef, busy || !!billPrint.menu)',
    );
  });
});

describe('B393: Delete refuses only what the route refuses', () => {
  it('a voucher granted to the user (its own USER_DELETE) asks the question without the right, and goes on', () => {
    const refuse = vi.fn();
    const ask = vi.fn(() => true);
    const facts = { canDelete: false, rightsKnown: true, ...deleteFactsOf({ userDelete: true }) };
    expect(confirmVoucherDelete(facts, refuse, ask)).toBe(true);
    expect(ask).toHaveBeenCalledWith(QUESTION);
    expect(refuse).not.toHaveBeenCalled();
  });
  it('while the rights are not known (a failed /me) the question is asked: the route decides', () => {
    const refuse = vi.fn();
    const ask = vi.fn(() => true);
    expect(confirmVoucherDelete({ canDelete: false, rightsKnown: false }, refuse, ask)).toBe(true);
    expect(refuse).not.toHaveBeenCalled();
    // The Lock Date still comes first: the server would refuse it too.
    expect(
      voucherDeleteRefusal({
        canDelete: false,
        rightsKnown: false,
        lockDate: '2026-12-31',
        vchDate: '2026-12-01',
      }),
    ).toMatch(/Lock Date is = /);
  });
  it('known rights without the right and without the grant still refuse', () => {
    expect(voucherDeleteRefusal({ canDelete: false, rightsKnown: true, ...NO_DELETE_FACTS })).toBe(
      NO_RIGHTS,
    );
  });
  it('deleteFactsFor takes the form rights of either hook, the date box and the read', () => {
    expect(
      deleteFactsFor({ canDelete: false, rightsKnown: true }, '2026-12-01', { userDelete: true }),
    ).toEqual({
      canDelete: false,
      rightsKnown: true,
      vchDate: '2026-12-01',
      lockDate: '',
      userDelete: true,
    });
    expect(deleteFactsFor({ canDelete: true, known: false }, '', null).rightsKnown).toBe(false);
  });
  it('deleteFactsOf reads lockDate and userDelete of a voucher read, and nothing else', () => {
    expect(deleteFactsOf({ lockDate: '2026-03-31', userDelete: true, other: 1 })).toEqual({
      lockDate: '2026-03-31',
      userDelete: true,
    });
    expect(deleteFactsOf({ userDelete: 'Y' })).toEqual({ lockDate: '', userDelete: false });
    expect(deleteFactsOf(null)).toEqual(NO_DELETE_FACTS);
  });
});

describe('B394: Cash/Bank and Tag Opening after a failed /me: unknown rights ask, the route decides', () => {
  it('Cash/Bank (lib/cashBankDelete) checks the right only once it is known; the Lock Date still refuses', () => {
    const lib = read('lib/cashBankDelete.ts');
    expect(lib).toContain('const { canDelete, known: rightsKnown } = useFormRights(form);');
    expect(lib).toContain('voucherDeleteRefusal({ ...voucher, canDelete, rightsKnown })');
    expect(lib).not.toContain('deleteRefusal({ ...voucher, canDelete })');
    // The refusal it now returns for each case.
    const voucher = { lockDate: '', vchDate: '2026-12-01', userDelete: false };
    expect(voucherDeleteRefusal({ ...voucher, canDelete: false, rightsKnown: false })).toBeNull();
    expect(voucherDeleteRefusal({ ...voucher, canDelete: false, rightsKnown: true })).toBe(
      NO_RIGHTS,
    );
    expect(
      voucherDeleteRefusal({
        ...voucher,
        lockDate: '2026-12-31',
        canDelete: false,
        rightsKnown: false,
      }),
    ).toMatch(/^You Cant Save and Delete This Voucher Becouse Lock Date is = /);
    // Ctrl+D's row blank on a saved voucher asks too while the rights are unknown.
    expect(read('components/PaymentForm.tsx')).toContain(
      'if (loadedVch && deletion.rightsKnown && !deletion.canDelete)',
    );
  });

  it('Tag Opening asks while the rights are unknown; the Lock Date and a sold tag still refuse first', () => {
    const page = read('app/(app)/txn/tag-opening/page.tsx');
    expect(page).toContain(
      "const { canPrint, canDelete, known: rightsKnown } = useFormRights('Inventory/Tag Opening');",
    );
    expect(page).toContain(
      'voucherDeleteRefusal({ ...facts, vchDate, canDelete, rightsKnown }) ??',
    );
    expect(page.indexOf('voucherDeleteRefusal({ ...facts')).toBeLessThan(
      page.indexOf('(facts.sold ? DELETE_SOLD : null)'),
    );
    expect(page).not.toContain('deleteRefusal({ ...facts, vchDate, canDelete })');
  });
});
