import { readFileSync } from 'node:fs';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { postContra } from '../src/modules/finance/contra.js';
import { deriveContraPostingsTx } from '../src/modules/finance/contraRefresh.js';
import { accountLedgerReport } from '../src/modules/reports/accountLedgerReport.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { footprintOf, voucherTables } from './support/footprint.js';
import { diffTenant, snapshotTenant, type TenantSnapshot } from './support/tenantSnapshot.js';

/**
 * B108 (Mac QA 1 Dec): Contra Entry writes AC_DATA legs only on an OUTWARD book.
 *
 * Desktop authority (every expectation below comes from these lines, not from the web writer):
 * - Ac_Ledr.cs:842 and :844 (Contra_Ledr): the credit leg (`STR(SR_NO)+'01'`, CR_AMT <> 0) and the debit leg
 *   (`STR(SR_NO)+'02'`, DR_AMT <> 0) are INSERT ... SELECT FROM CONTRA_DATA joined to BOOK_DATA
 *   `WHERE B.MAIN_BOOK = 'CONTRA' AND B.BOOK_INOUT = 'O'`. A Contra book that is inward gets no AC_DATA row.
 * - Ac_Rojmel.cs:336-340 (Contra_Rojmel) selects `B.MAIN_BOOK = 'CONTRA'` with NO BOOK_INOUT condition, so the day
 *   book is written for either direction; Ac_Tax.Vch_Remark (TR_CONTRA.cs:2890, Ac_Tax.cs:686) reads no book.
 * - TR_CONTRA.cs:2884-2886: every save deletes the voucher's AC_DATA rows and runs Contra_Ledr again, so the legs
 *   follow the book's direction AT THE TIME OF THE SAVE.
 * - TR_CONTRA.cs:2963-2968: delete removes remarks, identity, ledger, day book and source rows, after auditing
 *   every CONTRA_DATA row (one DELETE_DATA row per source row).
 * - CON-066: the installer's Contra book in use is 017 Contra Entry, BOOK_INOUT 'O' (desktop-template/BOOK_DATA.json);
 *   the inward 214 Contra Entry 1 is CUR_USE 'N' (MS_UPDATE.cs:19237). A new company's CON is therefore outward, and the
 *   inward cases below set the direction themselves.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'contra-inout-db';
const otherTenant = 'contra-inout-other';
const PASSWORD = 'Contra-Inout!2026';
const SECRET = 'contra-inout-test-signing-secret-over-thirty-two-chars';
const ADMIN = 'ciadmin';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const BOOK = 'CON';
const CASH = 'V2FCASH';
const BANK = 'V2FBANK';
const TABLES = ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA'] as const;

type Line = { crdr: 'DR' | 'CR'; acCode: string; amount: number; itDesc?: string };
const twoRows = (amount = 250): Line[] => [
  { crdr: 'DR', acCode: BANK, amount, itDesc: 'ROW ONE' },
  { crdr: 'CR', acCode: CASH, amount, itDesc: 'ROW TWO' },
];

(enabled ? describe : describe.skip)(
  'B108 Contra ledger legs follow BOOK_INOUT through HTTP',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let admin = '';
    let sentinel: TenantSnapshot;
    let seededDirection: Array<Record<string, any>> = [];

    const exec = (sql: string, ...p: unknown[]) => owner.$executeRawUnsafe(sql, ...p);
    const query = <T = Array<Record<string, any>>>(sql: string, ...p: unknown[]) =>
      owner.$queryRawUnsafe(sql, ...p) as Promise<T>;
    const asAdmin = (method: string, url: string, payload?: unknown) =>
      app.inject({
        method: method as never,
        url,
        headers: { cookie: admin },
        ...(payload === undefined ? {} : { payload: payload as never }),
      });
    const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };
    const book = { ...scope, coBook: BOOK };
    const setDirection = (inout: 'I' | 'O') =>
      exec(
        `UPDATE "BOOK_DATA" SET "BOOK_INOUT"=$3 WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenantId,
        BOOK,
        inout,
      );
    const body = (lines: unknown[], extra: Record<string, unknown> = {}) => ({
      coBook: BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      lines,
      ...extra,
    });
    const create = async (lines: unknown[] = twoRows()) => {
      const r = await asAdmin('POST', `/contra?coBook=${BOOK}`, body(lines));
      expect(r.statusCode, r.body).toBe(201);
      return String(r.json().vchNo).padStart(5, '0');
    };
    const open = async (vchNo: string) => {
      const r = await asAdmin('GET', `/contra/${vchNo}?coBook=${BOOK}`);
      expect(r.statusCode, r.body).toBe(200);
      return r.json();
    };
    const save = (vchNo: string, version: string, lines: unknown[]) =>
      asAdmin('PUT', `/contra/${vchNo}?coBook=${BOOK}`, body(lines, { expectedVersion: version }));
    const count = async (table: string, vchNo: string) =>
      (
        await query<Array<{ n: number }>>(
          `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4`,
          tenantId,
          BOOK,
          vchNo,
          YEAR,
        )
      )[0]!.n;
    const countsOf = async (vchNo: string) => {
      const out: Record<string, number> = {};
      for (const t of [...TABLES, 'DELETE_DATA']) out[t] = await count(t, vchNo);
      return out;
    };
    const contraRows = (vchNo: string) =>
      query(
        `SELECT "SR_NO"::int sr,"LDR_TYPE" ldr,"CRDR_TYPE" crdr,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
              coalesce("IT_DESC",'') "desc","INOUT_TYPE" inout,"BOOK_NAME" book
         FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        tenantId,
        BOOK,
        vchNo,
      );
    const dayBook = (vchNo: string) =>
      query(
        `SELECT substr("LEDR_KEY",22,2) t,length("LEDR_KEY")::int n,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
              "BOOK_NAME" book
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
        tenantId,
        BOOK,
        vchNo,
      );
    const remarks = (vchNo: string) =>
      query(
        `SELECT "SR_NO"::int sr,"VCH_REMARK" remark FROM "REMARK_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        tenantId,
        BOOK,
        vchNo,
      );
    const legs = (vchNo: string) =>
      query(
        `SELECT trim(substr("LEDR_KEY",length("LEDR_KEY")-11,10))||right("LEDR_KEY",2) k,"AC_CODE" ac,"LD_CODE" ld,
              "DR_AMT"::float dr,"CR_AMT"::float cr,"BOOK_NAME" book
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 1`,
        tenantId,
        BOOK,
        vchNo,
      );
    /** Every stored column of a voucher's rows in one table, without the surrogate row_id a rewrite renews. */
    const rowsOf = (table: string, vchNo: string) =>
      query(
        `SELECT to_jsonb(t) - 'row_id' AS j FROM "${table}" t
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY (to_jsonb(t) - 'row_id')::text`,
        tenantId,
        BOOK,
        vchNo,
        YEAR,
      ).then((r) => r.map((x) => x.j));
    const writeSet = async (vchNo: string) => {
      const out: Record<string, unknown[]> = {};
      for (const t of TABLES) out[t] = await rowsOf(t, vchNo);
      return out;
    };
    const hiddenIdentity = () =>
      query(`SELECT to_jsonb(t) - 'row_id' j FROM "TEMP_BOOK_DATA" t WHERE tenant_id=$1`, tenantId);
    const ledgerReport = async (acCode: string, vchNo: string) => {
      const r: any = await accountLedgerReport(runtime, scope, {
        view: 'detail',
        acCode,
        fromDate: `${startYear}-04-01`,
        toDate: `${startYear + 1}-03-31`,
      });
      return (r.rows as any[])
        .filter((x) => x.vchNo === vchNo)
        .map((x) => ({ vchNo: x.vchNo, dr: x.drAmt, cr: x.crAmt }));
    };
    const wipe = async (t: string) => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name } of tables)
        await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, t);
    };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe(tenantId);
      await wipe(otherTenant);
      await seedCompany(runtime, tenantId, '01');
      await seedCompany(runtime, otherTenant, '01');
      seededDirection = await query(
        `SELECT "MAIN_BOOK" main,"BOOK_INOUT" inout FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenantId,
        BOOK,
      );
      // Non-default account codes, so a leg that falls back to a literal account is caught.
      for (const t of [tenantId, otherTenant])
        for (const [code, name] of [
          [CASH, 'V2F CASH ON HAND'],
          [BANK, 'V2F BANK A/C'],
        ])
          await exec(
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'10')`,
            t,
            code,
            name,
          );
      // The scope sentinel: another tenant holds voucher 00001 of the same company, location, year and book, with its
      // legs (an outward book), and must not change whatever happens to this tenant's voucher of that number.
      await exec(
        `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        otherTenant,
        BOOK,
      );
      await postContra(runtime, {
        scope: { tenantId: otherTenant, coCode: '01', lcCode: '01', coYear: YEAR, coBook: BOOK },
        lines: twoRows(700),
        vchDate: DAY,
        mainUser: 'SENTINEL',
      });
      const hash = await hashPassword(PASSWORD);
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
        tenantId,
        ADMIN,
        hash,
      );
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: ADMIN, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const c = response.headers['set-cookie'];
      admin = (Array.isArray(c) ? c : [c ?? '']).map((p) => p.split(';', 1)[0]).join('; ');
      sentinel = await snapshotTenant(owner, otherTenant);
    });

    afterAll(async () => {
      if (app) await app.close();
      if (owner) {
        await wipe(tenantId);
        await wipe(otherTenant);
      }
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });

    beforeEach(async () => {
      for (const t of [...TABLES, 'TEMP_BOOK_DATA', 'DELETE_DATA', 'BANK_RECONCILE'])
        await exec(`DELETE FROM "${t}" WHERE tenant_id=$1`, tenantId);
      // The inward case unless a test says otherwise.
      await setDirection('I');
    });

    it('CON-066: a new company starts with the outward book of the installer (017, BOOK_DATA.json), so its contra posts', () => {
      expect(seededDirection).toEqual([{ main: 'CONTRA', inout: 'O' }]);
      const template = JSON.parse(
        readFileSync(
          new URL('./fixtures/desktop-template/BOOK_DATA.json', import.meta.url),
          'utf8',
        ),
      ) as Array<Record<string, unknown>>;
      expect(
        template
          .filter((b) => b.MAIN_BOOK === 'CONTRA' && b.CUR_USE === 'Y')
          .map((b) => [b.CO_BOOK, b.BOOK_INOUT]),
      ).toEqual([['017', 'O']]);
    });

    it('inward book, create: CONTRA_DATA, day book, remarks and the hidden identity are written, AC_DATA is not', async () => {
      const vch = await create();
      // TR_CONTRA.cs:2760-2866: row i first (LDR_TYPE 0, its own side, LD_CODE = row 1), then row 1 mirrored (LDR_TYPE 1).
      // INOUT_TYPE is the book's own flag (TR_CONTRA.cs:2774), here 'I'.
      expect(await contraRows(vch)).toEqual([
        {
          sr: 1,
          ldr: '0',
          crdr: 'CR',
          ac: CASH,
          ld: BANK,
          dr: 0,
          cr: 250,
          desc: 'ROW TWO',
          inout: 'I',
          book: 'CONTRA',
        },
        {
          sr: 2,
          ldr: '1',
          crdr: 'DR',
          ac: BANK,
          ld: CASH,
          dr: 250,
          cr: 0,
          desc: 'ROW ONE',
          inout: 'I',
          book: 'CONTRA',
        },
      ]);
      // Ac_Rojmel.cs:336-340: no BOOK_INOUT condition, so the day book has both rows, credit '01' and debit '02'.
      expect(await dayBook(vch)).toEqual([
        { t: '01', n: 33, ac: CASH, ld: BANK, dr: 0, cr: 250, book: 'CONTRA' },
        { t: '02', n: 33, ac: BANK, ld: CASH, dr: 250, cr: 0, book: 'CONTRA' },
      ]);
      expect(await remarks(vch)).toEqual([
        { sr: 1, remark: 'ROW TWO' },
        { sr: 2, remark: 'ROW ONE' },
      ]);
      // Ac_Ledr.cs:842-845: MAIN_BOOK 'CONTRA' AND BOOK_INOUT 'O' is not met, so no leg at all.
      expect(await legs(vch)).toEqual([]);
      expect(await countsOf(vch)).toEqual({
        CONTRA_DATA: 2,
        AC_DATA: 0,
        ROJ_MEL_DATA: 2,
        REMARK_DATA: 2,
        DELETE_DATA: 0,
      });
      const touched = await footprintOf(owner, await voucherTables(owner), tenantId, vch);
      expect(touched).toContain('CONTRA_DATA');
      expect(touched).toContain('ROJ_MEL_DATA');
      expect(touched).toContain('REMARK_DATA');
      expect(touched).not.toContain('AC_DATA');
      expect(
        await query(`SELECT "BOOK_NAME" FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1`, tenantId),
      ).toHaveLength(1);
      // Downstream: the account ledger shows nothing for the voucher, on either side of it.
      expect(await ledgerReport(BANK, vch)).toEqual([]);
      expect(await ledgerReport(CASH, vch)).toEqual([]);
    });

    it('outward book, create: the same voucher posts its two legs, credit 01 and debit 02 (the control)', async () => {
      await setDirection('O');
      const vch = await create();
      expect(await legs(vch)).toEqual([
        { k: '101', ac: CASH, ld: BANK, dr: 0, cr: 250, book: 'CONTRA' },
        { k: '202', ac: BANK, ld: CASH, dr: 250, cr: 0, book: 'CONTRA' },
      ]);
      expect(await dayBook(vch)).toHaveLength(2);
      expect(await ledgerReport(BANK, vch)).toEqual([{ vchNo: vch, dr: 250, cr: 0 }]);
      expect(await ledgerReport(CASH, vch)).toEqual([{ vchNo: vch, dr: 0, cr: 250 }]);
    });

    it('inward book, reopen: the grid, header and a 64-hex version come back although no leg exists', async () => {
      const vch = await create();
      const g = await open(vch);
      expect(g.lines.map((l: any) => [l.crdr, l.acCode, l.amount, l.itDesc])).toEqual([
        ['DR', BANK, 250, 'ROW ONE'],
        ['CR', CASH, 250, 'ROW TWO'],
      ]);
      expect(g.vchDate).toBe(DAY);
      expect(g.version).toMatch(/^[0-9a-f]{64}$/);
    });

    it('inward book, unchanged save: every stored column of every table of the voucher is identical', async () => {
      const vch = await create();
      const g = await open(vch);
      const before = await writeSet(vch);
      const hiddenBefore = await hiddenIdentity();
      const r = await save(vch, g.version, g.lines);
      expect(r.statusCode, r.body).toBe(200);
      expect(await writeSet(vch)).toEqual(before);
      expect(await hiddenIdentity()).toEqual(hiddenBefore);
      expect(before.AC_DATA).toEqual([]);
      expect((await countsOf(vch)).DELETE_DATA).toBe(0);
    });

    it('inward book, edit: only the source rows, the day book and the remarks are rewritten', async () => {
      const vch = await create();
      const g = await open(vch);
      const before = await writeSet(vch);
      const hiddenBefore = await hiddenIdentity();
      const r = await save(vch, g.version, [
        { crdr: 'DR', acCode: BANK, amount: 260, itDesc: 'ROW ONE' },
        { crdr: 'CR', acCode: CASH, amount: 260, itDesc: 'CHANGED TWO' },
      ]);
      expect(r.statusCode, r.body).toBe(200);
      const after = await writeSet(vch);
      const changed = TABLES.filter((t) => JSON.stringify(before[t]) !== JSON.stringify(after[t]));
      expect(changed).toEqual(['CONTRA_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA']);
      expect(after.AC_DATA).toEqual([]);
      expect(await hiddenIdentity()).toEqual(hiddenBefore);
      expect((await contraRows(vch)).map((x) => [x.sr, x.dr, x.cr, x.desc])).toEqual([
        [1, 0, 260, 'CHANGED TWO'],
        [2, 260, 0, 'ROW ONE'],
      ]);
      expect((await dayBook(vch)).map((x) => [x.t, x.dr, x.cr])).toEqual([
        ['01', 0, 260],
        ['02', 260, 0],
      ]);
      expect(await remarks(vch)).toEqual([
        { sr: 1, remark: 'CHANGED TWO' },
        { sr: 2, remark: 'ROW ONE' },
      ]);
    });

    it('inward book, delete: source rows, day book and remarks go, every source row is audited, AC_DATA stays empty', async () => {
      const vch = await create();
      const g = await open(vch);
      const r = await asAdmin(
        'DELETE',
        `/contra/${vch}?coBook=${BOOK}&expectedVersion=${g.version}`,
      );
      expect(r.statusCode, r.body).toBe(200);
      expect(await countsOf(vch)).toEqual({
        CONTRA_DATA: 0,
        AC_DATA: 0,
        ROJ_MEL_DATA: 0,
        REMARK_DATA: 0,
        // TR_CONTRA.cs:2961: one DELETE_DATA row per CONTRA_DATA row.
        DELETE_DATA: 2,
      });
      expect(
        await query(`SELECT 1 FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1`, tenantId),
      ).toHaveLength(0);
    });

    it('the legs follow the direction at the time of the save: outward posts them, inward removes them again', async () => {
      const vch = await create();
      expect(await legs(vch)).toEqual([]);
      // The operator sets the book outward in Books, then saves the voucher again (TR_CONTRA.cs:2884-2886).
      await setDirection('O');
      let g = await open(vch);
      expect((await save(vch, g.version, g.lines)).statusCode).toBe(200);
      expect(await legs(vch)).toEqual([
        { k: '101', ac: CASH, ld: BANK, dr: 0, cr: 250, book: 'CONTRA' },
        { k: '202', ac: BANK, ld: CASH, dr: 250, cr: 0, book: 'CONTRA' },
      ]);
      await setDirection('I');
      g = await open(vch);
      expect((await save(vch, g.version, g.lines)).statusCode).toBe(200);
      expect(await legs(vch)).toEqual([]);
      expect(await countsOf(vch)).toMatchObject({ CONTRA_DATA: 2, AC_DATA: 0, ROJ_MEL_DATA: 2 });
    });

    it('Data Refresh derives the posting of an inward voucher without a ledger leg and of an outward one with two', async () => {
      const vch = await create();
      const inward = await deriveContraPostingsTx(owner, book, vch);
      expect(inward.ledger.lines).toEqual([]);
      expect(inward.writes?.map((w) => w.table)).toEqual([
        'CONTRA_DATA',
        'ROJ_MEL_DATA',
        'REMARK_DATA',
      ]);
      await setDirection('O');
      const outward = await deriveContraPostingsTx(owner, book, vch);
      expect(
        outward.ledger.lines.map((l) => [
          String(l.legKeySuffix).trim(),
          l.AC_CODE,
          l.DR_AMT,
          l.CR_AMT,
        ]),
      ).toEqual([
        ['101', CASH, 0, 250],
        ['202', BANK, 250, 0],
      ]);
    });

    it("scope sentinel: another tenant's voucher of the same number, with its legs, is untouched by all of the above", async () => {
      expect(
        await query(
          `SELECT "VCH_NO" FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 GROUP BY 1`,
          otherTenant,
          BOOK,
        ),
      ).toEqual([{ VCH_NO: '00001' }]);
      expect(diffTenant(sentinel, await snapshotTenant(owner, otherTenant))).toEqual({
        added: {},
        removed: {},
      });
      expect(
        await query(`SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1`, otherTenant),
      ).toEqual([{ n: 2 }]);
    });

    it("what the form asks for: the delete checks, the user's own employee and the print copies (CON-013, 078, 079, 099)", async () => {
      const vch = await create();
      const call = (url: string) => app.inject({ method: 'GET', url, headers: { cookie: admin } });
      // The seeded company's own lock date.
      expect(await open(vch)).toMatchObject({ lockDate: '2000-04-04', userDelete: false });
      await exec(
        `UPDATE "CONTRA_DATA" SET "USER_DELETE"='Y' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        tenantId,
        vch,
      );
      expect(await open(vch)).toMatchObject({ userDelete: true });

      // MsEmpAsUser / MsUserEmpCode (TR_CONTRA.cs:2388-2391): nothing while the setting is off.
      await exec(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','E07','CONTRA CLERK',$2)`,
        tenantId,
        ADMIN,
      );
      expect((await call('/contra/entry-helps')).json()).toEqual({ employee: null });
      await exec(
        `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      expect((await call('/contra/entry-helps')).json()).toEqual({
        employee: { empCode: 'E07', empName: 'CONTRA CLERK' },
      });

      const print = async (query: string) =>
        (await call(`/contra/${vch}/print?coBook=${BOOK}&format=html${query}`)).body;
      expect(await print('')).not.toContain('FOR RECIPIENT');
      const three = await print('&copies=ODT');
      const at = [
        'ORIGINAL FOR RECIPIENT',
        'DUPLICATE FOR SUPPLIER',
        'TRIPLICATE FOR TRANSPORTER',
      ].map((caption) => three.indexOf(caption));
      expect(at[0]).toBeGreaterThan(0);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect((await call(`/contra/${vch}/print?coBook=${BOOK}&copies=X`)).statusCode).toBe(400);
    });
  },
);
