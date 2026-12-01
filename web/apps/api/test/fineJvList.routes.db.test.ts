import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B109 (Mac QA 1 Dec): the Fine Jv F1 list shows the fine, not "Total 0".
 *
 * Desktop authority (TR_CONTRA.BtnF1_Click, TR_CONTRA.cs:3135-3156): in FINE JV mode F1 runs
 *   SELECT A.VCH_NO, VCH_DATE (style 103), B.AC_NAME, A.IT_DESC, A.MAIN_USER, SUM(CR_FINE) CrFineW, SUM(A.DR_FINE)
 *   DrFineW FROM CONTRA_DATA A LEFT JOIN AC_MAST B ON CO_CODE AND AC_CODE WHERE the session's company, location, year
 *   and book GROUP BY A.VCH_NO, A.VCH_DATE, B.AC_NAME, A.IT_DESC, A.MAIN_USER ORDER BY A.VCH_NO
 * and shows it in the help window with the columns Vch No, Vch Date, Party Name, Vch Desc, User, CrFine, DrFine
 * (:3147-3154). A Fine Jv row stores its weight in CR_FINE / DR_FINE and its money columns as 0 (:2786-2795), so the
 * generic recent-voucher list, which sums CONTRA_DATA.DR_AMT, read 0 for every Fine Jv voucher.
 *
 * For a voucher whose grid is row 1 DR 5 against rows CR 3 and CR 2, the rows are (TR_CONTRA.cs:2760-2847): SR 1 the
 * first counter row (CR 3), SR 2 row 1 mirrored (DR 3), SR 3 the second counter row (CR 2), SR 4 row 1 mirrored (DR 2).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'fine-jv-list-db';
const PASSWORD = 'Fine-JV-List!2026';
const SECRET = 'fine-jv-list-test-signing-secret-over-thirty-two-chars';
const ADMIN = 'fladmin';
const NONE = 'flnone';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const DAY_TEXT = `15/06/${startYear}`;
const BOOK = 'FJV';
const CONTRA_BOOK = 'CON';
const FROM = 'FLFROM';
const TO = 'FLTO';
const TO2 = 'FLTO2';
const CASH = 'FLCASH';
const BANK = 'FLBANK';

(enabled ? describe : describe.skip)('B109 Fine Jv F1 list through HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let admin = '';
  let none = '';

  const exec = (sql: string, ...p: unknown[]) => owner.$executeRawUnsafe(sql, ...p);
  const query = <T = Array<Record<string, any>>>(sql: string, ...p: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...p) as Promise<T>;
  const call = (cookie: string, method: string, url: string, payload?: unknown) =>
    app.inject({
      method: method as never,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
  const fine = async (lines: unknown[]) => {
    const r = await call(admin, 'POST', `/fine-jv?coBook=${BOOK}`, {
      coBook: BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      metal: 'G',
      lines,
    });
    expect(r.statusCode, r.body).toBe(201);
    return String(r.json().vchNo).padStart(5, '0');
  };
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (user: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const c = response.headers['set-cookie'];
    return (Array.isArray(c) ? c : [c ?? '']).map((p) => p.split(';', 1)[0]).join('; ');
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    // Non-default account codes; FLTO also exists at a second location, which must not double its sums.
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01',$2,'FL FROM PARTY','10'),($1,'01','01',$3,'FL TO PARTY','10'),
              ($1,'01','01',$4,'FL SECOND TO','10'),($1,'01','02',$3,'FL TO PARTY OTHER LOCATION','10'),
              ($1,'01','01',$5,'FL CASH','10'),($1,'01','01',$6,'FL BANK','10')`,
      tenantId,
      FROM,
      TO,
      TO2,
      CASH,
      BANK,
    );
    const hash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$4,'ADMIN','Y','Y','Y','N'),($1,'01',$3,$4,'USER','N','N','N','N')`,
      tenantId,
      ADMIN,
      NONE,
      hash,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    admin = await login(ADMIN);
    none = await login(NONE);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  beforeEach(async () => {
    for (const t of ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA', 'TEMP_BOOK_DATA'])
      await exec(`DELETE FROM "${t}" WHERE tenant_id=$1`, tenantId);
  });

  it('F1 lists one line per voucher, account, description and user with the summed CrFine and DrFine (TR_CONTRA.cs:3140)', async () => {
    const two = await fine([
      { crdr: 'DR', acCode: FROM, fine: 5.125, itDesc: 'FROM DESC' },
      { crdr: 'CR', acCode: TO, fine: 5.125, itDesc: 'TO DESC' },
    ]);
    const three = await fine([
      { crdr: 'DR', acCode: FROM, fine: 5, itDesc: 'POOLED' },
      { crdr: 'CR', acCode: TO, fine: 3, itDesc: 'FIRST' },
      { crdr: 'CR', acCode: TO2, fine: 2 },
    ]);
    const r = await call(admin, 'GET', `/fine-jv/list?coBook=${BOOK}`);
    expect(r.statusCode, r.body).toBe(200);
    // GROUP BY VCH_NO, VCH_DATE, AC_NAME, IT_DESC, MAIN_USER: the two mirror rows of row 1 share one line, so the
    // five-gram voucher has three lines (TO 3, FROM 3 + 2, TO2 2), and the two-account voucher two.
    const lines = (r.json() as any[]).map((x) => [
      x.vchNo,
      x.vchDate,
      x.partyName,
      x.vchDesc,
      x.user,
      x.crFine,
      x.drFine,
    ]);
    expect(lines).toEqual([
      [two, DAY_TEXT, 'FL FROM PARTY', 'FROM DESC', ADMIN, 0, 5.125],
      [two, DAY_TEXT, 'FL TO PARTY', 'TO DESC', ADMIN, 5.125, 0],
      [three, DAY_TEXT, 'FL FROM PARTY', 'POOLED', ADMIN, 0, 5],
      [three, DAY_TEXT, 'FL SECOND TO', '', ADMIN, 2, 0],
      [three, DAY_TEXT, 'FL TO PARTY', 'FIRST', ADMIN, 3, 0],
    ]);
    // The lines of a voucher add up to the weight it moved, on both sides.
    for (const side of ['crFine', 'drFine'] as const) {
      expect(
        (r.json() as any[]).filter((x) => x.vchNo === two).reduce((sum, x) => sum + x[side], 0),
      ).toBe(5.125);
    }
  });

  it('F1 belongs to the Fine Jv menu: a Contra book is refused, as MDI_FORM.cs:8360 opens FINE JV books only', async () => {
    await fine([
      { crdr: 'DR', acCode: FROM, fine: 1 },
      { crdr: 'CR', acCode: TO, fine: 1 },
    ]);
    const contra = await call(admin, 'GET', `/fine-jv/list?coBook=${CONTRA_BOOK}`);
    expect(contra.statusCode, contra.body).toBe(400);
    expect(contra.body).toContain("fine-jv requires BOOK_DATA.MAIN_BOOK='FINE JV'");
  });

  it('F1 needs the view right of Fine Jv', async () => {
    const r = await call(none, 'GET', `/fine-jv/list?coBook=${BOOK}`);
    expect(r.statusCode, r.body).toBe(403);
  });

  it('the recent-voucher list shows the fine a voucher moved as its Total (vouchers/list.ts, Fine Jv branch)', async () => {
    const two = await fine([
      { crdr: 'DR', acCode: FROM, fine: 5.125 },
      { crdr: 'CR', acCode: TO, fine: 5.125 },
    ]);
    const three = await fine([
      { crdr: 'DR', acCode: FROM, fine: 5 },
      { crdr: 'CR', acCode: TO, fine: 3 },
      { crdr: 'CR', acCode: TO2, fine: 2 },
    ]);
    const r = await call(admin, 'GET', `/vouchers/recent?table=CONTRA_DATA&book=${BOOK}`);
    expect(r.statusCode, r.body).toBe(200);
    // One row per voucher; the total is the weight moved (the sum of the debit fines, which equals the credit fines).
    expect(
      (r.json() as any[])
        .map((x) => [x.vchNo, x.coBook, x.total])
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ).toEqual([
      [two, BOOK, 5.125],
      [three, BOOK, 5],
    ]);
  });

  it('the recent-voucher list of a Contra book keeps summing money', async () => {
    const r1 = await call(admin, 'POST', `/contra?coBook=${CONTRA_BOOK}`, {
      coBook: CONTRA_BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      lines: [
        { crdr: 'DR', acCode: BANK, amount: 250.5 },
        { crdr: 'CR', acCode: CASH, amount: 250.5 },
      ],
    });
    expect(r1.statusCode, r1.body).toBe(201);
    const r = await call(admin, 'GET', `/vouchers/recent?table=CONTRA_DATA&book=${CONTRA_BOOK}`);
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as any[]).map((x) => [x.coBook, x.total])).toEqual([[CONTRA_BOOK, 250.5]]);
  });
});
