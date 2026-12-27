import { answerNoFirst } from './printMenu.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { zoomedVoucherShown, zoomFromLedger } from './accountLedgerShared.mjs';
import { pickHelpRow, readHelp } from './codeHelpShared.mjs';
import {
  becomes,
  box,
  button,
  dialogs,
  exec,
  focused,
  having,
  reaches,
  shownDate,
  typedLength,
  value,
  wide,
} from './proofShared.mjs';

/**
 * Rows of docs/parity/functions/sales-return.md that had no case of their own (TR_SALE_RTN), at 1366x768. The expected
 * text and figures are the cited desktop lines'. `s` carries the screen helpers of salesReturn.mjs.
 */
export function salesReturnProofCases(s) {
  const { C, BOOK, LINE_X, cell, given } = s;
  const RETURN = `tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`;
  const open = async (ctx, party = PARTIES.local.code) => {
    const { page } = await ctx.session();
    await wide(page);
    await s.openReturn(page);
    if (party) await s.pickParty(page, party);
    return page;
  };
  const saved = async (page) => {
    const response = await s.saveReturn(page);
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  const count = async (ctx) =>
    (
      await ctx.rows(
        `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
      )
    )[0].n;
  const path = (page) => new URL(page.url()).pathname;
  const SCREEN = '/txn/sale-return';

  return [
    C(
      'proof.party-and-header-steps',
      'T02',
      'read-only',
      'SRT-016: TR_SALE_RTN.cs:15609-15621 after the party the cursor is in the received items when a bill number is typed, else in the items given; SRT-018, :16353-16385 Enter in the walk-in name asks "Creat New Addres ?", No goes to the items given; SRT-021, :9978-9980 the own employee with EMP_AS_USER; SRT-091 the name takes 50 characters; SRT-238, :10429-10432 an unknown number is a new entry with the cursor in the date; SRT-259, :15450-15456 "Last Record..."; SRT-263, :9872-10006 Cancel; SRT-264, :15038-15040 Exit',
      async (ctx) => {
        await exec(
          ctx,
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','SRU','RETURN EMPLOYEE',$2)`,
          USERS.admin.user,
        );
        const run = async () => {
          const page = await open(ctx, '');
          await becomes(page, () => value(page, 'Employee'), 'SRU', 'the own employee');
          await s.pickParty(page, PARTIES.local.code);
          await reaches(page, 'TagNo given row 1', 'no bill number: the items given');
          await box(page, 'Orig Bill No').fill('00001');
          const party = page.getByPlaceholder('search accounts… (F1)').first();
          await party.focus();
          await party.press('Enter');
          await reaches(page, 'Item row 1', 'a bill number: the received items');
          await s.pickParty(page, 'WALKIN');
          const name = box(page, 'Customer Name');
          assert.equal(await typedLength(page, name, 50), 50);
          await name.press('Enter');
          await answerNoFirst(page, 'Creat New Addres ?', false);
          await reaches(page, 'TagNo given row 1', 'No goes to the items given');
          await name.focus();
          await name.press('Enter');
          await answerNoFirst(page, 'Creat New Addres ?', true);
          await becomes(page, async () => (await focused(page)) !== 'Customer Name', true);
          const onYes = await focused(page);
          assert.notEqual(onYes, 'TagNo given row 1', 'Yes goes on to the next box');
          dialogs(page, () => true);
          await ctx.shot(page, 'sales-return-walk-in');

          await s.fillLine(page, 0, LINE_X);
          await page.locator('#sale-return-narration').fill('CLEARED');
          await button(page, 'Cancel').click();
          await becomes(page, () => cell(page, 0, 'Item').inputValue(), '', 'the rows are cleared');
          const cleared = [
            await party.inputValue(),
            await page.locator('#sale-return-narration').inputValue(),
            await value(page, 'Orig Bill No'),
            await value(page, 'Employee'),
          ];
          assert.deepEqual(cleared, ['', '', '', 'SRU'], 'CLEAR_DATA keeps the own employee');

          const number = box(page, 'Vch No');
          const next = await number.inputValue();
          await number.dblclick();
          await number.fill('98765');
          await number.press('Enter');
          await becomes(
            page,
            () => page.evaluate(() => document.activeElement?.id),
            'sale-return-vch-date',
            'the cursor is in the date',
          );
          assert.equal(await page.getByText('Editing return #').count(), 0);
          assert.equal(await value(page, 'Vch Date'), shownDate(businessToday()));
          await button(page, 'Next voucher').click();
          const note = page.getByTestId('voucher-number-note');
          await note.waitFor();
          const last = (await note.innerText()).trim();
          assert.equal(last, 'Last Record...');
          await ctx.shot(page, 'sales-return-last-record');
          await button(page, 'Exit').click();
          await becomes(page, async () => path(page) !== SCREEN, true, 'the form closed');
          return {
            observation: `employee SRU; the party went to the items given, with a bill number to the received ones; Yes went to ${onYes}; 98765 was a new entry (${next}); ${last}; Exit left the form`,
            expected: { question: 'Creat New Addres ?', name: 50, last: 'Last Record...' },
          };
        };
        try {
          return await having(ctx, 'CO_SET_NEW', '', { EMP_AS_USER: 'Y' }, run);
        } finally {
          await exec(ctx, `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"='SRU'`);
        }
      },
    ),
    C(
      'proof.cells-counter-and-given-stones',
      'T03',
      'mutation',
      'SRT-049: TR_SALE_RTN.cs:3696-3698 KrCode; SRT-062, :4181-4200 a counter TABLE_MAST does not have, a blank one too, opens the help Counter, Code; SRT-087, :7948-7966 GrWt 0 of an item given keeps the cursor; SRT-091, :4425-4512 the cell lengths; SRT-122, :5705-5717 the stones of an item given go to its OthWt and OthAmt',
      async (ctx) => {
        const page = await open(ctx);
        await s.fillLine(page, 0, LINE_X);
        const lengths = {};
        for (const name of ['Item', 'Tag', 'Receive Item', 'Counter', 'Design', 'Size', 'HmId'])
          lengths[name] = await cell(page, 0, name).evaluate((el) => el.maxLength);
        assert.deepEqual(lengths, {
          ...{ Item: 5, Tag: 15, 'Receive Item': 50, Counter: 3, Design: 20, Size: 20 },
          HmId: 10,
        });
        const counter = cell(page, 0, 'Counter');
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'`,
        );
        for (const text of ['', 'ZZQ']) {
          await counter.fill(text);
          await counter.press('Enter');
          const help = await readHelp(page);
          assert.deepEqual([help.heads, help.rows], [['Counter', 'Code'], n], `with "${text}"`);
          assert.equal(await counter.inputValue(), text);
        }
        await counter.press('F1');
        await ctx.shot(page, 'sales-return-counter-help');
        await pickHelpRow(page, '001');
        assert.equal(await counter.inputValue(), '001');
        assert.equal(await typedLength(page, cell(page, 0, 'KrCode'), 5), 5);
        await cell(page, 0, 'KrCode').fill('krp');

        await given(page, 'ItCode').fill(ITEMS.gold.code);
        await given(page, 'ItCode').press('Escape');
        const gross = given(page, 'GrWt');
        await gross.focus();
        await gross.press('Enter');
        await page.waitForTimeout(300);
        assert.equal(await focused(page), 'GrWt given row 1', 'a zero weight keeps the cursor');
        await gross.fill('4');
        await given(page, 'ItRate').fill('1500');
        await gross.press('Enter');
        const stones = page.getByTestId('sale-return-given-stones');
        const stone = (label) => stones.getByLabel(`Stone ${label} 1`, { exact: true });
        await becomes(
          page,
          () => stone('ItCode').evaluate((el) => el === document.activeElement),
          true,
          'the cursor is in the stones',
        );
        await stone('ItCode').fill(ITEMS.gold.code);
        await stone('ItCode').press('Enter');
        await reaches(page, 'Stone ItName 1');
        for (const [label, text] of [
          ['Pcs', '5'],
          ['Weight', '0.5'],
          ['Con%', '0.2'],
          ['Rate', '3000'],
        ]) {
          await stone(label).focus();
          await stone(label).pressSequentially(text);
        }
        assert.equal(await stone('NetAmt').inputValue(), '1500');
        await given(page, 'NetWt').focus();
        const figures = async () => {
          const read = [];
          for (const label of ['OthWt', 'NetWt', 'OthAmt'])
            read.push(Number(await given(page, label).inputValue()));
          return read;
        };
        // 0.5 g x 0.2 = 0.1 g off the 4 g.
        const row = await figures();
        assert.deepEqual(row, [0.1, 3.9, 1500]);
        await ctx.shot(page, 'sales-return-given-stones');
        const vchNo = await saved(page);
        const [received] = await ctx.rows(
          `SELECT btrim("KR_NAME") kr,btrim("TBL_CODE") counter FROM "SL_DETL_RTN" WHERE ${RETURN}`,
          vchNo,
        );
        const [out] = await ctx.rows(
          `SELECT "ITM_OTH_WT"::float wt,"ITM_NWT"::float net,"OTH_AMT"::float amt FROM "SL_DETL" WHERE ${RETURN}`,
          vchNo,
        );
        const expected = {
          received: { kr: 'KRP', counter: '001' },
          out: { wt: 0.1, net: 3.9, amt: 1500 },
        };
        assert.deepEqual({ received, out }, expected);
        await s.openSaved(page, vchNo);
        assert.equal(await cell(page, 0, 'KrCode').inputValue(), 'KRP');
        assert.deepEqual(await figures(), row);
        return {
          observation: `the counter help listed ${n}; return ${vchNo} kept KRP, counter 001 and a given row ${row.join(' / ')}`,
          expected: { lengths, ...expected },
          database: { received, out },
          downstream: { voucher: vchNo },
        };
      },
    ),
    C(
      'proof.tax-free-and-bank',
      'T06',
      'mutation',
      "SRT-138: TR_SALE_RTN.cs:16110-16127 Enter on a blank tax is TAX FREE, code 00, on a book that is not T; SRT-143, :16011-16035 Enter in Cheque Amt lists the accounts of the groups 02, 22, 03, 23; SRT-148, :13306-13314 cash and kasar post to the book's own accounts; SRT-146, :15881-15904 ESTMATE_BANK_LOCK makes cheque and card read-only on a book that is not T",
      async (ctx) => {
        const free = `"TAX_CODE"='00' AND "SR_NO"=0`;
        const book = `"CO_BOOK"='${BOOK}'`;
        const run = async () => {
          const page = await open(ctx);
          await s.fillLine(page, 0, LINE_X);
          const tax = page.getByRole('combobox', { name: 'Tax', exact: true });
          const before = await count(ctx);
          await tax.focus();
          await tax.press('Enter');
          await becomes(
            page,
            () => tax.evaluate((el) => el.selectedOptions[0]?.textContent),
            'TAX FREE',
          );
          await reaches(page, 'Tax %', 'Enter goes on, it does not save');
          assert.equal(await count(ctx), before);
          const cheque = box(page, 'Cheque Amt');
          await cheque.fill('100');
          await cheque.press('Enter');
          await page.locator('[role="dialog"][data-lookup-open]').waitFor();
          await ctx.shot(page, 'sales-return-bank-help');
          const help = await readHelp(page);
          const groups = await ctx.rows(
            `SELECT DISTINCT btrim("AC_GR") gr FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")=ANY($2::text[]) ORDER BY 1`,
            help.codes,
          );
          assert.deepEqual(help.heads, ['AcName', 'AcCode', 'GrName']);
          assert.ok(help.codes.includes(PARTIES.bank.code) && groups.length > 0);
          assert.ok(
            groups.every(({ gr }) => ['02', '22', '03', '23'].includes(gr)),
            JSON.stringify(groups),
          );
          await box(page, 'Bank A/c').press('F1');
          await pickHelpRow(page, PARTIES.bank.code);
          assert.equal(await value(page, 'Bank A/c'), PARTIES.bank.code);
          await box(page, 'Cash Amt').fill('50');
          await box(page, 'Kasar (round-off)').fill('5');
          assert.equal(await box(page, 'Cash A/c').count(), 0, 'no account is asked');
          const vchNo = await saved(page);
          const [head] = await ctx.rows(
            `SELECT btrim("TAX_CODE") tax,"TAX_AMT"::float amt FROM "SL_DATA" WHERE ${RETURN}`,
            vchNo,
          );
          assert.deepEqual(head, { tax: '00', amt: 0 });
          const slots = await ctx.rows(
            `SELECT "SR_NO"::int sr,btrim("AC_CODE") ac FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND ${book} AND "SR_NO" IN (2,3) ORDER BY 1`,
          );
          const legs = await ctx.rows(
            `SELECT btrim("AC_CODE") ac,"CR_AMT"::float cr,"DR_AMT"::float dr FROM "AC_DATA" WHERE ${RETURN}`,
            vchNo,
          );
          const posted = (amount) =>
            legs.filter((l) => l.cr === amount || l.dr === amount).map((l) => l.ac);
          assert.ok(posted(50).includes(slots[0].ac), `cash ${JSON.stringify(legs)}`);
          assert.ok(posted(5).includes(slots[1].ac), `kasar ${JSON.stringify(legs)}`);

          const locks = {};
          for (const [name, type] of [
            ['plain', 'F'],
            ['invoice', 'T'],
          ])
            await having(ctx, 'BOOK_DATA', book, { BOOK_TYPE: type }, () =>
              having(ctx, 'CO_SET_NEW', '', { ESTMATE_BANK_LOCK: 'Y' }, async () => {
                await s.openReturn(page);
                const readOnly = (label) => box(page, label).evaluate((el) => el.readOnly);
                await becomes(page, () => readOnly('Cheque Amt'), name === 'plain', name);
                locks[name] = [
                  await readOnly('Cheque Amt'),
                  await readOnly('Card Amt'),
                  await readOnly('Cash Amt'),
                ];
              }),
            );
          assert.deepEqual(locks, {
            plain: [true, true, false],
            invoice: [false, false, false],
          });
          return {
            observation: `return ${vchNo}: tax ${head.tax}; bank help ${help.rows} accounts of ${groups.map((g) => g.gr).join(', ')}; cash to ${slots[0].ac}, kasar to ${slots[1].ac}; locks ${JSON.stringify(locks)}`,
            expected: { tax: '00', slots, groups: ['02', '22', '03', '23'] },
            database: { head, legs },
            downstream: { voucher: vchNo },
          };
        };
        return having(ctx, 'TAX_MAST', free, { TAX_NAME: 'TAX FREE' }, () =>
          having(ctx, 'BOOK_DATA', book, { BOOK_TYPE: 'F' }, run),
        );
      },
    ),
    C(
      'proof.zoom-print-and-blank-number',
      'T16',
      'output',
      'SRT-261: TR_SALE_RTN.cs:15131-15140 the Ledger Report opens the return, and its save closes the form (:13475); SRT-269, :15045-15058 Print opens the Print Menu of the return shown, and prints it; SRT-271, :15054-15056 Duplicate is ticked with DUP_PRINT Y; MsOpenSlRtn (:13484-13500), a return opened from a bill asks Sales Return Print... ? and No closes it; SRT-162, :12210-12222 a save without a number says Please Insert VchNo and try',
      async (ctx) =>
        having(ctx, 'CO_SET', '', { DUP_PRINT: 'Y' }, async () => {
          const { page } = await ctx.session();
          await wide(page);
          const vchNo = await s.createReturn(ctx, page, {});
          const url = await zoomFromLedger(ctx, page, {
            ...{ account: PARTIES.local.code, book: BOOK, vchNo },
          });
          assert.equal(url.pathname, SCREEN);
          await zoomedVoucherShown(page, {
            shown: page.getByText(`Editing return #${Number(vchNo)}`),
            date: '#sale-return-vch-date',
          });
          const menu = page.getByRole('dialog', { name: 'Print Menu' });
          await page.locator('#sale-return-narration').fill('ZOOMED');
          await button(page, 'Save').click();
          await becomes(page, async () => path(page) !== SCREEN, true, 'its save closes the form');
          await s.openReturn(page);
          await s.openSaved(page, vchNo);
          assert.equal(await page.locator('#sale-return-narration').inputValue(), 'ZOOMED');
          assert.equal(await menu.count(), 0);
          await button(page, 'Print').click();
          await menu.waitFor();
          const ticks = {};
          for (const copy of ['Original', 'Duplicate', 'Triplicate'])
            ticks[copy] = await menu.getByLabel(copy).isChecked();
          assert.deepEqual(ticks, { Original: true, Duplicate: true, Triplicate: false });
          await ctx.shot(page, 'sales-return-print-menu');
          const popups = [];
          page.context().on('page', (popup) => popups.push(popup));
          await menu.getByRole('button', { name: 'Print', exact: true }).click();
          await becomes(page, async () => popups.length, 2, 'one document a copy');
          const copies = [];
          for (const popup of popups) {
            const text = popup.locator('body');
            await becomes(
              page,
              async () => (await text.innerText().catch(() => '')).includes(String(Number(vchNo))),
              true,
              'the return is printed',
            );
            copies.push(/DUPLICATE/i.test(await text.innerText()) ? 'DUPLICATE' : 'ORIGINAL');
            await popup.close();
          }
          assert.deepEqual(copies.sort(), ['DUPLICATE', 'ORIGINAL']);

          await s.openReturn(page);
          await button(page, 'Print').click();
          const nothing = 'Save the return first, or open a saved one to print it.';
          await page.getByText(nothing, { exact: true }).waitFor();
          await s.pickParty(page, PARTIES.local.code);
          await s.fillLine(page, 0, LINE_X);
          const before = await count(ctx);
          await box(page, 'Vch No').dblclick();
          await box(page, 'Vch No').fill('');
          await button(page, 'Save').click();
          await page.getByText('Please Insert VchNo and try', { exact: true }).waitFor();
          assert.equal(await count(ctx), before, 'nothing is saved');
          await ctx.shot(page, 'sales-return-blank-number');

          // Opened from a bill (salesInvoiceFx14.mjs), it asks after its save, and No closes it.
          const [ofBill] = await Promise.all([
            page.waitForEvent('popup'),
            page.evaluate(
              ([address, party]) => {
                sessionStorage.setItem('sale-return-party', party);
                window.open(address);
                sessionStorage.removeItem('sale-return-party');
              },
              [SCREEN, JSON.stringify({ acCode: PARTIES.local.code, acName: PARTIES.local.name })],
            ),
          ]);
          await reaches(ofBill, 'Orig Bill No');
          await s.fillLine(ofBill, 0, LINE_X);
          // The save closes this page, so its answer cannot be read here; the question below comes only after a save.
          await button(ofBill, 'Save').click();
          const asks = ofBill.getByRole('alertdialog', { name: 'Sales Return Print... ?' });
          await asks.waitFor();
          assert.equal(await asks.locator('button:focus').innerText(), 'No');
          // The key press closes the window, sometimes before the key is up again; that it closed is asserted next.
          await asks
            .locator('button:focus')
            .press('Enter')
            .catch((error) => assert.match(String(error), /has been closed/));
          await becomes(page, async () => ofBill.isClosed(), true, 'No closes the return');
          return {
            observation: `the ledger row opened ${url.pathname} ${vchNo}; the Print Menu ticked ${JSON.stringify(ticks)} and printed ${copies.join(', ')}; a blank number was refused`,
            expected: { ticks, message: 'Please Insert VchNo and try' },
            output: { copies, vchNo },
          };
        }),
    ),
  ];
}
