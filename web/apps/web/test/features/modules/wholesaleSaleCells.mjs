import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { pick, value } from '../fixtures/pickers.mjs';

/**
 * Feature: Transaction → Wh Sales, the cells of the two grids, the item detail of a tag and the rate-cut boxes of a
 * reopened voucher (WP-FX6, docs/parity/functions/wh-sales.md). All citations are lines of the NextDm TR_WH_SALE.cs.
 */
const cell = (page, name) => page.getByLabel(name, { exact: true });
const focused = (page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
async function focusOn(page, name) {
  for (let i = 0; i < 40 && (await focused(page)) !== name; i++) await page.waitForTimeout(100);
  assert.equal(await focused(page), name, `the cursor is on ${name}`);
}
async function testText(page, id, expected) {
  const node = page.getByTestId(id);
  const now = async () => (await node.count()) && ((await node.first().textContent()) ?? '').trim();
  for (let i = 0; i < 50 && (await now()) !== expected; i++) await page.waitForTimeout(100);
  assert.equal(await now(), expected, id);
}
/** Record every question and answer it with `accept`; returns the messages and a way back to the harness's handler. */
function answering(page, accept) {
  const asked = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return {
    asked,
    restore() {
      page.removeAllListeners('dialog');
      page.on('dialog', (dialog) => void dialog.accept());
    },
  };
}
const ROW_QUESTION = 'This Row Record will Removed permantley ?';

export const cellCases = ({
  C,
  open: openScreen,
  seedTag,
  sell,
  save,
  voucherOf,
  load,
  legs,
  day,
}) => {
  /** The screen at 1366x768, the size every Lite screen must work at (plan §1). */
  const open = async (ctx) => {
    const opened = await openScreen(ctx);
    await opened.page.setViewportSize({ width: 1366, height: 768 });
    return opened;
  };
  const one = async (ctx, sql, vchNo) => (await ctx.rows(sql, vchNo))[0];
  /** A column setup for this case only: the fixture company starts without COL_MAST rows. */
  const withColumns = async (ctx, rows, run) => {
    for (const [book, name, caption, shown] of rows)
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
         VALUES ($1::text,'01',$2::text,$3::text,'N',$4::text,$5::text)`,
        ctx.tenantId,
        book,
        name,
        caption,
        shown,
      );
    try {
      return await run();
    } finally {
      await ctx.owner.$executeRawUnsafe(
        `DELETE FROM "COL_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "BOOK_NAME" IN ('WH_ISU','WH_REC','TAG_IDTL')`,
        ctx.tenantId,
      );
    }
  };
  return [
    C(
      'edit.changed-amount-works-the-rate-out-again',
      'T04',
      'mutation',
      'WHS-228, 232: a changed Ac Amt Dr of an opened voucher clears the rate, which is worked out again from the pair (TR_WH_SALE.cs:15853-15883): 60000 / 9.160 = 6550.218, so amount, fine and rate agree in the header and on ledger leg 01',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const sale = await sell(page, { tag: t.tag, cutFine: t.fine, cash: 59540 });
        assert.equal(sale.status(), 201, await sale.text());
        const no = await voucherOf(sale);
        await load(page, no);
        const amount = cell(page, 'Ac Amt Dr');
        await amount.fill('60000');
        await amount.press('Enter');
        assert.equal(await amount.inputValue(), '60000.00', 'Enter writes the box as 0.00');
        await ctx.shot(page, 'fx6-rate-cut-changed');
        const updated = await save(page);
        assert.equal(updated.status(), 200, await updated.text());
        const head = await one(
          ctx,
          `SELECT "DR_AMT"::float8 amt,"CR_FINE"::float8 fine,"FINE_RATE"::float8 rate FROM "RATE_CUT_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          no,
        );
        assert.deepEqual(head, { amt: 60000, fine: 9.16, rate: 6550.218 });
        const cut = (await legs(ctx, no)).find(([leg]) => leg === '01');
        assert.deepEqual([cut[2], cut[5], cut[6]], [60000, 9.16, 6550.218]);
        return {
          observation: `voucher ${no}: Ac Amt Dr 60000 against 9.160 gives the rate 6550.218`,
          expected: { amt: 60000, fine: 9.16, rate: 6550.218 },
          database: { head },
          downstream: { leg01: cut },
        };
      },
    ),
    C(
      'lookup.item-and-tag-lists-follow-item-type',
      'T17',
      'read-only',
      'WHS-059, 060, 076: the item and tag helps list the voucher’s Item Type (TR_WH_SALE.cs:10569, :11088-11096), so a silver item or tag is not offered on a gold voucher',
      async (ctx) => {
        const t = await seedTag(ctx);
        const { page } = await open(ctx);
        const offered = async (label, path, code) => {
          const [answer] = await Promise.all([
            page.waitForResponse((r) => r.url().includes(path) && r.url().includes(code)),
            cell(page, label).fill(code),
          ]);
          const codes = (await answer.json()).map((row) => String(row.code).trim());
          await cell(page, label).fill('');
          return codes.includes(code);
        };
        const seen = {
          goldItemOnGold: await offered('ItCode Issue line 1', '/lookup/items', ITEMS.gold.code),
          silverItemOnGold: await offered(
            'ItCode Issue line 1',
            '/lookup/items',
            ITEMS.silver.code,
          ),
          goldTagOnGold: await offered('TagNo Issue line 1', '/lookup/available-tags', t.tag),
        };
        await cell(page, 'Item Type').selectOption('S');
        seen.silverItemOnSilver = await offered(
          'ItCode Issue line 1',
          '/lookup/items',
          ITEMS.silver.code,
        );
        seen.goldTagOnSilver = await offered('TagNo Issue line 1', '/lookup/available-tags', t.tag);
        const expected = {
          goldItemOnGold: true,
          silverItemOnGold: false,
          goldTagOnGold: true,
          silverItemOnSilver: true,
          goldTagOnSilver: false,
        };
        assert.deepEqual(seen, expected);
        return { observation: JSON.stringify(seen), expected };
      },
    ),
    C(
      'lookup.unknown-tag-opens-the-help',
      'T17',
      'read-only',
      'WHS-060, 062: Enter on a tag number that is not in stock opens the tag help, with Tag, Design, Item, Code, GrWt, NetWt and Mrp (TR_WH_SALE.cs:10498-10521)',
      async (ctx) => {
        await seedTag(ctx);
        const { page } = await open(ctx);
        const tag = cell(page, 'TagNo Issue line 1');
        await tag.fill('NOSUCHTAG');
        await tag.press('Enter');
        const help = page.getByRole('dialog');
        await help.waitFor();
        const titles = (await help.getByRole('columnheader').allTextContents()).map((h) =>
          h.replace(/[^A-Za-z]/g, ''),
        );
        assert.deepEqual(titles, ['TagNo', 'DesignNo', 'ItName', 'ItCode', 'GrWt', 'NetWt', 'Mrp']);
        return { observation: titles.join(','), expected: { help: true, columns: 7 } };
      },
    ),
    C(
      'keyboard.gross-weight-enter',
      'T17',
      'read-only',
      'WHS-038, 039, 092, 094, 095, 102, 193: Pcs × PsWt is the GrWt (:9156-9190); Enter on an empty GrWt stays, any other opens the item detail, whose blank ItCode returns to the row (:11259-11286, :7408); FixWst% takes the place of West% in the fine: 25.5 × (92 + 3) / 100 = 24.225',
      async (ctx) => {
        const { page } = await open(ctx);
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        const gross = cell(page, 'GrWt Issue line 1');
        await gross.focus();
        await gross.press('Enter');
        await focusOn(page, 'GrWt Issue line 1');
        await cell(page, 'Pcs Issue line 1').fill('12');
        await cell(page, 'PsWt Issue line 1').fill('2.125');
        await value(page, 'GrWt Issue line 1', '25.5');
        // The labels of the cursor's row (:13925-13943, :11368-11422): loose stock of the item, 500 g opened (WHS-038, 039).
        await testText(page, 'wholesale-sale-row-item', `Itm : ${ITEMS.gold.name}`);
        const stock = page.getByTestId('wholesale-sale-row-stock');
        for (let i = 0; i < 50 && !/^P = /.test((await stock.textContent()) ?? ''); i++)
          await page.waitForTimeout(100);
        assert.match(
          (await stock.textContent()) ?? '',
          /^P = -?[\d.]+ {2}G = -?\d+\.\d\d {2}N = -?\d+\.\d\d$/,
        );
        await cell(page, 'Touch Issue line 1').fill('92');
        await cell(page, 'West% Issue line 1').fill('5');
        await value(page, 'Fine Issue line 1', '24.735');
        await cell(page, 'FixWst% Issue line 1').fill('3');
        await value(page, 'Fine Issue line 1', '24.225');
        await gross.press('Enter');
        await focusOn(page, 'ItCode detail 1');
        await ctx.shot(page, 'fx6-detail-after-gross');
        await page.keyboard.press('Enter');
        for (let i = 0; i < 40 && (await focused(page)) === 'ItCode detail 1'; i++)
          await page.waitForTimeout(100);
        const back = await focused(page);
        assert.match(back, /Issue line 1$/, `the cursor is back on the row, at ${back}`);
        assert.notEqual(back, 'GrWt Issue line 1');
        return {
          observation: `PsWt gave 25.5; detail opened by Enter; back at ${back}`,
          expected: { gross: '25.5', west: '24.735', fixed: '24.225' },
        };
      },
    ),
    C(
      'field.typed-amount-and-fine',
      'T02',
      'mutation',
      'WHS-107, 113: a typed ItAmt stands and the rate is worked back to the company’s ITM_RATE_ROF, blank here so no decimals: 55000 / 9.200 = 5978 (TR_WH_SALE.cs:9690-9738); a typed Fine stands (:9436-9532)',
      async (ctx) => {
        const { page } = await open(ctx);
        await cell(page, 'Date').fill(day);
        await pick(page, 'Party', PARTIES.local.code);
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await cell(page, 'GrWt Issue line 1').fill('10');
        await cell(page, 'Touch Issue line 1').fill('92');
        await cell(page, 'ItRate Issue line 1').fill('6000');
        const amount = cell(page, 'ItAmt Issue line 1');
        await value(page, 'ItAmt Issue line 1', '55200.00');
        await amount.fill('55000');
        await amount.press('Tab');
        await value(page, 'ItRate Issue line 1', '5978');
        await value(page, 'ItAmt Issue line 1', '55000.00');
        await pick(page, 'ItCode Issue line 2', ITEMS.gold.code);
        await cell(page, 'GrWt Issue line 2').fill('10');
        await cell(page, 'Touch Issue line 2').fill('92');
        await cell(page, 'Fine Issue line 2').fill('9.25');
        await cell(page, 'Fine Issue line 2').press('Tab');
        await value(page, 'Fine Issue line 2', '9.250');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const no = await voucherOf(response);
        const rows = await ctx.rows(
          `SELECT "ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,"ITM_FINE"::float8 fine FROM "RATE_CUT_ISU"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          no,
        );
        assert.deepEqual(rows, [
          { rate: 5978, amt: 55000, fine: 9.2 },
          { rate: 0, amt: 0, fine: 9.25 },
        ]);
        await load(page, no);
        await value(page, 'ItAmt Issue line 1', '55000.00');
        await value(page, 'Fine Issue line 2', '9.250');
        return {
          observation: `voucher ${no}: ${JSON.stringify(rows)}, the same on reopen`,
          expected: { amount: 55000, rate: 5978, fine: 9.25 },
          database: { rows },
          downstream: { ledger: await legs(ctx, no) },
        };
      },
    ),
    C(
      'entry.detail-amount-stops',
      'T02',
      'mutation',
      'U343: the stone grid stops in ItName and, after Rate, in ItAmt, Disc%, DiscAmt, LbrRate and LbrAmt (TR_WH_SALE.cs:7124-7235, :7533-7536); a row without a Rate keeps the typed ItAmt and DiscAmt (:7784-7814) and stores them (:13209-13215)',
      async (ctx) => {
        const { page } = await open(ctx);
        await cell(page, 'Date').fill(day);
        await pick(page, 'Party', PARTIES.local.code);
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await cell(page, 'GrWt Issue line 1').fill('10');
        await cell(page, 'Touch Issue line 1').fill('92');
        await page.getByRole('button', { name: 'Item detail Issue line 1', exact: true }).click();
        const at = (name, row = 1) => cell(page, `${name} detail ${row}`);
        await pick(page, 'ItCode detail 1', ITEMS.gold.code);
        await value(page, 'ItName detail 1', ITEMS.gold.name);
        await at('Rate').fill('');
        await at('Weight').fill('0.5');
        await at('Rate').focus();
        const stops = [];
        for (const name of ['ItAmt', 'Disc%', 'DiscAmt', 'LbrRate', 'LbrAmt', 'NetAmt']) {
          await page.keyboard.press('Enter');
          await focusOn(page, `${name} detail 1`);
          stops.push(name);
          if (name === 'ItAmt') await page.keyboard.type('1000');
          if (name === 'Disc%') await page.keyboard.type('10');
        }
        await value(page, 'ItAmt detail 1', '1000.00');
        await value(page, 'DiscAmt detail 1', '100.00');
        await value(page, 'NetAmt detail 1', '900.00');
        await page.keyboard.press('Enter');
        await focusOn(page, 'ItCode detail 2');
        await pick(page, 'ItCode detail 2', ITEMS.gold.code);
        await at('Rate', 2).fill('');
        await at('Weight', 2).fill('0.25');
        await at('ItAmt', 2).fill('500');
        await at('DiscAmt', 2).fill('25');
        await at('DiscAmt', 2).press('Enter');
        await value(page, 'NetAmt detail 2', '475.00');
        // A Rate works the amount out again: 0.25 x 4,000.
        await at('Rate', 2).fill('4000');
        await value(page, 'ItAmt detail 2', '1000.00');
        await at('Rate', 2).fill('');
        await at('ItAmt', 2).fill('500');
        await at('ItAmt', 2).press('Enter');
        await value(page, 'NetAmt detail 2', '475.00');
        await ctx.shot(page, 'c15-detail-stops');
        await page.keyboard.press('Escape');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const no = await voucherOf(response);
        const rows = await ctx.rows(
          `SELECT "IT_AMT"::float8 amt,"IT_DISC_PRC"::float8 prc,"IT_DISC_AMT"::float8 disc,"IT_NET_AMT"::float8 net FROM "SL_IDTL"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
          no,
        );
        const want = [
          { amt: 1000, prc: 10, disc: 100, net: 900 },
          { amt: 500, prc: 0, disc: 25, net: 475 },
        ];
        assert.deepEqual(rows, want);
        return {
          observation: `Enter from Rate stopped in ${stops.join(', ')}; voucher ${no}: ${JSON.stringify(rows)}`,
          expected: { rows: want },
          database: { rows },
          downstream: { ledger: await legs(ctx, no) },
        };
      },
    ),
    C(
      'keyboard.row-stays-below-the-captions',
      'T17',
      'read-only',
      'U344: the issue grid is a box with its captions on top; a cell that takes the cursor, also on the way back from Item detail, stands below them (TR_WH_SALE MSG, FixedRows = 1)',
      async (ctx) => {
        const { page } = await open(ctx);
        for (const line of [1, 2, 3]) {
          await pick(page, `ItCode Issue line ${line}`, ITEMS.gold.code);
          await cell(page, `GrWt Issue line ${line}`).fill('10');
        }
        const hidden = (name) =>
          cell(page, name).evaluate((input) => {
            const captions = input.closest('table').querySelector('thead th');
            return captions.getBoundingClientRect().bottom - input.getBoundingClientRect().top;
          });
        const seen = {};
        for (const name of ['GrWt Issue line 3', 'GrWt Issue line 2', 'GrWt Issue line 1']) {
          await cell(page, name).focus();
          seen[name] = await hidden(name);
        }
        await cell(page, 'GrWt Issue line 3').focus();
        await cell(page, 'GrWt Issue line 1').press('Enter');
        await focusOn(page, 'ItCode detail 1');
        await page.keyboard.press('Enter');
        for (let i = 0; i < 40 && !/Issue line 1$/.test(await focused(page)); i++)
          await page.waitForTimeout(100);
        const back = await focused(page);
        assert.match(back, /Issue line 1$/);
        seen[`${back}, back from the detail`] = await hidden(back);
        await ctx.shot(page, 'c15-row-1-below-captions');
        for (const [name, px] of Object.entries(seen))
          assert(px <= 0.5, `${name} is ${px} px under the captions`);
        return { observation: JSON.stringify(seen), expected: { underCaptions: 0 } };
      },
    ),
    C(
      'children.stones-of-a-tag-changed',
      'T05',
      'mutation',
      'WHS-064, 146, 148: a tag brings its stones to Item detail (TR_WH_SALE.cs:10862-10985), where they may be changed; the changed rows are saved with the tag. The same tag on another row is "Duplicate Tag No" (:9990-9998)',
      async (ctx) => {
        const t = await seedTag(ctx, { stones: [['RD', 4, 0.2, 100, 500]], othAmt: 500 });
        const { page } = await open(ctx);
        await cell(page, 'Date').fill(day);
        await pick(page, 'Party', PARTIES.local.code);
        await pick(page, 'TagNo Issue line 1', t.tag);
        await value(page, 'OthAmt Issue line 1', '500');
        await pick(page, 'TagNo Issue line 2', t.tag);
        await page.getByRole('alert').getByText('Duplicate Tag No').waitFor();
        await value(page, 'TagNo Issue line 2', '');
        await page.getByRole('button', { name: 'Item detail Issue line 1', exact: true }).click();
        await value(page, 'NetAmt detail 1', '500');
        await cell(page, 'Rate detail 1').fill('150');
        await cell(page, 'P/W detail 1').fill('P');
        await cell(page, 'NetAmt detail 1').fill('');
        await cell(page, 'NetAmt detail 1').press('Enter');
        // 4 pieces × 150
        await value(page, 'NetAmt detail 1', '600.00');
        await ctx.shot(page, 'fx6-tag-stones-changed');
        await focusOn(page, 'ItCode detail 2');
        await page.keyboard.press('Escape');
        await value(page, 'OthAmt Issue line 1', '600');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const no = await voucherOf(response);
        const stones = await ctx.rows(
          `SELECT "TAG_NO" tag,"DM_CODE" dm,"IT_PCS"::float8 pcs,"IT_RATE"::float8 rate,"IT_NET_AMT"::float8 net FROM "SL_IDTL"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          no,
        );
        assert.deepEqual(stones, [{ tag: t.tag, dm: 'RD', pcs: 4, rate: 150, net: 600 }]);
        const line = await one(
          ctx,
          `SELECT "TAG_NO" tag,"OTH_AMT"::float8 oth,"ITM_GWT"::float8>0 weighed,
                  "TAG_GWT"::float8="ITM_GWT"::float8 AND "TAG_NWT"::float8="ITM_NWT"::float8 tag_weights
             FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          no,
        );
        // B345: TAG_GWT and TAG_NWT are the picked tag's weights (:10632-10634, :13076-13077).
        assert.deepEqual(line, { tag: t.tag, oth: 600, weighed: true, tag_weights: true });
        return {
          observation: `voucher ${no}: the stone of ${t.tag} billed at 600 in place of 500`,
          expected: { net: 600, othAmt: 600 },
          database: { stones, line },
          downstream: { ledger: await legs(ctx, no) },
        };
      },
    ),
    C(
      'layout.long-party-balance',
      'T17',
      'read-only',
      'V17-04: the balances of the party stand over the grid (LOpAmt 961,223, NextDm TR_WH_SALE.cs:5434), clear of the Party caption (Label1 245,65, :4982); with a long line at 1366x768 it covers no caption, box or button',
      async (ctx) => {
        const { page } = await open(ctx);
        const balance = '**/api/party/*/balance*';
        await page.route(balance, (route) =>
          route.fulfill({ json: { amount: -123456789.55, gold: 12345.678, silver: 0 } }),
        );
        try {
          await pick(page, 'Party', PARTIES.local.code);
          await page.getByTestId('wholesale-sale-closing-gold').waitFor();
          await ctx.shot(page, 'fx17-long-party-balance');
          assert.match(
            await page.getByTestId('wholesale-sale-opening-silver').textContent(),
            /^0\.000 : Silvr$/,
          );
          const covered = await page.evaluate(() => {
            const line = document.querySelector(
              '[data-testid="wholesale-sale-closing-gold"]',
            ).parentElement;
            const range = document.createRange();
            range.selectNodeContents(line);
            const a = range.getBoundingClientRect();
            const others = [
              ...document.querySelectorAll(
                'main label, main input, main select, main button, main h2',
              ),
            ]
              .filter((el) => !el.contains(line) || el.matches('label'))
              .map((el) => {
                if (!el.matches('label')) return [el, el.getBoundingClientRect()];
                const own = document.createRange();
                own.selectNodeContents(el.contains(line) ? el.firstChild : el);
                return [el, own.getBoundingClientRect()];
              });
            const hits = others
              .filter(
                ([, b]) =>
                  b.width > 0 &&
                  a.left < b.right - 1 &&
                  b.left < a.right - 1 &&
                  a.top < b.bottom - 1 &&
                  b.top < a.bottom - 1,
              )
              .map(([el]) => el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30));
            return { hits, inside: a.right <= window.innerWidth };
          });
          assert.deepEqual(covered, { hits: [], inside: true });
          return { observation: 'the long balance line covers nothing', expected: covered };
        } finally {
          await page.unroute(balance);
        }
      },
    ),
    C(
      'keyboard.row-delete-asks',
      'T17',
      'read-only',
      'WHS-139, 185: Ctrl+D asks "This Row Record will Removed permantley ?" on the issue and the receive grid (TR_WH_SALE.cs:10161-10275, :6380-6405); No keeps the row',
      async (ctx) => {
        const { page } = await open(ctx);
        await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
        await pick(page, 'ItCode Receive line 1', ITEMS.gold.code);
        const no = answering(page, false);
        try {
          for (const side of ['Issue', 'Receive']) {
            await cell(page, `GrWt ${side} line 1`).press('Control+d');
            await value(page, `ItCode ${side} line 1`, ITEMS.gold.code);
          }
          assert.deepEqual(no.asked, [ROW_QUESTION, ROW_QUESTION]);
        } finally {
          no.restore();
        }
        const yes = answering(page, true);
        try {
          for (const side of ['Issue', 'Receive']) {
            await cell(page, `GrWt ${side} line 1`).press('Control+d');
            await value(page, `ItCode ${side} line 1`, '');
          }
          assert.deepEqual(yes.asked, [ROW_QUESTION, ROW_QUESTION]);
        } finally {
          yes.restore();
        }
        return { observation: 'asked twice; No kept, Yes removed', expected: { asked: 2 } };
      },
    ),
    C(
      'field.credit-days-order-amount-and-counter',
      'T02',
      'mutation',
      'WHS-011, 024 to 026, 037, 163, 240, 281, 287, 327: a new party fills Cr Days (TR_WH_SALE.cs:14580-14583) and shows its balances (:14640-14676, :15690-15740); Cr Days, Order Amt and the received metal’s counter are saved and come back',
      async (ctx) => {
        const days = (n) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "AC_MAST" SET "AC_CR_DAYS"=$2::float8 WHERE tenant_id=$1::text AND "AC_CODE"=$3::text`,
            ctx.tenantId,
            n,
            PARTIES.local.code,
          );
        await days(30);
        try {
          const { page } = await open(ctx);
          await cell(page, 'Date').fill(day);
          await pick(page, 'Party', PARTIES.local.code);
          await value(page, 'Cr Days', '30');
          await testText(
            page,
            'wholesale-sale-day',
            new Date(`${day}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' }),
          );
          await page.getByTestId('wholesale-sale-closing-amount').waitFor();
          const before = await page.getByTestId('wholesale-sale-opening-gold').textContent();
          await cell(page, 'Cr Days').fill('45');
          await pick(page, 'ItCode Receive line 1', ITEMS.gold.code);
          await cell(page, 'GrWt Receive line 1').fill('5');
          await cell(page, 'Touch Receive line 1').fill('100');
          await pick(page, 'Counter Receive line 1', '001');
          await cell(page, 'Received Order Amt').fill('700');
          await ctx.shot(page, 'fx6-balances-cr-days');
          const after = await page.getByTestId('wholesale-sale-closing-gold').textContent();
          assert.notEqual(after, before, 'the closing gold takes this voucher in');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const no = await voucherOf(response);
          const head = await one(
            ctx,
            `SELECT "CR_DAYS"::float8 days,"SL_ADV_AMT"::float8 sl,"SL_BILL_OS"::float8 os FROM "RATE_CUT_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
            no,
          );
          // Order Amt is information only: it is in no total (:14904-14914).
          assert.deepEqual(head, { days: 45, sl: 700, os: 0 });
          const received = await one(
            ctx,
            `SELECT "TBL_CODE" counter FROM "RATE_CUT_REC" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
            no,
          );
          assert.deepEqual(received, { counter: '001' });
          await load(page, no);
          await value(page, 'Cr Days', '45');
          assert.equal(Number(await cell(page, 'Received Order Amt').inputValue()), 700);
          return {
            observation: `voucher ${no}: Cr Days 45, Order Amt 700, counter 001; closing gold ${after}`,
            expected: { days: 45, order: 700, counter: '001' },
            database: { head, received },
            downstream: { ledger: await legs(ctx, no) },
          };
        } finally {
          await days(0);
        }
      },
    ),
    C(
      'formula.rate-cut-figure-in-its-box',
      'T17',
      'read-only',
      'U326: BILL_TOTAL writes the figure it works out into its own box when that box is 0 (TR_WH_SALE.cs:15378-15459), and a changed fine works it out again; Enter on it makes it an entered amount (:15853-15915), so a fine changed after that gives a new rate',
      async (ctx) => {
        const { page } = await open(ctx);
        const box = (name) => cell(page, name);
        await box('Ac Fine Dr').fill('3');
        await box('1gm Rate').fill('6200');
        await value(page, 'Ac Amt Cr', '18600.00');
        await box('Ac Fine Dr').fill('2');
        await value(page, 'Ac Amt Cr', '12400.00');
        await box('Ac Fine Dr').press('Enter');
        // Emptied, the box stays empty until it is left; then the figure is back.
        await box('Ac Amt Cr').fill('');
        await value(page, 'Ac Amt Cr', '');
        await box('1gm Rate').focus();
        await value(page, 'Ac Amt Cr', '12400.00');
        await ctx.shot(page, 'c11-rate-cut-box');
        await box('Ac Amt Cr').press('Enter');
        await box('Ac Fine Dr').fill('4');
        await box('Ac Fine Dr').press('Enter');
        await value(page, 'Ac Amt Cr', '12400.00');
        await value(page, '1gm Rate', '3100.00');
        // The other way round: the fine from an amount.
        await page.reload();
        await box('Ac Amt Dr').fill('10000');
        await box('1gm Rate').fill('3000');
        await value(page, 'Ac Fine Cr', '3.333');
        assert.equal(await page.getByText('(derived)').count(), 0);
        return {
          observation: 'worked-out amount, rate and fine stand in their boxes',
          expected: { amount: 18600, again: 12400, rate: 3100, fine: 3.333 },
        };
      },
    ),
    C(
      'edit.worked-out-rate-rounds-on-enter',
      'T09',
      'mutation',
      'U326: the rate worked out from amount and fine has three decimals and is stored so; Enter on it writes two (TR_WH_SALE.cs:16038), and the voucher stores that',
      async (ctx) => {
        const stored = {};
        for (const enter of [false, true]) {
          const { page } = await open(ctx);
          const box = (name) => cell(page, name);
          await pick(page, 'Party', PARTIES.local.code);
          await box('Ac Amt Dr').fill('10000');
          await box('Ac Fine Cr').fill('3.1');
          await box('Ac Fine Cr').press('Enter');
          if (enter) {
            await box('1gm Rate').press('Enter');
            await value(page, '1gm Rate', '3225.81');
          }
          await value(page, 'Ac Amt Dr', '10000');
          await value(page, 'Ac Fine Cr', '3.100');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const row = await one(
            ctx,
            `SELECT "FINE_RATE"::text rate,"DR_AMT"::float8 amt,"CR_FINE"::float8 fine FROM "RATE_CUT_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
            await voucherOf(response),
          );
          assert.deepEqual([row.amt, row.fine], [10000, 3.1]);
          stored[enter ? 'entered' : 'left'] = row.rate;
        }
        assert.deepEqual(stored, { left: '3225.806', entered: '3225.810' });
        return {
          observation: `the rate left as worked out is stored as ${stored.left}, after Enter as ${stored.entered}`,
          expected: { left: '3225.806', entered: '3225.810' },
          database: stored,
          downstream: { amount: 10000, fine: 3.1 },
        };
      },
    ),
    C(
      'edit.changed-fine-after-the-rate',
      'T09',
      'mutation',
      'U326: after Enter on the rate a changed fine works the amount out again (TR_WH_SALE.cs:15963-15980), on the screen and in the saved row, for both pairs',
      async (ctx) => {
        const saved = [];
        for (const [fine, amount] of [
          ['Ac Fine Dr', 'Ac Amt Cr'],
          ['Ac Fine Cr', 'Ac Amt Dr'],
        ]) {
          const { page } = await open(ctx);
          const box = (name) => cell(page, name);
          await pick(page, 'Party', PARTIES.local.code);
          await box(fine).fill('2');
          await box('1gm Rate').fill('6200');
          await box('1gm Rate').press('Tab');
          await value(page, amount, '12400.00');
          await box('1gm Rate').press('Enter');
          await value(page, '1gm Rate', '6200.00');
          await value(page, amount, '12400.00');
          await box(fine).fill('4');
          await box(fine).press('Enter');
          await value(page, amount, '24800.00');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const row = await one(
            ctx,
            `SELECT "FINE_RATE"::float8 rate,"DR_AMT"::float8+"CR_AMT"::float8 amt,"DR_FINE"::float8+"CR_FINE"::float8 fine
               FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
            await voucherOf(response),
          );
          assert.deepEqual([row.rate, row.fine, row.amt], [6200, 4, 24800]);
          saved.push(row);
        }
        return {
          observation: '4 g at 6200 is saved as 24800 after 2 g was changed, for both pairs',
          expected: { rate: 6200, fine: 4, amount: 24800 },
          database: saved,
          downstream: { amount: 24800 },
        };
      },
    ),
    C(
      'layout.balance-words',
      'T17',
      'read-only',
      'U325: money, gold and silver have a label each (:12316-12356), and a silver voucher moves the silver one (:15645-15674)',
      async (ctx) => {
        const balance = '**/api/party/*/balance*';
        const { page } = await open(ctx);
        await page.route(balance, (route) =>
          route.fulfill({ json: { amount: 0, gold: -12.345, silver: 2 } }),
        );
        try {
          await pick(page, 'Party', PARTIES.local.code);
          const words = async (when) => {
            const out = [];
            for (const unit of ['amount', 'gold', 'silver'])
              out.push(
                (await page.getByTestId(`wholesale-sale-${when}-${unit}`).innerText()).trim(),
              );
            return out;
          };
          await page.getByTestId('wholesale-sale-opening-gold').waitFor();
          const opening = await words('opening');
          // The nil balance is written as 0 (owner decision, 31 Dec).
          assert.deepEqual(opening, ['0.00 : Amt', '12.345 : Dr Gold', '2.000 : Cr Silvr']);
          await cell(page, 'Item Type').selectOption('S');
          await cell(page, 'Ksr Fine Cr').fill('1.5');
          const closing = await words('closing');
          assert.deepEqual(closing, ['0.00 : Amt', '12.345 : Dr Gold', '3.500 : Cr Silvr']);
          await ctx.shot(page, 'c11-balance-words');
          return {
            observation: [...opening, ...closing].join(' | '),
            expected: { opening, closing },
          };
        } finally {
          await page.unroute(balance);
        }
      },
    ),
    C(
      'keyboard.settlement-enter-path',
      'T17',
      'read-only',
      'WHS-036, 234, 235, 243: Enter writes a rate-cut box as 0.00 and goes on, from the rate to the payment grid (TR_WH_SALE.cs:16044-16064), down its column and on to Employee (:16240-16275); Enter on Vch Desc goes to Save (:14795-14803)',
      async (ctx) => {
        const { page } = await open(ctx);
        const amount = cell(page, 'Ac Amt Dr');
        await amount.fill('1000');
        await amount.press('Enter');
        await value(page, 'Ac Amt Dr', '1000.00');
        const rate = cell(page, '1gm Rate');
        await rate.fill('6500');
        await rate.press('Enter');
        await value(page, '1gm Rate', '6500.00');
        const walked = [];
        await page.waitForFunction(() =>
          document.activeElement?.getAttribute('aria-label')?.endsWith('Cheque Amt'),
        );
        for (let i = 0; i < 6; i++) {
          walked.push(await focused(page));
          await page.keyboard.press('Enter');
        }
        const side = walked[0].split(' ')[0];
        assert.deepEqual(walked, [
          `${side} Cheque Amt`,
          `${side} Card Amt`,
          `${side} Order Amt`,
          `${side} Cash Amt`,
          `${side} Kasar Amt`,
          'Employee',
        ]);
        await cell(page, 'Vch Desc').press('Enter');
        const onSave = await page.evaluate(
          () => document.activeElement?.getAttribute('data-mnemonic') ?? '',
        );
        assert.equal(onSave, 'save');
        return { observation: walked.join(' > '), expected: { last: 'Employee', desc: 'Save' } };
      },
    ),
    C(
      'config.columns-of-the-installer',
      'T18',
      'read-only',
      'U324, WHS-092, 102: with the installer rows of COL_MAST WH_ISU and WH_REC, which hide NetFine and say nothing of ItName, HuId, PsWt and FixWst%, both grids show the columns that have a width (TR_WH_SALE.cs:7987-8245, :6133-6312), and Enter stops in each (:8418-8449 skips only the hidden ones)',
      async (ctx) => {
        const template = new URL(
          '../../../../api/test/fixtures/desktop-template/COL_MAST.json',
          import.meta.url,
        );
        const rows = new Map();
        for (const r of JSON.parse(readFileSync(template, 'utf8')))
          if (['WH_ISU', 'WH_REC'].includes(r.BOOK_NAME))
            rows.set(`${r.BOOK_NAME} ${r.COL_NAME}`, [
              r.BOOK_NAME,
              r.COL_NAME,
              r.COL_NEW_NAME,
              r.YES_NO,
            ]);
        return withColumns(ctx, [...rows.values()], async () => {
          const { page } = await open(ctx);
          const heads = async (name) => {
            const table = page.getByRole('table', { name });
            const labour = table.getByRole('columnheader', { name: /^(LbrRate|LRate)$/ });
            for (let i = 0; i < 50 && (await labour.count()); i++) await page.waitForTimeout(100);
            return (await table.getByRole('columnheader').allTextContents())
              .map((h) => h.trim())
              .filter((h) => /[a-z]/i.test(h) && !['Sr', 'Detail'].includes(h));
          };
          const issue = await heads('Issue lines');
          const receive = await heads('Receive lines');
          await ctx.shot(page, 'c11-installer-columns');
          assert.deepEqual(
            issue.join(' '),
            'TagNo ItCode ItName HuId Pcs PsWt GrWt OthWt NetWt Touch West% FixWst% Fine ItRate ItAmt OthAmt NetAmt',
          );
          assert.deepEqual(
            receive.join(' '),
            'ItCode ItName Pcs GrWt OthWt NetWt Touch West% Fine Rate ItAmt OthAmt NetAmt',
          );
          await pick(page, 'ItCode Issue line 1', ITEMS.gold.code);
          await cell(page, 'GrWt Issue line 1').fill('5');
          const walk = async (from, steps) => {
            await cell(page, `${from} Issue line 1`).focus();
            const seen = [];
            for (let i = 0; i < steps; i++) {
              await page.keyboard.press('Enter');
              await page.waitForTimeout(150);
              seen.push((await focused(page)).replace(' Issue line 1', ''));
            }
            return seen;
          };
          const first = await walk('ItName', 4);
          const second = await walk('Touch', 3);
          assert.deepEqual(first, ['HuId', 'Pcs', 'PsWt', 'GrWt']);
          assert.deepEqual(second, ['West%', 'FixWst%', 'Fine']);
          return {
            observation: `issue: ${issue.join(', ')}; receive: ${receive.join(', ')}`,
            expected: { hidden: 'NetFine', shown: ['ItName', 'HuId', 'PsWt', 'FixWst%'] },
          };
        });
      },
    ),
    C(
      'config.columns-of-the-company',
      'T18',
      'read-only',
      'WHS-129, 130, 158, 183: COL_MAST WH_ISU, WH_REC and TAG_IDTL hide and rename columns of the issue, receive and detail grids (TR_WH_SALE.cs:8228-8245, :6266-6274, :7254-7270)',
      async (ctx) =>
        withColumns(
          ctx,
          [
            ['WH_ISU', 'Touch', 'Purity', 'Y'],
            ['WH_ISU', 'West%', 'West%', 'N'],
            ['WH_REC', 'GhtWt', 'GhtWt', 'N'],
            ['WH_REC', 'LbrAmt', 'LbrAmt', 'N'],
            ['TAG_IDTL', 'Disc%', 'Disc%', 'N'],
            ['TAG_IDTL', 'Con%', 'Less%', 'Y'],
          ],
          async () => {
            const { page } = await open(ctx);
            const issue = page.getByRole('table', { name: 'Issue lines' });
            await issue.getByRole('columnheader', { name: 'Purity', exact: true }).waitFor();
            const titles = async (table) =>
              (await table.getByRole('columnheader').allTextContents()).map((h) => h.trim());
            const issued = await titles(issue);
            const received = await titles(page.getByRole('table', { name: 'Receive lines' }));
            await page
              .getByRole('button', { name: 'Item detail Issue line 1', exact: true })
              .click();
            const detail = await titles(
              page.getByRole('table', { name: 'Item detail rows of issue line 1' }),
            );
            await ctx.shot(page, 'fx6-company-columns');
            assert(!issued.includes('West%') && !issued.includes('Touch'), issued.join(' | '));
            assert(
              received.includes('Touch') &&
                !received.includes('GhtWt') &&
                !received.includes('LbrAmt'),
              received.join(' | '),
            );
            assert(
              detail.includes('Less%') && !detail.includes('Con%') && !detail.includes('Disc%'),
              detail.join(' | '),
            );
            return {
              observation: `issue ${issued.length}, receive ${received.length}, detail ${detail.length} columns`,
              expected: { renamed: ['Purity', 'Less%'], hidden: ['West%', 'GhtWt', 'Disc%'] },
            };
          },
        ),
    ),
  ];
};
