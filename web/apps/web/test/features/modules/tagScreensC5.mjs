import assert from 'node:assert/strict';
import { stoneItemName } from './gridRows.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import { addDays, dmy, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { TENANT } from '../harness.mjs';
import { nextTagNumber } from '../tagNumbers.mjs';

/** Package C5: the rows of the Tag and Approval screens that are seen on the screen, at 1366x768. */
const small = async (ctx, who) => {
  const session = await ctx.session(who);
  await session.page.setViewportSize({ width: 1366, height: 768 });
  return session;
};
const label = (page, name) => page.getByLabel(name, { exact: true });
const focused = (page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);
const until = (page, name) =>
  page.waitForFunction((want) => document.activeElement?.getAttribute('aria-label') === want, name);
/** A photograph with noise, so that its size does not depend on a kind compressor. */
const photo = async (page, width, height, quality) =>
  Buffer.from(
    await page.evaluate(
      async ([w, h, q]) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const context = canvas.getContext('2d');
        const cell = context.createImageData(256, 256);
        for (let at = 0; at < cell.data.length; at += 1)
          cell.data[at] = at % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
        for (let x = 0; x < w; x += 256)
          for (let y = 0; y < h; y += 256) context.putImageData(cell, x, y);
        const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', q));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let text = '';
        for (let at = 0; at < bytes.length; at += 32768)
          text += String.fromCharCode(...bytes.subarray(at, at + 32768));
        return btoa(text);
      },
      [width, height, quality],
    ),
    'base64',
  );

export function tagOpeningC5Cases(h) {
  const { C, as, openScreen, pick, grid, fillTag, save, reopen, removeVoucher } = h;
  const { pad, GOLD } = h;
  return [
    C(
      'c5.tagno-gross-and-narration',
      'T04',
      'read-only',
      'TOP-027 (TR_TAG_OPBL.cs:5639-5641): TagNo takes no typing; TOP-035 (:8781-8785): a GrWt of 0 keeps the cursor; TOP-015 (:8773-8779, :12358-12541): the HuId boxes under the grid; TOP-037 (:7714-7728): F1 in GrWt takes the sum of the hallmark weights where there is no scale; U305 (:3492): the narration takes 100 characters',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        await pick(page, 'Item code row 1', GOLD);
        const tagNo = label(page, 'Tag no row 1');
        // The fixture's gold item has no product, so it makes no number before the save.
        await page.waitForTimeout(300);
        const given = await tagNo.inputValue();
        await tagNo.focus();
        await page.keyboard.type('MYTAG');
        assert.equal(await tagNo.inputValue(), given, 'the number is the given one');

        await grid(page, 'grossWt', 1).focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(150);
        assert.equal(await focused(page), 'Tag opening grossWt row 1', 'GrWt 0 keeps the cursor');

        // TOP-015: Enter on a HuId goes to its weight box under the grid, a filled box to the next, an empty one to Pcs.
        await grid(page, 'hallmarkId', 1).fill('AB12CD');
        await grid(page, 'hallmarkId', 1).press('Enter');
        await until(page, 'Tag HuWt');
        // The box holds 0.000 on the desktop, not a blank: Enter goes on (TR_TAG_OPBL.cs:11494, :12358-12371; U386).
        await page.keyboard.press('Enter');
        await until(page, 'Tag HuId2');
        await label(page, 'Tag HuWt').focus();
        await page.keyboard.type('4.125');
        await page.keyboard.press('Enter');
        await until(page, 'Tag HuId2');
        await page.keyboard.type('EF34GH');
        await page.keyboard.press('Enter');
        await until(page, 'Tag HuId2 weight');
        await page.keyboard.type('1.25');
        await page.keyboard.press('Enter');
        await until(page, 'Tag HuId3');
        await page.keyboard.press('Enter');
        await until(page, 'Tag opening pcs row 1');
        await grid(page, 'grossWt', 1).focus();
        await page.keyboard.press('F1');
        await page.waitForFunction(
          () =>
            Number(document.querySelector('[aria-label="Tag opening grossWt row 1"]')?.value) ===
            5.375,
        );
        await page.keyboard.press('Enter');
        await until(page, 'ItCode row 1');

        await label(page, 'Narration').fill('N'.repeat(130));
        assert.equal((await label(page, 'Narration').inputValue()).length, 100);
        return {
          observation: `TagNo stayed ${given}; GrWt 0 kept the cursor, F1 made 5.375 and Enter went on`,
          expected: { grossWt: 5.375, narration: 100 },
        };
      },
    ),
    C(
      'c5.stone-item-fills-its-cells',
      'T05',
      'read-only',
      'U306 (TR_TAG_OPBL.cs:4331-4361): a stone item on a new tag row brings its Con% and other rate',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","CON_PRC","OTH_RATE","OTH_RATE_TYPE") VALUES ($1,'01','C5DIA','C5 DIAMOND','D',20,450,'C')`,
          TENANT,
        );
        try {
          const { page } = await small(ctx);
          await openScreen(page);
          await pick(page, 'Item code row 1', GOLD);
          await grid(page, 'grossWt', 1).fill('5');
          await grid(page, 'grossWt', 1).press('Enter');
          await until(page, 'ItCode row 1');
          await pick(page, 'ItCode row 1', 'C5DIA');
          const stones = page.getByTestId('tag-opening-stones');
          const cell = (name) => stones.getByLabel(`${name} row 1`, { exact: true });
          await page.waitForFunction(
            () =>
              Number(
                document.querySelector(
                  '[data-testid="tag-opening-stones"] [aria-label="Rate row 1"]',
                )?.value,
              ) === 450,
          );
          assert.equal(Number(await cell('Con%').inputValue()), 20);
          await stoneItemName(ctx, page, 'C5DIA');
          return {
            observation: 'Con% 20 and Rate 450 came with C5DIA',
            expected: { con: 20, rate: 450 },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='C5DIA'`,
            TENANT,
          );
        }
      },
    ),
    C(
      'c5.renumber-with-a-large-photo',
      'T07',
      'mutation',
      'TOP-088 (TR_TAG_OPBL.cs:13085-13148, :10906): an opening from before the year gets new tag numbers once, with the old ones in SF_NO and listed; G301 (:11851-11885): a photograph over 4 MB is made smaller and saved, and follows its tag; TOP-016 (:8934-8949): Y and Enter in Image asks for the camera',
      async (ctx) => {
        const { page } = await small(ctx, as(USERS.admin.user, 'c5-renumber'));
        await page.addInitScript(() => {
          window.cameraAsked = 0;
          const media = navigator.mediaDevices;
          if (media)
            media.getUserMedia = async () => {
              window.cameraAsked += 1;
              throw new DOMException('no camera here', 'NotFoundError');
            };
        });
        const asked = [];
        page.on('dialog', (dialog) => asked.push(dialog.message()));
        await openScreen(page);
        const before = addDays(fiscalYearStart(), -1);
        await label(page, 'Date').fill(dmy(before));
        await label(page, 'Date').press('Tab');
        await nextTagNumber(page, 1, 'C5OLD1');
        await nextTagNumber(page, 2, 'C5OLD2');
        await fillTag(page, 1, { gross: '5', net: '5', touch: '91.6' });
        await fillTag(page, 2, { gross: '6', net: '6', touch: '91.6' });
        const response = await save(page);
        const body = await response.json();
        assert.equal(response.status(), 201, JSON.stringify(body));
        const vchNo = pad(body.vchNo);
        try {
          await reopen(page, vchNo);
          await grid(page, 'image', 2).fill('y');
          assert.equal(await grid(page, 'image', 2).inputValue(), 'Y');
          await page.waitForTimeout(500);
          await grid(page, 'image', 2).press('Enter');
          await page.waitForFunction(() => window.cameraAsked === 1);
          await grid(page, 'image', 2).fill('');
          const file = await photo(page, 3200, 2400, 0.95);
          assert.ok(file.length > 4 * 1024 * 1024, `the chosen file has ${file.length} bytes`);
          await page.getByTestId('tag-opening-image-file').setInputFiles({
            name: 'ring.jpg',
            mimeType: 'image/jpeg',
            buffer: file,
          });
          const stored = async (tagNo) =>
            (
              await ctx.rows(
                `SELECT "IMAGE_SIZE"::int bytes FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "ENTITY_TYPE"='TAG' AND "ENTITY_KEY"=$2`,
                tagNo,
              )
            )[0]?.bytes;
          await page.getByTestId('tag-opening-image-preview').waitFor({ timeout: 30000 });
          const bytes = await stored('C5OLD2');
          assert.ok(
            bytes > 0 && bytes <= 4 * 1024 * 1024,
            `the saved photograph has ${bytes} bytes`,
          );

          // A change of the header would be lost when the voucher is opened again.
          const narration = label(page, 'Narration');
          const written = await narration.inputValue();
          await narration.fill('NOT SAVED');
          await page.getByRole('button', { name: 'Tag Re Number', exact: true }).click();
          await page.getByText('Save or cancel the changes of this voucher first.').waitFor();
          assert.ok(!asked.includes('This Item Tag No Re Numbaring ?'));
          await narration.fill(written);

          const [answer] = await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/renumber')),
            page.getByRole('button', { name: 'Tag Re Number', exact: true }).click(),
          ]);
          assert.equal(answer.status(), 200, await answer.text());
          assert.ok(asked.includes('This Item Tag No Re Numbaring ?'), JSON.stringify(asked));
          const list = page.getByRole('dialog', { name: 'New and old tag numbers' });
          await list.waitFor();
          const rows = await ctx.rows(
            `SELECT btrim("TAG_NO") tag,btrim("SF_NO") old FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TOP' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(
            rows.map((row) => row.old),
            ['C5OLD1', 'C5OLD2'],
          );
          const shown = await list.locator('tbody tr').allInnerTexts();
          for (const [at, row] of rows.entries())
            assert.ok(shown[at].includes(row.tag) && shown[at].includes(row.old), shown[at]);
          await ctx.shot(page, 'new-and-old-numbers');
          // U358: Print opens the list as TagReNumberVch.rpt draws it, with the names and the totals of the voucher.
          const [printed] = await Promise.all([
            page.waitForEvent('popup'),
            list.getByRole('button', { name: 'Print', exact: true }).click(),
          ]);
          await printed.getByText('Tag ReNumbrig Report With Old TagNo').first().waitFor();
          const cells = (row) => row.locator('td').allInnerTexts();
          const paper = printed.locator('table.items');
          assert.deepEqual(await cells(paper.locator('tbody tr').first()), [
            ...['GLD22 GOLD 22K ORNAMENT', rows[0].tag, 'C5OLD1', '1', '5.000', '5.000'],
            ...['0.00', '0.00'],
          ]);
          assert.deepEqual(await cells(paper.locator('tfoot tr')), [
            ...['', '2', '11.000', '11.000', '0.00', '0.00'],
          ]);
          await ctx.shot(printed, 'the-printed-list');
          await printed.close();
          await list.getByRole('button', { name: 'Close', exact: true }).click();
          assert.equal(await stored(rows[1].tag), bytes, 'the photograph is on the new number');
          assert.equal(await stored('C5OLD2'), undefined);

          const [again] = await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/renumber')),
            page.getByRole('button', { name: 'Tag Re Number', exact: true }).click(),
          ]);
          assert.equal(again.status(), 400);
          await page
            .getByText('This Voucher Tag is Already Re Numbering...', { exact: true })
            .waitFor();
          return {
            observation: `${file.length} bytes became ${bytes}; ${rows.map((r) => `${r.old} > ${r.tag}`).join(', ')}`,
            expected: 'new numbers once, the old ones listed, the photograph kept',
            database: { rows },
            downstream: { bytes },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      },
    ),
  ];
}

export function tagCancelC5Cases({ C, open, pickTag, save, reopen, seedTag }) {
  return [
    C(
      'c5.hidden-number-and-ght-percent',
      'T05',
      'mutation',
      'TCN-013 (TR_TAG_CAN.cs:5944-5947): the hidden number shows only after a double click on Book, the time stands beside the date; TCN-031 (:3061-3069): Ght% can be typed and is not saved',
      async (ctx) => {
        const source = await seedTag(ctx);
        const page = await open(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await pickTag(page, 1, source.tag);
        await label(page, 'Ght% line 1').fill('2.5');
        await label(page, 'Ght% line 1').press('Tab');
        assert.equal(await label(page, 'Ght% line 1').inputValue(), '2.50');
        const response = await save(page, 'POST', { keepMenu: true });
        const body = await response.json();
        assert.equal(response.status(), 201, JSON.stringify(body));
        const no = String(body.voucherNo);
        const saved = await ctx.rows(
          `SELECT coalesce("ITM_GHT_WT",0)::float8 ght,"ITM_NWT"::float8 net FROM "BAR_CAN_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "TAG_NO"=$3`,
          no,
          source.tag,
        );
        assert.deepEqual(saved, [{ ght: 0, net: 10 }]);
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.waitFor();
        await menu.getByRole('button', { name: 'Exit', exact: true }).click();
        await reopen(page, no);
        const hidden = page.getByTestId('tag-cancel-hidden-no');
        assert.equal(await hidden.count(), 0, 'the hidden number is not shown');
        await page.getByText('Book', { exact: true }).first().dblclick();
        await hidden.waitFor();
        assert.match((await hidden.innerText()).trim(), /^\d{5}$/);
        return {
          observation: `voucher ${no}: hidden number after the double click, Ght% 2.50 typed`,
          expected: { ght: 0, note: 'BAR_CAN_DETL has no Ght% column' },
          database: { saved },
          downstream: { hidden: await hidden.innerText() },
        };
      },
    ),
    C(
      'help.late-tag-help-over-the-voucher-help',
      'T03',
      'read-only',
      'U434: MS_HELP is modal, one at a time (ShowDialog, TR_TAG_CAN.cs:3877-3905, :5475-5504). On the web a slow tag search can open its help over the voucher help; the newest one holds the cursor and gives it back',
      async (ctx) => {
        const page = await open(ctx);
        const typed = page.getByLabel('TagNo line 1', { exact: true });
        await typed.fill('ZZNOTAG');
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 700,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        // The cell is left for the Vch No box, so the search for the unknown tag starts; F1 opens the voucher help first.
        const box = page.getByLabel('Vch No', { exact: true });
        await box.focus();
        await box.press('F1');
        const vouchers = page.getByRole('dialog', { name: 'Voucher help' });
        await vouchers.waitFor();
        const tags = page.getByRole('dialog', { name: 'TagNo help' });
        assert.equal(await tags.count(), 0, 'the voucher help is there first');
        await tags.waitFor();
        const moves = await page.evaluate(
          () =>
            new Promise((done) => {
              let n = 0;
              const count = () => (n += 1);
              document.addEventListener('focusin', count, true);
              setTimeout(() => {
                document.removeEventListener('focusin', count, true);
                done(n);
              }, 500);
            }),
        );
        assert.ok(moves <= 2, `the cursor rests, it moved ${moves} times in half a second`);
        const holds = (dialog) =>
          dialog.evaluate((el) => el.contains(document.activeElement)).catch(() => false);
        assert.ok(await holds(tags), 'the newest help has the cursor');
        await page.keyboard.press('Escape');
        await tags.waitFor({ state: 'detached' });
        await page.waitForTimeout(100);
        assert.ok(await holds(vouchers), 'the voucher help has it again');
        await page.keyboard.press('Escape');
        await vouchers.waitFor({ state: 'detached' });
        return {
          observation: `two helps open, ${moves} cursor moves in 500 ms; Esc closes them one by one`,
          expected: { cursor: 'in the newest help' },
        };
      },
    ),
  ];
}

export function tagPrintC5Cases({ C, withCase, openScreen, loadVoucher, labelsHtml, printNow }) {
  return [
    C(
      'c5.typed-over-cells',
      'T05',
      'mutation',
      'TPR-026 (UT_TAG_PRINT.cs:3883-4088, :2262-2315): the cells of the grid can be typed over; the label prints what the tag has and nothing is saved',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await small(ctx);
          await openScreen(page);
          await loadVoucher(page);
          const name = await page
            .locator('[data-testid="tag-print-grid"] input[aria-label^="GrWt"]')
            .first()
            .getAttribute('aria-label');
          const was = await label(page, name).inputValue();
          await label(page, name).fill('77.7');
          await label(page, name).press('Enter');
          await page.waitForFunction((from) => {
            const now = document.activeElement?.getAttribute('aria-label');
            return now && now !== from;
          }, name);
          assert.equal(await label(page, name).inputValue(), '77.700');
          const response = await printNow(page);
          assert.equal(response.status(), 200, await response.text());
          const html = await labelsHtml(page);
          assert.ok(!html.includes('77.7'), 'the label holds the weight of the tag');
          const kept = await ctx.rows(
            `SELECT count(*)::int n FROM "BAR_DETL" WHERE tenant_id=$1 AND "ITM_GWT"=77.7`,
          );
          assert.equal(kept[0].n, 0);
          return {
            observation: `${name}: ${was} typed over with 77.700`,
            expected: { printed: was },
            database: kept[0],
            downstream: { labels: html.length },
          };
        }),
    ),
  ];
}

export const approvalReturnC5Cases = ({
  C,
  issueFor,
  openApproval,
  prepareReturn,
  isApi,
  YEAR,
  seedApprovalTag,
  fillIssue,
  saveApproval,
}) => [
  C(
    'c5.net-of-an-import-of-three',
    'T07',
    'mutation',
    'ART-010 (TR_APR_ISU.cs:7750-7753, :7814-7815, :6932-7028, :6225): the import works the Net of row 1; every other row starts at its Mrp, or empty, saves so when it is not touched, and is worked when the cursor enters it',
    async (ctx) => {
      const nets = (book, vchNo) =>
        ctx
          .rows(
            `SELECT "NET_AMT"::float8 net FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
            book,
            vchNo,
          )
          .then((rows) => rows.map((row) => row.net));
      const run = async (enterRowTwo) => {
        const tags = [];
        for (const mrp of [0, 300, 0]) {
          const source = await seedApprovalTag(ctx, 'ANT');
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "BAR_DETL" SET "LBR_TYPE"='G',"LBR_RATE"=50,"LBR_AMT"=500,"ITM_MRP"=$3 WHERE tenant_id=$1 AND "TAG_NO"=$2`,
            ctx.tenantId,
            source.tag,
            mrp,
          );
          tags.push(source.tag);
        }
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await fillIssue(page, tags[0], 'three rows');
        for (const row of [2, 3]) {
          await label(page, `TagNo line ${row}`).fill(tags[row - 1]);
          await label(page, `TagNo line ${row}`)
            .locator('xpath=..')
            .getByText(tags[row - 1])
            .first()
            .waitFor();
          await label(page, `TagNo line ${row}`).press('Enter');
          await page.waitForFunction(
            (at) => document.querySelector(`input[aria-label="ItCode line ${at}"]`)?.value,
            row,
          );
        }
        const issued = await saveApproval(page);
        assert.equal(issued.status(), 201, await issued.text());
        const voucherNo = String((await issued.json()).voucherNo);
        const back = await prepareReturn(ctx, { voucherNo, tag: tags[0] });
        if (enterRowTwo) await label(back, 'Ght% line 2').focus();
        const returned = await saveApproval(back, 'return');
        assert.equal(returned.status(), 201, await returned.text());
        const returnNo = String((await returned.json()).voucherNo);
        return { issue: await nets('TUR', voucherNo), returned: await nets('TRR', returnNo) };
      };
      const untouched = await run(false);
      assert.ok(untouched.issue[0] >= 500, JSON.stringify(untouched));
      assert.deepEqual(untouched.returned, [untouched.issue[0], 300, 0]);
      const entered = await run(true);
      assert.deepEqual(entered.returned, [entered.issue[0], entered.issue[1], 0]);
      return {
        observation: JSON.stringify({ untouched, entered }),
        expected: 'row 1 worked, row 2 at the Mrp until it is entered, row 3 at 0',
        database: { untouched, entered },
        downstream: { issue: untouched.issue },
      };
    },
  ),
  C(
    'c5.issue-help-columns-and-ght',
    'T04',
    'read-only',
    'ART-005 (TR_APR_ISU.cs:7566-7593): the list of issues has VchNo, VchDate, PartyName, TagQty, Year and Book; AIS-017 (:3068-3228): Ght% can be typed',
    async (ctx) => {
      const issue = await issueFor(ctx, 'ARC');
      const { page } = await openApproval(ctx, 'return');
      await page.setViewportSize({ width: 1366, height: 768 });
      await Promise.all([
        page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-issues')),
        page.getByTestId('approval-return-issue-f1').click(),
      ]);
      const help = page.getByRole('dialog', { name: 'Pending Approval Issues', exact: true });
      const heads = (await help.locator('thead th').allInnerTexts()).map((text) => text.trim());
      assert.deepEqual(heads.filter(Boolean).slice(-6), [
        'Vch No',
        'Vch Date',
        'Party Name',
        'Tag Qty',
        'Year',
        'Book',
      ]);
      const row = await help
        .locator(`tr[data-row-key="${YEAR}/TUR/${issue.voucherNo}"] td`)
        .allInnerTexts();
      assert.ok(
        row.some((cell) => Number(cell) === 1),
        row.join(' | '),
      );
      await page.keyboard.press('Escape');
      const back = await prepareReturn(ctx, issue);
      await label(back, 'Ght% line 1').fill('1.5');
      assert.equal(await label(back, 'Ght% line 1').inputValue(), '1.5');
      return { observation: heads.join(', '), expected: 'the six desktop columns; Ght% typed' };
    },
  ),
];

export const tagStockC5Cases = ({ C }) => [
  C(
    'c5.date-boxes-beside-tag-search',
    'T01',
    'read-only',
    'U304 (RP_TAG.cs:2662): at 1366x768 both date boxes stand free of Tag Search',
    async (ctx) => {
      const { page } = await small(ctx);
      await page.goto('/reports/tag-stock');
      await page.locator('#ts-search').waitFor();
      const [from, to, search] = await Promise.all(
        ['#ts-from', '#ts-to', '#ts-search'].map((id) => page.locator(id).boundingBox()),
      );
      assert.ok(from.x + from.width <= to.x + 0.5, 'From ends before To');
      assert.ok(to.x + to.width <= search.x + 0.5 || search.y >= to.y + to.height, 'To is free');
      return {
        observation: `To ends at ${Math.round(to.x + to.width)}, Tag Search starts at ${Math.round(search.x)}`,
        expected: 'no overlap',
      };
    },
  ),
];

export const approvalIssueC5Cases = ({
  C,
  openApproval,
  fillIssue,
  saveApproval,
  seedApprovalTag,
}) => [
  C(
    'c5.unknown-employee-is-saved',
    'T07',
    'mutation',
    'AIS-059 (TR_APR_ISU.cs:6131): an employee code that EMP_MAST does not have is saved as typed; AIS-017 (:3068-3228): Ght% can be typed',
    async (ctx) => {
      const source = await seedApprovalTag(ctx, 'AEC');
      const { page } = await openApproval(ctx);
      await page.setViewportSize({ width: 1366, height: 768 });
      await fillIssue(page, source.tag, 'unknown employee');
      await label(page, 'Employee Code').fill('ZZ9');
      await label(page, 'Ght% line 1').fill('1.5');
      const response = await saveApproval(page);
      const body = await response.json();
      assert.equal(response.status(), 201, JSON.stringify(body));
      const saved = await ctx.rows(
        `SELECT btrim(h."EMP_CODE") emp,d."TAG_NO" tag,d."ITM_NWT"::float8 net FROM "APR_DATA" h
           JOIN "APR_DETL" d ON d.tenant_id=h.tenant_id AND d."CO_BOOK"=h."CO_BOOK" AND d."VCH_NO"=h."VCH_NO"
          WHERE h.tenant_id=$1 AND h."CO_BOOK"='TUR' AND h."VCH_NO"=$2`,
        String(body.voucherNo).padStart(5, '0'),
      );
      assert.deepEqual(saved, [{ emp: 'ZZ9', tag: source.tag, net: 10 }]);
      return {
        observation: `issue ${body.voucherNo} carries employee ZZ9`,
        expected: 'the code as typed',
        database: { saved },
        downstream: { voucherNo: body.voucherNo },
      };
    },
  ),
];

export const stockAdjustC5Cases = ({ C, open, pickTag, seedTag, save, balance }) => [
  C(
    'c5.unknown-employee-is-saved',
    'T07',
    'mutation',
    'STA-038 (TR_TAG_CAN.cs:5080): an employee code that EMP_MAST does not have is saved as typed; :3061-3069: Ght% can be typed',
    async (ctx) => {
      const source = await seedTag(ctx);
      const { page } = await open(ctx);
      await page.setViewportSize({ width: 1366, height: 768 });
      await pickTag(page, 1, source.tag);
      await label(page, 'Ght% line 1').fill('2.5');
      await label(page, 'Employee').fill('ZZ9');
      const response = await save(page);
      const body = await response.json();
      assert.equal(response.status(), 201, JSON.stringify(body));
      const saved = await ctx.rows(
        `SELECT btrim("EMP_CODE") emp FROM "BAR_CAN_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SAJ' AND "VCH_NO"=$2`,
        String(body.voucherNo).padStart(5, '0'),
      );
      assert.deepEqual(saved, [{ emp: 'ZZ9' }]);
      return {
        observation: `voucher ${body.voucherNo} carries employee ZZ9`,
        expected: 'the code as typed',
        database: { saved },
        downstream: { balance: await balance(ctx, source.tag) },
      };
    },
  ),
];

export const partyC5Cases = ({ C, withCase, seedParty, openScreen, openParty }) => [
  C(
    'c5.large-photo',
    'T07',
    'mutation',
    'G301 (TR_TAG_OPBL.cs:11851-11885, the photograph is made smaller before it is stored): a photo over 4 MB is taken on Party too',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedParty(ctx, '199901', 'E2EP LARGE PHOTO');
        const { page } = await small(ctx);
        await openScreen(page);
        await openParty(page, '199901');
        const file = await photo(page, 3200, 2400, 0.95);
        assert.ok(file.length > 4 * 1024 * 1024, `the chosen file has ${file.length} bytes`);
        const [answer] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname.endsWith('/199901/photo'),
          ),
          page
            .locator('input[type="file"]')
            .first()
            .setInputFiles({ name: 'party.jpg', mimeType: 'image/jpeg', buffer: file }),
        ]);
        assert.ok(answer.ok(), await answer.text());
        await page.getByRole('img', { name: 'Party photo', exact: true }).waitFor();
        const sent = Math.floor(
          (answer.request().postDataJSON().dataUrl.split(',')[1].length * 3) / 4,
        );
        assert.ok(sent > 0 && sent <= 4 * 1024 * 1024, `sent ${sent} bytes`);
        const stored = await ctx.rows(
          `SELECT count(*)::int n FROM "AC_IMAGE" WHERE tenant_id=$1 AND "AC_CODE"='199901'`,
        );
        assert.deepEqual(stored, [{ n: 1 }]);
        return {
          observation: `${file.length} bytes became ${sent}`,
          expected: 'saved, at most 4 MB',
          database: { stored },
          downstream: { sent },
        };
      }),
  ),
];
