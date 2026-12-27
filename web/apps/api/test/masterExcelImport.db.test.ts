import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { renderXlsx } from '../src/modules/reports/xlsx.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import {
  auditRow,
  desktopRow,
  expectWriteSet,
  writtenBy,
  type Row,
} from './support/masterWriteSet.js';

/**
 * Exel Import of the Address (MS_ADD_MAST.cs:4628-4660, MAD-028), Party (MS_ACCT.cs:8628-8976, MPA-058) and Item
 * (MS_ITEM.cs:3862-3909, MIT-038) masters through the routes: complete rows as the desktop's INSERTs leave them.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'master-excel-import-db';
const PASSWORD = 'Master-Excel-Import!2026';
const SECRET = 'master-excel-import-test-signing-secret-over-thirty';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

(enabled ? describe : describe.skip)('Exel Import of the masters', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let admin = '';
  let clerk = '';

  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const sheet = async (columns: string[], rows: string[][]): Promise<string> => {
    const { buffer } = await renderXlsx(
      [
        {
          name: 'Sheet1',
          columns: columns.map((header, i) => ({ header, key: NAMES[i]! })),
          rows: rows.map((row) => Object.fromEntries(row.map((v, i) => [NAMES[i]!, v]))),
        },
      ],
      'import.xlsx',
    );
    return buffer.toString('base64');
  };
  const send = (cookie: string, master: string, payload: unknown, key?: string) =>
    app.inject({
      method: 'POST',
      url: `/masters/${master}-master/excel-import`,
      headers: { cookie, ...(key ? { 'idempotency-key': key } : {}) },
      payload: payload as never,
    });
  const audit = (master: string, status = 200, user = 'xladmin') =>
    auditRow(user, 'POST', `/masters/${master}-master/excel-import`, status);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await exec(`DELETE FROM "${table_name}" WHERE tenant_id=$1`);
  };
  const login = async (user: string): Promise<string> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    return [response.headers['set-cookie'] ?? []]
      .flat()
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    const hash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01','xladmin',$2,'ADMIN','Y','Y','Y','N'),($1,'01','xlclerk',$2,'USER','Y','N','N','N')`,
      hash,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    admin = await login('xladmin');
    clerk = await login('xlclerk');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('adds an address for every row, the first under the header included, and passes over an empty line (MAD-028)', async () => {
    await exec(`DELETE FROM "ADD_MAST" WHERE tenant_id=$1`);
    await exec(
      `INSERT INTO "ADD_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES ($1,'01','01','010007','OLD')`,
    );
    const data = await sheet(
      ['Name', 'Mobile'],
      [
        ['first', '1'],
        ["d'souza", '98765432109'],
        ['', ''],
        ['old', ''],
      ],
    );
    const diff = await writtenBy(owner, tenantId, async () => {
      const response = await send(admin, 'address', { data });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toEqual({ added: 3 });
    });
    const row = (code: string, name: string, mobile: string): Row =>
      desktopRow('ADD_MAST', {
        CO_CODE: '01',
        AC_CODE: code,
        LC_CODE: '01',
        AC_NAME: name,
        AC_MOBILE: mobile,
        AC_GR: 'ALL',
      });
    expectWriteSet(diff, tenantId, {
      added: {
        ADD_MAST: [
          row('010008', 'FIRST', '1'),
          row('010009', "D'SOUZA", '9876543210'),
          row('010010', 'OLD', ''),
        ],
        audit_log: [audit('address')],
      },
    });
  });

  it('adds a party for every row with a mobile and a new name', async () => {
    const list = await app.inject({
      method: 'GET',
      url: '/masters/party-master',
      headers: { cookie: admin },
    });
    const offered: string = list.json().nextCode;
    const next = `${offered.slice(0, 1)}${String(Number(offered.slice(1)) + 1).padStart(5, '0')}`;
    const data = await sheet(
      ['Name', 'Mobile', 'Add1', 'Add2', 'Add3', 'State', 'City', 'Pin'],
      [
        [
          'mehta & sons',
          '9876543210123',
          '1 road',
          '2 lane',
          '3 area',
          'gujarat',
          'surat',
          '395001-22',
        ],
        ['no mobile', '', 'x', '', '', '', '', ''],
        ['Mehta & Sons', '1', 'again', '', '', '', '', ''],
        ['second', '2', '', '', '', '', '', ''],
      ],
    );
    const diff = await writtenBy(owner, tenantId, async () => {
      const response = await send(admin, 'party', { data });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toEqual({ added: 2 });
    });
    const blank = Object.fromEntries(
      (
        'AC_SHORT AC_PERSON AC_DISTRICT AC_AREA AC_PHONE AC_PHONE2 AC_MOBILE2 AC_EMAIL AC_GSTNO AC_PANNO AC_REF_CODE ' +
        'BANK_NAME BANK_AREA BANK_AC_NO BANK_RTGS_NO BANK_DETL AC_TYPE VISIT_TRAN AC_REF_NAME AC_ADHAR_NO ' +
        'AC_ADD1 AC_ADD2 AC_ADD3 AC_STATE AC_CITY AC_PIN'
      )
        .split(' ')
        .map((column) => [column, '']),
    );
    const row = (extra: Row): Row =>
      desktopRow('AC_MAST', {
        ...blank,
        CO_CODE: '01',
        LC_CODE: '01',
        AC_MAIN_GR: '2',
        AC_GR: '20',
        AC_COUNTRY: 'INDIA',
        AC_GST_TYPE: 'L',
        AC_KHATA_NO: offered,
        AC_CR_DAYS: 0,
        AC_INT_PRC: 0,
        DPC_PRC: 0,
        DATA_TRFR: 'N',
        MAIN_USER: 'xladmin',
        APP_TRFR: 'N',
        LAST_VISIT: null, // named NULL in the INSERT
        // The web's own columns (editions the shop does not have).
        AC_PARSON: null,
        LCS_NO: '',
        TRN_DATE: null,
        CUST_ID_DATE: null,
        AC_WITH_MEMB_COM: 'N',
        AC_SHARE_HOLDER_COM: 'N',
        ...extra,
      });
    expectWriteSet(diff, tenantId, {
      added: {
        AC_MAST: [
          row({
            AC_CODE: offered,
            AC_NAME: 'MEHTA & SONS',
            AC_MOBILE: '987654321012',
            AC_ADD1: '1 ROAD',
            AC_ADD2: '2 LANE',
            AC_ADD3: '3 AREA',
            AC_STATE: 'GUJARAT',
            AC_CITY: 'SURAT',
            AC_PIN: '395001-2',
          }),
          row({ AC_CODE: next, AC_NAME: 'SECOND', AC_MOBILE: '2' }),
        ],
        audit_log: [audit('party')],
      },
    });
  });

  it('adds products and item groups, no items, and passes over a number in use', async () => {
    await exec(`DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1`);
    await exec(
      `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES ($1,'01','02','Ring')`,
    );
    const data = await sheet(
      ['Product', 'Group'],
      [
        ['ring', 'xpayal'],
        ['chain', 'XPA two'],
        ['', 'xq'],
        ['bangle', ''],
      ],
    );
    const diff = await writtenBy(owner, tenantId, async () => {
      const response = await send(admin, 'item', { data });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toEqual({ products: 2, groups: 2 });
    });
    const product = (code: string, name: string) =>
      desktopRow('PRODUCT_MAST', {
        CO_CODE: '01',
        PR_CODE: code,
        PR_NAME: name,
        MAIN_USER: 'ABC',
        DATA_TRFR: 'N',
      });
    const zero = Object.fromEntries(
      (
        'GR_TOUCH GR_PURC_TOUCH MELTING_PRC GR_RATE WEST_PRC TAX_PRC AVG_TOUCH AVG_FINE AVG_NWT DAY_OP_PCS DAY_OP_WT ' +
        'DAY_CL_PCS DAY_CL_WT OP_TOUCH OP_FINE'
      )
        .split(' ')
        .map((column) => [column, 0]),
    );
    const group = (code: string) =>
      desktopRow('GROUP_MAST', {
        ...zero,
        CO_CODE: '01',
        GR_CODE: code,
        GR_NAME: `${code} Silver Item`,
        GR_TYPE: 'S',
        TRAD_TYPE: 'SL',
        // B406: 00004 and 00009 of a company made on the web; the numbers themselves are not in its chart.
        SALE_AC: 'SLVSALE',
        PURC_AC: 'SLVPURC',
        HSN_CODE: '7113',
        MAIN_USER: 'ABC',
        RATE_DISPLAY: 'N',
        DATA_TRFR: 'N',
      });
    expectWriteSet(diff, tenantId, {
      added: {
        PRODUCT_MAST: [product('01', 'CHAIN'), product('03', 'BANGLE')],
        GROUP_MAST: [group('XPA'), group('XQ')],
        audit_log: [audit('item')],
      },
    });
  });

  it('imports once when the same command comes twice', async () => {
    const data = await sheet(['Name', 'Mobile'], [['TWICE SENT', '5']]);
    const diff = await writtenBy(owner, tenantId, async () => {
      for (const replayed of [undefined, 'true']) {
        const response = await send(admin, 'address', { data }, 'excel-import-once');
        expect(response.statusCode, response.body).toBe(200);
        expect(response.headers['idempotency-replayed']).toBe(replayed);
      }
    });
    expect(diff.added.ADD_MAST).toHaveLength(1);
  });

  it('writes nothing for a refused file, a full number range or a user without the screen', async () => {
    const many = Array.from({ length: 100 }, (_, i) => [`PRODUCT ${i}`, 'NEW']);
    const diff = await writtenBy(owner, tenantId, async () => {
      for (const master of ['address', 'party', 'item']) {
        const text = await send(admin, master, { data: Buffer.from('a,b').toString('base64') });
        expect(text.statusCode).toBe(400);
        expect(text.json().message).toContain('is not an Excel file');
        const none = await send(admin, master, {});
        expect([none.statusCode, none.json().message]).toEqual([400, 'Choose the Excel file.']);
        const denied = await send(clerk, master, { data: await sheet(['a', 'b'], [['a', 'b']]) });
        expect(denied.statusCode).toBe(403);
      }
      const narrow = await send(admin, 'item', { data: await sheet(['Product'], [['ONE']]) });
      expect([narrow.statusCode, narrow.json().message]).toEqual([
        400,
        'The first sheet of the Excel file needs two columns: the product and the item group.',
      ]);
      const full = await send(admin, 'item', { data: await sheet(['Product', 'Group'], many) });
      expect([full.statusCode, full.json().message]).toEqual([
        400,
        'The product numbers 01 to 99 are used up; nothing was imported.',
      ]);
    });
    expect(Object.keys(diff.added)).toEqual(['audit_log']);
    expect(diff.removed).toEqual({});
  });
});
