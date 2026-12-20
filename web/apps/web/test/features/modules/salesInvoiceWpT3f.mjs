import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { createIssue as createApprovalIssue, seedApprovalTag } from './approvalHelpers.mjs';

/**
 * WP-T3F (the Mac's take-over of the Sales leftovers of WP-T3): U238, U209 (Print Name, HuId, stone sub-grid), U240 and
 * G205, at 1366x768. Expected values are worked from the desktop source beside each case.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceWpT3fCases(h) {
  const { C, BOOK } = h;
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const focused = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  async function waitFocus(page, label) {
    for (let i = 0; i < 40 && (await focused(page)) !== label; i++) await page.waitForTimeout(50);
    return focused(page);
  }
  const STONE = 'T3DIA';
  async function seedStoneItem(ctx) {
    // ITEM_MAST.OTH_RATE / CON_PRC are the stone grid's Rate and Con% defaults (TR_SALE.cs:8270-8281).
    await exec(
      ctx,
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","OTH_RATE","CON_PRC")
       SELECT $1::text,'01',$2::text,'WP-T3F DIAMOND','D',$3::text,4000,0.2
        WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "IT_CODE"=$2::text)`,
      STONE,
      ITEMS.gold.group,
    );
  }

  return [
    C(
      'wp-t3f.tag-not-in-stock-help',
      'T17',
      'read-only',
      'U238, TR_SALE.cs:12369-12440: Enter in the TagNo cell looks the tag up in stock; a tag that is issued on approval (not in stock) opens the DataCare Help list of tags in stock and the row stays empty; a pick fills the row; a tag already on another row says "Duplicate Tag No" at once',
      async (ctx) => {
        const inStock = await seedApprovalTag(ctx, 'T3S');
        const issued = await seedApprovalTag(ctx, 'T3I');
        await createApprovalIssue(ctx, issued.tag, 'wp-t3f not in stock');
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        const tag1 = page.getByLabel('Tag line 1', { exact: true });
        await tag1.fill(issued.tag);
        await tag1.press('Enter');
        const help = page.getByRole('dialog', { name: 'Tag line 1 help' });
        await help.waitFor();
        const listed = await help.locator('tr[data-row]').allInnerTexts();
        const shownIssued = listed.some((row) => row.includes(issued.tag));
        const shownInStock = listed.some((row) => row.includes(inStock.tag));
        const itemWhileOpen = await page.getByLabel('Item line 1', { exact: true }).inputValue();
        assert.equal(shownIssued, false, 'the issued tag is not in the list');
        assert.equal(shownInStock, true, 'the tag in stock is listed');
        assert.equal(itemWhileOpen, '', 'the row stays empty');
        await help.locator('tr[data-row]', { hasText: inStock.tag }).first().dblclick();
        await page.waitForFunction(
          (code) => document.querySelector('input[aria-label="Item line 1"]')?.value === code,
          ITEMS.gold.code,
        );
        const filled = {
          tag: await tag1.inputValue(),
          item: await page.getByLabel('Item line 1', { exact: true }).inputValue(),
          gross: await page.getByLabel('Gross line 1', { exact: true }).inputValue(),
        };
        assert.deepEqual(filled, { tag: inStock.tag, item: ITEMS.gold.code, gross: '10.5' });
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        const tag2 = page.getByLabel('Tag line 2', { exact: true });
        await tag2.fill(inStock.tag);
        await tag2.locator('xpath=..').getByText(inStock.tag, { exact: true }).first().waitFor();
        const alert = page.waitForEvent('dialog');
        await tag2.press('Enter');
        const message = await alert;
        const said = message.message();
        assert.equal(said, 'Duplicate Tag No');
        // The typed tag stays in the cell; the row is not filled (TR_SALE.cs:12437-12438 returns).
        await page.waitForTimeout(300);
        const row2Tag = await tag2.inputValue();
        assert.equal(row2Tag, inStock.tag);
        const row2Item = await page.getByLabel('Item line 2', { exact: true }).inputValue();
        assert.equal(row2Item, '');
        await ctx.shot(page, 'sales-tag-not-in-stock');
        return {
          observation: `issued ${issued.tag}: help opened, listed ${listed.length} rows (issued shown ${shownIssued}, in stock shown ${shownInStock}); pick filled ${JSON.stringify(filled)}; same tag on row 2: "${said}", row 2 item '${row2Item}'`,
          expected: { helpOpens: true, rowFilledByPick: true, duplicate: 'Duplicate Tag No' },
        };
      },
    ),

    C(
      'wp-t3f.print-name-huid-stone-grid',
      'T01',
      'mutation',
      'U209, TR_SALE.cs:11896-13173 and MSG_IDTL :8003-8640: Item Enter goes to the Print Name box (filled with the item name, :12959-12968) and on to Design (:19656-19665); Size goes to HuId (column 9); Gross Enter opens the stone grid on its blank row (:13104-13112), whose ItCode takes OTH_RATE / CON_PRC (:8270-8281); a stone row prices Weight x Rate and its ConWt / NetAmt sums set Ls Wt, Net Wt and Oth Amt (:8556-8640); a blank ItCode Enter returns to Net Wt (:8243-8251). The save writes ITM_REMARK, HM_ID, ITM_OTH_WT and the SL_IDTL row (:15449, :15546-15600)',
      async (ctx) => {
        await seedStoneItem(ctx);
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await waitFocus(page, 'Tag line 1');
        const path = [await focused(page)];
        const step = async (value) => {
          if (value !== undefined) await page.keyboard.type(value);
          const from = path[path.length - 1];
          await page.keyboard.press('Enter');
          for (let i = 0; i < 40 && (await focused(page)) === from; i++)
            await page.waitForTimeout(50);
          path.push(await focused(page));
        };
        await step(); // blank tag
        const item = page.getByLabel('Item line 1', { exact: true });
        await item.fill(ITEMS.gold.code);
        await item
          .locator('xpath=..')
          .getByText(ITEMS.gold.code, { exact: true })
          .first()
          .waitFor();
        await step(); // Item -> Print Name
        const printDefault = await page.getByLabel('Print Name', { exact: true }).inputValue();
        await page.getByLabel('Print Name', { exact: true }).fill('RING');
        await step(); // Print Name -> Design
        await step(); // Design -> Size
        await step(); // Size -> HuId
        await step('AB1234'); // HuId -> Pcs
        await step('1'); // Pcs -> Gross
        await step('10'); // Gross -> stone ItCode
        const stoneCode = page.getByLabel('Stone ItCode 1', { exact: true });
        await stoneCode.fill(STONE);
        await stoneCode.locator('xpath=..').getByText(STONE, { exact: true }).first().waitFor();
        await step(); // ItCode -> ItName
        await step(); // ItName -> Pcs
        await step('2'); // Pcs -> Weight
        await step('1.25'); // Weight -> Con%
        await step(); // Con% -> P/W
        await step(); // P/W -> Rate
        await step(); // Rate -> ItAmt
        await step(); // ItAmt -> NetAmt
        await step(); // NetAmt -> next stone row
        await step(); // blank ItCode -> Net Wt
        const cells = {
          lessWt: await page.getByLabel('Ls Wt line 1', { exact: true }).inputValue(),
          netWt: await page.getByLabel('Net Wt line 1', { exact: true }).inputValue(),
          othAmt: await page.getByLabel('Oth Amt line 1', { exact: true }).inputValue(),
          stoneAmt: await page.getByLabel('Stone ItAmt 1', { exact: true }).inputValue(),
        };
        const want = [
          'Tag line 1',
          'Item line 1',
          'Print Name',
          'Design line 1',
          'Size line 1',
          'HuId line 1',
          'Pcs line 1',
          'Gross line 1',
          'Stone ItCode 1',
          'Stone ItName 1',
          'Stone Pcs 1',
          'Stone Weight 1',
          'Stone Con% 1',
          'Stone P/W 1',
          'Stone Rate 1',
          'Stone ItAmt 1',
          'Stone NetAmt 1',
          'Stone ItCode 2',
          'Net Wt line 1',
        ];
        assert.deepEqual(path, want);
        assert.equal(printDefault, ITEMS.gold.name, 'Print Name defaults to the item name');
        // ConWt 1.25 x 0.2 = 0.250 = Ls Wt; Net Wt 10 - 0.25 = 9.750; ItAmt 1.25 x 4000 = 5000.00 = Oth Amt.
        assert.deepEqual(cells, {
          lessWt: '0.250',
          netWt: '9.75',
          othAmt: '5000.00',
          stoneAmt: '5000',
        });
        await page.getByLabel('Rate line 1', { exact: true }).fill('6000');
        await page.getByLabel('Touch% line 1', { exact: true }).fill('91.6');
        await ctx.shot(page, 'sales-stone-grid');
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const [line] = await ctx.rows(
          `SELECT "ITM_REMARK" remark,"HM_ID" huid,"ITM_OTH_WT"::float less,"ITM_NWT"::float net,
                  "OTH_AMT"::float oth
             FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const stones = await ctx.rows(
          `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"IT_CODE" it,"IT_TYPE" ty,"IT_PCS"::float pcs,
                  "IT_GWT"::float gwt,"IT_CON_PRC"::float con,"IT_CON_WT"::float conwt,"IT_RATE"::float rate,
                  "IT_AMT"::float amt,"IT_NET_AMT"::float net
             FROM "SL_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
          vchNo,
        );
        assert.deepEqual(line, {
          remark: 'RING',
          huid: 'AB1234',
          less: 0.25,
          net: 9.75,
          oth: 5000,
        });
        assert.deepEqual(stones, [
          {
            sr: 1,
            isr: 1,
            it: STONE,
            ty: 'D',
            pcs: 2,
            gwt: 1.25,
            con: 0.2,
            conwt: 0.25,
            rate: 4000,
            amt: 5000,
            net: 5000,
          },
        ]);
        return {
          observation: `path ${path.join(' > ')}; cells ${JSON.stringify(cells)}; saved ${vchNo}`,
          expected: { path: want, cells },
          database: { line, stones },
          downstream: { saved: vchNo },
        };
      },
    ),

    C(
      'wp-t3f.gross-zero-per-piece',
      'T17',
      'read-only',
      "U209, TR_SALE.cs:13088-13093: Gross Enter on 0 stays in Gross unless the row's item is priced per piece (MSG column 58 = ITEM_MAST.RATE_TYPE 'P', set when the item is entered, :12833); then it opens the stone grid",
      async (ctx) => {
        await exec(
          ctx,
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE")
           SELECT $1::text,'01','T3PCS','WP-T3F PER PIECE','G',$2::text,'P'
            WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "IT_CODE"='T3PCS')`,
          ITEMS.gold.group,
        );
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        const grossEnter = async (row, code) => {
          const item = page.getByLabel(`Item line ${row}`, { exact: true });
          await item.fill(code);
          await item.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
          await item.press('Enter');
          await waitFocus(page, 'Print Name');
          const gross = page.getByLabel(`Gross line ${row}`, { exact: true });
          await gross.focus();
          await gross.press('Enter');
          await page.waitForTimeout(300);
          return focused(page);
        };
        const weighed = await grossEnter(1, ITEMS.gold.code);
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        const perPiece = await grossEnter(2, 'T3PCS');
        assert.equal(weighed, 'Gross line 1', 'a weighed item stays on Gross 0');
        assert.equal(perPiece, 'Stone ItCode 1', 'a per-piece item goes on to the stone grid');
        return {
          observation: `${ITEMS.gold.code} Gross 0 Enter -> ${weighed}; T3PCS (RATE_TYPE P) Gross 0 Enter -> ${perPiece}`,
          expected: { weighed: 'Gross line 1', perPiece: 'Stone ItCode 1' },
        };
      },
    ),

    C(
      'wp-t3f.walk-in-new-address',
      'T01',
      'mutation',
      'U240, tAcName_KeyDown (TR_SALE.cs:19573-19596): on a free-name party (00045 / 00040 / 00100; WALKIN on a web company) Enter in the Party Name box asks "Creat New Addres ?" with No the default; No goes to the first TagNo cell, Yes opens the address panel on its first line (PanelAdd), Enter walks Add1..Mobile and Mobile Enter goes to the first TagNo cell (:19602-19654); the save writes SL_DATA.ADD1..MOBILE (:15271-15275). Another party asks nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await h.openSales(page);
        const name = h.field(page, 'Customer Name');
        await name.fill('C1 WALKIN');
        await name.press('Enter');
        const question = page.getByRole('alertdialog', { name: 'Creat New Addres ?' });
        await question.waitFor();
        const defaultButton = await page.evaluate(() => document.activeElement?.textContent);
        assert.equal(defaultButton, 'No');
        await page.keyboard.press('Enter'); // No
        const afterNo = await waitFocus(page, 'Tag line 1');
        assert.equal(afterNo, 'Tag line 1');
        await name.focus();
        await name.press('Enter');
        await question.getByRole('button', { name: 'Yes', exact: true }).click();
        const first = await page.evaluate(() => document.activeElement?.id);
        assert.equal(first, 'sales-address-address1');
        for (const value of ['12 MAIN ROAD', 'NEAR TEMPLE', 'WARD 4', 'SURAT', '9800000011']) {
          await page.keyboard.type(value);
          await page.keyboard.press('Enter');
        }
        const afterMobile = await waitFocus(page, 'Tag line 1');
        assert.equal(afterMobile, 'Tag line 1');
        const panelGone = (await page.getByTestId('sales-address-panel').count()) === 0;
        assert.equal(panelGone, true);
        await h.fillLine(page, 0, h.LINE_A);
        const saved = await h.save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "AC_NAME" name,"ADD1" a1,"ADD2" a2,"ADD3" a3,"CITY" city,"MOBILE" mobile
             FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, {
          name: 'C1 WALKIN',
          a1: '12 MAIN ROAD',
          a2: 'NEAR TEMPLE',
          a3: 'WARD 4',
          city: 'SURAT',
          mobile: '9800000011',
        });
        // Another party: Enter in the name box asks nothing.
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await h.pickParty(page, PARTIES.local.code);
        await name.focus();
        await name.press('Enter');
        await page.waitForTimeout(300);
        const asked = await question.count();
        assert.equal(asked, 0);
        return {
          observation: `default button ${defaultButton}; No -> ${afterNo}; Yes -> address panel, Mobile Enter -> ${afterMobile}; saved ${vchNo} ${JSON.stringify(row)}; ${PARTIES.local.code}: asked ${asked}`,
          expected: { question: 'Creat New Addres ?', defaultButton: 'No' },
          database: { row },
          downstream: { saved: vchNo },
        };
      },
    ),

    C(
      'wp-t3f.estimate-tax-and-bank-lock',
      'T01',
      'read-only',
      "G205, TR_SALE.cs:14168 and :18187-18194: with ESTMATE_TAX = 'Y' an estimate book (BOOK_TYPE M) opens with the company tax as a tax invoice does; with ESTMATE_BANK_LOCK = 'Y' its Card and Cheque amounts cannot be typed, while a T book keeps them open",
      async (ctx) => {
        await exec(
          ctx,
          `UPDATE "CO_SET_NEW" SET "ESTMATE_TAX"='Y',"ESTMATE_BANK_LOCK"='Y' WHERE tenant_id=$1`,
        );
        await exec(
          ctx,
          `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='M' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
        );
        let estimate;
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await h.openSales(page);
          const tax = page.getByRole('combobox', { name: 'Tax', exact: true });
          for (let i = 0; i < 50 && (await tax.inputValue()) !== '10'; i++)
            await page.waitForTimeout(100);
          const card = page.getByLabel('Card ₹', { exact: true });
          const cheque = page.getByLabel('Cheque ₹', { exact: true });
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Card ₹"]')?.readOnly === true,
          );
          await card.focus();
          await page.keyboard.type('500');
          estimate = {
            tax: await tax.inputValue(),
            cardReadOnly: await card.evaluate((el) => el.readOnly),
            chequeReadOnly: await cheque.evaluate((el) => el.readOnly),
            cardTyped: await card.inputValue(),
          };
          await ctx.shot(page, 'sales-estimate-bank-lock');
        } finally {
          await exec(
            ctx,
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
          );
        }
        let invoice;
        try {
          const { page } = await ctx.session();
          await h.openSales(page);
          const card = page.getByLabel('Card ₹', { exact: true });
          await page.waitForTimeout(500);
          invoice = { cardReadOnly: await card.evaluate((el) => el.readOnly) };
        } finally {
          await exec(
            ctx,
            `UPDATE "CO_SET_NEW" SET "ESTMATE_TAX"='N',"ESTMATE_BANK_LOCK"='N' WHERE tenant_id=$1`,
          );
        }
        assert.deepEqual(estimate, {
          tax: '10',
          cardReadOnly: true,
          chequeReadOnly: true,
          cardTyped: '',
        });
        assert.deepEqual(invoice, { cardReadOnly: false });
        return {
          observation: `estimate book: ${JSON.stringify(estimate)}; tax invoice book: ${JSON.stringify(invoice)}`,
          expected: 'M book opens with tax 10 and locks Card / Cheque; T book leaves them open',
        };
      },
    ),
  ];
}
