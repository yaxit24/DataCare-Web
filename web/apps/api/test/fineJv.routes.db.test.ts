import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * N206 / G219: Fine JV (desktop TR_CONTRA with FormMainBook 'FINE JV') through the real Fastify routes on a
 * forced-RLS database. Every expected value below is taken from the desktop source, not from the web writer:
 *
 * - TR_CONTRA.cs:2760-2847 — the grid's row 1 is paired with every later row i: row i is written first
 *   (LDR_TYPE '0', its own Cr/Dr, CR_FINE = Cr column, DR_FINE = Dr column, LD_CODE = row 1), then row 1 is
 *   mirrored against it (LDR_TYPE '1', row 1's Cr/Dr, the opposite fine, LD_CODE = row i). The counter row
 *   takes row i's description and the mirror takes row 1's (:2800, :2868). Every save writes DATA_TRFR,
 *   USER_UPDATE and USER_DELETE 'N' and the screen's employee code (:2803-2815, :2871-2875).
 * - TR_CONTRA.cs:2742-2753 — TEMP_BOOK_DATA.BOOK_NAME is FormName, the BOOK_DATA.BOOK_NAME chosen by
 *   CurBookHelp (DC_Main.cs:1495-1531, TR_CONTRA.cs:2307).
 * - Ac_Ledr.cs:846-848 — one AC_DATA leg per CR_FINE / DR_FINE row keyed
 *   CO_CODE+LC_CODE+CO_YEAR+CO_BOOK+VCH_NO+STR(SR_NO)+'03'/'04'; STR() right-aligns in 10, so 33 characters.
 * - Ac_Rojmel.cs:342-344 — ROJ_MEL_DATA copies CONTRA_DATA.AC_NAME and IT_DESC.
 * - Ac_Tax.cs:686-694 (Vch_Remark mode 3, called at TR_CONTRA.cs:2890) — REMARK_DATA is deleted and rebuilt
 *   from every CONTRA_DATA row whose IT_DESC is not blank, with the AC_MAST name and the MAIN_BOOK.
 * - TR_CONTRA.cs:2666-2694 — refusals in desktop order: employee code when mandatory, company type B on a new
 *   voucher, a date outside the current year, the lock date, and unequal Cr/Dr totals.
 * - TR_CONTRA.cs:2961-2968 — delete audits every source row, then removes remarks, the hidden identity,
 *   ledger, day book, source rows and APR_IDTL.
 * - TR_CONTRA.cs:3000-3004, :3021, :3061-3069 — printing needs UserPrint and selects FineJvBill.RPT, whose
 *   title is 'Gold '/'Silver ' & BOOK_DATA.BOOK_NAME, whose detail prints AC_MAST.AC_NAME with CR_FINE and
 *   DR_FINE plus the IT_DESC line, and whose page footer is 'For : ' + CO_NAME, 'Party signature.' and
 *   'signature.' (report-specs/FineJvBill.spec.json).
 * - MDI_FORM.cs:8100-8111 and :8360-8365 — Contra Entry opens only CONTRA books and Fine Jv Entry only FINE
 *   JV books, so the shared CONTRA_DATA family routes must refuse each other's books.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'fine-jv-routes-db';
const PASSWORD = 'Fine-JV-Routes!2026';
const SECRET = 'fine-jv-routes-test-signing-secret-over-thirty-two';
const ADMIN = 'fjadmin';
const VIEWER = 'fjviewer';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const OUT_OF_YEAR = `${startYear - 1}-12-31`;
const BOOK = 'FJV';
const BOOK_NAME = 'Fine JV';
const FROM = 'FJFROM';
const TO = 'FJTO';
const TO2 = 'FJTO2';
const FROM_NAME = 'Fine JV From Local';
const TO_NAME = 'Fine JV To Local';
const TO2_NAME = 'Fine JV Second To';
const EMP = 'E01';
const STR = (n: number) => String(n).padStart(10, ' ');
const ledgerKey = (vchNo: string, srNo: number, type: '03' | '04') =>
  `0101${YEAR}${BOOK}${vchNo}${STR(srNo)}${type}`;

type Cookie = string;
type Line = { crdr: 'DR' | 'CR'; acCode: string; fine: number; itDesc?: string };

(enabled ? describe : describe.skip)('N206 Fine JV desktop grid through HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let adminCookie: Cookie;
  let viewerCookie: Cookie;

  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const request = (cookie: Cookie, method: string, url: string, payload?: unknown) =>
    app.inject({
      method: method as never,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
  const adminRequest = (method: string, url: string, payload?: unknown) =>
    request(adminCookie, method, url, payload);
  // Descriptions are posted in the capitals the form's KeyPress holds (U107, TR_CONTRA.cs:2621-2633).
  const twoRows = (fine = 1.25): Line[] => [
    { crdr: 'DR', acCode: FROM, fine, itDesc: 'FROM DETAIL' },
    { crdr: 'CR', acCode: TO, fine, itDesc: 'TO DETAIL' },
  ];
  const body = (overrides: Record<string, unknown> = {}) => ({
    coBook: BOOK,
    lcCode: '01',
    coYear: YEAR,
    vchDate: DAY,
    metal: 'G',
    lines: twoRows(),
    ...overrides,
  });
  const countWriteRows = async () =>
    (
      await query<
        Array<{ source: number; ledger: number; rojmel: number; temp: number; remarks: number }>
      >(
        `SELECT
          (SELECT count(*)::int FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2) source,
          (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2) ledger,
          (SELECT count(*)::int FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2) rojmel,
          (SELECT count(*)::int FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2) temp,
          (SELECT count(*)::int FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2) remarks`,
        tenantId,
        BOOK,
      )
    )[0]!;
  const post = (payload: Record<string, unknown>) =>
    adminRequest('POST', `/fine-jv?coBook=${BOOK}`, payload);
  const create = async (overrides: Record<string, unknown> = {}) => {
    const response = await post(body(overrides));
    expect(response.statusCode, response.body).toBe(201);
    return String(response.json().vchNo).padStart(5, '0');
  };
  const source = (vchNo: string) =>
    query<Array<Record<string, unknown>>>(
      `SELECT "SR_NO"::int sr,"AC_CODE" ac,coalesce("AC_NAME",'') name,"LD_CODE" ld,"CRDR_TYPE" crdr,
              "LDR_TYPE" ldr,coalesce("CR_FINE",0)::float cr,coalesce("DR_FINE",0)::float dr,
              coalesce("CR_AMT",0)::float cramt,coalesce("DR_AMT",0)::float dramt,"IT_TYPE" metal,
              coalesce("IT_DESC",'') "desc",coalesce("EMP_CODE",'') emp,"VCH_TYPE" vtype,
              "INOUT_TYPE" inout,"ENTRY_TYPE" entry,"BOOK_NAME" book,"HD_VCH_NO" hidden,
              "MAIN_USER" "user","VCH_DATE"::date::text "date",coalesce("DATA_TRFR",'') transfer,
              coalesce("USER_UPDATE",'') updated,coalesce("USER_DELETE",'') deleted
         FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const ledger = (vchNo: string) =>
    query<Array<Record<string, unknown>>>(
      `SELECT "LEDR_KEY" key,length("LEDR_KEY")::int len,"AC_CODE" ac,"LD_CODE" ld,"SIGN" sign,
              coalesce("FINE_WT",0)::float fine,"IT_TYPE" metal,coalesce("IT_DESC",'') "desc",
              "BOOK_NAME" book,"VCH_TYPE" vtype,"HD_VCH_NO" hidden,coalesce("MAIN_USER",'') "user",
              coalesce("PARTY_AC_CODE",'') party,coalesce("DATA_TYPE",'') dtype,
              coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const remarks = (vchNo: string) =>
    query<Array<Record<string, unknown>>>(
      `SELECT "SR_NO"::int sr,"AC_CODE" ac,coalesce("AC_NAME",'') name,"MAIN_BOOK" main,
              "VCH_REMARK" remark,"VCH_DATE"::date::text "date"
         FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const sourceRow = (row: Record<string, unknown>, vchNo: string) => ({
    cramt: 0,
    dramt: 0,
    vtype: 'FJV',
    inout: 'I',
    entry: 'J',
    book: 'FINE JV',
    hidden: vchNo,
    user: ADMIN,
    date: DAY,
    transfer: 'N',
    updated: 'N',
    deleted: 'N',
    ...row,
  });
  const ledgerRow = (row: Record<string, unknown>, vchNo: string) => ({
    len: 33,
    book: 'FINE JV',
    vtype: 'FJV',
    hidden: vchNo,
    user: ADMIN,
    dtype: 'A',
    dr: 0,
    cr: 0,
    ...row,
  });

  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (user: string): Promise<Cookie> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const setCookie = response.headers['set-cookie'];
    return (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `UPDATE "BOOK_DATA" SET "DATA_TYPE"='A',"BOOK_NAME"=$3
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2`,
      tenantId,
      BOOK,
      BOOK_NAME,
    );
    await exec(
      `UPDATE "CO_MAST" SET "CO_NAME"='Fine JV Jewellers',"BANK_NAME"='Not on Fine JV',
              "BANK_AC_NO"='000011112222',"BANK_RTGS_NO"='FJV0000000'
        WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01',$2,$3,'10'),($1,'01','01',$4,$5,'10'),($1,'01','01',$6,$7,'10'),
              ($1,'01','02',$2,'Fine JV From Other Location','10'),
              ($1,'01','02',$4,'Fine JV To Other Location','10')`,
      tenantId,
      FROM,
      FROM_NAME,
      TO,
      TO_NAME,
      TO2,
      TO2_NAME,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01',$2,'Employee One')`,
      tenantId,
      EMP,
    );
    const passwordHash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N'),($1,'01',$4,$3,'USER','Y','N','N','N')`,
      tenantId,
      ADMIN,
      passwordHash,
      VIEWER,
    );
    for (const subMenu of ['Fine JV (metal transfer)', 'Contra', 'Journal Voucher'])
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Cash / Bank',$3,'Y','Y','N','N')`,
        tenantId,
        VIEWER,
        subMenu,
      );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    adminCookie = await login(ADMIN);
    viewerCookie = await login(VIEWER);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('refuses malformed input, unknown accounts, unequal totals and an out-of-year date without writing', async () => {
    const before = await countWriteRows();
    const refusals: Array<[Record<string, unknown>, string | undefined]> = [
      [body({ metal: 'X' }), undefined],
      [body({ unexpected: 'must not reach a writer' }), 'unsupported field'],
      [body({ lines: [{ ...twoRows()[0], extra: 'x' }, twoRows()[1]] }), 'unsupported field'],
      [body({ lines: [twoRows()[0]] }), undefined],
      [body({ lines: [{ ...twoRows()[0], fine: Number.NaN }, twoRows()[1]] }), undefined],
      [body({ lines: [{ ...twoRows()[0], acCode: 'NOFROM' }, twoRows()[1]] }), 'NOFROM'],
      // TR_CONTRA.cs:2694
      [
        body({ lines: [twoRows(2)[0], twoRows(1.5)[1]] }),
        'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....',
      ],
      // TR_CONTRA.cs:2680-2685
      [
        body({ vchDate: OUT_OF_YEAR }),
        'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...',
      ],
    ];
    for (const [payload, message] of refusals) {
      const response = await post(payload);
      expect(response.statusCode, `${JSON.stringify(payload)} => ${response.body}`).toBe(400);
      if (message) expect(response.body).toContain(message);
    }
    expect(await countWriteRows()).toEqual(before);
  });

  it('FJV-051: a fine without an account counts in the totals and is refused, never dropped (TR_CONTRA.cs:1505-1517, :2692, :2765)', async () => {
    const before = await countWriteRows();
    const notSame = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
    const unnamed = (crdr: 'DR' | 'CR', fine: number) => ({ crdr, acCode: '', fine });
    // Equal without the third row, unequal with it.
    const extra = await post(body({ lines: [...twoRows(), unnamed('CR', 0.5)] }));
    expect(extra.statusCode, extra.body).toBe(400);
    expect(extra.json().message).toBe(notSame);
    // Equal only with it: the desktop saves 2 against 1.5 here.
    const [from, to] = twoRows(2);
    const missing = await post(body({ lines: [from, { ...to, fine: 1.5 }, unnamed('CR', 0.5)] }));
    expect(missing.statusCode, missing.body).toBe(400);
    expect(missing.json().message).toBe('Account code is required on row 3');
    expect(await countWriteRows()).toEqual(before);
    // A blank row at the foot is still nothing.
    const vchNo = await create({ lines: [...twoRows(), unnamed('CR', 0)] });
    expect(await source(vchNo)).toHaveLength(2);
  });

  it('FJV-054: an opened voucher saved with both totals 0 is removed (TR_CONTRA.cs:2739-2740), and one that cannot be read stays', async () => {
    const vchNo = await create();
    const opened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const { version } = opened.json();
    const before = await countWriteRows();
    const put = (extra: Record<string, unknown>) =>
      adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
        ...body(),
        expectedVersion: version,
        ...extra,
      });
    const refused = [
      { lines: undefined },
      { lines: [twoRows()[0]] },
      { lines: [{ ...twoRows()[0], fine: 'x' }] },
      { lines: [], vchDate: OUT_OF_YEAR },
      { lines: [], expectedVersion: 'f'.repeat(64) },
    ];
    for (const extra of refused) {
      const r = await put(extra);
      expect(r.statusCode, `${JSON.stringify(extra)}: ${r.body}`).toBeGreaterThanOrEqual(400);
      expect(await countWriteRows()).toEqual(before);
    }
    const removed = await put({ lines: [] });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json()).toEqual({ vchNo: Number(vchNo), emptied: true });
    const left = await owner.$queryRawUnsafe(
      `SELECT (SELECT count(*)::int FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2) rows,
              (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_BOOK"<>'000') legs,
              (SELECT count(*)::int FROM "DELETE_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2) > 0 logged`,
      tenantId,
      String(vchNo).padStart(5, '0'),
    );
    expect(left).toEqual([{ rows: 0, legs: 0, logged: true }]);
  });

  it('FJV-050: an employee code that is not in the master is stored as typed (TR_CONTRA.cs:2803)', async () => {
    const vchNo = await create({ empCode: 'E99' });
    const rows = (await owner.$queryRawUnsafe(
      `SELECT "EMP_CODE" emp FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      tenantId,
      String(vchNo).padStart(5, '0'),
    )) as Array<{ emp: string }>;
    expect(rows.map((r) => r.emp)).toEqual(['E99', 'E99']);
  });

  it('refuses a missing mandatory employee and a new voucher in a company of type B, as TR_CONTRA does', async () => {
    const before = await countWriteRows();
    await exec(
      `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    try {
      const missing = await post(body());
      expect(missing.statusCode, missing.body).toBe(400);
      expect(missing.body).toContain('Please Select Employee Code and Try......');
    } finally {
      await exec(
        `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
    }
    await exec(
      `UPDATE "CO_MAST" SET "CO_TYPE"='B' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    try {
      const typeB = await post(body());
      expect(typeB.statusCode, typeB.body).toBe(400);
      expect(typeB.body).toContain(
        'You Cant Save This Voucher Becouse This Company Type is B......',
      );
    } finally {
      await exec(
        `UPDATE "CO_MAST" SET "CO_TYPE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
    }
    expect(await countWriteRows()).toEqual(before);
  });

  it('refuses in desktop order — employee, company type B, year, lock date, then totals — with the desktop lock text', async () => {
    const before = await countWriteRows();
    const unequal = { lines: [twoRows(2)[0], twoRows(1.5)[1]] };
    const message = async (payload: Record<string, unknown>) => {
      const response = await post(body(payload));
      expect(response.statusCode, response.body).toBe(400);
      return String(response.json().message);
    };
    await exec(
      `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y',"LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      DAY,
    );
    await exec(
      `UPDATE "CO_MAST" SET "CO_TYPE"='B' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    try {
      // TR_CONTRA.cs:2666 before :2673 before :2680 before :2686 before :2692.
      expect(await message({ ...unequal, vchDate: OUT_OF_YEAR })).toBe(
        'Please Select Employee Code and Try......',
      );
      expect(await message({ ...unequal, vchDate: OUT_OF_YEAR, empCode: EMP })).toBe(
        'You Cant Save This Voucher Becouse This Company Type is B......',
      );
      await exec(
        `UPDATE "CO_MAST" SET "CO_TYPE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      expect(await message({ ...unequal, vchDate: OUT_OF_YEAR, empCode: EMP })).toBe(
        'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...',
      );
      const [y, m, d] = DAY.split('-');
      expect(await message({ ...unequal, empCode: EMP })).toBe(
        `You Cant Save and Delete This Voucher Becouse Lock Date is = ${d}/${m}/${y} ....`,
      );
    } finally {
      await exec(
        `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=NULL,"LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      await exec(
        `UPDATE "CO_MAST" SET "CO_TYPE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
    }
    expect(await countWriteRows()).toEqual(before);
  });

  it('saves a negative fine with its sign and reopens it (TR_CONTRA.cs:2765, :2787-2788; FJV-052)', async () => {
    const vchNo = await create({ lines: twoRows(-1.25) });
    expect((await source(vchNo)).map((r) => [r.ac, r.cr, r.dr])).toEqual([
      [TO, -1.25, 0],
      [FROM, 0, -1.25],
    ]);
    const legs = await query<Array<{ ac: string; sign: string; fine: number }>>(
      `SELECT "AC_CODE" ac,"SIGN" sign,"FINE_WT"::float8 fine FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      tenantId,
      BOOK,
      vchNo,
    );
    expect(legs).toEqual([
      { ac: TO, sign: '+', fine: -1.25 },
      { ac: FROM, sign: '-', fine: -1.25 },
    ]);
    const reopened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    expect(reopened.json().lines.map((line: Line) => line.fine)).toEqual([-1.25, -1.25]);
  });

  it('reopens equal counter rows as one grid row and re-saves an unchanged account whose master row is gone', async () => {
    // TR_CONTRA.cs:2541 groups the LDR_TYPE 0 rows by AC_CODE, AC_NAME, CRDR_TYPE and IT_DESC.
    const vchNo = await create({
      lines: [
        { crdr: 'DR', acCode: FROM, fine: 5, itDesc: '' },
        { crdr: 'CR', acCode: TO2, fine: 2, itDesc: 'SPLIT' },
        { crdr: 'CR', acCode: TO2, fine: 3, itDesc: 'SPLIT' },
      ],
    });
    expect(await source(vchNo)).toHaveLength(4);
    const reopened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json().lines).toEqual([
      { crdr: 'DR', acCode: FROM, acName: FROM_NAME, itDesc: '', fine: 5 },
      { crdr: 'CR', acCode: TO2, acName: TO2_NAME, itDesc: 'SPLIT', fine: 5 },
    ]);
    await exec(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, tenantId, TO2);
    try {
      // TR_CONTRA.cs:2550 reloads the saved AC_NAME; an unchanged account is re-saved with it.
      const resaved = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
        expectedVersion: reopened.json().version,
        lines: reopened
          .json()
          .lines.map(({ acName: _name, ...line }: Record<string, unknown>) => line),
      });
      expect(resaved.statusCode, resaved.body).toBe(200);
      expect((await source(vchNo)).map((r) => [r.sr, r.ac, r.name, r.cr, r.dr])).toEqual([
        [1, TO2, TO2_NAME, 5, 0],
        [2, FROM, FROM_NAME, 0, 5],
      ]);
      // Vch_Remark LEFT JOINs AC_MAST, so the orphan account's remark carries no name.
      expect((await remarks(vchNo)).map((r) => [r.sr, r.ac, r.name, r.remark])).toEqual([
        [1, TO2, '', 'SPLIT'],
      ]);
      const reopenedAfterSave = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
      const changed = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
        expectedVersion: reopenedAfterSave.json().version,
        lines: [
          { crdr: 'DR', acCode: TO2, fine: 5 },
          { crdr: 'CR', acCode: FROM, fine: 5 },
        ],
      });
      expect(changed.statusCode, changed.body).toBe(400);
      expect(changed.body).toContain(`Account code ${TO2} is not in this company`);
    } finally {
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'10')`,
        tenantId,
        TO2,
        TO2_NAME,
      );
    }
  });

  it('writes the desktop pair, 33-character fine legs, the book-named hidden identity, day book names and rebuilt remarks', async () => {
    const vchNo = await create({ empCode: EMP });
    expect(await source(vchNo)).toEqual([
      sourceRow(
        {
          sr: 1,
          ac: TO,
          name: TO_NAME,
          ld: FROM,
          crdr: 'CR',
          ldr: '0',
          cr: 1.25,
          dr: 0,
          metal: 'G',
          desc: 'TO DETAIL',
          emp: EMP,
        },
        vchNo,
      ),
      sourceRow(
        {
          sr: 2,
          ac: FROM,
          name: FROM_NAME,
          ld: TO,
          crdr: 'DR',
          ldr: '1',
          cr: 0,
          dr: 1.25,
          metal: 'G',
          desc: 'FROM DETAIL',
          emp: EMP,
        },
        vchNo,
      ),
    ]);
    expect(await ledger(vchNo)).toEqual([
      ledgerRow(
        {
          key: ledgerKey(vchNo, 1, '03'),
          ac: TO,
          ld: FROM,
          sign: '+',
          fine: 1.25,
          metal: 'G',
          desc: 'TO DETAIL',
          party: TO,
        },
        vchNo,
      ),
      ledgerRow(
        {
          key: ledgerKey(vchNo, 2, '04'),
          ac: FROM,
          ld: TO,
          sign: '-',
          fine: 1.25,
          metal: 'G',
          desc: 'FROM DETAIL',
          party: FROM,
        },
        vchNo,
      ),
    ]);
    const temp = await query<Array<{ name: string }>>(
      `SELECT "BOOK_NAME" name FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenantId,
      BOOK,
      vchNo,
    );
    expect(temp).toEqual([{ name: BOOK_NAME }]);
    const dayBook = await query<Array<{ ac: string; name: string; desc: string; dtype: string }>>(
      `SELECT "AC_CODE" ac,coalesce("AC_NAME",'') name,coalesce("IT_DESC",'') "desc",coalesce("DATA_TYPE",'') dtype
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      tenantId,
      BOOK,
      vchNo,
    );
    expect(dayBook).toEqual([
      { ac: TO, name: TO_NAME, desc: 'TO DETAIL', dtype: 'A' },
      { ac: FROM, name: FROM_NAME, desc: 'FROM DETAIL', dtype: 'A' },
    ]);
    expect(await remarks(vchNo)).toEqual([
      { sr: 1, ac: TO, name: TO_NAME, main: 'FINE JV', remark: 'TO DETAIL', date: DAY },
      { sr: 2, ac: FROM, name: FROM_NAME, main: 'FINE JV', remark: 'FROM DETAIL', date: DAY },
    ]);
  });

  it('saves, reopens and prints a multi-account desktop grid', async () => {
    const vchNo = await create({
      lines: [
        { crdr: 'DR', acCode: FROM, fine: 5, itDesc: 'FROM DETAIL' },
        { crdr: 'CR', acCode: TO, fine: 3, itDesc: 'FIRST RECEIVER' },
        { crdr: 'CR', acCode: TO2, fine: 2, itDesc: '' },
      ],
    });
    const rows = await source(vchNo);
    expect(rows.map((r) => [r.sr, r.ac, r.ld, r.crdr, r.ldr, r.cr, r.dr, r.desc])).toEqual([
      [1, TO, FROM, 'CR', '0', 3, 0, 'FIRST RECEIVER'],
      [2, FROM, TO, 'DR', '1', 0, 3, 'FROM DETAIL'],
      [3, TO2, FROM, 'CR', '0', 2, 0, ''],
      [4, FROM, TO2, 'DR', '1', 0, 2, 'FROM DETAIL'],
    ]);
    expect((await ledger(vchNo)).map((r) => [r.key, r.ac, r.sign, r.fine])).toEqual([
      [ledgerKey(vchNo, 1, '03'), TO, '+', 3],
      [ledgerKey(vchNo, 2, '04'), FROM, '-', 3],
      [ledgerKey(vchNo, 3, '03'), TO2, '+', 2],
      [ledgerKey(vchNo, 4, '04'), FROM, '-', 2],
    ]);
    expect((await remarks(vchNo)).map((r) => [r.sr, r.ac, r.remark])).toEqual([
      [1, TO, 'FIRST RECEIVER'],
      [2, FROM, 'FROM DETAIL'],
      [4, FROM, 'FROM DETAIL'],
    ]);

    const reopened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json()).toMatchObject({
      voucherNo: vchNo,
      vchDate: DAY,
      metal: 'G',
      empCode: '',
      bookName: BOOK_NAME,
      lines: [
        { crdr: 'DR', acCode: FROM, acName: FROM_NAME, itDesc: 'FROM DETAIL', fine: 5 },
        { crdr: 'CR', acCode: TO, acName: TO_NAME, itDesc: 'FIRST RECEIVER', fine: 3 },
        { crdr: 'CR', acCode: TO2, acName: TO2_NAME, itDesc: '', fine: 2 },
      ],
    });

    const printed = await adminRequest('GET', `/fine-jv/${vchNo}/print?coBook=${BOOK}&format=html`);
    expect(printed.statusCode, printed.body).toBe(200);
    const html = printed.body;
    expect(html).toContain(`Gold ${BOOK_NAME}`);
    for (const text of ['Party Name', 'Cr Fine', 'Dr Fine', TO_NAME, TO2_NAME, 'FIRST RECEIVER'])
      expect(html).toContain(text);
    expect(html.split(FROM_NAME).length - 1).toBe(2);
    expect(html.split('FROM DETAIL').length - 1).toBe(2);
    expect(html).toContain('3.000');
    expect(html).toContain('2.000');
    // {@InVoiceTipe} is 'ORIGINAL' on a preview; {@CurPag} prints the page number; CR/DR fields are not suppressed.
    expect(html).toContain('ORIGINAL');
    expect(html).toContain('counter(page)');
    expect(html).not.toContain('>0.000<'); // a zero side is blank (U471)
    expect(html).toContain('Vch Date');
    expect(html).toContain('Vch No');
    expect(html).toContain('For : Fine JV Jewellers');
    expect(html).toContain('Party signature.');
    expect(html).toContain('>signature.<');
    for (const absent of [
      'Total',
      'Authorised Signatory',
      'E.&amp;O.E.',
      'E.&O.E.',
      'Bank Details',
      '000011112222',
      'FJV0000000',
      'Other Location',
    ])
      expect(html).not.toContain(absent);
  });

  it('an edit keeps the omitted date, metal and employee, re-resolves a changed account, resets the desktop flags and rebuilds remarks', async () => {
    const vchNo = await create({ metal: 'S', empCode: EMP, lines: twoRows(2.5) });
    await exec(
      `UPDATE "CONTRA_DATA"
          SET "AC_NAME"=CASE WHEN "SR_NO"=1 THEN 'Imported To Name' ELSE 'Imported From Name' END,
              "DATA_TRFR"='Y',"USER_UPDATE"='Y',"USER_DELETE"='Y'
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenantId,
      BOOK,
      vchNo,
    );
    await exec(
      `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","AC_NAME","MAIN_BOOK","VCH_REMARK")
       VALUES ($1,'01','01',$2,$3,$4,0,$5::date,$6,'Imported To Name','FINE JV','Imported remark')`,
      tenantId,
      YEAR,
      BOOK,
      vchNo,
      DAY,
      TO,
    );

    const opened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const updated = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
      expectedVersion: opened.json().version,
      lines: [
        { crdr: 'DR', acCode: FROM, fine: 4.3216, itDesc: 'NEW FROM' },
        { crdr: 'CR', acCode: TO2, fine: 4.3216, itDesc: 'NEW TO' },
      ],
    });
    expect(updated.statusCode, updated.body).toBe(200);
    expect(await source(vchNo)).toEqual([
      sourceRow(
        {
          sr: 1,
          ac: TO2,
          name: TO2_NAME,
          ld: FROM,
          crdr: 'CR',
          ldr: '0',
          cr: 4.322,
          dr: 0,
          metal: 'S',
          desc: 'NEW TO',
          emp: EMP,
        },
        vchNo,
      ),
      sourceRow(
        {
          sr: 2,
          ac: FROM,
          name: 'Imported From Name',
          ld: TO2,
          crdr: 'DR',
          ldr: '1',
          cr: 0,
          dr: 4.322,
          metal: 'S',
          desc: 'NEW FROM',
          emp: EMP,
        },
        vchNo,
      ),
    ]);
    expect((await ledger(vchNo)).map((r) => [r.key, r.ac, r.sign, r.fine, r.metal])).toEqual([
      [ledgerKey(vchNo, 1, '03'), TO2, '+', 4.322, 'S'],
      [ledgerKey(vchNo, 2, '04'), FROM, '-', 4.322, 'S'],
    ]);
    expect((await remarks(vchNo)).map((r) => [r.sr, r.ac, r.name, r.remark])).toEqual([
      [1, TO2, TO2_NAME, 'NEW TO'],
      [2, FROM, FROM_NAME, 'NEW FROM'],
    ]);
    const openedBeforeOutOfYear = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const outOfYear = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
      expectedVersion: openedBeforeOutOfYear.json().version,
      vchDate: OUT_OF_YEAR,
      lines: twoRows(1),
    });
    expect(outOfYear.statusCode, outOfYear.body).toBe(400);
    expect((await source(vchNo)).map((r) => [r.date, Number(r.dr) + Number(r.cr)])).toEqual([
      [DAY, 4.322],
      [DAY, 4.322],
    ]);

    const longDesc = 'L'.repeat(150);
    const openedBeforeDescribe = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const described = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
      expectedVersion: openedBeforeDescribe.json().version,
      lines: [
        { crdr: 'DR', acCode: FROM, fine: 4.322, itDesc: longDesc },
        { crdr: 'CR', acCode: TO2, fine: 4.322, itDesc: 'NEW TO' },
      ],
    });
    expect(described.statusCode, described.body).toBe(200);
    const hidden = String((await source(vchNo))[0]!.hidden);
    const openedBeforeDelete = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const deleted = await adminRequest(
      'DELETE',
      `/fine-jv/${vchNo}?coBook=${BOOK}&expectedVersion=${openedBeforeDelete.json().version}`,
    );
    expect(deleted.statusCode, deleted.body).toBe(200);
    const left = await query<Array<Record<string, number>>>(
      `SELECT (SELECT count(*)::int FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) remarks,
              (SELECT count(*)::int FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$4) temp,
              (SELECT count(*)::int FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) source,
              (SELECT count(*)::int FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3
                  AND "DELETE_USER"=$5) audits`,
      tenantId,
      BOOK,
      vchNo,
      hidden,
      ADMIN,
    );
    expect(left).toEqual([{ remarks: 0, temp: 0, source: 0, audits: 2 }]);
    // TR_CONTRA.cs:2961 audits SUBSTRING(IT_DESC,1,149).
    const auditDesc = await query<Array<{ sr: number; len: number }>>(
      `SELECT "SR_NO"::int sr,length(coalesce("VCH_DESC",''))::int len FROM "DELETE_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
    expect(auditDesc).toEqual([
      { sr: 1, len: 6 },
      { sr: 2, len: 149 },
    ]);
  });

  it('answers forbidden, malformed and missing Fine JV requests precisely', async () => {
    const vchNo = await create();
    const denied = await request(
      viewerCookie,
      'GET',
      `/fine-jv/${vchNo}/print?coBook=${BOOK}&format=html`,
    );
    expect(denied.statusCode, denied.body).toBe(403);
    expect(denied.json()).toMatchObject({ error: 'forbidden', action: 'print' });
    const malformed = await adminRequest('GET', `/fine-jv/12ab/print?coBook=${BOOK}&format=html`);
    expect(malformed.statusCode, malformed.body).toBe(400);
    const missingVersion = '0'.repeat(64);
    for (const [method, url] of [
      ['GET', `/fine-jv/99999/print?coBook=${BOOK}&format=html`],
      ['GET', `/fine-jv/99999?coBook=${BOOK}`],
      ['DELETE', `/fine-jv/99999?coBook=${BOOK}&expectedVersion=${missingVersion}`],
    ] as const) {
      const response = await adminRequest(method, url);
      expect(response.statusCode, `${method} ${url} => ${response.body}`).toBe(404);
      expect(response.json()).toMatchObject({ error: 'fine-jv-not-found' });
    }
    const missingEdit = await adminRequest('PUT', `/fine-jv/99999?coBook=${BOOK}`, {
      expectedVersion: missingVersion,
      lines: twoRows(),
    });
    expect(missingEdit.statusCode, missingEdit.body).toBe(404);
  });

  it('Contra and Journal routes refuse a Fine JV book and require print rights for their documents', async () => {
    const vchNo = await create();
    const fineRows = await source(vchNo);
    const before = await countWriteRows();
    const money = [
      { crdr: 'DR', acCode: TO, amount: 10 },
      { crdr: 'CR', acCode: FROM, amount: 10 },
    ];
    const journalLines = [
      { acCode: TO, drAmt: 10 },
      { acCode: FROM, crAmt: 10 },
    ];
    for (const [method, url, payload, family] of [
      ['POST', `/contra?coBook=${BOOK}`, { coBook: BOOK, vchDate: DAY, lines: money }, 'CONTRA'],
      ['GET', `/contra/${vchNo}?coBook=${BOOK}`, undefined, 'CONTRA'],
      ['PUT', `/contra/${vchNo}?coBook=${BOOK}`, { vchDate: DAY, lines: money }, 'CONTRA'],
      ['DELETE', `/contra/${vchNo}?coBook=${BOOK}`, undefined, 'CONTRA'],
      ['GET', `/contra/${vchNo}/print?coBook=${BOOK}&format=html`, undefined, 'CONTRA'],
      ['POST', `/journal?coBook=${BOOK}`, { vchDate: DAY, lines: journalLines }, 'JOURNAL'],
      ['GET', `/journal/${vchNo}?coBook=${BOOK}`, undefined, 'JOURNAL'],
      ['PUT', `/journal/${vchNo}?coBook=${BOOK}`, { vchDate: DAY, lines: journalLines }, 'JOURNAL'],
      ['DELETE', `/journal/${vchNo}?coBook=${BOOK}`, undefined, 'JOURNAL'],
      ['GET', `/journal/${vchNo}/print?coBook=${BOOK}&format=html`, undefined, 'JOURNAL'],
    ] as const) {
      const response = await adminRequest(method, url, payload);
      expect(response.statusCode, `${method} ${url} => ${response.body}`).toBe(400);
      expect(response.body).toContain(`MAIN_BOOK='${family}'`);
    }
    expect(await countWriteRows()).toEqual(before);
    expect(await source(vchNo)).toEqual(fineRows);

    const contra = await adminRequest('POST', '/contra?coBook=CON', {
      coBook: 'CON',
      vchDate: DAY,
      lines: money,
    });
    expect(contra.statusCode, contra.body).toBe(201);
    const contraNo = String(contra.json().vchNo).padStart(5, '0');
    const journal = await adminRequest('POST', '/journal?coBook=JV', {
      coBook: 'JV',
      vchDate: DAY,
      lines: journalLines,
    });
    expect(journal.statusCode, journal.body).toBe(201);
    const journalNo = String(journal.json().vchNo).padStart(5, '0');
    for (const url of [
      `/contra/${contraNo}/print?coBook=CON&format=html`,
      `/journal/${journalNo}/print?coBook=JV&format=html`,
    ]) {
      const refused = await request(viewerCookie, 'GET', url);
      expect(refused.statusCode, `${url} => ${refused.body}`).toBe(403);
      expect(refused.json()).toMatchObject({ error: 'forbidden', action: 'print' });
      const printed = await adminRequest('GET', url);
      expect(printed.statusCode, `${url} => ${printed.body}`).toBe(200);
    }
  });

  // ---- WP-V2 (G23, G24) ----------------------------------------------------------------------------------
  it('reopens row 1 with Sum CrFine and Sum DrFine separately when it is paired with rows on both sides (TR_CONTRA.cs:2467, :2500-2513)', async () => {
    const vchNo = await create({
      lines: [
        { crdr: 'DR', acCode: FROM, fine: 60, itDesc: 'NET' },
        { crdr: 'CR', acCode: TO, fine: 100, itDesc: 'OUT' },
        { crdr: 'DR', acCode: TO2, fine: 40, itDesc: 'IN' },
      ],
    });
    // The mirrors of the CR counter row are Dr fine 100, those of the DR counter row are Cr fine 40.
    expect(
      (await source(vchNo)).filter((r) => r.ldr === '1').map((r) => [r.ld, r.cr, r.dr]),
    ).toEqual([
      [TO, 0, 100],
      [TO2, 40, 0],
    ]);
    const reopened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json().rowOneFine).toEqual({ cr: 40, dr: 100 });
    // The grid line keeps the net on row 1's own side, so an unchanged save needs no other field.
    expect(reopened.json().lines[0]).toEqual({
      crdr: 'DR',
      acCode: FROM,
      acName: FROM_NAME,
      itDesc: 'NET',
      fine: 60,
    });
    // A plain two-row voucher shows its fine on one side only.
    const plain = await create();
    expect(
      (await adminRequest('GET', `/fine-jv/${plain}?coBook=${BOOK}`)).json().rowOneFine,
    ).toEqual({ cr: 0, dr: 1.25 });
  });

  it('writes RE_TRFR N on a new voucher and Y on an edit of a transferred one (TR_CONTRA.cs:2454-2457, :2806-2812)', async () => {
    const flags = async (vchNo: string) =>
      (
        await query<Array<{ d: string; r: string }>>(
          `SELECT coalesce("DATA_TRFR",'') d, coalesce("RE_TRFR",'') r FROM "CONTRA_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
          tenantId,
          BOOK,
          vchNo,
        )
      ).map((x) => `${x.d}/${x.r}`);
    const vchNo = await create();
    expect(await flags(vchNo)).toEqual(['N/N', 'N/N']);
    const clean = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const same = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
      expectedVersion: clean.json().version,
      lines: twoRows(2),
    });
    expect(same.statusCode, same.body).toBe(200);
    expect(await flags(vchNo)).toEqual(['N/N', 'N/N']);
    await exec(
      `UPDATE "CONTRA_DATA" SET "DATA_TRFR"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenantId,
      BOOK,
      vchNo,
    );
    const opened = await adminRequest('GET', `/fine-jv/${vchNo}?coBook=${BOOK}`);
    const edited = await adminRequest('PUT', `/fine-jv/${vchNo}?coBook=${BOOK}`, {
      expectedVersion: opened.json().version,
      lines: twoRows(3),
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await flags(vchNo)).toEqual(['N/Y', 'N/Y']);
  });
});
