import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { zoomFromLedger, zoomedVoucherShown } from './accountLedgerShared.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';
import { checkHelp } from './codeHelpShared.mjs';
import {
  becomes,
  box,
  button,
  dialogs,
  dropTag,
  having,
  PARTY_HEADS,
  press,
  reaches,
  shownDate,
  value,
  weekday,
  wide,
} from './proofShared.mjs';
import { withTagPicture } from './rowPictureCases.mjs';
import { printFromMenu } from './printMenu.mjs';

/**
 * Rows of docs/parity/functions/purchase-return.md that had no case of their own (TR_KR_ISU as the Purchase Return), at
 * 1366x768. The expected text and figures are the cited desktop lines'.
 */
export function purchaseReturnProofCases(C, setup) {
  const BOOK = `"CO_BOOK"='PRT'`;
  const figure = (page, name) => page.getByTestId(`purchase-return-${name}`).innerText();
  const open = async (ctx, supplier = PARTIES.local.code) => {
    const { page } = await ctx.session();
    await wide(page);
    await setup().openReturn(page);
    if (supplier) await setup().pickSupplier(page, supplier);
    return page;
  };
  const saved = async (response) => {
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  const pickTag = async (page, row, tag) => {
    const cell = setup().cell(page, row, 'TagNo');
    await cell.fill(tag);
    await cell.locator('xpath=..').getByText(tag, { exact: true }).first().click();
  };

  return [
    C(
      'proof.header-and-helps',
      'T02',
      'read-only',
      'PRT-002, PRT-004: TR_KR_ISU.cs:4462-4464 a new return opens on the system date with its day and the clock; PRT-008, :5792-5830 an unknown party opens AcName, AcCode, Group, Area, Address, City, Mobile; PRT-015, :5921-5954 an unknown or blank employee opens EmpName, EmpCode, a known one goes on; PRT-017, :5958-5966 Enter in Vch Desc goes to Save; PRT-027, :6826-6830 a Purc Bill number that is not there opens the help',
      async (ctx) => {
        const page = await open(ctx, '');
        const today = businessToday();
        assert.equal(
          await page.locator('#purchase-return-vch-date').inputValue(),
          shownDate(today),
        );
        assert.equal(await figure(page, 'day'), weekday(today));
        const clock = await figure(page, 'time');
        assert.match(clock, /^\d\d:\d\d:\d\d$/);
        const party = box(page, 'Supplier account');
        await checkHelp(page, party, PARTY_HEADS, 3);
        const employee = box(page, 'Employee');
        const [emp] = await ctx.rows(
          `SELECT btrim("EMP_CODE") code,btrim("EMP_NAME") name FROM "EMP_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("EMP_NAME")<>'' ORDER BY 1 LIMIT 1`,
        );
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const help = await checkHelp(page, employee, ['EmpName', 'Emp'], n);
        await employee.press('Enter');
        const blank = page.locator('[role="dialog"][data-lookup-open]');
        await blank.waitFor();
        await page.keyboard.press('Escape');
        await blank.waitFor({ state: 'detached' });
        await employee.fill(emp.code);
        await employee.press('Enter');
        await reaches(page, 'Bank Name', 'a known employee goes on (:5951; TabIndex 11, 12, 13)');
        await press(page, 'Enter', 'Narration');
        const narration = page.getByLabel('Narration', { exact: true });
        assert.equal(await narration.getAttribute('maxlength'), '230', 'TR_KR_ISU.cs:2556');
        assert.equal(await page.getByTestId('employee-name').innerText(), emp.name);
        await press(page, 'Enter', 'Save');
        const bill = box(page, 'Original purchase voucher');
        await bill.fill('99999');
        await bill.press('Enter');
        const bills = page.getByRole('dialog', { name: 'Purc Bill help', exact: true });
        await bills.waitFor();
        await ctx.shot(page, 'purchase-return-unknown-purc-bill');
        await page.keyboard.press('Escape');
        await bills.waitFor({ state: 'detached' });
        return {
          observation: `${shownDate(today)} ${weekday(today)} ${clock}; party help ${PARTY_HEADS.join(', ')}; employee help ${help.rows} rows, blank too; Purc Bill 99999 opened its help`,
          expected: {
            date: shownDate(today),
            day: weekday(today),
            party: PARTY_HEADS,
            employees: n,
          },
        };
      },
    ),
    C(
      'proof.grid-cells-and-tax',
      'T03',
      'mutation',
      "PRT-031, TR_KR_ISU.cs:2952-2954 the Sr column; PRT-045, :3502-3533, :3712-3714 ItCode of 5 with the item help; PRT-046, :3726-3729 ItName typed over, 50; PRT-049, PRT-055 BagWt and GhtWt (hidden by the installer, shown by a company's setup); PRT-070, :3268-3303 the arrows; PRT-073 Enter on the last cell gives a row and Ctrl+D empties one; PRT-114, :6366-6373 a blank tax is TAX FREE, code 00, on a book that is not T; PRT-116, :6456 the Tax Amt is worked out; PRT-127, :6460-6465 the totals are blank while the net is 0",
      async (ctx) => {
        const free = `"TAX_CODE"='00' AND "SR_NO"=0`;
        const run = async () => {
          const page = await open(ctx);
          const { cell, fillLine, save, LINE_W } = setup();
          const asked = dialogs(page);
          const totals = ['net', 'tax', 'total', 'outstanding'];
          const blank = [];
          for (const name of totals) blank.push(await figure(page, name));
          assert.deepEqual(blank, ['', '', '', ''], 'blank while the net is 0');
          await checkHelp(page, cell(page, 0, 'ItCode'), ['ItemName', 'ItCode', 'Group'], 2);
          const lengths = {};
          for (const name of ['TagNo', 'ItCode', 'ItName'])
            lengths[name] = await cell(page, 0, name).evaluate((el) => el.maxLength);
          assert.deepEqual(lengths, { TagNo: 15, ItCode: 5, ItName: 50 });
          await fillLine(page, 0, LINE_W);
          await newRow(page);
          await fillLine(page, 1, LINE_W);
          const sr = () =>
            page
              .getByTestId('purchase-return-grid')
              .locator('tbody tr td:first-child')
              .allInnerTexts();
          assert.deepEqual(await sr(), ['1', '2']);
          await cell(page, 0, 'Pcs').focus();
          await press(page, 'ArrowDown', 'Pcs line 2');
          await press(page, 'ArrowUp', 'Pcs line 1');
          await press(page, 'ArrowRight', 'GrWt line 1');
          await press(page, 'ArrowLeft', 'Pcs line 1');
          await cell(page, 1, 'Pcs').press('Control+d');
          assert.deepEqual(asked.splice(0), ['This Row Record will Removed permantley ?']);
          await becomes(page, () => cell(page, 1, 'ItCode').inputValue(), '', 'row 2 is emptied');
          await cell(page, 0, 'ItName').fill('RETURNED CHAIN');
          await cell(page, 0, 'BagWt').fill('0.25');
          await cell(page, 0, 'GhtWt').fill('0.5');
          await cell(page, 0, 'BagWt').focus();
          await ctx.shot(page, 'purchase-return-bag-and-ghat');
          const tax = box(page, 'Tax');
          await tax.fill('');
          await tax.press('Enter');
          await reaches(page, 'Cheque Amt');
          assert.deepEqual([await tax.inputValue(), await value(page, 'Tax %')], ['TAX FREE', '0']);
          assert.equal(
            await page.getByTestId('purchase-return-tax').evaluate((el) => el.tagName),
            'OUTPUT',
          );
          await ctx.shot(page, 'purchase-return-tax-free');
          const vchNo = await saved(await save(page));
          const [line] = await ctx.rows(
            `SELECT "SR_NO"::int sr,btrim("IT_DESC") name,"BAG_WT"::float bag,"ITM_GHT_WT"::float ght,"ITM_FINE"::float fine
               FROM "PR_DETL" WHERE tenant_id=$1 AND ${BOOK} AND "VCH_NO"=$2`,
            vchNo,
          );
          const [head] = await ctx.rows(
            `SELECT btrim("TAX_CODE") code,"TAX_PRC"::float pct,"TAX_AMT"::float tax FROM "PR_DATA" WHERE tenant_id=$1 AND ${BOOK} AND "VCH_NO"=$2`,
            vchNo,
          );
          // Fine 5 x 80%: a GhtWt typed by itself does not work the Fine out again (:3877-3917).
          const expected = {
            line: { sr: 1, name: 'RETURNED CHAIN', bag: 0.25, ght: 0.5, fine: 4 },
            head: { code: '00', pct: 0, tax: 0 },
          };
          assert.deepEqual({ line, head }, expected);
          return {
            observation: `Sr 1, 2; the arrows moved between the cells; saved ${JSON.stringify({ line, head })}`,
            expected,
            database: { line, head },
            downstream: { voucher: vchNo },
          };
        };
        return having(ctx, 'TAX_MAST', free, { TAX_NAME: 'TAX FREE' }, () =>
          having(ctx, 'BOOK_DATA', BOOK, { BOOK_TYPE: 'F' }, run),
        );
      },
    ),
    C(
      'proof.tag-rows',
      'T04',
      'read-only',
      "PRT-029, PRT-030: TR_KR_ISU.cs:6684-6760 the picture is that of the current row's tag, :5760-5775 full size and back; PRT-036, :3357-3366 the same tag on another row is refused with Duplicate Tag No; PRT-044, :3470-3482 with SL_ROW_CHANGE Y a picked tag goes to a new row",
      async (ctx) => {
        const first = await seedApprovalTag(ctx, 'PRA');
        const second = await seedApprovalTag(ctx, 'PRB');
        try {
          return await withTagPicture(ctx, first.tag, () =>
            having(ctx, 'CO_SET', '', { SL_ROW_CHANGE: 'Y' }, async () => {
              const page = await open(ctx);
              const { cell } = setup();
              await pickTag(page, 0, first.tag);
              await reaches(page, 'TagNo line 2', 'the picked tag opens the next row');
              await pickTag(page, 1, first.tag);
              await page.getByText('Duplicate Tag No', { exact: true }).waitFor();
              assert.equal(await cell(page, 1, 'TagNo').inputValue(), '');
              await pickTag(page, 1, second.tag);
              await reaches(page, 'TagNo line 3');
              const picture = page.getByTestId('purchase-return-image-preview');
              assert.equal(await picture.count(), 0, 'row 3 has no tag');
              await cell(page, 0, 'GrWt').focus();
              await picture.waitFor();
              const alt = await picture.getAttribute('alt');
              assert.ok(alt.includes(first.tag), alt);
              const size = () => picture.evaluate((el) => el.style.maxWidth);
              const sizes = [await size()];
              for (let i = 0; i < 2; i++) {
                await page.getByTestId('purchase-return-image-zoom').click();
                sizes.push(await size());
              }
              assert.deepEqual(sizes, ['180px', '100%', '180px']);
              await picture.scrollIntoViewIfNeeded();
              await ctx.shot(page, 'purchase-return-tag-picture');
              await cell(page, 1, 'GrWt').focus();
              await picture.waitFor({ state: 'detached' });
              return {
                observation: `${first.tag} on row 1 opened row 2, twice said Duplicate Tag No; its picture ${sizes.join(' / ')}; ${second.tag} has none`,
                expected: { duplicate: 'Duplicate Tag No', sizes: ['180px', '100%', '180px'] },
              };
            }),
          );
        } finally {
          await dropTag(ctx, first.tag);
          await dropTag(ctx, second.tag);
        }
      },
    ),
    C(
      'proof.totals-walk',
      'T04',
      'read-only',
      'PRT-130: TR_KR_ISU.cs:6381-6418 Enter walks Cheque, Card, Cash and Kasar Amt to the Employee; a cheque or card amount asks for its account first, the cheque for its number too (:6399-6412)',
      async (ctx) => {
        const page = await open(ctx);
        const walk = async (...names) => {
          for (const name of names) await press(page, 'Enter', name);
        };
        await box(page, 'Cheque Amt').focus();
        await walk('Card Amt', 'Cash Amt', 'Kasar Amt', 'Employee');
        await box(page, 'Cheque Amt').fill('100');
        await box(page, 'Cheque Amt').focus();
        await walk('Cheque A/c', 'Cheque No', 'Card Amt');
        await box(page, 'Card Amt').fill('50');
        await walk('Card A/c', 'Cash Amt', 'Kasar Amt', 'Employee');
        const walked = [
          'Cheque Amt, Card Amt, Cash Amt, Kasar Amt, Employee',
          'Cheque Amt, Cheque A/c, Cheque No, Card Amt, Card A/c, Cash Amt, Kasar Amt, Employee',
        ];
        await ctx.shot(page, 'purchase-return-totals-walk');
        return { observation: walked.join('; '), expected: { walked } };
      },
    ),
    C(
      'proof.number-taken-steps-and-exit',
      'T05',
      'mutation',
      'PRT-223: TR_KR_ISU.cs:4949-4960 a number another user took meanwhile is changed and told; PRT-230, :5652-5658 Up is the next voucher, Down the one before; PRT-239, :2316 Exit closes the form',
      async (ctx) => {
        const page = await open(ctx);
        const { fillLine, save, createReturn, LINE_W } = setup();
        await fillLine(page, 0, LINE_W);
        const number = value(page, 'Voucher No');
        const shown = await number;
        const other = await page.context().newPage();
        const taken = await createReturn(ctx, other, {});
        await other.close();
        assert.equal(shown, taken, 'both screens offered the same number');
        const told = dialogs(page);
        const vchNo = await saved(await save(page));
        const next = String(Number(taken) + 1).padStart(5, '0');
        assert.equal(vchNo, next);
        const text = `Current Voucher No has been changd New Voucher No is  '${next}'`;
        const note = page.getByTestId('purchase-return-delete-done');
        await note.waitFor();
        const notice = (await note.innerText()).trim();
        assert.equal(notice.replace(/\s+/g, ' '), text.replace(/\s+/g, ' '));
        assert.deepEqual(told, []);
        await ctx.shot(page, 'purchase-return-number-changed');
        const loaded = (no) =>
          page.getByTestId('purchase-return-loaded').getByText(`Loaded #${no}`).waitFor();
        const at = box(page, 'Voucher No');
        await at.focus();
        await at.press('ArrowDown');
        await loaded(vchNo);
        await at.focus();
        await at.press('ArrowDown');
        await loaded(taken);
        await at.focus();
        await at.press('ArrowUp');
        await loaded(vchNo);
        const before = new URL(page.url()).pathname;
        await page.goto('/');
        const home = new URL(page.url()).pathname;
        await setup().openReturn(page);
        await button(page, 'Exit').click();
        await becomes(page, async () => new URL(page.url()).pathname, home);
        const rows = await ctx.rows(
          `SELECT "VCH_NO" v FROM "PR_DATA" WHERE tenant_id=$1 AND ${BOOK} AND "VCH_NO" IN ($2,$3) ORDER BY 1`,
          taken,
          vchNo,
        );
        assert.deepEqual(rows, [{ v: taken }, { v: vchNo }]);
        return {
          observation: `${notice}; Down ${vchNo}, ${taken}, Up ${vchNo}; Exit left the form`,
          expected: { notice: text, from: before, exit: home },
          database: { rows },
          downstream: { vouchers: 2 },
        };
      },
    ),
    C(
      'proof.zoom-and-close',
      'T05',
      'mutation',
      'PRT-232: TR_KR_ISU.cs:5568-5576 the Ledger Report opens the return with the cursor in the date; PRT-233, :5236-5240 its save closes the form without a print',
      async (ctx) => {
        const { page } = await ctx.session();
        await wide(page);
        const vchNo = await setup().createReturn(ctx, page, {});
        const url = await zoomFromLedger(ctx, page, {
          account: PARTIES.local.code,
          book: 'PRT',
          vchNo,
        });
        assert.equal(url.pathname, '/txn/purchase-return');
        await zoomedVoucherShown(page, {
          shown: button(page, `Update #${vchNo}`),
          date: '#purchase-return-vch-date',
        });
        await ctx.shot(page, 'purchase-return-from-ledger');
        await box(page, 'Bank Name').fill('ZOOMED');
        const prints = [];
        page.on('request', (r) => {
          if (/purchase-returns\/\d+\/print/.test(r.url())) prints.push(r.url());
        });
        await button(page, `Update #${vchNo}`).click();
        await page.waitForURL((address) => address.pathname !== '/txn/purchase-return');
        await page.waitForTimeout(500);
        assert.deepEqual(prints, []);
        const [head] = await ctx.rows(
          `SELECT btrim("BANK_NAME") ref FROM "PR_DATA" WHERE tenant_id=$1 AND ${BOOK} AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(head, { ref: 'ZOOMED' });
        const after = new URL(page.url()).pathname;
        return {
          observation: `the ledger row opened ${url.pathname} ${vchNo}; its save went back to ${after}, no print asked`,
          expected: { path: '/txn/purchase-return', prints: 0 },
          database: { head },
          downstream: { backTo: after },
        };
      },
    ),
    C(
      'proof.bill-without-balances',
      'T06',
      'output',
      "PRT-251: TR_KR_ISU.cs:5457-5462 passes the party's balances to the bill, whose layouts hide them (OsPrint is the constant N): the GST bill of a party with a balance shows none, the plain bill does (PRT-246)",
      async (ctx) => {
        const read = async (type) =>
          having(ctx, 'BOOK_DATA', BOOK, { BOOK_TYPE: type }, async () => {
            const { page } = await ctx.session();
            await wide(page);
            await setup().createReturn(ctx, page, { keepMenu: true });
            await printFromMenu(page); // U350: the save opens the Print Menu (TR_KR_ISU.cs:5251, :5385)
            const frame = page.getByTestId('purchase-return-saved-print');
            await frame.waitFor();
            const text = await frame.contentFrame().locator('body').innerText();
            await frame.scrollIntoViewIfNeeded();
            await ctx.shot(page, `purchase-return-bill-${type}`);
            return text;
          });
        const bills = { T: await read('T'), M: await read('M') };
        const [{ n }] = await ctx.rows(
          `SELECT abs(coalesce(sum("CR_AMT"-"DR_AMT"),0))::float n FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"='${PARTIES.local.code}'`,
        );
        assert.ok(n > 0, 'the party has a balance');
        for (const text of Object.values(bills))
          assert.ok(text.includes(PARTIES.local.name) && text.includes(ITEMS.gold.name));
        assert.doesNotMatch(bills.T, /op(e)?ning|closing|balance|\bbal\b/i);
        assert.match(bills.M, /Opning Bal/, 'only the plain layout shows them');
        return {
          observation: `party balance ${n}; the GST bill prints no opening or closing balance`,
          expected: { balances: 'hidden' },
          output: { gst: bills.T.slice(0, 200), plain: bills.M.slice(0, 200) },
        };
      },
    ),
  ];
}
