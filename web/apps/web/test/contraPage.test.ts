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
 * (U212, U214, U216, U217). The behaviour itself is proved in the browser (features/modules/contraEntryKeys.mjs); these
 * checks pin the wiring to the desktop lines it copies.
 */
describe('Contra Entry page (TR_CONTRA)', () => {
  it('Enter in the voucher date enters grid row 1, column 1, which is the Cr/Dr cell (TR_CONTRA.cs:3247-3281, U212)', () => {
    // The typed DesktopDateInput carries the accessible name "Voucher date" and moves on only after DC_Main.SetDate accepted the text.
    const date = element('label="Voucher date"');
    expect(date).toContain("onAdvance={() => focusLabel('Dr/Cr row 1')}");
    // A chord is the shell's (Ctrl+Enter submits, KeyboardNav): the box itself ignores Ctrl/Cmd/Alt+Enter.
    // A date the box cannot read keeps the cursor (DC_Main.SetDate sets RongDate, :3267-3269): commit() returns null, no advance.
    const box = readFileSync(join(__dirname, '..', 'components/DesktopDateInput.tsx'), 'utf8');
    expect(box).toContain('if (event.ctrlKey || event.metaKey || event.altKey) return;');
    expect(box).toContain('if (commit() != null) onAdvance?.();');
    expect(box).toContain('aria-label={label}');
  });

  it('Enter on row 1 Cr/Dr goes on to AcCode, the next cell of the grid (TR_CONTRA.cs:2032-2075, U212)', () => {
    const side = element('aria-label="Dr/Cr row 1"', '</select>');
    // Not every Enter: Ctrl+Enter and Cmd+Enter still reach the shell and submit the form (review of PR 391).
    expect(side).toContain('if (!plainEnter(e)) return;');
    expect(side).toContain("focusLabel('Account row 1')");
  });

  it('leaves Ctrl+Enter and Cmd+Enter to the shell in every Enter handler of the screen', () => {
    // The row 1 side and the amount cells are the page's handlers that prevent the default of an Enter; the date box
    // (components/DesktopDateInput.tsx) skips the chords itself, asserted above.
    expect(page).not.toContain("e.key !== 'Enter'");
    expect(page.match(/plainEnter\(e\)/g)?.length).toBe(2);
  });

  it('shows the shared read-only Time and Day boxes, which never take the cursor (TabIndex 1132 and 1133, TR_CONTRA.cs:1126-1143, U212)', () => {
    // components/ContraClock.tsx draws them read-only with tabIndex -1 (contraClock.test.ts); Day follows the date box.
    expect(page).toContain('<ContraClockBoxes time={time} date={dayDate} />');
  });

  it('opens with the clock the server issues and saves a new voucher with it (VCH_TIME = mVchDate + mTime, :2800-2801, U216)', () => {
    expect(page).toContain("useContraClock('/contra/clock')");
    // A create carries the clock; an edit keeps the saved one and names none.
    expect(page).toContain(
      '...(loadedVch ? { expectedVersion: version } : time ? { vchTime: time } : {})',
    );
    // A saved voucher shows its own clock, and the one CLEAR_DATA behind a save, Delete and Cancel asks again
    // (TR_CONTRA.cs:2367-2368, :2349-2418; U242).
    expect(page).toContain("showClock(String(d.vchTime ?? ''))");
    expect(page.match(/restartClock\(\)/g)?.length).toBe(1);
  });

  it('draws the boxes right of the date and left of Employee, as mTime and mDay sit right of mVchDate (TR_CONTRA.cs:1092-1143, U216)', () => {
    const at = (marker: string) => page.indexOf(marker);
    expect(at('aria-label="Voucher date"')).toBeLessThan(at('<ContraClockBoxes'));
    expect(at('<ContraClockBoxes')).toBeLessThan(at('ariaLabel="Employee"'));
  });

  it('says nothing about unequal totals before Save (TR_CONTRA.cs:2692-2697, CON-042)', () => {
    expect(page).not.toContain('Dr must equal Cr');
    expect(page).not.toContain('Balanced');
  });

  it('opens with one row and a Voucher No that waits for a double click (TR_CONTRA.cs:1417, :2371, :3204-3206; CON-003, CON-020)', () => {
    expect(page).toContain('useState<Row[]>([blankRow()])');
    expect(page).toContain('setRows([blankRow()]);');
    expect(element('aria-label="Voucher No"')).toContain('readOnly={!numberOpen}');
    expect(element('aria-label="Voucher No"')).toContain(
      'onDoubleClick={() => setNumberOpen(true)}',
    );
  });

  it('has the desktop < and > voucher buttons, which press Down and Up in the Vch No box (TR_CONTRA.cs:1231-1254, :3227-3234, U214)', () => {
    expect(page).toContain('<ContraStepButtons numberBox={vchNoRef}');
    expect(element('aria-label="Voucher No"')).toContain('ref={vchNoRef}');
    // At the left of the action bar, ahead of + Add line, as the desktop draws them at the left of PnlBotam.
    expect(page.indexOf('<ContraStepButtons')).toBeLessThan(page.indexOf('+ Add line'));
  });

  it('clears to the next number after every save, an edit included, Delete and Cancel (CLEAR_DATA, TR_CONTRA.cs:2349-2418, :2396-2404, :2417; U242)', () => {
    // The number the next save takes is the same walk Cash/Bank uses, over CONTRA_DATA, written as the box's value.
    expect(page).toContain(
      "useNextVoucherNo(\n    'CONTRA_DATA',\n    coBook,\n    loadedVch,\n    res?.vchNo,\n  )",
    );
    expect(page).toContain('numberAfterSave({ vchNo: saved.vchNo, edited: !!loadedVch }, nextNo)');
    // The one CLEAR_DATA body runs after a save and behind Delete and Cancel: date today, grid blank, no voucher open.
    expect(page).toContain('clearEntry();');
    expect(page).toContain('setVchDate(todayLocal())');
    expect(page).toContain('if (!loadedVch && nextNo) offer(nextNo)');
    // A late answer never replaces a typed number or an opened voucher's (lib/voucherNoBox, voucherNoBox.test.ts).
    expect(page).toContain('onChange={(e) => numberBox.type(e.target.value)}');
    // The box takes the cursor, and a number the screen wrote stays selected so the next key types over it.
    expect(page).toContain('setFocusTick((tick) => tick + 1)');
    expect(page).toContain('useVoucherNoBox(vchNoRef)');
    expect(page).toContain('numberBox.write(next);');
    // Enter on the number the next save takes is a new entry, not a "voucher not found".
    expect(page).toContain('Number(vchNo) === Number(nextNo) ? true : loadContra(vchNo)');
  });
});
