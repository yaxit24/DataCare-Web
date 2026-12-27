import { answerNoFirst } from './printMenu.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { hold } from './holdAnswers.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * Purchase Return screen cases against the Lite form (TR_KR_ISU.cs line numbers): the row figures, the Purc Bill import,
 * the totals panel, the keys, and the header labels. Every figure is worked by hand from the desktop formula.
 */
const WALK_IN = '00050';

const wide = (page) => page.setViewportSize({ width: 1366, height: 768 });
const reaches = (page, label) =>
  page.waitForFunction(
    (want) => document.activeElement?.getAttribute('aria-label') === want,
    label,
  );
const box = (page, label) => page.getByLabel(label, { exact: true });

export const purchaseReturnFormCases = (C, setup) => {
  const S = () => setup();
  const stored = (ctx, vchNo) =>
    ctx.rows(
      `SELECT "ITM_NWT"::float nwt,"ITM_OTH_WT"::float oth,"ITM_FINE"::float fine,"ITM_AMT"::float amt,
              btrim(coalesce("LBR_TYPE"::text,'')) lt,"LBR_RATE"::float lr,"LBR_AMT"::float lbr,"OTH_AMT"::float oa,
              "NET_AMT"::float net
         FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${S().BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
  const savedNo = async (response) => {
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };

  return [
    C(
      'form.row-figures',
      'T03',
      'mutation',
      'PRT-074 to 094, TR_KR_ISU.cs:3850-4048: Net = Gross - Oth, Fine from Net and Touch, ItAmt when the Rate is typed, blank L Type on Gross, and a typed NetAmt works back into L Amt; the total row adds the cells (:4078-4127)',
      async (ctx) => {
        const { page } = await ctx.session();
        await wide(page);
        const { openReturn, pickSupplier, cell, save } = S();
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        const value = (column) => cell(page, 0, column).inputValue();
        await cell(page, 0, 'ItCode').fill(ITEMS.gold.code);
        await cell(page, 0, 'ItCode').press('Enter');
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="ItName line 1"]')?.value,
        );
        for (const [column, typed] of [
          ['GrWt', '10'],
          ['OthWt', '0.5'],
          ['Touch', '92'],
          ['Rate', '6000'],
          ['LRate', '100'],
          ['OthAmt', '25'],
        ])
          await cell(page, 0, column).fill(typed);
        // Net 9.5, Fine 9.5 x 92% = 8.74, ItAmt 8.74 x 6,000 = 52,440, L Amt on gross 10 x 100 = 1,000.
        const worked = [];
        for (const column of ['NetWt', 'Fine', 'ItAmt', 'LAmt', 'NetAmt'])
          worked.push(await value(column));
        assert.deepEqual(worked, ['9.500', '8.740', '52440.00', '1000.00', '53465.00']);
        await cell(page, 0, 'NetAmt').fill('53500');
        await cell(page, 0, 'OthAmt').focus();
        assert.equal(await value('LAmt'), '1035.00', '53,500 - 25 - 52,440');
        const total = (key) =>
          page
            .getByTestId('purchase-return-grid-total')
            .locator(`[data-total="${key}"]`)
            .innerText();
        assert.deepEqual(
          [await total('netWt'), await total('fineWt'), await total('netAmount')],
          ['9.500', '8.740', '53500.00'],
        );
        await ctx.shot(page, 'purchase-return-row-figures');
        const vchNo = await savedNo(await save(page));
        const [d] = await stored(ctx, vchNo);
        const expected = {
          nwt: 9.5,
          oth: 0.5,
          fine: 8.74,
          amt: 52440,
          lbr: 1035,
          oa: 25,
          net: 53500,
        };
        for (const [key, want] of Object.entries(expected)) assert.equal(d[key], want, key);
        assert.equal(d.lt, '', 'the blank L Type is stored blank');
        return {
          observation: `cells ${worked.join(' / ')}; typed NetAmt 53,500 gave L Amt 1,035; voucher ${vchNo} stored them`,
          expected,
          database: { line: d },
          downstream: { voucher: vchNo },
        };
      },
    ),
    C(
      'form.purc-bill-import',
      'T04',
      'mutation',
      'PRT-022, 026, 096 to 103, TR_KR_ISU.cs:6772-6910: F1 on Purc Bill lists the purchases, a pick fills number, year and book, Enter asks and copies the lines with L Type, L Rate and L Amt; Ref No stays as typed',
      async (ctx) => {
        const { page } = await ctx.session();
        const { openReturn, purchaseOne, cell, save, LINE_W, PURCHASE_BOOK } = S();
        const purchase = await purchaseOne(page, { ...LINE_W, gross: '5.5', net: '5', lType: 'G' });
        await wide(page);
        await openReturn(page);
        const original = box(page, 'Original purchase voucher');
        await original.focus();
        await original.press('F1');
        const help = page.getByRole('dialog', { name: 'Purc Bill help', exact: true });
        await help.waitFor();
        await ctx.shot(page, 'purchase-return-purc-bill-help');
        await help.getByRole('row').filter({ hasText: purchase }).last().dblclick();
        await help.waitFor({ state: 'detached' });
        assert.equal(await original.inputValue(), purchase);
        const questions = [];
        page.on('dialog', (dialog) => questions.push(dialog.message()));
        await original.focus();
        await original.press('Enter');
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="NetWt line 1"]')?.value === '5.000',
        );
        assert.deepEqual(questions, ['All Item In This Voucher Import?']);
        const [bought] = await ctx.rows(
          `SELECT "ITM_AMT"::float amt,"LBR_RATE"::float lr,"LBR_AMT"::float lbr,"ITM_FINE"::float fine
             FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${PURCHASE_BOOK}' AND "VCH_NO"=$2`,
          purchase,
        );
        assert.deepEqual(
          [
            await cell(page, 0, 'OthWt').inputValue(),
            await cell(page, 0, 'Ltype').inputValue(),
            await cell(page, 0, 'LRate').inputValue(),
          ],
          ['0.500', 'G', '40.00'],
        );
        const vchNo = await savedNo(await save(page));
        const [d] = await stored(ctx, vchNo);
        // Labour on gross: 5.5 x 40 = 220.
        assert.deepEqual([d.lt, d.lr, d.lbr], ['G', 40, 220]);
        assert.deepEqual([d.amt, d.fine, d.lbr], [bought.amt, bought.fine, bought.lbr]);
        const [h] = await ctx.rows(
          `SELECT coalesce("BILL_NO",'') bill FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${S().BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(h.bill, '', 'Ref No stays blank');
        return {
          observation: `purchase ${purchase} picked from the help; return ${vchNo} keeps L Type G, 40, 220`,
          expected: { lType: 'G', lRate: 40, lAmt: 220 },
          database: { original: bought, line: d },
          downstream: { voucher: vchNo },
        };
      },
    ),
    C(
      'form.purc-bill-import-focus',
      'T17',
      'read-only',
      'V15-02, TR_KR_ISU.cs:6909, :6914: after the import question, answered Yes or No, the cursor is in the party code',
      async (ctx) => {
        const { page } = await ctx.session();
        const { openReturn, purchaseOne, LINE_W } = S();
        const purchase = await purchaseOne(page, LINE_W);
        await wide(page);
        const inParty = () =>
          page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Supplier account',
          );
        await openReturn(page);
        const original = box(page, 'Original purchase voucher');
        await original.fill(purchase);
        await original.press('Enter');
        await page.waitForFunction(
          () => !!document.querySelector('input[aria-label="NetWt line 1"]')?.value,
        );
        await inParty();
        assert.equal(await box(page, 'Supplier account').inputValue(), PARTIES.local.code);
        // No: only the party is taken.
        await openReturn(page);
        await page.evaluate(() => {
          window.confirm = () => false;
        });
        await original.fill(purchase);
        await original.press('Enter');
        await inParty();
        assert.equal(await box(page, 'NetWt line 1').inputValue(), '');
        return {
          observation: `purchase ${purchase}: the cursor went to the party code after Yes and after No`,
          expected: 'Supplier account',
        };
      },
    ),
    C(
      'form.purc-bill-import-item-name',
      'T04',
      'read-only',
      'V15-03, TR_KR_ISU.cs:6820, :6853: an imported row shows ITEM_MAST.IT_NAME, whatever the purchase line kept as its description',
      async (ctx) => {
        const { page } = await ctx.session();
        const { openReturn, purchaseOne, cell, LINE_W, PURCHASE_BOOK } = S();
        const purchase = await purchaseOne(page, LINE_W);
        // A purchase saved without a description, as the web kept them before.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "PR_DETL" SET "IT_DESC"=NULL WHERE tenant_id=$1 AND "CO_BOOK"='${PURCHASE_BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          purchase,
        );
        await wide(page);
        await openReturn(page);
        await box(page, 'Original purchase voucher').fill(purchase);
        await box(page, 'Original purchase voucher').press('Enter');
        await page.waitForFunction(
          () => !!document.querySelector('input[aria-label="NetWt line 1"]')?.value,
        );
        assert.equal(await cell(page, 0, 'ItName').inputValue(), ITEMS.gold.name);
        return {
          observation: `purchase ${purchase}: ItName ${ITEMS.gold.name}`,
          expected: ITEMS.gold.name,
        };
      },
    ),
    C(
      'form.purc-bill-enter-while-loading',
      'T17',
      'read-only',
      'TR_KR_ISU.cs:6795-6830: Enter in Purc Bill imports the purchase; the desktop has its books before the form shows, so an Enter pressed while the web reads them waits and imports, and opens no help',
      async (ctx) => {
        const { page } = await ctx.session();
        const { purchaseOne, LINE_W } = S();
        const purchase = await purchaseOne(page, LINE_W);
        await wide(page);
        const books = await hold(page, (url) =>
          ['/api/context/books', '/api/settings'].includes(url.pathname),
        );
        try {
          await page.goto('/txn/purchase-return');
          await books.asked;
          const original = box(page, 'Original purchase voucher');
          await original.fill(purchase);
          await original.press('Enter');
          await books.release();
          await page.waitForFunction(
            () => !!document.querySelector('input[aria-label="NetWt line 1"]')?.value,
          );
          assert.equal(await page.getByRole('dialog').count(), 0, 'no help over the form');
        } finally {
          await books.stop();
        }
        return {
          observation: `Enter on ${purchase} before the books were read imported it`,
          expected: 'the lines of the purchase',
        };
      },
    ),
    C(
      'form.purc-bill-import-two-lines',
      'T04',
      'mutation',
      'PRT-104, WIN2 D4 (web change): the desktop calculates only the current row (TR_KR_ISU.cs:6900, :3850-3913), so its later imported lines save NET_AMT 0; the web saves and totals every line',
      async (ctx) => {
        const { page } = await ctx.session();
        const { openReturn, purchaseOne, save, header, LINE_W, PURCHASE_BOOK } = S();
        const purchase = await purchaseOne(page, LINE_W);
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "PR_DETL" SELECT (jsonb_populate_record(d, jsonb_build_object('SR_NO', 2, 'row_id', nextval(pg_get_serial_sequence('"PR_DETL"','row_id'))))).*
             FROM "PR_DETL" d WHERE tenant_id=$1 AND "CO_BOOK"='${PURCHASE_BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
          ctx.tenantId,
          purchase,
        );
        await wide(page);
        await openReturn(page);
        await box(page, 'Original purchase voucher').fill(purchase);
        await box(page, 'Original purchase voucher').press('Enter');
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="NetWt line 2"]')?.value === '5.000',
        );
        const vchNo = await savedNo(await save(page));
        const saved = await stored(ctx, vchNo);
        const [h] = await header(ctx, vchNo);
        // Each line: fine 5 x 80 % = 4 x 1,500 = 6,000, labour 5 x 40 = 200.
        assert.deepEqual(
          saved.map((line) => line.net),
          [6200, 6200],
        );
        assert.equal(h.net, 12400);
        return {
          observation: `purchase ${purchase} with two lines: return ${vchNo} saved 6,200 and 6,200, net 12,400`,
          expected: [6200, 6200, 12400],
          database: { lines: saved, header: h },
          downstream: { voucher: vchNo },
        };
      },
    ),
    C(
      'form.totals',
      'T05',
      'mutation',
      'PRT-109, 115, 117, 119 to 121, TR_KR_ISU.cs:6440-6465, :5004-5030: Disc % is of the labour, Rof is stored and leaves the total, the cheque keeps its bank, number and bank name, Os Amt is what is left; the reopened voucher shows them all',
      async (ctx) => {
        const { page } = await ctx.session();
        await wide(page);
        const { openReturn, pickSupplier, fillLine, save, loadReturn, billTotal, LINE_W } = S();
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        await box(page, 'Disc %').fill('5');
        await box(page, 'Rof Amt').fill('2');
        await box(page, 'Cheque Amt').fill('1000');
        await box(page, 'Cheque A/c').selectOption(PARTIES.bank.code);
        await box(page, 'Cheque No').fill('123456');
        await box(page, 'Bank Name').fill('CITY BANK');
        // Net 6,200; 5% of labour 200 = 10; tax 6,190 x 3% = 185.70; 6,375.70 -> 6,376; less 1,000 = 5,376.
        const shown = [
          await box(page, 'Disc Amt').inputValue(),
          await page.getByTestId('purchase-return-tax').innerText(),
          await billTotal(page).innerText(),
          await page.getByTestId('purchase-return-outstanding').innerText(),
        ];
        assert.deepEqual(shown, ['10.00', '185.70', '6376.00', '5376.00']);
        await ctx.shot(page, 'purchase-return-totals');
        const vchNo = await savedNo(await save(page));
        const [h] = await ctx.rows(
          `SELECT "DISC_PRC"::float dp,"DISC_AMT"::float da,"TAX_AMT"::float tax,"ROF_AMT"::float rof,"TOT_AMT"::float tot,
                  "BILL_OS"::float os,"CHQ_AMT"::float chq,"CHQ_NO" no,"BANK_NAME" bank
             FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${S().BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const expected = {
          dp: 5,
          da: 10,
          tax: 185.7,
          rof: 2,
          tot: 6376,
          os: 5376,
          chq: 1000,
          no: '123456',
          bank: 'CITY BANK',
        };
        assert.deepEqual(h, expected);
        await loadReturn(page, vchNo);
        const again = [];
        for (const label of [
          'Disc %',
          'Rof Amt',
          'Cheque Amt',
          'Cheque A/c',
          'Cheque No',
          'Bank Name',
        ])
          again.push(await box(page, label).inputValue());
        assert.deepEqual(again, ['5', '2', '1000', PARTIES.bank.code, '123456', 'CITY BANK']);
        return {
          observation: `totals ${shown.join(' / ')}; voucher ${vchNo} stored and reopened them`,
          expected,
          database: { header: h },
          downstream: { reopened: again.length },
        };
      },
    ),
    C(
      'form.keys',
      'T17',
      'output',
      'PRT-071, 072, 228 to 231, 254, TR_KR_ISU.cs:3248-3262, :5341-5367, :5648-5756, :5463-5481: Ctrl+D asks and empties the row, Esc goes grid, totals, employee, the number box and its buttons step, the heading shows the hidden number, Print offers the copies',
      async (ctx) => {
        const { page } = await ctx.session();
        const { createReturn, openReturn, fillLine, cell, LINE_W, BOOK } = S();
        const first = await createReturn(ctx, page);
        const second = await createReturn(ctx, page);
        await reaches(page, 'Voucher No'); // CLEAR_DATA after the save (TR_KR_ISU.cs:4551)
        await wide(page);
        await openReturn(page);
        await fillLine(page, 0, LINE_W);
        const questions = [];
        page.on('dialog', (dialog) => questions.push(dialog.message()));
        await cell(page, 0, 'GrWt').focus();
        await page.keyboard.press('Control+d');
        await page.getByText('Record is Deleted....', { exact: true }).waitFor();
        assert.deepEqual(questions, ['This Row Record will Removed permantley ?']);
        assert.equal(await cell(page, 0, 'ItCode').inputValue(), '', 'the row is empty');
        // Ctrl+D again: No keeps the row, Yes empties it.
        for (const yes of [false, true]) {
          await fillLine(page, 0, LINE_W);
          page.removeAllListeners('dialog');
          const asked = page.waitForEvent('dialog');
          const click = cell(page, 0, 'GrWt').press('Control+d');
          const dialog = await asked;
          assert.equal(dialog.message(), 'This Row Record will Removed permantley ?');
          await (yes ? dialog.accept() : dialog.dismiss());
          await click;
          assert.equal(
            await cell(page, 0, 'ItCode').inputValue(),
            yes ? '' : LINE_W.item,
            yes ? 'emptied' : 'kept',
          );
        }
        page.on('dialog', (dialog) => void dialog.accept());
        await cell(page, 0, 'GrWt').focus();
        await page.keyboard.press('Escape');
        await reaches(page, 'Disc Amt');
        await page.keyboard.press('Escape');
        await reaches(page, 'Employee');

        const number = box(page, 'Voucher No');
        const loaded = (vchNo) =>
          page.getByTestId('purchase-return-loaded').getByText(`Loaded #${vchNo}`).waitFor();
        await fillVoucherNo(page, second);
        await number.press('Enter');
        await loaded(second);
        await page.getByRole('button', { name: 'Previous voucher', exact: true }).click();
        await loaded(first);
        await page.getByRole('button', { name: 'Next voucher', exact: true }).click();
        await loaded(second);
        await page.getByRole('heading', { name: 'Purchase Return', exact: true }).dblclick();
        const [h] = await ctx.rows(
          `SELECT "HD_VCH_NO" hd FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          second,
        );
        assert.equal(await box(page, 'Hidden voucher No').inputValue(), h.hd);

        await page
          .locator('.voucher-actions')
          .getByRole('button', { name: 'Print', exact: true })
          .click();
        const menu = page.getByRole('dialog', { name: 'Print Menu', exact: true });
        await menu.getByLabel('Duplicate', { exact: true }).check();
        const [printed] = await Promise.all([
          page.waitForResponse((r) => r.url().includes(`/purchase-returns/${second}/print`)),
          menu.getByRole('button', { name: 'Print', exact: true }).click(),
        ]);
        assert.match(printed.url(), /copies=OD/);
        // The page read this answer as a blob, so the case reads the same address again.
        const html = await (await page.request.get(printed.url())).text();
        assert.match(html, /ORIGINAL FOR RECIPIENT/i);
        assert.match(html, /DUPLICATE/i);
        await ctx.shot(page, 'purchase-return-keys');
        return {
          observation: `Ctrl+D asked, Esc went to Disc Amt then Employee, ${second} and ${first} stepped, hidden ${h.hd}, two copies printed`,
          expected: 'the desktop keys and copies',
          output: { bytes: html.length, copies: 'OD' },
        };
      },
    ),
    C(
      'form.party-labels',
      'T02',
      'mutation',
      'PRT-003, 011, 013, 014, 028, 131, 143, TR_KR_ISU.cs:5862-5908, :6467-6557, :6582-6679, :6957-6986, :5090: the balances follow the bill, only the walk-in 00050 takes a typed name and address, the item stock shows, and a row that is not saved is named',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE")
           SELECT $1::text,'01','01','${WALK_IN}','CASH PURCHASE','40','L'
            WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"='${WALK_IN}')`,
          ctx.tenantId,
        );
        const { page } = await ctx.session();
        await wide(page);
        const { openReturn, pickSupplier, fillLine, cell, save, LINE_W } = S();
        await openReturn(page);
        assert.match(
          await page.getByTestId('purchase-return-day').innerText(),
          /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/,
        );
        const name = page.locator('#purchase-return-supplier-name');
        await pickSupplier(page, PARTIES.local.code);
        assert.equal(await name.getAttribute('readonly'), '', 'a master name is not typed over');
        assert.equal(await page.getByLabel('Add1', { exact: true }).count(), 0);
        await fillLine(page, 0, LINE_W);
        const [balance] = await ctx.rows(
          `SELECT coalesce(sum("CR_AMT"-"DR_AMT"),0)::numeric(18,2)::float n FROM "AC_DATA"
            WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "CO_YEAR"=(SELECT max("CO_YEAR") FROM "PR_DATA" WHERE tenant_id=$1)`,
          PARTIES.local.code,
        );
        const label = (value) =>
          value > 0
            ? `${value.toFixed(2)} : Cr Amt`
            : value < 0
              ? `${Math.abs(value).toFixed(2)} : Dr Amt`
              : ': Amt';
        // The desktop adds the outstanding amount to the opening balance (:6467-6470).
        await page
          .getByTestId('purchase-return-opening')
          .getByText(label(balance.n), { exact: true })
          .waitFor();
        await page
          .getByTestId('purchase-return-closing')
          .getByText(label(Math.round((balance.n + 6386) * 100) / 100), { exact: true })
          .waitFor();
        await cell(page, 0, 'GrWt').focus();
        await page
          .getByTestId('purchase-return-item-stock')
          .getByText(/^P= .+ G= .+ N= /)
          .waitFor();
        await ctx.shot(page, 'purchase-return-labels');

        await pickSupplier(page, WALK_IN);
        await box(page, 'Add1').waitFor();
        await name.fill('COUNTER SELLER');
        // tAcName_KeyDown (TR_KR_ISU.cs:6600-6625): Enter asks, starting on No; No goes to the grid, Yes to the address.
        const at = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        await name.press('Enter');
        await answerNoFirst(page, 'Creat New Addres ?', false);
        assert.equal(await at(), 'TagNo line 1');
        await name.press('Enter');
        await answerNoFirst(page, 'Creat New Addres ?', true);
        assert.equal(await at(), 'Add1');
        await box(page, 'Add1').fill('LANE 1');
        await box(page, 'City').fill('TOWN');
        await box(page, 'Mobile').press('Enter');
        assert.equal(await at(), 'TagNo line 1');
        await newRow(page);
        await cell(page, 1, 'Pcs').fill('3');
        const vchNo = await savedNo(await save(page));
        await page.getByText('Row 2 not saved', { exact: false }).waitFor();
        const [h] = await ctx.rows(
          `SELECT "AC_NAME" name,"ADD1" add1,"CITY" city FROM "PR_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${S().BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const expected = { name: 'COUNTER SELLER', add1: 'LANE 1', city: 'TOWN' };
        assert.deepEqual(h, expected);
        assert.equal((await stored(ctx, vchNo)).length, 1);
        return {
          observation: `labels shown; walk-in return ${vchNo} stored its address and row 2 was named as not saved`,
          expected,
          database: { header: h },
          downstream: { lines: 1 },
        };
      },
    ),
    C(
      'form.tax-typed-and-voucher-list',
      'T05',
      'mutation',
      'PRT-110, 226: the Tax cell takes a typed tax name, opens the help with name and % when TAX_MAST does not have it, and goes to Cheque Amt (TR_KR_ISU.cs:6319-6376); F1 in Voucher No lists the saved vouchers and a pick opens one (:5598-5624)',
      async (ctx) => {
        const taxes = await ctx.rows(
          `SELECT btrim("TAX_CODE") code,btrim("TAX_NAME") name,"TAX_PRC"::float pct FROM "TAX_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "SR_NO"=0 ORDER BY "TAX_CODE"`,
        );
        const tax = taxes.find((t) => t.pct > 0 && t.name);
        assert(tax, 'the company has a named tax with a percent');
        const { page } = await ctx.session();
        await wide(page);
        const { openReturn, pickSupplier, fillLine, save, LINE_W, EXPECT_W, billTotal } = S();
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        const cellTax = box(page, 'Tax');

        await cellTax.fill('no such tax');
        await cellTax.press('Enter');
        const help = page.getByRole('dialog', { name: 'Tax help', exact: true });
        await help.waitFor();
        const heads = (await help.locator('thead th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(heads, ['TaxName', 'TaxPrc']);
        const row = help.locator(`tr[data-code="${tax.code}"]`);
        assert.match(await row.innerText(), new RegExp(tax.pct.toFixed(2).replace('.', '\\.')));
        await ctx.shot(page, 'purchase-return-tax-help');
        await row.dblclick();
        await help.waitFor({ state: 'detached' });
        await reaches(page, 'Cheque Amt');
        assert.equal(await cellTax.inputValue(), tax.name);
        assert.equal(Number(await box(page, 'Tax %').inputValue()), tax.pct);

        // The same name typed is taken without the help; a wrong name left by Esc keeps the tax that stood.
        await cellTax.fill(tax.name.toLowerCase());
        await cellTax.press('Enter');
        await reaches(page, 'Cheque Amt');
        assert.equal(await help.count(), 0);
        await cellTax.fill('WRONG');
        await cellTax.press('Enter');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.equal(await cellTax.inputValue(), tax.name);
        const total = Math.round(EXPECT_W.net * (1 + tax.pct / 100));
        assert.equal(Number(await billTotal(page).innerText()), total);

        const vchNo = await savedNo(await save(page));
        const [h] = await ctx.rows(
          `SELECT btrim("TAX_CODE") code,"TOT_AMT"::float tot FROM "PR_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${S().BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { code: tax.code, tot: total });

        await page.waitForLoadState('networkidle');
        await box(page, 'Voucher No').focus();
        await page.keyboard.press('F1');
        const list = page.getByRole('dialog').filter({ hasText: 'VchNo' });
        await list.waitFor();
        const columns = (await list.locator('thead th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(columns, [
          'VchNo',
          'VchDate',
          'PartyName',
          'RefNo',
          'VchDesc',
          'User',
          'Grwt',
        ]);
        await ctx.shot(page, 'purchase-return-voucher-list');
        // The number's own cell: "00003" beside "26/12" also reads 00032.
        await list.getByText(vchNo, { exact: true }).first().dblclick();
        await page.getByTestId('purchase-return-loaded').getByText(`Loaded #${vchNo}`).waitFor();
        assert.equal(await cellTax.inputValue(), tax.name, 'the opened voucher shows its tax');
        return {
          observation: `tax ${tax.name} picked from the help and typed; voucher ${vchNo} opened from the F1 list`,
          expected: { taxCode: tax.code, total },
          database: { header: h },
          downstream: { columns },
        };
      },
    ),
  ];
};
