import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { purgeCompany } from '../harness.mjs';
import { salesScreen as S } from './salesInvoice.mjs';

/** What the cases of keptChanges.mjs share: a sale that waits, its Save, and what changes meanwhile. */
export const SALES = '/txn/sales';
const AWAY = '/txn/contra';
const menu = (page, href) => page.locator(`nav a[href="${href}"]`).first();
export const mark = (page, href) => menu(page, href).getByTestId('waiting-entry');
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const settled = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(700);
  await page.waitForLoadState('networkidle');
};
export const go = async (page, href) => {
  await menu(page, href).click();
  await page.waitForURL((url) => url.pathname === href);
  await page.locator('main.content [data-mnemonic="exit"]').waitFor();
  await settled(page);
};
export const leave = async (page, href = SALES) => {
  await go(page, AWAY);
  await mark(page, href).waitFor();
};

export async function typeSale(page, party = PARTIES.local.code, line = S.LINE_A) {
  await S.openSales(page);
  await S.pickParty(page, party);
  await S.fillLine(page, 0, line);
  await settled(page);
}
/** What the operator typed: the party and the line's item, pieces, weights, touch, rate and making. */
export const entry = async (page) => {
  const typed = [await page.getByPlaceholder('search accounts… (F1)').first().inputValue()];
  for (const column of [0, 2, 3, 4, 5, 6, 7])
    typed.push(await S.cell(page, 0, column).inputValue());
  return typed;
};

export const exec = (ctx, sql, ...params) =>
  ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
export const bills = async (ctx) =>
  (await ctx.rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`))[0].n;
export const numberOf = async (response) => String((await response.json()).vchNo).padStart(5, '0');

/** Save is refused with `text`, nothing is written and the typed entry is still there. */
export async function refused(ctx, page, { status = 400, text }) {
  const [before, typed] = [await bills(ctx), await entry(page)];
  const response = await S.save(page, 'Save', { keepMenu: true });
  const body = await response.text();
  assert.equal(response.status(), status, body);
  assert.match(body, text);
  const told = page.locator('.msg.err').filter({ hasText: text }).first();
  await told.waitFor();
  assert.deepEqual(await entry(page), typed, 'the entry stays');
  assert.equal(await bills(ctx), before, 'nothing is written');
  return (await told.innerText()).trim();
}
/** Save goes through: one bill more, with its lines and a ledger that balances. */
export async function savedOnce(ctx, page, before, send = () => S.save(page)) {
  const response = await send();
  assert.equal(response.status(), 201, await response.text());
  const vchNo = await numberOf(response);
  const [header] = await S.header(ctx, vchNo);
  const lines = await S.lines(ctx, vchNo);
  const legs = await S.ledger(ctx, vchNo);
  assert.equal(await bills(ctx), before + 1, 'one bill');
  assert.equal(lines.length, 1);
  assert(legs.length > 0, 'the bill is in the ledger');
  const sum = (side) => Math.round(legs.reduce((all, leg) => all + leg[side], 0) * 100);
  assert.equal(sum('dr'), sum('cr'), 'the ledger balances');
  return { vchNo, header, lines, legs };
}
export const proof = ({ header, lines, legs }) => ({
  database: { party: header.AC_CODE, total: header.tot, rate: lines[0].rate },
  downstream: { legs },
});

/** A copy of a master row under another code. */
export async function clone(ctx, table, [key, nameKey], from, to) {
  const found = await ctx.rows(
    `SELECT column_name c FROM information_schema.columns
      WHERE table_schema='public' AND table_name='${table}' AND is_generated='NEVER' AND column_name<>'row_id' AND $1::text IS NOT NULL`,
  );
  const columns = found.map(({ c }) => `"${c}"`);
  const values = columns.map((c) => (c === `"${key}"` ? '$2' : c === `"${nameKey}"` ? '$3' : c));
  await exec(
    ctx,
    `INSERT INTO "${table}"(${columns}) SELECT ${values} FROM "${table}" WHERE tenant_id=$1 AND "${key}"=$4`,
    to,
    `CHANGES ${to}`,
    from,
  );
}
export const cloneParty = (ctx, code) =>
  clone(ctx, 'AC_MAST', ['AC_CODE', 'AC_NAME'], PARTIES.local.code, code);
export const dropParty = (ctx, code) =>
  exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, code);
/** Every row of one voucher, so that no later module meets a bill on an account the case made and took away. */
export async function dropVoucher(ctx, coBook, vchNo) {
  const tables = await ctx.rows(
    `SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables b
        ON b.table_schema=c.table_schema AND b.table_name=c.table_name AND b.table_type='BASE TABLE'
      WHERE c.table_schema='public' AND c.column_name IN ('tenant_id','CO_BOOK','VCH_NO') AND $1::text IS NOT NULL
      GROUP BY 1 HAVING count(*)=3`,
  );
  for (const { t } of tables)
    await exec(
      ctx,
      `DELETE FROM "${t}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"::text=$3`,
      coBook,
      vchNo,
    );
}

/** A second company, a second location of the first one; both are gone after the case. */
export async function withPlaces(ctx, body) {
  const clean = async () => {
    await purgeCompany(ctx.owner, ctx.tenantId, '02');
    await exec(
      ctx,
      `DELETE FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='02'`,
    );
  };
  await clean();
  try {
    await exec(
      ctx,
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE") VALUES ($1,'02','Second Company','01')`,
    );
    await exec(
      ctx,
      `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,'02','01','Second Main'),($1,'01','02','Branch')`,
    );
    await exec(
      ctx,
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
       SELECT $1::text,'02',"CO_YEAR","OP_DATE","CL_DATE" FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01'`,
    );
    return await body();
  } finally {
    await clean();
  }
}
export const badge = (page) => page.getByTestId('data-type-badge');
export const switchLocation = async (page, code) => {
  await Promise.all([
    page.waitForEvent('load'),
    page.getByLabel('Location', { exact: true }).selectOption(code),
  ]);
  await page.getByLabel('Location', { exact: true }).waitFor();
  assert.equal((await (await page.request.get('/api/me')).json()).lcCode, code);
};
export const switchToTypeA = async (page) => {
  await badge(page).filter({ hasText: /^All$/ }).waitFor();
  await Promise.all([page.waitForEvent('load'), badge(page).click()]);
  await page.getByLabel('Company', { exact: true }).waitFor();
  assert.equal((await (await page.request.get('/api/me')).json()).dataType, 'A');
};

export async function signIn(context, other, user) {
  await context.clearCookies();
  await other.goto('/login');
  await other.getByLabel('User', { exact: true }).fill(user);
  await other.getByLabel('Password', { exact: true }).fill(process.env.FEATURE_E2E_PASSWORD);
  await button(other, 'Sign In').click();
  await other.getByRole('heading', { name: 'Open Company', exact: true }).waitFor();
  await button(other, 'Open').click();
  await other.waitForURL('**/dashboard');
}

export async function load(page, vchNo) {
  const box = page.getByLabel('Voucher No', { exact: true });
  await box.dblclick();
  await box.fill(vchNo);
  await button(page, 'Load').click();
  await page.getByTestId('sales-loaded').filter({ hasText: vchNo }).waitFor();
  await settled(page);
}
