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
      ['fine-jv-metal', 'Item Type'],
    ]) {
      expect(page).toContain(`<label htmlFor="${id}">${label}</label>`);
      expect(page).toContain(`id="${id}"`);
    }
    // The typed date box draws its own caption label (htmlFor the id) and carries it as the accessible name.
    expect(page).toContain('id="fine-jv-date"');
    expect(page).toContain('label="Vch Date"');
    expect(page).toContain('ariaLabel="Employee"');
    expect(page).toContain('entity="employees"');
    expect(page).toContain('mainBooks={FINE_JV_MAIN_BOOKS}');
    expect(page).toContain("const FINE_JV_MAIN_BOOKS = ['FINE JV'];");
  });

  it('draws the desktop header clock: read-only Time then Day beside the date, never a cursor stop (TR_CONTRA.cs:1126-1143, U216)', () => {
    // mTime sits at x 378 and mDay at x 458, right of mVchDate (x 297) and left of Item Type (x 551, :1092-1143, :1206-1215).
    const at = (marker: string) => page.indexOf(marker);
    expect(at('id="fine-jv-date"')).toBeLessThan(at('<ContraClockBoxes'));
    expect(at('<ContraClockBoxes')).toBeLessThan(at('id="fine-jv-metal"'));
    // The boxes are the shared ones (read-only, Time then Day, never a cursor stop: contraClock.test.ts), given the
    // date the form was cleared with or the voucher was saved with; a typed date leaves it (:2369, FJV-009).
    expect(page).toContain('<ContraClockBoxes time={time} date={dayDate} />');
  });

  it('opens with the clock the server issues and saves a new voucher with it (VCH_TIME = mVchDate + mTime, :2800-2801, U216)', () => {
    expect(page).toContain("useContraClock('/fine-jv/clock')");
    // A create carries the clock; an edit keeps the saved one and names none.
    expect(page).toContain(
      '...(loadedVch ? { expectedVersion: version } : time ? { vchTime: time } : {})',
    );
    // A saved voucher shows its own clock, and the one CLEAR_DATA behind a save, an edit included, Delete and New
    // asks again (TR_CONTRA.cs:2367-2368, :2349-2418; U242).
    expect(page).toContain("showClock(String(d.vchTime ?? ''))");
    expect(page.match(/restartClock\(\)/g)?.length).toBe(1);
  });

  it('leaves Ctrl+Enter and Cmd+Enter to the shell in every Enter handler of the screen (review of PR 391)', () => {
    // Item Type, row 1's Cr/Dr and the fine cells are the handlers that prevent the default of an Enter.
    expect(page).not.toContain("e.key !== 'Enter'");
    expect(page.match(/plainEnter\(e\)/g)?.length).toBe(3);
  });

  it('has the desktop < and > voucher buttons, which press Down and Up in the Vch No box (TR_CONTRA.cs:1231-1254, :3227-3234, U214)', () => {
    expect(page).toContain('<ContraStepButtons numberBox={vchNoRef}');
    const at = page.indexOf('id="fine-jv-vch-no"');
    expect(page.slice(page.lastIndexOf('<', at), page.indexOf('/>', at))).toContain(
      'ref={vchNoRef}',
    );
    // At the left of the action bar, ahead of + Add line, as the desktop draws them at the left of PnlBotam.
    expect(page.indexOf('<ContraStepButtons')).toBeLessThan(page.indexOf('+ Add line'));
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

  it('saves the Ac Name cell as typed, prefilled from the master, and uses the desktop confirmations (U264)', () => {
    // Ac Name is an editable grid cell (TR_CONTRA.cs:2070-2075) that the account pick fills (:1974); Save writes the
    // cell to CONTRA_DATA.AC_NAME (:2783, :2835) and so ROJ_MEL_DATA.AC_NAME (Ac_Rojmel.cs:342-344).
    expect(page).toContain("onChange={(code) => setRow(i, { acCode: code, acName: '' })}");
    expect(page).toContain("setRow(i, { acName: String(picked.name || '') });");
    const cell = page.slice(page.indexOf('aria-label={`Ac Name row ${i + 1}`}'));
    expect(cell).toMatch(
      /^aria-label=\{`Ac Name row \$\{i \+ 1\}`\}\s+value=\{r\.acName\}\s+maxLength=\{50\}\s+onChange=\{\(e\) => setRow\(i, \{ acName: contraTyped\(e\.target\.value\) \}\)\}/,
    );
    expect(cell.slice(0, cell.indexOf('/>'))).not.toContain('readOnly');
    const payload = page.slice(
      page.indexOf('lines: filled.map'),
      page.indexOf('const saved = loadedVch'),
    );
    // Sent as typed (to the 50-character column); a blank cell is left to the server's master name.
    expect(payload).toContain('...(r.acName.trim() ? { acName: r.acName.slice(0, 50) } : {}),');
    expect(page).toContain("window.confirm('This Row Record will Removed permantley ?')");
    // The shared delete: Lock Date, right, then the question (TR_CONTRA.cs:2951-2959).
    expect(page).toContain("useVoucherDelete(FORM, '/fine-jv', coBook)");
    expect(read('lib/cashBankEntry.ts')).toContain('Are You Sure To Delete This Voucher now?');
    expect(page).toContain('setNotice(DELETE_SUCCESS)');
    expect(read('lib/cashBankEntry.ts')).toContain("DELETE_SUCCESS = 'Delete Success.'");
    // The save button (data-save-mnemonic) now comes from the shared ActionBar.
    expect(page).toContain('<ActionBar');
    expect(read('components/ActionBar.tsx')).toContain('data-save-mnemonic');
  });

  it('follows the TR_CONTRA key rules: capitals without apostrophes, Item Type enters the grid, later sides read-only (U107, U108)', () => {
    // TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) governs the description box.
    expect(page).toContain('setRow(i, { itDesc: contraTyped(e.target.value) })');
    // cboItemTyp_KeyDown (:3419-3429) enters grid row 1.
    const itemType = page.slice(
      page.indexOf('id="fine-jv-metal"'),
      page.indexOf('<option value="G">'),
    );
    expect(itemType).toContain('if (!plainEnter(e)) return;');
    // Unconditionally: the desktop handler does not look at the voucher (:3419-3429), a reopened both-sides one included.
    expect(itemType).toContain("focusLabel('Cr/Dr row 1')");
    expect(itemType).not.toContain('bothSides');
    // Only row 1 has an editable Cr/Dr (:1625-1631); the others are read-only boxes.
    expect(page).toContain('aria-label="Cr/Dr row 1"');
    expect(page).toMatch(/aria-label=\{`Cr\/Dr row \$\{i \+ 1\}`\}\s+value=\{r\.crdr\}\s+readOnly/);
    // Both fine cells hold a box, so Enter walks CrFine then DrFine (:2032-2068).
    expect(page).toContain("aria-label={`${column === 'cr' ? 'CrFine' : 'DrFine'} row ${i + 1}`}");
    expect(page).toContain('onKeyDown={(e) => fineKey(e, i, column)}');
  });

  it('keeps row 1 reachable in a reopened voucher paired with rows on both sides (TR_CONTRA.cs:2467, :3419-3429, :1625-1631)', () => {
    // Row 1's Cr/Dr is never disabled: Item Type Enter enters it, and only rows below row 1 are read-only (:1628-1631).
    const rowOneSide = page.slice(
      page.indexOf('aria-label="Cr/Dr row 1"'),
      page.indexOf('<option value="DR">'),
    );
    expect(rowOneSide).not.toContain('disabled');
    // Editing it in that shape changes the cell only: Save writes from grid row 2 (:2761), row 1 is read back from the
    // mirrors, so the later rows keep the sides they were saved with.
    expect(page).toContain('bothSides ? setRow(0, { crdr: side }) : setFirstSide(side)');
    // Row 1's two sums are boxes the cursor stops in, so Enter walks CrFine then DrFine as in every other row.
    expect(page).toContain("aria-label={`${column === 'cr' ? 'CrFine' : 'DrFine'} row 1`}");
    expect(page).toContain('fineKey(e, 0, column, shownValue)');
  });

  it('shows the desktop F1 help with CrFine and DrFine (TR_CONTRA.cs:3135-3156, B109)', () => {
    // Every voucher of the book, read a page at a time (engineering standards section 3: lists are paginated).
    expect(page).toContain('readFineJvList(get, coBook)');
    expect(page).not.toContain('`/fine-jv/list?coBook=');
    expect(page).toContain('<FineJvF1List rows={f1}');
    // F1 opens the help; the recent list stays a toggle, as on Contra Entry.
    expect(page).not.toContain('openKey={numberKeys.listKey}');
  });

  it('uses WCAG-AA-safe colors for screen success feedback and sidebar group labels', () => {
    expect(css).toContain('--ok: #187344;');
    expect(css).toContain('color: #8297ad;');
  });

  it('opens with one row and a Vch No that waits for a double click, and says nothing about the totals (TR_CONTRA.cs:1417, :2371, :2692-2694, :3204-3206; FJV-003, FJV-023, FJV-041)', () => {
    expect(page).toContain("useState<Row[]>([blankRow('DR')])");
    expect(page).toContain('readOnly={!numberOpen}');
    expect(page).toContain('onDoubleClick={() => setNumberOpen(true)}');
    expect(page).not.toContain('must equal');
    expect(page).not.toContain('Balanced');
  });

  it('clears to the next number after every save, an edit included, Delete and New (CLEAR_DATA, TR_CONTRA.cs:2349-2418, :2396-2404, :2417; U242)', () => {
    expect(page).toContain(
      "useNextVoucherNo(\n    'CONTRA_DATA',\n    coBook,\n    loadedVch,\n    result?.vchNo,\n  )",
    );
    expect(page).toContain('numberAfterSave({ vchNo: saved.vchNo, edited: !!loadedVch }, nextNo)');
    expect(page).toContain('clearEntry();');
    expect(page).toContain('setVchDate(todayLocal())');
    expect(page).toContain('if (!loadedVch && nextNo) offer(nextNo)');
    // A late answer never replaces a typed number or an opened voucher's (lib/voucherNoBox, voucherNoBox.test.ts).
    expect(page).toContain('onChange={(e) => numberBox.type(e.target.value)}');
    expect(page).toContain('setFocusTick((tick) => tick + 1)');
    expect(page).toContain('useVoucherNoBox(vchNoRef)');
    expect(page).toContain('numberBox.write(next);');
    expect(page).toContain('Number(vchNo) === Number(nextNo) ? true : loadFineJv(vchNo)');
  });

  it("sends Enter after DrFine to the next row's AcCode, past the read-only Cr/Dr, and Esc to Employee (:2061-2067, :2974-2994; U243)", () => {
    expect(page).toContain('focusLater(`AcCode row ${i + 2}`)');
    expect(page).not.toContain('focusLater(`Cr/Dr row ${i + 2}`)');
    // Esc leaves the cell and focuses Employee on a touched entry, and closes an untouched screen.
    expect(page).toContain('<form onSubmit={submit} onKeyDown={formKey}>');
    expect(page).toContain("if (e.key !== 'Escape' || e.defaultPrevented) return;");
    expect(page).toContain("if (!touched) router.push('/')");
    expect(page).toContain("else focusLabel('Employee')");
    // What counts as touched: a row edit, a removed row, row 1's side, the date, the metal and Employee.
    expect(page.match(/setTouched\(true\)/g)?.length).toBe(6);
  });
});
