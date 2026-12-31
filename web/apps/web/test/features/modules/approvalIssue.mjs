import { openByHeading, settingsClerkReadCase } from './settingsClerkRead.mjs';
import { closePrintMenu } from './printMenu.mjs';
import { newRow, removeRow } from './gridRows.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { issueRowCases } from './tagFormRows.mjs';
import assert from 'node:assert/strict';
import { approvalIssueC5Cases } from './tagScreensC5.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { issueFormCases } from './approvalFormKeys.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import {
  APPROVAL_IMPORT_PROMPT,
  DAY,
  EMPLOYEE,
  ISSUE_BOOK,
  YEAR,
  billApprovalInSales,
  deleteSaleInScreen,
  RETURN_BOOK,
  TENANT,
  approvalRows,
  approvalStock,
  approvalWriteCounts,
  as,
  createIssue,
  createReturn,
  fillDate,
  fillIssue,
  isApi,
  karigarRows,
  label,
  openApproval,
  pick,
  assertPrintedLine,
  reopenApproval,
  saveApproval,
  seedApprovalStone,
  seedApprovalTag,
  seedRatedApprovalTag,
  waitForTagRate,
  tagState,
  withRemarkFault,
} from './approvalHelpers.mjs';

/**
 * ExtraTran → Approval Isu. Authority: MDI_FORM.cs:8300-8305; TR_APR_ISU.cs:5788-5981, (WP-S5: shared bar and Vch Date cases run in voucher-shell.)
 * 6015-6431,6608-6772; Ac_Stock.cs:60-72,887-890; AprBill.spec.json.
 */
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `approval-issue.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});
const notApplicable = (id, group, source, reason) => ({
  ...C(`${id}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

export const approvalIssue = {
  feature: 'approval-issue',
  title: 'ExtraTran → Approval Isu (TR_APR_ISU, APR ISU)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/tour/page.tsx',
    'web/apps/web/components/ApprovalVoucherForm.tsx',
    'web/apps/web/components/ApprovalGrid.tsx',
    'web/apps/web/lib/approvalStones.ts',
    'web/apps/web/lib/approvalGridColumns.ts',
    'web/apps/api/src/modules/tour/approvalVoucher.ts',
    'web/apps/api/src/modules/tour/approvalEntry.ts',
    'web/apps/api/src/modules/tour/approvalRows.ts',
    'web/apps/api/src/modules/tour/approvalTypes.ts',
    'web/apps/api/src/modules/tour/approvalBill.ts',
    'web/apps/api/src/modules/tour/approvalTagRate.ts',
    'web/apps/api/src/routes/approval.ts',
    'web/apps/web/test/features/modules/approvalIssue.mjs',
    'web/apps/web/test/features/modules/tagFormRows.mjs',
    'web/apps/web/test/features/modules/approvalFormKeys.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; cases seed live BAR_DETL tags' },
  cases: [
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Approval Issue' },
      ...{ open: openByHeading('/txn/tour', 'Approval Issue'), grant: ['Sales', 'Approval Isu'] },
    }),
    ...approvalIssueC5Cases({ C, openApproval, fillIssue, saveApproval, seedApprovalTag }),
    ...issueFormCases(C),
    ...issueRowCases(C),
    blankEnterHelpCase(C, {
      source: 'TR_APR_ISU.cs:7355, :7467',
      boxes: [
        ['/txn/tour', 'Party Code', 'label'],
        ['/txn/tour', 'Employee Code', 'label'],
      ],
    }),
    C(
      'entry.desktop-book',
      'T01',
      'read-only',
      "MDI_FORM.cs:8300-8305 calls CurBookHelp('APR ISU'); CLEAR_DATA TR_APR_ISU.cs:5697-5786 starts a new voucher.",
      async (ctx) => {
        const { page, book } = await openApproval(ctx);
        const values = await book
          .locator('option')
          .evaluateAll((o) => o.map((x) => x.getAttribute('value')).filter(Boolean));
        assert.deepEqual(values, [ISSUE_BOOK]);
        // CLEAR_DATA puts today in the masked dd/MM/yyyy date box (TR_APR_ISU.cs:5697-5786).
        assert.match(await label(page, 'Vch Date').inputValue(), /^\d{2}\/\d{2}\/\d{4}$/);
        await ctx.shot(page, 'entry');
        return { observation: `book ${values.join(',')}`, expected: ISSUE_BOOK };
      },
    ),
    C(
      'book.family-guard',
      'T02',
      'refusal',
      "MDI_FORM.cs:8301 limits this menu to MAIN_BOOK 'APR ISU'.",
      async (ctx) => {
        const { page } = await openApproval(ctx);
        const answer = await page.evaluate(
          async ({ day, returnBook }) => {
            const response = await fetch('/api/tour/issue', {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                coBook: returnBook,
                vchDate: day,
                partyAc: 'E2ELOC',
                lines: [{ itCode: 'GLD22', pcs: 1 }],
              }),
            });
            return { status: response.status, text: await response.text() };
          },
          { day: DAY, returnBook: RETURN_BOOK },
        );
        assert.equal(answer.status, 400);
        assert.match(answer.text, /MAIN_BOOK='APR ISU'/);
        return {
          observation: `wrong family answered ${answer.status}: ${answer.text}`,
          expected: "400 MAIN_BOOK='APR ISU'",
          database: {},
        };
      },
    ),
    C(
      'formula.fine',
      'T03',
      'read-only',
      'TR_APR_ISU CommPassTotal and Ac_Stock.cs:68 copy ITM_FINE; 10.000 × 91.6 / 100 = 9.160.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIF');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag);
        await page.getByText(/Fine 9\.16(?:0)? g/).waitFor();
        return { observation: '10.000 × 91.6% displayed as 9.16 g', expected: 9.16 };
      },
    ),
    C(
      'formula.net-discount-rounding',
      'T03',
      'mutation',
      'TR_APR_ISU.cs:3936-3942 derives LDiscAmt from labour × LDisc% and formats NetAmt as 0.0; :6218-6225 saves both.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIA');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, 'amount rounding');
        const itemGrid = page.locator('table.grid').first();
        await itemGrid.getByLabel('ItAmt line 1', { exact: true }).fill('100.04');
        await itemGrid.getByLabel('LbrAmt line 1', { exact: true }).fill('20.05');
        await itemGrid.getByLabel('OthAmt line 1', { exact: true }).fill('0.02');
        await itemGrid.getByLabel('LDisc% line 1', { exact: true }).fill('10');
        assert.equal(
          await itemGrid.getByLabel('LDiscAmt line 1', { exact: true }).inputValue(),
          '2.01',
        );
        assert.equal(
          await itemGrid.getByLabel('NetAmt line 1', { exact: true }).inputValue(),
          '118.1',
        );
        const response = await saveApproval(page);
        assert.equal(response.status(), 201, await response.text());
        const result = await response.json();
        const rows = await ctx.rows(
          `SELECT "DISC_AMT"::float8 discount,"NET_AMT"::float8 net FROM "APR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          result.voucherNo,
        );
        assert.deepEqual(rows, [{ discount: 2.01, net: 118.1 }]);
        return {
          observation: 'LDiscAmt 2.01 and NetAmt 118.1 shown and saved',
          expected: { discount: 2.01, net: 118.1 },
          database: { rows },
          downstream: await tagState(ctx, tag.tag),
        };
      },
    ),
    C(
      'b249.tag-rate-from-rate-master',
      'T03',
      'mutation',
      "B249 (final QA Q2-03): TR_APR_ISU.cs:5073-5111 prices a tag with no MRP from RATE_MAST: GR_RATE of the item's group on the voucher date / 10 for a fresh row (70420 → 7042.00) when the login loaded a rate view; CommPassTotal then works ItAmt = Math.Round(5 x 7042) = 35,210 and NetAmt 35,210 + labour 500 = 35,710; APR_DETL saves them and the return imports them (:7599-7774).",
      async (ctx) => {
        const rated = await seedRatedApprovalTag(ctx, 'AIR', businessToday());
        const { tag } = rated;
        try {
          const { page } = await openApproval(ctx);
          await page.setViewportSize({ width: 1366, height: 768 });
          await fillIssue(page, tag, 'rate master');
          await waitForTagRate(page, '7042');
          const itemGrid = page.locator('table.grid').first();
          const cell = (name) => itemGrid.getByLabel(`${name} line 1`, { exact: true });
          const shown = {
            rate: await cell('ItRate').inputValue(),
            amount: await cell('ItAmt').inputValue(),
            labour: await cell('LbrAmt').inputValue(),
            net: await cell('NetAmt').inputValue(),
          };
          assert.deepEqual(shown, {
            rate: '7042',
            amount: '35210.00',
            labour: '500.00',
            net: '35710',
          });
          await ctx.shot(page, 'b249-tag-rate');
          const response = await saveApproval(page);
          assert.equal(response.status(), 201, await response.text());
          const result = await response.json();
          const rows = await ctx.rows(
            `SELECT "ITM_RATE"::float8 rate,"ITM_AMT"::float8 amount,"LBR_AMT"::float8 labour,"NET_AMT"::float8 net
               FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
            result.voucherNo,
          );
          assert.deepEqual(rows, [{ rate: 7042, amount: 35210, labour: 500, net: 35710 }]);
          // Approval Rtn's Isu No import brings the saved rate and amounts (TR_APR_ISU.cs:7599-7774).
          const source = await page.request.get(
            `/api/tour/return/source?coBook=${RETURN_BOOK}&isuBook=${ISSUE_BOOK}&isuNo=${Number(result.voucherNo)}`,
          );
          assert.equal(source.status(), 200, await source.text());
          const imported = (await source.json()).lines.map((line) => ({
            rate: line.rate,
            amount: line.amount,
            net: line.netAmount,
          }));
          assert.deepEqual(imported, [{ rate: 7042, amount: 35210, net: 35710 }]);
          return {
            observation: `tag ${tag}: ItRate ${shown.rate}, ItAmt ${shown.amount}, NetAmt ${shown.net}; APR_DETL ${JSON.stringify(rows[0])}`,
            expected: { rate: 7042, amount: 35210, net: 35710 },
            database: { rows },
            downstream: { imported, tag: await tagState(ctx, tag) },
          };
        } finally {
          await rated.cleanup();
        }
      },
    ),
    C(
      'tag.typed-before-the-rate-answer',
      'T03',
      'mutation',
      "TR_APR_ISU.cs:5073-5111, :5172-5194: the desktop has the tag's rate and the party's stone rates before the operator can type, so what is typed before a late answer stands. Stone 1 with a typed weight .3 takes the party's 410: .3 x 410 = 123; stone 2 keeps its typed rate 600: .25 x 600 = 150; ItRate keeps the typed 6500, not the rate master's 7042.",
      async (ctx) => {
        const rated = await seedRatedApprovalTag(ctx, 'AIT', businessToday());
        const party = [TENANT, PARTIES.local.code, 'DIAE1'];
        try {
          await seedApprovalStone(ctx, rated);
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
               "TAG_NO","VCH_SRNO","IT_CODE","IT_TYPE","IT_PCS","IT_GWT","IT_RATE_TYPE","IT_RATE","IT_AMT","IT_NET_AMT")
             SELECT tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO"+1,"VCH_DATE",
                    "TAG_NO","VCH_SRNO","IT_CODE","IT_TYPE",1,.25,'W',5000,1250,1250
               FROM "BAR_IDTL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
            TENANT,
            rated.tag,
          );
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_RATE") VALUES ($1,'01','01',$2,$3,410)`,
            ...party,
          );
          const { page } = await openApproval(ctx);
          await page.setViewportSize({ width: 1366, height: 768 });
          let release;
          const typed = new Promise((resolve) => (release = resolve));
          await page.route('**/api/tour/tag-rate?*', async (route) => {
            await typed;
            await route.continue();
          });
          const answered = page.waitForResponse((r) => isApi(r, 'GET', '/tour/tag-rate'));
          await fillIssue(page, rated.tag, 'typed before the answer');
          const type = async (name, value) => {
            await label(page, name).fill(value);
            await label(page, name).press('Tab');
          };
          await type('ItRate line 1', '6500');
          await type('Weight row 1', '0.3');
          await type('Rate row 2', '600');
          release();
          await (await answered).finished();
          const read = async (name) => Number(await label(page, name).inputValue());
          for (let i = 0; i < 50 && (await read('Rate row 1')) !== 410; i++)
            await page.waitForTimeout(100);
          const shown = {};
          for (const name of [
            'Weight row 1',
            'Rate row 1',
            'ItAmt row 1',
            'Weight row 2',
            'Rate row 2',
            'ItAmt row 2',
            'ItRate line 1',
            'OthAmt line 1',
          ])
            shown[name] = await read(name);
          await ctx.shot(page, 'typed-before-the-answer');
          // OthAmt: 123 + 25 labour + 150.
          const expected = {
            'Weight row 1': 0.3,
            'Rate row 1': 410,
            'ItAmt row 1': 123,
            'Weight row 2': 0.25,
            'Rate row 2': 600,
            'ItAmt row 2': 150,
            'ItRate line 1': 6500,
            'OthAmt line 1': 298,
          };
          assert.deepEqual(shown, expected);
          const response = await saveApproval(page);
          assert.equal(response.status(), 201, await response.text());
          const no = String((await response.json()).voucherNo);
          const stones = await ctx.rows(
            `SELECT "IT_GWT"::float8 weight,"IT_RATE"::float8 rate,"IT_AMT"::float8 amount FROM "APR_IDTL"
              WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
            no,
          );
          assert.deepEqual(stones, [
            { weight: 0.3, rate: 410, amount: 123 },
            { weight: 0.25, rate: 600, amount: 150 },
          ]);
          return {
            observation: `issue ${no}: ${JSON.stringify(shown)}`,
            expected,
            database: { stones },
            downstream: await tagState(ctx, rated.tag),
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "TOUCH_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2 AND "AC_IT_CODE"=$3`,
            ...party,
          );
          await rated.cleanup();
        }
      },
    ),
    C(
      'refusal.unknown-stone-item',
      'T04',
      'refusal',
      'TR_APR_ISU.cs:6324-6331 saves coded stone rows selected from ITEM_MAST; an unknown code cannot enter APR_IDTL.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIU');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, 'unknown stone');
        // U285: after the tag the cursor is in TagNo line 2 and the stone grid follows the current row (MSG_RowColChange,
        // TR_APR_ISU.cs:5208-5223), so row 1 is made current again to read or edit its stones.
        await label(page, 'Pcs line 1').focus();
        const before = await ctx.rows(
          `SELECT count(*)::int rows FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
        );
        await label(page, 'ItCode row 1').fill('ZZZ99');
        await label(page, 'ItCode row 1').press('Escape');
        await label(page, 'NetAmt row 1').fill('1');
        const response = await saveApproval(page);
        assert.equal(response.status(), 400, await response.text());
        await page
          .getByRole('alert')
          .filter({ hasText: 'approval stone item not found' })
          .waitFor();
        const after = await ctx.rows(
          `SELECT count(*)::int rows FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
        );
        assert.deepEqual(after, before);
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'N', transfer: 'N', balance: 1 });
        return {
          observation: 'unknown ZZZ99 stone refused with no voucher or tag change',
          expected: '400 approval stone item not found',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.party-required',
      'T04',
      'refusal',
      'TR_APR_ISU.cs:6055-6060: "Please Insert Party and try" after year/lock/employee checks.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIR');
        const { page } = await openApproval(ctx);
        await fillDate(page, DAY);
        const tagInput = label(page, 'TagNo line 1');
        await tagInput.fill(tag.tag);
        await tagInput.locator('xpath=..').getByText(tag.tag, { exact: false }).first().waitFor();
        await tagInput.press('Enter');
        const response = await saveApproval(page);
        assert.equal(response.status(), 400, await response.text());
        await page.getByRole('alert').filter({ hasText: 'Please Insert Party and try' }).waitFor();
        assert.equal((await tagState(ctx, tag.tag)).balance, 1);
        return {
          observation: 'desktop party refusal, tag unchanged',
          expected: 'no write',
          database: { balance: 1 },
        };
      },
    ),
    C(
      'create.desktop-write-set',
      'T05',
      'mutation',
      'TR_APR_ISU.cs:6123-6431 and Ac_Stock.cs:60-72: APR rows, O/- stock and BAR_DETL.APR_ISU=Y; no money ledger.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIC');
        const created = await createIssue(ctx, tag.tag);
        const rows = await approvalRows(ctx, ISSUE_BOOK, created.voucherNo);
        const stock = await approvalStock(ctx, ISSUE_BOOK, created.voucherNo);
        assert.deepEqual(
          rows.map((r) => [r.book, r.type, r.inout, r.tag, r.serial, r.net, r.fine]),
          [['APR ISU', 'TUR', 'O', tag.tag, tag.serial, 10, 9.16]],
        );
        assert.deepEqual(
          stock.map((r) => [r.book, r.type, r.tr, r.sign]),
          [['APR ISU', 'TUR', 'O', '-']],
        );
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        await ctx.shot(created.page, 'created');
        return {
          observation: created.voucherNo,
          expected: 'APR ISU + O/- + pending',
          database: { rows, stock },
          downstream: { balance: 0 },
        };
      },
    ),
    C(
      'entry.tag-stone-hydration',
      'T05',
      'mutation',
      'TR_APR_ISU.cs:5044-5137 copies BAR_DETL and :5153-5202 copies BAR_IDTL on tag pick.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIZ');
        await seedApprovalStone(ctx, tag);
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, 'stone hydration');
        // U285: after the tag the cursor is in TagNo line 2 and the stone grid follows the current row (MSG_RowColChange,
        // TR_APR_ISU.cs:5208-5223), so row 1 is made current again to read or edit its stones.
        await label(page, 'Pcs line 1').focus();
        assert.equal(await label(page, 'ItCode row 1').inputValue(), 'DIAE1');
        assert.equal(await label(page, 'DmCode row 1').inputValue(), 'RD');
        assert.equal(Number(await label(page, 'Weight row 1').inputValue()), 0.25);
        const response = await saveApproval(page);
        assert.equal(response.status(), 201, await response.text());
        const result = await response.json();
        const stones = await ctx.rows(
          `SELECT "IT_CODE" item,"DM_CODE" diamond,"IT_GWT"::float8 weight,"IT_NET_AMT"::float8 net,
                  "ISR_NO"::int stone,"HD_VCH_NO" hidden FROM "APR_IDTL"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          result.voucherNo,
        );
        // The tag's fields without a column on the form are saved with the row (:6158-6240).
        const [kept] = await ctx.rows(
          `SELECT btrim("LOT_NO") lot,btrim("ITM_COLOR") color,btrim("HM_ID2") huid2,btrim("IT_TYPE") type FROM "APR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          result.voucherNo,
        );
        assert.deepEqual(kept, { lot: 'LOT-E2E', color: 'ROSE', huid2: 'HUID2', type: 'G' });
        assert.deepEqual(stones, [
          {
            item: 'DIAE1',
            diamond: 'RD',
            weight: 0.25,
            net: 1275,
            stone: 7,
            hidden: result.voucherNo,
          },
        ]);
        return {
          observation: `${tag.tag} hydrated one stone`,
          expected: 'BAR fields and APR_IDTL persisted',
          database: { stones },
          downstream: await tagState(ctx, tag.tag),
        };
      },
    ),
    C(
      'karigar.tag-less-weight-and-stones',
      'T03',
      'mutation',
      'V17-02: the tag brings its karigar less weight (KR_OTH_WT, NextDm TR_APR_ISU.cs:5121) and KrNwt = GrWt - it (:4071-4078); karigar stone weight stands over it (:7018-7022). Tag 10.5 with .5 (KR_NET_WT not filled) at 11 gives 10.5; with a stone of .48 it gives 10.52. KrFine = KrNwt x (KrTouch + KrWst%) / 100: 10.52 x 92 / 100 = 9.678.',
      async (ctx) => {
        const saved = [];
        for (const stone of [false, true]) {
          const tag = await seedApprovalTag(ctx, 'AIK');
          if (stone) await seedApprovalStone(ctx, tag);
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "BAR_DETL" SET "KR_OTH_WT"=.5,"KR_NET_WT"=0 WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "VCH_SRNO"=$3`,
            TENANT,
            tag.tag,
            tag.serial,
          );
          const { page } = await openApproval(ctx);
          await fillIssue(page, tag.tag, 'karigar weight');
          await label(page, 'GrWt line 1').fill('11');
          await label(page, 'GrWt line 1').press('Tab');
          const response = await saveApproval(page);
          // An issue never asks the part-return question, whatever weight is typed over the tag's.
          assert.equal(response.status(), 201, await response.text());
          assert.equal(await page.getByRole('alertdialog').count(), 0);
          const no = String((await response.json()).voucherNo);
          saved.push(...(await karigarRows(ctx, ISSUE_BOOK, no)));
        }
        assert.deepEqual(saved, [
          [11, 10.5, 10.5],
          [11, 10.52, 9.678],
        ]);
        return {
          observation: `GrWt / KrNwt / KrFine: ${saved.map((row) => row.join(' / ')).join('; ')}`,
          expected: '11 / 10.5 / 10.5; 11 / 10.52 / 9.678',
          database: { saved },
          downstream: { rows: saved.length },
        };
      },
    ),
    C(
      'stones.work-the-row',
      'T03',
      'mutation',
      'TR_APR_ISU.cs:2902-2988: leaving a stone cell works ConWt = Weight x Con%, ItAmt = Rate x Weight, NetAmt = ItAmt + LbrAmt; the row takes LsWt = sum of ConWt, NetWt = GrWt - LsWt, Fine and OthAmt = sum of NetAmt. :6324-6377 saves APR_IDTL and DM_DATA with -. Here .3 x 2 = .6; 5000 x .3 = 1500; 1500 + 25 = 1525; 10.5 - .6 = 9.9.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIW');
        await seedApprovalStone(ctx, tag);
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await fillIssue(page, tag.tag, 'stone work');
        await label(page, 'Pcs line 1').focus();
        const weight = label(page, 'Weight row 1');
        await weight.fill('0.3');
        await weight.press('Tab');
        const read = async (name) => Number(await label(page, name).inputValue());
        const wait = async (name, want) => {
          for (let i = 0; i < 50 && (await read(name)) !== want; i++)
            await page.waitForTimeout(100);
          assert.equal(await read(name), want, name);
        };
        await wait('ItAmt row 1', 1500);
        await wait('NetAmt row 1', 1525);
        await wait('LsWt line 1', 0.6);
        await wait('NetWt line 1', 9.9);
        await wait('OthAmt line 1', 1525);
        // (Net + GhtWt) x (Touch + West%) / 100 (:4008-4067): (9.9 + .25) x (91.6 + 2) / 100 = 9.5004.
        await wait('Fine line 1', 9.5);
        await ctx.shot(page, 'stones-worked');
        const response = await saveApproval(page);
        assert.equal(response.status(), 201, await response.text());
        const { voucherNo } = await response.json();
        const rows = await ctx.rows(
          `SELECT "ITM_OTH_WT"::float8 less,"ITM_NWT"::float8 net,"ITM_FINE"::float8 fine,"OTH_AMT"::float8 other
             FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          voucherNo,
        );
        assert.deepEqual(rows, [{ less: 0.6, net: 9.9, fine: 9.5, other: 1525 }]);
        const stones = await ctx.rows(
          `SELECT "IT_GWT"::float8 weight,"IT_CON_WT"::float8 con,"IT_AMT"::float8 amount,"IT_NET_AMT"::float8 net
             FROM "APR_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          voucherNo,
        );
        assert.deepEqual(stones, [{ weight: 0.3, con: 0.6, amount: 1500, net: 1525 }]);
        const diamond = await ctx.rows(
          `SELECT "DM_SIGN" sign,"DM_WT"::float8 weight FROM "DM_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          voucherNo,
        );
        assert.deepEqual(diamond, [{ sign: '-', weight: 0.3 }]);
        return {
          observation: `issue ${voucherNo}: stone .3 at 5000 -> 1525; row LsWt .6, NetWt 9.9, Fine 9.5, OthAmt 1525`,
          expected: { less: 0.6, net: 9.9, other: 1525, diamond: '- .3' },
          database: { rows, stones },
          downstream: { diamond },
        };
      },
    ),
    C(
      'save.emptied-voucher-is-deleted',
      'T10',
      'mutation',
      'TR_APR_ISU.cs:6101-6142: Save of an opened voucher with every row taken off deletes its old rows and writes none, so the tag is in stock again.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIY');
        const created = await createIssue(ctx, tag.tag, 'to be emptied');
        const { page, voucherNo } = created;
        await pageNew(page);
        await reopenApproval(page, 'issue', voucherNo);
        await removeRow(page, 1);
        await page.waitForFunction(
          () => !document.querySelector('input[aria-label="ItCode line 1"]')?.value,
        );
        const response = await saveApproval(page, 'issue', 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const rows = await approvalRows(ctx, ISSUE_BOOK, voucherNo);
        const stock = await approvalStock(ctx, ISSUE_BOOK, voucherNo);
        const state = await tagState(ctx, tag.tag);
        assert.deepEqual([rows, stock, state], [[], [], { apr: 'N', transfer: 'N', balance: 1 }]);
        return {
          observation: `issue ${voucherNo} saved without rows: no APR_DETL, no MAIN_STOCK, ${tag.tag} in stock`,
          expected: 'voucher gone, tag in stock',
          database: { rows, stock },
          downstream: state,
        };
      },
    ),
    notApplicable(
      'settlement',
      'T06',
      'TR_APR_ISU and Ac_Stock.Apr_Isu_Stk write no AC_DATA.',
      'Approval issue is custody only; money is posted only by the later sale.',
    ),
    C(
      'reopen.lossless',
      'T07',
      'mutation',
      'TR_APR_ISU.cs:5788-5981 DISPLAY_DATA restores the header, item grid and APR_IDTL rows.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIL');
        const created = await createIssue(ctx, tag.tag, 'lossless note');
        // DISPLAY_DATA restores the stored ITM_PCS value; zero must not fall back to CommPassAdd's new-row 1.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "APR_DETL" SET "ITM_PCS"=0 WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          TENANT,
          created.voucherNo,
        );
        await pageNew(created.page);
        await reopenApproval(created.page, 'issue', created.voucherNo);
        const [header] = await ctx.rows(
          `SELECT to_char("VCH_TIME",'HH24:MI:SS') clock FROM "APR_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          created.voucherNo,
        );
        assert.equal(await label(created.page, 'Vch No').inputValue(), created.voucherNo);
        assert.equal(await label(created.page, 'Party Code').inputValue(), 'E2ELOC');
        assert.equal(await label(created.page, 'Party Name').inputValue(), 'E2E LOCAL CUSTOMER');
        assert.equal(await label(created.page, 'Employee Name').inputValue(), 'APPROVAL EMPLOYEE');
        assert.equal(await label(created.page, 'Vch Time').inputValue(), header.clock);
        assert.equal(await label(created.page, 'TagNo line 1').inputValue(), tag.tag);
        assert.equal(await label(created.page, 'Pcs line 1').inputValue(), '0');
        assert.equal(await label(created.page, 'Vch Desc').inputValue(), 'LOSSLESS NOTE');
        return {
          observation: `reopened ${created.voucherNo}`,
          expected: 'party, tag and description',
          database: { rows: await approvalRows(ctx, ISSUE_BOOK, created.voucherNo) },
          downstream: { loaded: true },
        };
      },
    ),
    C(
      'edit.unchanged',
      'T08',
      'mutation',
      'TR_APR_ISU DISPLAY_DATA followed by Save preserves the voucher; web no-ops an identical versioned body.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIN');
        await seedApprovalStone(ctx, tag);
        const created = await createIssue(ctx, tag.tag);
        const stones = () =>
          ctx.rows(
            `SELECT row_id::text id,"SR_NO"::int parent,"ISR_NO"::int stone,"IT_CODE" item,
                    "IT_PCS"::float8 pcs,"IT_GWT"::float8 weight,"KR_WT"::float8 karigar,
                    "IT_NET_AMT"::float8 net FROM "APR_IDTL"
              WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2 ORDER BY "SR_NO","ISR_NO"`,
            created.voucherNo,
          );
        const before = {
          rows: await approvalRows(ctx, ISSUE_BOOK, created.voucherNo),
          stock: await approvalStock(ctx, ISSUE_BOOK, created.voucherNo),
          stones: await stones(),
        };
        await reopenApproval(created.page, 'issue', created.voucherNo);
        const response = await saveApproval(created.page, 'issue', 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const result = await response.json();
        const after = {
          rows: await approvalRows(ctx, ISSUE_BOOK, created.voucherNo),
          stock: await approvalStock(ctx, ISSUE_BOOK, created.voucherNo),
          stones: await stones(),
        };
        assert.equal(result.version, created.result.version);
        assert.deepEqual(after, before);
        assert.equal(after.stones[0].stone, 7);
        return {
          observation: 'unchanged stone-bearing PUT kept version and physical rows',
          expected: 'identical footprint and ISR_NO 7',
          database: { before, after },
          downstream: { unchanged: true },
        };
      },
    ),
    C(
      'edit.append-after-stable-id-gap',
      'T09',
      'mutation',
      'TR_APR_ISU.cs:3414-3421 keeps an edited row OLD_SRNO and assigns a newly appended row above the retained maximum.',
      async (ctx) => {
        const first = await seedApprovalTag(ctx, 'AIGA');
        const retained = await seedApprovalTag(ctx, 'AIGB');
        const appended = await seedApprovalTag(ctx, 'AIGC');
        const { page } = await openApproval(ctx);
        await fillIssue(page, first.tag, 'stable ids');
        const second = label(page, 'TagNo line 2');
        await second.fill(retained.tag);
        await second
          .locator('xpath=..')
          .getByText(retained.tag, { exact: false })
          .first()
          .waitFor();
        await second.press('Enter');
        const created = await saveApproval(page);
        assert.equal(created.status(), 201, await created.text());
        const result = await created.json();
        const voucherNo = String(result.voucherNo);
        await reopenApproval(page, 'issue', voucherNo);
        await removeRow(page, 1);
        await newRow(page);
        const third = label(page, 'TagNo line 2');
        await third.fill(appended.tag);
        await third.locator('xpath=..').getByText(appended.tag, { exact: false }).first().waitFor();
        await third.press('Enter');
        const edited = await saveApproval(page, 'issue', 'PUT');
        assert.equal(edited.status(), 200, await edited.text());
        const rows = await ctx.rows(
          `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old,"TAG_NO" tag FROM "APR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          voucherNo,
        );
        assert.deepEqual(rows, [
          { sr: 1, old: 2, tag: retained.tag },
          { sr: 2, old: 3, tag: appended.tag },
        ]);
        return {
          observation: `removed OLD_SRNO 1; retained ${retained.tag}=2; appended ${appended.tag}=3`,
          expected: 'OLD_SRNO 2,3',
          database: { rows },
          downstream: {
            removed: await tagState(ctx, first.tag),
            retained: await tagState(ctx, retained.tag),
            appended: await tagState(ctx, appended.tag),
          },
        };
      },
    ),
    C(
      'edit.description',
      'T09',
      'mutation',
      'TR_APR_ISU.cs:5841-5913,6170-6178,6223-6251 preserves consumed fields when an issue is edited.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIE');
        const created = await createIssue(ctx, tag.tag);
        await createReturn(ctx, created, 'consume before edit', { page: created.page });
        await openApproval(ctx, 'issue', { page: created.page });
        await reopenApproval(created.page, 'issue', created.voucherNo);
        await label(created.page, 'Vch Desc').fill('changed after return');
        const response = await saveApproval(created.page, 'issue', 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const rows = await approvalRows(ctx, ISSUE_BOOK, created.voucherNo);
        assert.equal(rows[0].description, 'CHANGED AFTER RETURN');
        assert.equal(rows[0].received, 'Y');
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'N', transfer: 'N', balance: 1 });
        return {
          observation: 'description edited after return without reopening source',
          expected: 'ISU_REC=Y and APR_ISU=N',
          database: { rows },
          downstream: await tagState(ctx, tag.tag),
        };
      },
    ),
    C(
      'delete.audit-and-stock',
      'T10',
      'mutation',
      'TR_APR_ISU.cs:6648-6704 audits each line, clears APR_ISU and removes the O/- stock row.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AID');
        const created = await createIssue(ctx, tag.tag);
        await reopenApproval(created.page, 'issue', created.voucherNo);
        const confirmed = new Promise((resolve) => {
          created.page.once('dialog', (dialog) => {
            assert.equal(dialog.message(), 'Are You Sure To Delete This Voucher now?');
            resolve(dialog.message());
          });
        });
        const [response] = await Promise.all([
          created.page.waitForResponse((r) => isApi(r, 'DELETE', `/tour/${created.voucherNo}`)),
          created.page.getByTestId('approval-issue-delete').click(),
        ]);
        await confirmed;
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(await approvalRows(ctx, ISSUE_BOOK, created.voucherNo), []);
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'N', transfer: 'N', balance: 1 });
        const audits = await ctx.rows(
          `SELECT "DELETE_USER" "user","AC_NAME" account,"FINE_TYPE" type,
                  "VCH_FINE_CR"::float8 fine FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2`,
          created.voucherNo,
        );
        assert.deepEqual(audits, [
          { user: USERS.admin.user, account: 'E2E LOCAL CUSTOMER', type: 'G', fine: 10 },
        ]);
        return {
          observation: 'deleted and audited',
          expected: 'tag available',
          database: { audits },
          downstream: { balance: 1 },
        };
      },
    ),
    C(
      'rights.print-denied',
      'T11',
      'refusal',
      'TR_APR_ISU.cs:6712-6717: UserPrint is required before AprBill opens.',
      async (ctx) => {
        await ensureViewerRight(ctx);
        const tag = await seedApprovalTag(ctx, 'AIP');
        const created = await createIssue(ctx, tag.tag);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        const answer = await viewer.page.request.get(
          `/api/tour/${created.voucherNo}/print?coBook=TUR&format=html`,
        );
        assert.equal(answer.status(), 403);
        assert.equal((await tagState(ctx, tag.tag)).balance, 0);
        return {
          observation: 'view-only user refused print',
          expected: 403,
          database: { balance: 0 },
        };
      },
    ),
    C(
      'concurrency.stale-edit',
      'T12',
      'refusal',
      'D17 hardening: two loaded TR_APR_ISU editors cannot silently overwrite the first committed edit.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIX');
        const first = await createIssue(ctx, tag.tag);
        const secondSession = await ctx.session(as(USERS.admin.user, 'approval-issue-second'));
        await openApproval(ctx, 'issue', secondSession);
        await reopenApproval(first.page, 'issue', first.voucherNo);
        await reopenApproval(secondSession.page, 'issue', first.voucherNo);
        await label(first.page, 'Vch Desc').fill('first wins');
        assert.equal((await saveApproval(first.page, 'issue', 'PUT')).status(), 200);
        await label(secondSession.page, 'Vch Desc').fill('second loses');
        const stale = await saveApproval(secondSession.page, 'issue', 'PUT');
        assert.equal(stale.status(), 409, await stale.text());
        return {
          observation: 'second editor received 409',
          expected: 'voucher-version-conflict',
          database: { rows: await approvalRows(ctx, ISSUE_BOOK, first.voucherNo) },
        };
      },
    ),
    C(
      'concurrency.same-tag-two-sessions',
      'T12',
      'refusal',
      'TR_APR_ISU.cs:5015-5061 lets a tag be picked only while it is live stock; Ac_Stock.cs:60-72 takes it out on save. Two operators who picked the same tag cannot both issue it: the second save is refused and the tag carries one approval line.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIT');
        const first = await openApproval(ctx);
        const secondSession = await ctx.session(as(USERS.admin.user, 'approval-issue-race'));
        await openApproval(ctx, 'issue', secondSession);
        await fillIssue(first.page, tag.tag, 'race first');
        await fillIssue(secondSession.page, tag.tag, 'race second');
        const won = await saveApproval(first.page);
        assert.equal(won.status(), 201, await won.text());
        const lost = await saveApproval(secondSession.page);
        assert.ok(
          lost.status() >= 400 && lost.status() < 500,
          `the second save of the same tag answered ${lost.status()}: ${await lost.text()}`,
        );
        const lines = await ctx.rows(
          `SELECT "CO_BOOK" book,"VCH_NO" voucher FROM "APR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag.tag,
        );
        assert.equal(lines.length, 1, JSON.stringify(lines));
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        return {
          observation: `first 201, second ${lost.status()}`,
          expected: 'one approval line; the tag out once',
          database: { lines, tag: await tagState(ctx, tag.tag) },
        };
      },
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'A replayed Approval Issue save answers with the first result and leaves exactly one voucher.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIRP');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, 'replayed approval issue');
        const first = await saveApproval(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const firstBody = await first.text();
        const result = JSON.parse(firstBody);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(
          replay.headers()['idempotency-replayed'],
          'true',
          `replay headers ${JSON.stringify(replay.headers())}`,
        );
        assert.equal(await replay.text(), firstBody, 'replay body equals the first');
        const rows = await approvalRows(ctx, ISSUE_BOOK, result.voucherNo);
        assert.equal(rows.length, 1, `rows ${JSON.stringify(rows)}`);
        return {
          observation: `the replay answered ${replay.status()} with the first body`,
          expected: 'the first answer again; exactly one voucher',
          database: { rows },
          downstream: await tagState(ctx, tag.tag),
        };
      },
    ),
    C(
      'rollback.last-write-fault',
      'T14',
      'mutation',
      'TR_APR_ISU.cs:6123-6431 writes APR_DATA, APR_DETL, MAIN_STOCK, the BAR_DETL flag and REMARK_DATA as one save; a fault on REMARK_DATA, the last write, must leave none of them, and the same screen then saves.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIF');
        const remark = 'rollback probe issue';
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, remark);
        const before = await approvalWriteCounts(ctx);
        const failed = await withRemarkFault(ctx, ISSUE_BOOK, remark, () => saveApproval(page));
        assert.ok(failed.status() >= 400, `the faulted save answered ${failed.status()}`);
        assert.deepEqual(await approvalWriteCounts(ctx), before);
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'N', transfer: 'N', balance: 1 });
        const retried = await saveApproval(page);
        assert.equal(retried.status(), 201, await retried.text());
        const voucherNo = String((await retried.json()).voucherNo);
        const after = await approvalWriteCounts(ctx);
        const delta = Object.fromEntries(
          Object.keys(after)
            .map((table) => [table, after[table] - before[table]])
            .filter(([, n]) => n !== 0),
        );
        assert.deepEqual(delta, {
          APR_DATA: 1,
          APR_DETL: 1,
          MAIN_STOCK: 1,
          REMARK_DATA: 1,
          TEMP_BOOK_DATA: 1,
        });
        assert.deepEqual(await tagState(ctx, tag.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        return {
          observation: `faulted save ${failed.status()} kept nothing; retry saved ${voucherNo}`,
          expected: 'pre-save counts and tag after the fault; one complete voucher after retry',
          database: { before, delta },
          downstream: await tagState(ctx, tag.tag),
        };
      },
    ),
    C(
      'config.lock-date',
      'T15',
      'refusal',
      'TR_APR_ISU.cs:6036-6041 uses the exact lock-date refusal before employee/party checks.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIK');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          TENANT,
          DAY,
        );
        try {
          const response = await saveApproval(page);
          assert.equal(response.status(), 400, await response.text());
          await page
            .getByRole('alert')
            .filter({ hasText: 'You Cant Save and Delete This Voucher Becouse Lock Date is =' })
            .waitFor();
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
          );
        }
        assert.equal((await tagState(ctx, tag.tag)).balance, 1);
        return {
          observation: 'locked date refused',
          expected: 'desktop text/no write',
          database: { balance: 1 },
        };
      },
    ),
    C(
      'print.apr-bill',
      'T16',
      'output',
      'TR_APR_ISU.cs:6742,6771-6772 selects AprBill; AprBill.spec.json fixes title, columns, totals and signatures.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIO');
        const created = await createIssue(ctx, tag.tag, 'print note');
        await reopenApproval(created.page, 'issue', created.voucherNo);
        const [popup] = await Promise.all([
          created.page.waitForEvent('popup'),
          created.page.getByTestId('approval-issue-print').click(),
        ]);
        await popup.waitForLoadState();
        const html = await popup.content();
        await ctx.shot(popup, 'apr-bill');
        await popup.close();
        for (const text of [
          'Approval Issue',
          'ORIGINAL',
          'Item Name',
          `${tag.tag} - ${'GOLD 22K ORNAMENT'}`,
          'Total :',
          'PRINT NOTE',
          'Party signature.',
        ])
          assert(html.includes(text), `AprBill contains ${text}`);
        await assertPrintedLine(ctx, html, tag.tag, 'TUR');
        return {
          observation: `AprBill ${html.length} bytes`,
          expected: 'AprBill layout',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_APR_ISU Save is the desktop &Save mnemonic; Alt+S invokes the marked web save.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIS');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag);
        const [response] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'POST', '/tour/issue')),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        assert.equal((await tagState(ctx, tag.tag)).balance, 0);
        return {
          observation: 'Alt+S saved',
          expected: 'tag pending approval',
          database: { balance: 0 },
          downstream: { pending: true },
        };
      },
    ),
    C(
      'downstream-sale',
      'T18',
      'mutation',
      "TR_SALE.cs:20050 imports the retained items, :16112 {{UPDATE APR_DETL SET APR_DETL.ISU_REC = 'Y'}}, :16326 {{UPDATE APR_DETL SET APR_DETL.ISU_REC = 'N'}} and :16328 {{BAR_DETL.APR_ISU = 'Y'}} on the sale's delete; the web refuses deleting a billed issue (approvalVoucher.ts DELETE_SALE)",
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIB');
        const issue = await createIssue(ctx, tag.tag, 'retained by customer');
        const sale = await billApprovalInSales(issue.page, issue);
        assert.equal(sale.prompt, APPROVAL_IMPORT_PROMPT);
        const billed = {
          approval: await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo),
          tag: await tagState(ctx, tag.tag),
        };
        assert.equal(billed.approval[0].received, 'Y');
        assert.equal(billed.tag.apr, 'N');
        assert.equal(billed.tag.balance, 0, 'sold: the approval stock-back row and the sale row');
        const viewer = await openApproval(ctx, 'issue');
        await reopenApproval(viewer.page, 'issue', issue.voucherNo);
        // The form says so before it asks (:6627-6643); the route refuses the same delete on its own.
        const inUse = 'You Cant Delete this Voucher Because This Voucher Use In Sales....';
        await viewer.page.getByTestId('approval-issue-delete').click();
        await viewer.page.getByRole('alert').filter({ hasText: inUse }).waitFor();
        const url = `/api/tour/${issue.voucherNo}?coBook=${ISSUE_BOOK}`;
        const { version } = await (await viewer.page.request.get(url)).json();
        const refused = await viewer.page.request.delete(`${url}&expectedVersion=${version}`);
        assert.equal(refused.status(), 400);
        assert.equal((await refused.json()).message, inUse);
        await deleteSaleInScreen(issue.page, sale.vchNo);
        const reversed = {
          approval: await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo),
          tag: await tagState(ctx, tag.tag),
        };
        assert.equal(reversed.approval[0].received, 'N');
        // Back out on approval: opening +1, approval -1; the sale's two stock rows are gone.
        assert.deepEqual(reversed.tag, { apr: 'Y', transfer: 'N', balance: 0 });
        return {
          observation: `issue ${issue.voucherNo} billed by sale ${sale.vchNo}, delete refused, sale deleted`,
          expected: 'ISU_REC Y then N; tag sold then back on approval',
          database: { billed, reversed },
          downstream: { issueDeleteWhileBilled: 400 },
        };
      },
    ),
    C(
      'row.arithmetic',
      'T03',
      'read-only',
      'B215: TR_APR_ISU.cs CommPassTotal :3955-3992 (Net = Gr - Ls), :4008-4067 (Fine), :4228-4270 (LbrAmt); a typed Gross works Net and Fine on the row.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIA');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag);
        // Tag: Gr 10.5, Net 10, Touch 91.6. A typed Gross of 12 works Net 12.000 (Ls 0) and Fine 12 x 91.6 / 100.
        const gross = label(page, 'GrWt line 1');
        await gross.fill('12');
        await gross.press('Tab');
        assert.equal(Number(await label(page, 'NetWt line 1').inputValue()), 12);
        await page.getByText(/Fine 10\.992 g/).waitFor();
        await ctx.shot(page, 'row-arithmetic');
        return {
          observation: 'Gross 12 gave Net 12 and Fine 10.992',
          expected: 'Net 12, Fine 10.992',
        };
      },
    ),
    C(
      'save.clears-and-print-menu',
      'T08',
      'read-only',
      'U224: TR_APR_ISU.cs:6430-6445 BtnSave_Click ends with CLEAR_DATA and BtnPrint_Click (the copies dialog); the voucher is not kept.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIC');
        const created = await createIssue(ctx, tag.tag, undefined, undefined, { keepMenu: true });
        const { page } = created;
        await page.getByRole('dialog', { name: 'Print Menu' }).waitFor();
        const box = label(page, 'Vch No');
        // CLEAR_DATA writes the book's next number into Vch No (TR_APR_ISU.cs:5697-5786, B244), at once, not later.
        assert.equal(
          await box.inputValue(),
          String(Number(created.result.vchNo) + 1).padStart(5, '0'),
          'a new voucher number',
        );
        assert.equal(await box.isEditable(), true);
        assert.equal(await label(page, 'ItCode line 1').inputValue(), '', 'empty lines');
        assert.equal(await page.getByTestId('approval-issue-save').textContent(), 'Save');
        await ctx.shot(page, 'save-print-menu');
        await closePrintMenu(page);
        return {
          observation: 'Save cleared the form and opened the Print Menu',
          expected: 'cleared form, Print Menu',
        };
      },
    ),
    C(
      'grid.tag-item-width',
      'T17',
      'read-only',
      'U261: TR_APR_ISU.cs MSG: the Tag and Item cells show their whole text at 1366x768 and Total Pcs counts filled rows only.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIW');
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        assert.equal(await label(page, 'Total Pcs').inputValue(), '0', 'an empty form totals 0');
        await fillIssue(page, tag.tag);
        const tagBox = (await label(page, 'TagNo line 1').boundingBox()) ?? { width: 0 };
        const itemBox = (await label(page, 'ItCode line 1').boundingBox()) ?? { width: 0 };
        assert.ok(tagBox.width >= 90, `the tag cell shows its text, ${tagBox.width}px wide`);
        assert.ok(itemBox.width >= 70, `the item cell shows its code, ${itemBox.width}px wide`);
        assert.equal(await label(page, 'Total Pcs').inputValue(), '1');
        await ctx.shot(page, 'grid-tag-item-width');
        return {
          observation: `tag ${Math.round(tagBox.width)}px, item ${Math.round(itemBox.width)}px, Total Pcs 1`,
          expected: 'readable tag and item, Total Pcs 1',
        };
      },
    ),
    C(
      'enter.order',
      'T17',
      'read-only',
      'U226: TR_APR_ISU.cs:7188-7240, :7355, :7467, :7504-7512: Vch No, Date, Party, first line, then Employee and Vch Desc after the lines.',
      async (ctx) => {
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        const active = () =>
          page.evaluate(() => {
            const e = document.activeElement;
            return (
              e?.getAttribute('aria-label') ??
              `${e?.tagName}:${e?.textContent?.slice(0, 20)}:${e?.getAttribute('placeholder')}`
            );
          });
        await label(page, 'Vch No').focus();
        await label(page, 'Vch No').press('Enter');
        assert.equal(await active(), 'Vch Date');
        await label(page, 'Vch Date').press('Enter');
        assert.equal(await active(), 'Party Code', 'the read-only Time box is skipped');
        await pick(label(page, 'Party Code'), PARTIES.local.code);
        // The pick's Enter fills the party and moves on, past the read-only name box.
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') !== 'Party Code',
        );
        const landed = await active();
        assert.equal(landed, 'TagNo line 1', `Party goes to the first TagNo, landed on ${landed}`);
        await ctx.shot(page, 'enter-order');
        return {
          observation: 'Vch No, Date, Party, TagNo',
          expected: 'Vch No, Date, Party, TagNo',
        };
      },
    ),
    C(
      'tag.help-and-duplicate',
      'T07',
      'read-only',
      'U225: TR_APR_ISU.cs:4795-4823, :5005: Enter on a blank TagNo opens the help; a tag chosen twice says Duplicate Tag No.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AID');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag);
        const second = label(page, 'TagNo line 2');
        await second.focus();
        await second.press('Enter');
        await page.getByTestId('lookup-help').waitFor({ timeout: 8000 });
        await page.keyboard.press('Escape');
        await second.fill(tag.tag);
        await second.locator('xpath=..').getByText(tag.tag, { exact: false }).first().waitFor();
        await second.press('Enter');
        await page.getByText('Duplicate Tag No', { exact: true }).waitFor();
        assert.equal(await second.inputValue(), '');
        await ctx.shot(page, 'duplicate-tag');
        return {
          observation: 'blank Enter opened the help; repeated tag refused',
          expected: 'help and Duplicate Tag No',
        };
      },
    ),
    C(
      'tag.help-lists-loose-n',
      'T07',
      'mutation',
      "U225: TR_APR_ISU.cs:4949-4963: the TagNo help query has no TAG_NO <> 'N', so a loose piece in stock with a positive VCH_SRNO balance (BAR_DETL + MAIN_STOCK TAG_NO N, as a Sales Return's loose line writes it, TR_SALE_RTN.cs:13895-13979) is listed as TagNo N with its item and weights, by TAG_NO with the tags; the pick fills a line N with the row's id (column 41) and the save writes MAIN_STOCK N - with that VCH_SRNO (:6192-6201), so the piece leaves the help.",
      async (ctx) => {
        await seedApprovalTag(ctx, 'AIL');
        const id = 880000000 + (Date.now() % 10000000);
        const gross = 3.217;
        for (const table of ['BAR_DETL', 'MAIN_STOCK'])
          await ctx.owner.$executeRawUnsafe(
            table === 'BAR_DETL'
              ? `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
                   "VCH_DATE","ENTRY_TYPE","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
                   "ITM_TOUCH","ITM_FINE","IT_TYPE","EMP_ISU","APR_ISU")
                 VALUES ($1,'01','01',$2,'SRT','09901',2,2,$3::date,'P','I','N',$4,$5,1,$6,$6,100,$6,'G','N','N')`
              : `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
                   "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
                 VALUES ($1,'01','01',$2,'SRT','09901',2,1,$3::date,$5,'N',$4,'I','+',1,1,$6,$6)`,
            TENANT,
            YEAR,
            DAY,
            id,
            ITEMS.gold.code,
            gross,
          );
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await fillDate(page, DAY);
        await pick(label(page, 'Party Code'), PARTIES.local.code);
        await pick(label(page, 'Employee Code'), EMPLOYEE);
        const tagBox = label(page, 'TagNo line 1');
        const openHelp = async () => {
          await tagBox.focus();
          await tagBox.press('Enter');
          await page.getByTestId('lookup-help').waitFor({ timeout: 8000 });
          return page.getByTestId('lookup-help').locator('tr[data-row]');
        };
        let rows = await openHelp();
        const tagNos = await rows.evaluateAll((trs) =>
          trs.map((tr) => tr.querySelector('td')?.textContent ?? ''),
        );
        const loose = rows.filter({ hasText: String(gross) });
        const looseCells = await loose.first().locator('td').allTextContents();
        assert.equal(looseCells[0], 'N', 'the loose piece is listed as TagNo N');
        assert.equal(looseCells[3], ITEMS.gold.code);
        assert.deepEqual(
          tagNos,
          [...tagNos].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
          'ORDER BY A.TAG_NO',
        );
        await ctx.shot(page, 'tag-help-loose-n');
        await loose.first().dblclick();
        await page.getByTestId('lookup-help').waitFor({ state: 'detached' });
        const filled = {
          tag: await tagBox.inputValue(),
          item: await label(page, 'ItCode line 1').inputValue(),
          gross: await label(page, 'GrWt line 1').inputValue(),
        };
        assert.deepEqual(filled, { tag: 'N', item: ITEMS.gold.code, gross: String(gross) });
        await label(page, 'Vch Desc').fill('loose piece');
        const response = await saveApproval(page, 'issue');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const stock = await ctx.rows(
          `SELECT "TAG_NO" tag,"VCH_SRNO"::float id,"ITM_SIGN" sign,"ITM_GWT"::float gwt FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "CO_BOOK"='${ISSUE_BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(stock, [{ tag: 'N', id, sign: '-', gwt: gross }]);
        await openApproval(ctx);
        rows = await openHelp();
        const left = await rows.filter({ hasText: String(gross) }).count();
        assert.equal(left, 0, 'the issued piece is no longer in the help');
        await page.keyboard.press('Escape');
        return {
          observation: `help TagNo order ${tagNos.join(',')}; loose row ${looseCells.join('|')}; pick -> ${JSON.stringify(filled)}; saved ${vchNo} MAIN_STOCK ${JSON.stringify(stock)}; rows left ${left}`,
          expected: { looseRow: 'N', stock: { tag: 'N', id, sign: '-' } },
          database: { stock },
          downstream: { saved: vchNo },
        };
      },
    ),
    C(
      'b38.next-voucher-number',
      'T01',
      'mutation',
      'B38: CLEAR_DATA writes the book next number into tVchNo (TR_APR_ISU.cs): Vch No holds it as its value on open and right after a save, at 1366x768.',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIN');
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        const nextNo = async () => {
          const [row] = await ctx.rows(
            `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${ISSUE_BOOK}'`,
          );
          return String(row.n).padStart(5, '0');
        };
        const box = label(page, 'Vch No');
        const before = await nextNo();
        for (let i = 0; i < 60 && (await box.inputValue()) !== before; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), before, 'Vch No holds the next number on open');
        await fillIssue(page, tag.tag);
        const response = await saveApproval(page, 'issue');
        assert.equal(response.status(), 201, await response.text());
        const saved = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(saved, before, 'the save took the number the box showed');
        const after = await nextNo();
        assert.notEqual(after, before);
        for (let i = 0; i < 60 && (await box.inputValue()) !== after; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), after, 'Vch No holds the next number after the save');
        // B244: Cancel (CLEAR_DATA, TR_APR_ISU.cs:5697-5768) writes the next number too, not an empty box.
        await page.getByTestId('approval-issue-new').click();
        await page.waitForTimeout(500);
        for (let i = 0; i < 60 && (await box.inputValue()) !== after; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), after, 'Vch No holds the next number after Cancel');
        await ctx.shot(page, 'next-number');
        return {
          observation: `Vch No showed ${before}, the save took it, then ${after}, also after Cancel`,
          expected: 'the next number as the box value on open and after the save',
          database: { saved },
          downstream: { next: after },
        };
      },
    ),
    C(
      'formula.mrp-discount',
      'T03',
      'read-only',
      'TR_APR_ISU.cs:4290-4297: LDiscAmt is Mrp x LDisc% when Mrp is set, else LbrAmt x LDisc% (:3936-3941).',
      async (ctx) => {
        const tag = await seedApprovalTag(ctx, 'AIM');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, 'mrp discount');
        const itemGrid = page.locator('table.grid').first();
        await itemGrid.getByLabel('LbrAmt line 1', { exact: true }).fill('500');
        await itemGrid.getByLabel('Mrp line 1', { exact: true }).fill('1000');
        await itemGrid.getByLabel('LDisc% line 1', { exact: true }).fill('10');
        assert.equal(
          Number(await itemGrid.getByLabel('LDiscAmt line 1', { exact: true }).inputValue()),
          100,
        );
        // 0 + 500 + 0 + 1000 - 100
        assert.equal(
          Number(await itemGrid.getByLabel('NetAmt line 1', { exact: true }).inputValue()),
          1400,
        );
        return {
          observation: 'LDiscAmt 100 on Mrp 1000, NetAmt 1400',
          expected: 'LDiscAmt 100, NetAmt 1400',
        };
      },
    ),
    C(
      'layout.header-1366',
      'T01',
      'read-only',
      'U06: TR_APR_ISU.cs:1877-1918 keeps the book as the form banner and Vch No / Vch Date on one row; the location box is hidden on approval books (:2352-2358, :5655-5659) and HD_VCH_NO is hidden (:2206).',
      async (ctx) => {
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          const box = async (locator) => {
            const b = await locator.boundingBox();
            assert.ok(b, 'control is rendered');
            return b;
          };
          const boxes = {
            vchNo: await box(label(page, 'Vch No')),
            date: await box(label(page, 'Vch Date')),
            book: await box(page.getByRole('combobox', { name: 'Configured book', exact: true })),
            party: await box(label(page, 'Party Code')),
          };
          const overlap = (a, b) =>
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height;
          const names = Object.keys(boxes);
          for (const [i, a] of names.entries())
            for (const b of names.slice(i + 1))
              assert.ok(!overlap(boxes[a], boxes[b]), `${a} overlaps ${b}`);
          assert.ok(Math.abs(boxes.vchNo.y - boxes.date.y) < 4, 'Vch No and Vch Date share a row');
          assert.equal(await page.getByText('Location', { exact: true }).count(), 0);
          assert.equal(await page.getByLabel('Hidden Vch No', { exact: true }).count(), 0);
          // The header band and the action bar fit; the grids scroll inside their own panel (U02, per screen).
          const clipped = await page.evaluate(() =>
            Array.from(
              document.querySelectorAll(
                '[data-testid="approval-issue-header"] :is(input, select, button), [role="toolbar"][aria-label="Voucher actions"] :is(input, select, button)',
              ),
            )
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.right > window.innerWidth + 1;
              })
              .map((el) => el.getAttribute('aria-label') || el.textContent || el.tagName),
          );
          assert.deepEqual(clipped, []);
          assert.equal(
            await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
            'Vch No',
            'the cursor starts in Vch No (CurActCtrl = tVchNo)',
          );
          await ctx.shot(page, 'header-1366');
          return {
            observation: `Vch No at ${Math.round(boxes.vchNo.x)},${Math.round(boxes.vchNo.y)}; Vch Date at ${Math.round(boxes.date.x)},${Math.round(boxes.date.y)}; book at ${Math.round(boxes.book.x)},${Math.round(boxes.book.y)}; no overlap, nothing clipped`,
            expected: 'no overlap, one voucher row, no clipped control',
          };
        } finally {
          await page.setViewportSize({ width: 1600, height: 1000 });
        }
      },
    ),
    C(
      'navigation.f1-list-and-arrows',
      'T17',
      'read-only',
      'U15: BtnF1_Click (TR_APR_ISU.cs:6906-6933) lists VchNo, VchDate, PartyName, VchDesc, User of the book and opens the pick with the focus in the date; tVchNo_KeyDown (:7188-7213) maps Up to the next voucher and Down to the previous one.',
      async (ctx) => {
        const first = await createIssue(ctx, (await seedApprovalTag(ctx, 'AIN')).tag, 'nav one');
        const second = await createIssue(ctx, (await seedApprovalTag(ctx, 'AIN')).tag, 'nav two', {
          page: first.page,
        });
        const { page } = second;
        await pageNew(page);
        const box = label(page, 'Vch No');
        await box.focus();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/tour/list')),
          box.press('F1'),
        ]);
        const help = page.getByRole('dialog', { name: 'Approval Issue Vouchers', exact: true });
        const row = help.locator(`tr[data-row-key="${first.voucherNo}"]`);
        // The list renders after its response arrives; allInnerTexts does not wait for the row.
        await row.waitFor();
        const cells = await row.locator('td').allInnerTexts();
        assert.deepEqual(cells.slice(1, 5), [
          first.voucherNo,
          DAY.split('-').reverse().join('/'),
          'E2E LOCAL CUSTOMER',
          'NAV ONE',
        ]);
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/${first.voucherNo}`)),
          row.getByRole('button').click(),
        ]);
        await page.getByText(`Loaded voucher ${first.voucherNo}`, { exact: true }).waitFor();
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
          'Vch Date',
        );
        // Up from the first voucher opens the next saved one; Down goes back.
        await box.focus();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/${second.voucherNo}`)),
          box.press('ArrowUp'),
        ]);
        await page.getByText(`Loaded voucher ${second.voucherNo}`, { exact: true }).waitFor();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/${first.voucherNo}`)),
          page.getByTestId('approval-issue-previous').click(),
        ]);
        await page.getByText(`Loaded voucher ${first.voucherNo}`, { exact: true }).waitFor();
        return {
          observation: `F1 listed ${first.voucherNo}; Up opened ${second.voucherNo}; ? back to ${first.voucherNo}`,
          expected: 'desktop voucher list and neighbour walk',
        };
      },
    ),
    C(
      'export.excel',
      'T16',
      'output',
      'G26: btnExel_Click (TR_APR_ISU.cs:8194-8290) writes the grid on the screen (MSG headers and rows), saved or not, and refuses without the print right with "You Have No Print Rights.....".',
      async (ctx) => {
        await ensureViewerRight(ctx);
        const tag = await seedApprovalTag(ctx, 'AIX');
        const { page } = await openApproval(ctx);
        await fillIssue(page, tag.tag, 'excel before save');
        const before = await approvalWriteCounts(ctx);
        const [download, response] = await Promise.all([
          page.waitForEvent('download'),
          page.waitForResponse((r) => isApi(r, 'POST', '/tour/excel')),
          page.getByTestId('approval-issue-excel').click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const sent = response.request().postDataJSON();
        assert.deepEqual(
          sent.lines.map((line) => line.tagNo),
          [tag.tag],
          'the unsaved grid line is exported',
        );
        assert.match(download.suggestedFilename(), /\.xlsx$/);
        const bytes = (await import('node:fs')).readFileSync(await download.path());
        assert.equal(bytes.subarray(0, 2).toString(), 'PK');
        assert.deepEqual(await approvalWriteCounts(ctx), before, 'the export saves nothing');
        const viewer = await ctx.session(as(USERS.printViewer.user));
        const { page: viewerPage } = await openApproval(ctx, 'issue', viewer);
        await fillIssue(viewerPage, (await seedApprovalTag(ctx, 'AIX')).tag, 'viewer excel');
        const [refused] = await Promise.all([
          viewerPage.waitForResponse((r) => isApi(r, 'POST', '/tour/excel')),
          viewerPage.getByTestId('approval-issue-excel').click(),
        ]);
        assert.equal(refused.status(), 403);
        await viewerPage
          .getByRole('alert')
          .filter({ hasText: 'You Have No Print Rights.....' })
          .waitFor();
        return {
          observation: `${download.suggestedFilename()} ${bytes.length} bytes before save; viewer refused`,
          expected: 'xlsx of the screen grid for a print user, the desktop refusal otherwise',
          output: bytes,
        };
      },
    ),
    C(
      'image.tag-and-design-picture',
      'T16',
      'read-only',
      "G25: MSG_RowColChange (TR_APR_ISU.cs:7033-7177) runs on every row change: a line with a design and an image id other than 'N' shows the design image (:7033-7065), otherwise the tag picture by TAG_NO and VCH_SRNO (:7081-7167), before save; the approval books show it read only (:5649-5653).",
      async (ctx) => {
        const png = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        );
        const image = (type, key, instance, lc, imageType) =>
          ctx.owner.$executeRawUnsafe(
            `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE",
               "IMAGE_TYPE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
             VALUES ($1,'01',$2,$3,$4,$5,$6,'image/png',$7,$8,'e2e')`,
            TENANT,
            lc,
            type,
            key,
            instance,
            imageType,
            png.length,
            png,
          );
        const plain = await seedApprovalTag(ctx, 'AIG');
        await image('TAG', plain.tag, plain.serial, '01', 'T');
        const designed = await seedApprovalTag(ctx, 'AIG');
        const designId = `E2E-DIMG-${designed.serial}`;
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "BAR_DETL" SET "DESIGN_NO"='E2E-D1',"DESIGN_IMG_ID"=$3
            WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          TENANT,
          designed.tag,
          designId,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","BOOK_NAME","PR_CODE","SR_NO","DESIGN_NO","DESIGN_IMG_ID")
           VALUES ($1,'01','E2E DESIGN',$2,$3,'E2E-D1',$4)`,
          TENANT,
          'AP',
          designed.serial,
          designId,
        );
        await image('DESIGN', designId, 0, '', 'D');
        const { page } = await openApproval(ctx);
        await fillIssue(page, plain.tag, 'image line');
        await label(page, 'Pcs line 1').focus();
        const preview = page.getByTestId('approval-image-preview');
        await preview.waitFor();
        assert.equal(await preview.getAttribute('alt'), `Tag ${plain.tag}`);
        assert.ok(await preview.evaluate((img) => img.complete && img.naturalWidth === 1));
        // The scanned tag has opened line 2 (TR_APR_ISU.cs:5208-5223).
        const second = label(page, 'TagNo line 2');
        await second.fill(designed.tag);
        await second
          .locator('xpath=..')
          .getByText(designed.tag, { exact: false })
          .first()
          .waitFor();
        await second.press('Enter');
        // The answer fills the line and moves the cursor to the next TagNo; a focus given before it is taken away again.
        await page.waitForFunction(
          () =>
            document.querySelector('input[aria-label="ItCode line 2"]')?.value &&
            document.activeElement?.getAttribute('aria-label') === 'TagNo line 3',
        );
        await label(page, 'Pcs line 2').focus();
        await page.locator('[data-testid="approval-image-preview"][alt="Design E2E-D1"]').waitFor();
        assert.equal(await page.getByTestId('entity-image-select').count(), 0);
        return {
          observation: `tag picture of ${plain.tag} and design picture of ${designed.tag}, before save`,
          expected: 'read-only tag and design pictures',
        };
      },
    ),
    C(
      'u285.tag-enter-next-tagno',
      'T17',
      'read-only',
      'U285 (WIN2-WORKFLOW-1 W1-04): a tag found by Enter in the last row fills it and the desktop adds a row with the cursor in its TagNo (NextDm TR_APR_ISU.cs:5208-5223: mSG.Rows += 1, mSG.Row += 1, mSG.Col = 1, column 1 passed over to TagNo), instead of walking ItCode, Pcs, GrWt, NetWt and Touch. At 1366x768.',
      async (ctx) => {
        const one = await seedApprovalTag(ctx, 'AIU');
        const two = await seedApprovalTag(ctx, 'AIU');
        const { page } = await openApproval(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await fillDate(page, DAY);
        await pick(label(page, 'Party Code'), PARTIES.local.code);
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 5000 },
          );
        const scan = async (line, tag) => {
          const cell = label(page, `TagNo line ${line}`);
          await cell.fill(tag);
          await cell.locator('xpath=..').getByText(tag, { exact: false }).first().waitFor();
          await cell.press('Enter');
          await page.waitForFunction(
            (n) => document.querySelector(`input[aria-label="ItCode line ${n}"]`)?.value,
            line,
          );
        };
        await scan(1, one.tag);
        await at('TagNo line 2');
        await scan(2, two.tag);
        await at('TagNo line 3');
        const filled = [
          await label(page, 'ItCode line 1').inputValue(),
          await label(page, 'ItCode line 2').inputValue(),
        ];
        assert.deepEqual(filled, [ITEMS.gold.code, ITEMS.gold.code]);
        await ctx.shot(page, 'u285-next-tagno');
        return {
          observation: `tags ${one.tag} and ${two.tag}: one Enter each, cursor in TagNo line 2 then TagNo line 3`,
          expected: 'the next row TagNo after each tag (desktop)',
        };
      },
    ),
    hiddenColumnCase(C, {
      ...{
        grid: 'APR_DETL',
        table: 'APR_DETL',
        book: ISSUE_BOOK,
        source: 'TR_APR_ISU.cs:3287-3311',
      },
      enter: async (page, ctx) => {
        const { tag } = await seedApprovalTag(ctx);
        await openApproval(ctx, 'issue', { page });
        await fillIssue(page, tag);
      },
      open: (page, voucherNo) => reopenApproval(page, 'issue', voucherNo),
      save: (page, method = 'POST') => saveApproval(page, 'issue', method),
      again: () => 'PUT',
      number: (body) => String(body.voucherNo),
      texts: { DESIGN_NO: 'C10D', ITM_SIZE: '12' },
    }),
  ],
};

async function pageNew(page) {
  await page.getByTestId('approval-issue-new').click();
}

async function ensureViewerRight(ctx) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
     SELECT $1::text,'01','01',$2::text,'Sales','Approval Isu','Y','N','N','N'
      WHERE NOT EXISTS (SELECT 1 FROM "USER_SET" WHERE tenant_id=$1::text AND "USER_NAME"=$2::text AND "MAIN_MENU"='Sales' AND "SUB_MENU"='Approval Isu')`,
    TENANT,
    USERS.printViewer.user,
  );
}
