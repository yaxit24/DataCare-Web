import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { changedColumns, changes, cloneRows } from './support/linkLifecycle.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { snapshotTenant } from './support/tenantSnapshot.js';

/**
 * WP-T4F, B129: the write set of a Tour Sale that names its sources, create / reopen / unchanged save / edit / delete.
 *
 * A Tour Sale shares the Wh Sales writer but not its link statements. TR_TOUR_SALE has its own: after the rows are
 * written (:11242-11248) the order line is delivered (`SL_ORD_DETL.TAG_SALE = 'Y'`), the employee-issue line the tag
 * came from is closed (`APR_DETL` of BOOK_NAME 'EMP ISU': `ISU_REC = 'Y'`, `EMP_SALE = 'Y'`) and takes the sale as its
 * return reference (`ISU_NO`, `ISU_YRCD`, `ISU_DBCD`, `ISU_SRNO` = the sale line's OLD_SRNO, `ISU_AC_CODE`,
 * `ORNA_REC_DATE` = the sale's date), and the tag is no longer with the employee (`BAR_DETL.EMP_ISU = 'N'`). The delete
 * undoes them (:11381-11389): `TAG_SALE 'N'`, `ISU_REC 'N'` and `EMP_SALE 'N'`, the reference cleared (blank, 0,
 * `ORNA_REC_DATE` = the line's own VCH_DATE), `EMP_ISU 'Y'`, `APP_TRFR 'N'`. It never writes `BAR_DETL.APR_ISU`, and
 * it never touches an Approval Issue line: WP-T4 (#360) ran the Wh Sales statements for it by mistake.
 *
 * Adaptation (desktop-adaptations.md): the `EMP_ISU` flag is written for the tags of lines that name an employee-issue
 * line only. The desktop form also sells tags straight from stock (:8754, :8758) and flags them 'Y' on delete, which
 * would hide a stock tag from every stock list (`EMP_ISU <> 'Y'`).
 *
 * Every expected value is what those statements leave, not what the web wrote.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-t4f-tour-links';
const otherTenant = 'wp-t4f-tour-links-b';
const PASSWORD = 'Wp-T4f-Tour-Links!2026';
const SECRET = 'wp-t4f-tour-links-route-signing-secret-over-thirty-two-chars';
const LOGIN = 'tourlinker';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const PREVIOUS_YEAR = `${startYear - 1}-${startYear}`;
const DAY = `${startYear}-06-15`;
const ISSUED = `${startYear}-06-01`;

(enabled ? describe : describe.skip)('Tour Sale source references (B129)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...p: unknown[]) => owner.$executeRawUnsafe(sql, ...p);
  const query = <T>(sql: string, ...p: unknown[]) => owner.$queryRawUnsafe(sql, ...p) as Promise<T>;
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      for (const tenant of [tenantId, otherTenant])
        await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenant);
  };
  const req = (method: string, url: string, payload?: unknown) =>
    app.inject({ method: method as any, url, headers: { cookie }, payload: payload as any });
  const snapshot = () => snapshotTenant(owner, tenantId);
  /** The tables a call changed other than the audit trail every request leaves (`audit_log`). */
  const business = (tables: string[]) => tables.filter((table) => table !== 'audit_log');

  /**
   * Sources of scenario `n`, each with its own numbers: tag A is sold from an employee issue (book EMQ, MAIN_BOOK
   * 'EMP ISU'), tag B from a Sales Order line, tag C names an Approval Issue line (a source of the wrong kind).
   */
  const ids = (n: number) => ({
    tag: { A: `TA${n}00001`, B: `TB${n}00001`, C: `TC${n}00001` },
    srno: {
      A: 100312000100 + n * 10 + 1,
      B: 100312000100 + n * 10 + 2,
      C: 100312000100 + n * 10 + 3,
    },
    emp: `0005${n}`,
    order: `0006${n}`,
    approval: `0007${n}`,
  });
  const seedScenario = async (n: number) => {
    const s = ids(n);
    for (const kind of ['A', 'B', 'C'] as const) {
      // EMP_ISU is left NULL: the save's 'N' is then a visible change on the tag that came from an employee.
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
           "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
           "ITM_WEST_PRC","ITM_FINE","TBL_CODE","KR_NAME","PR_CODE")
         VALUES ($1,'01','01',$2,'PR',$3,1,$4::date,'PURCHASE','I',$5,$6,'LR916',1,10,10,
                 91.6,5,9.16,'001','KJ','LR')`,
        tenantId,
        YEAR,
        `0001${n}`,
        ISSUED,
        s.tag[kind],
        s.srno[kind],
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
           "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,'01','01',$2,'PR',$3,2,1,$4::date,'LR916',$5,$6,'P','+',1,1,10,10)`,
        tenantId,
        YEAR,
        `0001${n}`,
        ISSUED,
        s.tag[kind],
        s.srno[kind],
      );
    }
    const line = (book: string, voucher: string, bookName: string, tagKind: 'A' | 'C') =>
      exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","BOOK_NAME","AC_CODE","EMP_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT",
           "ITM_TOUCH","ITM_FINE","TBL_CODE","ISU_REC","EMP_SALE","IT_TYPE","ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO",
           "ISU_AC_CODE","ORNA_REC_DATE")
         VALUES ($1,'01','01',$2,$3,$4,1,1,$5::date,$6,'TOURCUST','E01','LR916',$7,$8,1,10,10,91.6,9.16,
                 '001','N','N','G','','','',0,'',$9)`,
        tenantId,
        YEAR,
        book,
        voucher,
        ISSUED,
        bookName,
        s.tag[tagKind],
        s.srno[tagKind],
        ISSUED,
      );
    await line('EMQ', s.emp, 'EMP ISU', 'A');
    await line('TUR', s.approval, 'APR ISU', 'C');
    await exec(
      `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "AC_CODE","IT_CODE","IT_TYPE","TAG_SALE")
       VALUES ($1,'01','01',$2,'SOR',$3,1,1,'TOURCUST','LR916','G','N')`,
      tenantId,
      YEAR,
      s.order,
    );
    return s;
  };
  /** The session's own row (company 01, location 01, the session year, `$3`): the one a sentinel is copied from. */
  const OWN = `"CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$3`;
  /** The same-number rows of another company, location, year and tenant: nothing may touch them. */
  const seedSentinels = async (n: number) => {
    const s = ids(n);
    const copies: Array<[string, string, unknown[], Record<string, unknown>]> = [];
    for (const [table, where, params] of [
      [
        'APR_DETL',
        `tenant_id=$1 AND "CO_BOOK"='EMQ' AND "VCH_NO"=$2 AND ${OWN}`,
        [tenantId, s.emp, YEAR],
      ],
      [
        'APR_DETL',
        `tenant_id=$1 AND "CO_BOOK"='TUR' AND "VCH_NO"=$2 AND ${OWN}`,
        [tenantId, s.approval, YEAR],
      ],
      [
        'SL_ORD_DETL',
        `tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"=$2 AND ${OWN}`,
        [tenantId, s.order, YEAR],
      ],
    ] as Array<[string, string, unknown[]]>) {
      copies.push([table, where, params, { LC_CODE: '02' }]);
      copies.push([table, where, params, { CO_CODE: '02' }]);
      copies.push([table, where, params, { CO_YEAR: PREVIOUS_YEAR }]);
      copies.push([table, where, params, { tenant_id: otherTenant }]);
    }
    for (const [table, where, params, override] of copies)
      await cloneRows(owner, table, where, params, override);
  };
  /** Rows that are not this session's (`01` / `01` / the session year) or that belong to the other tenant. */
  const sentinels = async () => ({
    own: await query(
      `SELECT * FROM (
         SELECT 'APR_DETL' t,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","ISU_REC","EMP_SALE","ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO","ISU_AC_CODE","ORNA_REC_DATE"
           FROM "APR_DETL" WHERE tenant_id=$1 AND ("CO_CODE"<>'01' OR "LC_CODE"<>'01' OR "CO_YEAR"<>$2)
         UNION ALL
         SELECT 'SL_ORD_DETL',"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","TAG_SALE",NULL,NULL,NULL,NULL,NULL,NULL,NULL
           FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND ("CO_CODE"<>'01' OR "LC_CODE"<>'01' OR "CO_YEAR"<>$2)
       ) x ORDER BY 1,2,3,4,5,6`,
      tenantId,
      YEAR,
    ),
    other: [...(await snapshotTenant(owner, otherTenant)).entries()].filter(
      ([, rows]) => rows.length,
    ),
  });

  /** What the link statements write, for scenario `n` and the voucher that names its sources. */
  const links = async (n: number) => {
    const s = ids(n);
    const row = async <T>(sql: string, ...p: unknown[]) => (await query<T[]>(sql, ...p))[0];
    return {
      order: await row(
        `SELECT "TAG_SALE" FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$3`,
        tenantId,
        s.order,
        YEAR,
      ),
      employee: await row(
        `SELECT "ISU_REC","EMP_SALE","ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO"::float8 "ISU_SRNO","ISU_AC_CODE","ORNA_REC_DATE"
           FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$3`,
        tenantId,
        s.emp,
        YEAR,
      ),
      approval: await row(
        `SELECT "ISU_REC","EMP_SALE","ISU_NO" FROM "APR_DETL"
          WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$3`,
        tenantId,
        s.approval,
        YEAR,
      ),
      tags: await query<Array<Record<string, string | null>>>(
        `SELECT "TAG_NO","EMP_ISU","APR_ISU","APP_TRFR" FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "TAG_NO" = ANY($2::text[]) ORDER BY "TAG_NO"`,
        tenantId,
        [s.tag.A, s.tag.B, s.tag.C],
      ),
    };
  };
  /** The sources as the voucher's lines name them: tag A its employee issue, tag B its order line. */
  const refs = (n: number) => ({
    A: { yrcd: YEAR, dbcd: 'EMQ', no: ids(n).emp, srno: 1 },
    B: { yrcd: YEAR, dbcd: 'SOR', no: ids(n).order, srno: 1 },
    C: { yrcd: YEAR, dbcd: 'TUR', no: ids(n).approval, srno: 1 },
  });
  const OPEN = {
    order: { TAG_SALE: 'N' },
    employee: {
      ISU_REC: 'N',
      EMP_SALE: 'N',
      ISU_NO: '',
      ISU_YRCD: '',
      ISU_DBCD: '',
      ISU_SRNO: 0,
      ISU_AC_CODE: '',
      ORNA_REC_DATE: ISSUED,
    },
    approval: { ISU_REC: 'N', EMP_SALE: 'N', ISU_NO: '' },
  };
  const sale = (lines: unknown[]) => ({
    coBook: 'TSL',
    vchDate: DAY,
    acCode: 'TOURCUST',
    acName: 'Tour Customer',
    itType: 'G',
    lines,
    fineRate: 6500,
    settleCrFine: 9.16 * lines.length,
    pay: { cash: 59540 * lines.length },
  });
  const created = async (body: unknown) => {
    const response = await req('POST', '/tour-sales', body);
    expect(response.statusCode, response.body).toBe(201);
    return String(response.json().vchNo).padStart(5, '0');
  };
  const reopened = async (vchNo: string) => {
    const view = await req('GET', `/tour-sales/${Number(vchNo)}?coBook=TSL`);
    expect(view.statusCode, view.body).toBe(200);
    return view.json();
  };
  const edited = async (vchNo: string, body: unknown) => {
    const view = await reopened(vchNo);
    const response = await req('PUT', `/tour-sales/${Number(vchNo)}`, {
      ...(body as object),
      expectedVersion: view.version,
    });
    expect(response.statusCode, response.body).toBe(200);
  };
  const removed = async (vchNo: string) => {
    const view = await reopened(vchNo);
    const response = await req(
      'DELETE',
      `/tour-sales/${Number(vchNo)}?coBook=TSL&expectedVersion=${view.version}`,
    );
    expect(response.statusCode, response.body).toBe(200);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','TOURCUST','Tour Customer','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G'),($1,'01','T999','999 GOLD','G','FN','G')`,
      tenantId,
    );
    // The employee-issue book: an `EMP ISU` book the provisioned company does not carry.
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT",
         "ITM_TYPE","BOOK_TBL_NAME")
       VALUES ($1,'01','01','EMQ','Employee Issue','EMPIS','EMP ISU','O','A','APR_DATA')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    const value = res.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('create, reopen, unchanged save, edits and delete: the employee issue, the order and the tags follow the voucher', async () => {
    const n = 1;
    const s = await seedScenario(n);
    await seedSentinels(n);
    expect(await links(n)).toMatchObject({ order: OPEN.order, employee: OPEN.employee });
    const guarded = await sentinels();
    // three sources, three same-number copies each (another location, company and year); the fourth is another tenant's
    expect(guarded.own).toHaveLength(9);
    const both = sale([
      { tagNo: s.tag.A, isuRef: refs(n).A },
      { tagNo: s.tag.B, isuRef: refs(n).B },
    ]);

    // ---- create (TR_TOUR_SALE.cs:11242-11248)
    const before = await snapshot();
    const vchNo = await created(both);
    const create = changes(before, await snapshot());
    expect(await links(n)).toEqual({
      order: { TAG_SALE: 'Y' },
      employee: {
        ISU_REC: 'Y',
        EMP_SALE: 'Y',
        ISU_NO: vchNo,
        ISU_YRCD: YEAR,
        ISU_DBCD: 'TSL',
        ISU_SRNO: 1,
        ISU_AC_CODE: 'TOURCUST',
        ORNA_REC_DATE: DAY,
      },
      approval: OPEN.approval,
      tags: [
        // A came from an employee issue: no longer with the employee. B came from stock: untouched. C is untouched.
        { TAG_NO: s.tag.A, EMP_ISU: 'N', APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.B, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.C, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
      ],
    });
    // Exactly the columns the desktop statements name changed, on exactly the rows the lines name.
    const rewritten = (table: string) => {
      const was = create.diff.removed[table] ?? [];
      const now = create.diff.added[table] ?? [];
      expect(was, `${table} before`).toHaveLength(1);
      expect(now, `${table} after`).toHaveLength(1);
      return { was: was[0]!, now: now[0]!, columns: changedColumns(was[0]!, now[0]!) };
    };
    expect(rewritten('APR_DETL').columns).toEqual([
      'EMP_SALE',
      'ISU_AC_CODE',
      'ISU_DBCD',
      'ISU_NO',
      'ISU_REC',
      'ISU_SRNO',
      'ISU_YRCD',
      'ORNA_REC_DATE',
    ]);
    expect(rewritten('APR_DETL').now.VCH_NO).toBe(s.emp);
    expect(rewritten('SL_ORD_DETL').columns).toEqual(['TAG_SALE']);
    // Only the tag that came from an employee is written: its EMP_ISU, nothing else on the tag.
    expect(rewritten('BAR_DETL').columns).toEqual(['EMP_ISU']);
    expect(rewritten('BAR_DETL').now.TAG_NO).toBe(s.tag.A);
    expect(await sentinels()).toEqual(guarded);

    // ---- reopen: every line gives its source back
    const view = await reopened(vchNo);
    expect(view.lines.map((l: any) => [l.tagNo, l.isuRef])).toEqual([
      [s.tag.A, expect.objectContaining(refs(n).A)],
      [s.tag.B, expect.objectContaining(refs(n).B)],
    ]);

    // ---- unchanged save: the voucher rows are rewritten equal and nothing but the request's audit row is new (T08)
    const settled = await links(n);
    const beforeSave = await snapshot();
    await edited(vchNo, both);
    const unchanged = changes(beforeSave, await snapshot());
    expect(business(unchanged.tables)).toEqual([]);
    expect(unchanged.diff.removed).toEqual({});
    expect(await links(n)).toEqual(settled);
    expect(await sentinels()).toEqual(guarded);

    // ---- edit: tag B and its order line leave the voucher; the order is delivered no more
    await edited(vchNo, sale([{ tagNo: s.tag.A, isuRef: refs(n).A }]));
    expect(await links(n)).toMatchObject({
      order: { TAG_SALE: 'N' },
      employee: { ISU_REC: 'Y', EMP_SALE: 'Y', ISU_NO: vchNo, ISU_SRNO: 1 },
      tags: [
        { TAG_NO: s.tag.A, EMP_ISU: 'N', APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.B, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.C, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
      ],
    });

    // ---- edit: tag A leaves too (tag C, from stock, takes its place): the employee issue is open again and the tag is
    // with the employee again
    await edited(vchNo, sale([{ tagNo: s.tag.C }]));
    expect(await links(n)).toEqual({
      order: OPEN.order,
      employee: OPEN.employee,
      approval: OPEN.approval,
      tags: [
        { TAG_NO: s.tag.A, EMP_ISU: 'Y', APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.B, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.C, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
      ],
    });
    expect(await sentinels()).toEqual(guarded);
    await removed(vchNo);
    expect(await sentinels()).toEqual(guarded);
  });

  it('delete gives the order, the employee issue and the tags back (TR_TOUR_SALE.cs:11381-11389)', async () => {
    const n = 2;
    const s = await seedScenario(n);
    await seedSentinels(n);
    const guarded = await sentinels();
    const vchNo = await created(
      sale([
        { tagNo: s.tag.A, isuRef: refs(n).A },
        { tagNo: s.tag.B, isuRef: refs(n).B },
      ]),
    );
    expect(await links(n)).toMatchObject({
      order: { TAG_SALE: 'Y' },
      employee: { ISU_REC: 'Y', EMP_SALE: 'Y', ISU_NO: vchNo },
    });
    const before = await snapshot();
    await removed(vchNo);
    const gone = changes(before, await snapshot());
    expect(await links(n)).toEqual({
      order: OPEN.order,
      employee: OPEN.employee,
      approval: OPEN.approval,
      tags: [
        // A is with the employee again; APP_TRFR 'N' on every tag of the voucher; APR_ISU is never written.
        { TAG_NO: s.tag.A, EMP_ISU: 'Y', APR_ISU: null, APP_TRFR: 'N' },
        { TAG_NO: s.tag.B, EMP_ISU: null, APR_ISU: null, APP_TRFR: 'N' },
        { TAG_NO: s.tag.C, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
      ],
    });
    expect(gone.tables).toEqual(expect.arrayContaining(['APR_DETL', 'SL_ORD_DETL', 'DELETE_DATA']));
    expect(await sentinels()).toEqual(guarded);
  });

  it('a source of the wrong kind or no source at all links nothing (the broken-link variants)', async () => {
    const n = 3;
    const s = await seedScenario(n);
    await seedSentinels(n);
    const guarded = await sentinels();
    const dangling = { yrcd: YEAR, dbcd: 'EMQ', no: '00999', srno: 1 };
    // Tag C names an Approval Issue line, tag B an employee issue that does not exist.
    const broken = sale([
      { tagNo: s.tag.C, isuRef: refs(n).C },
      { tagNo: s.tag.B, isuRef: dangling },
    ]);
    const before = await snapshot();
    const vchNo = await created(broken);
    const create = changes(before, await snapshot());
    // No link table and no tag flag moved: the approval line stays open and APR_ISU is never written.
    expect(create.tables).not.toContain('APR_DETL');
    expect(create.tables).not.toContain('SL_ORD_DETL');
    expect(create.tables).not.toContain('BAR_DETL');
    expect(await links(n)).toEqual({
      order: OPEN.order,
      employee: OPEN.employee,
      approval: OPEN.approval,
      tags: [
        { TAG_NO: s.tag.A, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.B, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
        { TAG_NO: s.tag.C, EMP_ISU: null, APR_ISU: null, APP_TRFR: null },
      ],
    });
    await edited(vchNo, broken);
    await removed(vchNo);
    expect(await links(n)).toMatchObject({
      order: OPEN.order,
      employee: OPEN.employee,
      approval: OPEN.approval,
    });
    expect((await links(n)).tags.map((t) => t.APR_ISU)).toEqual([null, null, null]);
    expect(await sentinels()).toEqual(guarded);
  });
});
