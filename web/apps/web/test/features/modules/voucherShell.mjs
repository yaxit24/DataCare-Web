import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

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
 * WP-A2F:
 * - B121: Enter on the date moves on to Ref No and from there into the screen at the party, never onto the action
 *   bar (mVchDate_KeyDown TR_SALE.cs:17136-17160 / TR_PURC.cs:14441-14473 and tBillNo_KeyDown TR_SALE.cs:19450-19457 /
 *   TR_PURC.cs:15664-15671 send {TAB}; TabIndex Date 1, Ref No 2, party 3, button panel 15: TR_SALE.cs:4826, :5262,
 *   :5113, :4954).
 * - U100: a save refusal is shown at the top of the work area, as the desktop's MsgBox is in front of the form
 *   (TR_SALE.cs:15076-15094), not under the items grid.
 * - U101: the F-key strip fits one row at 1366 and 1512 px; shortcuts that do not fit are under More, as the desktop
 *   lists them all in its MenuShort drop-down (MDI_FORM.cs:5542-5627).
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
  /** The focused box, named by its aria-label or the caption of its field. */
  const focused = (page) =>
    page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return '(nothing)';
      return (
        element.getAttribute('aria-label') ||
        element.closest('.field')?.querySelector('label')?.textContent?.trim() ||
        element.tagName
      );
    });
  /** Press a key and wait (briefly) for the focus to leave the box it was in. */
  const pressAndFollow = async (page, key) => {
    const from = await focused(page);
    await page.keyboard.press(key);
    for (let i = 0; i < 20 && (await focused(page)) === from; i++) await page.waitForTimeout(100);
    return focused(page);
  };
  /** Voucher writes to the given API path, counted while a case runs. */
  const writesTo = (page, pattern) => {
    const seen = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET' && pattern.test(new URL(request.url()).pathname))
        seen.push(`${request.method()} ${new URL(request.url()).pathname}`);
    });
    return seen;
  };
  const salesCount = async (ctx) =>
    (await ctx.rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`))[0].n;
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
    C(
      'shell.date-enter-advances',
      'T17',
      'read-only',
      'B121. TR_SALE.cs:17136-17160 mVchDate_KeyDown: Enter runs SetDate and, on a valid date, SendKeys {TAB} to Ref No (tBillNo, TabIndex 2, :5262); tBillNo_KeyDown (:19450-19457) sends {TAB} to the party (tAcCode, TabIndex 3, :5113); the button panel is last (PnlBotam, TabIndex 15, :4954), so Enter in the header never presses Save',
      async (ctx) => {
        const page = await at1366(ctx);
        const writes = writesTo(page, /^\/api\/sales(\/|$)/);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
          undefined,
          { timeout: 5000 },
        );
        // Enter in the empty Voucher No box goes to the date (tVchNo_KeyDown → DISPLAY_DATA, TR_SALE.cs:17093-17096,
        // which focuses mVchDate for a new voucher, :14850).
        const steps = ['Voucher No'];
        for (let i = 0; i < 3; i++) steps.push(await pressAndFollow(page, 'Enter'));
        await page.waitForTimeout(500);
        const messages = await page.locator('.msg.err').count();
        const observation = `${steps.join(' → ')}; voucher writes: ${writes.length}; refusals shown: ${messages}`;
        const expected =
          'Voucher No → Date → Ref No → Party (AC_CODE); voucher writes: 0; refusals shown: 0';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'shell.date-enter-advances-purchase',
      'T17',
      'read-only',
      'B121. TR_PURC.cs:14441-14473 mVchDate_KeyDown: Enter runs SetDate and sends {TAB} to Ref No (tBillNo, TabIndex 2, :4638); tBillNo_KeyDown (:15664-15671) sends {TAB} to the supplier (tAcCode, TabIndex 3, :4506)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const writes = writesTo(page, /^\/api\/purchase(\/|$)/);
        await page.goto('/txn/purchase');
        await page.getByRole('heading', { name: 'Purchase Invoice', exact: true }).waitFor();
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
          undefined,
          { timeout: 5000 },
        );
        const steps = ['Voucher No'];
        for (let i = 0; i < 3; i++) steps.push(await pressAndFollow(page, 'Enter'));
        await page.waitForTimeout(500);
        const observation = `${steps.join(' → ')}; voucher writes: ${writes.length}`;
        const expected = 'Voucher No → Date → Ref No → Supplier (AC_CODE); voucher writes: 0';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'shell.refusal-at-top-1366',
      'T06',
      'refusal',
      'U100. A save refusal is a MsgBox in front of the form on the desktop (Interaction.MsgBox, TR_SALE.cs:15076-15094); the web shows the screen’s refusal at the top of the work area at 1366x768, not under the items grid, and Esc puts it back',
      async (ctx) => {
        const page = await at1366(ctx);
        const before = await salesCount(ctx);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill(PARTIES.local.code);
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await party.press('Enter');
        // No item line: the bottom bar's Save (always on screen) is refused.
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              /^\/api\/sales(\/|$)/.test(new URL(r.url()).pathname) &&
              r.request().method() === 'POST',
          ),
          page.locator('.voucher-actions button[data-mnemonic="save"]').click(),
        ]);
        assert.equal(response.status(), 400, await response.text());
        const refusal = page.locator('.msg.err');
        await refusal.waitFor();
        const where = () =>
          page.evaluate(() => {
            const box = document.querySelector('.msg.err')?.getBoundingClientRect();
            const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
            const bar = document.querySelector('.voucher-actions')?.getBoundingClientRect().top;
            const title = document.querySelector('.voucher-title')?.getBoundingClientRect();
            if (!box) return { shown: false };
            return {
              shown: box.top >= top - 1 && box.bottom <= (bar ?? window.innerHeight) + 1,
              atTop: box.top - top <= 2,
              // The shell makes room: nothing the operator saw before the refusal is under it.
              titleClear: Boolean(title && title.top >= box.bottom - 1),
            };
          });
        let facts = await where();
        for (let i = 0; i < 20 && !facts.shown; i++) {
          await page.waitForTimeout(100);
          facts = await where();
        }
        const text = (await refusal.innerText()).trim();
        await page.keyboard.press('Escape');
        const afterEsc = await where();
        const after = await salesCount(ctx);
        assert.equal(after, before, 'nothing written');
        const observation = `refused ${response.status()} "${text}"; shown at the top: ${facts.shown && facts.atTop}; title not covered: ${facts.titleClear}; after Esc on screen: ${afterEsc.shown}`;
        const expected = `refused 400 "${text}"; shown at the top: true; title not covered: true; after Esc on screen: false`;
        assert.equal(observation, expected);
        return { observation, expected, database: { before, after } };
      },
    ),
    C(
      'shell.fkey-strip-fits',
      'T01',
      'read-only',
      'U101. MDI_FORM.cs:5542-5627: the desktop lists every shortcut in its MenuShort drop-down; the web strip is one row that clips nothing at 1366 and 1512 px, and the shortcuts that do not fit are under More, where they still run',
      async (ctx) => {
        const { page } = await ctx.session();
        const facts = [];
        for (const [width, height, path] of [
          [1366, 768, '/txn/sales'],
          [1512, 982, '/txn/sales'],
          [1512, 982, '/masters/books'],
        ]) {
          await page.setViewportSize({ width, height });
          if (path === '/txn/sales') await openSales(page);
          else await page.goto(path);
          const strip = page.locator('nav.form-key-hints');
          await strip.waitFor();
          await page.waitForTimeout(300);
          const more = strip.getByRole('button', { name: 'More shortcuts', exact: true });
          const hasMore = (await more.count()) > 0 && (await more.isVisible());
          if (hasMore) await more.click();
          const seen = await page.evaluate(() => {
            const nav = document.querySelector('nav.form-key-hints');
            const box = nav.getBoundingClientRect();
            const keys = [...nav.querySelectorAll('button[aria-label]')]
              .filter((b) => /^(Ctrl\+)?F\d+: /.test(b.getAttribute('aria-label')))
              .filter((b) => b.getClientRects().length > 0);
            const clipped = keys.filter((b) => {
              const r = b.getBoundingClientRect();
              return r.right > box.right + 1 && !b.closest('[data-form-key-list]');
            }).length;
            return {
              rows: box.height <= 32 ? 1 : 2,
              scrolls: nav.scrollWidth > nav.clientWidth + 1,
              clipped,
              keys: new Set(keys.map((b) => b.getAttribute('aria-label').split(':')[0])).size,
            };
          });
          facts.push(
            `${width}px ${path}: one row ${seen.rows === 1}, clipped ${seen.clipped + (seen.scrolls ? 1 : 0)}, reachable ${seen.keys}/18`,
          );
        }
        // A shortcut under More still runs (the QA's clipped "Ctrl+F5 Bill-wise receipt", MDI_FORM.cs ShoCtrlF5BillRec).
        await page.setViewportSize({ width: 1366, height: 768 });
        await openSales(page);
        const strip = page.locator('nav.form-key-hints');
        const more = strip.getByRole('button', { name: 'More shortcuts', exact: true });
        if ((await more.count()) > 0 && (await more.isVisible())) await more.click();
        await page.getByRole('button', { name: 'Ctrl+F5: Bill-wise receipt', exact: true }).click();
        await page.waitForURL('**/txn/bill-to-bill', { timeout: 5000 });
        const observation = `${facts.join('; ')}; Ctrl+F5 opens Bill-wise receipt`;
        const expected = `${['1366px /txn/sales', '1512px /txn/sales', '1512px /masters/books']
          .map((p) => `${p}: one row true, clipped 0, reachable 18/18`)
          .join('; ')}; Ctrl+F5 opens Bill-wise receipt`;
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
  ];
}
