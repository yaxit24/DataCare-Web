import assert from 'node:assert/strict';
import {
  BOOK,
  todayLocal,
  C,
  label,
  isApi,
  openFineJv,
  fillGrid,
  twoRows,
  save,
  create,
  load,
  enterTo,
  focusedName,
  sourceRows,
  ledgerRows,
} from './fineJvShared.mjs';
import { clockAfter, clockGap, shopClock, shownClock, storedStamps } from './contraClockChecks.mjs';

/** The weekday of an ISO date, worked out here and not by the screen's own code. */
const weekdayName = (iso) =>
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
    new Date(`${iso}T00:00:00Z`).getUTCDay()
  ];

/** The first day of the company's current year, from YEAR_MAST. */
const yearStart = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY "OP_DATE" DESC LIMIT 1`,
      '01',
    )
  )[0].op;

const addDay = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * The header boxes, the voucher buttons and the keys of TR_CONTRA in FINE JV mode that the Win(2) desktop side-by-side
 * run found missing or different on the web (U216, U214, U212). Appended to the module after every earlier case, so the
 * voucher numbers they used stay what they were.
 */
export const headerCases = [
  C(
    'entry.time-and-day-boxes',
    'T01',
    'mutation',
    'TR_CONTRA.cs:1126-1143 draws mTime and mDay, read-only with TabIndex 1132 and 1133, beside Vch Date; CLEAR_DATA fills them with Now as HH:mm:ss and Format(date, "dddd") (:2368-2369); Save writes VCH_TIME = mVchDate + " " + mTime on every row (:2800-2801, :2868-2869) and the ledger legs copy it, so the clock shown is the clock stored; a reopened voucher shows its saved clock (:2448-2449) and an edit writes it back (U216, review of PR 391). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openFineJv(page);
      const time = label(page, 'Time');
      const day = label(page, 'Day');
      const shown = await shownClock(page);
      assert.ok(
        clockGap(shown, await shopClock(ctx)) <= 60,
        `Time shows the shop's clock now: ${shown}`,
      );
      assert.equal(await day.inputValue(), weekdayName(todayLocal()));
      for (const box of [time, day]) {
        assert.equal(await box.isEditable(), false, 'read-only');
        assert.equal(await box.getAttribute('tabindex'), '-1', 'takes no cursor');
      }
      // Header order: Vch Date, Time, Day, Item Type, as the desktop draws them (x 297, 378, 458, 551).
      const places = [];
      for (const box of ['Vch Date', 'Time', 'Day', 'Item Type'])
        places.push(await label(page, box).boundingBox());
      assert.ok(
        places.every(
          (place, i) =>
            i === 0 || (place.x > places[i - 1].x && Math.abs(place.y - places[0].y) < 8),
        ),
        `Vch Date, Time, Day and Item Type run left to right on one line: ${JSON.stringify(places.map(({ x, y }) => [x, y]))}`,
      );
      // The weekday stays the one of the cleared form (:2369; FJV-009).
      const opening = await yearStart(ctx);
      const dated = addDay(opening);
      await label(page, 'Vch Date').fill(opening);
      assert.equal(await day.inputValue(), weekdayName(todayLocal()));
      await label(page, 'Vch Date').fill(dated);
      assert.equal(await day.inputValue(), weekdayName(todayLocal()));
      // Enter in the date goes on to Item Type; Time and Day are not on the way.
      await label(page, 'Vch Date').focus();
      await enterTo(page, 'fine-jv-metal');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
      await ctx.shot(page, 'header');
      await fillGrid(page, twoRows({ fine: '3.5' }));
      // The save comes well after the form opened, so a clock taken at the save would differ from the one shown.
      await page.waitForTimeout(2_200);
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      await page.getByText(`Posted — Fine JV #${Number(vchNo)}`, { exact: true }).waitFor();
      // VCH_TIME is the voucher date and the clock the box showed; the ledger legs copy it.
      const stamps = await storedStamps(ctx, BOOK, vchNo);
      assert.deepEqual(stamps, { source: [`${dated} ${shown}`], ledger: [`${dated} ${shown}`] });
      // The blank form that follows asks again: the next voucher has a clock of its own.
      const next = await clockAfter(page, shown);
      assert.ok(clockGap(next, shown) >= 2, `a new clock for the next voucher: ${shown}, ${next}`);
      // Reopened, the voucher shows the clock it was saved with and the weekday of its date.
      await openFineJv(page);
      await load(page, vchNo);
      assert.equal(await time.inputValue(), shown, 'the reopened voucher shows its saved clock');
      assert.equal(await day.inputValue(), weekdayName(dated));
      // An edit keeps that clock: the page names none, and the stored one stays.
      await label(page, 'It Desc row 1').fill('clock kept');
      const edited = await save(page, 'PUT');
      assert.equal(edited.status(), 200, await edited.text());
      assert.deepEqual(await storedStamps(ctx, BOOK, vchNo), stamps, 'an edit keeps the clock');
      // The update clears like the desktop (CLEAR_DATA, TR_CONTRA.cs:2884-2902; U242): the screen is a blank voucher with
      // a clock of its own, while the stored voucher keeps the one it was saved with.
      await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
      assert.equal(
        await label(page, 'Vch No').inputValue(),
        String(Number(vchNo) + 1).padStart(5, '0'),
      );
      // Reopened after the edit, the voucher still shows the clock and weekday it was stored with.
      await openFineJv(page);
      await load(page, vchNo);
      const reopenedTime = await time.inputValue();
      const reopenedDay = await day.inputValue();
      assert.equal(reopenedTime, shown, 'the edited voucher reopens with its saved clock');
      assert.equal(reopenedDay, weekdayName(dated));
      return {
        observation: `Time ${shown} and ${weekdayName(todayLocal())} on open; the weekday stayed over ${opening} and ${dated}; voucher ${vchNo} saved 2 s or more later with VCH_TIME and ENTRY_TIME ${dated} ${shown}; the next blank voucher showed ${next}; reopened it showed ${shown}; an edit kept it`,
        expected:
          'read-only Time and Day beside Vch Date; the clock shown is the clock stored (VCH_TIME = date + clock)',
        database: { stamps },
        downstream: {
          reopenedTime,
          reopenedDay,
          afterEdit: await storedStamps(ctx, BOOK, vchNo),
        },
      };
    },
  ),
  C(
    'keyboard.step-buttons',
    'T17',
    'read-only',
    'TR_CONTRA.cs:1231-1254 puts < and > at the left of the bottom bar; BtnFirst_Click and BtnLast_Click (:3283-3342) open the previous and the next saved voucher, > on the last voucher shows the new number and again says "Last Record..."; tVchNo_KeyDown (:3227-3234) calls the same handlers for Down and Up, and each leaves the cursor in Vch No (U214). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const first = await create(page, twoRows({ fine: '2.125' }));
      const second = await create(page, twoRows({ fine: '3.125' }));
      await openFineJv(page);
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
      assert.equal(await focusedName(page), 'fine-jv-vch-no', 'the cursor is left in Vch No');
      await previous.click();
      await loaded(second);
      assert.equal(await note.count(), 0, 'a step clears the note');
      assert.equal(await focusedName(page), 'fine-jv-vch-no');
      await previous.click();
      await loaded(first);
      await next.click();
      await loaded(second);
      assert.equal(await label(page, 'Fine row 1').inputValue(), '3.125');
      // > on the last voucher goes to the new number, and again says "Last Record...".
      await next.click();
      await page.locator('button[data-save-mnemonic]', { hasText: 'Save' }).waitFor();
      // The new number shows as the Voucher No value (BtnLast_Click, TR_CONTRA.cs:3283-3342; CLEAR_DATA :2396-2404; U242).
      assert.equal(
        await label(page, 'Vch No').inputValue(),
        String(Number(second) + 1).padStart(5, '0'),
      );
      assert.equal(await label(page, 'Fine row 1').inputValue(), '');
      await next.click();
      await note.getByText('Last Record...', { exact: true }).waitFor();
      assert.equal(await focusedName(page), 'fine-jv-vch-no');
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
    'The shell saves a form on Ctrl+Enter and Cmd+Enter from any control (KeyboardNav). The keys of TR_CONTRA that move the cursor on Enter (cboItemTyp_KeyDown :3419-3429; the grid :2032-2075) take only a plain Enter, so the chord still saves from Item Type, the Cr/Dr cell and a fine cell (U212, review of PR 391). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const saved = [];
      for (const [from, chord, fine] of [
        ['Item Type', 'Control+Enter', '1.5'],
        ['Cr/Dr row 1', 'Meta+Enter', '2.5'],
        ['Fine row 1', 'Control+Enter', '3.5'],
      ]) {
        await openFineJv(page);
        await fillGrid(page, twoRows({ fine }));
        await label(page, from).focus();
        const [response] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'POST', '/fine-jv')),
          page.keyboard.press(chord),
        ]);
        assert.equal(response.status(), 201, `${chord} in ${from}: ${await response.text()}`);
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        saved.push({ from, chord, fine, vchNo });
      }
      const rows = {};
      for (const { vchNo, fine, from } of saved) {
        rows[vchNo] = (await sourceRows(ctx, vchNo)).map((r) => [r.crdr, r.crfine, r.drfine]);
        assert.deepEqual(
          rows[vchNo].map(([crdr]) => crdr).sort(),
          ['CR', 'DR'],
          `${from}: ${JSON.stringify(rows[vchNo])}`,
        );
        assert.equal(
          rows[vchNo].reduce((sum, [, cr]) => sum + cr, 0),
          Number(fine),
          `${from}: the fine posted is the fine typed`,
        );
      }
      return {
        observation: saved
          .map((s) => `${s.chord} in ${s.from} saved voucher ${s.vchNo}`)
          .join('; '),
        expected: 'Ctrl+Enter and Cmd+Enter save from Item Type, the Cr/Dr cell and a fine cell',
        database: { rows },
        downstream: { ledger: await ledgerRows(ctx, saved[2].vchNo) },
      };
    },
  ),
  C(
    'b38.next-voucher-number',
    'T01',
    'mutation',
    'B38, U242: CLEAR_DATA writes the book next number into tVchNo as its value (TR_CONTRA.cs:2396-2404), on open (also before any save) and right after a save; at 1366x768',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const nextNo = async () =>
        String(
          (
            await ctx.rows(
              `SELECT coalesce(max("VCH_NO"::int),0)::int top FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
            )
          )[0].top + 1,
        ).padStart(5, '0');
      const holds = (value) =>
        page.waitForFunction((n) => document.querySelector('#fine-jv-vch-no')?.value === n, value);
      const before = await nextNo();
      await openFineJv(page);
      await holds(before);
      await fillGrid(page, twoRows({ fine: '1.5' }));
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const saved = String((await response.json()).vchNo).padStart(5, '0');
      assert.equal(saved, before, 'the save took the number the box showed');
      const after = await nextNo();
      assert.notEqual(after, before);
      await holds(after);
      await ctx.shot(page, 'b38-next-number');
      return {
        observation: `Vch No held ${before} on open, the save took it, then it held ${after}`,
        expected: 'the next number as the box value on open and after the save',
        database: { saved, rows: await sourceRows(ctx, saved) },
        downstream: { next: after },
      };
    },
  ),
];
