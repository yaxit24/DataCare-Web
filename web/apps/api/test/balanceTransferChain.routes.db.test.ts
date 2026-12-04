import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * Balance TrFr > Item Stock carried two years running, through its route (B125, WP-C1F): the complete write set.
 *
 * Desktop rule (BtmSchm.cs:2921-3002, BtnItmStk): the untagged closing of the closed year per item (sum of the signed
 * rows to the closing date), one ITM_OPBL row per item: book '000', VCH_NO = the item type, SR_NO = the row's number in
 * GR_CODE, IT_CODE order, fine = Format(net x AVG_TOUCH / 100, "0.000"), amount = pcs x ITEM_RATE; the Transfer Year's
 * rows are deleted first (:2932), so a second run replaces and never doubles. The new year is a database of its own and
 * holds the first carry as stock rows (Ac_Stock.cs:11-17), so the next carry reads it: an item that moves in no later
 * year is carried again from the opening alone.
 *
 * Every figure is added up here from the seeded movements:
 *   year 1: WBCHN +8 / 83.200 / 80.000, -2 / 20.800 / 20.000, and one tag; WBRNG +10 / 105.000 / 100.000
 *     closing, untagged: WBCHN 6 / 62.400 / 60.000 (fine 54.960, amount 6 x 50 = 300), WBRNG 10 / 105.000 / 100.000 (91.600, 500)
 *   year 2: WBRNG -1 / 10.500 / 10.000, and WBCHN does not move
 *     closing: WBCHN 6 / 62.400 / 60.000 from the opening alone, WBRNG 9 / 94.500 / 90.000 (fine 82.440, amount 450)
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'wpc1f-bt-chain';
const OTHER_TENANT = 'wpc1f-bt-chain-2';
const PASSWORD = 'Bt-Chain-Db!2026';
const SECRET = 'wpc1f-balance-transfer-chain-signing-secret-over-32-chars';
const LOGIN = 'carrier';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const Y1 = `${startYear - 1}-${startYear}`;
const Y2 = `${startYear}-${startYear + 1}`;
const Y3 = `${startYear + 1}-${startYear + 2}`;
const CHN = 'WBCHN';
const RNG = 'WBRNG';
const HND = 'WBHND';

/** The columns a carried ITM_OPBL row is checked on: all the carry writes, none the database generates. */
const OPBL_COLUMNS = [
  'CO_CODE',
  'LC_CODE',
  'CO_YEAR',
  'CO_BOOK',
  'IT_CODE',
  'VCH_NO',
  'SR_NO',
  'ITM_PCS',
  'ITM_GWT',
  'ITM_NWT',
  'ITM_TOUCH',
  'ITM_FINE',
  'ITM_RATE',
  'ITM_AMT',
  'LBR_AMT',
  'OTH_AMT',
  'NET_AMT',
  'DM_WT',
  'DM_RATE',
  'DM_AMT',
  'LBR_RATE',
  'DATA_TRFR',
  'DATA_TYPE',
  'CARRIED_FROM',
  'MAIN_USER',
] as const;

const carried = (
  year: string,
  from: string,
  rows: Array<[string, number, number, number, number, number, number]>,
) =>
  rows.map(([item, srNo, pcs, gross, net, fine, amount]) => ({
    CO_CODE: '01',
    LC_CODE: '01',
    CO_YEAR: year,
    CO_BOOK: '000',
    IT_CODE: item,
    VCH_NO: 'G',
    SR_NO: srNo,
    ITM_PCS: pcs,
    ITM_GWT: gross,
    ITM_NWT: net,
    ITM_TOUCH: 91.6,
    ITM_FINE: fine,
    ITM_RATE: 0,
    ITM_AMT: amount,
    LBR_AMT: 0,
    OTH_AMT: 0,
    NET_AMT: amount,
    DM_WT: 0,
    DM_RATE: 0,
    DM_AMT: 0,
    LBR_RATE: 0,
    DATA_TRFR: 'Y',
    DATA_TYPE: 'A',
    CARRIED_FROM: from,
    MAIN_USER: LOGIN,
  }));

(enabled ? describe : describe.skip)('Balance TrFr Item Stock, two years running (route)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T = Record<string, any>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T[]>;
  const wipe = async (tenant: string) => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenant);
  };
  const login = async (year: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: { coCode: '01', lcCode: '01', coYear: year, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const values = response.headers['set-cookie'];
    return (Array.isArray(values) ? values : [values ?? ''])
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  };
  /** The Item Stock button of the session year, for the Transfer Year. */
  const carry = (sessionYear: string, toYear: string) =>
    app.inject({
      method: 'POST',
      url: '/balance-transfer/item-stock',
      headers: { cookie: cookies[sessionYear]! },
      payload: { toYear },
    });

  /** The touch every item here is bought at; the stored ITEM_MAST.AVG_TOUCH is 0, as no web screen writes it. */
  const TOUCH = 91.6;
  let n = 0;
  const move = (
    year: string,
    date: string,
    item: string,
    sign: '+' | '-',
    pcs: number,
    gross: number,
    net: number,
    o: { tag?: string; lc?: string; tenant?: string } = {},
  ) => {
    n += 1;
    // A purchase ('+') row carries its fine as the purchase writer posts it (TR_TYPE 'P', KR_NWT = the net weight,
    // KR_FINE = net x 91.6 / 100): the Item Stock carry takes each item's touch from these rows, as AvgTouch does (G42).
    const fine = Math.round(net * TOUCH * 10) / 1000;
    return exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","TAG_NO",
          "ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","TR_TYPE","KR_NWT","KR_FINE","ITM_FINE","ITM_MRP")
       VALUES ($1,'01',$2,$3,'PUR',$4,$5::date,$6,$7,$8,$9,$10,$11,1,$12,$13,$14,$15,0)`,
      o.tenant ?? TENANT,
      o.lc ?? '01',
      year,
      String(n).padStart(5, '0'),
      date,
      item,
      o.tag ?? 'N',
      sign,
      pcs,
      gross,
      net,
      sign === '+' ? 'P' : 'S',
      sign === '+' ? net : 0,
      sign === '+' ? fine : 0,
      fine,
    );
  };
  const opening = (
    year: string,
    item: string,
    pcs: number,
    o: { co?: string; lc?: string; from?: string | null; tenant?: string } = {},
  ) =>
    exec(
      `INSERT INTO "ITM_OPBL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","IT_CODE","VCH_NO","SR_NO","ITM_PCS","CARRIED_FROM")
       VALUES ($1,$2,$3,$4,'000',$5,'G',9,$6,$7)`,
      o.tenant ?? TENANT,
      o.co ?? '01',
      o.lc ?? '01',
      year,
      item,
      pcs,
      o.from ?? null,
    );
  /** The carried rows of one year as the write is checked: every written column, in item order. */
  const opbl = (year: string) => {
    const select = OPBL_COLUMNS.map((c) =>
      c === 'SR_NO'
        ? `"SR_NO"::int AS "SR_NO"`
        : /^(ITM_|LBR_|OTH_|NET_|DM_)/.test(c)
          ? `"${c}"::float8 AS "${c}"`
          : `"${c}"`,
    ).join(', ');
    return query<Record<string, any>>(
      `SELECT ${select} FROM "ITM_OPBL"
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$2 AND "CARRIED_FROM" IS NOT NULL
        ORDER BY "SR_NO"`,
      TENANT,
      year,
    );
  };
  /** The audit row the request leaves (audit_log: login, method, path, status), the only other table a call writes. */
  const audit = (status: number) => ({
    login_name: LOGIN,
    co_code: '01',
    action: 'POST',
    path: '/balance-transfer/item-stock',
    status,
  });
  const rowsOf = (snapshot: Map<string, string[]>, table: string) =>
    (snapshot.get(table) ?? []).map((r) => JSON.parse(r) as Record<string, unknown>);
  /** A snapshot's rows without the ids the database generates, as sorted text: what "the same rows" means. */
  const withoutIds = (snapshot: Map<string, string[]>, table: string) =>
    rowsOf(snapshot, table)
      .map(({ row_id: _row, created_at: _c, updated_at: _u, ...rest }) => JSON.stringify(rest))
      .sort();

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(TENANT);
    await wipe(OTHER_TENANT);
    await seedCompany(runtime, TENANT, '01', { coName: 'Balance Chain', lcCode: '01' });
    // seedCompany makes the current year (Y2); the year before it and the year after it are added here.
    for (const [year, op, cl] of [
      [Y1, `${startYear - 1}-04-01`, `${startYear}-03-31`],
      [Y3, `${startYear + 1}-04-01`, `${startYear + 2}-03-31`],
    ])
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4::timestamp)`,
        TENANT,
        year,
        op,
        cl,
      );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      TENANT,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Company','Balance TrFr','Y','Y','Y','Y')`,
      TENANT,
      LOGIN,
    );
    for (const [code, name] of [
      [CHN, 'CHAIN'],
      [RNG, 'RING'],
      [HND, 'HAND KEYED'],
    ])
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","ITEM_RATE","AVG_TOUCH")
         VALUES ($1,'01',$2,$3,'G','GA',50,0)`,
        TENANT,
        code,
        name,
      );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    cookies[Y1] = await login(Y1);
    cookies[Y2] = await login(Y2);
  });

  beforeEach(async () => {
    for (const table of ['MAIN_STOCK', 'ITM_OPBL', 'DM_DATA'])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
    await exec(`DROP TRIGGER IF EXISTS wpc1f_chain_fail ON "ITM_OPBL"`);
    // The closed year 1, and an untagged / tagged mix: only the untagged closing is carried.
    await move(Y1, `${startYear - 1}-06-01`, CHN, '+', 8, 83.2, 80);
    await move(Y1, `${startYear - 1}-07-01`, CHN, '-', 2, 20.8, 20);
    await move(Y1, `${startYear - 1}-06-01`, RNG, '+', 10, 105, 100);
    await move(Y1, `${startYear - 1}-08-01`, CHN, '+', 1, 10, 9.8, { tag: 'T1' });
    // Other scopes that must never change: another location of year 1, the Transfer Year's hand-keyed opening of an item
    // with no closing stock, another location's and another company's openings of the same year, and another tenant.
    await move(Y1, `${startYear - 1}-06-02`, CHN, '+', 999, 999, 999, { lc: '02' });
    await opening(Y2, HND, 3);
    await opening(Y2, CHN, 7, { lc: '02', from: Y1 });
    await opening(Y2, CHN, 8, { co: '02' });
    await wipe(OTHER_TENANT);
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4::timestamp)`,
      OTHER_TENANT,
      Y2,
      `${startYear}-04-01`,
      `${startYear + 1}-03-31`,
    );
    await move(Y1, `${startYear - 1}-06-03`, CHN, '+', 555, 555, 555, { tenant: OTHER_TENANT });
    await opening(Y2, CHN, 5, { tenant: OTHER_TENANT, from: Y1 });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) {
      await exec(`DROP TRIGGER IF EXISTS wpc1f_chain_fail ON "ITM_OPBL"`);
      await wipe(TENANT);
      await wipe(OTHER_TENANT);
      await owner.$disconnect();
    }
    if (runtime) await runtime.$disconnect();
  });

  it('writes the closing of year 1 as year 2 openings, and nothing else', async () => {
    const before = await snapshotTenant(owner, TENANT);
    const other = await snapshotTenant(owner, OTHER_TENANT);
    const response = await carry(Y1, Y2);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      dataset: 'item-stock',
      fromYear: Y1,
      toYear: Y2,
      rows: 2,
    });
    expect(await opbl(Y2)).toEqual(
      carried(Y2, Y1, [
        [CHN, 1, 6, 62.4, 60, 54.96, 300],
        [RNG, 2, 10, 105, 100, 91.6, 500],
      ]),
    );
    // The whole database: two rows added to ITM_OPBL and the request's audit row; no row of any table removed or changed.
    const diff = diffTenant(before, await snapshotTenant(owner, TENANT));
    expect(Object.keys(diff.added).sort()).toEqual(['ITM_OPBL', 'audit_log']);
    expect(diff.added.ITM_OPBL).toHaveLength(2);
    expect(diff.added.audit_log).toMatchObject([audit(200)]);
    expect(diff.removed).toEqual({});
    // Another tenant is untouched.
    expect(diffTenant(other, await snapshotTenant(owner, OTHER_TENANT))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('a second run writes the very same rows, and still nothing else', async () => {
    expect((await carry(Y1, Y2)).statusCode).toBe(200);
    const before = await snapshotTenant(owner, TENANT);
    const rows = await opbl(Y2);
    const response = await carry(Y1, Y2);
    expect(response.statusCode, response.body).toBe(200);
    const after = await snapshotTenant(owner, TENANT);
    // The same rows, column for column; only the ids the database hands out are new.
    expect(await opbl(Y2)).toEqual(rows);
    expect(withoutIds(after, 'ITM_OPBL')).toEqual(withoutIds(before, 'ITM_OPBL'));
    const diff = diffTenant(before, after);
    expect(Object.keys(diff.added).sort()).toEqual(['ITM_OPBL', 'audit_log']);
    expect(Object.keys(diff.removed)).toEqual(['ITM_OPBL']);
    expect(diff.added.ITM_OPBL).toHaveLength(2);
    expect(diff.removed.ITM_OPBL).toHaveLength(2);
    expect(diff.added.audit_log).toMatchObject([audit(200)]);
  });

  it('year 2 carries year 1 forward: an item that does not move comes through its opening alone', async () => {
    expect((await carry(Y1, Y2)).statusCode).toBe(200);
    await move(Y2, `${startYear}-05-01`, RNG, '-', 1, 10.5, 10);
    const before = await snapshotTenant(owner, TENANT);
    const response = await carry(Y2, Y3);
    expect(response.statusCode, response.body).toBe(200);
    // WBCHN has no row of its own in year 2: 6 / 62.400 / 60.000 is the carried opening, not zero.
    expect(await opbl(Y3)).toEqual(
      carried(Y3, Y2, [
        [CHN, 1, 6, 62.4, 60, 54.96, 300],
        [RNG, 2, 9, 94.5, 90, 82.44, 450],
      ]),
    );
    const diff = diffTenant(before, await snapshotTenant(owner, TENANT));
    expect(Object.keys(diff.added).sort()).toEqual(['ITM_OPBL', 'audit_log']);
    expect(diff.added.ITM_OPBL).toHaveLength(2);
    expect(diff.added.audit_log).toMatchObject([audit(200)]);
    expect(diff.removed).toEqual({});
    // Year 2's own openings, the hand-keyed one and the other scopes' are all still there.
    expect((await opbl(Y2)).map((r) => [r.IT_CODE, r.ITM_PCS])).toEqual([
      [CHN, 6],
      [RNG, 10],
    ]);
    const handKeyed = await query<{ n: number }>(
      `SELECT count(*)::int n FROM "ITM_OPBL" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CARRIED_FROM" IS NULL`,
      TENANT,
      Y2,
    );
    expect(handKeyed[0]?.n).toBe(2); // WBHND of the location, and the other company's WBCHN
  });

  it('a failure part-way leaves the previous carry exactly as it was', async () => {
    expect((await carry(Y1, Y2)).statusCode).toBe(200);
    await move(Y2, `${startYear}-05-01`, RNG, '-', 1, 10.5, 10);
    expect((await carry(Y2, Y3)).statusCode).toBe(200);
    // Year 2 moves again, so a successful run would change year 3; the second row of the run fails.
    await move(Y2, `${startYear}-05-02`, RNG, '-', 1, 10.5, 10);
    await exec(`CREATE OR REPLACE FUNCTION wpc1f_chain_fail() RETURNS trigger LANGUAGE plpgsql AS $f$
      BEGIN
        IF NEW.tenant_id = '${TENANT}' AND NEW."IT_CODE" = '${RNG}' AND NEW."CO_YEAR" = '${Y3}' THEN
          RAISE EXCEPTION 'wpc1f injected failure';
        END IF;
        RETURN NEW;
      END $f$`);
    await exec(
      `CREATE TRIGGER wpc1f_chain_fail BEFORE INSERT ON "ITM_OPBL" FOR EACH ROW EXECUTE FUNCTION wpc1f_chain_fail()`,
    );
    const before = await snapshotTenant(owner, TENANT);
    const rows = await opbl(Y3);
    const response = await carry(Y2, Y3);
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    // The delete and the first row's insert were undone with it: not one data row differs. The audit row of the failed
    // request is the only row added.
    const diff = diffTenant(before, await snapshotTenant(owner, TENANT));
    expect(diff.removed).toEqual({});
    expect(Object.keys(diff.added)).toEqual(['audit_log']);
    expect(diff.added.audit_log).toMatchObject([audit(response.statusCode)]);
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(await opbl(Y3)).toEqual(rows);
    expect(rows.map((r) => [r.IT_CODE, r.ITM_PCS])).toEqual([
      [CHN, 6],
      [RNG, 9],
    ]);
  });

  it('refuses a Transfer Year the server did not compute, writing nothing', async () => {
    const before = await snapshotTenant(owner, TENANT);
    for (const bad of ['', Y1, Y3, '2099-2100']) {
      const response = await carry(Y1, bad);
      expect(response.statusCode, `target ${bad || '(empty)'}`).toBeGreaterThanOrEqual(400);
    }
    // Four refusals: four audit rows and no data row.
    const diff = diffTenant(before, await snapshotTenant(owner, TENANT));
    expect(diff.removed).toEqual({});
    expect(Object.keys(diff.added)).toEqual(['audit_log']);
    expect(diff.added.audit_log).toHaveLength(4);
    for (const row of diff.added.audit_log!) expect(row).toMatchObject(audit(400));
  });
});
