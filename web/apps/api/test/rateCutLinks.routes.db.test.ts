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
 * WP-T4F, B129: the write set of a Wh Sales bill and of a Rate Cut that name their sources, create / reopen /
 * unchanged save / edit / delete.
 *
 * The Rate Cut menu opens the same TR_WH_SALE form (MDI_FORM.cs:8113-8116), so both run the same statements: after the
 * rows are written the order line a tag was reserved for is delivered (`SL_ORD_DETL.TAG_SALE = 'Y'`, :13341), the
 * approval line it came from is billed (`APR_DETL.ISU_REC = 'Y'`, only in the one Approval Issue book, `CO_BOOK =
 * '018'`, :13343) and every tag of the voucher is back from approval (`BAR_DETL.APR_ISU = 'N'`, :13345). The delete
 * undoes them (:13571-13577): `TAG_SALE 'N'`, `ISU_REC 'N'` in that one book, `APR_ISU 'Y'` and `APP_TRFR 'N'` on every
 * tag. An edit is the save's statements only (it deletes and rewrites the voucher's rows, :12935-12937, :13341-13345);
 * the lines it removes are given back as a row delete does (:10230-10236). A web company numbers its own books, so
 * "the one Approval Issue book" is the company's: the desktop's number when it has it, else its first Approval Issue
 * book (`resolveStandardBookTx`; desktop-adaptations.md). A second Approval Issue book (TU2) is never closed or
 * reopened, though its line is named and its tag comes along.
 *
 * Every expected value is what those statements leave, not what the web wrote.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-t4f-cut-links';
const otherTenant = 'wp-t4f-cut-links-b';
const PASSWORD = 'Wp-T4f-Cut-Links!2026';
const SECRET = 'wp-t4f-cut-links-route-signing-secret-over-thirty-two-chars';
const LOGIN = 'cutlinker';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const PREVIOUS_YEAR = `${startYear - 1}-${startYear}`;
const DAY = `${startYear}-06-15`;

type Row = Record<string, unknown>;

(enabled ? describe : describe.skip)('Wh Sales and Rate Cut source references (B129)', () => {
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
   * Sources of scenario `n`, each with its own numbers: tag A is sold from an approval of the company's Approval Issue
   * book (TUR), tag B from a Sales Order line, tag C from an approval of a second Approval Issue book (TU2) that holds
   * the same voucher number, and tag D is a stock tag (no source) the broken variants need.
   */
  const ids = (n: number) => ({
    tag: { A: `RA${n}00001`, B: `RB${n}00001`, C: `RC${n}00001`, D: `RD${n}00001` },
    srno: {
      A: 100412000100 + n * 10 + 1,
      B: 100412000100 + n * 10 + 2,
      C: 100412000100 + n * 10 + 3,
      D: 100412000100 + n * 10 + 4,
    },
    approval: `0007${n}`,
    order: `0006${n}`,
  });
  const seedScenario = async (n: number) => {
    const s = ids(n);
    for (const kind of ['A', 'B', 'C', 'D'] as const) {
      // Tags A and C are out on approval; the flags the statements write are then visible on them.
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
           "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
           "ITM_FINE","TBL_CODE","EMP_ISU","APR_ISU")
         VALUES ($1,'01','01',$2,'PR',$3,1,$4::date,'PURCHASE','I',$5,$6,'LR916',1,10,10,91.6,9.16,'001','N',$7)`,
        tenantId,
        YEAR,
        `0001${n}`,
        DAY,
        s.tag[kind],
        s.srno[kind],
        kind === 'A' || kind === 'C' ? 'Y' : null,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
           "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,'01','01',$2,'PR',$3,2,1,$4::date,'LR916',$5,$6,'P','+',1,1,10,10)`,
        tenantId,
        YEAR,
        `0001${n}`,
        DAY,
        s.tag[kind],
        s.srno[kind],
      );
    }
    const approval = (book: string, tagKind: 'A' | 'C') =>
      exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
           "ITM_FINE","TBL_CODE","ISU_REC","IT_TYPE")
         VALUES ($1,'01','01',$2,$3,$4,1,1,$5::date,'APR ISU','WHCUST','LR916',$6,$7,1,10,10,91.6,9.16,'001','N','G')`,
        tenantId,
        YEAR,
        book,
        s.approval,
        DAY,
        s.tag[tagKind],
        s.srno[tagKind],
      );
    await approval('TUR', 'A');
    await approval('TU2', 'C');
    await exec(
      `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "AC_CODE","IT_CODE","IT_TYPE","TAG_SALE")
       VALUES ($1,'01','01',$2,'SOR',$3,1,1,'WHCUST','LR916','G','N')`,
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
    for (const [table, where, params] of [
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
    ] as Array<[string, string, unknown[]]>)
      for (const override of [
        { LC_CODE: '02' },
        { CO_CODE: '02' },
        { CO_YEAR: PREVIOUS_YEAR },
        { tenant_id: otherTenant },
      ])
        await cloneRows(owner, table, where, params, override);
  };
  /** Rows that are not this session's (`01` / `01` / the session year) or that belong to the other tenant. */
  const sentinels = async () => ({
    own: await query<Array<Record<string, unknown>>>(
      `SELECT * FROM (
         SELECT 'APR_DETL' t,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","ISU_REC"
           FROM "APR_DETL" WHERE tenant_id=$1 AND ("CO_CODE"<>'01' OR "LC_CODE"<>'01' OR "CO_YEAR"<>$2)
         UNION ALL
         SELECT 'SL_ORD_DETL',"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","TAG_SALE"
           FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND ("CO_CODE"<>'01' OR "LC_CODE"<>'01' OR "CO_YEAR"<>$2)
       ) x ORDER BY 1,2,3,4,5,6`,
      tenantId,
      YEAR,
    ),
    other: [...(await snapshotTenant(owner, otherTenant)).entries()].filter(
      ([, rows]) => rows.length,
    ),
  });

  /** What the link statements write, for scenario `n`. */
  const links = async (n: number) => {
    const s = ids(n);
    const one = async <T>(sql: string, ...p: unknown[]) => (await query<T[]>(sql, ...p))[0];
    const line = (book: string) =>
      one<{ ISU_REC: string }>(
        `SELECT "ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3
            AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$4`,
        tenantId,
        book,
        s.approval,
        YEAR,
      );
    return {
      order: await one(
        `SELECT "TAG_SALE" FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$3`,
        tenantId,
        s.order,
        YEAR,
      ),
      approval: await line('TUR'),
      second: await line('TU2'),
      tags: await query<Array<Record<string, string | null>>>(
        `SELECT "TAG_NO","APR_ISU","APP_TRFR","EMP_ISU" FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "TAG_NO" = ANY($2::text[]) ORDER BY "TAG_NO"`,
        tenantId,
        Object.values(s.tag),
      ),
    };
  };
  /** The sources as the voucher's lines name them. */
  const refs = (n: number) => ({
    A: { yrcd: YEAR, dbcd: 'TUR', no: ids(n).approval, srno: 1 },
    B: { yrcd: YEAR, dbcd: 'SOR', no: ids(n).order, srno: 1 },
    C: { yrcd: YEAR, dbcd: 'TU2', no: ids(n).approval, srno: 1 },
  });
  const tags = (
    s: ReturnType<typeof ids>,
    flags: Record<'A' | 'B' | 'C' | 'D', [string | null, string | null]>,
  ) =>
    (['A', 'B', 'C', 'D'] as const).map((kind) => ({
      TAG_NO: s.tag[kind],
      APR_ISU: flags[kind][0],
      APP_TRFR: flags[kind][1],
      EMP_ISU: 'N',
    }));

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','WHCUST','Wholesale Customer','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G')`,
      tenantId,
    );
    // A second Approval Issue book, created after the company's own (TUR), so TUR stays the first.
    await cloneRows(owner, 'BOOK_DATA', `tenant_id=$1 AND "CO_BOOK"='TUR'`, [tenantId], {
      CO_BOOK: 'TU2',
      BOOK_NAME: 'Approval Issue 2',
    });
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

  // The Wh Sales bill and the Rate Cut are one writer and one set of statements: each scenario number runs on both.
  describe.each([
    { name: 'Wh Sales', route: '/wholesale-sales', coBook: 'WHS', base: 0 },
    { name: 'Rate Cut', route: '/rate-cut', coBook: 'RTC', base: 3 },
  ])('$name', ({ route, coBook, base }) => {
    const sale = (lines: unknown[]) => ({
      coBook,
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      lines,
      fineRate: 6500,
      settleCrFine: 9.16 * lines.length,
      pay: { cash: 59540 * lines.length },
    });
    const created = async (body: unknown) => {
      const response = await req('POST', route, body);
      expect(response.statusCode, response.body).toBe(201);
      return String(response.json().vchNo).padStart(5, '0');
    };
    const reopened = async (vchNo: string) => {
      const view = await req('GET', `${route}/${Number(vchNo)}?coBook=${coBook}`);
      expect(view.statusCode, view.body).toBe(200);
      return view.json();
    };
    const edited = async (vchNo: string, body: unknown) => {
      const view = await reopened(vchNo);
      const response = await req('PUT', `${route}/${Number(vchNo)}`, {
        ...(body as object),
        expectedVersion: view.version,
      });
      expect(response.statusCode, response.body).toBe(200);
    };
    const removed = async (vchNo: string) => {
      const view = await reopened(vchNo);
      const response = await req(
        'DELETE',
        `${route}/${Number(vchNo)}?expectedVersion=${view.version}`,
        { book: coBook },
      );
      expect(response.statusCode, response.body).toBe(200);
    };
    const rewritten = (diff: ReturnType<typeof changes>['diff'], table: string) => {
      const was = (diff.removed[table] ?? []) as Row[];
      const now = (diff.added[table] ?? []) as Row[];
      expect(was, `${table} before`).toHaveLength(1);
      expect(now, `${table} after`).toHaveLength(1);
      return { was: was[0]!, now: now[0]!, columns: changedColumns(was[0]!, now[0]!) };
    };
    const OPEN = { order: { TAG_SALE: 'N' }, approval: { ISU_REC: 'N' }, second: { ISU_REC: 'N' } };
    // B144 (1), WP-W1: a line with a source (ISU_NO <> '') also comes back in on SR_NO 7, VCH_TYPE 'APRTN', TR_TYPE
    // 'I', '+', EMP_CODE '' (Ac_Stock.cs:157-160, written for every company but three registration serials).
    const comeBack = (vchNo: string) =>
      query<Row[]>(
        `SELECT "TAG_NO","VCH_TYPE","BOOK_NAME","TR_TYPE","ITM_SIGN",coalesce("EMP_CODE",'') AS emp,"DATA_TYPE"
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "SR_NO"=7 ORDER BY "ISR_NO"`,
        tenantId,
        coBook,
        vchNo,
      );
    const back = (tag: string) => ({
      TAG_NO: tag,
      VCH_TYPE: 'APRTN',
      BOOK_NAME: coBook === 'WHS' ? 'WH SALES' : 'RATE CUT',
      TR_TYPE: 'I',
      ITM_SIGN: '+',
      emp: '',
      DATA_TYPE: 'A',
    });

    it('create, reopen, unchanged save, edits and delete: the order, the approval and the tags follow the voucher', async () => {
      const n = base + 1;
      const s = await seedScenario(n);
      await seedSentinels(n);
      expect(await links(n)).toMatchObject(OPEN);
      const guarded = await sentinels();
      // two sources, three same-number copies each (another location, company and year); the fourth is another tenant's
      expect(
        guarded.own.filter((r) => [s.approval, s.order].includes(String(r.VCH_NO))),
      ).toHaveLength(6);
      const all = sale([
        { tagNo: s.tag.A, vchSrno: s.srno.A, isuRef: refs(n).A },
        { tagNo: s.tag.B, vchSrno: s.srno.B, isuRef: refs(n).B },
        { tagNo: s.tag.C, vchSrno: s.srno.C, isuRef: refs(n).C },
      ]);

      // ---- create (TR_WH_SALE.cs:13341-13345)
      const before = await snapshot();
      const vchNo = await created(all);
      const create = changes(before, await snapshot());
      expect(await links(n)).toEqual({
        order: { TAG_SALE: 'Y' },
        approval: { ISU_REC: 'Y' },
        // The second Approval Issue book's line is named by tag C and stays open: only the company's book is billed.
        second: OPEN.second,
        tags: tags(s, {
          A: ['N', null],
          B: ['N', null],
          C: ['N', null],
          D: [null, null],
        }),
      });
      // Exactly the columns the statements name changed, on exactly the rows the lines name.
      expect(rewritten(create.diff, 'APR_DETL').columns).toEqual(['ISU_REC']);
      expect(rewritten(create.diff, 'APR_DETL').now.CO_BOOK).toBe('TUR');
      expect(rewritten(create.diff, 'SL_ORD_DETL').columns).toEqual(['TAG_SALE']);
      expect(((create.diff.removed.BAR_DETL ?? []) as Row[]).map((r) => r.TAG_NO).sort()).toEqual([
        s.tag.A,
        s.tag.B,
        s.tag.C,
      ]);
      expect(await sentinels()).toEqual(guarded);
      expect(await comeBack(vchNo)).toEqual([back(s.tag.A), back(s.tag.B), back(s.tag.C)]);

      // ---- reopen: every line gives its source back
      const view = await reopened(vchNo);
      expect(view.lines.map((l: any) => [l.tagNo, l.isuRef])).toEqual([
        [s.tag.A, expect.objectContaining(refs(n).A)],
        [s.tag.B, expect.objectContaining(refs(n).B)],
        [s.tag.C, expect.objectContaining(refs(n).C)],
      ]);

      // ---- unchanged save: the voucher rows are rewritten equal and nothing but the request's audit row is new (T08)
      const settled = await links(n);
      const beforeSave = await snapshot();
      await edited(vchNo, all);
      const unchanged = changes(beforeSave, await snapshot());
      expect(business(unchanged.tables)).toEqual([]);
      expect(unchanged.diff.removed).toEqual({});
      expect(await links(n)).toEqual(settled);
      expect(await sentinels()).toEqual(guarded);

      // ---- edit: tag B and its order line leave the voucher: the order is delivered no more, and the removed tag,
      // which no approval holds, is in the shop again (the desktop's row delete marks it out, :10235, and leaves it to Data
      // Refresh; shared/approvalTagFlag.ts). APP_TRFR is the voucher delete's
      // (:13577), never an edit's.
      await edited(vchNo, sale(all.lines.filter((l: any) => l.tagNo !== s.tag.B)));
      expect(await links(n)).toEqual({
        order: { TAG_SALE: 'N' },
        approval: { ISU_REC: 'Y' },
        second: OPEN.second,
        tags: tags(s, {
          A: ['N', null],
          B: ['N', null],
          C: ['N', null],
          D: [null, null],
        }),
      });

      // ---- edit: tag A leaves too (tag D, from stock, takes its place): the approval is open again
      await edited(
        vchNo,
        sale([
          { tagNo: s.tag.C, vchSrno: s.srno.C, isuRef: refs(n).C },
          { tagNo: s.tag.D, vchSrno: s.srno.D },
        ]),
      );
      expect(await links(n)).toEqual({
        order: OPEN.order,
        approval: OPEN.approval,
        second: OPEN.second,
        tags: tags(s, {
          A: ['Y', null],
          B: ['N', null],
          C: ['N', null],
          D: ['N', null],
        }),
      });
      // Tag D came from stock (no source): only C comes back in.
      expect(await comeBack(vchNo)).toEqual([back(s.tag.C)]);
      expect(await sentinels()).toEqual(guarded);
      await removed(vchNo);
      expect(await comeBack(vchNo)).toEqual([]);
      expect(await sentinels()).toEqual(guarded);
    });

    it('delete gives the order, the approval and the tags back; a second approval book is never reopened', async () => {
      const n = base + 2;
      const s = await seedScenario(n);
      await seedSentinels(n);
      const guarded = await sentinels();
      const vchNo = await created(
        sale([
          { tagNo: s.tag.A, vchSrno: s.srno.A, isuRef: refs(n).A },
          { tagNo: s.tag.B, vchSrno: s.srno.B, isuRef: refs(n).B },
          { tagNo: s.tag.C, vchSrno: s.srno.C, isuRef: refs(n).C },
        ]),
      );
      // The second book's line is billed elsewhere (its own book's statements are not this bill's).
      await exec(
        `UPDATE "APR_DETL" SET "ISU_REC"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='TU2' AND "VCH_NO"=$2
            AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$3`,
        tenantId,
        s.approval,
        YEAR,
      );
      const before = await snapshot();
      await removed(vchNo);
      const gone = changes(before, await snapshot());
      // Only tag A is out on approval again: B is kept for an order, and C's approval line is billed elsewhere.
      expect(await links(n)).toEqual({
        order: OPEN.order,
        approval: OPEN.approval,
        second: { ISU_REC: 'Y' },
        tags: tags(s, {
          A: ['Y', 'N'],
          B: ['N', 'N'],
          C: ['N', 'N'],
          D: [null, null],
        }),
      });
      expect(gone.tables).toEqual(
        expect.arrayContaining(['APR_DETL', 'SL_ORD_DETL', 'BAR_DETL', 'DELETE_DATA']),
      );
      const aprAfter = ((gone.diff.added.APR_DETL ?? []) as Row[]).map((r) => r.CO_BOOK);
      expect(aprAfter).toEqual(['TUR']);
      expect(await sentinels()).toEqual(guarded);
    });

    it('a source that is not there or of the wrong kind links nothing (the broken-link variants)', async () => {
      const n = base + 3;
      const s = await seedScenario(n);
      await seedSentinels(n);
      const guarded = await sentinels();
      // An order that does not exist links nothing; an employee-issue line is not an approval and is not touched.
      await cloneRows(owner, 'BOOK_DATA', `tenant_id=$1 AND "CO_BOOK"='TUR'`, [tenantId], {
        CO_BOOK: `EM${n}`,
        BOOK_NAME: 'Employee Issue',
        BOOK_SNAME: 'EMPIS',
        MAIN_BOOK: 'EMP ISU',
      });
      await exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
           "ITM_FINE","TBL_CODE","ISU_REC","EMP_SALE","IT_TYPE")
         VALUES ($1,'01','01',$2,$3,'00055',1,1,$4::date,'EMP ISU','WHCUST','LR916',$5,$6,1,10,10,91.6,9.16,'001','N','N','G')`,
        tenantId,
        YEAR,
        `EM${n}`,
        DAY,
        s.tag.D,
        s.srno.D,
      );
      const employee = () =>
        query(
          `SELECT "ISU_REC","EMP_SALE","ISU_NO" FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          tenantId,
          `EM${n}`,
        );
      const employeeBefore = await employee();
      const broken = sale([
        {
          tagNo: s.tag.D,
          vchSrno: s.srno.D,
          isuRef: { yrcd: YEAR, dbcd: `EM${n}`, no: '00055', srno: 1 },
        },
        {
          tagNo: s.tag.B,
          vchSrno: s.srno.B,
          isuRef: { yrcd: YEAR, dbcd: 'SOR', no: '00999', srno: 1 },
        },
      ]);
      const before = await snapshot();
      const vchNo = await created(broken);
      const create = changes(before, await snapshot());
      // No link table moved: the approval and employee lines stay as they were, the order is not delivered.
      expect(create.tables).not.toContain('APR_DETL');
      expect(create.tables).not.toContain('SL_ORD_DETL');
      expect(await links(n)).toMatchObject(OPEN);
      expect(await employee()).toEqual(employeeBefore);
      await edited(vchNo, broken);
      await removed(vchNo);
      expect(await links(n)).toMatchObject(OPEN);
      expect(await employee()).toEqual(employeeBefore);
      expect(await sentinels()).toEqual(guarded);

      // An approval line that is not there refuses the bill, and the refusal writes nothing.
      const refusedBefore = await snapshot();
      const refused = await req(
        'POST',
        route,
        sale([
          {
            tagNo: s.tag.A,
            vchSrno: s.srno.A,
            isuRef: { yrcd: YEAR, dbcd: 'TUR', no: '00999', srno: 1 },
          },
        ]),
      );
      expect(refused.statusCode, refused.body).toBe(400);
      expect(refused.json().message).toMatch(/is not open/);
      expect(business(changes(refusedBefore, await snapshot()).tables)).toEqual([]);
      expect(await sentinels()).toEqual(guarded);
    });

    // U476: labour and other charges have accounts of their own, and the stock row carries them too.
    it("In Out prints labour and other charges once: its rows are the party's debit and credit", async () => {
      const line = { itCode: 'LR916', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6 };
      const vchNo = await created({
        ...{ coBook, vchDate: DAY, acCode: 'WHCUST', itType: 'G' },
        // The labour cells of the issue grid are hidden in a new company; the receive grid has them.
        lines: [{ ...line, othAmt: 200 }],
        receivedLines: [{ ...line, grossWt: 5, netWt: 5, lbrAmt: 150, othAmt: 25 }],
      });
      const [party] = await query<Row[]>(
        `SELECT sum("DR_AMT")::float8 AS dr, sum("CR_AMT")::float8 AS cr FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "AC_CODE"='WHCUST'`,
        tenantId,
        coBook,
        vchNo,
      );
      expect(party).toEqual({ dr: 200, cr: 175 });
      const print = await req(
        'GET',
        `/reports/account-ledger/in-out?acCode=WHCUST&fromDate=${DAY}&toDate=${DAY}`,
      );
      expect(print.statusCode, print.body).toBe(200);
      const rows = (print.json().rows as Row[])
        .filter((r) => r.coBook === coBook && r.vchNo === vchNo)
        .map((r) => [r.sign, r.entryType, r.drAmt, r.crAmt].join(' '))
        .sort();
      expect(rows).toEqual(['+ L 0 150', '+ L 0 25', '+ S 0 0', '- L 200 0', '- S 0 0']);
      await removed(vchNo);
    });
  });
});
