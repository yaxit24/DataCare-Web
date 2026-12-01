import assert from 'node:assert/strict';
import {
  BOOK,
  todayLocal,
  C,
  label,
  openFineJv,
  fillGrid,
  twoRows,
  save,
  create,
  load,
  enterTo,
  focusedName,
} from './fineJvShared.mjs';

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
        WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0].op;

const addDay = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * The header boxes and the voucher buttons of TR_CONTRA in FINE JV mode that the Win(2) desktop side-by-side run found
 * missing on the web (U216, U214). Appended to the module after every earlier case, so the voucher numbers they used
 * stay what they were.
 */
export const headerCases = [
  C(
    'entry.time-and-day-boxes',
    'T01',
    'mutation',
    'TR_CONTRA.cs:1126-1143 draws mTime and mDay, read-only with TabIndex 1132 and 1133, beside Vch Date; CLEAR_DATA fills them with Now as HH:mm:ss and Format(date, "dddd") (:2368-2369); a reopened voucher shows its saved clock (:2448-2449); Save stamps VCH_TIME with the Vch Date and the clock (:2801, :2869) (U216). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      // The browser clock is fixed (as huid-report's default-date case does), so the time the screen shows is known.
      const clockAt = (time) => new Date(`${todayLocal()}T${time}`);
      await page.clock.setFixedTime(clockAt('10:15:20'));
      await openFineJv(page);
      const time = label(page, 'Time');
      const day = label(page, 'Day');
      assert.equal(await time.inputValue(), '10:15:20', 'Now, as HH:mm:ss');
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
      // The weekday follows the date box.
      const opening = await yearStart(ctx);
      const dated = addDay(opening);
      await label(page, 'Vch Date').fill(opening);
      assert.equal(await day.inputValue(), weekdayName(opening));
      await label(page, 'Vch Date').fill(dated);
      assert.equal(await day.inputValue(), weekdayName(dated));
      // Enter in the date goes on to Item Type; Time and Day are not on the way.
      await label(page, 'Vch Date').focus();
      await enterTo(page, 'fine-jv-metal');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
      await ctx.shot(page, 'header');
      // A save stamps VCH_TIME with the voucher date and a clock; the next blank voucher shows a fresh clock.
      await fillGrid(page, twoRows({ fine: '3.5' }));
      await page.clock.setFixedTime(clockAt('11:30:40'));
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      await page.getByText(`Posted — Fine JV #${Number(vchNo)}`, { exact: true }).waitFor();
      assert.equal(await time.inputValue(), '11:30:40', 'a new voucher starts on the clock of now');
      const stamped = await ctx.rows(
        `SELECT DISTINCT "VCH_DATE"::date::text d, to_char("VCH_TIME",'YYYY-MM-DD') td,
                to_char("VCH_TIME",'HH24:MI:SS') tt
           FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      );
      assert.equal(stamped.length, 1, JSON.stringify(stamped));
      assert.equal(stamped[0].d, dated);
      assert.equal(stamped[0].td, dated, 'VCH_TIME is the voucher date with a clock');
      assert.notEqual(stamped[0].tt, '00:00:00');
      // Reopened, the voucher shows the clock it was saved with and the weekday of its date.
      await openFineJv(page);
      await load(page, vchNo);
      assert.equal(await time.inputValue(), stamped[0].tt);
      assert.equal(await day.inputValue(), weekdayName(dated));
      return {
        observation: `Time 10:15:20 and ${weekdayName(todayLocal())} on open; the weekday followed ${opening} and ${dated}; voucher ${vchNo} saved with VCH_TIME ${dated} ${stamped[0].tt}, shown again on reopening; a new blank voucher showed 11:30:40`,
        expected: 'read-only Time and Day beside Vch Date; VCH_TIME = date + clock',
        database: { stamped },
        downstream: { reopenedTime: await time.inputValue(), reopenedDay: await day.inputValue() },
      };
    },
  ),
  C(
    'keyboard.step-buttons',
    'T17',
    'read-only',
    'TR_CONTRA.cs:1231-1250 puts < and > at the left of the bottom bar; BtnFirst_Click and BtnLast_Click (:3283-3342) open the previous and the next saved voucher, > on the last voucher shows the new number and again says "Last Record..."; tVchNo_KeyDown (:3227-3234) calls the same handlers for Down and Up, and each leaves the cursor in Vch No (U214). At 1366x768.',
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
      await page.locator('button[data-save-mnemonic]', { hasText: 'Save Fine JV' }).waitFor();
      assert.equal(await label(page, 'Vch No').inputValue(), '');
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
];
