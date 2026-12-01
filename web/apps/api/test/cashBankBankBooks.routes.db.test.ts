import { readFileSync } from 'node:fs';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import {
  countsOf,
  diffTenant,
  tenantTables,
  type TenantSnapshot,
} from './support/tenantSnapshot.js';

/**
 * WP-V1F over HTTP, on a company created by web provisioning (seedCompany) with NO hand-made BOOK_DETL rows.
 *
 *   B117  the BANK REC / BANK PAY books the web provisions carry slot 3, the bank charges account: Bank_Ledr posts the
 *         charges counter leg (06 / 12) to the book's BOOK_DETL SR_NO 3 (Ac_Ledr.cs:597, :609) and Bank_Rojmel the day-book
 *         row of it (Ac_Rojmel.cs:205, :217). The desktop installer ships 00048 BANK CHARGES A/C in that slot of every
 *         BANK REC and BANK PAY book (BOOK_IDTL SR_NO 3; test/fixtures/desktop-template/BOOK_IDTL.json), which is the
 *         oracle for the account the seed names. Without the slot the writer refuses a voucher with Charges, as the
 *         web must (the desktop would post only the bank leg and leave the voucher unbalanced).
 *   U117  the bank layout always carries Chq No, Clearing Dt and Charges (TR_CASH.cs:1754-1772); there is no separate
 *         cheque mode on a desktop BANK book, so a saved BANK REC / BANK PAY voucher reopens as the bank layout whatever its
 *         cheque number.
 *   U122  the delete is refused by the lock date with the desktop text (TR_CASH.cs:3207-3209), and the voucher read
 *         carries the lock date so the screen can check it before it asks "Are You Sure To Delete This Voucher now?".
 *
 * Expected ledger and day-book rows are read off the desktop SQL (Ac_Ledr.cs:587-609, Ac_Rojmel.cs:197-217), not off the web.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-bank-books';
const PASSWORD = 'Cash-Bank-Books!2026';
const SECRET = 'cash-bank-bank-books-test-signing-secret-over-thirty-two-chars';
const LOGIN = 'cashier';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const CLEARING = `${startYear}-06-20`;
const dmy = (iso: string) => iso.split('-').reverse().join('/');

/** The installer's BOOK_IDTL rows of a family, by slot: [SR_NO, AC_CODE, AC_NAME]. */
const template = (mainBook: string) =>
  (
    JSON.parse(
      readFileSync(new URL('./fixtures/desktop-template/BOOK_IDTL.json', import.meta.url), 'utf8'),
    ) as Array<{ MAIN_BOOK: string; SR_NO: number; AC_CODE: string; AC_NAME: string }>
  )
    .filter((row) => row.MAIN_BOOK.trim() === mainBook)
    .sort((a, b) => a.SR_NO - b.SR_NO)
    .map((row) => [row.SR_NO, row.AC_CODE, row.AC_NAME] as const);

(enabled ? describe : describe.skip)(
  'WP-V1F bank books, bank layout and lock date over HTTP',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const query = <T>(sql: string, ...params: unknown[]) =>
      owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
    const wipe = async () => {
      const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of rows)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${row.table_name}" WHERE tenant_id=$1`,
          tenantId,
        );
    };
    const request = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
      app.inject({
        method,
        url,
        headers: { cookie },
        ...(payload === undefined ? {} : { payload: payload as any }),
      });
    // Every row of the tenant, row_id removed: an edit deletes and writes its rows again, so only their values compare.
    // The append-only audit_log is the request's own trail (a refusal is logged too), not part of the voucher's write set.
    const snapshot = async (): Promise<TenantSnapshot> => {
      const out: TenantSnapshot = new Map();
      for (const table of (await tenantTables(owner)).filter((name) => name !== 'audit_log')) {
        const rows = await query<Array<{ r: string }>>(
          `SELECT (to_jsonb(t) - 'row_id')::text r FROM "${table}" t WHERE tenant_id=$1`,
          tenantId,
        );
        out.set(table, rows.map((row) => row.r).sort());
      }
      return out;
    };
    const slots = (book: string) =>
      query<Array<{ sr: number; ac: string; name: string }>>(
        `SELECT "SR_NO"::int sr,"AC_CODE" ac,"AC_NAME" name FROM "BOOK_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2 ORDER BY "SR_NO"`,
        tenantId,
        book,
      );
    // [leg, account, counter account, Dr, Cr]: the leg is the key suffix `<SR_NO><leg>` (Ac_Ledr.cs:587-609).
    const ledger = async (book: string, vchNo: string) =>
      (
        await query<
          Array<{ k: string; ac: string; ld: string; dr: number; cr: number; chq: string }>
        >(
          `SELECT trim(substring("LEDR_KEY" from 22)) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
                coalesce("CHQ_NO",'') chq
           FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
          tenantId,
          book,
          vchNo,
        )
      ).map((r) => [r.k, r.ac, r.ld, r.dr, r.cr, r.chq] as const);
    const dayBook = async (book: string, vchNo: string) =>
      (
        await query<Array<{ k: string; ac: string; ld: string; dr: number; cr: number }>>(
          `SELECT regexp_replace(substring("LEDR_KEY" from 22),'\\s+','','g') k,"AC_CODE" ac,"LD_CODE" ld,
                "DR_AMT"::float dr,"CR_AMT"::float cr
           FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
          tenantId,
          book,
          vchNo,
        )
      ).map((r) => [r.k, r.ac, r.ld, r.dr, r.cr] as const);
    const cashRow = async (book: string, vchNo: string) =>
      (
        await query<Array<Record<string, unknown>>>(
          `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float rec,"BANK_CHARGES"::float charges,"CHQ_NO" chq,
                "CLR_DATE"::text clr,"CHQ_PRINT_NAME" payee,"BANK_NAME" bank,"VCH_DATE"::text vd
           FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
          tenantId,
          book,
          vchNo,
        )
      ).map((r) => ({ ...r, clr: String(r.clr).slice(0, 10), vd: String(r.vd).slice(0, 10) }));
    const setLockDate = (value: string | null) =>
      exec(
        `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        value,
      );

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      for (const [code, name] of [
        ['CUST01', 'First Customer'],
        ['CUST02', 'Second Customer'],
      ])
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'10')`,
          tenantId,
          code,
          name,
        );
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
        tenantId,
        LOGIN,
        await hashPassword(PASSWORD),
      );
      for (const subMenu of ['Cash Received', 'Cash Payment', 'Multi-Party Receipt']) {
        await exec(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Transaction',$3,'Y','Y','Y','Y')`,
          tenantId,
          LOGIN,
          subMenu,
        );
      }
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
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

    // The bank layout of one grid row: the Chq No, Clearing Dt and Charges cells and the two boxes (TR_CASH.cs:1754-1772).
    const bankRow = {
      partyAc: 'CUST01',
      amount: 1000,
      bankCharges: 18,
      chqNo: '123456',
      clrDate: CLEARING,
      chqPrintName: 'FIRST CUSTOMER LTD',
      bankName: 'HDFC',
    };

    it('B117: the provisioned BANK REC and BANK PAY books carry the desktop template slot 3, the bank charges account', async () => {
      const accounts = await query<Array<{ code: string; name: string; gr: string }>>(
        `SELECT btrim("AC_CODE") code,"AC_NAME" name,"AC_GR" gr FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")='BANKCHRG'`,
        tenantId,
      );
      // 00048 BANK CHARGES A/C sits in the installer's group 45 with the kasar write-offs (AC_MAST.json).
      expect(accounts).toEqual([{ code: 'BANKCHRG', name: 'BANK CHARGES A/C', gr: '45' }]);
      for (const [book, family] of [
        ['BKR', 'BANK REC'],
        ['BKP', 'BANK PAY'],
      ] as const) {
        const wanted = template(family);
        expect(
          wanted.map(([sr]) => sr),
          `${family} template slots`,
        ).toEqual([1, 2, 3]);
        const got = await slots(book);
        expect(got.map((r) => r.sr)).toEqual([1, 2, 3]);
        // The template's slot 3 is BANK CHARGES A/C, and the web's slot 3 is the account of that name.
        expect(got[2], `${book} slot 3`).toEqual({
          sr: 3,
          ac: 'BANKCHRG',
          name: wanted[2]![2],
        });
        expect(got[0]!.name, `${book} slot 1`).toBe(wanted[0]![2]);
      }
    });

    it('B117: a Bank Received with Charges posts the counter leg to the seeded slot 3 (Ac_Ledr.cs:595-597, Ac_Rojmel.cs:197-205)', async () => {
      const saved = await request('POST', '/receipts', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        ...bankRow,
      });
      expect(saved.statusCode, saved.body).toBe(201);
      expect(saved.json()).toMatchObject({ vchNo: 1 });
      // 01 party Cr / 02 bank Dr the amount; 05 bank Cr the charges / 06 the charges account Dr (:587-597).
      expect(await ledger('BKR', '00001')).toEqual([
        ['101', 'CUST01', 'BANK', 0, 1000, '123456'],
        ['102', 'BANK', 'CUST01', 1000, 0, '123456'],
        ['105', 'BANK', 'CUST01', 0, 18, '123456'],
        ['106', 'BANKCHRG', 'BANK', 18, 0, '123456'],
      ]);
      // The day book (Ac_Rojmel.cs:197-205): bank Dr net of the charges, the charges account Dr the charges.
      expect(await dayBook('BKR', '00001')).toEqual([
        ['011', 'CUST01', 'BANK', 0, 1000],
        ['021', 'BANK', 'CUST01', 982, 0],
        ['051', 'BANKCHRG', 'CUST01', 18, 0],
      ]);
      expect(await cashRow('BKR', '00001')).toEqual([
        {
          sr: 1,
          ac: 'CUST01',
          rec: 1000,
          charges: 18,
          chq: '123456',
          clr: CLEARING,
          payee: 'FIRST CUSTOMER LTD',
          bank: 'HDFC',
          vd: DAY,
        },
      ]);
    });

    it('B117: a Bank Payment with Charges posts legs 11 and 12 (Ac_Ledr.cs:607-609, Ac_Rojmel.cs:215-217)', async () => {
      const saved = await request('POST', '/payments', {
        coBook: 'BKP',
        vchDate: DAY,
        mode: 'bank',
        ...bankRow,
      });
      expect(saved.statusCode, saved.body).toBe(201);
      expect(saved.json()).toMatchObject({ vchNo: 1 });
      expect(await ledger('BKP', '00001')).toEqual([
        ['107', 'CUST01', 'BANK', 1000, 0, '123456'],
        ['108', 'BANK', 'CUST01', 0, 1000, '123456'],
        ['111', 'BANK', 'CUST01', 0, 18, '123456'],
        ['112', 'BANKCHRG', 'BANK', 18, 0, '123456'],
      ]);
      expect(await dayBook('BKP', '00001')).toEqual([
        ['071', 'CUST01', 'BANK', 1000, 0],
        ['081', 'BANK', 'CUST01', 0, 1000],
        ['111', 'BANK', 'CUST01', 0, 18],
        ['121', 'BANKCHRG', 'CUST01', 18, 0],
      ]);
    });

    it('B117: a multi-line Bank Received with Charges on a row saves (the Mac QA 1 Dec refusal)', async () => {
      const saved = await request('POST', '/receipts/multi', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        lines: [
          { ...bankRow, bankCharges: 15, kasar: 5, amount: 3000 },
          { partyAc: 'CUST02', amount: 1200 },
        ],
      });
      expect(saved.statusCode, saved.body).toBe(201);
      expect(saved.json()).toMatchObject({ vchNo: 2, total: 4200 });
      expect(
        (await ledger('BKR', '00002')).map(([k, ac, ld, dr, cr]) => [k, ac, ld, dr, cr]),
      ).toEqual([
        ['101', 'CUST01', 'BANK', 0, 3000],
        ['102', 'BANK', 'CUST01', 3000, 0],
        ['103', 'CUST01', 'KASAR', 0, 5],
        ['104', 'KASAR', 'CUST01', 5, 0],
        ['105', 'BANK', 'CUST01', 0, 15],
        ['106', 'BANKCHRG', 'BANK', 15, 0],
        ['201', 'CUST02', 'BANK', 0, 1200],
        ['202', 'BANK', 'CUST02', 1200, 0],
      ]);
    });

    it('B117 broken variant: a book without slot 3 refuses the charges and writes nothing', async () => {
      await exec(
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=3`,
        tenantId,
      );
      try {
        const before = await snapshot();
        const refused = await request('POST', '/receipts', {
          coBook: 'BKR',
          vchDate: DAY,
          mode: 'bank',
          ...bankRow,
        });
        expect(refused.statusCode, refused.body).toBe(400);
        expect(refused.json().message).toBe(
          'bank-charges account is not configured: book BKR slot 3 is missing',
        );
        const diff = diffTenant(before, await snapshot());
        expect(diff.added, 'a refused save writes nothing, not even a consumed number').toEqual({});
        expect(diff.removed).toEqual({});
        // Without Charges the same book still saves: only the charges leg needs slot 3.
        const plain = await request('POST', '/receipts', {
          coBook: 'BKR',
          vchDate: DAY,
          mode: 'bank',
          partyAc: 'CUST02',
          amount: 10,
        });
        expect(plain.statusCode, plain.body).toBe(201);
      } finally {
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
         VALUES ($1,'01','01','BKR',3,'Bank Received','BKR','BANK REC','I','BANKCHRG','BANK CHARGES A/C','A')`,
          tenantId,
        );
      }
    });

    it('B117: provisioning a company again gives a BANK book slot 3 it lacks and changes nothing else', async () => {
      // A company provisioned before the slot existed: no slot 3 and no BANKCHRG account; the operator re-pointed slot 1.
      await exec(
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK" IN ('BKR','BKP') AND "SR_NO"=3`,
        tenantId,
      );
      await exec(
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")='BANKCHRG'`,
        tenantId,
      );
      await exec(
        `UPDATE "BOOK_DETL" SET "AC_CODE"='CUST02' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=1`,
        tenantId,
      );
      try {
        const before = await snapshot();
        await seedCompany(runtime, tenantId, '01');
        const diff = diffTenant(before, await snapshot());
        expect(diff.removed, 'nothing the company already had is removed or changed').toEqual({});
        expect(countsOf(diff.added)).toEqual({ AC_MAST: 1, BOOK_DETL: 2 });
        expect(diff.added.AC_MAST![0]).toMatchObject({
          AC_CODE: 'BANKCHRG',
          AC_NAME: 'BANK CHARGES A/C',
        });
        expect(diff.added.BOOK_DETL!.map((r) => [r.CO_BOOK, r.SR_NO, r.AC_CODE]).sort()).toEqual([
          ['BKP', 3, 'BANKCHRG'],
          ['BKR', 3, 'BANKCHRG'],
        ]);
        expect((await slots('BKR')).map((r) => r.ac)).toEqual(['CUST02', 'KASAR', 'BANKCHRG']);
        // A third run is a no-op.
        const again = await snapshot();
        await seedCompany(runtime, tenantId, '01');
        expect(diffTenant(again, await snapshot())).toEqual({ added: {}, removed: {} });
      } finally {
        await exec(
          `UPDATE "BOOK_DETL" SET "AC_CODE"='BANK' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=1`,
          tenantId,
        );
      }
    });

    it('U117: a bank voucher reopens with its bank cells and in the bank layout, never as a cheque mode', async () => {
      const read = await request('GET', '/receipts/00001?coBook=BKR');
      expect(read.statusCode, read.body).toBe(200);
      const body = read.json();
      // CHQ_NO 123456 made the web's reader say 'cheque' for a BANK REC voucher; the desktop has no such mode (TR_CASH.cs:1754-1772).
      expect(body.mode).toBe('bank');
      expect(body.bankAc).toBe('BANK');
      expect(body.lines).toEqual([
        {
          partyAc: 'CUST01',
          partyName: '',
          amount: 1000,
          kasar: 0,
          itDesc: '',
          bankCharges: 18,
          clrDate: CLEARING,
          chqNo: '123456',
          chqPrintName: 'FIRST CUSTOMER LTD',
          bankName: 'HDFC',
        },
      ]);
      const multi = (await request('GET', '/receipts/00002?coBook=BKR')).json();
      expect(multi.mode).toBe('bank');
      expect((await request('GET', '/payments/00001?coBook=BKP')).json().mode).toBe('bank');
    });

    it('U117: a bank voucher saved again from what the screen read changes no row, and an edit changes only its cells', async () => {
      const read = (await request('GET', '/receipts/00001?coBook=BKR')).json();
      const same = {
        coBook: 'BKR',
        vchDate: DAY,
        mode: read.mode,
        partyAc: read.partyAc,
        partyName: read.partyName,
        amount: read.amount,
        chqNo: read.chqNo,
        clrDate: read.lines[0].clrDate,
        bankCharges: read.lines[0].bankCharges,
        chqPrintName: read.lines[0].chqPrintName,
        bankName: read.lines[0].bankName,
        itDesc: read.lines[0].itDesc,
      };
      const before = await snapshot();
      const unchanged = await request('PUT', '/receipts/00001', same);
      expect(unchanged.statusCode, unchanged.body).toBe(200);
      expect(diffTenant(before, await snapshot())).toEqual({ added: {}, removed: {} });

      // Edit the charges and clear the clearing date, the cheque number and the payee: the empty boxes are written empty.
      const edited = await request('PUT', '/receipts/00001', {
        ...same,
        bankCharges: 25,
        clrDate: '',
        chqNo: '',
        chqPrintName: '',
      });
      expect(edited.statusCode, edited.body).toBe(200);
      expect(await cashRow('BKR', '00001')).toEqual([
        {
          sr: 1,
          ac: 'CUST01',
          rec: 1000,
          charges: 25,
          chq: '',
          clr: DAY,
          payee: '',
          bank: 'HDFC',
          vd: DAY,
        },
      ]);
      expect(await ledger('BKR', '00001')).toEqual([
        ['101', 'CUST01', 'BANK', 0, 1000, ''],
        ['102', 'BANK', 'CUST01', 1000, 0, ''],
        ['105', 'BANK', 'CUST01', 0, 25, ''],
        ['106', 'BANKCHRG', 'BANK', 25, 0, ''],
      ]);
      // The same-numbered Bank Payment of the other book is untouched (sentinel).
      expect(await ledger('BKP', '00001')).toHaveLength(4);
      expect((await cashRow('BKP', '00001'))[0]).toMatchObject({ charges: 18, chq: '123456' });
    });

    it('U122: the voucher read carries the company Lock Date; an unset or unreadable one is empty', async () => {
      // A provisioned company has the installer's CO_SET Lock Date, long before any voucher (CO_SET.json LOCK_DATE).
      const installerLock = (
        JSON.parse(
          readFileSync(new URL('./fixtures/desktop-template/CO_SET.json', import.meta.url), 'utf8'),
        ) as Array<{ LOCK_DATE: string }>
      )[0]!.LOCK_DATE.slice(0, 10);
      expect((await request('GET', '/receipts/00001?coBook=BKR')).json().lockDate).toBe(
        installerLock,
      );
      await setLockDate(null);
      expect((await request('GET', '/receipts/00001?coBook=BKR')).json().lockDate).toBe('');
      // Another company of the tenant has a Lock Date of its own, which a voucher of company 01 never shows (sentinel).
      await seedCompany(runtime, tenantId, '02');
      await exec(
        `UPDATE "CO_SET" SET "LOCK_DATE"='2099-12-31' WHERE tenant_id=$1 AND "CO_CODE"='02'`,
        tenantId,
      );
      await setLockDate(DAY);
      try {
        expect((await request('GET', '/receipts/00001?coBook=BKR')).json().lockDate).toBe(DAY);
        expect((await request('GET', '/payments/00001?coBook=BKP')).json().lockDate).toBe(DAY);
        // A Lock Date written in the desktop's month/day/year form reads as the same day.
        const [y, m, d] = DAY.split('-');
        await setLockDate(`${Number(m)}/${Number(d)}/${y}`);
        expect((await request('GET', '/receipts/00001?coBook=BKR')).json().lockDate).toBe(DAY);
        await setLockDate('not a date');
        expect((await request('GET', '/receipts/00001?coBook=BKR')).json().lockDate).toBe('');
      } finally {
        await setLockDate(null);
      }
    });

    it('U122: a delete on or before the Lock Date is refused with the desktop text and removes nothing', async () => {
      await setLockDate(DAY);
      try {
        const before = await snapshot();
        const refused = await request('DELETE', '/receipts/00001', { coBook: 'BKR' });
        expect(refused.statusCode, refused.body).toBe(400);
        // The screen shows `message` (the desktop text), not the error class name `error` carries.
        expect(refused.json()).toMatchObject({
          error: 'PeriodLockValidationError',
          message: `You Cant Save and Delete This Voucher Becouse Lock Date is = ${dmy(DAY)} ....`,
        });
        expect(diffTenant(before, await snapshot())).toEqual({ added: {}, removed: {} });
      } finally {
        await setLockDate(null);
      }
      // With the lock lifted the same delete reverses the voucher, writes its audit rows and leaves the other book's voucher.
      const deleted = await request('DELETE', '/receipts/00001', { coBook: 'BKR' });
      expect(deleted.statusCode, deleted.body).toBe(200);
      expect(await ledger('BKR', '00001')).toEqual([]);
      expect(await dayBook('BKR', '00001')).toEqual([]);
      expect(await cashRow('BKR', '00001')).toEqual([]);
      const audit = await query<Array<{ n: number }>>(
        `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='BKR' AND "VCH_NO"='00001'`,
        tenantId,
      );
      expect(audit[0]!.n).toBeGreaterThan(0);
      expect(await ledger('BKP', '00001')).toHaveLength(4);
    });
  },
);
