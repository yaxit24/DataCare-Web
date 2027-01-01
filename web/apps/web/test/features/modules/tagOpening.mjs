import { settingsClerkReadCase } from './settingsClerkRead.mjs';
import { closePrintMenu } from './printMenu.mjs';
import { acceptQuestions, withoutRights } from './pinnedRefusal.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { newRow, withTagColumns } from './gridRows.mjs';
import { tagOpeningC5Cases } from './tagScreensC5.mjs';
import { nextTagNumber } from '../tagNumbers.mjs';
import assert from 'node:assert/strict';
import { fillVoucherNo } from './voucherBox.mjs';
import { cancelNumberCase } from './returnFormProofs.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { changedTables, rollbackMatrix, tenantFingerprint, withWriteFault } from '../faults.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { TENANT } from '../harness.mjs';
import { tagOpeningRowCases } from './tagFormRows.mjs';
import { tagOpeningWeightCases } from './tagOpeningWeight.mjs';
import { tagOpeningWpM2Cases } from './tagOpeningWpM2.mjs';
import { tagOpeningDesktopCases } from './tagOpeningDesktop.mjs';
import { tagOpeningWpM2gCases } from './tagOpeningWpM2g.mjs';

/**
 * Feature: Master → Tag Opening and Other → Only Tag Entry (desktop TR_TAG_OPBL, web /txn/tag-opening and WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 * /txn/tag-opening?mode=TAG GEN).
 *
 * Desktop rules used for the expected values:
 * - The two menus open the same form on different book families: Tag Opening on OPSTK books, Only Tag Entry on
 *   TAG GEN books (MDI_FORM.cs:7700-7710, :8574-8584). Only Tag Entry shows and requires the stock item the tags are
 *   made from ("Stock item code Insert First...", TR_TAG_OPBL.cs:10813-10818).
 * - Fine = (net + ghat) × (touch + wastage) / 100 (TR_TAG_OPBL.cs:6590).
 * - Ac_Stock.Tag_Opbl_Stk (Ac_Stock.cs:22-36): an opening tag is a purchase-in row (TR_TYPE 'P', VCH_TYPE 'TAGOP',
 *   BOOK_NAME 'TAG OPBL', ITM_QTY 1); an Only Tag Entry tag is an issue-in row ('I', the book's short name, 'TAG GEN')
 *   and the stock item goes out once by the voucher's totals ('O', '-', TAG_NO 'N'). No ledger entry.
 * - A tag number typed twice: "Duplicate Tag No" (:8562). Delete asks "Are You Sure To Delete This Voucher now?"
 *   (:11387), writes DELETE_DATA and says "Delete Success." (:11431); a voucher whose tag is in a sale cannot be
 *   deleted ("You Cant Delete This Voucher Because  Tag Use in Sales Transection....", :11383).
 * - The voucher number box: Enter opens the typed voucher and moves to the date; F1 lists the vouchers
 *   (tVchNo_KeyDown, :11879).
 * - The item's Labour % fills the Lbr% cell only while that column is shown (NextDm TR_TAG_OPBL.cs:8089-8101); the
 *   Lite column setup hides it, so a gram-labour tag saves LBR_PRC 0 (B250, case wpm2.b250-hidden-lbr-pct-saves-zero
 *   in tagOpeningWpM2.mjs).
 */
const OPEN_BOOK = 'TOP';
const TAG_GEN_BOOK = 'TGN';
const GOLD = ITEMS.gold.code;
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `tag-opening.${id}`,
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
const isApi = (r, method, prefix) =>
  r.request().method() === method && new URL(r.url()).pathname.startsWith(`/api${prefix}`);
const pad = (vchNo) => String(vchNo).padStart(5, '0');
// The voucher's Delete (the tag image panel has its own Delete button for the photograph).
const deleteButton = (page) => page.locator('button.danger').filter({ hasText: /^Delete$/ });

async function openScreen(page, { tagGen = false } = {}) {
  await page.goto(tagGen ? '/txn/tag-opening?mode=TAG%20GEN' : '/txn/tag-opening');
  await page.getByRole('heading', { name: tagGen ? /^Only Tag Entry/ : /^Tag Opening/ }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  const want = tagGen ? TAG_GEN_BOOK : OPEN_BOOK;
  for (let i = 0; i < 60 && (await book.inputValue()) !== want; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), want, `the provisioned ${want} book is selected`);
}
async function pick(page, label, code) {
  const input = page.getByLabel(label, { exact: true });
  // A new row brings the item of the row above (TR_TAG_OPBL.cs:5504-5508): the same code typed again opens no list.
  await input.fill('');
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
const grid = (page, field, row) =>
  page.getByLabel(`Tag opening ${field} row ${row}`, { exact: true });
async function fillTag(page, row, t) {
  if (row > 1) {
    await newRow(page);
    await page.getByLabel(`Tag no row ${row}`, { exact: true }).waitFor();
  }
  if (t.tag) await nextTagNumber(page, row, t.tag);
  await pick(page, `Item code row ${row}`, t.item ?? GOLD);
  const fields = {
    tblCode: t.counter,
    pcs: t.pcs ?? '1',
    grossWt: t.gross,
    lessWt: t.less,
    netWt: t.net,
    touch: t.touch,
    karigarCost: t.cost,
  };
  for (const [field, value] of Object.entries(fields))
    if (value !== undefined) await grid(page, field, row).fill(value);
  // The box under the grid of the row the cursor was last on (TR_TAG_OPBL.cs:12470).
  if (t.huid2) await page.getByLabel('Tag HuId2', { exact: true }).fill(t.huid2);
  if (t.extra) {
    // Columns the installer hides: the case shows them (withTagColumns).
    for (const [field, value] of Object.entries(t.extra)) await grid(page, field, row).fill(value);
  }
}
async function save(page, trigger) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        ['POST', 'PUT'].includes(r.request().method()) &&
        /\/api\/stock\/tag-opening(\/|$)/.test(new URL(r.url()).pathname),
    ),
    trigger ? trigger() : page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  if (response.ok()) await closePrintMenu(page);
  return response;
}
async function enter(page, tags, { tagGen = false, stockItem } = {}) {
  await openScreen(page, { tagGen });
  if (stockItem) await pick(page, 'Stock Item Code', stockItem);
  for (const [i, t] of tags.entries()) await fillTag(page, i + 1, t);
  const response = await save(page);
  const body = await response.json();
  assert.equal(response.status(), 201, JSON.stringify(body));
  await page
    .getByText(/Saved — voucher #/)
    .first()
    .waitFor();
  return { vchNo: pad(body.vchNo), tagNos: body.tagNos };
}
/** Open a saved voucher through the voucher number box (Enter, as tVchNo_KeyDown). */
async function reopen(page, vchNo, { tagGen = false } = {}) {
  await openScreen(page, { tagGen });
  const box = page.getByLabel('Voucher No', { exact: true });
  await fillVoucherNo(page, vchNo);
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', `/stock/tag-opening/${vchNo}`)),
    box.press('Enter'),
  ]);
  await page.getByTestId('tag-opening-loaded').waitFor();
  return response;
}
async function removeVoucher(page, vchNo, { tagGen = false } = {}) {
  await reopen(page, vchNo, { tagGen });
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'DELETE', `/stock/tag-opening/${vchNo}`)),
    deleteButton(page).click(),
  ]);
  return response;
}
/** The form's own message box: the tag photo panel has another one, for the Tag Print right (B287). */
const ownMessage = (page, text) =>
  page
    .locator('.msg.err[role="alert"]:not([data-testid])')
    .and(page.getByText(text, { exact: true }));
/**
 * A Delete the desktop refuses before its question (NextDm TR_TAG_OPBL.cs:11171-11194): the screen says the text and sends
 * nothing; the server refuses the same delete when it is asked directly.
 */
async function refusedDelete(page, vchNo, text) {
  await reopen(page, vchNo);
  let sent = 0;
  const count = (request) => (sent += request.method() === 'DELETE' ? 1 : 0);
  page.on('request', count);
  await deleteButton(page).click();
  await ownMessage(page, text).waitFor();
  page.off('request', count);
  assert.equal(sent, 0, 'the screen refuses before it asks');
  const read = await page.request.get(`/api/stock/tag-opening/${vchNo}?coBook=${OPEN_BOOK}`);
  const { version } = await read.json();
  return page.request.delete(
    `/api/stock/tag-opening/${vchNo}?coBook=${OPEN_BOOK}&expectedVersion=${encodeURIComponent(version)}`,
  );
}
const detl = (ctx, book, vchNo) =>
  ctx.rows(
    `SELECT "TAG_NO" tag, "IT_CODE" it, "TBL_CODE" ctr, coalesce("ITM_GWT",0)::float gwt, coalesce("ITM_NWT",0)::float nwt,
            coalesce("ITM_FINE",0)::float fine, coalesce("HM_ID2",'') hm2, coalesce("KR_COST",0)::float krcost,
            coalesce("DESIGN_NO",'') design
       FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
    book,
    vchNo,
  );
const stock = (ctx, book, vchNo) =>
  ctx.rows(
    `SELECT coalesce("SR_NO",0)::int sr, "VCH_TYPE" vt, "BOOK_NAME" bn, "IT_CODE" it, "TAG_NO" tag, "TR_TYPE" tr,
            "ITM_SIGN" sg, coalesce("ITM_QTY",0)::float qty, coalesce("ITM_GWT",0)::float gwt,
            coalesce("ITM_NWT",0)::float nwt, coalesce("ITM_FINE",0)::float fine, "TBL_CODE" ctr
       FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
    book,
    vchNo,
  );
const shape = (rows) =>
  rows.map((r) => [r.tr, r.sg, r.vt, r.bn, r.it, r.qty, r.gwt, r.nwt, r.fine]);

const wpM2Cases = tagOpeningWpM2Cases({
  C,
  openScreen,
  pick,
  grid,
  fillTag,
  save,
  reopen,
  removeVoucher,
  pad,
  OPEN_BOOK,
  TAG_GEN_BOOK,
  GOLD,
});

// WP-M2G (U227): the desktop Enter order, columns, L Type default and the Save button.
const wpM2gCases = tagOpeningWpM2gCases({
  C,
  openScreen,
  pick,
  grid,
  fillTag,
  reopen,
  removeVoucher,
  pad,
  OPEN_BOOK,
  GOLD,
});

// The function ledger docs/parity/functions/tag-opening.md and only-tag-entry.md.
const desktopCases = tagOpeningDesktopCases({
  C,
  as,
  openScreen,
  pick,
  grid,
  fillTag,
  save,
  reopen,
  removeVoucher,
  deleteButton,
  pad,
  OPEN_BOOK,
  TAG_GEN_BOOK,
  GOLD,
});
// B361 / B364: a saved tag weighed again, and the cursor after Ctrl+D.
const weightCases = tagOpeningWeightCases({
  C,
  openScreen,
  pick,
  grid,
  fillTag,
  save,
  reopen,
  removeVoucher,
  pad,
  OPEN_BOOK,
  TAG_GEN_BOOK,
  GOLD,
});
const c5Cases = tagOpeningC5Cases({
  C,
  as,
  openScreen,
  pick,
  grid,
  fillTag,
  save,
  reopen,
  removeVoucher,
  pad,
  GOLD,
});

export const tagOpeningSetup = Object.freeze({ BOOK: OPEN_BOOK, enter, reopen, save, grid });

export const tagOpening = {
  feature: 'tag-opening',
  title: 'Master → Tag Opening and Other → Only Tag Entry (TR_TAG_OPBL)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/tag-opening/page.tsx',
    'web/apps/api/src/modules/stock/stockVoucherLifecycle.ts',
    'web/apps/web/test/features/modules/tagOpening.mjs',
    'web/apps/web/test/features/modules/returnFormProofs.mjs',
    'web/apps/web/test/features/modules/tagOpeningWpM2.mjs',
    'web/apps/web/test/features/modules/tagFormRows.mjs',
    'web/apps/web/test/features/modules/tagOpeningWpM2g.mjs',
    'web/apps/web/test/features/modules/tagOpeningDesktop.mjs',
    'web/apps/web/test/features/modules/tagOpeningWeight.mjs',
    'web/apps/web/test/features/modules/tagScreensC5.mjs',
    'web/apps/web/app/(app)/txn/tag-opening/TagRenumber.tsx',
    'web/apps/api/src/modules/stock/tagOpeningRenumber.ts',
    'web/apps/web/lib/shrinkPhoto.ts',
    'web/apps/web/app/(app)/txn/tag-opening/tagOpeningWork.ts',
    'web/apps/web/app/(app)/txn/tag-opening/tagOpeningLine.ts',
    'web/apps/api/src/modules/stock/tagOpeningRows.ts',
    'web/apps/api/src/modules/stock/tagOpeningPostings.ts',
    'web/apps/api/src/modules/stock/tagOpeningHelps.ts',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    // B407: a failed settings read is no longer "nothing is set" here; the clerk without the Settings row reads them.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Tag Opening' },
      ...{ open: (page) => openScreen(page), grant: ['Master', 'Tag Opening'] },
    }),
    cancelNumberCase(C, {
      ...{ source: 'TR_TAG_OPBL.cs:11374-11394, :10167-10177', open: openScreen },
      ...{ table: 'BAR_DATA', book: OPEN_BOOK },
    }),
    blankEnterHelpCase(C, {
      source: 'TR_TAG_OPBL.cs:12437, :12375',
      boxes: [
        ['/txn/tag-opening', 'Employee Code', 'label'],
        ['/txn/tag-opening?mode=TAG%20GEN', 'Stock Item Code', 'label'],
      ],
    }),
    C(
      'entry.menu-books',
      'T01',
      'read-only',
      'MDI_FORM.cs:7700-7710 and :8574-8584: Tag Opening opens on an opening book and hides the stock item; Only Tag Entry opens on a TAG GEN book and asks for the stock item',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        assert.equal(await page.getByLabel('Stock Item Code', { exact: true }).count(), 0);
        assert.equal(await deleteButton(page).count(), 0);
        // B38: Voucher No holds the opening book's next number (CLEAR_DATA, TR_TAG_OPBL.cs).
        const [{ n }] = await ctx.rows(
          `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${OPEN_BOOK}'`,
        );
        const want = String(n).padStart(5, '0');
        const box = page.getByLabel('Voucher No', { exact: true });
        for (let i = 0; i < 60 && (await box.inputValue()) !== want; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), want);
        await page.getByLabel('Print file Name', { exact: true }).waitFor();
        await page.getByLabel('Lable Skip', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Set', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Print', exact: true }).waitFor();
        await openScreen(page, { tagGen: true });
        await page.getByLabel('Stock Item Code', { exact: true }).waitFor();
        return {
          observation: 'Tag Opening: TOP, no stock item; Only Tag Entry: TGN with stock item',
          expected: 'the desktop menus',
        };
      },
    ),
    C(
      'layout.rows-in-sight',
      'T17',
      'read-only',
      'B448, TR_TAG_OPBL.cs:3311-3320: the tag grid is 220 high, so the tags entered before stay in sight while the next is typed; its total line and the stones of the row stand under it. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        for (let row = 1; row <= 6; row++)
          await fillTag(page, row, { gross: '5.5', net: '5', touch: '91.6' });
        const seen = (selector) =>
          page.evaluate(
            (find) =>
              [...document.querySelectorAll(find)].filter((element) => {
                const box = element.getBoundingClientRect();
                const at = document.elementFromPoint(box.left + 4, box.top + box.height / 2);
                return Boolean(at && element.contains(at));
              }).length,
            selector,
          );
        const facts = {
          tags: await seen('[data-testid="tag-opening-grid"] > tr'),
          total: await seen('[data-testid="tag-opening-totals"] > tr'),
          stones: await seen('[data-testid="tag-opening-stones"] tbody tr'),
        };
        await ctx.shot(page, 'tag-rows-in-sight');
        const expected = { tags: 6, total: 1, stones: 1 };
        assert.deepEqual(facts, expected);
        return { observation: JSON.stringify(facts), expected };
      },
    ),
    C(
      'field.only-tag-entry-stock',
      'T02',
      'mutation',
      'TR_TAG_OPBL.cs:10813-10818 and Ac_Stock.cs:22-36: Only Tag Entry needs the stock item, then the tags come in (I) and the stock item goes out once (O)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page, { tagGen: true });
        await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
        const refused = await save(page);
        assert.equal(refused.status(), 400);
        await page.getByText('Stock item code Insert First...', { exact: true }).waitFor();
        const saved = await enter(
          page,
          [
            { gross: '10.5', net: '10', touch: '91.6' },
            { gross: '5.25', net: '5', touch: '91.6' },
          ],
          { tagGen: true, stockItem: ITEMS.gold.code },
        );
        try {
          const rows = await stock(ctx, TAG_GEN_BOOK, saved.vchNo);
          // Fine (net × 91.6 / 100): 9.16 and 4.58; the stock item goes out by the totals 15.75 / 15 / 13.74.
          assert.deepEqual(shape(rows), [
            ['O', '-', 'TGEN', 'TAG GEN', GOLD, 1, 15.75, 15, 13.74],
            ['I', '+', 'TGEN', 'TAG GEN', GOLD, 1, 10.5, 10, 9.16],
            ['I', '+', 'TGEN', 'TAG GEN', GOLD, 1, 5.25, 5, 4.58],
          ]);
          assert.equal(rows[0].tag, 'N');
          return {
            observation: `refused without the stock item; then ${JSON.stringify(shape(rows))}`,
            expected: 'one O row by the totals and one I row per tag',
            database: { stock: rows },
            downstream: { tags: saved.tagNos },
          };
        } finally {
          await removeVoucher(page, saved.vchNo, { tagGen: true });
        }
      },
    ),
    C(
      'u31-b38.operator-wording-and-next-number',
      'T01',
      'read-only',
      'U31 / B38: the screen shows no developer wording (form names, column counts, "desktop fields") and a new voucher shows the book next number as Voucher No value (CLEAR_DATA, TR_TAG_OPBL.cs), at 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        const box = page.getByLabel('Voucher No', { exact: true });
        const [row] = await ctx.rows(
          `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${OPEN_BOOK}'`,
        );
        const want = String(row.n).padStart(5, '0');
        for (let i = 0; i < 60 && (await box.inputValue()) !== want; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), want, 'Voucher No holds the next number');
        assert.equal(await box.getAttribute('placeholder'), null, 'a value, not a grey hint');
        const text = await page.locator('main').innerText();
        for (const dev of ['MSG_IDTL', 'TR_TAG_OPBL', 'desktop fields', 'more columns', ' cols)'])
          assert.ok(!text.includes(dev), `no "${dev}" on the screen`);
        await ctx.shot(page, 'next-number');
        return {
          observation: `Voucher No ${want}; no developer wording`,
          expected: 'the next number as a value; operator captions only',
        };
      },
    ),
    C(
      'formula.fine-with-wastage',
      'T03',
      'mutation',
      'TR_TAG_OPBL.cs:6590: fine = (net + ghat) × (touch + wastage) / 100 — 10 × (91.6 + 2) / 100 = 9.36',
      withTagColumns(['West%'], async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', less: '0.5', net: '10', touch: '91.6' });
        const fineCell = page.getByTestId('tag-opening-fine-row-1');
        const shownBefore = (await fineCell.innerText()).trim();
        await grid(page, 'westPct', 1).fill('2');
        const shownAfter = (await fineCell.innerText()).trim();
        const response = await save(page);
        const body = await response.json();
        assert.equal(response.status(), 201, JSON.stringify(body));
        const vchNo = pad(body.vchNo);
        try {
          const [d] = await detl(ctx, OPEN_BOOK, vchNo);
          const [s] = await stock(ctx, OPEN_BOOK, vchNo);
          // U29: the Fine column shows "0.000" as every desktop weight and fine does.
          assert.equal(shownBefore, '9.160');
          assert.equal(shownAfter, '9.360');
          assert.deepEqual([d.fine, s.fine], [9.36, 9.36]);
          return {
            observation: `grid fine ${shownBefore} → ${shownAfter} with 2% wastage; stored ${d.fine} / ${s.fine}`,
            expected: '9.160 then 9.360',
            database: { detail: d, stock: s },
            downstream: { fine: s.fine },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      }),
    ),
    C(
      'formula.karigar-block',
      'T03',
      'mutation',
      'TR_TAG_OPBL.cs:6679-6826 and :10975-11022 (N204): KrNwt = gross − KrOthWt = 10.5 − 0.5 = 10; KrFine = (10 + 0.25) × (92 + 1.5) / 100 = 9.584; BAR_DETL keeps the block and Tag_Opbl_Stk copies it to MAIN_STOCK (Ac_Stock.cs:28)',
      withTagColumns(
        ['KrOthWt', 'KrNwt', 'KrGht%', 'KrGht', 'KrTouch', 'KrWst%', 'KrFine'],
        async (ctx) => {
          const { page } = await ctx.session();
          await openScreen(page);
          await fillTag(page, 1, { gross: '10.5', less: '0.5', net: '10', touch: '91.6' });
          const cell = (field) => grid(page, field, 1);
          for (const [label, value] of [
            ['karigarOthWt', '0.5'],
            ['karigarGhtPct', '2.5'],
            ['karigarGhtWt', '0.25'],
            ['karigarTouch', '92'],
            ['karigarWestPct', '1.5'],
          ])
            await cell(label).fill(value);
          // Leaving the cell runs CommPassTotal, which fills KrNwt and KrFine.
          await cell('karigarWestPct').press('Tab');
          const shown = {
            net: await cell('karigarNetWt').inputValue(),
            fine: await cell('karigarFine').inputValue(),
          };
          const response = await save(page);
          const body = await response.json();
          assert.equal(response.status(), 201, JSON.stringify(body));
          const vchNo = pad(body.vchNo);
          try {
            const [bar] = await ctx.rows(
              `SELECT coalesce("KR_OTH_WT",0)::float oth, coalesce("KR_NET_WT",0)::float net,
                    coalesce("KR_GHT_PRC",0)::float ghtp, coalesce("KR_GHT_WT",0)::float ght,
                    coalesce("KR_TOUCH",0)::float touch, coalesce("KR_WEST_PRC",0)::float west,
                    coalesce("KR_FINE",0)::float fine
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
              OPEN_BOOK,
              vchNo,
            );
            const [kr] = await ctx.rows(
              `SELECT coalesce("KR_NWT",0)::float net, coalesce("KR_TOUCH",0)::float touch,
                    coalesce("KR_WEST",0)::float west, coalesce("KR_FINE",0)::float fine
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "TAG_NO"<>'N'`,
              OPEN_BOOK,
              vchNo,
            );
            assert.deepEqual(shown, { net: '10.000', fine: '9.584' });
            assert.deepEqual(bar, {
              oth: 0.5,
              net: 10,
              ghtp: 2.5,
              ght: 0.25,
              touch: 92,
              west: 1.5,
              fine: 9.584,
            });
            assert.deepEqual(kr, { net: 10, touch: 92, west: 1.5, fine: 9.584 });
            return {
              observation: `grid KrNwt ${shown.net}, KrFine ${shown.fine}; BAR_DETL ${JSON.stringify(bar)}; MAIN_STOCK ${JSON.stringify(kr)}`,
              expected: 'KrNwt 10.000 and KrFine 9.584 on the grid, in BAR_DETL and in MAIN_STOCK',
              database: { detail: bar, stock: kr },
              downstream: { karigarFine: kr.fine },
            };
          } finally {
            await removeVoucher(page, vchNo);
          }
        },
      ),
    ),
    C(
      'formula.lot-blank-touch',
      'T03',
      'mutation',
      'TR_TAG_OPBL.cs:10990-10996: a source-A row with blank KrTouch takes the lot touch/wastage and formats lot-derived KrFine to two decimals; the lot box is only on Only Tag Entry with PURC_LOT Y (:10133-10136), so a Tag Opening row without a lot stays without',
      withTagColumns(['KrOthWt', 'KrTouch'], async (ctx) => {
        const observations = [];
        const [had] = await ctx.rows(
          `SELECT "PURC_LOT" was FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        assert.ok(had, 'the fixture company has a CO_SET_NEW row');
        const purchaseLot = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "PURC_LOT"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
            value,
          );
        try {
          await purchaseLot('Y');
          for (const tagGen of [false, true]) {
            const { page } = await ctx.session(
              as(USERS.admin.user, `lot-${tagGen ? 'taggen' : 'opstk'}`),
            );
            await openScreen(page, { tagGen });
            if (tagGen) {
              await pick(page, 'Stock Item Code', GOLD);
              const lot = page.getByLabel('Lot No', { exact: true });
              await lot.fill('L'.repeat(15));
              assert.equal((await lot.inputValue()).length, 10, 'tLotNo, TR_TAG_OPBL.cs:3712');
              await lot.fill('L32');
            }
            await page.getByLabel('Lot Touch', { exact: true }).fill('92');
            await page.getByLabel('Lot Wastage %', { exact: true }).fill('1.5');
            await fillTag(page, 1, {
              gross: '10.5',
              less: '0.5',
              net: '10',
              extra: { karigarOthWt: '0.5', karigarTouch: '' },
            });
            const response = await save(page);
            const body = await response.json();
            assert.equal(response.status(), 201, JSON.stringify(body));
            const vchNo = pad(body.vchNo);
            const book = tagGen ? TAG_GEN_BOOK : OPEN_BOOK;
            try {
              const [detail] = await ctx.rows(
                `SELECT coalesce("KR_NET_WT",0)::float net, coalesce("KR_TOUCH",0)::float touch,
                      coalesce("KR_WEST_PRC",0)::float west, coalesce("KR_FINE",0)::float fine
                 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
                book,
                vchNo,
              );
              assert.deepEqual(
                detail,
                tagGen
                  ? { net: 10, touch: 92, west: 1.5, fine: 9.35 }
                  : { net: 10, touch: 0, west: 0, fine: 10 },
              );
              observations.push({ book, detail });
            } finally {
              await removeVoucher(page, vchNo, { tagGen });
            }
          }
        } finally {
          await purchaseLot(had.was);
        }
        return {
          observation: JSON.stringify(observations),
          expected:
            'TAG GEN with a lot persists 10 / 92 / 1.5 / 9.35, OPSTK without one 10 / 0 / 0 / 10',
          database: observations,
          downstream: { modes: 2 },
        };
      }),
    ),
    C(
      'settings.default-label-file',
      'T15',
      'mutation',
      'TR_TAG_OPBL.cs:10090 and :12345-12362: TAG files are ordered and Set leaves exactly the selected TAG file marked PRINT_SET_A=Y',
      async (ctx) => {
        // Other modules may leave TAG files of company 01 behind (CI shares one database): set them aside so the
        // list holds only this case's files, and put them back afterwards.
        const kept = await ctx.rows(
          `SELECT to_jsonb(p) AS row FROM "PRINT_MAST" p
             WHERE tenant_id=$1 AND "CO_CODE"='01' AND "PRINT_TYPE"='TAG'`,
        );
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "PRINT_TYPE"='TAG'`,
          TENANT,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","PRINT_FILE","PRINT_SET_A") VALUES
             ($1,'01','TAG','Z32','N'),($1,'01','TAG','A32','Y')`,
          TENANT,
        );
        const { page } = await ctx.session();
        try {
          await openScreen(page);
          const chooser = page.getByLabel('Print file Name', { exact: true });
          // The files load after the screen opens.
          await chooser.locator('option', { hasText: 'Z32' }).waitFor({ state: 'attached' });
          assert.deepEqual(await chooser.locator('option').allTextContents(), ['A32', 'Z32']);
          await chooser.selectOption('Z32');
          await page.getByRole('button', { name: 'Set', exact: true }).click();
          await page.getByText('Tag Print Report Default Set', { exact: true }).waitFor();
          const rows = await ctx.rows(
            `SELECT "PRINT_FILE" file,"PRINT_SET_A" chosen FROM "PRINT_MAST"
               WHERE tenant_id=$1 AND "CO_CODE"='01' AND "PRINT_TYPE"='TAG' ORDER BY "PRINT_FILE"`,
          );
          assert.deepEqual(rows, [
            { file: 'A32', chosen: 'N' },
            { file: 'Z32', chosen: 'Y' },
          ]);
          return {
            observation: 'A32, Z32; Z32 became the sole TAG default',
            expected: 'Tag Print Report Default Set',
            database: rows,
            downstream: { selected: 'Z32' },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "PRINT_TYPE"='TAG'`,
            TENANT,
          );
          for (const { row } of kept)
            await ctx.owner.$executeRawUnsafe(
              `INSERT INTO "PRINT_MAST" SELECT * FROM jsonb_populate_record(NULL::"PRINT_MAST", $1::jsonb)`,
              JSON.stringify(row),
            );
        }
      },
    ),
    C(
      'settings.label-printer-setup',
      'T15',
      'mutation',
      "Web addition (desktop-adaptations.md, Label printer setup): the label position, dpi and label roll (C12) kept in this browser on Tag Print also apply to Tag Opening's labels (BtnPrint_Click, TR_TAG_OPBL.cs:11477-11551)",
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [{ gross: '10', net: '10', touch: '92' }]);
        const printed = async () => {
          await reopen(page, saved.vchNo);
          const [response] = await Promise.all([
            page.waitForResponse((r) =>
              isApi(r, 'POST', `/stock/tag-opening/${saved.vchNo}/print`),
            ),
            page
              .context()
              .waitForEvent('page', { timeout: 8000 })
              .then((p) => p.close())
              .catch(() => {}),
            page.getByRole('button', { name: 'Print', exact: true }).click(),
          ]);
          assert.equal(response.status(), 200);
          const html = await response.text();
          if (/size:\s*81mm 12mm/.test(html)) return 'label roll 81 x 12 mm';
          return Number(/class="page" style="padding:([\d.]+)pt/.exec(html)?.[1]);
        };
        try {
          const plain = await printed();
          await page.evaluate(() =>
            localStorage.setItem('datacare.labelPrinter', '{"x":0,"y":2,"dpi":300}'),
          );
          const moved = await printed();
          await page.evaluate(() =>
            localStorage.setItem(
              'datacare.labelPrinter',
              '{"x":0,"y":0,"dpi":203,"roll":{"width":81,"height":12,"printed":55}}',
            ),
          );
          const roll = await printed();
          const expected = 'labels moved down 2.0 mm; label roll 81 x 12 mm';
          const observation = `labels moved down ${((moved - plain) / (72 / 25.4)).toFixed(1)} mm; ${roll}`;
          assert.equal(observation, expected);
          return {
            observation,
            expected,
            database: { voucher: saved.vchNo },
            downstream: { plain, moved },
          };
        } finally {
          await page.evaluate(() => localStorage.removeItem('datacare.labelPrinter'));
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'lookup.item-enter',
      'T04',
      'mutation',
      'The item code cell takes the item from the help list (TR_TAG_OPBL item help): typing the code and Enter picks it',
      async (ctx) => {
        const { page } = await ctx.session();
        // The item help lists the Item Type's metal (TR_TAG_OPBL.cs:8102, :10137-10146): Silver for a silver item.
        await openScreen(page);
        await page.getByLabel('Item Type', { exact: true }).selectOption('S');
        await fillTag(page, 1, { item: ITEMS.silver.code, gross: '20', net: '20', touch: '92.5' });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const saved = { vchNo: pad((await response.json()).vchNo) };
        try {
          const [d] = await detl(ctx, OPEN_BOOK, saved.vchNo);
          assert.equal(d.it, ITEMS.silver.code);
          return {
            observation: `saved item ${d.it}`,
            expected: ITEMS.silver.code,
            database: { detail: d },
            downstream: { item: d.it },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'lookup.late-enter-keeps-focus',
      'T04',
      'mutation',
      'TR_TAG_OPBL.cs:5712-5714 (the counter cell takes 3 characters) and :10957 (it is saved as typed): an item code resolved after the operator has moved on must not pull the focus back into the counter cell',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        const item = page.getByLabel('Item code row 1', { exact: true });
        // No list is open when the code is typed (U200), so Enter on it resolves the code with one lookup (LookupPicker
        // resolveEnter). That answer is held until the operator is typing in the gross cell.
        await item.click();
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        const forCode = (url) =>
          url.pathname === '/api/stock/tag-opening/items' && url.searchParams.get('q') === GOLD;
        const hold = async (route) => {
          await gate;
          await route.continue();
        };
        await page.route(forCode, hold);
        try {
          const resolved = page.waitForResponse((r) => forCode(new URL(r.url())));
          await item.fill(GOLD);
          await item.press('Enter');
          await grid(page, 'grossWt', 1).click();
          await page.keyboard.type('10');
          release();
          await resolved;
          await page.waitForTimeout(100);
          await page.keyboard.type('.5');
        } finally {
          release();
          await page.unroute(forCode, hold);
        }
        await grid(page, 'netWt', 1).fill('10');
        await grid(page, 'touch', 1).fill('91.6');
        const cells = {
          counter: await grid(page, 'tblCode', 1).inputValue(),
          gross: await grid(page, 'grossWt', 1).inputValue(),
        };
        const response = await save(page);
        const body = await response.json();
        assert.equal(response.status(), 201, JSON.stringify(body));
        const vchNo = pad(body.vchNo);
        try {
          const [d] = await detl(ctx, OPEN_BOOK, vchNo);
          assert.deepEqual(cells, { counter: '', gross: '10.5' });
          assert.deepEqual([d.it, (d.ctr ?? '').trim(), d.gwt], [GOLD, '', 10.5]);
          return {
            observation: `cells ${JSON.stringify(cells)}; saved ${JSON.stringify(d)}`,
            expected: 'no counter (a new row has none, CommPassAdd :5480-5507), gross 10.5',
            database: { detail: d },
            downstream: { counter: d.ctr },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      },
    ),
    C(
      'children.two-tags-auto-numbers',
      'T05',
      'mutation',
      'TR_TAG_OPBL: a blank tag number is generated from SRNO_MAST, one per row; each tag gets its own detail and stock row',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [
          { gross: '10.5', net: '10', touch: '91.6' },
          { gross: '8', net: '7.5', touch: '91.6' },
        ]);
        try {
          const rows = await detl(ctx, OPEN_BOOK, saved.vchNo);
          const posted = await stock(ctx, OPEN_BOOK, saved.vchNo);
          assert.equal(saved.tagNos.length, 2);
          assert.notEqual(saved.tagNos[0], saved.tagNos[1]);
          assert.deepEqual(
            rows.map((r) => r.tag),
            saved.tagNos,
          );
          assert.deepEqual(
            posted.map((r) => [r.tag, r.qty, r.gwt]),
            [
              [saved.tagNos[0], 1, 10.5],
              [saved.tagNos[1], 1, 8],
            ],
          );
          await page
            .getByText(`Barcodes: ${saved.tagNos.join(', ')}`, { exact: false })
            .first()
            .waitFor();
          return {
            observation: `tags ${saved.tagNos.join(', ')}`,
            expected: 'two distinct generated tags, two detail and two stock rows',
            database: { detail: rows, stock: posted },
            downstream: { tags: saved.tagNos },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'refusal.duplicate-entry',
      'T06',
      'refusal',
      'TR_TAG_OPBL.cs:8196 (NextDm; :8305 in the main source): the same manufacturing line (Mfg No and Mfg Srno) on two rows answers "Duplicate Entry" and nothing is saved',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ n: before }] = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DATA" WHERE tenant_id=$1`,
        );
        await openScreen(page);
        await fillTag(page, 1, { tag: 'TODE1', gross: '1', net: '1', touch: '91.6' });
        await fillTag(page, 2, { tag: 'TODE2', gross: '2', net: '2', touch: '91.6' });
        // The columns are on the desktop's MFG TAG books only (:5269-5291), which Lite has not: the server still
        // refuses the line twice, so the case puts it in what the screen sends.
        await page.route('**/api/stock/tag-opening', (route) => {
          const body = route.request().postDataJSON();
          for (const line of body.lines) Object.assign(line, { mfgNo: '00007', mfgSrno: 3 });
          return route.continue({ postData: JSON.stringify(body) });
        });
        const response = await save(page);
        assert.equal(response.status(), 400);
        await page.getByText('Duplicate Entry', { exact: true }).waitFor();
        const [{ n: after }] = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DATA" WHERE tenant_id=$1`,
        );
        assert.equal(after, before);
        return {
          observation: 'refused with the desktop message',
          expected: 'Duplicate Entry',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.duplicate-tag',
      'T06',
      'refusal',
      'TR_TAG_OPBL.cs:8562: a tag number typed twice is refused with "Duplicate Tag No" and nothing is saved',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ n: before }] = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DATA" WHERE tenant_id=$1`,
        );
        await openScreen(page);
        await fillTag(page, 1, { tag: 'TODUP1', gross: '1', net: '1', touch: '91.6' });
        await fillTag(page, 2, { tag: 'TODUP1', gross: '2', net: '2', touch: '91.6' });
        const response = await save(page);
        assert.equal(response.status(), 400);
        await page.getByText('Duplicate Tag No', { exact: true }).waitFor();
        const [{ n: after }] = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DATA" WHERE tenant_id=$1`,
        );
        assert.equal(after, before);
        return {
          observation: 'refused with the desktop message',
          expected: 'Duplicate Tag No',
          database: { before, after },
        };
      },
    ),
    C(
      'create.opening-footprint',
      'T07',
      'mutation',
      'TR_TAG_OPBL save and Ac_Stock.Tag_Opbl_Stk: BAR_DATA, BAR_DETL and one P/TAGOP/TAG OPBL stock row with quantity 1, on the counter typed; no ledger entry',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [
          { counter: '002', gross: '10.5', less: '0.5', net: '10', touch: '91.6' },
        ]);
        try {
          const [header] = await ctx.rows(
            `SELECT "OP_STK" op, "STK_IT_CODE" stk FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          const rows = await detl(ctx, OPEN_BOOK, saved.vchNo);
          const posted = await stock(ctx, OPEN_BOOK, saved.vchNo);
          const ledger = await ctx.rows(
            `SELECT 1 FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            OPEN_BOOK,
            saved.vchNo,
          );
          assert.deepEqual(header, { op: 'Y', stk: null });
          assert.deepEqual(
            rows.map((r) => [r.it, r.ctr, r.gwt, r.nwt, r.fine]),
            [[GOLD, '002', 10.5, 10, 9.16]],
          );
          assert.deepEqual(shape(posted), [
            ['P', '+', 'TAGOP', 'TAG OPBL', GOLD, 1, 10.5, 10, 9.16],
          ]);
          assert.equal(posted[0].ctr, '002');
          assert.equal(ledger.length, 0);
          return {
            observation: `header ${JSON.stringify(header)}; detail ${JSON.stringify(rows)}; stock ${JSON.stringify(shape(posted))}`,
            expected: 'one P/TAGOP/TAG OPBL row on counter 002, no AC_DATA',
            database: { header, detail: rows, stock: posted },
            downstream: { ledger: ledger.length },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'reopen.unchanged-save',
      'T08',
      'mutation',
      'TR_TAG_OPBL reload and save: reopening a tag and saving it unchanged keeps every field (hallmark id, karigar cost, design)',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [
          {
            gross: '10.5',
            net: '10',
            touch: '91.6',
            cost: '1200',
            huid2: 'HUID2A9Z',
          },
        ]);
        try {
          const before = await detl(ctx, OPEN_BOOK, saved.vchNo);
          // Each layer in turn, so a failure names the one that lost the field: the saved row, the reopen answer, the
          // box.
          assert.deepEqual(
            [before[0]?.hm2, before[0]?.krcost],
            ['HUID2A9Z', 1200],
            'the save stored the fields',
          );
          const opened = await (await reopen(page, saved.vchNo)).json();
          assert.deepEqual(
            [opened.lines?.[0]?.hallmarkId2, opened.lines?.[0]?.karigarCost],
            ['HUID2A9Z', 1200],
            'the reopen answer carries the fields',
          );
          assert.equal(
            await page.getByLabel('Tag HuId2', { exact: true }).inputValue(),
            'HUID2A9Z',
          );
          // V17-01: DISPLAY_DATA writes weights as "0.000", purity and amounts as "0.00" (NextDm TR_TAG_OPBL.cs:10294-10346).
          assert.equal(await grid(page, 'karigarCost', 1).inputValue(), '1200.00');
          assert.equal(await grid(page, 'grossWt', 1).inputValue(), '10.500');
          assert.equal(await grid(page, 'netWt', 1).inputValue(), '10.000');
          assert.equal(await grid(page, 'touch', 1).inputValue(), '91.60');
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          const after = await detl(ctx, OPEN_BOOK, saved.vchNo);
          assert.deepEqual(after, before);
          assert.deepEqual([after[0].hm2, after[0].krcost], ['HUID2A9Z', 1200]);
          return {
            observation: `reopened and saved unchanged: ${JSON.stringify(after)}`,
            expected: 'the same BAR_DETL row, hallmark id and karigar cost kept',
            database: { before, after },
            downstream: { kept: true },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'edit.weights',
      'T09',
      'mutation',
      'TR_TAG_OPBL edit rewrites the voucher: a new gross and net weight replace the detail and the one stock row',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        try {
          await reopen(page, saved.vchNo);
          await grid(page, 'grossWt', 1).fill('12');
          await grid(page, 'netWt', 1).fill('11.5');
          const response = await save(page);
          assert.equal(response.status(), 200, await response.text());
          const rows = await detl(ctx, OPEN_BOOK, saved.vchNo);
          const posted = await stock(ctx, OPEN_BOOK, saved.vchNo);
          // 11.5 × 91.6 / 100 = 10.534
          assert.deepEqual(
            rows.map((r) => [r.tag, r.gwt, r.nwt, r.fine]),
            [[saved.tagNos[0], 12, 11.5, 10.534]],
          );
          assert.deepEqual(
            posted.map((r) => [r.tag, r.gwt, r.nwt, r.fine]),
            [[saved.tagNos[0], 12, 11.5, 10.534]],
          );
          return {
            observation: `detail ${JSON.stringify(rows)}; stock ${JSON.stringify(posted.map((r) => [r.gwt, r.nwt]))}`,
            expected: 'one tag, 12 / 11.5 / 10.534',
            database: { detail: rows, stock: posted },
            downstream: { stockRows: posted.length },
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'delete.audit',
      'T10',
      'mutation',
      'TR_TAG_OPBL.cs:11387-11431: Delete confirms, writes DELETE_DATA, removes the voucher and its stock, and says "Delete Success."',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        // Voucher and tag numbers are both reused once the last voucher of a book or product is deleted (MAX + 1,
        // TR_TAG_OPBL.cs:10352-10357, :9696), so only the rows this delete writes are read.
        const [mark] = await ctx.rows(
          `SELECT coalesce(max(row_id),0)::bigint::text m FROM "DELETE_DATA" WHERE tenant_id=$1`,
        );
        const response = await removeVoucher(page, saved.vchNo);
        assert.equal(response.status(), 200, await response.text());
        await page.getByText('Delete Success.', { exact: true }).waitFor();
        const header = await ctx.rows(
          `SELECT 1 FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          OPEN_BOOK,
          saved.vchNo,
        );
        const posted = await stock(ctx, OPEN_BOOK, saved.vchNo);
        const audit = await ctx.rows(
          `SELECT "VCH_DESC" d, coalesce("VCH_FINE_CR",0)::float fcr FROM "DELETE_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND row_id > $4::bigint`,
          OPEN_BOOK,
          saved.vchNo,
          mark.m,
        );
        assert.equal(header.length, 0);
        assert.equal(posted.length, 0);
        assert.deepEqual(audit, [{ d: `ItCode/${GOLD} TagNo/${saved.tagNos[0]}`, fcr: 10 }]);
        return {
          observation: `deleted; audit ${JSON.stringify(audit)}`,
          expected: 'no voucher, no stock, one DELETE_DATA row',
          database: { header, stock: posted, audit },
          downstream: { deleted: true },
        };
      },
    ),
    C(
      'rights.clerk-view-only',
      'T11',
      'refusal',
      'TR_TAG_OPBL.cs:10787 (save of an existing voucher without FRM_EDIT), :11374 (delete without FRM_DELETE) and :11479 (print without FRM_PRINT) answer "You Have No Rights....." and "You Have No Print Rights....."; the server refuses the same calls',
      async (ctx) => {
        const admin = (await ctx.session()).page;
        const saved = await enter(admin, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Inventory','Tag Opening','Y','N','N','N')`,
          TENANT,
          USERS.clerk.user,
        );
        try {
          const { page } = await ctx.session(as(USERS.clerk.user));
          await reopen(page, saved.vchNo);
          await grid(page, 'grossWt', 1).fill('12');
          const update = await save(page);
          assert.equal(update.status(), 403);
          await ownMessage(page, 'You Have No Rights.....').waitFor();
          const remove = await refusedDelete(page, saved.vchNo, 'You Have No Rights.....');
          assert.equal(remove.status(), 403);
          const print = await page.request.post(
            `/api/stock/tag-opening/${saved.vchNo}/print?coBook=${OPEN_BOOK}`,
            { data: {} },
          );
          assert.equal(print.status(), 403);
          assert.match(await print.text(), /You Have No Print Rights\.\.\.\.\./);
          const rows = await detl(ctx, OPEN_BOOK, saved.vchNo);
          const posted = await stock(ctx, OPEN_BOOK, saved.vchNo);
          assert.deepEqual([rows.map((r) => r.gwt), posted.map((r) => r.gwt)], [[10.5], [10.5]]);
          return {
            observation: `clerk: update ${update.status()}, delete ${remove.status()}, print ${print.status()}; the voucher is unchanged`,
            expected: 'the desktop texts and 403s; gross stays 10.5',
            database: { detail: rows, stock: posted },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Tag Opening'`,
            TENANT,
            USERS.clerk.user,
          );
          await removeVoucher(admin, saved.vchNo);
        }
      },
    ),
    C(
      'delete.unknown-rights-ask',
      'T11',
      'refusal',
      'B394 (as B393 on the voucher screens): when the read of the session rights (/me) fails, Delete does not say "You Have No Rights....." on its own; it asks "Are You Sure To Delete This Voucher now?" (TR_TAG_OPBL.cs:11387) and the route decides (:11374 is checked again there): for a clerk without FRM_DELETE it refuses 403 and the voucher and its stock stay',
      async (ctx) => {
        const admin = (await ctx.session()).page;
        const saved = await enter(admin, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Inventory','Tag Opening','Y','Y','N','Y')`,
          TENANT,
          USERS.clerk.user,
        );
        try {
          const before = {
            detail: await detl(ctx, OPEN_BOOK, saved.vchNo),
            stock: await stock(ctx, OPEN_BOOK, saved.vchNo),
          };
          const { page } = await ctx.session(as(USERS.clerk.user));
          // The layout reads /me first; the screen opens by its menu link while its own rights read fails.
          await page.goto('/dashboard');
          const link = page.locator('nav a[href="/txn/tag-opening"]');
          await link.waitFor();
          const answer = await withoutRights(page, async () => {
            await link.click();
            await page.getByRole('heading', { name: /^Tag Opening/ }).waitFor();
            const box = page.getByLabel('Voucher No', { exact: true });
            await fillVoucherNo(page, saved.vchNo);
            await Promise.all([
              page.waitForResponse((r) => isApi(r, 'GET', `/stock/tag-opening/${saved.vchNo}`)),
              box.press('Enter'),
            ]);
            await page.getByTestId('tag-opening-loaded').waitFor();
            const asked = acceptQuestions(page);
            const [response] = await Promise.all([
              page.waitForResponse((r) => isApi(r, 'DELETE', `/stock/tag-opening/${saved.vchNo}`)),
              deleteButton(page).click(),
            ]);
            return { asked, status: response.status() };
          });
          const after = {
            detail: await detl(ctx, OPEN_BOOK, saved.vchNo),
            stock: await stock(ctx, OPEN_BOOK, saved.vchNo),
          };
          const observation = `asked ${JSON.stringify(answer.asked.slice(0, 1))}; route ${answer.status}; rows ${before.detail.length}/${before.stock.length} -> ${after.detail.length}/${after.stock.length}`;
          const expected = `asked ["Are You Sure To Delete This Voucher now?"]; route 403; rows ${before.detail.length}/${before.stock.length} -> ${before.detail.length}/${before.stock.length}`;
          assert.equal(observation, expected);
          assert.deepEqual(after, before);
          return { observation, expected, database: { before, after } };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Tag Opening'`,
            TENANT,
            USERS.clerk.user,
          );
          await removeVoucher(admin, saved.vchNo);
        }
      },
    ),
    C(
      'concurrency.two-operators',
      'T12',
      'mutation',
      'N51 version token (D17): two operators open one voucher; the first update wins and the second is refused with 409 instead of silently replacing it (the desktop lets the later save win)',
      async (ctx) => {
        const a = (await ctx.session()).page;
        const b = (await ctx.session(as(USERS.admin.user, `${USERS.admin.user}#2`))).page;
        const saved = await enter(a, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        try {
          await reopen(a, saved.vchNo);
          await reopen(b, saved.vchNo);
          await grid(a, 'grossWt', 1).fill('12');
          await grid(a, 'netWt', 1).fill('11.5');
          const first = await save(a);
          assert.equal(first.status(), 200, await first.text());
          await grid(b, 'grossWt', 1).fill('13');
          await grid(b, 'netWt', 1).fill('12.5');
          const second = await save(b);
          assert.equal(second.status(), 409);
          await b.locator('.msg[role="alert"]').waitFor();
          const rows = await detl(ctx, OPEN_BOOK, saved.vchNo);
          assert.deepEqual(
            rows.map((r) => [r.gwt, r.nwt]),
            [[12, 11.5]],
          );
          return {
            observation: `first update ${first.status()}, second ${second.status()}; stored ${JSON.stringify(rows.map((r) => [r.gwt, r.nwt]))}`,
            expected: 'one result (12 / 11.5) and a defined conflict',
            database: { detail: rows },
            downstream: { secondStatus: second.status() },
          };
        } finally {
          await removeVoucher(a, saved.vchNo);
        }
      },
    ),
    C(
      'retry.same-key-replayed',
      'T13',
      'mutation',
      'D18 / N52: a create sent again with the same Idempotency-Key (a lost acknowledgement, a double click) replays the first answer and writes the voucher once',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          OPEN_BOOK,
        );
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
        const first = await save(page, () =>
          page.getByRole('button', { name: 'Save', exact: true }).dblclick(),
        );
        assert.equal(first.status(), 201, await first.text());
        const saved = await first.json();
        await page
          .getByText(/Saved — voucher #/)
          .first()
          .waitFor();
        const replay = await page.request.fetch(first.request());
        const after = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          OPEN_BOOK,
        );
        const posted = await stock(ctx, OPEN_BOOK, pad(saved.vchNo));
        try {
          assert.equal(replay.status(), 201, await replay.text());
          assert.equal(replay.headers()['idempotency-replayed'], 'true');
          assert.deepEqual((await replay.json()).vchNo, saved.vchNo);
          assert.equal(after[0].n - before[0].n, 1, 'one tag row was written');
          assert.equal(posted.length, 1, 'one stock row was written');
          return {
            observation: `replay ${replay.status()} (Idempotency-Replayed ${replay.headers()['idempotency-replayed']}); tag rows +${after[0].n - before[0].n}, stock rows ${posted.length}`,
            expected: 'one voucher',
            database: { tags: after[0].n - before[0].n, stock: posted },
            downstream: { replayed: true },
          };
        } finally {
          await removeVoucher(page, pad(saved.vchNo));
        }
      },
    ),
    C(
      'rollback.save-and-delete',
      'T14',
      'refusal',
      'The desktop writes the voucher table by table (TR_TAG_OPBL.cs:11100-11300); the web writes it in one transaction: a fault on any one table leaves the whole tenant unchanged, and a faulted delete leaves the voucher intact',
      async (ctx) => {
        const { page } = await ctx.session();
        const initial = await tenantFingerprint(ctx);
        const probe = await enter(page, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        const tables = changedTables(initial, await tenantFingerprint(ctx)).filter(
          (t) => t !== 'api_command_receipt',
        );
        assert.ok(tables.includes('BAR_DETL') && tables.includes('MAIN_STOCK'), tables.join());
        await removeVoucher(page, probe.vchNo);
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
        // SRNO_MAST's tag-number counter is updated in place, so its fault is an UPDATE fault; the tags' own SRNO_MAST
        // rows (B235) are written after the voucher set, so every fault below also takes them back.
        const updatedTables = tables.filter((t) => t === 'SRNO_MAST');
        const result = await rollbackMatrix(ctx, {
          tables: tables.filter((t) => !updatedTables.includes(t)),
          updatedTables,
          book: OPEN_BOOK,
          headerTable: 'BAR_DETL',
          // The probe above took the next number and was deleted again, so a save that consumed nothing reuses it.
          expectedNo: Number(probe.vchNo),
          submit: () => save(page),
        });
        const saved = pad(result.vchNo);
        // Delete faults: the voucher must survive each failed delete.
        await reopen(page, saved);
        const before = await tenantFingerprint(ctx);
        for (const table of tables.filter((t) => !updatedTables.includes(t)))
          await withWriteFault(ctx, table, 'DELETE', async () => {
            const [response] = await Promise.all([
              page.waitForResponse((r) => isApi(r, 'DELETE', `/stock/tag-opening/${saved}`)),
              deleteButton(page).click(),
            ]);
            assert.ok(response.status() >= 400, `delete with a fault on ${table}`);
            assert.deepEqual(
              changedTables(before, await tenantFingerprint(ctx)),
              [],
              `fault on ${table}: nothing changed`,
            );
          });
        const gone = await removeVoucher(page, saved);
        assert.equal(gone.status(), 200, await gone.text());
        return {
          observation: `save faults on ${tables.join(', ')}: ${JSON.stringify(result.attempts)}; delete faults checked on the same tables`,
          expected: 'the whole tenant unchanged on each failed write',
          database: { tables, attempts: result.attempts },
        };
      },
    ),
    C(
      'settings.counter-mandatory',
      'T15',
      'refusal',
      'TR_TAG_OPBL.cs:10791-10803: with MsCntrStk (CO_SET_NEW.COUNTER_STK) = Y a row with an item and no counter answers "Please Insert Counter Code and Try Because It is Mandatory..." and the voucher is not saved; with it off the same row saves',
      async (ctx) => {
        const { page } = await ctx.session();
        const [before] = await ctx.rows(
          `SELECT count(*)::int n, max("COUNTER_STK") v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const setting = (value) =>
          before.n
            ? ctx.owner.$executeRawUnsafe(
                `UPDATE "CO_SET_NEW" SET "COUNTER_STK"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
                TENANT,
                value,
              )
            : ctx.owner.$executeRawUnsafe(
                `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","COUNTER_STK") VALUES ($1,'01',$2)`,
                TENANT,
                value,
              );
        const count = async () =>
          (
            await ctx.rows(
              `SELECT count(*)::int n FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
              OPEN_BOOK,
            )
          )[0].n;
        await setting('Y');
        let saved;
        try {
          const rows = await count();
          await openScreen(page);
          await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
          // The desktop's counter column is filled by the user, not by the item; clear anything the screen preset.
          await grid(page, 'tblCode', 1).fill('');
          const refused = await save(page);
          assert.equal(refused.status(), 400);
          await page
            .getByText('Please Insert Counter Code and Try Because It is Mandatory...', {
              exact: true,
            })
            .waitFor();
          assert.equal(await count(), rows, 'nothing was written');
          await page.waitForFunction(
            () =>
              document.activeElement?.getAttribute('aria-label') === 'Tag opening tblCode row 1',
          );
          // With the counter filled the same screen saves.
          await grid(page, 'tblCode', 1).fill('001');
          const ok = await save(page);
          assert.equal(ok.status(), 201, await ok.text());
          saved = pad((await ok.json()).vchNo);
          assert.equal(await count(), rows + 1);
          return {
            observation: `no counter: ${refused.status()} with the desktop text; counter 001: ${ok.status()}`,
            expected: 'refused without a counter, saved with one',
            database: { rows, after: rows + 1 },
          };
        } finally {
          if (before.n)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET_NEW" SET "COUNTER_STK"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
              before.v,
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
            );
          if (saved) await removeVoucher(page, saved);
        }
      },
    ),
    C(
      'output.tag-stock-report',
      'T16',
      'output',
      'RP_TAG: an opened tag is in the Tag-Stock report until it is sold or deleted',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [
          { counter: '001', gross: '10.5', net: '10', touch: '91.6' },
        ]);
        try {
          await page.goto('/reports/tag-stock');
          await page.getByRole('heading', { name: 'Tag Stock', exact: true }).waitFor();
          await page.getByLabel('TagNo', { exact: true }).fill(saved.tagNos[0]);
          await page.getByRole('button', { name: 'Stock Tag', exact: true }).click();
          const grid = page.getByTestId('tag-stock-grid');
          const row = grid.locator('tbody tr', { hasText: saved.tagNos[0] }).first();
          await row.waitFor();
          const heads = (await grid.locator('thead th').allInnerTexts()).map((t) => t.trim());
          const all = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
          const at = (name) => all[heads.indexOf(name)];
          // RP_TAG Stock columns: tag, item, counter, design, pieces, gross and net weight (n3).
          const cells = [
            at('Tag No'),
            at('It Code'),
            at('Design'),
            at('Counter'),
            at('Pcs'),
            at('Grwt'),
            at('Net Wt'),
          ];
          assert.deepEqual(cells, [saved.tagNos[0], GOLD, '', '001', '1', '10.500', '10.000']);
          const text = cells.join(' | ');
          return {
            observation: `report row: ${text}`,
            expected: `${saved.tagNos[0]} | ${GOLD} | | 001 | 1 | 10.500 | 10.000`,
            output: Buffer.from(text),
          };
        } finally {
          await removeVoucher(page, saved.vchNo);
        }
      },
    ),
    C(
      'keyboard.number-box-and-alt-s',
      'T17',
      'mutation',
      'TR_TAG_OPBL tVchNo_KeyDown (:11879): Enter opens the typed voucher and moves to the date, F1 lists the vouchers; BtnSave "&Save" (:3135): Alt+S saves',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', net: '10', touch: '91.6' });
        const response = await save(page, () => page.keyboard.press('Alt+s'));
        const body = await response.json();
        assert.equal(response.status(), 201, JSON.stringify(body));
        const vchNo = pad(body.vchNo);
        try {
          await openScreen(page);
          const box = page.getByLabel('Voucher No', { exact: true });
          await fillVoucherNo(page, vchNo);
          await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `/stock/tag-opening/${vchNo}`)),
            box.press('Enter'),
          ]);
          await page.getByTestId('tag-opening-loaded').waitFor();
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Date',
          );
          await box.focus();
          await box.press('F1');
          // TOP-004: BtnF1_Click (:11445-11470) lists the vouchers in these five columns; a pick opens one on its date.
          const help = page.getByRole('dialog', { name: 'Voucher help', exact: true });
          await help.waitFor();
          assert.deepEqual(
            (await help.locator('thead th').allTextContents()).map((text) => text.trim()),
            ['VchNo', 'VchDate', 'StkItCode', 'Remark', 'User'],
          );
          await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', `/stock/tag-opening/${vchNo}`)),
            help.locator('tr[data-code]', { hasText: vchNo }).dblclick(),
          ]);
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Date',
          );
          return {
            observation: `Alt+S saved ${vchNo}; Enter reopened it and focused the date; F1 listed it`,
            expected: 'the desktop voucher number keys',
            database: { vchNo },
            downstream: { reopened: true },
          };
        } finally {
          await removeVoucher(page, vchNo);
        }
      },
    ),
    C(
      'journey.sold-tag-blocks-delete',
      'T18',
      'mutation',
      'TR_TAG_OPBL.cs:11376-11385: once the opened tag is sold through Sales Invoice, deleting the opening is refused with the desktop message',
      async (ctx) => {
        const { page } = await ctx.session();
        const saved = await enter(page, [{ gross: '10.5', net: '10', touch: '91.6' }]);
        const tagNo = saved.tagNos[0];
        await page.goto('/txn/sales');
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill(PARTIES.local.code);
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await party.press('Enter');
        const tagCell = page.locator('[data-grid-row="0"][data-grid-column="1"] input').first();
        await tagCell.fill(tagNo);
        await tagCell.locator('xpath=..').getByText(tagNo, { exact: true }).first().waitFor();
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/sales/tag-scan'),
          tagCell.press('Enter'),
        ]);
        // The scan fills Pcs, which a tagged row locks (SAL-029, TR_SALE.cs:9244-9246).
        await page.waitForFunction(
          () =>
            document.querySelector('[data-grid-row="0"][data-grid-column="2"] input')?.value ===
            '1',
        );
        await page.locator('[data-grid-row="0"][data-grid-column="6"] input').first().fill('6000');
        const [sale] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/sales',
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        assert.equal(sale.status(), 201, await sale.text());
        const saleNo = pad((await sale.json()).vchNo);
        const sold = await ctx.rows(
          `SELECT "TR_TYPE" tr, "ITM_SIGN" sg FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "ITM_SIGN"='-'`,
          tagNo,
        );
        assert.equal(sold.length, 1, 'the sale took the tag out of stock');
        const soldText = 'You Cant Delete This Voucher Because  Tag Use in Sales Transection....';
        const refused = await refusedDelete(page, saved.vchNo, soldText);
        assert.equal(refused.status(), 400);
        assert.ok((await refused.text()).includes(soldText));
        const still = await stock(ctx, OPEN_BOOK, saved.vchNo);
        assert.equal(still.length, 1);
        // Delete the sale through Sales Invoice; the tag is back in stock and the opening can go.
        await page.goto('/txn/sales');
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        // The Load button does nothing until the configured sales book has been read.
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
        for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
        await fillVoucherNo(page, saleNo);
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await page
          .getByTestId('sales-loaded')
          .filter({ hasText: `Loaded #${saleNo}` })
          .waitFor();
        const [saleDeleted] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/sales\//.test(r.url()),
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(saleDeleted.status(), 200, await saleDeleted.text());
        const removed = await removeVoucher(page, saved.vchNo);
        assert.equal(removed.status(), 200, await removed.text());
        await page.getByText('Delete Success.', { exact: true }).waitFor();
        return {
          observation: `tag ${tagNo} sold on ${saleNo} (${JSON.stringify(sold)}); delete of opening ${saved.vchNo} refused; after the sale was deleted the opening deleted`,
          expected: 'the desktop refusal while sold; the opening deletes once the sale is gone',
          database: { sold, openingWhileSold: still },
          downstream: { sale: saleNo, openingDeleted: true },
        };
      },
    ),
    C(
      'u265.date-enter-and-save-clears',
      'T17',
      'mutation',
      'U265: mVchDate_KeyDown sends Tab after a good date (TR_TAG_OPBL.cs:11928-11935) to It Type (cboItType, TabIndex 2); cboItType_KeyDown (:12561-12597) enters grid row 1 at ItCode on Tag Opening and tabs on to the stock item code (tItCode, TabIndex 4) on Only Tag Entry. BtnSave_Click keeps CurPrnVch, runs CLEAR_DATA and calls BtnPrint_Click (:11133-11138): next Vch No, an empty grid, and the print choice MS_PRINT (:11330). At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 5000 },
          );
        // Only Tag Entry: Vch No > Date > It Type > Stock Item Code.
        await openScreen(page, { tagGen: true });
        await page.getByLabel('Voucher No', { exact: true }).focus();
        await page.keyboard.press('Enter');
        await at('Date');
        await page.keyboard.press('Enter');
        await at('Item Type');
        await page.keyboard.press('Enter');
        await at('Stock Item Code');
        // Tag Opening: Vch No > Date > It Type > grid ItCode.
        await openScreen(page);
        await page.getByLabel('Voucher No', { exact: true }).focus();
        await page.keyboard.press('Enter');
        await at('Date');
        await page.keyboard.press('Enter');
        await at('Item Type');
        await page.keyboard.press('Enter');
        await at('Item code row 1');
        await fillTag(page, 1, { gross: '4.000' });
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname === '/api/stock/tag-opening',
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        const body = await response.json();
        assert.equal(response.status(), 201, JSON.stringify(body));
        const first = pad(body.vchNo);
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.waitFor();
        const box = await menu.boundingBox();
        assert.ok(box && box.y < 768, 'the print choice is seen at 1366x768');
        for (const copy of ['Original', 'Duplicate', 'Triplicate'])
          await menu.getByLabel(copy).waitFor();
        assert.equal(
          await page.getByTestId('tag-opening-loaded').count(),
          0,
          'no voucher stays open',
        );
        assert.equal(await page.getByLabel('Item code row 1', { exact: true }).inputValue(), '');
        // B38: CLEAR_DATA writes MAX(VCH_NO)+1 into Vch No with the clear, so the box is not blank while the book is read
        // again (read at once, while the print choice is up).
        const [{ n: nextNo }] = await ctx.rows(
          `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${OPEN_BOOK}'`,
        );
        assert.equal(
          await page.getByLabel('Voucher No', { exact: true }).inputValue(),
          String(nextNo).padStart(5, '0'),
          'Vch No holds the next number right after the save',
        );
        await ctx.shot(page, 'after-save');
        await menu.getByRole('button', { name: 'Exit', exact: true }).click();
        const vch = page.getByLabel('Voucher No', { exact: true });
        await page.waitForFunction(
          (taken) => {
            const el = document.querySelector('[aria-label="Voucher No"]');
            return document.activeElement === el && Number(el.value) > Number(taken);
          },
          first,
          { timeout: 8000 },
        );
        const next = await vch.inputValue();
        // A second Save makes a second voucher, not an edit of the first.
        await fillTag(page, 1, { gross: '3.000' });
        const second = await save(page);
        const secondBody = await second.json();
        assert.equal(second.status(), 201, JSON.stringify(secondBody));
        assert.notEqual(pad(secondBody.vchNo), first);
        const rows = await ctx.rows(
          `SELECT "VCH_NO" v, count(*)::int n FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO" IN ($3,$4)
            GROUP BY "VCH_NO" ORDER BY "VCH_NO"`,
          OPEN_BOOK,
          first,
          pad(secondBody.vchNo),
        );
        assert.deepEqual(
          rows.map((r) => r.n),
          [1, 1],
        );
        // The tag vouchers are removed again, so later modules list only their own (Tag Print's voucher help).
        for (const vchNo of [pad(secondBody.vchNo), first]) {
          const removed = await removeVoucher(page, vchNo);
          assert.equal(removed.status(), 200, await removed.text());
        }
        return {
          observation: `Date > It Type > ItCode (Only Tag Entry: > Stock Item Code); saved ${first}, cleared to ${next} with the print choice; second save ${pad(secondBody.vchNo)}`,
          expected: 'the desktop Enter walk from the date, CLEAR_DATA and MS_PRINT after Save',
          database: { rows },
          downstream: { next, second: pad(secondBody.vchNo) },
        };
      },
    ),
    C(
      'u284.stock-item-enter-to-grid',
      'T17',
      'read-only',
      'U284 (WIN2-WORKFLOW-1 W1-03): tItCode_KeyDown (NextDm TR_TAG_OPBL.cs:12176-12236) on Enter with a code ITEM_MAST has fills tItName and the stock balance and puts the cursor in grid row 1 ItCode (MSG.Col = 2, MSG.Row = 1, MSG_EnterCell, TEXT_ENTRY.Focus(), :12212-12235), not back in Vch No; an unknown code opens the item help and its pick leaves the cursor in the box (:12187-12201). At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const focused = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 5000 },
          );
        await openScreen(page, { tagGen: true });
        await page.getByLabel('Voucher No', { exact: true }).focus();
        await page.keyboard.press('Enter');
        await at('Date');
        await page.keyboard.press('Enter');
        await at('Item Type');
        await page.keyboard.press('Enter');
        await at('Stock Item Code');
        // Typed and Enter at once: the exact code is looked up, accepted, and the cursor is in grid row 1 ItCode.
        await page.keyboard.type(GOLD);
        await page.keyboard.press('Enter');
        await at('Item code row 1');
        await page.getByTestId('tag-opening-stock-item').waitFor();
        const afterTyped = await focused();
        // Enter again on the accepted code (back in the box): grid row 1 ItCode again, never Vch No.
        await page.getByLabel('Stock Item Code', { exact: true }).focus();
        await page.keyboard.press('Enter');
        await at('Item code row 1');
        const afterAgain = await focused();
        assert.notEqual(afterAgain, 'Voucher No');
        await ctx.shot(page, 'u284-grid-itcode');
        return {
          observation: `Enter on Stock Item Code ${GOLD}: focus ${afterTyped}; Enter again on the accepted code: focus ${afterAgain}`,
          expected: 'Item code row 1 both times (desktop grid row 1 ItCode)',
        };
      },
    ),
    ...wpM2Cases,
    ...tagOpeningRowCases({ C, openScreen, grid, fillTag }),
    ...wpM2gCases,
    ...desktopCases,
    ...c5Cases,
    ...weightCases,
    hiddenColumnCase(C, {
      ...{ grid: 'TAG_DETL', table: 'BAR_DETL', book: OPEN_BOOK },
      source: 'TR_TAG_OPBL.cs:5385-5400',
      enter: async (page) => {
        await openScreen(page);
        await fillTag(page, 1, { gross: '10', net: '10', touch: '91.6' });
      },
      open: reopen,
      save: (page) => save(page),
      texts: { DESIGN_NO: 'C10D', ITM_SIZE: '12' },
      leave: async (page, vchNo) => {
        const removed = await removeVoucher(page, vchNo);
        assert.ok(removed.ok(), await removed.text());
      },
    }),
  ],
};
