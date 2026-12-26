import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import { seedLegacyVoucher } from '../fixtures/legacyVouchers.mjs';
import {
  BOOK,
  BOOK_NAME,
  FROM,
  TO,
  todayLocal,
  as,
  C,
  label,
  openFineJv,
  pickByKeyboard,
  fillGrid,
  twoRows,
  save,
  create,
  focusedName,
  enterTo,
  load,
  gridValues,
  sourceRows,
} from './fineJvShared.mjs';
import { printFromMenu, printMenu } from './printMenu.mjs';

export const screenCases = [
  C(
    'keyboard.item-type-enters-grid-and-fine-cells-walk',
    'T17',
    'read-only',
    "TR_CONTRA.cs:3419-3429: Enter on Item Type enters grid row 1; :1625-1631 only row 1's Cr/Dr is editable; :2032-2068 Enter walks CrFine then DrFine through the read-only counterpart cell and, after the last row's DrFine, adds the next account row at its AcCode; :2033 and :2040 a zero fine keeps the cursor. At 1366x768.",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openFineJv(page);
      // Date -> Item Type is the shared Enter; Item Type -> Cr/Dr of row 1 is TR_CONTRA's cboItemTyp_KeyDown.
      await label(page, 'Vch Date').focus();
      await enterTo(page, 'fine-jv-metal');
      await enterTo(page, 'Cr/Dr row 1');
      assert.equal(
        await label(page, 'Cr/Dr row 1').isEnabled(),
        true,
        'row 1 side is the operator',
      );
      assert.equal(await label(page, 'Cr/Dr row 2').count(), 0, 'the form opens with one row');
      // Row 1 (DR): side, account, name, description, then CrFine (read-only, traversed) and DrFine (its own cell).
      await enterTo(page, 'AcCode row 1');
      await pickByKeyboard(page, 1, FROM.code);
      // U264: Ac Name is a stop (Col + 1, TR_CONTRA.cs:2070-2075), filled by the pick (:1974).
      await enterTo(page, 'Ac Name row 1');
      assert.equal(await label(page, 'Ac Name row 1').inputValue(), FROM.name);
      await enterTo(page, 'It Desc row 1');
      await enterTo(page, 'CrFine row 1');
      assert.equal(await label(page, 'CrFine row 1').isEditable(), false);
      await enterTo(page, 'Fine row 1');
      await page.keyboard.press('Enter');
      assert.equal(await focusedName(page), 'Fine row 1', 'a zero fine keeps the cursor');
      await page.keyboard.type('5.125');
      // DrFine of a row that is not the last goes on to the next row's AcCode, past the read-only Cr/Dr (TR_CONTRA.cs:2061-2067; U243).
      await enterTo(page, 'AcCode row 2');
      await pickByKeyboard(page, 2, TO.code);
      await enterTo(page, 'Ac Name row 2');
      await enterTo(page, 'It Desc row 2');
      await enterTo(page, 'Fine row 2');
      await page.keyboard.press('Enter');
      assert.equal(await focusedName(page), 'Fine row 2', 'a zero CrFine keeps the cursor');
      await page.keyboard.type('5.125');
      // CrFine is this CR row's own cell, so DrFine is the counterpart; leaving it adds the next account row.
      await enterTo(page, 'DrFine row 2');
      assert.equal(await label(page, 'DrFine row 2').isEditable(), false);
      assert.equal(await label(page, 'Cr/Dr row 3').count(), 0);
      await enterTo(page, 'AcCode row 3');
      assert.equal(
        await label(page, 'Cr/Dr row 3').inputValue(),
        'CR',
        'the new row takes the other side',
      );
      assert.equal(await label(page, 'Cr/Dr row 3').isEditable(), false);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
      await ctx.shot(page, 'keyboard');
      return {
        observation:
          'Item Type -> Cr/Dr row 1 -> AcCode -> Ac Name -> It Desc -> CrFine (read-only) -> Fine; zero stays; DrFine -> next row; the last DrFine appended row 3 at AcCode',
        expected: 'the desktop Enter chain of TR_CONTRA in FINE JV mode',
      };
    },
  ),
  C(
    'print.after-save',
    'T16',
    'output',
    'G101, TR_CONTRA.cs:2897-2903: after every save the form is cleared and BtnPrint_Click runs, the same form that prints a Contra; :3021, :3061-3069 FINE JV prints FineJvBill. It opens the Print Menu (:3005; U350), for a new voucher and for an edit. At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const vchNo = await create(
        page,
        twoRows({ fine: '6.125', fromDesc: 'G101 FROM LINE', toDesc: 'G101 TO LINE' }),
        { metal: 'G', keepMenu: true },
      );
      const frame = page.locator('iframe[title="Fine Jv voucher print"]');
      await printMenu(page).waitFor();
      assert.equal(await frame.count(), 0, 'nothing prints before the menu');
      await printFromMenu(page);
      await frame.waitFor();
      const printed = await frame.getAttribute('srcdoc');
      for (const text of [
        `Gold ${BOOK_NAME}`,
        vchNo,
        '6.125',
        'G101 FROM LINE',
        'G101 TO LINE',
        FROM.name,
        TO.name,
      ])
        assert.ok(printed.includes(text), `the print after the save shows ${text}`);
      assert.equal(await page.getByText('You Have No Print Rights.....').count(), 0);

      // An edit prints again, with what was saved.
      await load(page, vchNo);
      assert.equal(await frame.count(), 0, 'reopening a voucher does not print it');
      await label(page, 'It Desc row 2').fill('G101 EDITED LINE');
      const updated = await save(page, 'PUT', { keepMenu: true });
      assert.equal(updated.status(), 200, await updated.text());
      await printFromMenu(page);
      await page.waitForFunction(
        (title) =>
          document
            .querySelector(`iframe[title="${title}"]`)
            ?.getAttribute('srcdoc')
            ?.includes('G101 EDITED LINE'),
        'Fine Jv voucher print',
      );
      const rows = await ctx.rows(
        `SELECT count(*)::int n FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      );
      return {
        observation: `voucher ${vchNo}: the save opened the Print Menu, its Print showed FineJvBill (Gold ${BOOK_NAME}, 6.125, both lines, both parties); the edit showed it again with G101 EDITED LINE`,
        expected: 'the voucher print follows every save, as BtnPrint_Click does on the desktop',
        output: Buffer.from(printed),
        database: { contraRows: rows[0].n },
        downstream: { printedAfterEdit: true },
      };
    },
  ),
  C(
    'print.after-save-without-print-right',
    'T11',
    'mutation',
    'G101, TR_CONTRA.cs:2995-3004: BtnPrint_Click refuses a user without the print right with "You Have No Print Rights....." and prints nothing; the save before it stands. The fixture user e2eprint may edit Fine JV (FRM_EDIT Y) but not print it (FRM_PRINT N). At 1366x768.',
    async (ctx) => {
      const viewer = await ctx.session(as(USERS.printViewer.user));
      await viewer.page.setViewportSize({ width: 1366, height: 768 });
      const vchNo = await create(
        viewer.page,
        twoRows({ fine: '1.875', fromDesc: 'G101 NO PRINT' }),
      );
      await viewer.page.getByText('You Have No Print Rights.....', { exact: true }).waitFor();
      assert.equal(
        await viewer.page.locator('iframe[title="Fine Jv voucher print"]').count(),
        0,
        'nothing is shown to print',
      );
      const rows = await ctx.rows(
        `SELECT count(*)::int n FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      );
      assert.ok(rows[0].n > 0, 'the voucher is saved although it was not printed');
      return {
        observation: `voucher ${vchNo} was saved by a user without the print right; the screen said You Have No Print Rights..... and showed no print`,
        expected: 'the desktop refusal after the save, the voucher kept',
        database: { contraRows: rows[0].n },
        downstream: { message: 'You Have No Print Rights.....' },
      };
    },
  ),
  C(
    'keyboard.later-rows-follow-row-one-side',
    'T17',
    'read-only',
    'TR_CONTRA.cs:1530-1545 and :1625-1631: row 1 chooses its side and every later row takes the other, read-only; a CR first row makes the later rows DR and their DrFine the cell that takes the weight.',
    async (ctx) => {
      const { page } = await ctx.session();
      await openFineJv(page);
      // A zero weight keeps the cursor in its cell (TR_CONTRA.cs:2033-2043).
      for (const n of [1, 2]) {
        await label(page, `Fine row ${n}`).fill('1');
        await newRow(page);
      }
      assert.deepEqual(
        (await gridValues(page)).map((row) => row.crdr),
        ['DR', 'CR', 'CR'],
      );
      await label(page, 'Cr/Dr row 1').selectOption('CR');
      assert.deepEqual(
        (await gridValues(page)).map((row) => row.crdr),
        ['CR', 'DR', 'DR'],
      );
      for (const n of [2, 3]) {
        assert.equal(await label(page, `Cr/Dr row ${n}`).isEditable(), false);
        // The weight is typed in the cell of the row's own side: DrFine for a DR row.
        assert.equal(
          await page.locator(`[data-cell="dr-${n}"] input`).getAttribute('aria-label'),
          `Fine row ${n}`,
        );
        assert.equal(await label(page, `CrFine row ${n}`).isEditable(), false);
      }
      return {
        observation:
          'rows DR/CR/CR became CR/DR/DR when row 1 was set to CR; rows 2 and 3 are read-only',
        expected: 'later rows take the other side of row 1 and cannot be edited',
      };
    },
  ),
  C(
    'typing.description-upper-case-without-apostrophe',
    'T17',
    'mutation',
    'TR_CONTRA.cs:2621-2633 (TR_CONTRA_KeyPress): every typed key is upper-cased and key 39, the apostrophe, is swallowed; the text reaches CONTRA_DATA, AC_DATA, ROJ_MEL_DATA and REMARK_DATA. At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openFineJv(page);
      await fillGrid(page, twoRows({ fine: '2.5' }));
      await label(page, 'It Desc row 1').pressSequentially("k2 giver's note");
      await label(page, 'It Desc row 2').pressSequentially("k2 taker's note");
      assert.equal(await label(page, 'It Desc row 1').inputValue(), 'K2 GIVERS NOTE');
      assert.equal(await label(page, 'It Desc row 2').inputValue(), 'K2 TAKERS NOTE');
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const texts = await ctx.rows(
        `SELECT 'CONTRA_DATA' t,coalesce("IT_DESC",'') d FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'AC_DATA',coalesce("IT_DESC",'') FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'ROJ_MEL_DATA',coalesce("IT_DESC",'') FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'REMARK_DATA',coalesce("VCH_REMARK",'') FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           ORDER BY 1,2`,
        vchNo,
      );
      const byTable = {};
      for (const { t, d } of texts) (byTable[t] ??= []).push(d);
      // Each table holds both descriptions (the mirror row carries row 1's), upper case, with no apostrophe.
      assert.deepEqual(byTable, {
        AC_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
        CONTRA_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
        REMARK_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
        ROJ_MEL_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
      });
      await openFineJv(page);
      await load(page, vchNo);
      assert.equal(await label(page, 'It Desc row 1').inputValue(), 'K2 GIVERS NOTE');
      return {
        observation: `voucher ${vchNo}: "k2 giver's note" and "k2 taker's note" were held as K2 GIVERS NOTE and K2 TAKERS NOTE in all four tables`,
        expected: 'upper case, no apostrophe',
        database: { byTable },
        downstream: { reopened: await gridValues(page) },
      };
    },
  ),
  C(
    'list.f1-fine-columns-and-recent-total',
    'T17',
    'read-only',
    'TR_CONTRA.cs:3135-3156: F1 in FINE JV mode lists one line per voucher, account and description with the summed CrFine and DrFine, and Load reopens the voucher; the recent-voucher Total is the weight moved, not 0 (B109). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const vchNo = await create(
        page,
        twoRows({ fine: '5.125', fromDesc: 'FROM LINE', toDesc: 'TO LINE' }),
      );
      await openFineJv(page);
      await label(page, 'Vch No').press('F1');
      await page.locator('[data-f1-list] thead th').first().waitFor();
      const heads = (await page.locator('[data-f1-list] thead th').allInnerTexts()).map((t) =>
        t.trim(),
      );
      assert.deepEqual(heads, [
        'Vch No',
        'Vch Date',
        'Party Name',
        'Vch Desc',
        'User',
        'CrFine',
        'DrFine',
        '',
      ]);
      await page.waitForFunction(() =>
        document.activeElement?.matches('[data-f1-list] button[data-voucher-load]'),
      );
      const mine = page.locator('[data-f1-list] tbody tr').filter({
        has: page.getByRole('cell', { name: vchNo, exact: true }),
      });
      assert.equal(await mine.count(), 2);
      const lines = await mine.evaluateAll((rows) =>
        rows.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.innerText.trim())),
      );
      const date = todayLocal().split('-').reverse().join('/');
      // The receiver (CR_FINE) and the giver (DR_FINE) are separate lines, the account names in alphabetical order.
      assert.deepEqual(lines, [
        [vchNo, date, TO.name, 'TO LINE', USERS.admin.user, '5.125', '0.000', 'Load'],
        [vchNo, date, FROM.name, 'FROM LINE', USERS.admin.user, '0.000', '5.125', 'Load'],
      ]);
      await ctx.shot(page, 'f1');
      // The recent-voucher list shows one line for the voucher and its Total is the weight moved. The F1 table above it
      // has cells of the same voucher number, so the row is read inside the Recent vouchers panel.
      await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
      const panel = page
        .getByRole('button', { name: '▾ Recent vouchers', exact: true })
        .locator('xpath=ancestor::div[contains(@class,"panel")][1]');
      const recent = panel
        .locator('tbody tr')
        .filter({ has: page.getByRole('cell', { name: vchNo, exact: true }) });
      await recent.first().waitFor();
      assert.equal(await recent.count(), 1, 'one recent line per voucher');
      assert.equal((await recent.getByRole('cell').nth(3).innerText()).trim(), '5.125');
      // Load from F1 reopens the voucher for update and closes the list.
      await mine.first().getByRole('button', { name: 'Load', exact: true }).click();
      await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
      assert.equal(await page.locator('[data-f1-list]').count(), 0);
      assert.deepEqual(
        (await gridValues(page)).map((row) => [row.crdr, row.code, row.fine]),
        [
          ['DR', FROM.code, '5.125'],
          ['CR', TO.code, '5.125'],
        ],
      );
      return {
        observation: `voucher ${vchNo}: F1 listed ${JSON.stringify(lines)}; the recent list Total reads 5.125`,
        expected:
          'the desktop help columns with CrFine and DrFine, and a fine total in the recent list',
        downstream: { lines },
      };
    },
  ),
  C(
    'keyboard.reopened-both-sides-keeps-row-one-reachable',
    'T17',
    'mutation',
    'TR_CONTRA.cs:2467, :2500-2517: a reopened voucher puts the sums of the LDR_TYPE 1 records into row 1 (CrFine and DrFine both nonzero when later rows lie on both sides); :3419-3429 Enter on Item Type enters row 1 column 1 whatever the voucher; :1625-1631 Cr/Dr is read-only only below row 1; :2032-2068 Enter walks CrFine then DrFine in every row; :2761 Save writes from grid row 2, so row 1 is never saved as typed',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      // The reviewed legacy voucher `fineJvBothSides` (catalogue.mjs LEGACY_VOUCHERS): row 1 net DR 60 against CR 100 and
      // DR 40, so the mirrors are Cr 40 (of the DR row) and Dr 100 (of the CR row). From here the case works on the screen.
      const vchNo = await seedLegacyVoucher(page, 'fineJvBothSides');
      await openFineJv(page);
      await load(page, vchNo);
      const sums = async () => [
        await label(page, 'CrFine row 1').inputValue(),
        await label(page, 'DrFine row 1').inputValue(),
      ];
      const sideOf = (n) => label(page, `Cr/Dr row ${n}`).inputValue();
      assert.deepEqual(
        [await sideOf(2), await sideOf(3)],
        ['CR', 'DR'],
        'the later rows lie on both sides',
      );

      // Enter on Item Type enters row 1 column 1, which is editable (only rows below row 1 are read-only).
      await label(page, 'Vch Date').focus();
      await enterTo(page, 'fine-jv-metal');
      await enterTo(page, 'Cr/Dr row 1');
      assert.equal(
        await label(page, 'Cr/Dr row 1').isEnabled(),
        true,
        'row 1 side is not disabled',
      );
      assert.equal(await label(page, 'Cr/Dr row 2').isEditable(), false);
      // Row 1 walk: side, account, description, then the two sums, then row 2 (the zero check only holds a cell at zero).
      await enterTo(page, 'AcCode row 1');
      await enterTo(page, 'Ac Name row 1');
      await enterTo(page, 'It Desc row 1');
      await enterTo(page, 'CrFine row 1');
      await enterTo(page, 'DrFine row 1');
      await enterTo(page, 'AcCode row 2');
      // Row 1 shows both sums (:2500-2517). They are derived from the other rows, so they are read-only boxes the
      // cursor stops in.
      assert.deepEqual(await sums(), ['40.000', '100.000'], 'row 1 shows both sums');
      assert.equal(await label(page, 'CrFine row 1').isEditable(), false);
      assert.equal(await label(page, 'DrFine row 1').isEditable(), false);

      // Editing row 1's side changes that cell only: later rows keep the sides they were saved with, the sums and totals
      // stay, and the save writes the same mirrors (the desktop's Save never writes row 1 as typed, :2761).
      await label(page, 'Cr/Dr row 1').selectOption('CR');
      assert.deepEqual(
        [await sideOf(2), await sideOf(3)],
        ['CR', 'DR'],
        'later rows keep their sides',
      );
      assert.deepEqual(await sums(), ['40.000', '100.000']);
      assert.equal(await label(page, 'CrFine total').innerText(), '100.000');
      assert.equal(await label(page, 'DrFine total').innerText(), '100.000');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
      await ctx.shot(page, 'both-sides-keyboard');
      const updated = await save(page, 'PUT');
      assert.equal(updated.status(), 200, await updated.text());
      const mirrors = (
        await ctx.rows(
          `SELECT coalesce(sum("CR_FINE"),0)::float cr, coalesce(sum("DR_FINE"),0)::float dr,
                  string_agg(DISTINCT "CRDR_TYPE", ',') sides FROM "CONTRA_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "LDR_TYPE"='1'`,
          vchNo,
        )
      )[0];
      assert.deepEqual([mirrors.cr, mirrors.dr, mirrors.sides], [40, 100, 'DR']);
      // Downstream: the saved voucher reopens with the same sums and sides on the screen.
      await openFineJv(page);
      await load(page, vchNo);
      const reopened = {
        sums: await sums(),
        sides: [await sideOf(2), await sideOf(3)],
      };
      assert.deepEqual(reopened, { sums: ['40.000', '100.000'], sides: ['CR', 'DR'] });
      return {
        observation: `voucher ${vchNo}: Item Type -> Cr/Dr row 1 -> AcCode -> It Desc -> CrFine 40.000 -> DrFine 100.000 -> Cr/Dr row 2; flipping row 1 to CR left rows 2-3 as CR/DR, the sums and the totals; the save kept the mirrors at Cr 40, Dr 100 on the DR side`,
        expected:
          'the desktop Enter chain through a reopened row 1, and a save that does not rewrite row 1 from the cell',
        database: { mirrors },
        downstream: { reopened },
      };
    },
  ),
  C(
    'u264.ac-name-stop-and-saved-name',
    'T17',
    'mutation',
    'U264: Ac Name is a cell of the TR_CONTRA grid: Enter from AcCode stops on it (Col + 1, TR_CONTRA.cs:2070-2075), the pick fills it (:1974) and the operator may type over it; Save writes the cell to CONTRA_DATA.AC_NAME (:2783 for the row, :2835 mSG[1, 3] on the mirror) and Ac_Rojmel copies it to ROJ_MEL_DATA.AC_NAME (Ac_Rojmel.cs:342-344). At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await openFineJv(page);
      await label(page, 'Vch Date').focus();
      await enterTo(page, 'fine-jv-metal');
      await enterTo(page, 'Cr/Dr row 1');
      await enterTo(page, 'AcCode row 1');
      await pickByKeyboard(page, 1, FROM.code);
      await enterTo(page, 'Ac Name row 1');
      assert.equal(
        await label(page, 'Ac Name row 1').inputValue(),
        FROM.name,
        'the pick fills the name',
      );
      // Typed over: capitals without apostrophes, as every key on the form (TR_CONTRA_KeyPress, :2621-2633).
      await label(page, 'Ac Name row 1').fill("ramesh's karigar");
      assert.equal(await label(page, 'Ac Name row 1').inputValue(), 'RAMESHS KARIGAR');
      await enterTo(page, 'It Desc row 1');
      await enterTo(page, 'CrFine row 1');
      await enterTo(page, 'Fine row 1');
      await page.keyboard.type('2.5');
      await enterTo(page, 'AcCode row 2');
      await pickByKeyboard(page, 2, TO.code);
      await enterTo(page, 'Ac Name row 2');
      await enterTo(page, 'It Desc row 2');
      await enterTo(page, 'Fine row 2');
      await page.keyboard.type('2.5');
      await ctx.shot(page, 'name-typed');
      const response = await save(page);
      assert.equal(response.status(), 201, await response.text());
      const vchNo = String((await response.json()).vchNo).padStart(5, '0');
      const source = await sourceRows(ctx, vchNo);
      const names = source.map((r) => [r.sr, r.ac, r.name]);
      assert.deepEqual(names, [
        [1, TO.code, TO.name],
        [2, FROM.code, 'RAMESHS KARIGAR'],
      ]);
      const rojmel = await ctx.rows(
        `SELECT "AC_CODE" ac, coalesce("AC_NAME",'') name FROM "ROJ_MEL_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "AC_CODE"`,
        BOOK,
        vchNo,
      );
      assert.deepEqual(
        rojmel.map((r) => [r.ac, r.name]).sort(),
        [
          [FROM.code, 'RAMESHS KARIGAR'],
          [TO.code, TO.name],
        ].sort(),
      );
      return {
        observation: `AcCode > Ac Name > It Desc; voucher ${vchNo} CONTRA_DATA ${JSON.stringify(names)}`,
        expected:
          'the typed name in CONTRA_DATA.AC_NAME and ROJ_MEL_DATA.AC_NAME of row 1, the master name of row 2',
        database: { source: names, rojmel },
        downstream: { rojmel },
      };
    },
  ),
];
