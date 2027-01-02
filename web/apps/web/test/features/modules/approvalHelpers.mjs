import { closePrintMenu } from './printMenu.mjs';
import assert from 'node:assert/strict';
import { fillVoucherNo } from './voucherBox.mjs';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { printRowsOf } from '../printRows.mjs';

export const TENANT = 'feature-e2e';
export const ISSUE_BOOK = 'TUR';
export const RETURN_BOOK = 'TRR';
export const EMPLOYEE = 'E01';
const startYear = fiscalYearStart();
export const YEAR = `${startYear}-${startYear + 1}`;
export const DAY = `${startYear}-07-10`;
let serial = 992000000;

export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
export const label = (page, name) => page.getByLabel(name, { exact: true });
/** The voucher date is a desktop masked box (DesktopDateInput, dd/MM/yyyy as DC_Main.SetDate reads it). */
export const dmy = (iso) => iso.split('-').reverse().join('/');
export const fillDate = (page, iso) => label(page, 'Vch Date').fill(dmy(iso));
export const isApi = (response, method, path) =>
  response.request().method() === method && new URL(response.url()).pathname === `/api${path}`;

export async function ensureApprovalFixture(ctx) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME")
     SELECT $1::text,'01',$2::text,'APPROVAL EMPLOYEE'
      WHERE NOT EXISTS (SELECT 1 FROM "EMP_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "EMP_CODE"=$2::text)`,
    TENANT,
    EMPLOYEE,
  );
}

/** A live BAR_DETL tag plus its positive MAIN_STOCK row, as Tag Opening leaves it. */
export async function seedApprovalTag(ctx, prefix = 'AIE') {
  await ensureApprovalFixture(ctx);
  serial += 1;
  const tag = `${prefix}${String(serial).slice(-6)}`;
  const sr = serial - 992000000;
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
       "VCH_DATE","BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
       "ITM_TOUCH","ITM_FINE","TBL_CODE","IT_TYPE","APR_ISU","APP_TRFR")
     VALUES ($1,'01','01',$2,'TOP','09001',$3,$3,$4::date,'TAG OPENING','I',$5,$6,$7,1,10.5,10,91.6,
             9.16,'001','G','N','N')`,
    TENANT,
    YEAR,
    sr,
    DAY,
    tag,
    serial,
    ITEMS.gold.code,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
       "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
     VALUES ($1,'01','01',$2,'TOP','09001',$3,1,$4::date,$5,$6,$7,'P','+',1,1,10.5,10)`,
    TENANT,
    YEAR,
    sr,
    DAY,
    ITEMS.gold.code,
    tag,
    serial,
  );
  return { tag, serial };
}

/**
 * B249: the QA tag ORG00009 (1 pc, 5 g gross and net, labour G 100 = 500, no MRP, the gold item of group E1) with
 * RATE_MAST GR_RATE 70420 for its group on DAY and a rate view row on the business day (MS_OPNCOMP.cs:1373-1392), so a
 * fresh Approval Isu row prices it at 70420 / 10 = 7042.00 (TR_APR_ISU.cs:5073-5106). `cleanup` removes the rates.
 */
export async function seedRatedApprovalTag(ctx, prefix, today) {
  await ensureApprovalFixture(ctx);
  serial += 1;
  const tag = `${prefix}${String(serial).slice(-6)}`;
  const sr = serial - 992000000;
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
       "VCH_DATE","BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
       "ITM_TOUCH","ITM_FINE","TBL_CODE","IT_TYPE","APR_ISU","APP_TRFR","LBR_TYPE","LBR_RATE","LBR_AMT","ITM_MRP")
     VALUES ($1,'01','01',$2,'TOP','09001',$3,$3,$4::date,'TAG OPENING','I',$5,$6,$7,1,5,5,0,5,'001','G','N','N',
             'G',100,500,0)`,
    TENANT,
    YEAR,
    sr,
    DAY,
    tag,
    serial,
    ITEMS.gold.code,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
       "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
     VALUES ($1,'01','01',$2,'TOP','09001',$3,1,$4::date,$5,$6,$7,'P','+',1,1,5,5)`,
    TENANT,
    YEAR,
    sr,
    DAY,
    ITEMS.gold.code,
    tag,
    serial,
  );
  const days = today === DAY ? [DAY] : [DAY, today];
  for (const [i, day] of days.entries())
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
       VALUES ($1,'01','01',$2::date,$3,$4,$5)`,
      TENANT,
      day,
      9300 + i,
      ITEMS.gold.group,
      day === DAY ? 70420 : 71000,
    );
  return {
    tag,
    serial,
    cleanup: () =>
      ctx.owner.$executeRawUnsafe(
        `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "SR_NO" IN (9300,9301)`,
        TENANT,
      ),
  };
}

/** Open the full grid and wait for the rate-master answer to price row 1 (B249). */
export async function waitForTagRate(page, rate) {
  const cell = page.locator('table.grid').first().getByLabel('ItRate line 1', { exact: true });
  for (let i = 0; i < 50 && (await cell.inputValue()) !== rate; i++) await page.waitForTimeout(100);
  assert.equal(await cell.inputValue(), rate, 'ItRate line 1');
}

/**
 * Add the BAR_DETL richness and BAR_IDTL component copied by TR_APR_ISU tag selection. The stone is worked as the
 * desktop works it (:2902-2951): ConWt .25 x 2 = .5, the tag's less weight; ItAmt 5000 x .25; LbrAmt 12.5 x 2.
 */
export async function seedApprovalStone(ctx, source) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","OTH_DETL_POSTING")
     SELECT $1::text,'01','DIAE1','E2E ROUND DIAMOND','D','DI','Y'
      WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "IT_CODE"='DIAE1')`,
    TENANT,
  );
  await ctx.owner.$executeRawUnsafe(
    `UPDATE "BAR_DETL" SET "LOT_NO"='LOT-E2E',"ITM_COLOR"='ROSE',"TAG_COST"=501.25,
            "HM_ID"='HUID1',"HM_ID2"='HUID2',"HM_ID_WT"=.101,"HM_ID2_WT"=.102,
            "BAG_WT"=.15,"ITM_OTH_WT"=.5,"ITM_GHT_WT"=.25,"ITM_WEST_PRC"=2,
            "LBR_PRC"=1.25,"ITM_AMT"=61234,"KR_NET_WT"=10,"KR_TOUCH"=91,
            "KR_WEST_PRC"=1,"KR_FINE"=9.2,"RATE_TYPE"='W',"DESIGN_IMG_ID"='IMG-E2E'
      WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "TAG_NO"=$2 AND "VCH_SRNO"=$3`,
    TENANT,
    source.tag,
    source.serial,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
       "VCH_DATE","TAG_NO","VCH_SRNO","IT_CODE","IT_TYPE","DM_CODE","DM_NAME","DM_SIZE","DM_SFNO","DM_LEB",
       "IT_PCS","IT_PCS_WT","IT_GWT","KR_WT","IT_CON_PRC","IT_CON_WT","IT_RATE_TYPE","IT_RATE","IT_AMT",
       "IT_LBR_RATE","IT_LBR_AMT","IT_NET_AMT","KR_LESS_PRC","KR_CON_PRC","KR_CON_WT","KR_RATE","KR_AMT",
       "KR_LBR_RATE","KR_LBR_AMT","KR_NET_AMT")
     VALUES ($1,'01','01',$2,'TOP','09001',1,7,$3::date,$4,$5,'DIAE1','D','RD','Round','1.2MM','CERT-1','GIA',
             2,.02,.25,.24,2,.5,'W',5000,1250,12.5,25,1275,1,2,.48,4500,1080,90,21.6,1101.6)`,
    TENANT,
    YEAR,
    DAY,
    source.tag,
    source.serial,
  );
}

export async function pick(input, code) {
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: false }).first().waitFor();
  await input.press('Enter');
}

export async function openApproval(ctx, kind = 'issue', session) {
  await ensureApprovalFixture(ctx);
  const current = session ?? (await ctx.session());

  const { page } = current;
  await page.goto(kind === 'issue' ? '/txn/tour' : '/txn/tour-return');
  await page
    .getByRole('heading', {
      name: kind === 'issue' ? 'Approval Issue' : 'Approval Return',
      exact: true,
    })
    .waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  const expected = kind === 'issue' ? ISSUE_BOOK : RETURN_BOOK;
  for (let attempt = 0; attempt < 50 && (await book.inputValue()) !== expected; attempt += 1)
    await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), expected);
  return { ...current, page, book };
}

export async function fillIssue(page, tag, description = 'browser approval') {
  await fillDate(page, DAY);
  await pick(label(page, 'Party Code'), PARTIES.local.code);
  await pick(label(page, 'Employee Code'), EMPLOYEE);
  await label(page, 'Vch Desc').fill(description);
  const tagInput = label(page, 'TagNo line 1');
  await tagInput.fill(tag);
  await tagInput.locator('xpath=..').getByText(tag, { exact: false }).first().waitFor();
  await tagInput.press('Enter');
  await page.waitForFunction(() => {
    const input = document.querySelector('input[aria-label="ItCode line 1"]');
    return input && input.value;
  });
}

/** Saves and leaves the Print Menu by Exit: the form is out of reach until it closes (O2). `keepMenu`: the case uses the menu. */
export async function saveApproval(page, kind = 'issue', method = 'POST', { keepMenu } = {}) {
  const expectedPath = kind === 'issue' ? '/tour/issue' : '/tour/return';
  const [response] = await Promise.all([
    page.waitForResponse((answer) => {
      const path = new URL(answer.url()).pathname;
      if (answer.request().method() !== method) return false;
      if (method === 'POST') return path === `/api${expectedPath}`;
      return kind === 'issue'
        ? /^\/api\/tour\/\d+$/.test(path)
        : /^\/api\/tour\/return\/\d+$/.test(path);
    }),
    page.getByTestId(`approval-${kind}-save`).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}

/** Save a return that brings back less than went out: the web asks first, and Yes sends the same save again. */
export async function savePartReturn(page) {
  const asked = await saveApproval(page, 'return');
  assert.equal(asked.status(), 409, await asked.text());
  const [response] = await Promise.all([
    page.waitForResponse(
      (answer) =>
        answer.request().method() === 'POST' &&
        new URL(answer.url()).pathname === '/api/tour/return',
    ),
    page
      .getByRole('alertdialog', { name: 'Confirm part return', exact: true })
      .getByRole('button', { name: 'Yes', exact: true })
      .click(),
  ]);
  if (response.ok()) await closePrintMenu(page, response);
  return response;
}

export async function createIssue(ctx, tag, description = 'browser approval', session, options) {
  const { page } = await openApproval(ctx, 'issue', session);
  await fillIssue(page, tag, description);
  const response = await saveApproval(page, 'issue', 'POST', options);
  assert.equal(response.status(), 201, await response.text());
  const result = await response.json();
  await page.getByText(`Saved — Approval Issue #${result.vchNo}`, { exact: true }).waitFor();
  return { page, result, voucherNo: String(result.voucherNo), tag };
}

/**
 * U225: a loose piece in stock as a Sales Return's loose line leaves it (BAR_DETL + MAIN_STOCK TAG_NO N with its own id,
 * TR_SALE_RTN.cs:13895-13979), then issued on approval by picking its N row in the TagNo help (TR_APR_ISU.cs:4949-4963).
 * `typed` changes its GrWt before the save.
 */
export async function issueLoosePiece(ctx, gross, typed) {
  await ensureApprovalFixture(ctx);
  const id = 880000000 + (Date.now() % 10000000);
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
  await label(page, 'Vch Desc').fill('loose piece');
  const tagBox = label(page, 'TagNo line 1');
  await tagBox.focus();
  await tagBox.press('Enter');
  const help = page.getByTestId('lookup-help');
  await help.waitFor({ timeout: 8000 });
  await help
    .locator('tr[data-row]')
    .filter({ has: page.getByText('N', { exact: true }) })
    .filter({ has: page.getByText(new RegExp(`^${gross}\\.?0*$`)) })
    .first()
    .dblclick();
  await help.waitFor({ state: 'detached' });
  if (typed) {
    await label(page, 'GrWt line 1').fill(typed);
    await label(page, 'GrWt line 1').press('Tab');
  }
  const response = await saveApproval(page, 'issue');
  assert.equal(response.status(), 201, await response.text());
  const result = await response.json();
  return { page, id, voucherNo: String(result.voucherNo), tag: 'N' };
}

export async function reopenApproval(page, kind, voucherNo) {
  let box = label(page, 'Vch No');
  if (!(await box.isEditable())) {
    await page.getByTestId(`approval-${kind}-new`).click();
    box = label(page, 'Vch No');
  }
  await fillVoucherNo(page, voucherNo, 'Vch No');
  const path = kind === 'issue' ? `/api/tour/${voucherNo}` : `/api/tour/return/${voucherNo}`;
  await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === path),
    box.press('Enter'),
  ]);
  await page.getByText(`Loaded voucher ${voucherNo}`, { exact: true }).waitFor();
}

/**
 * Approval Rtn's Isu No (TR_APR_ISU.cs:7537-7630): F1 lists the pending issues, a pick loads the issue's open
 * lines and its party (B115), and "All Item In This Voucher Import?" is answered `answer` (the harness accepts).
 */
export async function pickIssue(page, issue, { answer = true } = {}) {
  let prompt = '';
  // The harness accepts every dialog (harness.mjs:331); a No answer replaces that handler for this one question.
  if (!answer) page.removeAllListeners('dialog');
  page.once('dialog', (dialog) => {
    prompt = dialog.message();
    if (!answer) {
      void dialog.dismiss();
      page.on('dialog', (next) => void next.accept());
    }
  });
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/pending-issues')),
    page.getByTestId('approval-return-issue-f1').click(),
  ]);
  const help = page.getByRole('dialog', { name: 'Pending Approval Issues', exact: true });
  // The pick fills Isu No, Year and Book and returns to Isu No (TR_APR_ISU.cs:7582-7595); Enter imports (:7599).
  await help
    .locator(`tr[data-row-key="${YEAR}/${ISSUE_BOOK}/${issue.voucherNo}"]`)
    .getByRole('button')
    .click();
  const box = label(page, 'Isu No');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Isu No');
  assert.equal(await box.inputValue(), issue.voucherNo);
  assert.equal(await label(page, 'Isu Book').inputValue(), ISSUE_BOOK);
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', '/tour/return/source')),
    box.press('Enter'),
  ]);
  return () => prompt;
}

export async function prepareReturn(ctx, issue, session) {
  const { page } = await openApproval(ctx, 'return', session);
  await fillDate(page, DAY);
  await pick(label(page, 'Employee Code'), EMPLOYEE);
  const prompt = await pickIssue(page, issue);
  await label(page, 'TagNo line 1').waitFor();
  await page.waitForFunction(
    (tag) => document.querySelector('input[aria-label="TagNo line 1"]')?.value === tag,
    issue.tag,
  );
  assert.equal(prompt(), 'All Item In This Voucher Import?');
  // B115: the party comes from the issue (TR_APR_ISU.cs:7621-7628).
  assert.equal(await label(page, 'Party Code').inputValue(), PARTIES.local.code);
  return page;
}

export async function createReturn(ctx, issue, description = 'browser return', session, options) {
  const page = await prepareReturn(ctx, issue, session);
  await label(page, 'Vch Desc').fill(description);
  const response = await saveApproval(page, 'return', 'POST', options);
  assert.equal(response.status(), 201, await response.text());
  const result = await response.json();
  await page.getByText(`Saved — Approval Return #${result.vchNo}`, { exact: true }).waitFor();
  return { page, result, voucherNo: String(result.voucherNo) };
}

export const approvalRows = (ctx, book, voucherNo) =>
  ctx.rows(
    `SELECT "BOOK_NAME" book,"VCH_TYPE" type,"INOUT_TYPE" inout,"TAG_NO" tag,"VCH_SRNO"::float8 serial,
            "ITM_NWT"::float8 net,"ITM_FINE"::float8 fine,"ISU_REC" received,"VCH_DESC" description
       FROM "APR_DETL" d LEFT JOIN "APR_DATA" h ON h.tenant_id=d.tenant_id AND h."CO_CODE"=d."CO_CODE"
        AND h."LC_CODE"=d."LC_CODE" AND h."CO_YEAR"=d."CO_YEAR" AND h."CO_BOOK"=d."CO_BOOK"
        AND h."VCH_NO"=d."VCH_NO"
      WHERE d.tenant_id=$1 AND d."CO_BOOK"=$2 AND d."VCH_NO"=$3 ORDER BY d."SR_NO"`,
    book,
    voucherNo,
  );

export const approvalStock = (ctx, book, voucherNo) =>
  ctx.rows(
    `SELECT "BOOK_NAME" book,"VCH_TYPE" type,"TR_TYPE" tr,"ITM_SIGN" sign,"TAG_NO" tag,
            "VCH_SRNO"::float8 serial,"ITM_NWT"::float8 net,"ITM_FINE"::float8 fine
       FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
    book,
    voucherNo,
  );

export const tagState = async (ctx, tag) =>
  (
    await ctx.rows(
      `SELECT b."APR_ISU" apr,b."APP_TRFR" transfer,
              coalesce((SELECT sum(CASE WHEN m."ITM_SIGN"='+' THEN 1 ELSE -1 END)::int FROM "MAIN_STOCK" m
                         WHERE m.tenant_id=b.tenant_id AND m."TAG_NO"=b."TAG_NO"),0) balance
         FROM "BAR_DETL" b WHERE b.tenant_id=$1 AND b."TAG_NO"=$2 ORDER BY b.row_id LIMIT 1`,
      tag,
    )
  )[0];

/** Every table an approval save or delete writes (TR_APR_ISU.cs:6123-6431, :6608-6680), counted per tenant. */
const WRITE_TABLES = [
  'APR_DATA',
  'APR_DETL',
  'APR_IDTL',
  'MAIN_STOCK',
  'DM_DATA',
  'REMARK_DATA',
  'TEMP_BOOK_DATA',
  'DELETE_DATA',
];
export async function approvalWriteCounts(ctx) {
  const counts = {};
  for (const table of WRITE_TABLES) {
    const [row] = await ctx.rows(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1`);
    counts[table] = row.n;
  }
  return counts;
}

/**
 * T14: run `work` while REMARK_DATA refuses the voucher's description row. REMARK_DATA is the writer's last
 * effect (after the APR rows, stock, BAR flag and source closure), so a committed partial save would show.
 */
export async function withRemarkFault(ctx, book, remark, work) {
  const name = `e2e_approval_fault_${book.toLowerCase()}`;
  await ctx.owner.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $fault$
     BEGIN
       IF NEW.tenant_id='${TENANT}' AND NEW."CO_BOOK"='${book}' AND upper(btrim(NEW."VCH_REMARK"))=upper('${remark}') THEN
         RAISE EXCEPTION 'e2e approval fault after every other write';
       END IF;
       RETURN NEW;
     END $fault$`,
  );
  await ctx.owner.$executeRawUnsafe(
    `CREATE TRIGGER ${name} AFTER INSERT ON "REMARK_DATA" FOR EACH ROW EXECUTE FUNCTION ${name}()`,
  );
  try {
    return await work();
  } finally {
    await ctx.owner.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name} ON "REMARK_DATA"`);
    await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
  }
}

export const SALE_BOOK = 'SL';
export const APPROVAL_IMPORT_PROMPT = 'All Approval Tag In This Voucher Import?';

/**
 * Sales Invoice "Apr No" import (TR_SALE.cs:5449-5450 "A", :20562-20590 help, :19669 Enter, :20050 prompt), then the
 * operator types the line rate and saves. Returns the sale number and the prompt the screen asked.
 */
export async function billApprovalInSales(page, issue, { rate = '6123.45' } = {}) {
  await page.goto('/txn/sales');
  await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== SALE_BOOK; i++)
    await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), SALE_BOOK);
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', '/sales/approval-help')),
    page.getByRole('button', { name: 'A', exact: true }).click(),
  ]);
  const help = page.getByRole('dialog', { name: 'Approval Help', exact: true });
  await help
    .locator(`tr[data-approval="${issue.voucherNo}"]`)
    .filter({ hasText: ISSUE_BOOK })
    .filter({ hasText: YEAR })
    .click();
  const aprNo = label(page, 'Apr No');
  assert.equal(await aprNo.inputValue(), issue.voucherNo);
  let prompt = '';
  // The harness accepts every dialog (harness.mjs:320); this only reads the question.
  page.once('dialog', (dialog) => {
    prompt = dialog.message();
  });
  await aprNo.focus();
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', '/sales/approval-import')),
    aprNo.press('Enter'),
  ]);
  const cell = (column) =>
    page.locator(`[data-grid-row="0"][data-grid-column="${column}"] input`).first();
  await page.waitForFunction(
    (tag) =>
      document.querySelector('[data-grid-row="0"][data-grid-column="1"] input')?.value === tag,
    issue.tag,
  );
  await cell(6).fill(rate);
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'POST', '/sales')),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  const saved = await response.json();
  await page.getByText(`Saved — Voucher #${saved.vchNo}`, { exact: false }).waitFor();
  await closePrintMenu(page);
  return {
    vchNo: String(saved.vchNo).padStart(5, '0'),
    version: String(saved.version ?? ''),
    prompt,
  };
}

/** Delete a sale through the Sales Invoice screen (TR_SALE.cs:16300-16330 reverses the approval closure). */
export async function deleteSaleInScreen(page, vchNo) {
  // The bill may have been saved past this screen, whose next number is then still this one: Cancel reads it again.
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/vouchers/neighbour')),
    page.getByRole('button', { name: 'Cancel', exact: true }).click(),
  ]);
  await fillVoucherNo(page, vchNo);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page
    .getByTestId('sales-loaded')
    .filter({ hasText: `Loaded #${vchNo}` })
    .waitFor();
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'DELETE', `/sales/${vchNo}`)),
    page.getByRole('button', { name: 'Delete', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
}

/** The sale's lines and stock rows for an approval-billed sale. */
export const saleApprovalRows = async (ctx, vchNo) => ({
  header: (
    await ctx.rows(
      `SELECT "AC_CODE" ac,"ISU_NO" no,"ISU_YRCD" yr,"ISU_DBCD" book FROM "SL_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='${SALE_BOOK}' AND "VCH_NO"=$2`,
      vchNo,
    )
  )[0],
  lines: await ctx.rows(
    `SELECT "TAG_NO" tag,"ISU_NO" no,"ISU_DBCD" book,"ISU_SRNO"::int sr FROM "SL_DETL"
      WHERE tenant_id=$1 AND "CO_BOOK"='${SALE_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  ),
  stock: await ctx.rows(
    `SELECT "SR_NO"::int sr,"TR_TYPE" tr,"ITM_SIGN" sign,"TAG_NO" tag FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "CO_BOOK"='${SALE_BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO","ISR_NO"`,
    vchNo,
  ),
});

/** The karigar weight and fine of a voucher's rows, by SR_NO. */
export const karigarRows = async (ctx, book, voucherNo) =>
  (
    await ctx.rows(
      `SELECT "ITM_GWT"::float8 gross,"KR_NET_WT"::float8 net,"KR_FINE"::float8 fine FROM "APR_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"='${book}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      voucherNo,
    )
  ).map((row) => [row.gross, row.net, row.fine]);

/**
 * Rate, Item Amt and Oth Amt of the printed line against the stored one: a zero Rate or Item Amt prints `-`, a zero Oth
 * Amt 0.00 (U389, C4-ai-view-desk.png).
 */
export async function assertPrintedLine(ctx, html, tag, coBook) {
  const [stored] = await ctx.rows(
    `SELECT coalesce("ITM_RATE",0)::float rate, coalesce("ITM_AMT",0)::float amount, coalesce("OTH_AMT",0)::float other
       FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "TAG_NO"=$3 ORDER BY row_id DESC LIMIT 1`,
    coBook,
    tag,
  );
  const cells = printRowsOf(html, 'line').find((r) => r[1].includes(tag)) ?? [];
  const plain = (v) => String(v).replace(/,/g, '');
  const dash = (v) => (v === 0 ? '-' : v.toFixed(2));
  assert.deepEqual(cells.slice(5, 8).map(plain), [
    dash(stored.rate),
    dash(stored.amount),
    stored.other.toFixed(2),
  ]);
}
