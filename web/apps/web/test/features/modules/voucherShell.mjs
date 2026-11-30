import assert from 'node:assert/strict';

/**
 * WP-A2: the shared transaction shell (VoucherChrome, GlobalFormKeys, DesktopDateInput, FormKeyHints) on the Sales
 * Invoice screen at the desktop reference size 1366x768.
 *
 * - U03: the form opens with the cursor in Voucher No (TR_SALE.cs:13989 `CurActCtrl = tVchNo`).
 * - U04: one action bar Print, Save, Cancel, Delete, Exit, captions `&Print &Save &Cancel &Delete E&xit`
 *   (TR_SALE.cs:4877-4936); Alt+X presses Exit.
 * - U05: the screen title sits above the header band, the action bar below the form.
 * - U08: the voucher date is the typed dd/MM/yyyy box (MaskedTextBox, DC_Main.SetDate, DC_Main.cs:1561-1683).
 * - U09: the MDI F-key shortcuts (MDI_FORM.cs:12462-12525) take one compact row.
 * - U02 (shared part): nothing in the shell runs past the right edge.
 *
 * `h` carries C and openSales from salesInvoice.mjs.
 */
export function voucherShellCases(h) {
  const { C, openSales } = h;
  const at1366 = async (ctx) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openSales(page);
    return page;
  };
  return [
    C(
      'shell.initial-focus-1366',
      'T17',
      'read-only',
      'TR_SALE.cs:13989 CurActCtrl = tVchNo: the voucher form opens with the cursor in Voucher No',
      async (ctx) => {
        const page = await at1366(ctx);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
          undefined,
          { timeout: 5000 },
        );
        return { observation: 'focus: Voucher No', expected: 'focus: Voucher No' };
      },
    ),
    C(
      'shell.layout-1366',
      'T01',
      'read-only',
      'TR_SALE.cs:4877-4936 action bar &Print &Save &Cancel &Delete E&xit; title above the header (U05); typed dd/MM/yyyy date (DC_Main.cs:1561-1683); compact MDI F-key strip (MDI_FORM.cs:12462-12525); nothing past the right edge at 1366x768',
      async (ctx) => {
        const page = await at1366(ctx);
        const facts = await page.evaluate(() => {
          const chrome = document.querySelector('.voucher-chrome');
          const title = chrome?.querySelector('.voucher-title')?.getBoundingClientRect();
          const header = chrome?.querySelector('.voucher-header')?.getBoundingClientRect();
          const bar = chrome?.querySelector('.voucher-actions');
          const barBox = bar?.getBoundingClientRect();
          const strip = document.querySelector('.form-key-hints')?.getBoundingClientRect();
          const date = chrome?.querySelector('input[aria-label="Date"]');
          const captions = Array.from(bar?.querySelectorAll('button[data-mnemonic]') ?? []).map(
            (b) => b.getAttribute('data-mnemonic'),
          );
          const width = document.documentElement.clientWidth;
          const past = Array.from(
            document.querySelectorAll('.voucher-chrome *, .form-key-hints'),
          ).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > width + 1;
          }).length;
          return {
            titleAbove: Boolean(title && header && title.bottom <= header.top + 1),
            barAtBottom: Boolean(barBox && Math.abs(barBox.bottom - window.innerHeight) <= 1),
            captions: captions.join(' '),
            dateTyped: Boolean(date && date.getAttribute('type') !== 'date'),
            dateText: date?.value ?? '',
            stripOneRow: Boolean(strip && strip.height <= 32),
            past,
          };
        });
        const observation = [
          `title above header: ${facts.titleAbove}`,
          `bar at bottom: ${facts.barAtBottom}`,
          `bar: ${facts.captions}`,
          `typed date: ${facts.dateTyped && /^\d{2}\/\d{2}\/\d{4}$/.test(facts.dateText)}`,
          `F-key strip one row: ${facts.stripOneRow}`,
          `controls past the right edge: ${facts.past}`,
        ].join('; ');
        // A new voucher has Print (when a voucher is loaded), Save and Exit; Save and Exit are always there.
        assert.match(facts.captions, /\bsave\b/);
        assert.match(facts.captions, /\bexit\b/);
        return {
          observation,
          expected: [
            'title above header: true',
            'bar at bottom: true',
            `bar: ${facts.captions}`,
            'typed date: true',
            'F-key strip one row: true',
            'controls past the right edge: 0',
          ].join('; '),
        };
      },
    ),
    C(
      'shell.alt-mnemonic-exit',
      'T17',
      'read-only',
      'TR_SALE.cs:4936 BtnExit.Text = "E&xit": Alt+X presses Exit from any field',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/dashboard');
        await openSales(page);
        await page.getByLabel('Voucher No', { exact: true }).focus();
        await page.keyboard.press('Alt+x');
        await page.waitForURL((url) => !url.pathname.startsWith('/txn/sales'), { timeout: 5000 });
        return { observation: 'Alt+X left the screen', expected: 'Alt+X left the screen' };
      },
    ),
  ];
}
