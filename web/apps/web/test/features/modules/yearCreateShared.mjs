import { TENANT, switchCompany, purgeCompany } from '../harness.mjs';
import { USERS } from '../fixtures/catalogue.mjs';

/**
 * Helpers shared by the Year Create feature module (yearCreate.mjs) and its sibling of opening-value cases
 * (yearCreateDefaults.mjs): the case builder, the YEAR_MAST reads of company 01, and the first-year company that has no
 * year yet.
 */
export const base = (id, group, kind, source, run, extra = {}) => ({
  id: `year-create.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : ['browser', 'expected'],
  run,
  ...extra,
});
export const yearRows = (ctx) =>
  ctx.rows(
    `SELECT "CO_YEAR","OP_DATE",to_char("CL_DATE",'YYYY-MM-DD') "CL_DATE","YEAR_MONTH","OLD_METHOD" FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "CO_YEAR"`,
  );
export const dropYears = (ctx, years) =>
  ctx.owner.$executeRawUnsafe(
    `DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_YEAR" = ANY($2::text[])`,
    TENANT,
    years,
  );

export const BARE = { code: '03', name: 'E2E FIRST YEAR COMPANY' };
export const FIRST_YEAR = '2030-2031';
export const exec = (ctx, sql, ...params) =>
  ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

/**
 * A company that has no year yet, and a session of its own on its Year Create screen. The desktop reaches it from
 * Company Master (NewCompCode, MS_COMPANY.cs:6196 → MS_YEAR.cs:1357); here the fixture makes a company with one year,
 * the operator's session switches to it through the header, and the year is removed, leaving what a brand-new company
 * is: a company, a location and no YEAR_MAST row.
 */
export async function openBareCompany(ctx, slot) {
  await exec(
    ctx,
    `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE") VALUES ($1,$2,$3,'01','S')`,
    BARE.code,
    BARE.name,
  );
  await exec(
    ctx,
    `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,$2,'01','E2E FIRST YEAR MAIN')`,
    BARE.code,
  );
  await exec(
    ctx,
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,'2025-2026','2025-04-01','2026-03-31'::timestamp)`,
    BARE.code,
  );
  const session = await ctx.session({
    user: USERS.admin.user,
    slot,
    get password() {
      return process.env.FEATURE_E2E_PASSWORD;
    },
  });
  await switchCompany(session.page, BARE.code);
  await exec(ctx, `DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`, BARE.code);
  await session.page.goto('/masters/year-create');
  await session.page.getByLabel('Create New Year', { exact: true }).waitFor();
  return session;
}
export const dropBareCompany = (ctx) => purgeCompany(ctx.owner, ctx.tenantId, BARE.code);

/**
 * A new year typed in: the code and its two dates. The dates stay as they are when a code is typed (MS_YEAR.cs:899-915,
 * :1079-1088; YCR-005), so a year other than the one the form opens with needs its own.
 */
export async function fillYear(page, year) {
  await page.getByLabel('Create New Year', { exact: true }).fill(year);
  await page.getByLabel('Opening Date', { exact: true }).fill(`01/04/${year.slice(0, 4)}`);
  await page
    .getByLabel('Closing Date', { exact: true })
    .fill(`31/03/${Number(year.slice(0, 4)) + 1}`);
}

export async function submitYear(page, year) {
  await fillYear(page, year);
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/years' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Create Year', exact: true }).click(),
  ]);
  return response;
}
