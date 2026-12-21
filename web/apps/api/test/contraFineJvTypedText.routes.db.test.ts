import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * U107 (Mac QA 1 Dec, reviewed on PR 365): a description is held in capitals without apostrophes whoever sends it.
 *
 * Desktop authority: TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) replaces every key typed on the form with its
 * upper-case and swallows key 39, the apostrophe. The form can therefore hold no other text, and the save copies the
 * cells into CONTRA_DATA (TR_CONTRA.cs:2800, :2868), the ledger legs (Ac_Ledr.cs:840-848), the day book
 * (Ac_Rojmel.cs:336-344) and the remarks (Ac_Tax.cs:686-694). The screen applies the rule as the operator types; the
 * writers apply it to what they are sent, so a voucher posted by any other client holds the same text.
 *
 * An account name is not typed text: a name picked from the master is copied as it is (the desktop copies the cell,
 * and the master holds it as the operator keyed it), so it keeps its case.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'typed-text-db';
const PASSWORD = 'Typed-Text!2026';
const SECRET = 'typed-text-test-signing-secret-over-thirty-two-chars';
const ADMIN = 'ttadmin';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const CONTRA_BOOK = 'CON';
const FINE_BOOK = 'FJV';
const BANK = 'TTBANK';
const CASH = 'TTCASH';
const FROM = 'TTFROM';
const TO = 'TTTO';
const BANK_NAME = 'Typed Text Bank (Mixed Case)';

type Table = 'CONTRA_DATA' | 'AC_DATA' | 'ROJ_MEL_DATA' | 'REMARK_DATA';
const TEXT_COLUMN: Record<Table, string> = {
  CONTRA_DATA: 'IT_DESC',
  AC_DATA: 'IT_DESC',
  ROJ_MEL_DATA: 'IT_DESC',
  REMARK_DATA: 'VCH_REMARK',
};

(enabled ? describe : describe.skip)(
  'U107 typed text through the Contra and Fine Jv writers',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let admin = '';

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
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name } of tables)
        await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
    };

    /** What each of the four tables holds as the voucher's text, sorted, so the expectation does not depend on SR_NO. */
    const texts = async (book: string, vchNo: string) => {
      const out: Record<string, string[]> = {};
      for (const table of Object.keys(TEXT_COLUMN) as Table[]) {
        const rows = await query<Array<{ t: string }>>(
          `SELECT coalesce("${TEXT_COLUMN[table]}",'') t FROM "${table}"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY 1`,
          tenantId,
          book,
          vchNo,
          YEAR,
        );
        out[table] = rows.map((r) => r.t);
      }
      return out;
    };
    const names = async (table: 'CONTRA_DATA' | 'ROJ_MEL_DATA' | 'REMARK_DATA', book: string) =>
      (
        await query<Array<{ n: string }>>(
          `SELECT coalesce("AC_NAME",'') n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "AC_CODE"=$3`,
          tenantId,
          book,
          BANK,
        )
      ).map((r) => r.n);

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      // The seeded CON is inward and posts no ledger leg (B108); this suite reads the legs, so it runs on an outward book.
      await exec(
        `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenantId,
        CONTRA_BOOK,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01',$2,$6,'10'),($1,'01','01',$3,'Typed Text Cash','10'),
              ($1,'01','01',$4,'Typed Text From','10'),($1,'01','01',$5,'Typed Text To','10')`,
        tenantId,
        BANK,
        CASH,
        FROM,
        TO,
        BANK_NAME,
      );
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

    /** The version token an edit needs: the page reopens the voucher after every save, and so does the test. */
    const versionOf = async (path: string, book: string, vchNo: string) => {
      const r = await asAdmin('GET', `/${path}/${vchNo}?coBook=${book}`);
      expect(r.statusCode, r.body).toBe(200);
      return r.json().version as string;
    };

    const contraBody = (lines: unknown[], extra: Record<string, unknown> = {}) => ({
      coBook: CONTRA_BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      lines,
      ...extra,
    });
    const fineBody = (lines: unknown[], extra: Record<string, unknown> = {}) => ({
      coBook: FINE_BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      metal: 'G',
      lines,
      ...extra,
    });

    it('Contra: a created voucher holds each description in capitals without apostrophes in all four tables', async () => {
      const r = await asAdmin(
        'POST',
        `/contra?coBook=${CONTRA_BOOK}`,
        contraBody([
          {
            crdr: 'DR',
            acCode: BANK,
            acName: BANK_NAME,
            amount: 250,
            itDesc: "bank's deposit o'brien",
          },
          { crdr: 'CR', acCode: CASH, amount: 250, itDesc: 'cash Out - a/c 12' },
        ]),
      );
      expect(r.statusCode, r.body).toBe(201);
      const vchNo = String(r.json().vchNo).padStart(5, '0');
      // CONTRA_DATA holds row 2's own text on its record and row 1's text on the mirror record (TR_CONTRA.cs:2800, :2868);
      // the legs, the day book and the remarks follow the CONTRA_DATA rows one for one.
      const expected = ['BANKS DEPOSIT OBRIEN', 'CASH OUT - A/C 12'];
      expect(await texts(CONTRA_BOOK, vchNo)).toEqual({
        CONTRA_DATA: expected,
        AC_DATA: expected,
        ROJ_MEL_DATA: expected,
        REMARK_DATA: expected,
      });
      // The picked account name is master data: it is stored as sent and as the master holds it.
      expect(await names('CONTRA_DATA', CONTRA_BOOK)).toEqual([BANK_NAME]);
      expect(await names('REMARK_DATA', CONTRA_BOOK)).toEqual([BANK_NAME]);
    });

    it('Contra: an edit holds the new descriptions the same way, and compliant text is saved as it is', async () => {
      const created = await asAdmin(
        'POST',
        `/contra?coBook=${CONTRA_BOOK}`,
        contraBody([
          { crdr: 'DR', acCode: BANK, amount: 100, itDesc: 'FIRST NOTE' },
          { crdr: 'CR', acCode: CASH, amount: 100, itDesc: 'SECOND NOTE' },
        ]),
      );
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      // Unchanged compliant text: nothing in any table moves.
      const before = await texts(CONTRA_BOOK, vchNo);
      const same = await asAdmin(
        'PUT',
        `/contra/${vchNo}?coBook=${CONTRA_BOOK}`,
        contraBody(
          [
            { crdr: 'DR', acCode: BANK, amount: 100, itDesc: 'FIRST NOTE' },
            { crdr: 'CR', acCode: CASH, amount: 100, itDesc: 'SECOND NOTE' },
          ],
          { expectedVersion: await versionOf('contra', CONTRA_BOOK, vchNo) },
        ),
      );
      expect(same.statusCode, same.body).toBe(200);
      expect(await texts(CONTRA_BOOK, vchNo)).toEqual(before);
      // New text typed any way: capitals, no apostrophe.
      const edited = await asAdmin(
        'PUT',
        `/contra/${vchNo}?coBook=${CONTRA_BOOK}`,
        contraBody(
          [
            { crdr: 'DR', acCode: BANK, amount: 100, itDesc: "reversal of o'neil's cheque" },
            { crdr: 'CR', acCode: CASH, amount: 100, itDesc: 'rent paid' },
          ],
          { expectedVersion: await versionOf('contra', CONTRA_BOOK, vchNo) },
        ),
      );
      expect(edited.statusCode, edited.body).toBe(200);
      const expected = ['RENT PAID', 'REVERSAL OF ONEILS CHEQUE'];
      expect(await texts(CONTRA_BOOK, vchNo)).toEqual({
        CONTRA_DATA: expected,
        AC_DATA: expected,
        ROJ_MEL_DATA: expected,
        REMARK_DATA: expected,
      });
    });

    it('Fine Jv: a created voucher holds each description in capitals without apostrophes in all four tables', async () => {
      const r = await asAdmin(
        'POST',
        `/fine-jv?coBook=${FINE_BOOK}`,
        fineBody([
          { crdr: 'DR', acCode: FROM, fine: 1.25, itDesc: "gold from o'hara" },
          { crdr: 'CR', acCode: TO, fine: 1.25, itDesc: 'gold To receiver' },
        ]),
      );
      expect(r.statusCode, r.body).toBe(201);
      const vchNo = String(r.json().vchNo).padStart(5, '0');
      const expected = ['GOLD FROM OHARA', 'GOLD TO RECEIVER'];
      expect(await texts(FINE_BOOK, vchNo)).toEqual({
        CONTRA_DATA: expected,
        AC_DATA: expected,
        ROJ_MEL_DATA: expected,
        REMARK_DATA: expected,
      });
    });

    it('Fine Jv: an edit holds the new descriptions the same way, and compliant text is saved as it is', async () => {
      const created = await asAdmin(
        'POST',
        `/fine-jv?coBook=${FINE_BOOK}`,
        fineBody([
          { crdr: 'DR', acCode: FROM, fine: 2, itDesc: 'FIRST NOTE' },
          { crdr: 'CR', acCode: TO, fine: 2, itDesc: 'SECOND NOTE' },
        ]),
      );
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      const before = await texts(FINE_BOOK, vchNo);
      const same = await asAdmin(
        'PUT',
        `/fine-jv/${vchNo}?coBook=${FINE_BOOK}`,
        fineBody(
          [
            { crdr: 'DR', acCode: FROM, fine: 2, itDesc: 'FIRST NOTE' },
            { crdr: 'CR', acCode: TO, fine: 2, itDesc: 'SECOND NOTE' },
          ],
          { expectedVersion: await versionOf('fine-jv', FINE_BOOK, vchNo) },
        ),
      );
      expect(same.statusCode, same.body).toBe(200);
      expect(await texts(FINE_BOOK, vchNo)).toEqual(before);
      const edited = await asAdmin(
        'PUT',
        `/fine-jv/${vchNo}?coBook=${FINE_BOOK}`,
        fineBody(
          [
            { crdr: 'DR', acCode: FROM, fine: 2, itDesc: "melted at o'neil's" },
            { crdr: 'CR', acCode: TO, fine: 2, itDesc: 'new Receiver' },
          ],
          { expectedVersion: await versionOf('fine-jv', FINE_BOOK, vchNo) },
        ),
      );
      expect(edited.statusCode, edited.body).toBe(200);
      const expected = ['MELTED AT ONEILS', 'NEW RECEIVER'];
      expect(await texts(FINE_BOOK, vchNo)).toEqual({
        CONTRA_DATA: expected,
        AC_DATA: expected,
        ROJ_MEL_DATA: expected,
        REMARK_DATA: expected,
      });
    });
    /** U264: each Fine Jv record's AC_NAME by account, in CONTRA_DATA, ROJ_MEL_DATA and REMARK_DATA. */
    const fineNames = async (vchNo: string) => {
      const out: Record<string, Array<[string, string]>> = {};
      for (const table of ['CONTRA_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA']) {
        const rows = await query<Array<{ a: string; n: string }>>(
          `SELECT btrim("AC_CODE") a, coalesce("AC_NAME",'') n FROM "${table}"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY 1, 2`,
          tenantId,
          FINE_BOOK,
          vchNo,
          YEAR,
        );
        out[table] = rows.map((r) => [r.a, r.n]);
      }
      return out;
    };

    it('U264 Fine Jv: the Ac Name cell is saved as CONTRA_DATA.AC_NAME and ROJ_MEL_DATA.AC_NAME, on a create and an edit', async () => {
      // TR_CONTRA.cs:2783 writes mSG[i, 3] (the grid's Ac Name cell) on row i's record and :2835 mSG[1, 3] on its mirror;
      // Ac_Rojmel.cs:342-344 copies each CONTRA_DATA row's AC_NAME into the day book. Vch_Remark joins AC_MAST, so
      // REMARK_DATA keeps the master's name (Ac_Tax.cs:686).
      const created = await asAdmin(
        'POST',
        `/fine-jv?coBook=${FINE_BOOK}`,
        fineBody([
          { crdr: 'DR', acCode: FROM, acName: 'RAMESH KARIGAR', fine: 3.5, itDesc: 'FROM LINE' },
          { crdr: 'CR', acCode: TO, acName: 'SURESH BHAI', fine: 3.5, itDesc: 'TO LINE' },
        ]),
      );
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      expect(await fineNames(vchNo)).toEqual({
        CONTRA_DATA: [
          [FROM, 'RAMESH KARIGAR'],
          [TO, 'SURESH BHAI'],
        ],
        ROJ_MEL_DATA: [
          [FROM, 'RAMESH KARIGAR'],
          [TO, 'SURESH BHAI'],
        ],
        REMARK_DATA: [
          [FROM, 'Typed Text From'],
          [TO, 'Typed Text To'],
        ],
      });
      // The reopened grid shows the saved names (DISPLAY_DATA, TR_CONTRA.cs:2502, :2550).
      const shown = await asAdmin('GET', `/fine-jv/${vchNo}?coBook=${FINE_BOOK}`);
      expect(shown.statusCode, shown.body).toBe(200);
      expect(shown.json().lines.map((l: any) => [l.acCode, l.acName])).toEqual([
        [FROM, 'RAMESH KARIGAR'],
        [TO, 'SURESH BHAI'],
      ]);
      // An edit that types a new name for row 2 and sends none for row 1: row 2 takes the new name, row 1 keeps its
      // saved one (the grid still holds it).
      const edited = await asAdmin(
        'PUT',
        `/fine-jv/${vchNo}?coBook=${FINE_BOOK}`,
        fineBody(
          [
            { crdr: 'DR', acCode: FROM, fine: 3.5, itDesc: 'FROM LINE' },
            { crdr: 'CR', acCode: TO, acName: 'NEW RECEIVER NAME', fine: 3.5, itDesc: 'TO LINE' },
          ],
          { expectedVersion: await versionOf('fine-jv', FINE_BOOK, vchNo) },
        ),
      );
      expect(edited.statusCode, edited.body).toBe(200);
      const after = await fineNames(vchNo);
      expect(after.CONTRA_DATA).toEqual([
        [FROM, 'RAMESH KARIGAR'],
        [TO, 'NEW RECEIVER NAME'],
      ]);
      expect(after.ROJ_MEL_DATA).toEqual(after.CONTRA_DATA);
    });

    it('U264 Fine Jv: with no Ac Name sent a new voucher saves the master name, and a name over 50 characters is refused', async () => {
      const r = await asAdmin(
        'POST',
        `/fine-jv?coBook=${FINE_BOOK}`,
        fineBody([
          { crdr: 'DR', acCode: FROM, fine: 1, itDesc: 'A' },
          { crdr: 'CR', acCode: TO, fine: 1, itDesc: 'B' },
        ]),
      );
      expect(r.statusCode, r.body).toBe(201);
      const vchNo = String(r.json().vchNo).padStart(5, '0');
      expect((await fineNames(vchNo)).CONTRA_DATA).toEqual([
        [FROM, 'Typed Text From'],
        [TO, 'Typed Text To'],
      ]);
      // CONTRA_DATA.AC_NAME is varchar(50): the route refuses a longer cell before any write.
      const long = await asAdmin(
        'POST',
        `/fine-jv?coBook=${FINE_BOOK}`,
        fineBody([
          { crdr: 'DR', acCode: FROM, acName: 'X'.repeat(51), fine: 1 },
          { crdr: 'CR', acCode: TO, fine: 1 },
        ]),
      );
      expect(long.statusCode, long.body).toBe(400);
    });
  },
);
