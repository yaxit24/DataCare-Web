import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-V1 over HTTP, on a company created by web provisioning (seedCompany):
 *
 *   B09  a multi-line Cash/Bank voucher is edited as the desktop edits it: TR_CASH opens the voucher into the grid
 *        (DISPLAY_DATA, TR_CASH.cs:2742-2834), and Save in edit mode deletes the write set and writes it again from
 *        the grid (TR_CASH.cs:2995-3069, delete of the old rows :3217-3223). The expected values here are therefore
 *        the write set of a fresh save of the same grid, not the web's own output.
 *   G20  the bank grid's Chq No, Clearing Dt, Charges, Kasar and Remark cells (TR_CASH.cs:1756-1771) and the Chq Ac
 *        Name / Bank Name boxes (:3699-3736) come back per row when the voucher is reopened.
 *   G21  ChqPrint<book>.RPT prints one cheque per CASH_DATA row of the saved voucher: payee CHQ_PRINT_NAME, amount
 *        REC_AMT, date VCH_DATE (extraction_output/rpt_xml/ChqPrint010.xml formulas @AcName, @ChqAmt, @DateDtMonth).
 *   U11  the print carries the copy label the MS_PRINT dialog chose: CUSTOMER COPY or ACCOUNT COPY
 *        (TR_CASH.cs:3283-3300).
 *
 * The remarks are in capitals: the form holds no other text (TR_CASH_KeyPress, TR_CASH.cs:2862-2875), and the writer holds
 * any other text that way (U211, cashBankTypedText.routes.db.test.ts).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-multi-edit-db';
const PASSWORD = 'Cash-Bank-Multi-Edit!2026';
const SECRET = 'cash-bank-multi-edit-test-signing-secret-over-thirty-two-chars';
const LOGIN = 'cashier';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const CLEARING = `${startYear}-06-20`;
const BANK = 'BANK2';
const CHARGES_AC = 'BCHG';

(enabled ? describe : describe.skip)('WP-V1 cash and bank grid vouchers through HTTP', () => {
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
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const request = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });

  // Every row of the voucher's write set, with the columns that identify the voucher removed, so a voucher edited in
  // place and the same grid saved afresh compare equal.
  const writeSet = async (book: string, vchNo: string) => {
    const cash = await query<Array<Record<string, unknown>>>(
      `SELECT "SR_NO"::int sr,"AC_CODE" ac,"AC_NAME" name,"REC_AMT"::float rec,"KASAR_AMT"::float kasar,
              "BANK_CHARGES"::float charges,"IT_DESC" remark,"CHQ_NO" chq,"CHQ_PRINT_NAME" cpn,"BANK_NAME" bank,
              "VCH_DATE"::text vd,"CLR_DATE"::text cd,"INOUT_TYPE" io,"BOOK_NAME" bn,"VCH_TYPE" vt,"REC_AC_CODE" rac,
              "EMP_CODE" emp
         FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      book,
      vchNo,
    );
    const ledger = await query<Array<Record<string, unknown>>>(
      `SELECT trim(substring("LEDR_KEY" from 22)) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
              "PARTY_AC_CODE" party,"IT_DESC" remark,"CHQ_NO" chq,"VCH_DATE"::text vd,"CLR_DATE"::text cd
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      tenantId,
      book,
      vchNo,
    );
    const dayBook = await query<Array<Record<string, unknown>>>(
      `SELECT regexp_replace(substring("LEDR_KEY" from 22),'\\s+','','g') k,"AC_CODE" ac,"DR_AMT"::float dr,
              "CR_AMT"::float cr,"VCH_DATE"::text vd
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
      tenantId,
      book,
      vchNo,
    );
    return { cash, ledger, dayBook };
  };
  // Everything the whole tenant holds in the tables a TR_CASH save touches, row_id removed.
  const tenantRows = async () => {
    const out: Record<string, string[]> = {};
    for (const table of [
      'CASH_DATA',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TEMP_BOOK_DATA',
      'REMARK_DATA',
      'DELETE_DATA',
      'CARD_DATA',
      'UPI_DATA',
    ]) {
      const rows = await query<Array<{ r: string }>>(
        `SELECT (to_jsonb(t) - 'row_id')::text r FROM "${table}" t WHERE tenant_id=$1 ORDER BY 1`,
        tenantId,
      );
      out[table] = rows.map((row) => row.r);
    }
    return out;
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    for (const [code, name] of [
      ['CUST01', 'First Customer'],
      ['CUST02', 'Second Customer'],
      ['CUST03', 'Third Customer'],
      [BANK, 'Sample Bank'],
      [CHARGES_AC, 'Bank Charges'],
    ])
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'10')`,
        tenantId,
        code,
        name,
      );
    // The bank layout's Charges column posts against BOOK_DETL slot 3 (Ac_Ledr.cs:597).
    for (const book of ['RCT', 'PAY'])
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE")
         VALUES ($1,'01','01',$2,3,$3)`,
        tenantId,
        book,
        CHARGES_AC,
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
    ]) {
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

  const bankLines = [
    {
      partyAc: 'CUST01',
      partyName: 'First Customer',
      amount: 1000,
      kasar: 10,
      bankCharges: 5,
      chqNo: '100001',
      clrDate: CLEARING,
      itDesc: 'FIRST LINE',
      chqPrintName: 'FIRST CUSTOMER LTD',
      bankName: 'HDFC',
    },
    {
      partyAc: 'CUST02',
      partyName: 'Second Customer',
      amount: 2500.5,
      kasar: 0,
      bankCharges: 0,
      chqNo: '100002',
      clrDate: DAY,
      itDesc: 'SECOND LINE',
      chqPrintName: 'SECOND CUSTOMER',
      bankName: 'ICICI',
    },
  ];
  const bankHeader = { coBook: 'PAY', vchDate: DAY, mode: 'bank', bankAc: BANK };

  it('G20: the per-row bank cells come back when the voucher is reopened', async () => {
    const saved = await request('POST', '/payments/multi', { ...bankHeader, lines: bankLines });
    expect(saved.statusCode, saved.body).toBe(201);
    expect(saved.json()).toMatchObject({ vchNo: 1, total: 3500.5 });
    const read = await request('GET', '/payments/00001?coBook=PAY');
    expect(read.statusCode, read.body).toBe(200);
    const body = read.json();
    // A bank voucher whose rows carry cheque numbers reopens in the cheque mode (readCash).
    expect(body.mode).toBe('cheque');
    expect(body.bankAc).toBe(BANK);
    expect(body.lines).toEqual([
      {
        partyAc: 'CUST01',
        partyName: 'First Customer',
        amount: 1000,
        kasar: 10,
        itDesc: 'FIRST LINE',
        bankCharges: 5,
        clrDate: CLEARING,
        chqNo: '100001',
        chqPrintName: 'FIRST CUSTOMER LTD',
        bankName: 'HDFC',
      },
      {
        partyAc: 'CUST02',
        partyName: 'Second Customer',
        amount: 2500.5,
        kasar: 0,
        itDesc: 'SECOND LINE',
        chqNo: '100002',
        chqPrintName: 'SECOND CUSTOMER',
        bankName: 'ICICI',
      },
    ]);
  });

  it('B09: PUT /payments/multi/:vchNo saved unchanged from the reopened grid changes no row', async () => {
    const read = (await request('GET', '/payments/00001?coBook=PAY')).json();
    const before = await tenantRows();
    const put = await request('PUT', '/payments/multi/00001', {
      ...bankHeader,
      mode: read.mode,
      bankAc: read.bankAc,
      chqNo: read.chqNo,
      lines: read.lines,
    });
    expect(put.statusCode, put.body).toBe(200);
    expect(put.json()).toMatchObject({ vchNo: 1, total: 3500.5 });
    expect(await tenantRows()).toEqual(before);
  });

  it('B09: an edited grid is the write set of the same grid saved afresh; nothing else moves', async () => {
    // A sentinel voucher in the same book that the edit must not touch.
    const sentinel = await request('POST', '/payments/multi', {
      ...bankHeader,
      lines: [{ partyAc: 'CUST03', amount: 77, chqNo: '555' }],
    });
    expect(sentinel.statusCode, sentinel.body).toBe(201);
    expect(sentinel.json()).toMatchObject({ vchNo: 2 });
    const sentinelBefore = await writeSet('PAY', '00002');
    const hiddenBefore = await query<Array<{ hd: string; t: string }>>(
      `SELECT DISTINCT "HD_VCH_NO" hd,"VCH_TIME"::text t FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001'`,
      tenantId,
    );

    // Edit: change line 1 (amount, cheque, charges, remark), drop line 2, add a new third party.
    const edited = [
      { ...bankLines[0]!, amount: 1200, bankCharges: 7.5, chqNo: '100009', itDesc: 'CHANGED' },
      {
        partyAc: 'CUST03',
        partyName: 'Third Customer',
        amount: 300,
        kasar: 2,
        bankCharges: 0,
        chqNo: '100010',
        clrDate: CLEARING,
        itDesc: 'ADDED',
        chqPrintName: 'THIRD',
        bankName: 'SBI',
      },
    ];
    const put = await request('PUT', '/payments/multi/00001', { ...bankHeader, lines: edited });
    expect(put.statusCode, put.body).toBe(200);
    expect(put.json()).toMatchObject({ vchNo: 1, total: 1500 });

    // The same grid saved as a new voucher: desktop Save in add mode writes the grid it is given.
    const fresh = await request('POST', '/payments/multi', { ...bankHeader, lines: edited });
    expect(fresh.statusCode, fresh.body).toBe(201);
    const freshNo = String(fresh.json().vchNo).padStart(5, '0');
    const editedSet = await writeSet('PAY', '00001');
    expect(editedSet).toEqual(await writeSet('PAY', freshNo));
    // The values the grid carries are what is stored, row by row.
    expect(
      editedSet.cash.map((r) => [r.sr, r.ac, r.rec, r.kasar, r.charges, r.chq, r.cd, r.remark]),
    ).toEqual([
      [1, 'CUST01', 1200, 10, 7.5, '100009', CLEARING, 'CHANGED'],
      [2, 'CUST03', 300, 2, 0, '100010', CLEARING, 'ADDED'],
    ]);
    expect(editedSet.ledger.length).toBeGreaterThan(0);
    // The edited voucher keeps its identity: number, hidden number and time.
    const hiddenAfter = await query<Array<{ hd: string; t: string }>>(
      `SELECT DISTINCT "HD_VCH_NO" hd,"VCH_TIME"::text t FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001'`,
      tenantId,
    );
    expect(hiddenAfter).toEqual(hiddenBefore);
    const temp = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      tenantId,
      hiddenBefore[0]!.hd,
    );
    expect(temp).toEqual([{ n: 1 }]);
    expect(await writeSet('PAY', '00002')).toEqual(sentinelBefore);
    const log = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1`,
      tenantId,
    );
    expect(
      log,
      'an edit writes no DELETE_DATA row (TR_CASH.cs:3217-3223 deletes only on Delete)',
    ).toEqual([{ n: 0 }]);
  });

  it('B09: a refused edit writes nothing', async () => {
    const before = await tenantRows();
    // A figure without an account is a row not finished. (A grid with nothing in it removes the voucher: CPY-067.)
    const unfinished = [{ partyAc: '', amount: 5 }];
    const none = await request('PUT', '/payments/multi/00001', {
      ...bankHeader,
      lines: unfinished,
    });
    expect(none.statusCode).toBe(400);
    const missing = await request('PUT', '/payments/multi/00099', {
      ...bankHeader,
      lines: bankLines,
    });
    expect(missing.statusCode).toBeGreaterThanOrEqual(400);
    expect(missing.statusCode).toBeLessThan(500);
    expect(await tenantRows()).toEqual(before);
  });

  it('B09: a receipt grid is edited the same way, and a one-line voucher can grow into a grid', async () => {
    const single = await request('POST', '/receipts', {
      coBook: 'RCT',
      vchDate: DAY,
      partyAc: 'CUST01',
      amount: 400,
      mode: 'cash',
    });
    expect(single.statusCode, single.body).toBe(201);
    const put = await request('PUT', '/receipts/multi/00001', {
      coBook: 'RCT',
      vchDate: DAY,
      mode: 'cash',
      lines: [
        { partyAc: 'CUST01', amount: 400 },
        { partyAc: 'CUST02', amount: 100, kasar: 1, itDesc: 'GROWN' },
      ],
    });
    expect(put.statusCode, put.body).toBe(200);
    const rows = await query<Array<Record<string, unknown>>>(
      `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float rec,"KASAR_AMT"::float kasar,"IT_DESC" remark
         FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT' ORDER BY "SR_NO"`,
      tenantId,
    );
    expect(rows).toEqual([
      { sr: 1, ac: 'CUST01', rec: 400, kasar: 0, remark: '' },
      { sr: 2, ac: 'CUST02', rec: 100, kasar: 1, remark: 'GROWN' },
    ]);
    const legs = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT'`,
      tenantId,
    );
    // Two lines: 01/02 for each, 03/04 for the second line's kasar.
    expect(legs).toEqual([{ n: 6 }]);
  });

  it('B367: a one-line cash voucher moved to another date keeps its first CLR_DATE (TR_CASH.cs:2821, :3026-3029)', async () => {
    const body = { coBook: 'RCT', partyAc: 'CUST01', amount: 400, mode: 'cash' };
    const made = await request('POST', '/receipts', { ...body, vchDate: DAY });
    expect(made.statusCode, made.body).toBe(201);
    const no = String(made.json().vchNo).padStart(5, '0');
    const next = new Date(`${DAY}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const moved = next.toISOString().slice(0, 10);
    const put = await request('PUT', `/receipts/${no}`, { ...body, vchDate: moved });
    expect(put.statusCode, put.body).toBe(200);
    const rows = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_DATE"::text v,"CLR_DATE"::text c FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2`,
      tenantId,
      no,
    );
    expect(rows).toEqual([{ v: moved, c: DAY }]);
    const gone = await request('DELETE', `/receipts/${no}`, { coBook: 'RCT' });
    expect(gone.statusCode, gone.body).toBe(200);
  });

  it('B09: deleting the edited grid reverses every row and audits each line', async () => {
    const del = await request('DELETE', '/payments/multi/00001', { coBook: 'PAY' });
    expect(del.statusCode, del.body).toBe(200);
    const left = await query<Array<{ n: number }>>(
      `SELECT (SELECT count(*) FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001')::int
            + (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001')::int
            + (SELECT count(*) FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001')::int n`,
      tenantId,
    );
    expect(left).toEqual([{ n: 0 }]);
    const audit = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001'`,
      tenantId,
    );
    expect(audit).toEqual([{ n: 2 }]);
  });

  describe('prints of a saved voucher', () => {
    let vchNo = '';
    beforeAll(async () => {
      const saved = await request('POST', '/payments/multi', { ...bankHeader, lines: bankLines });
      expect(saved.statusCode, saved.body).toBe(201);
      vchNo = String(saved.json().vchNo).padStart(5, '0');
    });

    it('U11: the voucher print carries the copy the operator chose', async () => {
      const url = (copy?: string) =>
        `/finance/payment-voucher?coBook=PAY&vchNo=${vchNo}&format=html${copy ? `&copy=${copy}` : ''}`;
      const plain = await request('GET', url());
      expect(plain.statusCode, plain.body).toBe(200);
      expect(plain.body).not.toContain('CUSTOMER COPY');
      expect(plain.body).not.toContain('ACCOUNT COPY');
      const customer = await request('GET', url('CUSTOMER COPY'));
      expect(customer.statusCode, customer.body).toBe(200);
      expect(customer.body).toContain('CUSTOMER COPY');
      expect(customer.body).not.toContain('ACCOUNT COPY');
      const account = await request('GET', url('ACCOUNT COPY'));
      expect(account.body).toContain('ACCOUNT COPY');
      const receipt = await request(
        'GET',
        `/finance/receipt-voucher?coBook=RCT&vchNo=00001&format=html&copy=ACCOUNT%20COPY`,
      );
      expect(receipt.statusCode, receipt.body).toBe(200);
      expect(receipt.body).toContain('ACCOUNT COPY');
      const bad = await request('GET', url('DUPLICATE'));
      expect(bad.statusCode).toBe(400);
    });

    it('G21: the saved voucher prints one cheque per row, from the stored cells', async () => {
      const res = await request('GET', `/finance/cheque-print?coBook=PAY&vchNo=${vchNo}`);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      const html = res.body;
      expect(html.match(/class="chq"/g)).toHaveLength(2);
      // @AcName = CHQ_PRINT_NAME, @ChqAmt = REC_AMT, @WordAmt = upper-cased words, @DateDtMonth = VCH_DATE.
      expect(html).toContain('FIRST CUSTOMER LTD');
      expect(html).toContain('SECOND CUSTOMER');
      expect(html).toContain('ONE THOUSAND RUPEES ONLY');
      expect(html).toContain('TWO THOUSAND FIVE HUNDRED RUPEES AND FIFTY PAISE ONLY');
      expect(html).toContain('2,500.50');
      const [y, m, d] = DAY.split('-');
      expect(html).toContain(`${d}${m}${y}`);
      expect(html).toContain('Chq: 100001');
      expect(html).toContain('Chq: 100002');
    });

    it('G21: a missing voucher or number is refused', async () => {
      expect(
        (await request('GET', '/finance/cheque-print?coBook=PAY&vchNo=09999')).statusCode,
      ).toBe(404);
      expect((await request('GET', '/finance/cheque-print?coBook=PAY')).statusCode).toBe(400);
    });

    it('G21: the single-cheque slip of the Cheque Print page still works', async () => {
      const res = await request('GET', '/finance/cheque-print?payee=ABC&amount=10');
      expect(res.statusCode, res.body).toBe(200);
      expect(res.body).toContain('ABC');
    });
  });
  describe('the TR_CASH save tail and the bank books', () => {
    it('B105: every row with a Remark gets a REMARK_DATA row; an edit rewrites them and a delete removes them', async () => {
      const remarks = () =>
        query<Array<Record<string, unknown>>>(
          `SELECT "SR_NO"::int sr,"AC_CODE" ac,"AC_NAME" name,"MAIN_BOOK" mb,"VCH_REMARK" r,"VCH_DATE"::text vd
             FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          tenantId,
          vch,
        );
      const saved = await request('POST', '/receipts/multi', {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        lines: [
          { partyAc: 'CUST01', partyName: 'typed name', amount: 50, itDesc: 'WITH REMARK' },
          { partyAc: 'CUST02', amount: 60 },
          { partyAc: 'CUST03', amount: 70, itDesc: 'THIRD' },
        ],
      });
      expect(saved.statusCode, saved.body).toBe(201);
      const vch = String(saved.json().vchNo).padStart(5, '0');
      // Ac_Tax.cs:684-686: SR_NO from the row, AC_NAME from AC_MAST (not the typed name), MAIN_BOOK of the book.
      expect(await remarks()).toEqual([
        { sr: 1, ac: 'CUST01', name: 'First Customer', mb: 'RECEIPT', r: 'WITH REMARK', vd: DAY },
        { sr: 3, ac: 'CUST03', name: 'Third Customer', mb: 'RECEIPT', r: 'THIRD', vd: DAY },
      ]);
      const put = await request('PUT', `/receipts/multi/${vch}`, {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        lines: [{ partyAc: 'CUST02', amount: 60, itDesc: 'ONLY NOW' }],
      });
      expect(put.statusCode, put.body).toBe(200);
      expect(await remarks()).toEqual([
        { sr: 1, ac: 'CUST02', name: 'Second Customer', mb: 'RECEIPT', r: 'ONLY NOW', vd: DAY },
      ]);
      const del = await request('DELETE', `/receipts/${vch}`, { coBook: 'RCT' });
      expect(del.statusCode, del.body).toBe(200);
      expect(await remarks()).toEqual([]);
    });

    it('G102: RE_TRFR is N on a new voucher and Y when a transferred voucher is edited', async () => {
      const saved = await request('POST', '/receipts', {
        coBook: 'RCT',
        vchDate: DAY,
        partyAc: 'CUST01',
        amount: 10,
        mode: 'cash',
      });
      expect(saved.statusCode, saved.body).toBe(201);
      const vch = String(saved.json().vchNo).padStart(5, '0');
      const flags = () =>
        query<Array<{ d: string; r: string }>>(
          `SELECT "DATA_TRFR" d,"RE_TRFR" r FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2`,
          tenantId,
          vch,
        );
      expect(await flags()).toEqual([{ d: 'N', r: 'N' }]);
      const edit = () =>
        request('PUT', `/receipts/${vch}`, {
          coBook: 'RCT',
          vchDate: DAY,
          partyAc: 'CUST01',
          amount: 11,
          mode: 'cash',
        });
      expect((await edit()).statusCode).toBe(200);
      expect(await flags(), 'an edit of a voucher never transferred').toEqual([{ d: 'N', r: 'N' }]);
      // The data-transfer utility marks the voucher sent (TR_CASH.cs:2767 reads DATA_TRFR on reopen).
      await exec(
        `UPDATE "CASH_DATA" SET "DATA_TRFR"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2`,
        tenantId,
        vch,
      );
      expect((await edit()).statusCode).toBe(200);
      expect(await flags()).toEqual([{ d: 'N', r: 'Y' }]);
      // Still transferred-and-changed on the next save (RE_TRFR 'Y' also counts, :2768-2771).
      const grid = await request('PUT', `/receipts/multi/${vch}`, {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        lines: [{ partyAc: 'CUST01', amount: 12 }],
      });
      expect(grid.statusCode, grid.body).toBe(200);
      expect(await flags()).toEqual([{ d: 'N', r: 'Y' }]);
    });

    it('B106: a BANK REC book settles to its slot 1 whatever bank the screen sends', async () => {
      const books = await query<Array<{ b: string; m: string; t: string; s1: string }>>(
        `SELECT d."CO_BOOK" b, d."MAIN_BOOK" m, d."BOOK_TBL_NAME" t,
                (SELECT "AC_CODE" FROM "BOOK_DETL" x WHERE x.tenant_id=d.tenant_id AND x."CO_BOOK"=d."CO_BOOK" AND x."SR_NO"=1) s1
           FROM "BOOK_DATA" d WHERE tenant_id=$1 AND "MAIN_BOOK" IN ('BANK REC','BANK PAY') ORDER BY 1`,
        tenantId,
      );
      expect(books).toEqual([
        { b: 'BKP', m: 'BANK PAY', t: 'CASH_DATA', s1: 'BANK' },
        { b: 'BKR', m: 'BANK REC', t: 'CASH_DATA', s1: 'BANK' },
      ]);
      const saved = await request('POST', '/receipts', {
        coBook: 'BKR',
        vchDate: DAY,
        partyAc: 'CUST01',
        amount: 900,
        mode: 'bank',
        bankAc: BANK,
      });
      expect(saved.statusCode, saved.body).toBe(201);
      const vch = String(saved.json().vchNo).padStart(5, '0');
      const legs = await query<Array<{ k: string; ac: string; dr: number; cr: number }>>(
        `SELECT right("LEDR_KEY",2) k,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='BKR' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
        tenantId,
        vch,
      );
      // Bank_Ledr 01 party CR / 02 bank DR against BOOK_DETL slot 1 (Ac_Ledr.cs:585-593), not the picked BANK2.
      expect(legs).toEqual([
        { k: '01', ac: 'CUST01', dr: 0, cr: 900 },
        { k: '02', ac: 'BANK', dr: 900, cr: 0 },
      ]);
      const [row] = await query<Array<{ rac: string | null }>>(
        `SELECT "REC_AC_CODE" rac FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='BKR' AND "VCH_NO"=$2`,
        tenantId,
        vch,
      );
      expect(row).toEqual({ rac: null });
      const read = (await request('GET', `/receipts/${vch}?coBook=BKR`)).json();
      expect([read.mode, read.bankAc]).toEqual(['bank', 'BANK']);
    });

    it('B107: the F1 list shows every CASH_DATA row with name, address, remark, user, amount and kasar', async () => {
      const saved = await request('POST', '/payments/multi', {
        coBook: 'BKP',
        vchDate: DAY,
        mode: 'bank',
        lines: [
          { partyAc: 'CUST01', amount: 1000, kasar: 5, itDesc: 'ONE' },
          { partyAc: 'CUST02', amount: 500 },
        ],
      });
      expect(saved.statusCode, saved.body).toBe(201);
      const list = await request('GET', '/payments/list?coBook=BKP');
      expect(list.statusCode, list.body).toBe(200);
      const [y, m, d] = DAY.split('-');
      expect(list.json()).toEqual([
        {
          vchNo: '00001',
          vchDate: `${d}/${m}/${y}`,
          partyName: 'First Customer',
          address: '',
          vchDesc: 'ONE',
          user: LOGIN,
          recAmt: 1000,
          kasarAmt: 5,
        },
        {
          vchNo: '00001',
          vchDate: `${d}/${m}/${y}`,
          partyName: 'Second Customer',
          address: '',
          vchDesc: '',
          user: LOGIN,
          recAmt: 500,
          kasarAmt: 0,
        },
      ]);
      expect((await request('GET', '/payments/list')).statusCode).toBe(400);
    });
  });
});
