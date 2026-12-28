import assert from 'node:assert/strict';
import { stoneItemName } from './gridRows.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import {
  DAY,
  TENANT,
  createIssue,
  createReturn,
  fillDate,
  fillIssue,
  label,
  openApproval,
  pick,
  pickIssue,
  seedApprovalStone,
  seedApprovalTag,
} from './approvalHelpers.mjs';
import { pickHelpRow, readHelp } from './codeHelpShared.mjs';

/**
 * Rows of the function ledger for the forms that work on tags (docs/parity/functions/approval-isu.md, approval-rtn.md,
 * tag-cancel.md): the helps of the party, tag and stone cells, a tag number that is in stock twice, and the picture. Each
 * group runs with the module of its screen; `C` is that module's case builder.
 */
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, TENANT, ...params);

/** CO_SET_NEW.DESIGN_HELP = Y while `work` runs. */
async function withDesignHelp(ctx, work) {
  const set = (value) =>
    exec(
      ctx,
      `UPDATE "CO_SET_NEW" SET "DESIGN_HELP"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      value,
    );
  const [{ was }] = await ctx.rows(
    `SELECT "DESIGN_HELP" was FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  await set('Y');
  try {
    return await work();
  } finally {
    await set(was);
  }
}
const PIECES = ['TagNo', 'ItName', 'ItCode', 'DesignNo', 'GrWt', 'NetWt', 'Mrp'];
/** Gives the second tag the first one's number and other weights: one number on two pieces in stock. */
async function sameNumber(ctx, first, second) {
  for (const table of ['BAR_DETL', 'MAIN_STOCK'])
    await exec(
      ctx,
      `UPDATE "${table}" SET "TAG_NO"=$2,"ITM_GWT"=20.5,"ITM_NWT"=20 WHERE tenant_id=$1 AND "TAG_NO"=$3`,
      first,
      second,
    );
}
/** Types the number, sees both pieces in the help and takes the 20.5 g one. */
async function takeSecondPiece(page, tag) {
  const cell = label(page, 'TagNo line 1');
  await cell.fill(tag);
  await cell.press('Enter');
  const dialog = page.locator('[role="dialog"][data-lookup-open]');
  await dialog.waitFor();
  const heads = (await dialog.locator('thead th').allTextContents()).map((t) => t.trim());
  assert.deepEqual(heads, PIECES);
  const rows = dialog.locator('tbody tr[data-code]');
  assert.equal(await rows.count(), 2, 'the two pieces, no other tag');
  await rows.filter({ hasText: '20.500' }).dblclick();
  await page.waitForFunction(
    () => Number(document.querySelector('[aria-label="GrWt line 1"]')?.value) === 20.5,
  );
}
const DESIGN_FIRST = ['DesignNo', 'TagNo', 'ItName', 'ItCode', 'GrWt', 'NetWt', 'Mrp'];

/** A picture for a tag. */
async function tagPicture(ctx, tag, instance) {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await exec(
    ctx,
    `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE",
       "IMAGE_TYPE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
     VALUES ($1,'01','01','TAG',$2,$3,'T','image/png',$4,$5,'e2e')`,
    tag,
    instance,
    png.length,
    png,
  );
}
/** How far the picture may grow: the size it is shown in. */
const room = (picture) => picture.evaluate((img) => Number.parseInt(img.style.maxHeight, 10));

export const issueRowCases = (C) => [
  C(
    'rows.party-and-stone-help',
    'T04',
    'read-only',
    'TR_APR_ISU.cs:7376-7387: the party help leaves out account group 15 (AIS-009); :2651-2680: an unknown stone item opens the item help and its pick fills the cell (AIS-047)',
    async (ctx) => {
      const add = (code, name, group) =>
        exec(
          ctx,
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,$4)`,
          code,
          name,
          group,
        );
      await add('E15LOAN', 'AAA E2E LOAN', '15');
      await add('E20PARTY', 'AAA E2E PARTY', '20');
      try {
        const tag = await seedApprovalTag(ctx, 'ARH');
        await seedApprovalStone(ctx, tag);
        const { page } = await openApproval(ctx);
        await label(page, 'Party Code').focus();
        await page.keyboard.press('F1');
        const { heads, codes } = await readHelp(page);
        assert.deepEqual(heads, ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile']);
        assert.ok(codes.includes('E20PARTY'), `the party is listed: ${codes.slice(0, 8)}`);
        assert.ok(!codes.includes('E15LOAN'), 'the loan account is not');
        await fillIssue(page, tag.tag, 'help rows');
        const stone = label(page, 'ItCode row 1');
        await stone.fill('ZZQ');
        await stone.press('Enter');
        await pickHelpRow(page, 'DIAE1');
        await page.waitForFunction(
          () => document.querySelector('[aria-label="ItCode row 1"]')?.value === 'DIAE1',
        );
        await stoneItemName(ctx, page, 'DIAE1');
        return {
          observation: 'E20PARTY listed, E15LOAN not; ZZQ opened the item help and DIAE1 came back',
          expected: { heads, stone: 'DIAE1' },
        };
      } finally {
        await exec(
          ctx,
          `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" IN ('E15LOAN','E20PARTY')`,
        );
      }
    },
  ),
  C(
    'rows.tag-help-design-first-and-a-number-twice',
    'T04',
    'read-only',
    'TR_APR_ISU.cs:4946-4954: DESIGN_HELP = Y lists the design first (AIS-023); :5010-5039: a tag number twice in stock opens the list of the two (AIS-024)',
    async (ctx) =>
      withDesignHelp(ctx, async () => {
        const one = await seedApprovalTag(ctx, 'ART');
        const two = await seedApprovalTag(ctx, 'ART');
        await sameNumber(ctx, one.tag, two.tag);
        const { page } = await openApproval(ctx);
        await fillDate(page, DAY);
        await pick(label(page, 'Party Code'), PARTIES.local.code);
        const cell = label(page, 'TagNo line 1');
        await cell.fill('ZZNOTAG');
        await cell.press('Enter');
        const { heads } = await readHelp(page);
        assert.deepEqual(heads, DESIGN_FIRST);
        await takeSecondPiece(page, one.tag);
        return {
          observation: `${one.tag} stood twice; the 20.500 g piece was taken`,
          expected: { heads: DESIGN_FIRST, grossWt: 20.5 },
        };
      }),
  ),
  C(
    'rows.picture-double-click',
    'T16',
    'read-only',
    'TR_APR_ISU.cs:7310-7326: a double click on the picture enlarges it, another brings it back (AIS-050)',
    async (ctx) => {
      const tag = await seedApprovalTag(ctx, 'ARP');
      await tagPicture(ctx, tag.tag, tag.serial);
      const { page } = await openApproval(ctx);
      await fillIssue(page, tag.tag, 'picture');
      await label(page, 'Pcs line 1').focus();
      const picture = page.getByTestId('approval-image-preview');
      await picture.waitFor();
      const small = await room(picture);
      await picture.dblclick();
      const large = await room(picture);
      await picture.dblclick();
      assert.ok(large > small * 2, `${small} px grew to ${large} px`);
      assert.equal(await room(picture), small);
      return { observation: `${small} px, ${large} px, ${small} px`, expected: 'enlarged' };
    },
  ),
  C(
    'rows.whatsapp-of-the-opened-voucher',
    'T16',
    'read-only',
    'TR_APR_ISU.cs:6771-6781, decision D6 (AIS-015): the opened voucher has a WhatsApp link to the party mobile beside Print; a party without one has it greyed',
    async (ctx) => {
      const mobile = (value) =>
        exec(
          ctx,
          `UPDATE "AC_MAST" SET "AC_MOBILE"=$2 WHERE tenant_id=$1 AND "AC_CODE"=$3`,
          value,
          PARTIES.local.code,
        );
      const [{ was }] = await ctx.rows(
        `SELECT "AC_MOBILE" was FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"='${PARTIES.local.code}' LIMIT 1`,
      );
      const tag = await seedApprovalTag(ctx, 'ARW');
      const { page, voucherNo } = await createIssue(ctx, tag.tag, 'by whatsapp');
      const opened = async () => {
        await page.goto(`/txn/tour?coBook=TUR&vchNo=${voucherNo}`);
        await page.getByText(`Loaded voucher ${voucherNo}`, { exact: true }).waitFor();
        return page.getByTestId('whatsapp-share').first();
      };
      try {
        await mobile('9825012345');
        const link = new URL(await (await opened()).getAttribute('href'));
        assert.equal(link.origin + link.pathname, 'https://wa.me/919825012345');
        const text = link.searchParams.get('text');
        assert.ok(text.includes(`Approval Issue No = ${voucherNo} `), text);
        await mobile('');
        assert.equal(await (await opened()).isDisabled(), true);
        return { observation: text, expected: 'https://wa.me/919825012345' };
      } finally {
        await mobile(was);
      }
    },
  ),
];

export const returnRowCases = (C) => [
  C(
    'rows.nothing-left-and-design-first',
    'T04',
    'read-only',
    'TR_APR_ISU.cs:7614-7618: Enter on an issue with nothing left opens the list of issues again (ART-007); :4754-4757: DESIGN_HELP = Y lists the design first in the tag help (ART-014)',
    async (ctx) =>
      withDesignHelp(ctx, async () => {
        const tag = await seedApprovalTag(ctx, 'ARN');
        const other = await seedApprovalTag(ctx, 'ARN');
        const issue = await createIssue(ctx, tag.tag, 'comes back meanwhile');
        await createIssue(ctx, other.tag, 'still out');
        const { page } = await openApproval(ctx, 'return');
        await fillDate(page, DAY);
        await pickIssue(page, { ...issue, tag: tag.tag });
        await createReturn(ctx, { ...issue, tag: tag.tag });
        await label(page, 'Isu No').press('Enter');
        const issues = page.getByRole('dialog', { name: 'Pending Approval Issues', exact: true });
        await issues.waitFor();
        assert.equal(
          await issues.locator(`tr[data-row-key$="/${issue.voucherNo}"]`).count(),
          0,
          'the returned issue is not offered',
        );
        await page.keyboard.press('Escape');
        await issues.waitFor({ state: 'detached' });
        const cell = label(page, 'TagNo line 2');
        await cell.fill('ZZNOTAG');
        await cell.press('Enter');
        const tags = page.getByTestId('approval-return-tag-help');
        await tags.waitFor();
        const heads = (await tags.locator('thead th').allTextContents()).filter(Boolean);
        assert.deepEqual(heads.slice(0, 2), ['Design No', 'Tag No']);
        return {
          observation: `issue ${issue.voucherNo} came back: the list opened; tag help ${heads}`,
          expected: ['Design No', 'Tag No'],
        };
      }),
  ),
];

export const tagCancelRowCases = ({ C, open, pickTag, seedTag }) => [
  C(
    'rows.design-first-stone-help-and-picture',
    'T04',
    'read-only',
    'TR_TAG_CAN.cs:3875-3879: DESIGN_HELP = Y lists the design first (TCN-020); :2072-2098: an unknown stone item opens the item help (TCN-040); :5787-5803: a double click on the picture enlarges it (TCN-043)',
    async (ctx) =>
      withDesignHelp(ctx, async () => {
        const t = await seedTag(ctx, { component: true });
        await tagPicture(ctx, t.tag, t.srno);
        const page = await open(ctx);
        const cell = label(page, 'TagNo line 1');
        await cell.fill('ZZNOTAG');
        await cell.press('Enter');
        const { heads } = await readHelp(page);
        assert.deepEqual(heads, DESIGN_FIRST);
        await pickTag(page, 1, t.tag);
        const stone = label(page, 'ItCode row 1');
        await stoneItemName(ctx, page, await stone.inputValue());
        await stone.fill('ZZQ');
        await stone.press('Enter');
        const help = await readHelp(page);
        assert.deepEqual(help.heads, ['ItemName', 'ItCode', 'Group']);
        await label(page, 'Pcs line 1').focus();
        const picture = page.getByRole('img', { name: `Tag image ${t.tag}` });
        await picture.waitFor();
        const small = await room(picture);
        await picture.dblclick();
        await page.waitForTimeout(100);
        const large = await room(picture);
        assert.ok(large > small * 2, `${small} px grew to ${large} px`);
        return {
          observation: `design first; item help for the stone; picture ${small} px to ${large} px`,
          expected: { heads: DESIGN_FIRST, stoneHelp: help.heads },
        };
      }),
  ),
  C(
    'rows.a-number-twice-asks-which',
    'T04',
    'read-only',
    'TR_TAG_CAN.cs:3939-3970: a tag number on two pieces in stock opens the list of the two; the first is never taken unasked',
    async (ctx) => {
      const one = await seedTag(ctx);
      const two = await seedTag(ctx);
      await sameNumber(ctx, one.tag, two.tag);
      const page = await open(ctx);
      await takeSecondPiece(page, one.tag);
      return { observation: `${one.tag}: the 20.500 g piece`, expected: { grossWt: 20.5 } };
    },
  ),
];

export const tagOpeningRowCases = ({ C, openScreen, grid, fillTag }) => [
  C(
    'rows.stone-item-and-removal',
    'T05',
    'read-only',
    'TR_TAG_OPBL.cs:4304-4356 (TOP-054): the stone item gives Con%, P/W and Rate, and one with rate type F its rate as the NetAmt; :4216-4249 (TOP-057): Ctrl+D asks, then "Record is Deleted...."',
    async (ctx) => {
      await seedApprovalStone(ctx, await seedApprovalTag(ctx, 'TOS'));
      const [was] = await ctx.rows(
        `SELECT "CON_PRC" con,"OTH_RATE" rate,"OTH_RATE_TYPE" type FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='DIAE1' LIMIT 1`,
      );
      const item = (con, rate, type) =>
        exec(
          ctx,
          `UPDATE "ITEM_MAST" SET "CON_PRC"=$2,"OTH_RATE"=$3,"OTH_RATE_TYPE"=$4 WHERE tenant_id=$1 AND "IT_CODE"='DIAE1'`,
          con,
          rate,
          type,
        );
      const { page } = await ctx.session();
      const stone = (field) =>
        field === 'itCode'
          ? label(page, 'ItCode row 1')
          : page.getByTestId(`tag-opening-stone-${field}-0`);
      const pickStone = async () => {
        await openScreen(page);
        await fillTag(page, 1, { gross: '10.5', touch: '91.6' });
        await grid(page, 'grossWt', 1).focus();
        await stone('itCode').fill('ZZQ');
        await stone('itCode').press('Enter');
        await pickHelpRow(page, 'DIAE1');
        await page.waitForFunction(
          () =>
            Number(document.querySelector('[data-testid="tag-opening-stone-conPct-0"]')?.value) ===
            5,
        );
      };
      try {
        await item(5, 1200, 'W');
        await pickStone();
        assert.equal(await stone('rateType').inputValue(), 'W');
        assert.equal(Number(await stone('rate').inputValue()), 1200);
        const question = page.getByRole('dialog', {
          name: 'This Row Record will Removed permantley ?',
        });
        await stone('pcs').press('Control+d');
        await question.getByRole('button', { name: 'No', exact: true }).click();
        assert.equal(await stone('itCode').inputValue(), 'DIAE1', 'No keeps the row');
        await stone('pcs').press('Control+d');
        await question.getByRole('button', { name: 'Yes', exact: true }).click();
        const done = page.getByRole('dialog', { name: 'Record is Deleted....' });
        await done.getByRole('button', { name: 'OK', exact: true }).click();
        assert.equal(await stone('itCode').inputValue(), '');
        await item(5, 750, 'F');
        await pickStone();
        assert.equal(Number(await stone('netAmount').inputValue()), 750);
        assert.equal(Number(await stone('rate').inputValue()), 0);
        return {
          observation: 'Con% 5, W, 1200; type F: NetAmt 750; asked, kept, asked, deleted',
          expected: { conPct: 5, rateType: 'W', rate: 1200, netAmount: 750 },
        };
      } finally {
        await item(was.con, was.rate, was.type);
      }
    },
  ),
];
