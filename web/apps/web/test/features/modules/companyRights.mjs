import assert from 'node:assert/strict';

/**
 * One rule for every screen: a login works with the USER_SET rows of the company it is in. Rows of the same user name in
 * another company neither show a menu nor open its data; the row of the open company does both.
 *
 * `spec`: `login` (session user), `lc` location, `main`/`sub` the USER_SET menu, `href` the menu's address (left out: only
 * the API is checked), `probe` an API address the screen reads.
 */
export async function ownCompanyRights(ctx, { login, lc = '01', main, sub, href, probe }) {
  const user = login.user;
  const grant = (company) =>
    ctx.owner.$executeRawUnsafe(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,$2,$3,$4,$5,$6,'Y','Y','Y','Y')`,
      ctx.tenantId,
      company,
      lc,
      user,
      main,
      sub,
    );
  const rows = () =>
    ctx.rows(
      `SELECT "CO_CODE" company,count(*)::int n FROM "USER_SET"
        WHERE tenant_id=$1 AND "LC_CODE"=$2 AND "USER_NAME"=$3 AND "SUB_MENU"=$4 GROUP BY 1 ORDER BY 1`,
      lc,
      user,
      sub,
    );
  const remove = () =>
    ctx.owner.$executeRawUnsafe(
      `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "LC_CODE"=$2 AND "USER_NAME"=$3 AND "SUB_MENU"=$4`,
      ctx.tenantId,
      lc,
      user,
      sub,
    );
  const refused = { ...(href ? { menu: false } : {}), status: 403 };
  const opened = { ...(href ? { menu: true } : {}), status: 200 };
  assert.deepEqual(await rows(), [], `${user} starts without a ${sub} row`);
  try {
    const { page } = await ctx.session(login);
    const seen = async () => {
      await page.goto('/dashboard');
      await page.locator('nav.sidebar').waitFor();
      const status = (await page.request.get(probe)).status();
      if (!href) return { status };
      const menu = (await page.locator(`nav.sidebar a[href="${href}"]`).count()) > 0;
      return { menu, status };
    };
    await grant('02');
    const other = await seen();
    assert.deepEqual(other, refused, `${sub} of company 02`);
    await grant('01');
    const own = await seen();
    assert.deepEqual(own, opened, `${sub} of company 01`);
    return {
      observation: `${sub}: with a company 02 row only ${JSON.stringify(other)}; with a company 01 row ${JSON.stringify(own)}`,
      expected: { other: refused, own: opened },
      database: { rights: await rows() },
      downstream: { own },
    };
  } finally {
    await remove();
  }
}

export const OWN_COMPANY_RIGHTS =
  'MDI_FORM.cs:7041 reads USER_SET by location and user in the open company’s database; the web keeps every company in one table and reads the rows of the session company';
