import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createVoucherNoBox, nextAfterSave } from '../lib/voucherNoBox';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

/**
 * B38: the desktop writes the book's next number into Voucher No inside CLEAR_DATA, before the operator can touch the box
 * (TR_SALE.cs:14197-14208, TR_CASH.cs:2674-2683, TR_CONTRA.cs:2396-2404). The web reads it from the server, so the
 * answer may arrive after the operator typed or a voucher was opened; it must then leave the box alone. Each case replays
 * the order React applies the updates in: `offer` runs when its queued update is applied, which can be after a newer
 * write (an effect of an earlier render flushing late).
 */
describe('Voucher No box: the late next number (lib/voucherNoBox)', () => {
  it('fills a box the screen just cleared, on open and after a save', () => {
    const box = createVoucherNoBox();
    expect(box.offer('', '00007')).toBe('00007');
    // After a save the screen writes the number it computed; the read's answer refreshes it.
    let value = box.write('00008');
    value = box.offer(value, '00008');
    expect(value).toBe('00008');
    expect(box.offer(value, '00009')).toBe('00009');
  });

  it('never replaces a number the operator typed before the answer came (typing fast after open)', () => {
    const box = createVoucherNoBox();
    const value = box.type('00001');
    expect(box.offer(value, '00002')).toBe('00001');
    // Typed after a save, before the refresh read answered.
    box.write('00015');
    const typed = box.type('00014');
    expect(box.offer(typed, '00015')).toBe('00014');
  });

  it('keeps an emptied box empty once the operator cleared it by hand', () => {
    const box = createVoucherNoBox();
    box.write('00003');
    expect(box.offer(box.type(''), '00003')).toBe('');
  });

  it('never replaces an opened voucher, even when the answer is applied after the open (report zoom)', () => {
    // Zoom from the Ledger Report: the open of 00013 and the next-number answer 00014 race; the answer's update is
    // applied last (the screenshot of the CI failure showed "Update #00013" with 00014 in the box).
    const box = createVoucherNoBox();
    const shown = box.show('00013');
    expect(box.offer(shown, '00014')).toBe('00013');
  });

  it('takes the next number again once the screen clears (New, Delete, a save)', () => {
    const box = createVoucherNoBox();
    box.show('00013');
    expect(box.offer(box.write(''), '00014')).toBe('00014');
    box.type('12');
    expect(box.offer(box.write('00014'), '00015')).toBe('00015');
  });

  it('keeps a number a screen set directly, without type(), that is not the one written', () => {
    // Screens that set the box themselves (a loaded sale through setVoucherLookup) keep their number.
    const box = createVoucherNoBox();
    box.write('00002');
    expect(box.offer('00001', '00003')).toBe('00001');
    expect(box.offer('00002', '00003')).toBe('00003');
  });

  it('after a save the box holds the next number in the same update as the clear, never blank (MAX + 1)', () => {
    // A new voucher that took the book's next number: one after it.
    expect(nextAfterSave(4, '00004')).toBe('00005');
    // A typed number below the last leaves the book's next number where it was.
    expect(nextAfterSave(2, '00011')).toBe('00011');
    // Saved before the first read answered.
    expect(nextAfterSave(7, '')).toBe('00008');
    // An edit of an old voucher keeps the book's next number.
    expect(nextAfterSave(3, '00011')).toBe('00011');
    // An edit of 00001 in a book first read empty: never 00001 again, which Load would take for the new entry.
    expect(nextAfterSave(1, '00001')).toBe('00002');
    // The read after the save still corrects it when another operator saved meanwhile.
    const box = createVoucherNoBox();
    const value = box.write(nextAfterSave(4, '00004'));
    expect(box.offer(value, '00006')).toBe('00006');
    const hook = read('lib/useSaleNextNumber.ts');
    expect(hook).toContain('const value = nextAfterSave(vchNo, known.current);');
    expect(hook).toContain('setVoucherLookup(box.write(value));');
    expect(read('app/(app)/txn/tag-opening/page.tsx')).toContain('next.clear(saved.vchNo);');
  });

  it('a read that returns after the operator typed over the after-save number leaves the typed number', () => {
    const box = createVoucherNoBox();
    // Save of 00001 (an edit): the clear writes 00002; the operator types 00001 to Load it; the stale read lands late.
    box.write(nextAfterSave(1, '00001'));
    const typed = box.type('00001');
    expect(box.offer(typed, '00002')).toBe('00001');
    expect(box.offer(typed, '00001')).toBe('00001');
    // Also when the operator typed the very number the clear wrote, then the read answers another.
    box.write('00005');
    const same = box.type('00005');
    expect(box.offer(same, '00006')).toBe('00005');
  });

  it('is what every screen that writes the next number into the box uses', () => {
    for (const path of [
      'components/PaymentForm.tsx',
      'app/(app)/txn/contra/page.tsx',
      'app/(app)/txn/fine-jv/page.tsx',
    ]) {
      const page = read(path);
      expect(page, path).toContain('useVoucherNoBox(');
      expect(page, path).toContain('if (!loadedVch && nextNo) offer(nextNo)');
      expect(page, path).toContain('onChange={(e) => numberBox.type(e.target.value)}');
      expect(page, path).not.toContain('setVoucherLookup');
    }
    // New reads the next number again (every CLEAR_DATA takes MAX(VCH_NO) + 1 afresh), so a voucher saved meanwhile by
    // another operator or through the API is counted.
    for (const path of [
      'components/PaymentForm.tsx',
      'app/(app)/txn/contra/page.tsx',
      'app/(app)/txn/fine-jv/page.tsx',
    ])
      expect(read(path), path).toContain('numberBox.write(nextNo);\n    rereadNextNo();');
    expect(read('lib/cashBankNextNumber.ts')).toContain(
      '[table, coBook, loadedVch, savedVchNo, reads, returns]',
    );
    const hook = read('lib/useSaleNextNumber.ts');
    expect(hook).toContain('`${savedVchNo}:${reads}`');
    expect(hook).toContain('setVoucherLookup((current) => box.offer(current, nextNo))');
    const sales = read('app/(app)/txn/sales/page.tsx');
    // The box is SaleVoucherNo (SAL-404); it hands every typed number to the same hook.
    expect(sales).toContain('onType: next.type');
    expect(read('app/(app)/txn/sales/SaleVoucherNo.tsx')).toContain(
      'onChange={(e) => onType(e.target.value)}',
    );
    expect(sales).toContain("next.reset(loadedVchNo ? '' : nextNo)");
    // Tag Split's late listing answer, as Tag Cancel's, leaves a typed or opened number alone.
    for (const path of ['components/TagSplitForm.tsx', 'components/TagCancelForm.tsx'])
      expect(read(path), path).toContain('if (numberTouched.current === touched) setVoucherNo(');
  });
});
