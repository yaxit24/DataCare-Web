import { openByHeading, settingsClerkReadCase } from './settingsClerkRead.mjs';
import assert from 'node:assert/strict';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { rollbackMatrix, tenantFingerprint, changedTables, withWriteFault } from '../faults.mjs';
import { FIXTURE_MANIFEST, USERS, sentinelSnapshot } from '../fixtures/catalogue.mjs';
import { seedLegacyVoucher } from '../fixtures/legacyVouchers.mjs';
import {
  BOOK,
  BOOK_NAME,
  FROM,
  TO,
  THIRD,
  OUT_OF_YEAR,
  todayLocal,
  as,
  C,
  notApplicable,
  isApi,
  label,
  openFineJv,
  pickAccount,
  fillGrid,
  twoRows,
  save,
  create,
  recentRow,
  load,
  gridValues,
  sourceRows,
  ledgerRows,
  rojmelRows,
  remarkRows,
  deleteRows,
  countRows,
  expectedSource,
  expectedProjection,
  plainLedger,
  assertHiddenNumber,
  assertLedgerIdentity,
  browserFetch,
} from './fineJvShared.mjs';
import { screenCases } from './fineJvScreen.mjs';
import { headerCases } from './fineJvHeader.mjs';
import { desktopCases } from './fineJvDesktop.mjs';
import { isoOfBox } from './dateBox.mjs';
import { FINE_JV_INPUTS } from './fineJvInputs.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * Feature: ExtraTran → Fine Jv Entry (desktop TR_CONTRA in FINE JV mode, web /txn/fine-jv). WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * Desktop authority used for the independently computed expectations:
 * - MDI_FORM.cs:8360-8365 opens TR_CONTRA only after CurBookHelp('FINE JV').
 * - TR_CONTRA.cs:1426-1446 — the grid columns Sr, Cr/Dr, AcCode, Ac Name, It Desc, CrFine, DrFine; :1530-1545 row 1
 *   is DR and a new row takes the other side; :2329-2343 Item Type (Gold/Silver); 0.000 fine (:1509-1512).
 * - TR_CONTRA.cs:2760-2847 — row i is written first (LDR_TYPE 0, own side and description, LD_CODE row 1) and row 1 is
 *   mirrored against it (LDR_TYPE 1, the opposite fine, row 1's description).
 * - Ac_Ledr.cs:846-848 keys CR_FINE legs STR(SR_NO)+'03' (+) and DR_FINE legs STR(SR_NO)+'04' (-); STR() is 10 wide,
 *   so a key is 33 characters. Ac_Rojmel.cs:342-344 projects the same rows.
 * - Ac_Tax.cs:686-694 (Vch_Remark mode 3, TR_CONTRA.cs:2890) rebuilds REMARK_DATA from rows with a description.
 * - TR_CONTRA.cs:2680-2697 refuses a date outside the current year and unequal Cr/Dr totals with its own messages.
 * - U264: Ac Name (column 3) is an Enter stop the pick fills and the operator may type over (:1974, :2070-2075); the save
 *   writes the cell to AC_NAME (:2783, :2835) and the day book copies it (fineJvScreen.mjs u264 case).
 * - TR_CONTRA.cs:2961-2968 audits every source row, then removes remarks, identity, ledger, day book and source rows.
 * - TR_CONTRA.cs:2032-2075 — DrFine of a row goes to the next row's AcCode (the read-only Cr/Dr is passed); :2974-2994 Esc
 *   focuses Employee on a touched entry and closes an untouched one (U243).
 * - TR_CONTRA.cs:2349-2418 CLEAR_DATA, behind a save, an update and Delete: date, clock, Vch No = next number, focused (U242).
 * - TR_CONTRA.cs:3000-3004 needs UserPrint; :3021/:3061-3069 print FineJvBill.RPT.
 */
export const fineJv = {
  feature: 'fine-jv',
  title: 'ExtraTran → Fine Jv Entry (TR_CONTRA, FINE JV)',
  defaultUser: as(USERS.admin.user),
  // gridLines.ts holds the rule that an opened voucher saved empty is removed (FJV-054).
  inputs: [...FINE_JV_INPUTS, 'web/apps/api/src/modules/finance/gridLines.ts'],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    // B407: a failed settings read is no longer "nothing is set" here; the clerk without the Settings row reads them.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Fine Jv Entry' },
      ...{
        open: openByHeading('/txn/fine-jv', 'Fine Jv Entry'),
        grant: ['ExtraTran', 'Fine Jv Entry'],
      },
    }),
    blankEnterHelpCase(C, {
      source: 'TR_CONTRA.cs:3366 tEmpCode_KeyDown',
      boxes: [['/txn/fine-jv', 'Employee', 'label']],
    }),
    C(
      'entry.fine-jv-book-and-defaults',
      'T01',
      'read-only',
      "MDI_FORM.cs:8360-8365 opens CurBookHelp('FINE JV'); TR_CONTRA.cs:1417 and :1467 open the grid with one row, DR (FJV-023); :2329-2343 shows Item Type Gold; the date is today.",
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openFineJv(page);
        const optionValues = await book
          .locator('option')
          .evaluateAll((options) => options.map((option) => option.getAttribute('value')));
        assert.deepEqual(optionValues, ['', BOOK], 'only the FINE JV book is offered');
        assert.equal(await label(page, 'Item Type').inputValue(), 'G');
        assert.equal(isoOfBox(await label(page, 'Vch Date').inputValue()), todayLocal());
        const sides = (await gridValues(page)).map((row) => row.crdr);
        assert.deepEqual(sides, ['DR']);
        assert.ok(await page.locator('button[data-save-mnemonic]').isDisabled());
        await ctx.shot(page, 'entry');
        return {
          observation: `book options ${optionValues.join('/')}, Gold, rows ${sides.join('/')}, Save disabled`,
          expected: `only ${BOOK}, Gold, today's date, one row DR, disabled Save`,
        };
      },
    ),
    C(
      'book.family-isolated',
      'T02',
      'read-only',
      "MDI_FORM.cs:8361 calls CurBookHelp('FINE JV'), so a journal, sales or other CONTRA_DATA book cannot be selected by this menu.",
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openFineJv(page);
        const values = await book
          .locator('option')
          .evaluateAll((options) =>
            options.map((option) => option.getAttribute('value')).filter(Boolean),
          );
        assert.deepEqual(values, [BOOK]);
        return { observation: `visible books ${values.join(', ')}`, expected: BOOK };
      },
    ),
    C(
      'formula.three-decimal-fine',
      'T03',
      'mutation',
      'TR_CONTRA.cs:1509-1512 and :1689-1692 format FINE JV fine fields as 0.000; 12.3456 therefore persists as 12.346.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '12.3456' }));
        const rows = await sourceRows(ctx, vchNo);
        assert.deepEqual(
          rows.map((row) => [row.crfine, row.drfine]),
          [
            [12.346, 0],
            [0, 12.346],
          ],
        );
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(rows.map((row) => [row.crfine, row.drfine]))}`,
          expected: '12.346 credit and 12.346 debit',
          database: { rows },
          downstream: { fineTransferred: 12.346 },
        };
      },
    ),
    C(
      'refusal.unequal-totals-no-write',
      'T04',
      'refusal',
      'TR_CONTRA.cs:2692-2697: "You Cant Save This Voucher Becouse Cr Value and Dr Value is not same...." and nothing is saved.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, [
          { crdr: 'DR', code: FROM.code, fine: '5' },
          { crdr: 'CR', code: TO.code, fine: '4' },
        ]);
        assert.equal(await page.getByLabel('CrFine total').textContent(), '4.000');
        assert.equal(await page.getByLabel('DrFine total').textContent(), '5.000');
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const message = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
        await page.locator('.msg[role="alert"]').filter({ hasText: message }).waitFor();
        const after = await countRows(ctx);
        assert.deepEqual(after, before);
        return {
          observation: 'unequal 5.000 / 4.000 refused with the desktop message; no rows written',
          expected: 'desktop message and no business write',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.unknown-account-no-write',
      'T04',
      'refusal',
      'TR_CONTRA account help resolves AC_MAST; a typed code with no account may not create a paired ledger row.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, [
          { crdr: 'DR', typed: 'NOFROM', fine: '4.5' },
          { crdr: 'CR', code: TO.code, fine: '4.5' },
        ]);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const after = await countRows(ctx);
        assert.deepEqual(after, before);
        return {
          observation: 'an unknown row-1 account is refused by the real route; nothing was written',
          expected: '400 and no business write',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.date-outside-year-no-write',
      'T04',
      'refusal',
      'TR_CONTRA.cs:2680-2685: "You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date..."',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, twoRows({ fine: '1.5' }));
        await label(page, 'Vch Date').fill(OUT_OF_YEAR);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const message =
          'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
        await page.locator('.msg[role="alert"]').filter({ hasText: message }).waitFor();
        const after = await countRows(ctx);
        assert.deepEqual(after, before);
        return {
          observation: `${OUT_OF_YEAR} refused with the desktop message; nothing written`,
          expected: 'desktop message and no business write',
          database: { before, after },
        };
      },
    ),
    C(
      'create.desktop-write-set',
      'T05',
      'mutation',
      'TR_CONTRA.cs:2760-2847, Ac_Ledr.cs:846-848, Ac_Rojmel.cs:342-344 and Ac_Tax.cs:686-694: the CR_FINE/+ receiver and DR_FINE/- giver, 33-character keys and one remark per described row.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(
          page,
          twoRows({ fine: '7.125', fromDesc: 'GOLD GIVEN', toDesc: 'GOLD RECEIVED' }),
          { metal: 'G' },
        );
        const source = await sourceRows(ctx, vchNo);
        const ledger = await ledgerRows(ctx, vchNo);
        const rojmel = await rojmelRows(ctx, vchNo);
        const remarks = await remarkRows(ctx, vchNo);
        const expected = expectedSource({
          from: FROM.code,
          to: TO.code,
          fine: 7.125,
          metal: 'G',
          mainuser: USERS.admin.user,
          fromDesc: 'GOLD GIVEN',
          toDesc: 'GOLD RECEIVED',
        });
        assert.deepEqual(
          source.map(({ hidden: _hidden, ...row }) => row),
          expected,
          JSON.stringify(source),
        );
        const hidden = await assertHiddenNumber(
          ctx,
          source,
          ledger,
          'source rows carry the hidden number',
        );
        const projection = expectedProjection({
          from: FROM.code,
          to: TO.code,
          fine: 7.125,
          metal: 'G',
        });
        assert.deepEqual(plainLedger(ledger), projection);
        assertLedgerIdentity(ledger, vchNo, hidden);
        assert.deepEqual(
          rojmel,
          projection.map((row) => ({ ...row, gross: 0 })),
        );
        assert.deepEqual(remarks, [
          { sr: 1, ac: TO.code, name: TO.name, main: 'FINE JV', remark: 'GOLD RECEIVED' },
          { sr: 2, ac: FROM.code, name: FROM.name, main: 'FINE JV', remark: 'GOLD GIVEN' },
        ]);
        await ctx.shot(page, 'posted');
        return {
          observation: `voucher ${vchNo}: two CONTRA_DATA rows, two 33-character legs, two day-book rows, two remarks`,
          expected: { source: expected, projection },
          database: { source, ledger, rojmel, remarks },
          downstream: { ledger, rojmel, remarks },
        };
      },
    ),
    C(
      'create.multi-account-grid',
      'T05',
      'mutation',
      'TR_CONTRA.cs:2760-2847 pairs row 1 with each later row: three grid rows write four CONTRA_DATA rows and four legs; :2467-2565 reopens three rows.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, [
          { crdr: 'DR', code: FROM.code, fine: '5', desc: 'POOLED' },
          { crdr: 'CR', code: TO.code, fine: '3', desc: 'FIRST SHARE' },
          { crdr: 'CR', code: THIRD.code, fine: '2' },
        ]);
        const source = await sourceRows(ctx, vchNo);
        assert.deepEqual(
          source.map((row) => [row.sr, row.ac, row.ld, row.crdr, row.ldr, row.crfine, row.drfine]),
          [
            [1, TO.code, FROM.code, 'CR', '0', 3, 0],
            [2, FROM.code, TO.code, 'DR', '1', 0, 3],
            [3, THIRD.code, FROM.code, 'CR', '0', 2, 0],
            [4, FROM.code, THIRD.code, 'DR', '1', 0, 2],
          ],
        );
        const ledger = await ledgerRows(ctx, vchNo);
        assert.deepEqual(
          ledger.map((row) => [row.ac, row.sign, row.fine]),
          [
            [TO.code, '+', 3],
            [FROM.code, '-', 3],
            [THIRD.code, '+', 2],
            [FROM.code, '-', 2],
          ],
        );
        const hidden = await assertHiddenNumber(
          ctx,
          source,
          ledger,
          'multi-account rows share the hidden number',
        );
        assertLedgerIdentity(ledger, vchNo, hidden);
        const remarks = await remarkRows(ctx, vchNo);
        assert.deepEqual(
          remarks.map((row) => [row.sr, row.remark]),
          [
            [1, 'FIRST SHARE'],
            [2, 'POOLED'],
            [4, 'POOLED'],
          ],
        );
        await load(page, vchNo);
        const grid = await gridValues(page);
        assert.deepEqual(grid, [
          { crdr: 'DR', code: FROM.code, desc: 'POOLED', fine: '5.000' },
          { crdr: 'CR', code: TO.code, desc: 'FIRST SHARE', fine: '3.000' },
          { crdr: 'CR', code: THIRD.code, desc: '', fine: '2.000' },
        ]);
        await ctx.shot(page, 'multi-account');
        return {
          observation: `voucher ${vchNo}: 4 source rows, 4 legs, 3 remarks; reopened as 3 grid rows`,
          expected: 'row 1 paired with rows 2 and 3, reopened unchanged',
          database: { source, ledger, remarks },
          downstream: { grid },
        };
      },
    ),
    notApplicable(
      'settlement',
      'T06',
      'TR_CONTRA FINE JV branch writes CR_FINE/DR_FINE and zeros money (TR_CONTRA.cs:2784-2790, :2836-2850).',
      'Fine JV has no cash, bank, cheque, card, UPI or bill-allocation branch.',
    ),
    C(
      'reopen.lossless',
      'T07',
      'mutation',
      'TR_CONTRA.cs:2430-2565 reloads Item Type and the LDR_TYPE 1 and 0 rows, with names, descriptions and 0.000 fines.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(
          page,
          twoRows({ fine: '6.875', fromDesc: 'SILVER OUT', toDesc: 'SILVER IN' }),
          { metal: 'S' },
        );
        await load(page, vchNo);
        const grid = await gridValues(page);
        assert.deepEqual(grid, [
          { crdr: 'DR', code: FROM.code, desc: 'SILVER OUT', fine: '6.875' },
          { crdr: 'CR', code: TO.code, desc: 'SILVER IN', fine: '6.875' },
        ]);
        assert.equal(await label(page, 'Item Type').inputValue(), 'S');
        const entryGrid = page.locator('form table.grid');
        await entryGrid.getByRole('cell', { name: FROM.name, exact: true }).waitFor();
        await entryGrid.getByRole('cell', { name: TO.name, exact: true }).waitFor();
        return {
          observation: `reopened ${vchNo}: ${JSON.stringify(grid)}, Silver`,
          expected: 'every grid field round-trips',
          database: { source: await sourceRows(ctx, vchNo) },
          downstream: { loaded: vchNo },
        };
      },
    ),
    C(
      'edit.unchanged-write-set',
      'T08',
      'mutation',
      'TR_CONTRA.cs:2739-2890 replaces the same voucher write set without generating a delete audit on an unchanged Save.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '8.25', toDesc: 'KEPT' }));
        await load(page, vchNo);
        const snapshot = async () => ({
          source: await sourceRows(ctx, vchNo),
          ledger: await ledgerRows(ctx, vchNo),
          rojmel: await rojmelRows(ctx, vchNo),
          remarks: await remarkRows(ctx, vchNo),
          audits: await deleteRows(ctx, vchNo),
        });
        const before = await snapshot();
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const after = await snapshot();
        assert.deepEqual(after, before);
        return {
          observation: `unchanged update ${vchNo} retained its complete business footprint`,
          expected: 'no source, ledger, Rojmel, remark or audit change',
          database: { before, after },
          downstream: { unchanged: true },
        };
      },
    ),
    C(
      'edit.reprice-metal',
      'T09',
      'mutation',
      'TR_CONTRA.cs:2739-2890 removes and rebuilds the rows, ledger, day book and remarks on edit; the same CR_FINE/DR_FINE polarity applies to silver.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '3.25', toDesc: 'OLD NOTE' }));
        await load(page, vchNo);
        await pickAccount(page, 1, THIRD.code);
        await pickAccount(page, 2, FROM.code);
        await label(page, 'It Desc row 2').fill('NEW NOTE');
        await label(page, 'Item Type').selectOption('S');
        await label(page, 'Fine row 1').fill('4.3214');
        await label(page, 'Fine row 2').fill('4.3214');
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const source = await sourceRows(ctx, vchNo);
        const ledger = await ledgerRows(ctx, vchNo);
        const rojmel = await rojmelRows(ctx, vchNo);
        const remarks = await remarkRows(ctx, vchNo);
        const expected = expectedSource({
          from: THIRD.code,
          to: FROM.code,
          fine: 4.321,
          metal: 'S',
          mainuser: USERS.admin.user,
          toDesc: 'NEW NOTE',
        });
        assert.deepEqual(
          source.map(({ hidden: _hidden, ...row }) => row),
          expected,
        );
        const hidden = await assertHiddenNumber(
          ctx,
          source,
          ledger,
          'edited rows keep the hidden number',
        );
        const projection = expectedProjection({
          from: THIRD.code,
          to: FROM.code,
          fine: 4.321,
          metal: 'S',
        });
        assert.deepEqual(plainLedger(ledger), projection);
        assertLedgerIdentity(ledger, vchNo, hidden);
        assert.deepEqual(
          rojmel,
          projection.map((row) => ({ ...row, gross: 0 })),
        );
        assert.deepEqual(remarks, [
          { sr: 1, ac: FROM.code, name: FROM.name, main: 'FINE JV', remark: 'NEW NOTE' },
        ]);
        return {
          observation: `edited ${vchNo} to 4.321 silver ${THIRD.code} -> ${FROM.code}; remark rebuilt`,
          expected: { source: expected, remarks: ['NEW NOTE'] },
          database: { source, ledger, rojmel, remarks },
          downstream: { ledger, rojmel, remarks },
        };
      },
    ),
    C(
      'delete.audit-and-reversal',
      'T10',
      'mutation',
      'TR_CONTRA.cs:2961-2968 audits every source row with DELETE_USER, then removes the remarks, temporary identity, ledger, day book and source rows.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '5.5', toDesc: 'TO BE DELETED' }));
        assert.equal((await remarkRows(ctx, vchNo)).length, 1);
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = recentRow(page, vchNo);
        await Promise.all([
          page.waitForResponse((response) => isApi(response, 'DELETE', `/fine-jv/${vchNo}`)),
          row.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        const audits = await deleteRows(ctx, vchNo);
        assert.deepEqual(audits, [
          {
            sr: 1,
            ac: TO.code,
            deleteuser: USERS.admin.user,
            mainuser: USERS.admin.user,
            crfine: 5.5,
            drfine: 0,
          },
          {
            sr: 2,
            ac: FROM.code,
            deleteuser: USERS.admin.user,
            mainuser: USERS.admin.user,
            crfine: 0,
            drfine: 5.5,
          },
        ]);
        assert.deepEqual(await sourceRows(ctx, vchNo), []);
        assert.deepEqual(await ledgerRows(ctx, vchNo), []);
        assert.deepEqual(await rojmelRows(ctx, vchNo), []);
        assert.deepEqual(await remarkRows(ctx, vchNo), []);
        return {
          observation: `deleted ${vchNo}; two desktop-style audit rows retained, remark removed`,
          expected: 'two DELETE_DATA rows with the signed-in delete user and no active effects',
          database: { audits, source: [], ledger: [], rojmel: [], remarks: [] },
          downstream: { reversed: true },
        };
      },
    ),
    C(
      'scope.sentinel-tenant',
      'T11',
      'mutation',
      'Every Fine JV query carries the authenticated tenant and company/location/year/book scope; the feature sentinel has the same visible number in another tenant.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await sentinelSnapshot(ctx.owner);
        const vchNo = await create(page, twoRows({ fine: '2.25' }));
        const after = await sentinelSnapshot(ctx.owner);
        assert.deepEqual(after, before);
        return {
          observation: `Fine JV ${vchNo} left the cross-tenant sentinel unchanged`,
          expected: 'cross-scope sentinel byte-for-byte unchanged',
          database: { before, after },
          downstream: { isolated: true },
        };
      },
    ),
    C(
      'rights.print-denied',
      'T11',
      'refusal',
      'TR_CONTRA.cs:3000-3004: a user without UserPrint may view the form but FineJvBill printing is refused.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '2.75' }));
        const before = await sourceRows(ctx, vchNo);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await openFineJv(viewer.page);
        await viewer.page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = recentRow(viewer.page, vchNo);
        // The refused print tab is a page of its own (app.ts onSend, refusalPage.ts): the sentence, not the JSON. This
        // line tested the raw JSON (`/forbidden/i`) before; it now proves the page.
        const documentAnswer = viewer.page
          .context()
          .waitForEvent(
            'response',
            (r) => r.url().includes(`coBook=${BOOK}`) && r.request().resourceType() === 'document',
          );
        const [printed] = await Promise.all([
          viewer.page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
        await printed.waitForLoadState();
        const status = (await documentAnswer).status();
        const title = await printed.title();
        const alert = ((await printed.getByRole('alert').textContent()) ?? '').trim();
        const text = (await printed.locator('body').textContent()) ?? '';
        await printed.close();
        assert.equal(status, 403);
        assert.equal(title, 'HemaCloud');
        assert.equal(alert, 'You Have No Print Rights.....');
        assert.doesNotMatch(text, /forbidden/i);
        assert.ok(!text.includes('{'), 'no JSON in the page');
        const after = await sourceRows(ctx, vchNo);
        assert.deepEqual(after, before);
        return {
          observation: `view-allowed user was refused FineJvBill for ${vchNo} on a ${status} page titled ${title}: "${alert}"; the voucher is unchanged`,
          expected:
            'print permission is required; the tab reads the sentence; source remains unchanged',
          database: { before, after },
        };
      },
    ),
    C(
      'rights.journal-routes-refuse-fine-jv-book',
      'T11',
      'refusal',
      'MDI_FORM.cs:8360-8365: only the Fine Jv Entry menu opens a FINE JV book, so the Journal routes sharing CONTRA_DATA refuse it.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '1.75' }));
        const before = { source: await sourceRows(ctx, vchNo), counts: await countRows(ctx) };
        const answers = [];
        for (const [method, url] of [
          ['GET', `/api/journal/${vchNo}?coBook=${BOOK}`],
          ['DELETE', `/api/journal/${vchNo}?coBook=${BOOK}`],
          ['GET', `/api/journal/${vchNo}/print?coBook=${BOOK}&format=html`],
        ]) {
          const answer = await browserFetch(page, method, url);
          assert.equal(answer.status, 400, `${method} ${url} => ${answer.body}`);
          assert.match(answer.body, /MAIN_BOOK='JOURNAL'/);
          answers.push([method, url, answer.status]);
        }
        const after = { source: await sourceRows(ctx, vchNo), counts: await countRows(ctx) };
        assert.deepEqual(after, before);
        return {
          observation: `Journal read, delete and print refused the FINE JV voucher ${vchNo}: ${JSON.stringify(answers)}`,
          expected: "400 MAIN_BOOK='JOURNAL' and no change to the Fine JV voucher",
          database: { before, after },
        };
      },
    ),

    C(
      'concurrency.stale-second-save',
      'T12',
      'refusal',
      'WP-35 cases.md D2; TR_CONTRA.cs:2739 rewrites rows; D17 prevents hosted lost updates.',
      async (ctx) => {
        const { page: a } = await ctx.session();
        const { page: b } = await ctx.session(as(USERS.admin.user, 'wp35-fine-second'));
        const no = await create(a);
        await load(a, no);
        await openFineJv(b);
        await load(b, no);
        for (const n of [1, 2]) await label(a, `Fine row ${n}`).fill('11');
        assert.equal((await save(a, 'PUT')).status(), 200);
        const before = await tenantFingerprint(ctx);
        for (const n of [1, 2]) await label(b, `Fine row ${n}`).fill('10');
        const refused = await save(b, 'PUT');
        assert.equal(refused.status(), 409);
        assert.equal((await refused.json()).error, 'voucher-version-conflict');
        await b
          .locator('.msg[role="alert"]')
          .filter({
            hasText:
              'This voucher was changed by someone else after you opened it. Reload it before saving or deleting.',
          })
          .waitFor();
        assert.equal(await label(b, 'Fine row 2').inputValue(), '10.000');
        assert.deepEqual(await tenantFingerprint(ctx), before);
        const rows = await sourceRows(ctx, no);
        assert.equal(rows.find((r) => r.ac === FROM.code).drfine, 11);
        // A stale delete must also preserve the first operator's save.
        const [deleted] = await Promise.all([
          b.waitForResponse((r) => isApi(r, 'DELETE', `/fine-jv/${no}`)),
          b.locator('form').getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(deleted.status(), 409);
        assert.deepEqual(await tenantFingerprint(ctx), before);
        await openFineJv(b);
        await load(b, no);
        assert.equal(await label(b, 'Fine row 2').inputValue(), '11.000');
        return {
          observation: 'Stale save and delete refused; operator grid retained until reload.',
          expected: { status: 409, fine: 11 },
          database: rows,
        };
      },
    ),
    C(
      'retry.idempotent-replay',
      'T13',
      'mutation',
      'WP-35 cases.md D1; TR_CONTRA.cs:2723; hosted replay safety D18. A replayed Fine JV save answers with the first result and leaves exactly one voucher.',
      async (ctx) => {
        const { page } = await ctx.session();
        await openFineJv(page);
        await fillGrid(page, twoRows());
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const firstBody = await first.text();
        const result = JSON.parse(firstBody);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(replay.headers()['idempotency-replayed'], 'true');
        assert.equal(await replay.text(), firstBody);
        const rows = await ctx.rows(
          `SELECT "VCH_NO" vch FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          BOOK,
          String(result.vchNo).padStart(5, '0'),
        );
        assert.equal(rows.length, 2, JSON.stringify(rows));
        return {
          observation: 'replay answered the first Fine JV result',
          expected: 'one Fine JV voucher',
          database: { rows },
          downstream: { replay: 'idempotency-replayed true', rows: rows.length },
        };
      },
    ),
    ...['save', 'edit'].map((mode) =>
      C(
        `rollback.${mode}`,
        'T14',
        'refusal',
        'WP-35 cases.md; TR_CONTRA.cs:2739, :2886-2890; hosted atomic write set.',
        async (ctx) => {
          const { page } = await ctx.session();
          const before = await tenantFingerprint(ctx);
          const no = await create(
            page,
            twoRows({ fromDesc: 'MAIN NOTE', toDesc: 'BILL LINE NOTE' }),
          );
          const tables = changedTables(before, await tenantFingerprint(ctx)).filter(
            (t) => t !== 'api_command_receipt',
          );
          assert.deepEqual(
            [...tables].sort(),
            ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA', 'TEMP_BOOK_DATA'].sort(),
          );
          // An edit must change the remark text too, or REMARK_DATA is rewritten to identical rows and a fingerprint
          // does not show the table the writer touches (Ac_Tax.cs:686-694 rebuilds it on every save).
          const reedit = async () => {
            for (const n of [1, 2]) await label(page, `Fine row ${n}`).fill('11');
            await label(page, 'It Desc row 1').fill('MAIN NOTE EDITED');
            await label(page, 'It Desc row 2').fill('BILL LINE NOTE EDITED');
          };
          await openFineJv(page);
          if (mode === 'edit') {
            await load(page, no);
            await reedit();
          } else await fillGrid(page, twoRows({ fromDesc: 'MAIN NOTE', toDesc: 'BILL LINE NOTE' }));
          const result = await rollbackMatrix(ctx, {
            tables,
            book: BOOK,
            headerTable: 'CONTRA_DATA',
            fixedVoucherNo: mode === 'edit',
            voucherNoOf: async (r) => (mode === 'edit' ? no : String((await r.json()).vchNo)),
            submit: async () => {
              const response = await save(page, mode === 'edit' ? 'PUT' : 'POST');
              if (response.status() >= 400) {
                await page.locator('.msg[role="alert"]').waitFor();
                if (mode === 'edit') {
                  await openFineJv(page);
                  await load(page, no);
                  assert.equal(await label(page, 'Fine row 2').inputValue(), '12.346');
                  await reedit();
                }
              }
              return response;
            },
          });
          return {
            observation: JSON.stringify(result),
            expected: 'Every fault rolls back the complete tenant',
            database: result,
          };
        },
      ),
    ),
    C(
      'rollback.delete',
      'T14',
      'refusal',
      'WP-35 cases.md; TR_CONTRA.cs:2961-2969 audit and reversal must be atomic.',
      async (ctx) => {
        const { page } = await ctx.session();
        const no = await create(page, twoRows({ toDesc: 'BILL LINE NOTE' }));
        await load(page, no);
        const submit = async () =>
          (
            await Promise.all([
              page.waitForResponse((r) => isApi(r, 'DELETE', `/fine-jv/${no}`)),
              page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click(),
            ])
          )[0];
        const before = await tenantFingerprint(ctx);
        await withWriteFault(ctx, 'CONTRA_DATA', 'DELETE', async () => {
          assert.ok((await submit()).status() >= 400);
          assert.deepEqual(await tenantFingerprint(ctx), before);
          await page.locator('.msg[role="alert"]').waitFor();
        });
        await openFineJv(page);
        await load(page, no);
        const collapsed = page.getByRole('button', { name: '▸ Recent vouchers', exact: true });
        if (await collapsed.count()) await collapsed.click();
        const row = recentRow(page, no);
        const [printed] = await Promise.all([
          page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
        await printed.waitForLoadState();
        assert.match(await printed.content(), /BILL LINE NOTE/);
        await printed.close();
        assert.equal((await submit()).status(), 200);
        await page.getByText('Delete Success.', { exact: true }).waitFor();
        assert.deepEqual(await sourceRows(ctx, no), []);
        assert.deepEqual(await ledgerRows(ctx, no), []);
        assert.deepEqual(await remarkRows(ctx, no), []);
        assert.deepEqual(await rojmelRows(ctx, no), []);
        assert.equal((await deleteRows(ctx, no)).length, 2);
        return {
          observation: 'Fault preserves voucher and print; retry reverses once',
          expected: 'Atomic delete',
          database: { before, audit: await deleteRows(ctx, no) },
        };
      },
    ),
    C(
      'settings.lock-date',
      'T15',
      'refusal',
      'TR_CONTRA.cs:2686-2691: a Fine JV dated on or before CO_SET.LOCK_DATE is refused with the lock-date text after the year check passes; the setting is set for this case and cleared. Employee-code mandatory and company type B stay covered through HTTP in fineJv.routes.db.test.ts and financeLifecycle.db.test.ts.',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ op }] = await ctx.rows(
          `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
        );
        const dmy = op.split('-').reverse().join('/');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          'feature-e2e',
          op,
        );
        try {
          const before = await countRows(ctx);
          await openFineJv(page);
          await fillGrid(page, twoRows({ fine: '1.5' }));
          await label(page, 'Vch Date').fill(op);
          const response = await save(page);
          const body = await response.text();
          assert.equal(response.status(), 400, body);
          assert.match(body, new RegExp(`Lock Date is = ${dmy} \\.\\.\\.\\.`), body);
          const after = await countRows(ctx);
          assert.deepEqual(after, before);
          return {
            observation: `dated ${op} (the lock date): 400 with the lock-date text; nothing written`,
            expected: { status: 400, lockDate: dmy, written: 0 },
            database: { before, after },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            'feature-e2e',
          );
        }
      },
    ),
    C(
      'print.fine-jv-bill',
      'T16',
      'output',
      "TR_CONTRA.cs:3021, :3061-3069 select FineJvBill.RPT: title 'Gold '/'Silver ' & BOOK_NAME, Party Name / Cr Fine / Dr Fine rows with their It Desc line, and the 'For : ' / 'Party signature.' / 'signature.' footer.",
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '7.125', toDesc: 'BILL LINE NOTE' }), {
          metal: 'G',
        });
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = recentRow(page, vchNo);
        const [printed] = await Promise.all([
          page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
        await printed.waitForLoadState();
        const html = await printed.content();
        await ctx.shot(printed, 'fine-jv-bill');
        await printed.close();
        for (const text of [
          `Gold ${BOOK_NAME}`,
          'Party Name',
          'Cr Fine',
          'Dr Fine',
          '7.125',
          'BILL LINE NOTE',
          FROM.name,
          TO.name,
          'For : ',
          'Party signature.',
          '>signature.<',
          'ORIGINAL',
          'Vch Date',
          'Vch No',
        ])
          assert(html.includes(text), `FineJvBill shows ${text}`);
        // CR_FINE and DR_FINE hide a zero (suppressIfZero, rpt_formats.json; U471): the other side of each row is blank.
        assert.equal(
          html.split('<td class="r"></td>').length - 1,
          2,
          'one blank side per printed row',
        );
        assert(!html.includes('>0.000<'), 'no zero side');
        for (const absent of ['Total', 'Authorised Signatory', 'Bank Details'])
          assert(!html.includes(absent), `FineJvBill has no ${absent}`);
        // B135 moved ContraBill into the same module (contraVoucher.ts); a Fine JV keeps FineJvBill's fine columns
        // and never prints ContraBill's money columns.
        for (const absent of ['Cr Amount', 'Dr Amount'])
          assert(!html.includes(absent), `FineJvBill has no ${absent}`);
        return {
          observation: `Fine JV ${vchNo} printed as Gold ${BOOK_NAME} with its description and signatures`,
          expected:
            'the FineJvBill title, columns, It Desc line and footer, with no total or bank block',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_CONTRA Save is the desktop &Save mnemonic; N163 marks Fine JV Save with data-save-mnemonic.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, twoRows({ fine: '9.75' }));
        const [response] = await Promise.all([
          page.waitForResponse((response) => isApi(response, 'POST', '/fine-jv')),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const after = await countRows(ctx);
        assert.equal(after.source - before.source, 2);
        return {
          observation: 'Alt+S posted the two Fine JV source rows',
          expected: 'desktop Save mnemonic creates one paired transfer',
          database: { before, after },
          downstream: { createdRows: 2 },
        };
      },
    ),
    C(
      'keyboard.voucher-number-enter-opens',
      'T17',
      'read-only',
      'TR_CONTRA tVchNo_KeyDown (N172): Enter in Vch No opens the typed voucher, as on Contra Entry.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '1.125' }));
        await openFineJv(page);
        const box = label(page, 'Vch No');
        await fillVoucherNo(page, vchNo, 'Vch No');
        await box.press('Enter');
        await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        const grid = await gridValues(page);
        assert.deepEqual(
          grid.map((row) => row.fine),
          ['1.125', '1.125'],
        );
        return {
          observation: `Enter on ${vchNo} opened it with ${JSON.stringify(grid)}`,
          expected: 'the typed voucher opens for update',
        };
      },
    ),
    ...screenCases,
    C(
      'downstream-report',
      'T18',
      'mutation',
      'WP-35 cases.md D8; TR_CONTRA.cs:2787-2788, :2886-2889; cell leave rounds to three decimals (:1689-1692).',
      async (ctx) => {
        const { page } = await ctx.session();
        const no = await create(page, twoRows({ toDesc: 'BILL LINE NOTE' }));
        const reports = [];
        for (const party of [TO, FROM]) {
          await page.goto('/reports/account-ledger');
          // The screen fills the Account Summary itself on open (G203): wait for it, so the response taken below is the
          // detail's and not that first one.
          await page.getByTestId('ledger-summary-grid').waitFor();
          await page.locator('#al-view').selectOption('detail');
          await page.getByLabel('Account', { exact: true }).fill(party.code);
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/reports/account-ledger',
            ),
            page.getByRole('button', { name: 'Run', exact: true }).click(),
          ]);
          assert.equal(response.status(), 200);
          const data = await response.json();
          const entries = data.rows.filter((r) => r.vchNo === no && r.book === BOOK);
          assert.equal(entries.length, 1);
          assert.equal(entries[0].drGold, party === FROM ? 12.346 : 0);
          assert.equal(entries[0].crGold, party === TO ? 12.346 : 0);
          // The shared CI database holds other books' vouchers with the same number: pin the FINE JV row and
          // wait for its rendered weight rather than reading the first match once. The voucher is found by its own
          // cell (see recentRow): the row text runs number and date together, so voucher 00002 dated 01/12/2026 reads
          // "0000201/12/2026" and matched voucher 00020.
          const row = page
            .locator('table.grid tbody tr')
            .filter({ has: page.getByRole('cell', { name: no, exact: true }) })
            .filter({ hasText: 'FINE JV' })
            .filter({ hasText: '12.346' });
          await row.first().waitFor();
          assert.match(await row.first().innerText(), /12\.346/);
          reports.push({ account: party.code, data });
        }
        const legs = await ledgerRows(ctx, no);
        assert.deepEqual(
          legs.map((r) => [r.ac, r.sign, r.fine]).sort(),
          [
            [FROM.code, '-', 12.346],
            [TO.code, '+', 12.346],
          ].sort(),
        );
        // The frozen drill-down assertion remains executable even if the report has not wired it yet.
        await page
          .locator('table.grid tbody tr')
          .filter({ has: page.getByRole('cell', { name: no, exact: true }) })
          .filter({ hasText: 'FINE JV' })
          .first()
          .dblclick();
        await page.waitForURL(/\/txn\/fine-jv/);
        await page.getByRole('button', { name: `Update #${no}`, exact: true }).waitFor();
        assert.equal(await label(page, 'Fine row 2').inputValue(), '12.346');
        return {
          observation: 'Fine movement and voucher drill-down checked',
          expected: { dr: 12.346, cr: 12.346 },
          database: legs,
          downstream: reports,
        };
      },
    ),
    C(
      'drilldown.clicked-book',
      'T18',
      'read-only',
      'RP_LEDR.cs:10624-10644 installs the clicked row CO_BOOK; :10788-10793 opens TR_CONTRA for a FINE JV row.',
      async (ctx) => {
        const { page } = await ctx.session();
        const SECOND = 'FJ2';
        const cleanBook = async () => {
          for (const table of [
            'CONTRA_DATA',
            'AC_DATA',
            'ROJ_MEL_DATA',
            'REMARK_DATA',
            'TEMP_BOOK_DATA',
          ])
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
              ctx.tenantId,
              SECOND,
            );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
            ctx.tenantId,
            SECOND,
          );
        };
        await cleanBook();
        try {
          // A second active FINE JV book; BookSelect prefers FJV, so only the query string can select this one.
          const columns = (
            await ctx.rows(
              `SELECT column_name c FROM information_schema.columns WHERE table_schema='public' AND table_name='BOOK_DATA' AND column_name<>'row_id' AND $1::text IS NOT NULL ORDER BY ordinal_position`,
            )
          ).map((r) => `"${r.c}"`);
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "BOOK_DATA" (${columns.join(',')}) SELECT ${columns
              .map((c) =>
                c === '"CO_BOOK"' ? `'${SECOND}'` : c === '"BOOK_NAME"' ? `'Fine JV Two'` : c,
              )
              .join(',')} FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' LIMIT 1`,
            ctx.tenantId,
          );
          await openFineJv(page);
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          await book.selectOption(SECOND);
          await fillGrid(page, twoRows({ fine: '4.5' }));
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const no = String((await response.json()).vchNo).padStart(5, '0');
          await page.goto(`/txn/fine-jv?vch=${no}&book=${SECOND}`);
          await page.getByRole('button', { name: `Update #${no}`, exact: true }).waitFor();
          assert.equal(await book.inputValue(), SECOND, 'the clicked book is installed');
          assert.equal(await label(page, 'Fine row 2').inputValue(), '4.500');
          return {
            observation: `?book=${SECOND} opens voucher ${no} of that book`,
            expected: { book: SECOND, voucher: no },
          };
        } finally {
          await cleanBook();
        }
      },
    ),
    C(
      'reopen.row-one-sum-cr-and-dr-fine',
      'T08',
      'mutation',
      'TR_CONTRA.cs:2467 groups the LDR_TYPE 1 records of row 1 and :2500-2513 shows Sum CrFine and Sum DrFine in its two fine columns; a row 1 paired with rows on both sides shows both. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // The reviewed legacy voucher `fineJvBothSides` (catalogue.mjs LEGACY_VOUCHERS says why the screen cannot key it):
        // row 1 (net DR 60) against CR 100 and DR 40, whose mirrors are Dr 100 (of the CR row) and Cr 40 (of the DR row).
        // From here on the case only reopens, looks, edits and saves, on the screen.
        const vchNo = await seedLegacyVoucher(page, 'fineJvBothSides');
        await openFineJv(page);
        await load(page, vchNo);
        // Row 1's two sums are read-only boxes the cursor stops in (U108), so the value is the box's.
        const cell = (name) => page.locator(`[data-cell="${name}"] input`).inputValue();
        assert.equal((await cell('cr-1')).trim(), '40.000', 'row 1 Sum CrFine');
        assert.equal((await cell('dr-1')).trim(), '100.000', 'row 1 Sum DrFine');
        assert.equal(await label(page, 'CrFine total').innerText(), '100.000');
        assert.equal(await label(page, 'DrFine total').innerText(), '100.000');
        // Row 1 follows the other rows: lowering the DR row to 10 shows Cr 10 and Dr 100, and a save keeps it balanced.
        await label(page, 'Fine row 3').fill('10.000');
        assert.equal((await cell('cr-1')).trim(), '10.000');
        assert.equal((await cell('dr-1')).trim(), '100.000');
        const updated = await save(page, 'PUT');
        assert.equal(updated.status(), 200, await updated.text());
        const sums = (
          await ctx.rows(
            `SELECT coalesce(sum("CR_FINE"),0)::float cr, coalesce(sum("DR_FINE"),0)::float dr FROM "CONTRA_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "LDR_TYPE"='1'`,
            vchNo,
          )
        )[0];
        assert.deepEqual([sums.cr, sums.dr], [10, 100]);
        await openFineJv(page);
        await load(page, vchNo);
        assert.equal((await cell('cr-1')).trim(), '10.000');
        assert.equal((await cell('dr-1')).trim(), '100.000');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
        return {
          observation: `voucher ${vchNo}: row 1 shows Cr 40 / Dr 100, then Cr 10 / Dr 100 after the edit`,
          expected: 'Sum CrFine and Sum DrFine of the mirror records',
          database: { mirrorSums: sums },
          downstream: { rowOneAfterEdit: [await cell('cr-1'), await cell('dr-1')] },
        };
      },
    ),
    C(
      'balance.fine-label-before-voucher-time',
      'T04',
      'read-only',
      'DC_Main.MsAcBal (DC_Main.cs:1463) fills LOpAmt for a FINE JV book with the gold or silver fine before the voucher time (TR_CONTRA.cs:1975-2025): "<n> : Cr Fine" / "<n> : Dr Fine". At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const read = async () => {
          await page.waitForTimeout(600);
          const text = (await page.locator('[aria-label="Account balance"]').innerText()).trim();
          if (text === ': Fine') return 0;
          const m = /^(\d+\.\d{3}) : (Cr|Dr) Fine$/.exec(text);
          assert.ok(m, `label text ${text}`);
          return (m[2] === 'Cr' ? 1 : -1) * Number(m[1]);
        };
        await openFineJv(page);
        await pickAccount(page, 1, FROM.code);
        const before = await read();
        const vchNo = await create(page, twoRows({ fine: '5.5' }));
        await page.waitForTimeout(1200);
        await openFineJv(page);
        await pickAccount(page, 1, FROM.code);
        const after = await read();
        assert.equal(
          Math.round((after - before) * 1000) / 1000,
          -5.5,
          `before ${before} after ${after}`,
        );
        await openFineJv(page);
        await load(page, vchNo);
        // A voucher just shown has the money balance of row 1 (:2478-2491; FJV-018); Enter in AcCode gives its fine.
        await page.waitForTimeout(600);
        assert.match(
          await page.locator('[aria-label="Account balance"]').innerText(),
          /: (Cr |Dr )?Amt$/,
        );
        await label(page, 'AcCode row 1').focus();
        await page.keyboard.press('Enter');
        assert.equal(await read(), before, 'balance before the saved voucher time');
        return {
          observation: `FROM gold fine ${before} before, ${after} after, ${before} on reopening ${vchNo}`,
          expected: 'fine opening before the voucher time, Cr minus Dr',
        };
      },
    ),
    C(
      'create.unknown-employee-stored',
      'T02',
      'mutation',
      'TR_CONTRA.cs:2803: every row of a Fine Jv carries the employee code as typed; the Employee box is not checked against the master at the save',
      async (ctx) => {
        const { page } = await ctx.session();
        await openFineJv(page);
        // No employee has this code. Tab leaves the box; Enter would open the employee help.
        const box = page.getByLabel('Employee', { exact: true });
        await box.fill('ZZ9');
        await box.press('Tab');
        await fillGrid(page, twoRows({ fine: '2' }));
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await ctx.rows(
          `SELECT btrim("EMP_CODE") emp FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(
          rows.map((r) => r.emp),
          ['ZZ9', 'ZZ9'],
        );
        return {
          observation: `voucher ${vchNo} saved with employee ZZ9 on both rows`,
          expected: 'the code as typed',
          database: { rows },
          downstream: { rows: rows.length },
        };
      },
    ),
    C(
      'edit.re-trfr-flag',
      'T09',
      'mutation',
      'TR_CONTRA.cs:2454-2457 (DATA_TRFR or RE_TRFR Y on reopen counts as transferred) and :2806-2812 (save writes DATA_TRFR N and RE_TRFR Y for it, N otherwise)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const flags = async (vchNo) =>
          (
            await ctx.rows(
              `SELECT coalesce("DATA_TRFR",'') d, coalesce("RE_TRFR",'') r FROM "CONTRA_DATA"
                WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
              vchNo,
            )
          ).map((r) => `${r.d}/${r.r}`);
        const vchNo = await create(page, twoRows({ fine: '3' }));
        assert.deepEqual(await flags(vchNo), ['N/N', 'N/N']);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CONTRA_DATA" SET "DATA_TRFR"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
        );
        await openFineJv(page);
        await load(page, vchNo);
        const updated = await save(page, 'PUT');
        assert.equal(updated.status(), 200, await updated.text());
        assert.deepEqual(await flags(vchNo), ['N/Y', 'N/Y']);
        return {
          observation: `voucher ${vchNo}: flags ${(await flags(vchNo)).join(', ')}`,
          expected: 'N/Y on every row',
          database: { flags: await flags(vchNo) },
          downstream: {
            legs: (
              await ctx.rows(
                `SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
                vchNo,
              )
            )[0].n,
          },
        };
      },
    ),
    ...headerCases,
    ...desktopCases,
  ],
};
