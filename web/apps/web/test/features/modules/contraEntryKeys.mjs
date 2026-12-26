import assert from 'node:assert/strict';
import {
  BOOK,
  C,
  label,
  focusedName,
  enterTo,
  typeAccount,
  openContra,
  fillRow,
  save,
  enter,
  loadFromList,
  contraRows,
  legs,
  nextNumber,
  voucherNoHolds,
  counts,
  yearOf,
  shift,
} from './contraEntryShared.mjs';
import { isoOfBox } from './dateBox.mjs';
import { clockAfter, clockGap, shopClock, shownClock, storedStamps } from './contraClockChecks.mjs';

/**
 * The keys and header boxes of TR_CONTRA that the Win(2) desktop side-by-side run found different on the web (U212,
 * U214, U216, U217). Appended to the module after every earlier case, so the voucher numbers they used stay what they
 * were.
 */
export const keyCases = [
  C(
    'keyboard.enter-only-entry',
    'T17',
    'mutation',
    'TR_CONTRA.cs:3247-3281 (mVchDate_KeyDown): Enter in the date enters grid row 1, column 1 (Cr/Dr), and a date SetDate refuses keeps the cursor; :2032-2075 Enter walks Cr/Dr, AcCode, Ac Name, It Desc, CrAmt and DrAmt (the 0.00 of the other side included, U264), and DrAmt of the last row adds the next row at its AcCode; :1126-1143 Day and Time (TabIndex 1132, 1133) are never a stop; :2974-2991 Esc goes to Employee. A whole voucher is typed with Enter only. At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openContra(page);
      await label(page, 'Voucher No').focus();
      // An empty Vch No is the new-entry state: Enter moves on to the date (N172, as DISPLAY_DATA does).
      await enterTo(page, 'Voucher date');
      // A date the box cannot read keeps the cursor in it (DC_Main.SetDate sets RongDate, TR_CONTRA.cs:3267-3269).
      const date = isoOfBox(await label(page, 'Voucher date').inputValue());
      await label(page, 'Voucher date').fill('99/99/2026');
      await page.keyboard.press('Enter');
      // SetDate refuses the empty mask with its OK-only message; OK returns the cursor to the date box.
      await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click();
      assert.equal(await focusedName(page), 'Voucher date', 'no date, no move');
      await label(page, 'Voucher date').fill(date);
      // U212: a good date enters grid row 1, column 1 (Cr/Dr); Day, Time and Employee are not on the way.
      await enterTo(page, 'Dr/Cr row 1');
      assert.equal(
        await label(page, 'Dr/Cr row 1').isEnabled(),
        true,
        'row 1 side is the operator',
      );
      assert.equal(await label(page, 'Dr/Cr row 2').count(), 0, 'the form opens with one row');
      for (const box of ['Day', 'Time']) {
        assert.equal(await label(page, box).isEditable(), false, `${box} is read-only`);
        assert.equal(
          await label(page, box).getAttribute('tabindex'),
          '-1',
          `${box} takes no cursor`,
        );
      }
      // The header runs Vch Date, Time, Day left to right, as mVchDate, mTime and mDay do (x 297, 378, 458).
      const across = [];
      for (const box of ['Voucher date', 'Time', 'Day'])
        across.push((await label(page, box).boundingBox()).x);
      assert.deepEqual(
        across,
        [...across].sort((a, b) => a - b),
        `Vch Date, Time and Day run left to right: ${across}`,
      );
      await enterTo(page, 'Account row 1');
      await typeAccount(page, 1, 'BANK');
      await enterTo(page, 'Name row 1');
      assert.equal(await label(page, 'Account row 1').inputValue(), 'BANK');
      await enterTo(page, 'Narration row 1');
      await page.keyboard.type('enter only');
      // U264: a DR row stops on its read-only CrAmt (0.00) first, then on DrAmt (TR_CONTRA.cs:2032-2038, :2070-2075).
      await enterTo(page, 'CrAmt row 1');
      assert.equal(await label(page, 'CrAmt row 1').inputValue(), '0.00');
      await enterTo(page, 'Amount row 1');
      await page.keyboard.type('2500');
      // Row 1 is DR and the last row, so Enter in its DrAmt adds row 2 at its account (:2044-2060; CON-020).
      await enterTo(page, 'Account row 2');
      assert.equal(await label(page, 'Dr/Cr row 2').inputValue(), 'CR');
      assert.equal(
        await label(page, 'Dr/Cr row 2').isEditable(),
        false,
        'later sides are read-only',
      );
      await typeAccount(page, 2, 'CASH');
      await enterTo(page, 'Name row 2');
      assert.equal(await label(page, 'Account row 2').inputValue(), 'CASH');
      await enterTo(page, 'Narration row 2');
      await enterTo(page, 'Amount row 2');
      await page.keyboard.type('2500');
      // U264: a CR row's amount is CrAmt; Enter goes on to its read-only DrAmt, and DrAmt of the last row adds row 3 at
      // its AcCode (:2044-2060).
      await enterTo(page, 'DrAmt row 2');
      await enterTo(page, 'Account row 3');
      // Esc commits the cell and goes to Employee (:2978-2991).
      await page.keyboard.press('Escape');
      await page.waitForFunction(
        () => document.activeElement?.getAttribute('aria-label') === 'Employee',
      );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
      await ctx.shot(page, 'enter-only');
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const rows = await contraRows(ctx, vchNo);
      assert.deepEqual(
        rows.map((r) => [r.sr, r.ldr, r.crdr, r.ac, r.ld, r.dr, r.cr]),
        [
          [1, '0', 'CR', 'CASH', 'BANK', 0, 2500],
          [2, '1', 'DR', 'BANK', 'CASH', 2500, 0],
        ],
        JSON.stringify(rows),
      );
      const typed = await ctx.rows(
        `SELECT DISTINCT "IT_DESC" d FROM "CONTRA_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND coalesce("IT_DESC",'')<>''`,
        BOOK,
        vchNo,
      );
      assert.deepEqual(
        typed.map((r) => r.d),
        ['ENTER ONLY'],
        'the narration typed on the way is held in capitals',
      );
      const posted = await legs(ctx, vchNo);
      assert.equal(posted.length, 2, JSON.stringify(posted));
      return {
        observation: `voucher ${vchNo}: Vch No Enter, date Enter -> Cr/Dr row 1 -> AcCode BANK -> Ac Name -> It Desc -> DrAmt 2500 -> AcCode CASH -> Ac Name -> It Desc -> CrAmt 2500 -> row 3; Esc -> Employee; saved with the mouse only for Save`,
        expected:
          'the desktop Enter chain of TR_CONTRA fills a balanced voucher; an unreadable date holds the cursor; Esc lands in Employee',
        database: { rows, typed },
        downstream: { legs: posted },
      };
    },
  ),
  C(
    'entry.no-balance-text-before-save',
    'T01',
    'refusal',
    'TR_CONTRA.cs:2692-2697: the totals are compared on Save only ("You Cant Save This Voucher Becouse Cr Value and Dr Value is not same...."); the form says nothing about them before (CON-042). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const text = page.locator('form').getByText(/must equal|Balanced/);
      const before = await counts(ctx);
      await openContra(page);
      assert.equal((await page.locator('[aria-label="Total CrAmt"]').innerText()).trim(), '0.00');
      await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount: 640 });
      await fillRow(page, 2, { crdr: 'CR', account: 'CASH', amount: 600 });
      assert.equal(await text.count(), 0);
      assert.equal(await page.locator('form .msg.err').count(), 0);
      const refused = await save(page);
      assert.equal(refused.status(), 400);
      const message = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
      await page.getByText(message, { exact: true }).waitFor();
      await ctx.shot(page, 'refused');
      assert.deepEqual(await counts(ctx), before);
      return {
        observation: 'Dr 640 against Cr 600: no text while typing, the desktop message on Save',
        expected: message,
        database: before,
      };
    },
  ),
  C(
    'entry.locked-number-day-and-one-row',
    'T01',
    'read-only',
    'Voucher No is read-only until a double click and again after a clear (TR_CONTRA.cs:2371, :3204-3206; CON-003); Day is the weekday of the date the form was cleared with (:2369; CON-009); one row (:1417; CON-020)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openContra(page);
      const box = label(page, 'Voucher No');
      await page.waitForFunction(() =>
        /^\d{5}$/.test(document.querySelector('[aria-label="Voucher No"]')?.value ?? ''),
      );
      assert.equal(await focusedName(page), 'Voucher No');
      const next = await box.inputValue();
      await page.keyboard.type('7');
      assert.equal(await box.inputValue(), next, 'a key does not change the locked number');
      await box.dblclick();
      await box.fill('77777');
      assert.equal(await box.inputValue(), '77777');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await voucherNoHolds(page, next);
      assert.equal(await box.isEditable(), false, 'locked again');
      const day = await label(page, 'Day').inputValue();
      const { op } = await yearOf(ctx);
      for (const add of [1, 2]) {
        await label(page, 'Voucher date').fill(shift(op, add));
        assert.equal(await label(page, 'Day').inputValue(), day);
      }
      assert.equal(await page.getByLabel(/^Account row /).count(), 1);
      await ctx.shot(page, 'opened');
      return {
        observation: `${next} kept until a double click; ${day} kept over two typed dates; one row`,
        expected: 'the desktop form',
      };
    },
  ),
  C(
    'save.negative-amount-and-equal-rows',
    'T07',
    'mutation',
    'TR_CONTRA.cs:2765, :2787-2797: a negative amount is saved with its sign in the row and its mirror (CON-055); :2459, :2541: equal rows come back as one with their sum (CON-074)',
    async (ctx) => {
      const { page } = await ctx.session();
      const vchNo = await enter(page, [
        { crdr: 'DR', account: 'BANK', amount: -150.5 },
        { crdr: 'CR', account: 'CASH', amount: -100 },
        { crdr: 'CR', account: 'CASH', amount: -50.5 },
      ]);
      const rows = await contraRows(ctx, vchNo);
      assert.deepEqual(
        rows.map((r) => [r.ac, r.dr, r.cr]),
        [
          ['CASH', 0, -100],
          ['BANK', -100, 0],
          ['CASH', 0, -50.5],
          ['BANK', -50.5, 0],
        ],
      );
      const posted = await legs(ctx, vchNo);
      assert.deepEqual(
        posted.map((r) => [r.code, r.ac, r.dr, r.cr]),
        [
          ['01', 'CASH', 0, -100],
          ['02', 'BANK', -100, 0],
          ['01', 'CASH', 0, -50.5],
          ['02', 'BANK', -50.5, 0],
        ],
      );
      await loadFromList(page, vchNo);
      assert.equal(await page.getByLabel(/^Account row /).count(), 2);
      const shown = [
        await label(page, 'Amount row 1').inputValue(),
        await label(page, 'Amount row 2').inputValue(),
      ];
      assert.deepEqual(shown, ['-150.50', '-150.50']);
      return {
        observation: `voucher ${vchNo} reopened as ${shown.join(' / ')}`,
        expected: 'two rows of -150.50',
        database: { rows },
        downstream: { legs: posted },
      };
    },
  ),
  C(
    'keyboard.step-buttons',
    'T17',
    'read-only',
    'TR_CONTRA.cs:1231-1254 puts < and > at the left of the bottom bar; BtnFirst_Click and BtnLast_Click (:3283-3342) open the previous and the next saved voucher, > on the last voucher shows the new number and again says "Last Record..."; tVchNo_KeyDown (:3227-3234) calls the same handlers for Down and Up, and each leaves the cursor in Vch No (:3283-3342, tVchNo.Focus()) (U214). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const first = await enter(page, [
        { crdr: 'DR', account: 'BANK', amount: 21 },
        { crdr: 'CR', account: 'CASH', amount: 21 },
      ]);
      const second = await enter(page, [
        { crdr: 'DR', account: 'BANK', amount: 22 },
        { crdr: 'CR', account: 'CASH', amount: 22 },
      ]);
      await openContra(page);
      const previous = page.getByRole('button', { name: 'Previous voucher', exact: true });
      const next = page.getByRole('button', { name: 'Next voucher', exact: true });
      assert.equal((await previous.innerText()).trim(), '<');
      assert.equal((await next.innerText()).trim(), '>');
      // At the left of the bar, ahead of + Add line.
      const bar = page.locator('form .toolbar').last();
      assert.deepEqual(
        (await bar.getByRole('button').allInnerTexts()).slice(0, 3).map((t) => t.trim()),
        ['<', '>', '+ Add line'],
      );
      const loaded = (vchNo) =>
        page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      const note = page.getByTestId('voucher-number-note');
      // A new entry is the last record already.
      await next.click();
      await note.getByText('Last Record...', { exact: true }).waitFor();
      assert.equal(await focusedName(page), 'Voucher No', 'the cursor is left in Vch No');
      await previous.click();
      await loaded(second);
      assert.equal(await note.count(), 0, 'a step clears the note');
      assert.equal(await focusedName(page), 'Voucher No');
      await previous.click();
      await loaded(first);
      await next.click();
      await loaded(second);
      assert.equal(await label(page, 'Amount row 1').inputValue(), '22.00');
      // > on the last voucher goes to the new number, and again says "Last Record...".
      await next.click();
      await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
      // The new number shows as the Voucher No value (BtnLast_Click, TR_CONTRA.cs:3283-3342; CLEAR_DATA :2396-2404; U242).
      assert.equal(
        await label(page, 'Voucher No').inputValue(),
        String(Number(second) + 1).padStart(5, '0'),
      );
      assert.equal(await label(page, 'Amount row 1').inputValue(), '');
      await next.click();
      await note.getByText('Last Record...', { exact: true }).waitFor();
      assert.equal(await focusedName(page), 'Voucher No');
      await ctx.shot(page, 'step-buttons');
      return {
        observation: `< to ${second}, < to ${first}, > to ${second}, > to the new number, > again "Last Record..."`,
        expected: 'the buttons walk the saved vouchers as Down and Up do',
      };
    },
  ),
  C(
    'keyboard.ctrl-enter-still-submits',
    'T17',
    'mutation',
    'The shell saves a form on Ctrl+Enter and Cmd+Enter from any control (KeyboardNav). The keys of TR_CONTRA that move the cursor on Enter (mVchDate_KeyDown :3247-3281; the grid :2032-2075) take only a plain Enter, so the chord still saves from the date, the Cr/Dr cell and an amount cell (U212, review of PR 391). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const saved = [];
      for (const [from, chord, amount] of [
        ['Voucher date', 'Control+Enter', 31],
        ['Dr/Cr row 1', 'Meta+Enter', 32],
        ['Amount row 1', 'Control+Enter', 33],
      ]) {
        await openContra(page);
        await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount });
        await fillRow(page, 2, { crdr: 'CR', account: 'CASH', amount });
        await label(page, from).focus();
        assert.equal(await focusedName(page), from, `the cursor starts in ${from}`);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/contra' && r.request().method() === 'POST',
          ),
          page.keyboard.press(chord),
        ]);
        assert.equal(response.status(), 201, `${chord} in ${from}: ${await response.text()}`);
        saved.push({
          from,
          chord,
          amount,
          vchNo: String((await response.json()).vchNo).padStart(5, '0'),
        });
      }
      const rows = {};
      for (const { vchNo, amount, from } of saved) {
        rows[vchNo] = await contraRows(ctx, vchNo);
        assert.deepEqual(
          rows[vchNo].map((r) => [r.crdr, r.ac, r.dr, r.cr]),
          [
            ['CR', 'CASH', 0, amount],
            ['DR', 'BANK', amount, 0],
          ],
          `${from}: ${JSON.stringify(rows[vchNo])}`,
        );
      }
      return {
        observation: saved
          .map((s) => `${s.chord} in ${s.from} saved voucher ${s.vchNo}`)
          .join('; '),
        expected: 'Ctrl+Enter and Cmd+Enter save from the date, the Cr/Dr cell and an amount cell',
        database: { rows },
        downstream: { legs: await legs(ctx, saved[2].vchNo) },
      };
    },
  ),
  C(
    'entry.time-box-is-the-stored-clock',
    'T01',
    'mutation',
    'TR_CONTRA.cs:2367-2368 CLEAR_DATA gives mTime the clock of Now as HH:mm:ss; :2800-2801 and :2868-2869 write VCH_TIME = mVchDate + " " + mTime on every row, and the ledger legs copy it (Ac_Ledr.cs:64), so the clock the header shows when the form opens is the clock stored; :2447-2449 a reopened voucher shows its saved clock and an edit writes it back (U216, review of PR 391). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openContra(page);
      const time = label(page, 'Time');
      const shown = await shownClock(page);
      assert.ok(
        clockGap(shown, await shopClock(ctx)) <= 60,
        `Time shows the shop's clock now: ${shown}`,
      );
      const date = isoOfBox(await label(page, 'Voucher date').inputValue());
      await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount: 41 });
      await fillRow(page, 2, { crdr: 'CR', account: 'CASH', amount: 41 });
      // The save comes well after the form opened, so a clock taken at the save would differ from the one shown.
      await page.waitForTimeout(2_200);
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const stamps = await storedStamps(ctx, BOOK, vchNo);
      assert.deepEqual(stamps, { source: [`${date} ${shown}`], ledger: [`${date} ${shown}`] });
      // The blank form that follows asks again: the next voucher has a clock of its own.
      const next = await clockAfter(page, shown);
      assert.ok(clockGap(next, shown) >= 2, `a new clock for the next voucher: ${shown}, ${next}`);
      // Reopened, the voucher shows the clock it was saved with.
      await openContra(page);
      await loadFromList(page, vchNo);
      assert.equal(await time.inputValue(), shown, 'the reopened voucher shows its saved clock');
      // An edit keeps that clock: the page names none, and the stored one stays.
      await label(page, 'Narration row 1').fill('clock kept');
      const edited = await save(page, `Update #${vchNo}`);
      assert.equal(edited.status(), 200, await edited.text());
      assert.deepEqual(await storedStamps(ctx, BOOK, vchNo), stamps, 'an edit keeps the clock');
      // The update clears like the desktop (CLEAR_DATA, TR_CONTRA.cs:2884-2902; U242): the screen is blank with the next
      // number, and the stored voucher keeps the clock it was saved with.
      await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
      assert.equal(
        await label(page, 'Voucher No').inputValue(),
        String(Number(vchNo) + 1).padStart(5, '0'),
      );
      // Reopened after the edit, the voucher still shows the clock it was stored with.
      await openContra(page);
      await loadFromList(page, vchNo);
      const reopened = await time.inputValue();
      assert.equal(reopened, shown, 'the edited voucher reopens with its saved clock');
      await ctx.shot(page, 'saved-clock');
      return {
        observation: `Time ${shown} on open; voucher ${vchNo} saved 2 s or more later with VCH_TIME and ENTRY_TIME ${date} ${shown}; the next blank voucher showed ${next}; reopened it showed ${shown}; an edit kept it`,
        expected:
          'the clock the header shows is the clock the voucher stores, and a reopened voucher shows it',
        database: { stamps },
        downstream: { reopened, afterEdit: await storedStamps(ctx, BOOK, vchNo) },
      };
    },
  ),
  C(
    'b38.next-voucher-number',
    'T01',
    'mutation',
    'B38, U242: CLEAR_DATA writes the book next number into tVchNo as its value (TR_CONTRA.cs:2396-2404) and focuses it (:2417), on open and right after a save; at 1366x768',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const before = await nextNumber(ctx);
      await openContra(page);
      await voucherNoHolds(page, before);
      await fillRow(page, 1, { crdr: 'DR', account: 'BANK', amount: 700 });
      await fillRow(page, 2, { crdr: 'CR', account: 'CASH', amount: 700 });
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const saved = String((await response.json()).vchNo).padStart(5, '0');
      assert.equal(saved, before, 'the save took the number the box showed');
      const after = await nextNumber(ctx);
      assert.notEqual(after, before);
      await voucherNoHolds(page, after);
      await ctx.shot(page, 'b38-next-number');
      return {
        observation: `Voucher No held ${before} on open (a value, with the cursor), the save took it, then it held ${after}`,
        expected: 'the next number as the box value on open and after the save',
        database: { saved, rows: await contraRows(ctx, saved) },
        downstream: { next: after },
      };
    },
  ),
];
