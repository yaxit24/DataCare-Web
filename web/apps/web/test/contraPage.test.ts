import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
const page = read('app/(app)/txn/contra/page.tsx');

/** The JSX element that holds `marker`: from its opening `<` to its closing `/>` (or `end`). */
const element = (marker: string, end = '/>') => {
  const at = page.indexOf(marker);
  expect(at, `${marker} is on the page`).toBeGreaterThan(-1);
  return page.slice(page.lastIndexOf('<', at), page.indexOf(end, at));
};

/**
 * Contra Entry (TR_CONTRA in CONTRA mode): the keys and header boxes the Win(2) side-by-side run found different
 * (U212, U214, U217). The behaviour itself is proved in the browser (features/modules/contraEntryKeys.mjs); these checks
 * pin the wiring to the desktop lines it copies.
 */
describe('Contra Entry page (TR_CONTRA)', () => {
  it('Enter in the voucher date enters grid row 1, column 1, which is the Cr/Dr cell (TR_CONTRA.cs:3247-3281, U212)', () => {
    const date = element('aria-label="Voucher date"');
    expect(date).toContain("e.key !== 'Enter'");
    expect(date).toContain("focusLabel('Dr/Cr row 1')");
    // A chord is the shell's (Ctrl+Enter saves, KeyboardNav), and a date the box cannot read keeps the cursor (RongDate).
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'])
      expect(date).toContain(`e.${modifier}`);
    expect(date).toContain('if (vchDate)');
  });

  it('Enter on row 1 Cr/Dr goes on to AcCode, the next cell of the grid (TR_CONTRA.cs:2032-2075, U212)', () => {
    const side = element('aria-label="Dr/Cr row 1"', '</select>');
    expect(side).toContain("e.key !== 'Enter'");
    expect(side).toContain("focusLabel('Account row 1')");
  });

  it('shows the shared read-only Time and Day boxes, which never take the cursor (TabIndex 1132 and 1133, TR_CONTRA.cs:1126-1143, U212)', () => {
    // components/VoucherClock.tsx draws them read-only with tabIndex -1 (voucherClock.test.ts); Day follows the date box.
    expect(page).toContain('<VoucherClockBoxes time={time} date={vchDate} />');
  });

  it('draws the boxes right of the date and left of Employee, as mTime and mDay sit right of mVchDate (TR_CONTRA.cs:1092-1143, U216)', () => {
    const at = (marker: string) => page.indexOf(marker);
    expect(at('aria-label="Voucher date"')).toBeLessThan(at('<VoucherClockBoxes'));
    expect(at('<VoucherClockBoxes')).toBeLessThan(at('ariaLabel="Employee"'));
  });

  it('says Dr must equal Cr only once an amount exists: the desktop compares the totals on Save (TR_CONTRA.cs:2692-2697, U217)', () => {
    const chip = element("<span className={equal ? 'muted' : 'msg err'}", '</span>');
    // Wrapped in a test of the totals, so an empty form and the form after a save show nothing.
    const before = page.slice(0, page.indexOf("<span className={equal ? 'muted' : 'msg err'}"));
    expect(before.slice(before.lastIndexOf('+ Add line'))).toContain(
      "total('DR') !== 0 || total('CR') !== 0",
    );
    expect(chip).toContain("'Balanced ✓' : 'Dr must equal Cr'");
  });

  it('has the desktop < and > voucher buttons, which press Down and Up in the Vch No box (TR_CONTRA.cs:1231-1250, :3227-3234, U214)', () => {
    expect(page).toContain('<VoucherStepButtons numberBox={vchNoRef}');
    expect(element('aria-label="Voucher No"')).toContain('ref={vchNoRef}');
    // At the left of the action bar, ahead of + Add line, as the desktop draws them at the left of PnlBotam.
    expect(page.indexOf('<VoucherStepButtons')).toBeLessThan(page.indexOf('+ Add line'));
  });
});
