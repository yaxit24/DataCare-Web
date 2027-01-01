import { openSettlement } from './salesFold.mjs';
import { linkedPurchaseCell } from './gridRows.mjs';
import { answerOldPurchasePrint } from './oldPurchasePrint.mjs';
import { withTagProduct } from './purchaseLineTag.mjs';
import assert from 'node:assert/strict';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';

/**
 * Owner decision 2B, PR3: on a tax-invoice (BOOK_TYPE 'T') sale book the Old Gold / Old Silver totals rows open the
 * purchase entry on the URD book, and the sale save carries it as `linkedOldPurchase` (TR_SALE.cs:18756-18847,
 * TR_PURC.cs:13724-13740, :13283-13312; TR_SALE.cs:16482-16497, :19125-19150). Synthetic fixtures only.
 *
 * The seeded SL book is BOOK_TYPE 'T' (seedCompany, as the desktop's 'Sales Invoice' book). The URD book 043 "Gold URD
 * Purchase" is provisioned by seedCompany (G104, the desktop template's book); a company without it gets a copy of the
 * seeded PR book. These cases switch it on and leave it CUR_USE 'N' afterwards.
 *
 * Expected figures (hand calculation):
 * - Sale line GLD22 net 4.000 × 6,000 (SL_AMT_TYPE N) = 24,000; GST 3% = 720.00; bill 24,720.00.
 * - Old gold line GLD22 net 2.000, touch 90 → fine 1.800; PR_AMT_TYPE F (seedCompany): 1.8 × 5,000 = 9,000.00, tax 0
 *   (a URD book has no default tax code, TR_PURC.cs:11657) → purchase amount 9,000.00, net weight 2.000.
 *   Edited rate 5,500: 1.8 × 5,500 = 9,900.00.
 * - Walk-in 00045: cash = Round(24,720 − 9,000) = 15,720 (TR_SALE.cs:19125-19150); CASH_AMT stored grossed up by the
 *   old amount: 15,720 + 9,000 = 24,720 (TR_SALE.cs:15071-15080); the purchase is on 00050.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceLinkedOldCases(h) {
  const { C, BOOK } = h;
  const URD = '043';
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const SALE_LINE = {
    item: ITEMS.gold.code,
    pcs: '1',
    gross: '4',
    net: '4',
    touch: '91.6',
    rate: '6000',
  };

  async function copyBook(ctx, from, to, set) {
    for (const table of ['BOOK_DATA', 'BOOK_DETL']) {
      const cols = (
        await ctx.owner.$queryRawUnsafe(
          `SELECT column_name c FROM information_schema.columns
            WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id' ORDER BY ordinal_position`,
          table,
        )
      ).map((r) => r.c);
      const select = cols
        .map((c) =>
          c === 'CO_BOOK'
            ? '$3::text'
            : table === 'BOOK_DATA' && c in set
              ? `'${set[c]}'`
              : `"${c}"`,
        )
        .join(',');
      await exec(
        ctx,
        `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
         SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2::text
            AND NOT EXISTS (SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$3::text)`,
        from,
        to,
      );
    }
  }
  /** Run `fn` with the Gold URD purchase book 043 in use, and the cash parties 00045 / 00050 present. */
  async function withUrdBook(ctx, fn) {
    await copyBook(ctx, 'PR', URD, {
      BOOK_NAME: 'Gold URD Purchase',
      BOOK_SNAME: 'GLURD',
      BOOK_TYPE: 'T',
      CUR_USE: 'Y',
    });
    await exec(
      ctx,
      `UPDATE "BOOK_DATA" SET "CUR_USE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
      URD,
    );
    for (const [code, name] of [
      ['00045', 'SYNTHETIC CASH SALES'],
      ['00050', 'SYNTHETIC CASH PURCHASE'],
    ])
      await exec(
        ctx,
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
         SELECT $1::text,'01','01',$2::text,$3::text,'L','20'
          WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "AC_CODE"=$2::text)`,
        code,
        name,
      );
    try {
      return await fn();
    } finally {
      await exec(
        ctx,
        `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        URD,
      );
    }
  }
  const sale = async (ctx, vchNo) =>
    (
      await ctx.rows(
        `SELECT "AC_CODE","TOT_AMT"::float tot,"BILL_OS"::float os,"CASH_AMT"::float cash,
                "OLD_GL_AMT"::float old_amt,"OLD_GL"::float old_wt
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      )
    )[0];
  const linkedPurchases = (ctx, vchNo) =>
    ctx.rows(
      `SELECT "CO_BOOK","VCH_NO","AC_CODE","TOT_AMT"::float tot,"BILL_OS"::float os
         FROM "PR_DATA" WHERE tenant_id=$1 AND "SL_BILL_DBCD"='${BOOK}' AND "SL_BILL_NO"=$2
        ORDER BY "VCH_NO"`,
      vchNo,
    );
  const dialog = (page) => page.getByRole('dialog', { name: 'Old Gold purchase' });
  const roField = (page, label) => dialog(page).getByLabel(`Old Gold ${label}`, { exact: true });
  const purchaseCell = (page, field) => linkedPurchaseCell(dialog(page), field);
  async function enterOldGold(page, rate = '5000') {
    await purchaseCell(page, 'itCode').fill(ITEMS.gold.code);
    // No Esc here: before the item list has opened it goes on to the tag grid, and the cursor lands there a moment later.
    for (const [field, value] of [
      ['pcs', '1'],
      ['grossWt', '2.1'],
      ['netWt', '2'],
      ['touch', '90'],
      ['rate', rate],
    ])
      await purchaseCell(page, field).fill(value);
  }
  const rowAmount = async (page) =>
    Number((await page.getByTestId('sales-old-gold-amount').innerText()).replace(/,/g, ''));
  const rowWeight = async (page) =>
    (await page.getByTestId('sales-old-gold-wt').innerText()).trim();
  const openOldGold = async (page) => {
    await page.getByRole('button', { name: 'Old Gold purchase…', exact: true }).click();
    await dialog(page).waitFor();
  };
  const newSale = async (ctx, user, party) => {
    const { page } = await ctx.session(user);
    await h.openSales(page);
    await h.pickParty(page, party);
    await h.fillLine(page, 0, SALE_LINE);
    return page;
  };

  return [
    C(
      'linked-old.tag-in-the-purchase-window',
      'T06',
      'mutation',
      'PUR-293, TR_PURC.cs:13498-13530: the Old Gold window is the Purchase form, so Esc from its item row opens the tag grid; the tag of a gold line is saved with the linked purchase and comes back on it',
      async (ctx) =>
        withUrdBook(ctx, () =>
          withTagProduct(ctx, ITEMS.gold.code, async () => {
            const page = await newSale(ctx, undefined, PARTIES.local.code);
            await page.setViewportSize({ width: 1366, height: 768 });
            await openOldGold(page);
            await enterOldGold(page);
            await purchaseCell(page, 'rate').press('Escape');
            const tag = (label) => dialog(page).getByLabel(`Tag ${label} row 1`, { exact: true });
            await tag('ItCode').fill(ITEMS.gold.code);
            await tag('ItCode').press('Escape'); // closes the item list
            await tag('TagNo').focus();
            for (let i = 0; i < 100 && (await tag('TagNo').inputValue()) === ''; i++)
              await page.waitForTimeout(100);
            const tagNo = await tag('TagNo').inputValue();
            assert.notEqual(tagNo, '', 'NewTagNo numbers the tag');
            await tag('GrWt').fill('2.1');
            await tag('NetWt').fill('2');
            await ctx.shot(page, 'linked-old-tag');
            await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
            const saved = await h.save(page);
            assert.equal(saved.status(), 201, await saved.text());
            await answerOldPurchasePrint(page);
            const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
            const [purchase] = await linkedPurchases(ctx, vchNo);
            const tags = await ctx.rows(
              `SELECT btrim("TAG_NO"::text) tag,"ITM_GWT"::float gross,"ITM_NWT"::float net FROM "BAR_DETL"
                WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2`,
              purchase.VCH_NO,
            );
            assert.deepEqual(tags, [{ tag: tagNo, gross: 2.1, net: 2 }]);
            await h.loadVoucher(page, vchNo);
            await openOldGold(page);
            await purchaseCell(page, 'rate').press('Escape');
            await dialog(page).locator('[aria-label^="Tag ItCode row"]:focus').waitFor();
            assert.equal(await tag('TagNo').inputValue(), tagNo);
            // The sale goes again, with its purchase and tag: the modules that follow count on the opening stock.
            await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
            await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
            await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
            return {
              observation: `tag ${tagNo} of purchase ${URD}/${purchase.VCH_NO}, read back in the window`,
              expected: { gross: 2.1, net: 2 },
              database: { tags },
              downstream: { sale: vchNo },
            };
          }),
        ),
    ),

    C(
      'linked-old.non-t-book-keeps-exchange-grid',
      'T01',
      'read-only',
      'TR_SALE.cs:18843-18847: a non-T book opens the in-bill MSG_OLD grid; a T book opens the URD purchase instead and never uses the grid',
      async (ctx) => {
        await exec(
          ctx,
          `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='M' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          BOOK,
        );
        let plain;
        try {
          const { page } = await ctx.session();
          await h.openSales(page);
          await page.getByRole('button', { name: '+ Add exchange', exact: true }).waitFor();
          plain = {
            exchange: await page
              .getByRole('button', { name: '+ Add exchange', exact: true })
              .count(),
            linked: await page.getByRole('button', { name: 'Old Gold purchase…' }).count(),
          };
        } finally {
          await exec(
            ctx,
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
            BOOK,
          );
        }
        const { page } = await ctx.session();
        await h.openSales(page);
        await page.getByRole('button', { name: 'Old Gold purchase…', exact: true }).waitFor();
        const tax = {
          exchange: await page.getByRole('button', { name: '+ Add exchange', exact: true }).count(),
          linked: await page.getByRole('button', { name: /^Old (Gold|Silver) purchase…$/ }).count(),
        };
        assert.deepEqual(plain, { exchange: 1, linked: 0 });
        assert.deepEqual(tax, { exchange: 0, linked: 2 });
        await ctx.shot(page, 'linked-old-t-book-rows');
        return {
          observation: `book type M: ${JSON.stringify(plain)}; book type T: ${JSON.stringify(tax)}`,
          expected:
            'M shows the exchange grid only; T shows the Old Gold / Old Silver purchase rows only',
          database: { unchanged: true },
        };
      },
    ),

    C(
      'linked-old.gold-create-reopen-edit-remove',
      'T06',
      'mutation',
      'Owner 2B: T book Old Gold row opens the URD purchase (043, party = sale party, date = sale date, sale bill read-only); Done brings back amount and net weight (TR_PURC.cs:13283-13312); the sale save writes both; reopen shows it, edit changes it, removal deletes it; PUR-288, TR_PURC.cs:13283-13318: a written purchase asks for its print, No first, Yes opens it',
      async (ctx) => {
        return withUrdBook(ctx, async () => {
          const browserDialogs = [];
          const page = await newSale(ctx, undefined, PARTIES.local.code);
          page.on('dialog', (d) => browserDialogs.push(d.message())); // the harness answers it

          // Escape closes the untouched window; a typed purchase stays (TR_PURC.cs:13533-13535, B440).
          await openOldGold(page);
          await purchaseCell(page, 'itCode').focus();
          await page.keyboard.press('Escape'); // the tag grid
          await dialog(page).locator('[aria-label="Tag ItCode row 1"]:focus').waitFor();
          await page.keyboard.press('Escape'); // Cancel, since Done is disabled
          await page.keyboard.press('Escape');
          await dialog(page).waitFor({ state: 'detached' });
          await openOldGold(page);
          await enterOldGold(page);
          // Escape goes on to the tag grid, and from there to Done (TR_PURC.cs:13498-13530).
          await page.keyboard.press('Escape');
          await dialog(page).locator('[aria-label="Tag ItCode row 1"]:focus').waitFor();
          await page.keyboard.press('Escape');
          assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Done');
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
          assert.equal(
            await purchaseCell(page, 'netWt').inputValue(),
            '2',
            'Escape leaves a typed purchase open',
          );
          await ctx.shot(page, 'linked-old-escape-keeps');
          await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          assert.equal(await rowAmount(page), 0, 'Cancel keeps nothing');
          const focused = await page.evaluate(() => ({
            text: document.activeElement?.textContent,
            html: document.activeElement?.outerHTML.slice(0, 160),
            inert: document.querySelector('form')?.hasAttribute('inert'),
          }));
          assert.equal(
            focused.text,
            'Old Gold purchase…',
            `focus back on the row (focused ${JSON.stringify(focused)})`,
          );

          // Enter on the row opens it again; the locked header.
          await page.keyboard.press('Enter');
          await dialog(page).waitFor();
          const header = {
            book: await roField(page, 'Book').inputValue(),
            party: await roField(page, 'Party').inputValue(),
            saleBill: await roField(page, 'Sale Bill').inputValue(),
            readOnly: await roField(page, 'Book').evaluate((el) => el.readOnly),
          };
          assert.equal(header.book, `${URD} — Gold URD Purchase`);
          assert.match(header.party, new RegExp(`^${PARTIES.local.code}`));
          assert.equal(header.saleBill, `${BOOK}/new`);
          assert.equal(header.readOnly, true);
          assert.equal(
            await page
              .locator('form')
              .first()
              .evaluate((f) => f.hasAttribute('inert')),
            true,
            'the sale form is inert while the purchase is open',
          );
          await enterOldGold(page);
          assert.match(
            await dialog(page).getByTestId('linked-old-totals').innerText(),
            /Amount ₹9,000\.00 · Net Wt 2\.000 g/,
          );
          await ctx.shot(page, 'linked-old-modal');
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          assert.equal(await rowAmount(page), 9000);
          assert.match(await rowWeight(page), /^2\.000 g/);

          const created = await h.save(page);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(page);
          const sent = created.request().postDataJSON();
          assert.equal(sent.linkedOldPurchase.gold.lines.length, 1);
          assert.equal(sent.oldGold, undefined, 'no in-bill rows beside the linked purchase');
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const afterCreate = {
            sale: await sale(ctx, vchNo),
            purchases: await linkedPurchases(ctx, vchNo),
          };
          assert.deepEqual(
            [
              afterCreate.sale.tot,
              afterCreate.sale.old_amt,
              afterCreate.sale.old_wt,
              afterCreate.sale.os,
            ],
            [24720, 9000, 2, 15720],
          );
          assert.equal(afterCreate.purchases.length, 1);
          assert.deepEqual(
            [
              afterCreate.purchases[0].CO_BOOK,
              afterCreate.purchases[0].AC_CODE,
              afterCreate.purchases[0].tot,
            ],
            [URD, PARTIES.local.code, 9000],
          );
          const purchaseNo = afterCreate.purchases[0].VCH_NO;
          // B260: the URD line starts WthStk N (NextDm TR_PURC.cs:6325-6334), so it writes no MAIN_STOCK row
          // (Purc_Stk moves only 'Y', Ac_Stock.cs:140); the desktop's 043 line: WITH_STOCK N, 0 rows.
          assert.equal(sent.linkedOldPurchase.gold.lines[0].withStock, 'N');
          const urdStock = {
            withStock: (
              await ctx.rows(
                `SELECT btrim("WITH_STOCK") ws FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
                URD,
                purchaseNo,
              )
            ).map((r) => r.ws),
            stockRows: (
              await ctx.rows(
                `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
                URD,
                purchaseNo,
              )
            )[0].n,
          };
          assert.deepEqual(urdStock, { withStock: ['N'], stockRows: 0 });

          // Reopen: the row from linkedOldPurchases; the modal shows the stored purchase; edit the rate.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          assert.equal(await rowAmount(page), 9000);
          assert.match(await rowWeight(page), new RegExp(`${URD}/${purchaseNo}`));
          await openOldGold(page);
          assert.equal(await purchaseCell(page, 'netWt').inputValue(), '2');
          // Ctrl+D asks (TR_PURC.cs:6398-6408); No keeps the row.
          page.removeAllListeners('dialog');
          const asked = page.waitForEvent('dialog');
          const pressed = purchaseCell(page, 'netWt').press('Control+d');
          const question = await asked;
          assert.equal(question.message(), 'This Row Record will Removed permantley ?');
          await question.dismiss();
          await pressed;
          page.on('dialog', (d) => void d.accept());
          assert.equal(await purchaseCell(page, 'netWt').inputValue(), '2', 'the row is kept');
          await purchaseCell(page, 'rate').fill('5500');
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          assert.equal(await rowAmount(page), 9900);
          const edited = await h.save(page, 'Save');
          assert.equal(edited.status(), 200, await edited.text());
          const printed = await answerOldPurchasePrint(page, { yes: true });
          assert.equal(printed.key, `(${URD}/${purchaseNo})`);
          assert.match(
            printed.text,
            new RegExp(`${purchaseNo}[^]*9,?900`),
            'the purchase is printed',
          );
          const afterEdit = {
            sale: await sale(ctx, vchNo),
            purchases: await linkedPurchases(ctx, vchNo),
          };
          assert.deepEqual([afterEdit.sale.old_amt, afterEdit.sale.os], [9900, 14820]);
          assert.deepEqual(
            afterEdit.purchases.map((p) => [p.VCH_NO, p.tot]),
            [[purchaseNo, 9900]],
            'the same purchase is edited',
          );

          // A sale-only edit (description): no linkedOldPurchase, the purchase row is not touched.
          const stamp = async () =>
            (
              await ctx.rows(
                `SELECT xmin::text x,"TOT_AMT"::float tot FROM "PR_DATA"
                  WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2`,
                purchaseNo,
              )
            )[0];
          const beforeRemark = await stamp();
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          await openSettlement(page);
          await page
            .locator('.field')
            .filter({ has: page.locator('label', { hasText: /^Vch Desc$/ }) })
            .locator('input')
            .first()
            .fill('synthetic remark');
          const remarkOnly = await h.save(page, 'Save');
          assert.equal(remarkOnly.status(), 200, await remarkOnly.text());
          assert.equal(
            'linkedOldPurchase' in remarkOnly.request().postDataJSON(),
            false,
            'a sale-only edit sends no linkedOldPurchase',
          );
          const afterRemark = await stamp();
          assert.deepEqual(afterRemark, beforeRemark, 'the linked purchase row is unchanged');
          assert.equal((await sale(ctx, vchNo)).old_amt, 9900);

          // B366: a typed 0 takes the amount off the bill; the purchase stays, and the reopened bill shows the 0.
          page.on('dialog', (d) => browserDialogs.push(d.message())); // the print question above took the first one off
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          await openSettlement(page);
          const amountBox = page
            .locator('.field')
            .filter({ has: page.locator('label', { hasText: /^Old Gold ₹$/ }) })
            .locator('input');
          assert.equal(await amountBox.inputValue(), '9900.00');
          await amountBox.fill('0');
          await amountBox.press('Enter');
          assert.equal(await dialog(page).count(), 0, 'a 0 opens no purchase');
          const takenOff = await h.save(page, 'Save');
          assert.equal(takenOff.status(), 200, await takenOff.text());
          assert.deepEqual(takenOff.request().postDataJSON().oldMetalOff, ['gold']);
          assert.deepEqual(await stamp(), beforeRemark, 'the purchase is as it was');
          const afterOff = await sale(ctx, vchNo);
          assert.deepEqual(
            [afterOff.old_amt, afterOff.old_wt, afterOff.os],
            [0, afterCreate.sale.old_wt, 24720],
          );
          assert.deepEqual(browserDialogs, [], 'no browser alert/confirm so far');

          // Remove: it asks, the row is cleared and the save deletes the purchase.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          await openSettlement(page);
          assert.equal(await amountBox.inputValue(), '', 'the reopened bill shows the saved 0');
          assert.equal(await rowAmount(page), 0);
          assert.match(
            await rowWeight(page),
            new RegExp(`${URD}/${purchaseNo}`),
            'the purchase is still named',
          );
          await page.getByRole('button', { name: 'Remove Old Gold purchase', exact: true }).click();
          assert.equal(await rowAmount(page), 0);
          const removed = await h.save(page, 'Save');
          assert.equal(removed.status(), 200, await removed.text());
          // B394: a removal names what goes; a purchase left out is never removed.
          assert.deepEqual(removed.request().postDataJSON().linkedOldPurchase, {
            remove: [{ coBook: URD, vchNo: purchaseNo }],
          });
          const afterRemove = {
            sale: await sale(ctx, vchNo),
            purchases: await linkedPurchases(ctx, vchNo),
          };
          assert.deepEqual([afterRemove.sale.old_amt, afterRemove.sale.os], [0, 24720]);
          assert.deepEqual(afterRemove.purchases, []);
          assert.equal(browserDialogs.length, 1, browserDialogs.join(' | '));
          assert.match(
            browserDialogs[0],
            /^Remove this Old Gold purchase\? Purchase .* is deleted/,
          );
          return {
            observation: `sale ${vchNo}: created ${JSON.stringify(afterCreate)}; edited ${JSON.stringify(afterEdit)}; removed ${JSON.stringify(afterRemove)}`,
            expected: { created: [9000, 15720], edited: [9900, 14820], removed: [0, 24720] },
            database: { afterCreate, afterEdit, afterRemove },
            downstream: { purchaseNo },
          };
        });
      },
    ),

    C(
      'linked-old.walk-in-cash-prefill',
      'T06',
      'mutation',
      'TR_PURC.cs:13724-13740 (00045 → 00050) and TR_SALE.cs:19125-19150: the walk-in cash is the desktop figure, written again over a typed one; CASH_AMT stored grossed up (TR_SALE.cs:15071-15080)',
      async (ctx) =>
        withUrdBook(ctx, async () => {
          const page = await newSale(ctx, undefined, '00045');
          const cashValue = (v) =>
            page.waitForFunction(
              (want) => document.querySelector('[data-testid="sales-cash"]')?.value === want,
              v,
            );
          const addOldGold = async () => {
            await openOldGold(page);
            await enterOldGold(page);
            await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
            await dialog(page).waitFor({ state: 'detached' });
          };
          await page.getByTestId('sales-cash').fill('500'); // the operator's own figure
          await openOldGold(page);
          assert.equal(await roField(page, 'Party').inputValue(), '00050 (cash purchase)');
          assert.equal(await roField(page, 'Inter-state').inputValue(), 'No (CGST+SGST)');
          await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          await addOldGold();
          await cashValue('15720');
          const prefilled = await page.getByTestId('sales-cash').inputValue();
          // Without the purchase the cash party pays the whole bill (:19140-19148): every BILL_TOTAL writes the cash
          // again, so the typed 500 does not come back (SAL-507; the web kept it before).
          await page.getByRole('button', { name: 'Remove Old Gold purchase', exact: true }).click();
          await cashValue('24720');
          await addOldGold();
          await cashValue('15720');

          // A typed cash is written over by the desktop figure too (:19125-19150). The server still refuses another
          // cash by name: apps/api/test/saleLinkedOldPurchase.db.test.ts.
          await page.getByTestId('sales-cash').fill('15000');
          await cashValue('15720');
          const created = await h.save(page);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(page);
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const head = await sale(ctx, vchNo);
          const purchases = await linkedPurchases(ctx, vchNo);
          assert.deepEqual([head.AC_CODE, head.cash, head.old_amt], ['00045', 24720, 9000]);
          assert.deepEqual(
            purchases.map((p) => [p.AC_CODE, p.tot]),
            [['00050', 9000]],
          );

          // Delete the sale: the linked purchase goes with it (TR_SALE.cs:16159-16175).
          // The Delete confirm is accepted by the harness's page dialog handler. The save cleared the form
          // (B122, TR_SALE.cs:16263), so the bill is reopened by its number first.
          await h.loadVoucher(page, vchNo);
          await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
          await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
          const afterDelete = await linkedPurchases(ctx, vchNo);
          assert.deepEqual(afterDelete, []);
          return {
            observation: `prefill ${prefilled} (24,720 after removal, a typed 15,000 written over); saved ${vchNo} ${JSON.stringify(head)}; purchases ${JSON.stringify(purchases)}; after delete ${afterDelete.length}`,
            expected: { cash: 15720, storedCash: 24720, purchaseParty: '00050' },
            database: { head, purchases, afterDelete },
            downstream: { deleteCascade: afterDelete.length === 0 },
          };
        }),
    ),

    C(
      'linked-old.walkin-of-a-web-company',
      'T06',
      'mutation',
      'C13: WALKIN, the cash party of a company made on the web, buys the old gold as 00050 and pays in cash as 00045 does (TR_PURC.cs:13724-13740, :15087-15090); a company with the number only opens its new bill on 00045',
      async (ctx) =>
        withUrdBook(ctx, async () => {
          // The bill of a web company opens on WALKIN by itself.
          const { page } = await ctx.session();
          await h.openSales(page);
          const party = page.getByPlaceholder('search accounts… (F1)').first();
          assert.equal(await party.inputValue(), 'WALKIN');
          await h.fillLine(page, 0, SALE_LINE);
          const cashValue = (v) =>
            page.waitForFunction(
              (want) => document.querySelector('[data-testid="sales-cash"]')?.value === want,
              v,
            );
          await openOldGold(page);
          assert.equal(await roField(page, 'Party').inputValue(), '00050 (cash purchase)');
          await enterOldGold(page);
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          await cashValue('15720');
          const created = await h.save(page);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(page);
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const stored = async () => ({
            head: await sale(ctx, vchNo),
            purchases: await linkedPurchases(ctx, vchNo),
            ledger: await ctx.rows(
              `SELECT "CO_BOOK" book, btrim("AC_CODE") ac, sum("DR_AMT")::float dr, sum("CR_AMT")::float cr
                 FROM "AC_DATA" WHERE tenant_id=$1 AND (("CO_BOOK"='${BOOK}' AND "VCH_NO"=$2)
                   OR ("CO_BOOK"='${URD}' AND "VCH_NO" IN (SELECT "VCH_NO" FROM "PR_DATA" WHERE tenant_id=$1
                        AND "CO_BOOK"='${URD}' AND "SL_BILL_DBCD"='${BOOK}' AND "SL_BILL_NO"=$2)))
                GROUP BY 1,2 ORDER BY 1,2`,
              vchNo,
            ),
          });
          const first = await stored();
          assert.deepEqual(
            [first.head.AC_CODE, first.head.cash, first.head.old_amt],
            ['WALKIN', 24720, 9000],
          );
          assert.deepEqual(
            first.purchases.map((p) => [p.AC_CODE, p.tot, p.os]),
            [['00050', 9000, 0]],
          );
          assert.deepEqual(
            first.ledger.filter((l) => l.book === URD && l.ac === 'WALKIN'),
            [],
          );

          // Reopened and saved unchanged: nothing moves.
          await h.loadVoucher(page, vchNo);
          const again = await h.save(page);
          assert.equal(again.status(), 200, await again.text());
          assert.deepEqual(await stored(), first);
          await h.loadVoucher(page, vchNo);
          await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
          await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
          const afterDelete = await linkedPurchases(ctx, vchNo);
          assert.deepEqual(afterDelete, []);

          // A company moved over from the desktop has 00045 and no WALKIN: the new bill opens on its own account.
          const rename = (from, to) =>
            exec(
              ctx,
              `UPDATE "AC_MAST" SET "AC_CODE"=$3 WHERE tenant_id=$1 AND btrim("AC_CODE")=$2::text`,
              from,
              to,
            );
          await rename('WALKIN', 'WALKINX');
          let opened;
          try {
            await page.reload();
            await page.waitForFunction(
              () =>
                document.querySelector('input[placeholder="search accounts… (F1)"]')?.value ===
                '00045',
            );
            opened = await party.inputValue();
            assert.equal(opened, '00045');
          } finally {
            await rename('WALKINX', 'WALKIN');
          }
          return {
            observation: `saved ${vchNo} ${JSON.stringify(first)}; the same after an unchanged save; ${afterDelete.length} purchases after the delete; with numbers only the bill opens on ${opened}`,
            expected: { cash: 15720, storedCash: 24720, purchaseParty: '00050', opensOn: '00045' },
            database: { first, afterDelete },
            downstream: { deleteCascade: afterDelete.length === 0 },
          };
        }),
    ),

    C(
      'linked-old.no-purchase-right',
      'T11',
      'mutation',
      "B389 (desktop rule, TR_SALE.cs:18756-18834, TR_PURC.cs:10998-11005, :12439-12441): a user with the Sales right and no Purchase right opens the whole Old Gold window (item name, stock line, columns), and the sale with its new old-gold purchase saves and posts as the administrator's; reopened, the bill shows the old gold amount and weight; saved again with the purchase unchanged, the purchase is not touched",
      async (ctx) =>
        withUrdBook(ctx, async () => {
          // B407: every signed-in user reads the settings now, so a failed read stands in for the missing right. When
          // the read fails (both tries) the purchase amount cannot be computed: Done is disabled, with the reason.
          let { page } = await ctx.session(h.as(USERS.clerk.user));
          const failSettings = (route) =>
            new URL(route.request().url()).pathname === '/api/settings' &&
            route.request().method() === 'GET'
              ? // a 4xx: the harness lets 4xx answers through; any failed read counts (both tries)
                route.fulfill({
                  status: 400,
                  contentType: 'application/json',
                  body: '{"error":"x"}',
                })
              : route.fallback();
          await page.route('**/api/settings*', failSettings);
          await h.openSales(page);
          await h.pickParty(page, PARTIES.local.code);
          await h.fillLine(page, 0, SALE_LINE);
          await openOldGold(page);
          await enterOldGold(page);
          await dialog(page).getByTestId('linked-old-settings-error').waitFor();
          const doneWithoutSettings = await dialog(page)
            .getByRole('button', { name: 'Done', exact: true })
            .isDisabled();
          assert.equal(doneWithoutSettings, true);
          await page.keyboard.press('Escape'); // the tag grid
          await dialog(page).locator('[aria-label="Tag ItCode row 1"]:focus').waitFor();
          await page.keyboard.press('Escape'); // Cancel, since Done is disabled
          await page.keyboard.press('Enter');
          await dialog(page).waitFor({ state: 'detached' });
          await page.unroute('**/api/settings*', failSettings);
          // With the settings read (B407: no Utilities/Settings row needed) Done works.
          page = await newSale(ctx, h.as(USERS.clerk.user), PARTIES.local.code);
          await openOldGold(page);
          await enterOldGold(page);
          // The window the administrator sees: the item's name and stock (GET /purchases/item-info) and the grid's
          // columns (GET /purchases/entry-helps), both read with the Sales right (B389).
          await dialog(page)
            .getByTestId('purchase-item-stock')
            .filter({ hasText: `Item Wt ${ITEMS.gold.code}` })
            .waitFor();
          const window = {
            name: await dialog(page).getByLabel('Item Name row 1', { exact: true }).inputValue(),
            stock: (await dialog(page).getByTestId('purchase-item-stock').innerText()).trim(),
            columns: (
              await dialog(page)
                .getByTestId('purchase-line-grid')
                .locator('thead th')
                .allInnerTexts()
            ).map((t) => t.trim()),
            totals: (await dialog(page).getByTestId('linked-old-totals').innerText()).trim(),
          };
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          assert.equal(window.name, ITEMS.gold.name);
          assert.match(window.totals, /Amount ₹9,000\.00 · Net Wt 2\.000 g/);
          await dialog(page).waitFor({ state: 'detached' });
          const created = await h.save(page);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(page);
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const saved = {
            sale: await sale(ctx, vchNo),
            purchases: await linkedPurchases(ctx, vchNo),
          };
          // The administrator's figures of linked-old.gold-create-reopen-edit-remove.
          assert.deepEqual(
            [saved.sale.tot, saved.sale.old_amt, saved.sale.old_wt, saved.sale.os],
            [24720, 9000, 2, 15720],
          );
          assert.deepEqual(
            saved.purchases.map((p) => [p.CO_BOOK, p.AC_CODE, p.tot]),
            [[URD, PARTIES.local.code, 9000]],
          );
          const purchaseNo = saved.purchases[0].VCH_NO;
          const legs = await ctx.rows(
            `SELECT btrim("AC_CODE") ac,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr
               FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2 ORDER BY 1,2,3`,
            purchaseNo,
          );

          // Reopened by the same user (no Purchase view): the bill's Old Gold shows its amount and weight.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          assert.equal(await rowAmount(page), 9000);
          assert.match(await rowWeight(page), new RegExp(`^2\\.000 g · ${URD}/${purchaseNo}`));
          const stamp = async () =>
            (
              await ctx.rows(
                `SELECT xmin::text x FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2`,
                purchaseNo,
              )
            )[0];
          const before = await stamp();
          await openSettlement(page);
          await page
            .locator('.field')
            .filter({ has: page.locator('label', { hasText: /^Vch Desc$/ }) })
            .locator('input')
            .first()
            .fill('synthetic clerk remark');
          const again = await h.save(page, 'Save');
          assert.equal(again.status(), 200, await again.text());
          assert.deepEqual(await stamp(), before, 'the purchase is not touched');
          return {
            observation: `clerk without Purchase: window ${JSON.stringify(window)}; sale ${vchNo} ${JSON.stringify(saved)}; purchase legs ${JSON.stringify(legs)}; saved again 200`,
            expected: { sale: [24720, 9000, 2, 15720], purchase: [URD, 9000] },
            database: { saved, legs },
            downstream: { purchaseNo, reopened: { amount: 9000, weight: '2.000 g' } },
          };
        }),
    ),

    C(
      'linked-old.sales-counter-choice',
      'T18',
      'mutation',
      'O12 with B389: a user made with the choice "Sales counter" saves a new bill with old gold, and no call of it is refused',
      async (ctx) =>
        withUrdBook(ctx, async () => {
          // The users module reads this one's screen, so it is asked for here and not at the top.
          const { forget, userWithChoice } = await import('./newUserPermissions.mjs');
          const name = 'QT12GOLD';
          await forget(ctx, name, [], []);
          try {
            const { page, requests } = await userWithChoice(ctx, name, 'Sales counter');
            await h.openSales(page);
            await h.pickParty(page, PARTIES.local.code);
            await h.fillLine(page, 0, SALE_LINE);
            await openOldGold(page);
            await enterOldGold(page);
            await dialog(page)
              .getByTestId('purchase-item-stock')
              .filter({ hasText: `Item Wt ${ITEMS.gold.code}` })
              .waitFor();
            await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
            await dialog(page).waitFor({ state: 'detached' });
            const created = await h.save(page);
            assert.equal(created.status(), 201, await created.text());
            await answerOldPurchasePrint(page);
            const vchNo = String((await created.json()).vchNo).padStart(5, '0');
            const saved = await sale(ctx, vchNo);
            const purchases = (await linkedPurchases(ctx, vchNo)).map((p) => [
              p.CO_BOOK,
              p.AC_CODE,
              p.tot,
            ]);
            assert.deepEqual(
              [saved.tot, saved.old_amt, saved.old_wt, saved.os],
              [24720, 9000, 2, 15720],
            );
            assert.deepEqual(purchases, [[URD, PARTIES.local.code, 9000]]);
            await page.waitForLoadState('networkidle');
            const refused = requests
              .filter((r) => r.status === 403)
              .map((r) => `${r.method} ${r.path}`);
            assert.deepEqual([...new Set(refused)], [], 'a call the bill needs was refused');
            return {
              observation: `bill ${vchNo} with old gold saved by a Sales counter user; no call refused`,
              expected: { sale: [24720, 9000, 2, 15720], purchase: [URD, 9000], refused: [] },
              database: { saved, purchases },
              downstream: { refused },
            };
          } finally {
            await forget(ctx, name, [], []);
          }
        }),
    ),

    C(
      'linked-old.inter-state-party',
      'T06',
      'mutation',
      "Owner 2B: the purchase is on the sale's party, so its GST split is the party's (AC_GST_TYPE I → IGST); the modal shows it read-only and the save is accepted; B113: the tax row goes by code",
      async (ctx) =>
        withUrdBook(ctx, async () => {
          const page = await newSale(ctx, undefined, PARTIES.interState.code);
          await openOldGold(page);
          const split = await roField(page, 'Inter-state').inputValue();
          assert.equal(split, 'Yes (IGST)');
          // B113: the tax row is picked by its code (TAX_MAST 10, GST 3%), which fills the rate.
          await dialog(page).getByLabel('Tax code').selectOption('10');
          assert.equal(await roField(page, 'Tax %').inputValue(), '3');
          await enterOldGold(page);
          // 1.8 × 5,000 = 9,000.00; IGST 3% = 270.00; amount 9,270.00.
          assert.match(
            await dialog(page).getByTestId('linked-old-totals').innerText(),
            /Amount ₹9,270\.00/,
          );
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          const created = await h.save(page);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(page);
          assert.equal(created.request().postDataJSON().linkedOldPurchase.gold.interState, true);
          assert.equal(created.request().postDataJSON().linkedOldPurchase.gold.taxCode, '10');
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const purchases = await linkedPurchases(ctx, vchNo);
          const head = await sale(ctx, vchNo);
          assert.deepEqual(
            purchases.map((p) => [p.AC_CODE, p.tot, p.os]),
            [[PARTIES.interState.code, 9270, 9270]],
          );
          assert.equal(head.old_amt, 9270);
          // The save cleared the form (B122, TR_SALE.cs:16263); reopened, the row shows the stored amount.
          await h.loadVoucher(page, vchNo);
          assert.equal(await rowAmount(page), 9270, 'the row shows the stored amount');
          await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
          await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
          return {
            observation: `modal ${split}; saved ${vchNo}; purchases ${JSON.stringify(purchases)}; OLD_GL_AMT ${head.old_amt}`,
            expected: { interState: true, amount: 9270 },
            database: { purchases, head },
            downstream: { deleted: true },
          };
        }),
    ),

    C(
      'linked-old.typed-again-edits-the-purchase',
      'T06',
      'mutation',
      'B394 (Win(2) D8; TR_PURC.cs:13724-13741): another Old Gold amount typed on the bill reopens the purchase already linked to it, changed and saved under its number; no second purchase; the row, OLD_GL_AMT and BILL_OS follow (TR_PURC.cs:13283-13312, TR_SALE.cs:15064-15065, :19150). The bill screen offers no second purchase',
      async (ctx) =>
        withUrdBook(ctx, async () => {
          const page = await newSale(ctx, undefined, PARTIES.local.code);
          await openOldGold(page);
          await enterOldGold(page); // 1.8 x 5,000 = 9,000.00
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          const created = await h.save(page);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(page);
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const [first] = await linkedPurchases(ctx, vchNo);

          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await h.loadVoucher(page, vchNo);
          await openSettlement(page);
          const amountBox = page
            .locator('.field')
            .filter({ has: page.locator('label', { hasText: /^Old Gold ₹$/ }) })
            .locator('input');
          await amountBox.fill('7200');
          await amountBox.press('Enter');
          await dialog(page).waitFor();
          // The window holds the linked purchase, not a blank one.
          const reopened = {
            item: await purchaseCell(page, 'itCode').inputValue(),
            rate: await purchaseCell(page, 'rate').inputValue(),
          };
          await purchaseCell(page, 'rate').fill('4000'); // 1.8 x 4,000 = 7,200.00
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
          await dialog(page).waitFor({ state: 'detached' });
          const shown = await rowAmount(page);
          const another = await page
            .getByRole('button', { name: /Another Old Gold purchase/ })
            .count();
          const updated = await h.save(page, 'Save');
          assert.equal(updated.status(), 200, await updated.text());
          await answerOldPurchasePrint(page);
          const sent = updated.request().postDataJSON().linkedOldPurchase;
          const purchases = await linkedPurchases(ctx, vchNo);
          const head = await sale(ctx, vchNo);
          const legs = await ctx.rows(
            `SELECT btrim("AC_CODE") ac,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr
               FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2 ORDER BY 1,2,3`,
            first.VCH_NO,
          );
          const observation = {
            reopened: reopened.item === ITEMS.gold.code && Number(reopened.rate) === 5000,
            anotherButton: another,
            sentAsOne: !Array.isArray(sent?.gold) && !('remove' in (sent ?? {})),
            row: shown,
            purchases: purchases.map((p) => [p.VCH_NO === first.VCH_NO, p.os]),
            // Bill 24,720.00 (header comment): OLD_GL_AMT 7,200 and BILL_OS 24,720 - 7,200 = 17,520.
            bill: [head.old_amt, head.os],
            partyCredit: legs.find((l) => l.ac === PARTIES.local.code)?.cr,
          };
          const expected = {
            reopened: true,
            anotherButton: 0,
            sentAsOne: true,
            row: 7200,
            purchases: [[true, 7200]],
            bill: [7200, 17520],
            partyCredit: 7200,
          };
          assert.deepEqual(observation, expected);
          await page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click();
          await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
          return {
            observation: JSON.stringify(observation),
            expected,
            database: { purchases, head, legs },
            downstream: { partyCredit: observation.partyCredit, deletedWithTheSale: true },
          };
        }),
    ),

    C(
      'linked-old.change-without-purchase-edit',
      'T11',
      'refusal',
      'B394 (TR_PURC.cs:12439-12441): a user who may view Purchase but not edit it reopens the bill and changes its Old Gold purchase; the save is refused with "You Have No Rights....." and the bill and the purchase stay as they were',
      async (ctx) =>
        withUrdBook(ctx, async () => {
          const admin = await newSale(ctx, undefined, PARTIES.local.code);
          await openOldGold(admin);
          await enterOldGold(admin);
          await dialog(admin).getByRole('button', { name: 'Done', exact: true }).click();
          const created = await h.save(admin);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(admin);
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const [first] = await linkedPurchases(ctx, vchNo);
          const stamp = () =>
            ctx.rows(
              `SELECT xmin::text x,row_id::text id FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2
               UNION ALL SELECT xmin::text,row_id::text FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${URD}' AND "VCH_NO"=$2
               ORDER BY 2`,
              first.VCH_NO,
            );
          const before = { stamp: await stamp(), sale: await sale(ctx, vchNo) };
          const granted = await ctx.rows(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,'Purchase','Purchase Invoice','Y','N','N','Y') RETURNING row_id::text id`,
            USERS.clerk.user,
          );
          try {
            const { page } = await ctx.session(h.as(USERS.clerk.user));
            await page.setViewportSize({ width: 1366, height: 768 });
            await h.openSales(page);
            await h.loadVoucher(page, vchNo);
            await openOldGold(page);
            await purchaseCell(page, 'rate').fill('4000');
            await dialog(page).getByRole('button', { name: 'Done', exact: true }).click();
            await dialog(page).waitFor({ state: 'detached' });
            const refused = await h.save(page, 'Save');
            await page.getByText('You Have No Rights.....', { exact: true }).first().waitFor();
            const after = { stamp: await stamp(), sale: await sale(ctx, vchNo) };
            const observation = `save ${refused.status()} ${JSON.stringify((await refused.json()).message)}; unchanged ${JSON.stringify(after) === JSON.stringify(before)}`;
            const expected = 'save 403 "You Have No Rights....."; unchanged true';
            assert.equal(observation, expected);
            return { observation, expected, database: { before, after } };
          } finally {
            for (const { id } of granted)
              await ctx.owner.$executeRawUnsafe(
                `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND row_id::text=$2`,
                ctx.tenantId,
                id,
              );
          }
        }),
    ),

    C(
      'linked-old.no-urd-book',
      'T06',
      'refusal',
      "urdBook.ts rule (4): no 043 and no single 'Gold URD' purchase book → the row says how to create one; Done is disabled",
      async (ctx) => {
        await exec(
          ctx,
          `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          URD,
        );
        const { page } = await ctx.session();
        await h.openSales(page);
        await openOldGold(page);
        const alert = dialog(page).getByTestId('linked-old-no-book');
        await alert.waitFor();
        const text = await alert.innerText();
        assert.match(text, /Create a Gold URD Purchase book in Books \/ Series \(code 043/);
        assert.equal(
          await dialog(page).getByRole('button', { name: 'Done', exact: true }).isDisabled(),
          true,
        );
        await page.keyboard.press('Escape');
        await dialog(page).waitFor({ state: 'detached' });
        return {
          observation: `message "${text}"`,
          expected: 'the resolver message, Done disabled',
          database: { unchanged: true },
        };
      },
    ),
  ];
}
