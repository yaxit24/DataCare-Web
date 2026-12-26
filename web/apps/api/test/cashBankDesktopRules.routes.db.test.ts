import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The Cash and Bank rows of the function ledger that the writer decides, each worked from TR_CASH and the Lite posting
 * source by hand (CRC, CPY, BRC, BPY in docs/parity/functions):
 *
 *   kasar only      TR_CASH.cs:3014 saves a row whose Amount + Kasar <> 0; Cash_Ledr posts legs 03/04 (receipt) and
 *                   07-10's kasar pair (payment) alone (Ac_Ledr.cs:567-585)
 *   company type B  TR_CASH.cs:2928-2932 refuses a NEW voucher only
 *   cash limit      a blank CASH_LIMIT is 0 (Ac_Image.cs:7719) and 0 is no limit (TR_CASH.cs:2913)
 *   row numbers     SR_NO = the grid's own row number (TR_CASH.cs:3034): a blanked row leaves a gap
 *   day book        the cash row is A.AC_CODE,B.AC_CODE: the party, then the cash account (Ac_Rojmel.cs:181, :187)
 *   copies          one print per ticked MS_PRINT box with its caption (TR_CASH.cs:3330-3348)
 *
 * Synthetic parties and amounts.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-desktop-rules';
const SECRET = 'cash-desktop-rules-secret-at-least-32-bytes';
const LOGIN = 'cashier';
const PASSWORD = 'Cash-Desktop-Rules-9!';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-04-15`;
const TYPE_B = 'You Cant Save This Voucher Becouse This Company Type is B......';

(enabled ? describe : describe.skip)('Cash and Bank vouchers follow TR_CASH', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T = Record<string, any>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T[]>;
  const wipe = async () => {
    const rows = await query<{ table_name: string }>(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await exec(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const request = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const save = async (url: string, payload: Record<string, unknown>) => {
    const response = await request('POST', url, { vchDate: DAY, ...payload });
    expect(response.statusCode, response.body).toBe(201);
    return String(response.json().vchNo).padStart(5, '0');
  };
  const refused = async (method: 'POST' | 'PUT', url: string, payload: Record<string, unknown>) => {
    const before = await counts();
    const response = await request(method, url, { vchDate: DAY, ...payload });
    expect(response.statusCode, response.body).toBe(400);
    expect(await counts(), 'a refusal writes nothing').toEqual(before);
    return String(response.json().message);
  };
  const counts = () =>
    query(
      `SELECT (SELECT count(*)::int FROM "CASH_DATA" WHERE tenant_id=$1) cash,
              (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1) legs,
              (SELECT count(*)::int FROM "ROJ_MEL_DATA" WHERE tenant_id=$1) AS day_rows`,
      tenantId,
    );
  /** [row and leg number, account, contra, Dr, Cr]. */
  const legs = async (book: string, vchNo: string) =>
    (
      await query(
        `SELECT btrim(substring("LEDR_KEY" from 22)) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr
           FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
        tenantId,
        book,
        vchNo,
      )
    ).map((r) => [r.k, r.ac, r.ld, r.dr, r.cr]);
  const dayBook = async (book: string, vchNo: string) =>
    (
      await query(
        `SELECT regexp_replace(substring("LEDR_KEY" from 22),'\\s+','','g') k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,
                "CR_AMT"::float cr FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
        tenantId,
        book,
        vchNo,
      )
    ).map((r) => [r.k, r.ac, r.ld, r.dr, r.cr]);
  const cashRows = async (book: string, vchNo: string) =>
    (
      await query(
        `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float amt,"KASAR_AMT"::float kasar FROM "CASH_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        tenantId,
        book,
        vchNo,
      )
    ).map((r) => [r.sr, r.ac, r.amt, r.kasar]);
  const setting = (value: number | null) =>
    exec(`UPDATE "CO_SET" SET "CASH_LIMIT"=$2 WHERE tenant_id=$1`, tenantId, value);
  const companyType = (value: string | null) =>
    exec(`UPDATE "CO_MAST" SET "CO_TYPE"=$2 WHERE tenant_id=$1`, tenantId, value);

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    for (const [code, name] of [
      ['CUST01', 'FIRST CUSTOMER'],
      ['CUST02', 'SECOND CUSTOMER'],
      ['CUST03', 'THIRD CUSTOMER'],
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
    for (const subMenu of [
      'Cash Received',
      'Cash Payment',
      'Bank Received',
      'Bank Payment',
      'Multi-Party Receipt',
    ])
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Transaction',$3,'Y','Y','Y','Y')`,
        tenantId,
        LOGIN,
        subMenu,
      );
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

  describe('a voucher with only Kasar from the one-party form', () => {
    it('CRC-067: the receipt posts the kasar pair alone, reopens and can be edited', async () => {
      const vch = await save('/receipts', {
        coBook: 'RCT',
        partyAc: 'CUST01',
        amount: 0,
        kasar: 75.5,
        mode: 'cash',
      });
      expect(await cashRows('RCT', vch)).toEqual([[1, 'CUST01', 0, 75.5]]);
      // Ac_Ledr.cs:571-574: 03 party Cr KASAR_AMT, 04 kasar Dr KASAR_AMT; no 01/02 as REC_AMT is 0.
      expect(await legs('RCT', vch)).toEqual([
        ['103', 'CUST01', 'KASAR', 0, 75.5],
        ['104', 'KASAR', 'CUST01', 75.5, 0],
      ]);
      expect(await dayBook('RCT', vch)).toEqual([
        ['021', 'CUST01', 'KASAR', 0, 75.5],
        ['031', 'KASAR', 'CUST01', 75.5, 0],
      ]);
      const read = (await request('GET', `/receipts/${vch}?coBook=RCT`)).json();
      expect([read.amount, read.kasar]).toEqual([0, 75.5]);
      const edit = await request('PUT', `/receipts/${vch}`, {
        coBook: 'RCT',
        vchDate: DAY,
        partyAc: 'CUST01',
        amount: 0,
        kasar: 80,
        mode: 'cash',
      });
      expect(edit.statusCode, edit.body).toBe(200);
      expect(await legs('RCT', vch)).toEqual([
        ['103', 'CUST01', 'KASAR', 0, 80],
        ['104', 'KASAR', 'CUST01', 80, 0],
      ]);
      const print = await request(
        'GET',
        `/finance/receipt-voucher?coBook=RCT&vchNo=${vch}&format=html`,
      );
      expect(print.statusCode, print.body).toBe(200);
      const removed = await request('DELETE', `/receipts/${vch}`, { coBook: 'RCT' });
      expect(removed.statusCode, removed.body).toBe(200);
      expect(await legs('RCT', vch)).toEqual([]);
    });

    it('BPY-074: the bank payment does the same on its own side', async () => {
      const vch = await save('/payments', {
        coBook: 'BKP',
        partyAc: 'CUST01',
        amount: 0,
        kasar: 12,
        mode: 'bank',
      });
      // Bank_Ledr's kasar pair of a payment: party Dr, kasar Cr (Ac_Ledr.cs:603-606).
      expect((await legs('BKP', vch)).map((l) => l.slice(1))).toEqual([
        ['CUST01', 'KASAR', 12, 0],
        ['KASAR', 'CUST01', 0, 12],
      ]);
    });

    it('nothing at all, figures that cancel out, and a card or UPI receipt without an Amount stay refused', async () => {
      const at = { coBook: 'RCT', partyAc: 'CUST01', mode: 'cash' };
      expect(await refused('POST', '/receipts', { ...at, amount: 0 })).toBe(
        'amount must be positive',
      );
      // BtnSave_Click writes the voucher only when the Amount and Kasar totals do not add up to 0 (TR_CASH.cs:2990).
      expect(await refused('POST', '/receipts', { ...at, amount: -10, kasar: 10 })).toBe(
        'amount must be positive',
      );
      await refused('POST', '/receipts/multi', {
        coBook: 'RCT',
        mode: 'cash',
        lines: [
          { partyAc: 'CUST01', amount: 50 },
          { partyAc: 'CUST02', amount: -50 },
        ],
      });
      for (const mode of ['card', 'upi'])
        expect(
          await refused('POST', '/receipts', { ...at, mode, bankAc: 'BANK', amount: 0, kasar: 10 }),
        ).toBe('amount must be positive');
    });
  });

  describe('negative figures are saved and posted as typed (TR_CASH.cs:3014, :3041-3043)', () => {
    it('CRC-068: a cash receipt posts a negative Amount and a negative Kasar in both of their legs', async () => {
      const vch = await save('/receipts', {
        coBook: 'RCT',
        partyAc: 'CUST01',
        amount: -5,
        kasar: 12,
        mode: 'cash',
      });
      expect(await cashRows('RCT', vch)).toEqual([[1, 'CUST01', -5, 12]]);
      expect(await legs('RCT', vch)).toEqual([
        ['101', 'CUST01', 'CASH', 0, -5],
        ['102', 'CASH', 'CUST01', -5, 0],
        ['103', 'CUST01', 'KASAR', 0, 12],
        ['104', 'KASAR', 'CUST01', 12, 0],
      ]);
      const edit = await request('PUT', `/receipts/${vch}`, {
        coBook: 'RCT',
        vchDate: DAY,
        partyAc: 'CUST01',
        amount: 100,
        kasar: -5,
        mode: 'cash',
      });
      expect(edit.statusCode, edit.body).toBe(200);
      expect((await legs('RCT', vch)).slice(2)).toEqual([
        ['103', 'CUST01', 'KASAR', 0, -5],
        ['104', 'KASAR', 'CUST01', -5, 0],
      ]);
    });

    it('CPY-065: rows of a payment grid whose Kasar cancels out still post their own pairs', async () => {
      const vch = await save('/payments/multi', {
        coBook: 'PAY',
        mode: 'cash',
        lines: [
          { partyAc: 'CUST01', amount: 100, kasar: 5 },
          { partyAc: 'CUST02', amount: -40, kasar: -5 },
        ],
      });
      expect(await cashRows('PAY', vch)).toEqual([
        [1, 'CUST01', 100, 5],
        [2, 'CUST02', -40, -5],
      ]);
      expect((await legs('PAY', vch)).map((l) => [l[0], l[3], l[4]])).toEqual([
        ['105', 100, 0],
        ['106', 0, 100],
        ['107', 5, 0],
        ['108', 0, 5],
        ['205', -40, 0],
        ['206', 0, -40],
        ['207', -5, 0],
        ['208', 0, -5],
      ]);
    });

    it('BPY-075, BPY-076, BRC-073, BRC-074: the bank books post negative Charges too', async () => {
      const paid = await save('/payments', {
        coBook: 'BKP',
        partyAc: 'CUST01',
        amount: -20,
        kasar: -1,
        bankCharges: -2,
        mode: 'bank',
      });
      expect((await legs('BKP', paid)).map((l) => [l[0], l[3], l[4]])).toEqual([
        ['107', -20, 0],
        ['108', 0, -20],
        ['109', -1, 0],
        ['110', 0, -1],
        ['111', 0, -2],
        ['112', -2, 0],
      ]);
      const got = await save('/receipts/multi', {
        coBook: 'BKR',
        mode: 'bank',
        lines: [
          { partyAc: 'CUST01', amount: 30, bankCharges: 2 },
          { partyAc: 'CUST02', amount: -10, bankCharges: -2 },
        ],
      });
      expect((await legs('BKR', got)).map((l) => [l[0], l[3], l[4]])).toEqual([
        ['101', 0, 30],
        ['102', 30, 0],
        ['105', 0, 2],
        ['106', 2, 0],
        ['201', 0, -10],
        ['202', -10, 0],
        ['205', 0, -2],
        ['206', -2, 0],
      ]);
      // Ac_Rojmel.cs:199: the bank row of a receipt is REC_AMT - BANK_CHARGES, -10 - -2.
      expect((await dayBook('BKR', got)).find((r) => r[0] === '022')?.slice(3)).toEqual([-8, 0]);
    });
  });

  it('BPY-066, BRC-064, CPY-056, CRC-058: an employee code that is not in the master is stored as typed', async () => {
    for (const [url, coBook, mode] of [
      ['/receipts', 'RCT', 'cash'],
      ['/payments', 'PAY', 'cash'],
      ['/receipts', 'BKR', 'bank'],
      ['/payments', 'BKP', 'bank'],
    ] as const) {
      // TR_CASH.cs:3050 `EMP_CODE = tEmpCode.Text`, a box of three letters.
      const vch = await save(url, { coBook, mode, partyAc: 'CUST01', amount: 10, empCode: 'Z99' });
      const read = (await request('GET', `${url}/${vch}?coBook=${coBook}`)).json();
      expect(read.empCode, coBook).toBe('Z99');
    }
  });

  it('Q12: a company of type B cannot save a new voucher in any of the four menus, but can edit and delete', async () => {
    const old = await save('/receipts', {
      coBook: 'RCT',
      partyAc: 'CUST02',
      amount: 40,
      mode: 'cash',
    });
    const oldGrid = await save('/payments/multi', {
      coBook: 'PAY',
      mode: 'cash',
      lines: [{ partyAc: 'CUST02', amount: 40 }],
    });
    await companyType('B');
    try {
      for (const [url, coBook, mode] of [
        ['/receipts', 'RCT', 'cash'],
        ['/payments', 'PAY', 'cash'],
        ['/receipts', 'BKR', 'bank'],
        ['/payments', 'BKP', 'bank'],
      ] as const) {
        expect(
          await refused('POST', url, { coBook, mode, partyAc: 'CUST02', amount: 10 }),
          coBook,
        ).toBe(TYPE_B);
        expect(
          await refused('POST', `${url}/multi`, {
            coBook,
            mode,
            lines: [{ partyAc: 'CUST02', amount: 10 }],
          }),
          `${coBook} grid`,
        ).toBe(TYPE_B);
      }
      const edit = await request('PUT', `/receipts/${old}`, {
        coBook: 'RCT',
        vchDate: DAY,
        partyAc: 'CUST02',
        amount: 41,
        mode: 'cash',
      });
      expect(edit.statusCode, edit.body).toBe(200);
      const grid = await request('PUT', `/payments/multi/${oldGrid}`, {
        coBook: 'PAY',
        vchDate: DAY,
        mode: 'cash',
        lines: [{ partyAc: 'CUST02', amount: 42 }],
      });
      expect(grid.statusCode, grid.body).toBe(200);
      const removed = await request('DELETE', `/receipts/${old}`, { coBook: 'RCT' });
      expect(removed.statusCode, removed.body).toBe(200);
    } finally {
      await companyType(null);
    }
  });

  it('CRC-054: a blank or zero cash limit is no limit; a limit above zero is the ceiling', async () => {
    const receipt = { coBook: 'RCT', partyAc: 'CUST03', mode: 'cash' };
    try {
      await setting(null);
      await save('/receipts', { ...receipt, amount: 250000 });
      await setting(0);
      await save('/receipts', { ...receipt, amount: 1000 });
      await setting(251500);
      // 251,000 received + 501 > 251,500; + 500 is the limit itself and passes (`>`, TR_CASH.cs:2920).
      expect(await refused('POST', '/receipts', { ...receipt, amount: 501 })).toContain(
        'Cash Recieved Limit Amount = 251500 \r\nOld Ledr Value Is 251000 \r\nAnd Total Cash Amount Is 251501 ',
      );
      await save('/receipts', { ...receipt, amount: 500 });
    } finally {
      await setting(0);
    }
  });

  it('CRC-048: rows keep the numbers they had in the grid, in the voucher, its ledger and its remarks', async () => {
    const vch = await save('/receipts/multi', {
      coBook: 'RCT',
      mode: 'cash',
      lines: [
        { srNo: 1, partyAc: 'CUST01', amount: 100, itDesc: 'ONE' },
        { srNo: 3, partyAc: 'CUST02', amount: 300, itDesc: 'THREE' },
      ],
    });
    expect(await cashRows('RCT', vch)).toEqual([
      [1, 'CUST01', 100, 0],
      [3, 'CUST02', 300, 0],
    ]);
    // STR(SR_NO)+'01' / '02' (Ac_Ledr.cs:567-569).
    expect(await legs('RCT', vch)).toEqual([
      ['101', 'CUST01', 'CASH', 0, 100],
      ['102', 'CASH', 'CUST01', 100, 0],
      ['301', 'CUST02', 'CASH', 0, 300],
      ['302', 'CASH', 'CUST02', 300, 0],
    ]);
    // Ac_Rojmel.cs:181: type 01, the party in AC_CODE and the cash account in LD_CODE.
    expect(await dayBook('RCT', vch)).toEqual([
      ['011', 'CUST01', 'CASH', 0, 100],
      ['013', 'CUST02', 'CASH', 0, 300],
    ]);
    const remarks = await query(
      `SELECT "SR_NO"::int sr,"VCH_REMARK" r FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2 ORDER BY 1`,
      tenantId,
      vch,
    );
    expect(remarks).toEqual([
      { sr: 1, r: 'ONE' },
      { sr: 3, r: 'THREE' },
    ]);
    const read = (await request('GET', `/receipts/${vch}?coBook=RCT`)).json();
    expect(read.lines.map((l: any) => l.partyAc)).toEqual(['CUST01', 'CUST02']);
    for (const numbers of [
      [3, 1],
      [2, 2],
      [0, 1],
      [1.5, 2],
      [1, undefined],
    ])
      expect(
        await refused('POST', '/receipts/multi', {
          coBook: 'RCT',
          mode: 'cash',
          lines: numbers.map((srNo) => ({ srNo, partyAc: 'CUST01', amount: 1 })),
        }),
        JSON.stringify(numbers),
      ).toBe('row numbers must be whole numbers from 1, in rising order');
  });

  it('CPY-085: the cash payment day book names the party, then the cash account', async () => {
    const vch = await save('/payments', {
      coBook: 'PAY',
      partyAc: 'CUST01',
      amount: 60,
      mode: 'cash',
    });
    expect(await dayBook('PAY', vch)).toEqual([['041', 'CUST01', 'CASH', 60, 0]]);
  });

  it('CRC-070, CPY-067, BRC-075, BPY-077: an opened voucher saved with nothing in its grid is removed (TR_CASH.cs:2988-2990, :3071 on)', async () => {
    const total = { partyAc: 'CUST01', amount: 40, kasar: 2 };
    const leftOf = async (book: string, vchNo: string) =>
      (
        await query(
          `SELECT (SELECT count(*)::int FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) cash,
                  (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) legs,
                  (SELECT count(*)::int FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) AS day_rows,
                  (SELECT count(*)::int FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3) AS logged`,
          tenantId,
          book,
          vchNo,
        )
      )[0];
    // No rows at all; a row without figures; figures that cancel out in one row; and in two.
    const nothing = [
      [],
      [{ partyAc: 'CUST01', amount: 0 }],
      [{ partyAc: 'CUST01', amount: 5, kasar: -5 }],
      [
        { partyAc: 'CUST01', amount: 5 },
        { partyAc: 'CUST02', amount: -5 },
      ],
    ];
    const menus = [
      ['/receipts/multi', 'RCT', 'cash'],
      ['/payments/multi', 'PAY', 'cash'],
      ['/receipts/multi', 'BKR', 'bank'],
      ['/payments/multi', 'BKP', 'bank'],
    ] as const;
    for (const [i, [url, coBook, mode]] of menus.entries()) {
      const vch = await save(url, { coBook, mode, lines: [total] });
      const logged = (await leftOf(coBook, vch))!.logged;
      const put = (payload: Record<string, unknown>) =>
        request('PUT', `${url}/${vch}`, { coBook, mode, vchDate: DAY, ...payload });

      // Not nothing: a figure whose account is still missing. And the guards of a save and of a delete.
      const unfinished = await put({ lines: [{ partyAc: '', amount: 5 }] });
      expect(unfinished.statusCode, unfinished.body).toBe(400);
      // Nor a request that cannot be read: no list, or a figure that is no number.
      const noNumber = [{ partyAc: 'CUST01', amount: '1,000' }];
      const kasar = [{ partyAc: 'CUST01', amount: 0, kasar: 'x' }];
      for (const lines of [undefined, null, 'none', [null], noNumber, kasar]) {
        const unread = await put({ lines });
        expect(unread.statusCode, `${JSON.stringify(lines)}: ${unread.body}`).toBe(400);
      }
      expect(await leftOf(coBook, vch)).toMatchObject({ cash: 1, logged });
      const outside = await put({ lines: [], vchDate: `${startYear - 1}-04-15` });
      expect(outside.statusCode, outside.body).toBe(400);
      await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, tenantId, DAY);
      const locked = await put({ lines: [] });
      const lockedLater = await put({ lines: [], vchDate: `${startYear}-04-20` });
      await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`, tenantId);
      expect(locked.statusCode, locked.body).toBeGreaterThanOrEqual(400);
      expect(lockedLater.statusCode, lockedLater.body).toBeGreaterThanOrEqual(400);
      await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1`, tenantId);
      const noEmployee = await put({ lines: [] });
      await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=NULL WHERE tenant_id=$1`, tenantId);
      expect(noEmployee.body).toContain('Please Select Employee Code and Try......');
      const stale = await put({ lines: [], expectedVersion: 'not-the-version' });
      expect(stale.statusCode, stale.body).toBeGreaterThanOrEqual(400);
      expect((await cashRows(coBook, vch)).length, 'each refusal keeps the voucher').toBe(1);

      // It needs the edit right, not the delete right.
      await exec(
        `UPDATE "USER_SET" SET "FRM_DELETE"='N' WHERE tenant_id=$1 AND "USER_NAME"=$2`,
        tenantId,
        LOGIN,
      );
      const gone = await put({ lines: nothing[i] });
      await exec(
        `UPDATE "USER_SET" SET "FRM_DELETE"='Y' WHERE tenant_id=$1 AND "USER_NAME"=$2`,
        tenantId,
        LOGIN,
      );
      expect(gone.statusCode, gone.body).toBe(200);
      expect(gone.json()).toMatchObject({ vchNo: Number(vch), emptied: true });
      expect(await leftOf(coBook, vch)).toEqual({
        cash: 0,
        legs: 0,
        day_rows: 0,
        logged: logged + 1,
      });
      // The number is the highest plus one, so it is given again.
      expect(await save(url, { coBook, mode, lines: [total] })).toBe(vch);
    }
  });

  it('CRC-125: a print carries one report per ticked copy, each with the desktop caption', async () => {
    const vch = await save('/receipts', {
      coBook: 'RCT',
      partyAc: 'CUST01',
      amount: 60,
      mode: 'cash',
    });
    const print = async (query: string) => {
      const response = await request(
        'GET',
        `/finance/receipt-voucher?coBook=RCT&vchNo=${vch}&format=html${query}`,
      );
      expect(response.statusCode, response.body).toBe(200);
      return ['ORIGINAL FOR RECIPIENT', 'DUPLICATE FOR SUPPLIER', 'TRIPLICATE FOR TRANSPORTER'].map(
        (caption) => response.body.split(caption).length - 1,
      );
    };
    expect(await print('')).toEqual([0, 0, 0]);
    expect(await print('&copies=O')).toEqual([1, 0, 0]);
    expect(await print('&copies=ODT')).toEqual([1, 1, 1]);
    expect(await print('&copy=T')).toEqual([0, 0, 1]);
    const all = await request(
      'GET',
      `/finance/receipt-voucher?coBook=RCT&vchNo=${vch}&format=html&copies=ODT`,
    );
    expect(all.body.split('class="cbill"')).toHaveLength(4);
    const bad = await request('GET', `/finance/receipt-voucher?coBook=RCT&vchNo=${vch}&copies=OX`);
    expect(bad.statusCode).toBe(400);
  });
});
