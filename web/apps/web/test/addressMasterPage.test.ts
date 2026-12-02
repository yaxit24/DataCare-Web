import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) =>
  readFileSync(join(__dirname, '..', 'app/(app)/masters/addresses', file), 'utf8');
const page = read('page.tsx');
const bar = read('AddressActionBar.tsx');
// The masters' shared bar (Party and Item use it too): the buttons come from the shell list there.
const shared = readFileSync(
  join(__dirname, '..', 'app/(app)/masters', 'MasterActionBar.tsx'),
  'utf8',
);

/**
 * The Address master's action bar (U111; MS_ADD_MAST.cs:2960-3018, PnlBotam). The five buttons come from the shell's one
 * list, `VOUCHER_ACTION_BAR` in lib/voucherMnemonics.ts (captions, order, accelerator letters), not from a hand-written copy of
 * VoucherChrome's buttons, and the page may not grow: it was 771 lines before WP-M1F and is over the 600-line limit
 * (engineering-standards §9).
 */
describe('Address master page: the action bar is rendered from the shell list', () => {
  it("maps VOUCHER_ACTION_BAR into the five buttons, in the masters' shared component", () => {
    expect(page).toContain("from './AddressActionBar'");
    expect(bar).toContain("from '../MasterActionBar'");
    expect(shared).toContain("from '../../../lib/voucherMnemonics'");
    expect(shared).toContain('VOUCHER_ACTION_BAR.map(');
  });
  it('does not repeat the shell list by hand', () => {
    for (const file of [page, bar, shared]) {
      for (const action of ['print', 'save', 'cancel', 'delete', 'exit'])
        expect(file).not.toContain(`data-mnemonic="${action}"`);
      expect(file).not.toMatch(/<u>[PSCDX]<\/u>/);
    }
  });
  it('is no longer than it was', () => {
    // The count `wc -l` gives: the newline that ends the file is not a line.
    const lines = page.split('\n').length - (page.endsWith('\n') ? 1 : 0);
    expect(lines).toBeLessThanOrEqual(771);
  });
});
