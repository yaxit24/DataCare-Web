import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * What the Cash/Bank screen (`PaymentForm.tsx`) shows, against the desktop form (TR_CASH). The browser cases of
 * `features/modules/cashBankDesktopForm.mjs` drive the same rules.
 */
const read = (path: string) =>
  readFileSync(new URL(`../components/${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const form = read('PaymentForm.tsx');
const grid = read('CashBankGrid.tsx');

describe('the Cash/Bank form is the desktop form', () => {
  it('has the grid and no tick to choose it (TR_CASH.cs:1730-1828)', () => {
    expect(form).not.toContain('Multi-line');
    expect(form).toContain('{!webMode && (');
    expect(form).toContain("const webMode = mode === 'card' || mode === 'upi';");
  });

  it('shows the Mode box only where Card or UPI is on (D17), without a CHEQUE mode', () => {
    const box = form.slice(form.indexOf('{cardUpiShown && ('));
    expect(box.slice(0, box.indexOf('</select>'))).toContain('aria-label="Mode"');
    expect(form.match(/aria-label="Mode"/g)).toHaveLength(1);
    expect(form).not.toContain('CHEQUE</option>');
  });

  it('keeps Voucher No read-only until a double click (TR_CASH.cs:3428-3430)', () => {
    expect(form).toContain('readOnly={!numberOpen}');
    expect(form).toContain('onDoubleClick={() => setNumberOpen(true)}');
    // Locked or not, it has the cursor when the form opens (:2601); lib/initialFocus skips an unnamed read-only box.
    expect(form).toContain('data-initial-focus');
  });

  it('writes the weekday when the form clears or a voucher is shown, not as a date is typed (:2625, :2762)', () => {
    expect(form).toContain('<ContraClockBoxes time={entry.time} date={dayDate} />');
    const typed = form.slice(form.indexOf('function changeVoucherDate'));
    expect(typed.slice(0, typed.indexOf('\n  }\n'))).not.toContain('setDayDate');
  });

  it('has no PAN box (:2913-2925)', () => {
    expect(form).not.toMatch(/\bPAN\b/);
  });

  it('lets Ac Name be typed over, 50 letters, outside the Enter walk (:1940-1943)', () => {
    const cell = grid.slice(grid.indexOf('aria-label={`Line ${i + 1} name`}'));
    const input = cell.slice(0, cell.indexOf('/>'));
    expect(input).toContain('maxLength={50}');
    expect(input).toContain('tabIndex={-1}');
    expect(input).not.toContain('readOnly');
  });
});
