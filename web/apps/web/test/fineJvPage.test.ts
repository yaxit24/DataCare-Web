import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
const page = read('app/(app)/txn/fine-jv/page.tsx');
const css = read('app/globals.css');

describe('Fine Jv Entry page (TR_CONTRA in FINE JV mode)', () => {
  it('labels every header control with the desktop caption (TR_CONTRA.cs:1107-1372)', () => {
    for (const [id, label] of [
      ['fine-jv-vch-no', 'Vch No'],
      ['fine-jv-year', 'Year'],
      ['fine-jv-location', 'Location'],
      ['fine-jv-date', 'Vch Date'],
      ['fine-jv-metal', 'Item Type'],
    ]) {
      expect(page).toContain(`<label htmlFor="${id}">${label}</label>`);
      expect(page).toContain(`id="${id}"`);
    }
    expect(page).toContain('ariaLabel="Employee"');
    expect(page).toContain('entity="employees"');
    expect(page).toContain('mainBooks={FINE_JV_MAIN_BOOKS}');
    expect(page).toContain("const FINE_JV_MAIN_BOOKS = ['FINE JV'];");
  });

  it('is the desktop grid: Sr, Cr/Dr, AcCode, Ac Name, It Desc, CrFine and DrFine (TR_CONTRA.cs:1426-1446)', () => {
    for (const header of ['Sr', 'Cr/Dr', 'AcCode', 'Ac Name', 'It Desc', 'CrFine', 'DrFine'])
      expect(page).toContain(
        `<th${header === 'CrFine' || header === 'DrFine' ? ' className="num"' : ''}>${header}</th>`,
      );
    for (const label of ['Cr/Dr row', 'It Desc row', 'Fine row'])
      expect(page).toContain('aria-label={`' + label + ' ${i + 1}`}');
    expect(page).toContain('ariaLabel={`AcCode row ${i + 1}`}');
    expect(page).toContain('aria-label="CrFine total"');
    expect(page).toContain('aria-label="DrFine total"');
  });

  it('keeps account names server-resolved and uses the desktop confirmations', () => {
    const payload = page.slice(
      page.indexOf('lines: filled.map'),
      page.indexOf('const saved = loadedVch'),
    );
    expect(payload).not.toContain('acName');
    expect(page).toContain("window.confirm('This Row Record will Removed permantley ?')");
    expect(page).toContain("window.confirm('Are You Sure To Delete This Voucher now?')");
    expect(page).toContain("setNotice('Delete Success.')");
    expect(page).toContain('data-save-mnemonic');
  });

  it('follows the TR_CONTRA key rules: capitals without apostrophes, Item Type enters the grid, later sides read-only (U107, U108)', () => {
    // TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) governs the description box.
    expect(page).toContain('setRow(i, { itDesc: contraTyped(e.target.value) })');
    // cboItemTyp_KeyDown (:3419-3429) enters grid row 1.
    const itemType = page.slice(
      page.indexOf('id="fine-jv-metal"'),
      page.indexOf('<option value="G">'),
    );
    expect(itemType).toContain("e.key !== 'Enter'");
    expect(itemType).toContain("focusLabel(bothSides ? 'AcCode row 1' : 'Cr/Dr row 1')");
    // Only row 1 has an editable Cr/Dr (:1625-1631); the others are read-only boxes.
    expect(page).toContain('aria-label="Cr/Dr row 1"');
    expect(page).toMatch(/aria-label=\{`Cr\/Dr row \$\{i \+ 1\}`\}\s+value=\{r\.crdr\}\s+readOnly/);
    // Both fine cells hold a box, so Enter walks CrFine then DrFine (:2032-2068).
    expect(page).toContain("aria-label={`${column === 'cr' ? 'CrFine' : 'DrFine'} row ${i + 1}`}");
    expect(page).toContain('onKeyDown={(e) => fineKey(e, i, column)}');
  });

  it('shows the desktop F1 help with CrFine and DrFine (TR_CONTRA.cs:3135-3156, B109)', () => {
    expect(page).toContain('`/fine-jv/list?coBook=${encodeURIComponent(coBook)}`');
    expect(page).toContain('<FineJvF1List rows={f1}');
    // F1 opens the help; the recent list stays a toggle, as on Contra Entry.
    expect(page).not.toContain('openKey={numberKeys.listKey}');
  });

  it('uses WCAG-AA-safe colors for screen success feedback and sidebar group labels', () => {
    expect(css).toContain('--ok: #187344;');
    expect(css).toContain('color: #8297ad;');
  });
});
