import { openByHeading, settingsClerkReadCase } from './settingsClerkRead.mjs';
import { closePrintMenu } from './printMenu.mjs';
import { removeRow, stoneNameHeading } from './gridRows.mjs';
import { returnRowCases } from './tagFormRows.mjs';
import { approvalReturnC5Cases } from './tagScreensC5.mjs';
import assert from 'node:assert/strict';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { returnFormCases } from './approvalFormKeys.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import {
  DAY,
  EMPLOYEE,
  ISSUE_BOOK,
  RETURN_BOOK,
  TENANT,
  YEAR,
  approvalRows,
  approvalStock,
  approvalWriteCounts,
  as,
  createIssue,
  createReturn,
  dmy,
  fillDate,
  fillIssue,
  isApi,
  issueLoosePiece,
  karigarRows,
  label,
  openApproval,
  pick,
  pickIssue,
  prepareReturn,
  assertPrintedLine,
  reopenApproval,
  saveApproval,
  savePartReturn,
  seedApprovalTag,
  seedRatedApprovalTag,
  waitForTagRate,
  tagState,
  withRemarkFault,
} from './approvalHelpers.mjs';

/** ExtraTran → Approval Rtn, the inward branch of desktop TR_APR_ISU. */
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `approval-return.${id}`,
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
const blocked = (id, group, reason) => ({
  ...C(`${id}.pending`, group, 'read-only', `Playbook ${group}`, async () => ({})),
  blocked: reason,
});
const notApplicable = (id, group, source, reason) => ({
  ...C(`${id}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

async function issueFor(ctx, prefix = 'ARE') {
  const source = await seedApprovalTag(ctx, prefix);
  const issue = await createIssue(ctx, source.tag);
  return { ...issue, tag: source.tag, serial: source.serial };
}

export const approvalReturn = {
  feature: 'approval-return',
  title: 'ExtraTran → Approval Rtn (TR_APR_ISU, APR RTN; shared bar cases in voucher-shell)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/tour-return/page.tsx',
    'web/apps/web/components/ApprovalVoucherForm.tsx',
    'web/apps/web/components/ApprovalGrid.tsx',
    'web/apps/web/components/ApprovalReturnSource.tsx',
    'web/apps/api/src/modules/tour/approvalVoucher.ts',
    'web/apps/api/src/modules/tour/approvalEntry.ts',
    'web/apps/api/src/modules/tour/approvalRows.ts',
    'web/apps/api/src/modules/tour/approvalPartReturn.ts',
    'web/apps/web/components/ApprovalPartReturnConfirm.tsx',
    'web/apps/api/src/modules/tour/approvalTypes.ts',
    'web/apps/api/src/modules/tour/approvalBill.ts',
    'web/apps/api/src/routes/approval.ts',
    'web/apps/web/test/features/modules/approvalReturn.mjs',
    'web/apps/web/test/features/modules/tagFormRows.mjs',
    'web/apps/web/test/features/modules/approvalFormKeys.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    companySettings: 'catalogue defaults; every return starts from a real screen-created issue',
  },
  cases: [
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Approval Return' },
      open: openByHeading('/txn/tour-return', 'Approval Return'),
      grant: ['Sales', 'Approval Rtn'],
    }),
    ...approvalReturnC5Cases({
      C,
      issueFor,
      openApproval,
      prepareReturn,
      isApi,
      YEAR,
      seedApprovalTag,
      fillIssue,
      saveApproval,
    }),
    ...returnFormCases(C),
    ...returnRowCases(C),
    blankEnterHelpCase(C, {
      source: 'TR_APR_ISU.cs:7355, :7467 (the return form)',
      boxes: [
        ['/txn/tour-return', 'Party Code', 'label'],
        ['/txn/tour-return', 'Employee Code', 'label'],
      ],
    }),
    C(
      'b249.imports-rate-master-rate',
      'T03',
      'mutation',
      'B249 (final QA Q2-03): an issue priced from RATE_MAST (TR_APR_ISU.cs:5073-5111: GR_RATE 70420 / 10 = 7042.00, ItAmt 35,210, NetAmt 35,710) comes back through the Isu No import with that rate and those amounts (tIsuNo_KeyDown :7599-7774), and the return saves them on APR_DETL, its one row worked by the import (:7814-7815).',
      async (ctx) => {
        const rated = await seedRatedApprovalTag(ctx, 'ARR', businessToday());
        try {
          const { page } = await openApproval(ctx);
          await page.setViewportSize({ width: 1366, height: 768 });
          await fillIssue(page, rated.tag, 'rated issue');
          await waitForTagRate(page, '7042');
          const issued = await saveApproval(page);
          assert.equal(issued.status(), 201, await issued.text());
          const issue = { voucherNo: String((await issued.json()).voucherNo), tag: rated.tag };
          const returned = await createReturn(ctx, issue, 'rated return');
          await returned.page.setViewportSize({ width: 1366, height: 768 });
          await ctx.shot(returned.page, 'b249-return-imported');
          const amounts = (book, no) =>
            ctx.rows(
              `SELECT "ITM_RATE"::float8 rate,"ITM_AMT"::float8 amount,"LBR_AMT"::float8 labour,"NET_AMT"::float8 net
                 FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
              book,
              no,
            );
          const expected = [{ rate: 7042, amount: 35210, labour: 500, net: 35710 }];
          const issueRows = await amounts(ISSUE_BOOK, issue.voucherNo);
          const returnRows = await amounts(RETURN_BOOK, returned.voucherNo);
          assert.deepEqual(issueRows, expected);
          assert.deepEqual(returnRows, expected);
          return {
            observation: `issue ${issue.voucherNo} and return ${returned.voucherNo} both carry ItRate 7042, ItAmt 35210; NetAmt 35710`,
            expected: expected[0],
            database: { issueRows, returnRows },
            downstream: await tagState(ctx, rated.tag),
          };
        } finally {
          await rated.cleanup();
        }
      },
    ),
    C(
      'loose-n.return-keeps-id',
      'T07',
      'mutation',
      'U225: a loose piece issued from the TagNo help is saved as TAG_NO N with its id (TR_APR_ISU.cs:6192-6201); the return imports that line with its id (:7599-7774) and writes MAIN_STOCK N + under the same VCH_SRNO (Ac_Stock.cs:60-72), so the piece is in stock again and back in the Approval Isu TagNo help.',
      async (ctx) => {
        const gross = 4.321;
        const issue = await issueLoosePiece(ctx, gross);
        const { page, voucherNo } = await createReturn(ctx, issue, 'loose return');
        const stock = await approvalStock(ctx, RETURN_BOOK, voucherNo);
        const lines = await approvalRows(ctx, RETURN_BOOK, voucherNo);
        assert.deepEqual(
          stock.map((row) => [row.tag, row.serial, row.sign]),
          [['N', issue.id, '+']],
        );
        assert.deepEqual(
          lines.map((row) => [row.tag, row.serial]),
          [['N', issue.id]],
        );
        await openApproval(ctx, 'issue', { page });
        await label(page, 'TagNo line 1').focus();
        await label(page, 'TagNo line 1').press('Enter');
        const help = page.getByTestId('lookup-help');
        await help.waitFor({ timeout: 8000 });
        const back = await help
          .locator('tr[data-row]')
          .filter({ hasText: String(gross) })
          .count();
        await page.keyboard.press('Escape');
        assert.equal(back, 1, 'the returned piece is in the TagNo help again');
        return {
          observation: `issue ${issue.voucherNo} id ${issue.id}; return ${voucherNo} MAIN_STOCK ${JSON.stringify(stock)}; help rows for it ${back}`,
          expected: { stock: [['N', issue.id, '+']], back: 1 },
          database: { stock, lines },
          downstream: { inHelp: back },
        };
      },
    ),
    C(
      'partial.loose-weight-and-the-rest',
      'T07',
      'mutation',
      'TR_APR_ISU.cs:3465-3627: the weights of an imported loose line can be typed over; Save writes the typed weights to APR_DETL and MAIN_STOCK + and closes the issue line completely (:6412-6417, ISU_REC Y, no balance kept). The rest comes back as a row typed by hand without an issue (:5224-5262, :6156-6258). 12.5 out, 5 back, then 7.5 back.',
      async (ctx) => {
        const issue = await issueLoosePiece(ctx, 12.5);
        const page = await prepareReturn(ctx, issue);
        const type = async (name, value) => {
          await label(page, name).fill(value);
          await label(page, name).press('Tab');
        };
        await type('GrWt line 1', '5');
        for (let i = 0; i < 50 && Number(await label(page, 'NetWt line 1').inputValue()) !== 5; i++)
          await page.waitForTimeout(100);
        assert.equal(Number(await label(page, 'NetWt line 1').inputValue()), 5);
        // The web asks first, naming what will no longer be offered (owner decision; the desktop closes the line silently).
        const ask = page.getByRole('alertdialog', { name: 'Confirm part return', exact: true });
        const asked = await saveApproval(page, 'return');
        assert.equal(asked.status(), 409, await asked.text());
        await ask.waitFor();
        const question = await ask.innerText();
        assert.match(question, /7\.500/);
        await ask.getByRole('button', { name: 'No', exact: true }).click();
        await ask.waitFor({ state: 'detached' });
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'GrWt line 1',
        );
        assert.deepEqual(
          (await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo)).map((row) => row.received),
          ['N'],
          'No saves nothing',
        );
        const first = await savePartReturn(page);
        assert.equal(first.status(), 201, await first.text());
        const firstNo = String((await first.json()).voucherNo);
        const source = await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo);
        assert.deepEqual(
          source.map((row) => row.received),
          ['Y'],
        );
        // The rest, typed by hand.
        await openApproval(ctx, 'return', { page });
        await fillDate(page, DAY);
        await pick(label(page, 'Party Code'), PARTIES.local.code);
        await pick(label(page, 'Employee Code'), EMPLOYEE);
        await pick(label(page, 'ItCode line 1'), ITEMS.gold.code);
        await type('GrWt line 1', '7.5');
        await type('Touch line 1', '100');
        const second = await saveApproval(page, 'return');
        assert.equal(second.status(), 201, await second.text());
        const secondNo = String((await second.json()).voucherNo);
        const stock = [
          ...(await approvalStock(ctx, RETURN_BOOK, firstNo)),
          ...(await approvalStock(ctx, RETURN_BOOK, secondNo)),
        ].map((row) => [row.sign, row.net, row.fine]);
        assert.deepEqual(stock, [
          ['+', 5, 5],
          ['+', 7.5, 7.5],
        ]);
        return {
          observation: `issue ${issue.voucherNo} 12.5: return ${firstNo} 5, hand-typed return ${secondNo} 7.5; the issue line is closed by the first`,
          expected: { stock: [5, 7.5], received: 'Y' },
          database: { source },
          downstream: { stock },
        };
      },
    ),
    C(
      'karigar.loose-piece-and-partial-return',
      'T07',
      'mutation',
      'V17-02: KrNwt = GrWt - the karigar less weight, a cell of its own (NextDm TR_APR_ISU.cs:3975, :4071-4078, col 43 from KR_OTH_WT :5121), KrFine = KrNwt with no karigar touch (:4144-4155). A loose piece of 5 whose tag row has no karigar weight, issued at 6, saves 6 / 6; 4 of it taken back saves 4 / 4.',
      async (ctx) => {
        const issue = await issueLoosePiece(ctx, 5, '6');
        const issued = await karigarRows(ctx, ISSUE_BOOK, issue.voucherNo);
        assert.deepEqual(issued, [[6, 6, 6]], 'issue: GrWt, KrNwt, KrFine');
        const page = await prepareReturn(ctx, issue);
        await label(page, 'GrWt line 1').fill('4');
        await label(page, 'GrWt line 1').press('Tab');
        const response = await savePartReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const no = String((await response.json()).voucherNo);
        const returned = await karigarRows(ctx, RETURN_BOOK, no);
        assert.deepEqual(returned, [[4, 4, 4]], 'return: GrWt, KrNwt, KrFine');
        const source = await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo);
        assert.equal(source[0].received, 'Y');
        return {
          observation: `issue ${issue.voucherNo} saved 6 / 6 / 6, return ${no} 4 / 4 / 4`,
          expected: { issued: [6, 6, 6], returned: [4, 4, 4] },
          database: { issued, returned },
          downstream: { stock: await approvalStock(ctx, RETURN_BOOK, no) },
        };
      },
    ),
    C(
      'enter.date-to-isu-no-and-grid-fit',
      'T17',
      'read-only',
      'U259, U261: TR_APR_ISU.cs:7233-7242 (Vch Date Enter is {tab}, Isu No is the next stop on the return), :7599-7616 (a pick fills Isu No, Enter imports); the grid shows the whole tag and item, reaches Fine at 1366x768 and Total Pcs counts filled rows only.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARU');
        const { page } = await openApproval(ctx, 'return');
        await page.setViewportSize({ width: 1366, height: 768 });
        const active = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
        await label(page, 'Vch No').focus();
        await label(page, 'Vch No').press('Enter');
        assert.equal(await active(), 'Vch Date');
        await label(page, 'Vch Date').press('Enter');
        assert.equal(await active(), 'Isu No', 'Vch Date goes to Isu No on the return');
        await fillDate(page, DAY);
        await pick(label(page, 'Employee Code'), EMPLOYEE);
        await pickIssue(page, issue);
        await page.waitForFunction(
          (tag) => document.querySelector('input[aria-label="TagNo line 1"]')?.value === tag,
          issue.tag,
        );
        assert.equal(
          await label(page, 'Total Pcs').inputValue(),
          '1',
          'the empty line is not counted',
        );
        const box = async (name) => (await label(page, name).boundingBox()) ?? { x: 0, width: 0 };
        const tag = await box('TagNo line 1');
        const item = await box('ItCode line 1');
        const fine = await page
          .locator('.desk-items.tall table.grid thead th', { hasText: 'Fine' })
          .boundingBox();
        assert.ok(tag.width >= 90, `the tag cell shows its text, ${tag.width}px wide`);
        assert.ok(item.width >= 70, `the item cell shows its code, ${item.width}px wide`);
        assert.ok(
          fine && fine.x + fine.width <= 1366,
          `Fine is inside the 1366px window, at ${fine?.x}`,
        );
        await ctx.shot(page, 'approval-return-grid-fit');
        return {
          observation: `Vch Date Enter went to Isu No; tag ${Math.round(tag.width)}px, item ${Math.round(item.width)}px, Fine column right edge ${Math.round((fine?.x ?? 0) + (fine?.width ?? 0))}px; Total Pcs 1`,
          expected: 'Isu No, readable tag and item, Fine on screen, Total Pcs 1',
        };
      },
    ),
    C(
      'b38.next-voucher-number',
      'T01',
      'read-only',
      'B38: CLEAR_DATA writes the book next number into tVchNo (TR_APR_ISU.cs): a new return opens with Vch No holding it as its value, at 1366x768.',
      async (ctx) => {
        const { page } = await openApproval(ctx, 'return');
        await page.setViewportSize({ width: 1366, height: 768 });
        const [row] = await ctx.rows(
          `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${RETURN_BOOK}'`,
        );
        const want = String(row.n).padStart(5, '0');
        const box = label(page, 'Vch No');
        for (let i = 0; i < 60 && (await box.inputValue()) !== want; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), want, 'Vch No holds the next number on open');
        // B244: Cancel (CLEAR_DATA, TR_APR_ISU.cs:5697-5768) writes the next number again, never an empty box.
        await box.fill('');
        await page.getByTestId('approval-return-new').click();
        for (let i = 0; i < 60 && (await box.inputValue()) !== want; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), want, 'Vch No holds the next number after Cancel');
        await ctx.shot(page, 'next-number');
        return {
          observation: `Vch No showed ${want}, also after Cancel`,
          expected: 'the next number as the box value',
        };
      },
    ),
    C(
      'entry.desktop-book',
      'T01',
      'read-only',
      "MDI_FORM.cs:8312-8317 calls CurBookHelp('APR RTN'); TR_APR_ISU.cs:5669-5677 shows Isu No for inward books.",
      async (ctx) => {
        const { page, book } = await openApproval(ctx, 'return');
        const values = await book
          .locator('option')
          .evaluateAll((o) => o.map((x) => x.getAttribute('value')).filter(Boolean));
        assert.deepEqual(values, [RETURN_BOOK]);
        assert.ok(await label(page, 'Isu No').isVisible());
        await ctx.shot(page, 'entry');
        return { observation: `book ${values.join(',')}, Isu No visible`, expected: RETURN_BOOK };
      },
    ),
    C(
      'source.loads-open-lines',
      'T02',
      'read-only',
      "TR_APR_ISU.cs:4741-4760 loads APR ISU rows with ISU_REC='N' into Approval Rtn.",
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARL');
        const page = await prepareReturn(ctx, issue);
        await stoneNameHeading(page);
        const first = await page.locator('.desk-items.tall thead th').allInnerTexts();
        assert.deepEqual(first.slice(0, 2), ['Sr', 'Orig Sr'], 'U485');
        assert.equal(await label(page, 'TagNo line 1').inputValue(), issue.tag);
        assert.equal(Number(await label(page, 'NetWt line 1').inputValue()), 10);
        return { observation: `loaded ${issue.tag}`, expected: 'one open source line' };
      },
    ),
    C(
      'formula.source-fine',
      'T03',
      'read-only',
      'TR_APR_ISU copies ITM_FINE from the selected issue; 10.000 × 91.6 / 100 = 9.160.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARF');
        const page = await prepareReturn(ctx, issue);
        await page.getByText(/Fine 9\.16(?:0)? g/).waitFor();
        return { observation: 'return fine 9.16 g', expected: 9.16 };
      },
    ),
    C(
      'refusal.missing-source',
      'T04',
      'read-only',
      "TR_APR_ISU.cs:7599-7620: Isu No is read-only (:2296), so it holds only what the picker or a saved return put there; Enter on it with no open APR ISU line (ISU_REC='N') for that issue, or with nothing chosen, reopens the pending-issue list instead of loading anything.",
      async (ctx) => {
        // Nothing chosen: Enter on the empty box opens the list.
        const { page } = await openApproval(ctx, 'return');
        const box = label(page, 'Isu No');
        assert.equal(await box.getAttribute('readonly'), '');
        await box.focus();
        const [response] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-issues')),
          box.press('Enter'),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const help = page.getByRole('dialog', { name: 'Pending Approval Issues', exact: true });
        await help.waitFor();
        // U332: Esc and Close both leave the cursor in Isu No.
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.ok(await box.evaluate((el) => el === document.activeElement), 'Esc: Isu No');
        await box.press('Enter');
        await help.waitFor();
        await help.getByRole('button', { name: 'Close', exact: true }).click();
        await help.waitFor({ state: 'detached' });
        assert.ok(await box.evaluate((el) => el === document.activeElement), 'Close: Isu No');
        assert.equal(await box.inputValue(), '');
        assert.equal(await label(page, 'TagNo line 1').inputValue(), '');
        // An issue with nothing left open: a saved return that took its only line still holds the issue's number;
        // Enter there loads no line and offers the list, which no longer names that issue.
        const issue = await issueFor(ctx, 'ARM');
        const returned = await createReturn(ctx, issue, 'missing source');
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const saved = label(returned.page, 'Isu No');
        assert.equal(await saved.inputValue(), issue.voucherNo);
        await saved.focus();
        const [source, pending] = await Promise.all([
          returned.page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/source')),
          returned.page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-issues')),
          saved.press('Enter'),
        ]);
        assert.equal(source.status(), 200, await source.text());
        assert.deepEqual((await source.json()).lines, []);
        assert.equal(pending.status(), 200, await pending.text());
        const closed = returned.page.getByRole('dialog', {
          name: 'Pending Approval Issues',
          exact: true,
        });
        await closed.waitFor();
        assert.equal(
          await closed
            .locator(`tr[data-row-key="${YEAR}/${ISSUE_BOOK}/${issue.voucherNo}"]`)
            .count(),
          0,
        );
        await closed.getByRole('button', { name: 'Close', exact: true }).click();
        assert.equal(await saved.inputValue(), issue.voucherNo);
        assert.equal(await label(returned.page, 'TagNo line 1').inputValue(), issue.tag);
        return {
          observation:
            'no open lines (nothing chosen, or the issue already returned): the pending-issue list opened and nothing was loaded',
          expected: 'the picker, zero loaded rows',
          database: { rows: await approvalRows(ctx, RETURN_BOOK, returned.voucherNo) },
        };
      },
    ),
    C(
      'refusal.duplicate-source',
      'T04',
      'refusal',
      'TR_APR_ISU.cs:4817-4824 refuses a repeated selected tag with exactly "Duplicate Tag No".',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARDU');
        const answer = await issue.page.evaluate(
          async ({ issueBook, returnBook, year, day, voucherNo, tag, serial }) => {
            const response = await fetch('/api/tour/return', {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                coBook: returnBook,
                origBook: issueBook,
                origYear: year,
                origVchNo: voucherNo,
                vchDate: day,
                partyAc: 'E2ELOC',
                empCode: 'E01',
                lines: [
                  { origSrNo: 1, itCode: 'GLD22', tagNo: tag, vchSrno: serial },
                  { origSrNo: 1, itCode: 'GLD22', tagNo: tag, vchSrno: serial },
                ],
              }),
            });
            return { status: response.status, body: await response.json() };
          },
          {
            issueBook: ISSUE_BOOK,
            returnBook: RETURN_BOOK,
            year: YEAR,
            day: DAY,
            voucherNo: issue.voucherNo,
            tag: issue.tag,
            serial: issue.serial,
          },
        );
        assert.equal(answer.status, 400);
        assert.equal(answer.body.message, 'Duplicate Tag No');
        const writes = await ctx.rows(
          `SELECT count(*)::int rows FROM "APR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='TRR' AND "ISU_NO"=$2`,
          issue.voucherNo,
        );
        assert.deepEqual(writes, [{ rows: 0 }]);
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        return {
          observation: answer.body.message,
          expected: 'Duplicate Tag No and no write',
          database: { writes },
        };
      },
    ),
    C(
      'create.desktop-write-set',
      'T05',
      'mutation',
      "TR_APR_ISU.cs:6412-6421 marks the source ISU_REC='Y', clears BAR APR_ISU/APP_TRFR and Apr_Rtn_Stk writes I/+.",
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARC');
        const returned = await createReturn(ctx, issue);
        const rows = await approvalRows(ctx, RETURN_BOOK, returned.voucherNo);
        const stock = await approvalStock(ctx, RETURN_BOOK, returned.voucherNo);
        assert.deepEqual(
          rows.map((r) => [r.book, r.type, r.inout, r.tag, r.serial, r.fine]),
          [['APR RTN', 'TRR', 'I', issue.tag, issue.serial, 9.16]],
        );
        assert.deepEqual(
          stock.map((r) => [r.book, r.type, r.tr, r.sign]),
          [['APR RTN', 'TRR', 'I', '+']],
        );
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'N', transfer: 'N', balance: 1 });
        const source = await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo);
        assert.equal(source[0].received, 'Y');
        await ctx.shot(returned.page, 'created');
        return {
          observation: returned.voucherNo,
          expected: 'APR RTN + I/+ + source closed',
          database: { rows, stock },
          downstream: { source },
        };
      },
    ),
    notApplicable(
      'settlement',
      'T06',
      'TR_APR_ISU and Ac_Stock.Apr_Rtn_Stk write no AC_DATA.',
      'Approval return restores custody only and has no tender branch.',
    ),
    C(
      'reopen.lossless',
      'T07',
      'mutation',
      'TR_APR_ISU.cs:5788-5981 DISPLAY_DATA restores Isu No, party, employee and returned lines.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARO');
        const returned = await createReturn(ctx, issue, 'return reopen');
        await returned.page.getByTestId('approval-return-new').click();
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const [header] = await ctx.rows(
          `SELECT to_char("VCH_TIME",'HH24:MI:SS') clock FROM "APR_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='TRR' AND "VCH_NO"=$2`,
          returned.voucherNo,
        );
        assert.equal(await label(returned.page, 'Vch No').inputValue(), returned.voucherNo);
        assert.equal(await label(returned.page, 'Party Name').inputValue(), 'E2E LOCAL CUSTOMER');
        assert.equal(await label(returned.page, 'Employee Name').inputValue(), 'APPROVAL EMPLOYEE');
        assert.equal(await label(returned.page, 'Vch Time').inputValue(), header.clock);
        assert.equal(await label(returned.page, 'Isu No').inputValue(), issue.voucherNo);
        assert.equal(await label(returned.page, 'TagNo line 1').inputValue(), issue.tag);
        assert.equal(await label(returned.page, 'Vch Desc').inputValue(), 'RETURN REOPEN');
        return {
          observation: `reopened ${returned.voucherNo}`,
          expected: 'source and returned row',
          database: { rows: await approvalRows(ctx, RETURN_BOOK, returned.voucherNo) },
          downstream: { loaded: true },
        };
      },
    ),
    C(
      'edit.unchanged',
      'T08',
      'mutation',
      'An unchanged versioned Approval Rtn save preserves its APR, stock and source rows.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARU');
        const returned = await createReturn(ctx, issue);
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const before = {
          rows: await approvalRows(ctx, RETURN_BOOK, returned.voucherNo),
          stock: await approvalStock(ctx, RETURN_BOOK, returned.voucherNo),
          source: await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo),
        };
        const response = await saveApproval(returned.page, 'return', 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const after = {
          rows: await approvalRows(ctx, RETURN_BOOK, returned.voucherNo),
          stock: await approvalStock(ctx, RETURN_BOOK, returned.voucherNo),
          source: await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo),
        };
        assert.deepEqual(after, before);
        return {
          observation: 'unchanged return kept rows',
          expected: 'identical footprint',
          database: { before, after },
          downstream: { unchanged: true },
        };
      },
    ),
    C(
      'edit.description',
      'T09',
      'mutation',
      'TR_APR_ISU edit rewrites the same return and reapplies source/BAR effects without DELETE_DATA.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARM');
        const returned = await createReturn(ctx, issue);
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        await label(returned.page, 'Vch Desc').fill('return changed');
        const response = await saveApproval(returned.page, 'return', 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const rows = await approvalRows(ctx, RETURN_BOOK, returned.voucherNo);
        assert.equal(rows[0].description, 'RETURN CHANGED');
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'N', transfer: 'N', balance: 1 });
        return {
          observation: 'return description changed',
          expected: 'RETURN CHANGED',
          database: { rows },
          downstream: await tagState(ctx, issue.tag),
        };
      },
    ),
    C(
      'delete.reopens-source',
      'T10',
      'mutation',
      "TR_APR_ISU.cs:6674-6680 restores source ISU_REC='N' and BAR_DETL.APR_ISU='Y' when an APR RTN is deleted.",
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARD');
        const returned = await createReturn(ctx, issue);
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const confirmed = new Promise((resolve) => {
          returned.page.once('dialog', (dialog) => {
            assert.equal(dialog.message(), 'Are You Sure To Delete This Voucher now?');
            resolve(dialog.message());
          });
        });
        const [response] = await Promise.all([
          returned.page.waitForResponse((r) =>
            isApi(r, 'DELETE', `/tour/return/${returned.voucherNo}`),
          ),
          returned.page.getByTestId('approval-return-delete').click(),
        ]);
        await confirmed;
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(await approvalRows(ctx, RETURN_BOOK, returned.voucherNo), []);
        assert.equal((await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo))[0].received, 'N');
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        const audit = await ctx.rows(
          `SELECT "DELETE_USER" "user","AC_NAME" account,"FINE_TYPE" type,
                  "VCH_FINE_CR"::float8 fine FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TRR' AND "VCH_NO"=$2`,
          returned.voucherNo,
        );
        assert.deepEqual(audit, [
          { user: USERS.admin.user, account: 'E2E LOCAL CUSTOMER', type: 'G', fine: 10 },
        ]);
        return {
          observation: 'return deleted/source reopened',
          expected: 'pending approval',
          database: { audit },
          downstream: await tagState(ctx, issue.tag),
        };
      },
    ),
    C(
      'delete.issue-line-gone',
      'T10',
      'mutation',
      'ART-042, TR_APR_ISU.cs:6101-6103, :6664-6670: a return whose issue line is gone is deleted like any other; the piece stays in stock once.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARG');
        const returned = await createReturn(ctx, issue);
        // Its number is free again, so nothing of it may stay behind.
        for (const table of ['APR_DATA', 'APR_DETL', 'APR_IDTL', 'MAIN_STOCK', 'REMARK_DATA'])
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            ctx.tenantId,
            ISSUE_BOOK,
            issue.voucherNo,
          );
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const [response] = await Promise.all([
          returned.page.waitForResponse((r) =>
            isApi(r, 'DELETE', `/tour/return/${returned.voucherNo}`),
          ),
          returned.page.getByTestId('approval-return-delete').click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(await approvalRows(ctx, RETURN_BOOK, returned.voucherNo), []);
        const state = await tagState(ctx, issue.tag);
        assert.equal(state.balance, 1);
        return {
          observation: 'return without its issue line deleted',
          expected: 'the tag in stock once',
          database: { state },
          downstream: {},
        };
      },
    ),
    C(
      'rights.print-denied',
      'T11',
      'refusal',
      'TR_APR_ISU.cs:6712-6717 requires the Approval Rtn UserPrint right.',
      async (ctx) => {
        await ensureViewerRight(ctx);
        const issue = await issueFor(ctx, 'ARP');
        const returned = await createReturn(ctx, issue);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        const source = await viewer.page.request.get(
          `/api/tour/${issue.voucherNo}/lines?coBook=TUR`,
        );
        assert.equal(source.status(), 200, await source.text());
        const answer = await viewer.page.request.get(
          `/api/tour/return/${returned.voucherNo}/print?coBook=TRR&format=html`,
        );
        assert.equal(answer.status(), 403);
        assert.equal((await tagState(ctx, issue.tag)).balance, 1);
        return {
          observation: 'view-only user refused return print',
          expected: 403,
          database: { balance: 1 },
        };
      },
    ),
    C(
      'concurrency.stale-edit',
      'T12',
      'refusal',
      'D17 hardening rejects the second editor after a return was changed in another session.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARX');
        const returned = await createReturn(ctx, issue);
        const second = await ctx.session(as(USERS.admin.user, 'approval-return-second'));
        await openApproval(ctx, 'return', second);
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        await reopenApproval(second.page, 'return', returned.voucherNo);
        await label(returned.page, 'Vch Desc').fill('first return wins');
        assert.equal((await saveApproval(returned.page, 'return', 'PUT')).status(), 200);
        await label(second.page, 'Vch Desc').fill('stale return');
        const stale = await saveApproval(second.page, 'return', 'PUT');
        assert.equal(stale.status(), 409, await stale.text());
        return {
          observation: 'second return editor received 409',
          expected: 'voucher-version-conflict',
          database: { rows: await approvalRows(ctx, RETURN_BOOK, returned.voucherNo) },
        };
      },
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'A replayed Approval Return save answers with the first result and leaves exactly one return voucher.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARRP');
        const page = await prepareReturn(ctx, issue);
        await label(page, 'Vch Desc').fill('replayed approval return');
        const first = await saveApproval(page, 'return');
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
        const rows = await approvalRows(ctx, RETURN_BOOK, result.voucherNo);
        assert.equal(rows.length, 1, `rows ${JSON.stringify(rows)}`);
        return {
          observation: `the replay answered ${replay.status()} with the first body`,
          expected: 'the first answer again; exactly one return voucher',
          database: { rows },
          downstream: await tagState(ctx, issue.tag),
        };
      },
    ),
    C(
      'rollback.last-write-fault',
      'T14',
      'mutation',
      'TR_APR_ISU.cs:6412-6431 closes the source line (ISU_REC=Y), restores the tag and writes REMARK_DATA in the same save; a fault on REMARK_DATA, the last write, must leave the source pending and the tag out, and the same screen then saves.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARF');
        const remark = 'rollback probe return';
        const page = await prepareReturn(ctx, issue);
        await label(page, 'Vch Desc').fill(remark);
        const before = await approvalWriteCounts(ctx);
        const failed = await withRemarkFault(ctx, RETURN_BOOK, remark, () =>
          saveApproval(page, 'return'),
        );
        assert.ok(failed.status() >= 400, `the faulted save answered ${failed.status()}`);
        assert.deepEqual(await approvalWriteCounts(ctx), before);
        const [source] = await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo);
        assert.equal(source.received, 'N');
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        const retried = await saveApproval(page, 'return');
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
        assert.equal((await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo))[0].received, 'Y');
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'N', transfer: 'N', balance: 1 });
        return {
          observation: `faulted return ${failed.status()} kept nothing; retry saved ${voucherNo}`,
          expected: 'source pending and tag out after the fault; one complete return after retry',
          database: { before, delta },
          downstream: await tagState(ctx, issue.tag),
        };
      },
    ),
    C(
      'config.lock-date',
      'T15',
      'refusal',
      'TR_APR_ISU.cs:6036-6041 refuses an APR RTN dated on or before the lock date with the desktop text.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARK');
        const page = await prepareReturn(ctx, issue);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          TENANT,
          DAY,
        );
        try {
          const response = await saveApproval(page, 'return');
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
        assert.deepEqual(await tagState(ctx, issue.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        return {
          observation: 'locked return refused',
          expected: 'source remains pending',
          database: await tagState(ctx, issue.tag),
        };
      },
    ),
    C(
      'print.apr-bill',
      'T16',
      'output',
      'TR_APR_ISU.cs:6742,6771-6772 selects AprBill for APR RTN too; AprBill.spec.json binds the same APR tables.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARB');
        const returned = await createReturn(ctx, issue, 'return print');
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const [popup] = await Promise.all([
          returned.page.waitForEvent('popup'),
          returned.page.getByTestId('approval-return-print').click(),
        ]);
        await popup.waitForLoadState();
        const html = await popup.content();
        await ctx.shot(popup, 'apr-return-bill');
        await popup.close();
        for (const text of [
          'Approval Return',
          'ORIGINAL',
          'Item Name',
          issue.tag,
          'Total :',
          'RETURN PRINT',
          'Party signature.',
        ])
          assert(html.includes(text), `AprBill contains ${text}`);
        await assertPrintedLine(ctx, html, issue.tag, 'TRR');
        return {
          observation: `AprBill ${html.length} bytes`,
          expected: 'APR RTN AprBill layout',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_APR_ISU &Save applies to APR RTN; Alt+S invokes the marked return save.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARS');
        const page = await prepareReturn(ctx, issue);
        const [response] = await Promise.all([
          page.waitForResponse((r) => isApi(r, 'POST', '/tour/return')),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        assert.equal((await tagState(ctx, issue.tag)).balance, 1);
        return {
          observation: 'Alt+S returned the tag',
          expected: 'I/+ return',
          database: await tagState(ctx, issue.tag),
          downstream: { returned: true },
        };
      },
    ),
    C(
      'journey.partial-return',
      'T18',
      'mutation',
      'KB_transaction.md:331-357 and TR_APR_ISU.cs:6412-6421: return selected tags and leave the rest pending.',
      async (ctx) => {
        const one = await seedApprovalTag(ctx, 'ARJ');
        const two = await seedApprovalTag(ctx, 'ARJ');
        const { page } = await openApproval(ctx);
        await fillIssue(page, one.tag, 'partial return source');
        const second = label(page, 'TagNo line 2');
        await second.fill(two.tag);
        await second.locator('xpath=..').getByText(two.tag, { exact: false }).first().waitFor();
        await second.press('Enter');
        const issueResponse = await saveApproval(page);
        assert.equal(issueResponse.status(), 201, await issueResponse.text());
        const issueResult = await issueResponse.json();
        const issue = { voucherNo: String(issueResult.voucherNo), tag: one.tag };
        const returnPage = await prepareReturn(ctx, issue);
        await removeRow(returnPage, 2);
        const response = await saveApproval(returnPage, 'return');
        assert.equal(response.status(), 201, await response.text());
        assert.deepEqual(await tagState(ctx, one.tag), { apr: 'N', transfer: 'N', balance: 1 });
        assert.deepEqual(await tagState(ctx, two.tag), { apr: 'Y', transfer: 'N', balance: 0 });
        const source = await approvalRows(ctx, ISSUE_BOOK, issue.voucherNo);
        assert.deepEqual(
          source.map((r) => [r.tag, r.received]),
          [
            [one.tag, 'Y'],
            [two.tag, 'N'],
          ],
        );
        return {
          observation: `${one.tag} returned; ${two.tag} pending`,
          expected: 'partial source closure',
          database: { source },
          downstream: {
            returned: await tagState(ctx, one.tag),
            pending: await tagState(ctx, two.tag),
          },
        };
      },
    ),
    C(
      'source.pending-issue-picker',
      'T02',
      'read-only',
      "G27: btnIsuNo_Click (TR_APR_ISU.cs:7572-7589) lists the APR ISU vouchers that still have ISU_REC='N' lines with their count (TagQty), year and book.",
      async (ctx) => {
        const one = await seedApprovalTag(ctx, 'ARQ');
        const two = await seedApprovalTag(ctx, 'ARQ');
        const { page } = await openApproval(ctx);
        await fillIssue(page, one.tag, 'picker source');
        const second = label(page, 'TagNo line 2');
        await second.fill(two.tag);
        await second.locator('xpath=..').getByText(two.tag, { exact: false }).first().waitFor();
        await second.press('Enter');
        const saved = await saveApproval(page);
        assert.equal(saved.status(), 201, await saved.text());
        const issue = { voucherNo: String((await saved.json()).voucherNo), tag: one.tag };
        const returnPage = await prepareReturn(ctx, issue);
        await removeRow(returnPage, 2);
        assert.equal((await saveApproval(returnPage, 'return')).status(), 201);
        await returnPage.getByTestId('approval-return-new').click();
        await Promise.all([
          returnPage.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-issues')),
          returnPage.getByTestId('approval-return-issue-f1').click(),
        ]);
        const help = returnPage.getByRole('dialog', {
          name: 'Pending Approval Issues',
          exact: true,
        });
        // The list renders after its response arrives; allInnerTexts does not wait for the row.
        await help.locator(`tr[data-row-key="${YEAR}/${ISSUE_BOOK}/${issue.voucherNo}"]`).waitFor();
        // HelpSelect = 0 (TR_APR_ISU.cs:7577): the cursor is on the last issue (U380).
        await returnPage.waitForFunction(() => {
          const rows = document.querySelectorAll(
            '[data-testid="approval-return-issue-help"] button[data-help-row]',
          );
          return rows.length > 0 && document.activeElement === rows[rows.length - 1];
        });
        const cells = await help
          .locator(`tr[data-row-key="${YEAR}/${ISSUE_BOOK}/${issue.voucherNo}"] td`)
          .allInnerTexts();
        assert.deepEqual(cells.slice(1), [
          issue.voucherNo,
          dmy(DAY),
          'E2E LOCAL CUSTOMER',
          '1',
          YEAR,
          ISSUE_BOOK,
        ]);
        return {
          observation: cells.slice(1).join(' | '),
          expected: 'TagQty 1: two went out, one came back',
        };
      },
    ),
    C(
      'source.import-answer-no',
      'T17',
      'read-only',
      'B115 and G28: tIsuNo_KeyDown (TR_APR_ISU.cs:7621-7630) puts the issue party in the Party box, then "All Item In This Voucher Import?"; No leaves the grid for scanning and moves to the party (:7823-7826).',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARN');
        const { page } = await openApproval(ctx, 'return');
        const prompt = await pickIssue(page, issue, { answer: false });
        await page.waitForFunction(
          (code) => document.querySelector('input[aria-label="Party Code"]')?.value === code,
          PARTIES.local.code,
        );
        assert.equal(prompt(), 'All Item In This Voucher Import?');
        assert.equal(await label(page, 'TagNo line 1').inputValue(), '');
        assert.equal(await label(page, 'Isu No').inputValue(), issue.voucherNo);
        return {
          observation: `party ${PARTIES.local.code} from issue ${issue.voucherNo}, nothing imported`,
          expected: 'party set, grid empty',
        };
      },
    ),
    C(
      'scan.tag-across-issues',
      'T05',
      'mutation',
      'G28: the Tag No cell (TR_APR_ISU.cs:4741-4876) finds the party\'s open APR ISU line by tag across all issues when Isu No is blank, refuses a repeat with "Duplicate Tag No", and Save writes each row\'s ISU_NO/ISU_YRCD/ISU_DBCD/ISU_SRNO (:6174-6237) with the header Isu No blank (:6133).',
      async (ctx) => {
        const first = await issueFor(ctx, 'ART');
        const second = await issueFor(ctx, 'ART');
        const { page } = await openApproval(ctx, 'return');
        await page.setViewportSize({ width: 1366, height: 768 });
        try {
          await fillDate(page, DAY);
          const party = label(page, 'Party Code');
          await party.fill(PARTIES.local.code);
          await party
            .locator('xpath=..')
            .getByText(PARTIES.local.code, { exact: false })
            .first()
            .waitFor();
          await party.press('Enter');
          const scan = async (line, tag) => {
            const cell = label(page, `TagNo line ${line}`);
            await cell.fill(tag);
            await Promise.all([
              page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-tags')),
              cell.press('Enter'),
            ]);
          };
          await scan(1, second.tag);
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="ItCode line 1"]')?.value,
          );
          await scan(2, first.tag);
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="ItCode line 2"]')?.value,
          );
          await scan(3, first.tag);
          await page.getByRole('alert').filter({ hasText: 'Duplicate Tag No' }).waitFor();
          assert.equal(await label(page, 'ItCode line 3').inputValue(), '');
          await ctx.shot(page, 'scan-1366');
          const response = await saveApproval(page, 'return');
          assert.equal(response.status(), 201, await response.text());
          const voucherNo = String((await response.json()).voucherNo);
          const rows = await ctx.rows(
            `SELECT d."TAG_NO" tag,d."ISU_NO" no,d."ISU_DBCD" book,d."ISU_YRCD" yr,d."ISU_SRNO"::int sr,
                    h."ISU_NO" header
               FROM "APR_DETL" d JOIN "APR_DATA" h ON h.tenant_id=d.tenant_id AND h."CO_CODE"=d."CO_CODE"
                AND h."LC_CODE"=d."LC_CODE" AND h."CO_YEAR"=d."CO_YEAR" AND h."CO_BOOK"=d."CO_BOOK"
                AND h."VCH_NO"=d."VCH_NO"
              WHERE d.tenant_id=$1 AND d."CO_BOOK"='TRR' AND d."VCH_NO"=$2 ORDER BY d."SR_NO"`,
            voucherNo,
          );
          assert.deepEqual(rows, [
            {
              tag: second.tag,
              no: second.voucherNo,
              book: ISSUE_BOOK,
              yr: YEAR,
              sr: 1,
              header: null,
            },
            {
              tag: first.tag,
              no: first.voucherNo,
              book: ISSUE_BOOK,
              yr: YEAR,
              sr: 1,
              header: null,
            },
          ]);
          const sources = [
            (await approvalRows(ctx, ISSUE_BOOK, first.voucherNo))[0].received,
            (await approvalRows(ctx, ISSUE_BOOK, second.voucherNo))[0].received,
          ];
          assert.deepEqual(sources, ['Y', 'Y']);
          return {
            observation: `return ${voucherNo} closed ${first.voucherNo} and ${second.voucherNo}`,
            expected: 'one return across two issues',
            database: { rows },
            downstream: {
              first: await tagState(ctx, first.tag),
              second: await tagState(ctx, second.tag),
            },
          };
        } finally {
          await page.setViewportSize({ width: 1600, height: 1000 });
        }
      },
    ),
    C(
      'scan.help-list',
      'T02',
      'read-only',
      "G28: a tag with no open line opens the help of the party's open lines (TR_APR_ISU.cs:4756-4777: TagNo, Design, ItName, ItCode, GrWt, NetWt, Mrp, IsuNo, IsuYear, IsuBook, IsuSrNo); a pick fills the row.",
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARH');
        const { page } = await openApproval(ctx, 'return');
        // No Isu No chosen: the scan searches all the party's issues (:4749).
        const party = label(page, 'Party Code');
        await party.fill(PARTIES.local.code);
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: false })
          .first()
          .waitFor();
        await party.press('Enter');
        const cell = label(page, 'TagNo line 1');
        await cell.fill('NOSUCHTAG');
        await cell.press('Enter');
        const help = page.getByRole('dialog', { name: 'Approval Tag Help', exact: true });
        const row = help.locator(`tr[data-row-key="${issue.voucherNo}/1"]`);
        await row.waitFor();
        const cells = await row.locator('td').allInnerTexts();
        assert.equal(cells[1], issue.tag);
        assert.equal(cells[8], issue.voucherNo);
        await row.getByRole('button').click();
        await page.waitForFunction(
          (tag) => document.querySelector('input[aria-label="TagNo line 1"]')?.value === tag,
          issue.tag,
        );
        assert.equal(Number(await label(page, 'NetWt line 1').inputValue()), 10);
        // V17-03: the pick leaves the cursor in TagNo (TEXT_ENTRY.Focus, NextDm TR_APR_ISU.cs:4803); Enter there goes on
        // to TagNo of a new row (:4924-4937).
        const cursorOn = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 5000 },
          );
        await cursorOn('TagNo line 1');
        await page.keyboard.press('Enter');
        await cursorOn('TagNo line 2');
        assert.equal(await label(page, 'TagNo line 1').inputValue(), issue.tag);
        // Closed without a pick, the help gives the cursor back too.
        await page.keyboard.type('NOSUCHTAG');
        await page.keyboard.press('Enter');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await cursorOn('TagNo line 2');
        return {
          observation: `picked ${issue.tag} from the help; the cursor stayed in TagNo and Enter went to line 2`,
          expected: 'row filled, cursor in TagNo, then TagNo of the next row',
        };
      },
    ),
    C(
      'save.clears-and-print-menu',
      'T08',
      'read-only',
      'U224: TR_APR_ISU.cs:6430-6445 BtnSave_Click ends with CLEAR_DATA and BtnPrint_Click; the return is not kept on screen.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARC');
        const returned = await createReturn(ctx, issue, undefined, undefined, { keepMenu: true });
        const { page } = returned;
        await page.getByRole('dialog', { name: 'Print Menu' }).waitFor();
        // CLEAR_DATA writes the book's next number into Vch No (TR_APR_ISU.cs:5697-5786, B244), at once, not later.
        assert.equal(
          await label(page, 'Vch No').inputValue(),
          String(Number(returned.result.vchNo) + 1).padStart(5, '0'),
          'a new voucher number',
        );
        assert.equal(await label(page, 'TagNo line 1').inputValue(), '', 'empty lines');
        assert.equal(await page.getByTestId('approval-return-save').textContent(), 'Save');
        await ctx.shot(page, 'return-save-print-menu');
        await closePrintMenu(page);
        return {
          observation: 'Save cleared the form and opened the Print Menu',
          expected: 'cleared form, Print Menu',
        };
      },
    ),
    C(
      'layout.header-1366',
      'T01',
      'read-only',
      'U06: TR_APR_ISU.cs:1877-1918 keeps Vch No / Vch Date on one row with the book as the banner; on an inward book the Isu No box, its year, book and F1 join that row (:2272-2318, :5671-5677); Location and HD_VCH_NO are hidden (:2206, :2352-2358).',
      async (ctx) => {
        const { page } = await openApproval(ctx, 'return');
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
            isuNo: await box(label(page, 'Isu No')),
            isuYear: await box(label(page, 'Isu Year')),
            isuBook: await box(label(page, 'Isu Book')),
            isuF1: await box(page.getByTestId('approval-return-issue-f1')),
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
          for (const name of ['date', 'isuNo', 'isuYear', 'isuBook'])
            assert.ok(Math.abs(boxes.vchNo.y - boxes[name].y) < 4, `${name} is on the voucher row`);
          assert.equal(await page.getByText('Location', { exact: true }).count(), 0);
          assert.equal(await page.getByLabel('Hidden Vch No', { exact: true }).count(), 0);
          const clipped = await page.evaluate(() =>
            Array.from(
              document.querySelectorAll(
                '[data-testid="approval-return-header"] :is(input, select, button), [role="toolbar"][aria-label="Voucher actions"] :is(input, select, button)',
              ),
            )
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.right > window.innerWidth + 1;
              })
              .map((el) => el.getAttribute('aria-label') || el.textContent || el.tagName),
          );
          assert.deepEqual(clipped, []);
          await ctx.shot(page, 'header-1366');
          return {
            observation: `Vch No y ${Math.round(boxes.vchNo.y)}, Isu No x ${Math.round(boxes.isuNo.x)}; no overlap, nothing clipped`,
            expected: 'one voucher row with the Isu No fields, no overlap, no clipped control',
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
      'U15: on APR RTN too, BtnF1_Click (TR_APR_ISU.cs:6906-6933) lists the book vouchers, Up opens the next voucher (:7202, BtnLast :7282-7310) and the > button does the same.',
      async (ctx) => {
        const first = await createReturn(ctx, await issueFor(ctx, 'ARV'), 'nav return one');
        const second = await createReturn(ctx, await issueFor(ctx, 'ARV'), 'nav return two', {
          page: first.page,
        });
        const { page } = second;
        await page.getByTestId('approval-return-new').click();
        const box = label(page, 'Vch No');
        await box.focus();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/list')),
          box.press('F1'),
        ]);
        const help = page.getByRole('dialog', { name: 'Approval Return Vouchers', exact: true });
        const row = help.locator(`tr[data-row-key="${first.voucherNo}"]`);
        // The list renders after its response arrives; allInnerTexts does not wait for the row.
        await row.waitFor();
        const cells = await row.locator('td').allInnerTexts();
        assert.deepEqual(cells.slice(1, 5), [
          first.voucherNo,
          dmy(DAY),
          'E2E LOCAL CUSTOMER',
          'NAV RETURN ONE',
        ]);
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/return/${first.voucherNo}`)),
          row.getByRole('button').click(),
        ]);
        await page.getByText(`Loaded voucher ${first.voucherNo}`, { exact: true }).waitFor();
        await box.focus();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/return/${second.voucherNo}`)),
          box.press('ArrowUp'),
        ]);
        await page.getByText(`Loaded voucher ${second.voucherNo}`, { exact: true }).waitFor();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/return/${first.voucherNo}`)),
          page.getByTestId('approval-return-previous').click(),
        ]);
        await page.getByText(`Loaded voucher ${first.voucherNo}`, { exact: true }).waitFor();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', `/tour/return/${second.voucherNo}`)),
          page.getByTestId('approval-return-next').click(),
        ]);
        await page.getByText(`Loaded voucher ${second.voucherNo}`, { exact: true }).waitFor();
        return {
          observation: `F1 listed ${first.voucherNo}; Up and > opened ${second.voucherNo}; < back`,
          expected: 'desktop voucher list and neighbour walk on Approval Rtn',
        };
      },
    ),
    C(
      'edit.isu-no-read-only',
      'T09',
      'mutation',
      'tIsuNo, tIsuYrCd and tIsuDbCd are read-only (TR_APR_ISU.cs:2296, :2305, :2314) and only the picker fills them (:7582-7590); DISPLAY_DATA reloads the saved Isu No (:5814) and Save writes it back (:6133), so an edit keeps APR_DATA.ISU_NO, ISU_YRCD and ISU_DBCD.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARZ');
        const returned = await createReturn(ctx, issue, 'keep isu no');
        const header = () =>
          ctx.rows(
            `SELECT "ISU_NO" no,"ISU_YRCD" yr,"ISU_DBCD" book FROM "APR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TRR' AND "VCH_NO"=$2`,
            returned.voucherNo,
          );
        const saved = [{ no: issue.voucherNo, yr: YEAR, book: ISSUE_BOOK }];
        assert.deepEqual(await header(), saved);
        await reopenApproval(returned.page, 'return', returned.voucherNo);
        const box = label(returned.page, 'Isu No');
        assert.equal(await box.inputValue(), issue.voucherNo);
        for (const name of ['Isu No', 'Isu Year', 'Isu Book'])
          assert.equal(
            await label(returned.page, name).getAttribute('readonly'),
            '',
            `${name} is read-only`,
          );
        // Typing does nothing.
        await box.focus();
        await returned.page.keyboard.type('99');
        assert.equal(await box.inputValue(), issue.voucherNo);
        await label(returned.page, 'Vch Desc').fill('keep isu no edited');
        const response = await saveApproval(returned.page, 'return', 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const after = await header();
        assert.deepEqual(after, saved);
        return {
          observation: `Isu No ${issue.voucherNo} read-only and kept by the edit`,
          expected: 'read-only boxes, header source preserved',
          database: { header: after },
          downstream: await tagState(ctx, issue.tag),
        };
      },
    ),
    C(
      'image.tag-picture',
      'T16',
      'read-only',
      "G25: the shared form shows the selected return line's tag picture read only (MSG_RowColChange, TR_APR_ISU.cs:7081-7167) on the APR RTN book too; capture, select and delete are karigar-order only (:5649-5653).",
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARG');
        const png = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE",
             "IMAGE_TYPE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
           VALUES ($1,'01','01','TAG',$2,$3,'T','image/png',$4,$5,'e2e')`,
          TENANT,
          issue.tag,
          issue.serial,
          png.length,
          png,
        );
        // The import already selects line 1, so its picture can be asked for before the cursor is put there.
        const session = await ctx.session();
        const answered = session.page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/image'));
        const page = await prepareReturn(ctx, issue, session);
        await label(page, 'Pcs line 1').focus();
        const answer = await answered;
        assert.equal(answer.status(), 200);
        assert.equal(new URL(answer.url()).searchParams.get('coBook'), RETURN_BOOK);
        const preview = page.getByTestId('approval-image-preview');
        await preview.waitFor();
        assert.equal(await preview.getAttribute('alt'), `Tag ${issue.tag}`);
        assert.ok(await preview.evaluate((img) => img.complete && img.naturalWidth === 1));
        assert.equal(await page.getByTestId('entity-image-select').count(), 0);
        return {
          observation: `return line picture of ${issue.tag} shown before save`,
          expected: 'read-only tag picture on Approval Rtn',
        };
      },
    ),
    C(
      'u285.party-to-tagno-and-next-tagno',
      'T17',
      'read-only',
      'U285 (WIN2-WORKFLOW-1 W1-04): Enter on the party goes to grid row 1 (NextDm TR_APR_ISU.cs:7441-7445), where the cursor is in TagNo: the Orig Sr column is shown but never a stop; a tag found in the last row fills it and the cursor goes to the new row TagNo (:4924-4937). At 1366x768.',
      async (ctx) => {
        const issue = await issueFor(ctx, 'ARU');
        const { page } = await openApproval(ctx, 'return');
        await page.setViewportSize({ width: 1366, height: 768 });
        await fillDate(page, DAY);
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 5000 },
          );
        const party = label(page, 'Party Code');
        await party.fill(PARTIES.local.code);
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: false })
          .first()
          .waitFor();
        await party.press('Enter');
        await at('TagNo line 1');
        await page.keyboard.type(issue.tag);
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-tags')),
          page.keyboard.press('Enter'),
        ]);
        await at('TagNo line 2');
        assert.ok(await label(page, 'ItCode line 1').inputValue());
        await ctx.shot(page, 'u285-return-next-tagno');
        return {
          observation: `Party Enter: TagNo line 1; tag ${issue.tag} Enter: row filled, TagNo line 2`,
          expected: 'no Orig Sr stop; next row TagNo after the tag',
        };
      },
    ),
  ],
};

async function ensureViewerRight(ctx) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
     SELECT $1::text,'01','01',$2::text,'Sales','Approval Rtn','Y','N','N','N'
      WHERE NOT EXISTS (SELECT 1 FROM "USER_SET" WHERE tenant_id=$1::text AND "USER_NAME"=$2::text AND "MAIN_MENU"='Sales' AND "SUB_MENU"='Approval Rtn')`,
    TENANT,
    USERS.printViewer.user,
  );
}
