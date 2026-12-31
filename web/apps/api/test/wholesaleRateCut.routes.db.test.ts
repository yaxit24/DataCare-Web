import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * X16 over HTTP, on a company created by web provisioning — which now carries the desktop's two TR_WH_SALE
 * books (WHS `WH SALES`, RTC `RATE CUT`, twelve BOOK_DETL slots each).
 *
 * Desktop menus "Wh Sales" and "Rate Cut" open the same form scoped to their own MAIN_BOOK under their own
 * right (MDI_FORM.cs:8038-8118), so the two workflows have separate routes and rights here too.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-rcut-route-db';
const PASSWORD = 'Wholesale-Route!2026';
const SECRET = 'wholesale-route-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('X16 wholesale sale and rate cut through HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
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
  const request = (
    login: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url,
      headers: { cookie: cookies[login] ?? '' },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const login = async (name: string, rights: string[]) => {
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      tenantId,
      name,
      await hashPassword(PASSWORD),
    );
    for (const subMenu of rights)
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Transaction',$3,'Y','Y','Y','Y')`,
        tenantId,
        name,
        subMenu,
      );
  };
  const available = async (tagNo: string): Promise<number> => {
    const [row] = await query<Array<{ bal: number }>>(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END),0)::int AS bal FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "TAG_NO"=$2`,
      tenantId,
      tagNo,
    );
    return Number(row?.bal ?? 0);
  };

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
       VALUES ($1,'01','LR916','L RING 916','G','LR','G'),($1,'01','T999','999 GOLD','G','FN','G')`,
      tenantId,
    );
    // A purchased tag: BAR_DETL plus the '+' stock row that makes it available.
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
         "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
         "ITM_WEST_PRC","ITM_FINE","TBL_CODE","KR_NAME","PR_CODE","EMP_ISU")
       VALUES ($1,'01','01',$2,'PR','00001',1,$3::date,'PURCHASE','I','LRG00001',100312000009,'LR916',1,12.3,12.3,
               92,5,11.931,'001','KJ','LR','N')`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',2,1,$3::date,'LR916','LRG00001',100312000009,'P','+',1,1,12.3,12.3)`,
      tenantId,
      YEAR,
      DAY,
    );
    await login('wholesaler', ['Wh Sales']);
    await login('ratecutter', ['Rate Cut']);
    await login('quoter', ['Wh Quotation']);
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const name of ['wholesaler', 'ratecutter', 'quoter']) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[name] = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const sale = {
    coBook: 'WHS',
    vchDate: DAY,
    acCode: 'WHCUST',
    acName: 'Wholesale Customer',
    itType: 'G',
    lines: [{ tagNo: 'LRG00001' }],
    receivedLines: [{ itCode: 'T999', grossWt: 10, netWt: 10, touch: 100 }],
    fineRate: 6400,
    settleCrFine: 1.931,
    pay: { cash: 12000 },
    // Must be ignored at the HTTP boundary; hidden identity is allocated from TEMP_BOOK_DATA.
    hdVchNo: '99999',
  };

  it('posts a wholesale sale that moves the tag out, cuts the balance fine into money, and reopens it', async () => {
    const created = await request('wholesaler', 'POST', '/wholesale-sales', sale);
    expect(created.statusCode, created.body).toBe(201);
    // 11.931 issued − 10.000 received leaves 1.931 fine; the operator cuts it at 6400 = 12358.4 → 12358.
    expect(created.json()).toMatchObject({
      vchNo: 1,
      settlement: { fineRate: 6400, crFine: 1.931, drAmt: 12358 },
    });
    expect(await available('LRG00001')).toBe(0);

    const legs = await query<Array<{ leg: string; ac: string; dr: number; cr: number }>>(
      `SELECT right("LEDR_KEY",2) AS leg,"AC_CODE" AS ac,"DR_AMT"::float8 AS dr,"CR_AMT"::float8 AS cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' ORDER BY "LEDR_KEY"`,
      tenantId,
    );
    // Provisioned slots: 1 00003 SALES GOLD, 2 00008 PURCHASE GOLD (the installer's 034, O7), 3 CASH.
    expect(legs).toEqual([
      { leg: '01', ac: 'WHCUST', dr: 12358, cr: 0 },
      { leg: '02', ac: '00003', dr: 0, cr: 12358 },
      { leg: '23', ac: 'WHCUST', dr: 0, cr: 0 },
      { leg: '29', ac: 'WHCUST', dr: 0, cr: 0 },
      { leg: '43', ac: 'WHCUST', dr: 0, cr: 12000 },
      { leg: '44', ac: 'CASH', dr: 12000, cr: 0 },
    ]);
    const [header] = await query<Array<Record<string, unknown>>>(
      `SELECT "MAIN_USER","HD_VCH_NO","SL_BILL_OS"::float8 AS os,"TOT_FINE_DR"::float8 AS fine_dr,
              "TOT_FINE_CR"::float8 AS fine_cr FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS'`,
      tenantId,
    );
    // The signed-in user, not a body field; the outstanding is the net less the cash (12358 − 12000); the
    // party's fine closes: 11.931 issued against 10.000 received plus 1.931 cut.
    expect(header).toEqual({
      MAIN_USER: 'wholesaler',
      HD_VCH_NO: '00001',
      os: 358,
      fine_dr: 11.931,
      fine_cr: 11.931,
    });
    const hiddenRows = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"='00001'`,
      tenantId,
    );
    expect(hiddenRows[0]?.n).toBe(1);

    const reopened = await request('wholesaler', 'GET', '/wholesale-sales/1?coBook=WHS');
    expect(reopened.statusCode, reopened.body).toBe(200);
    expect(reopened.json()).toMatchObject({
      settleCrFine: 1.931,
      settleDrAmt: 12358,
      lines: [
        {
          tagNo: 'LRG00001',
          vchSrno: 100312000009,
          itCode: 'LR916',
          itemName: 'L RING 916',
          tblCode: '001',
          karigarName: 'KJ',
          fine: 11.931,
        },
      ],
      receivedLines: [{ itCode: 'T999', itemName: '999 GOLD', fine: 10 }],
    });
  });

  it('refuses the sold tag, the other workflow’s book and the other workflow’s user with 400/403', async () => {
    const again = await request('wholesaler', 'POST', '/wholesale-sales', sale);
    expect(again.statusCode).toBe(400);
    expect(again.body).toMatch(/tag not available/);

    const wrongWorkflow = await request('ratecutter', 'POST', '/rate-cut', {
      ...sale,
      lines: [],
    });
    expect(wrongWorkflow.statusCode).toBe(400);
    expect(wrongWorkflow.body).toMatch(/use the wholesale sale workflow/);

    // A user holding only the desktop "Rate Cut" right may not post a wholesale sale.
    const forbidden = await request('ratecutter', 'POST', '/wholesale-sales', sale);
    expect(forbidden.statusCode).toBe(403);
  });

  it('posts a header-only rate cut in the provisioned Rate Cut book', async () => {
    const cut = await request('ratecutter', 'POST', '/rate-cut', {
      coBook: 'RTC',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      lines: [],
      receivedLines: [],
      fineRate: 7300,
      settleDrFine: 2.05,
      receivedPay: { cash: 14965 },
    });
    expect(cut.statusCode, cut.body).toBe(201);
    const legs = await query<Array<{ leg: string; ac: string; dr: number; cr: number }>>(
      `SELECT right("LEDR_KEY",2) AS leg,"AC_CODE" AS ac,"DR_AMT"::float8 AS dr,"CR_AMT"::float8 AS cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RTC' ORDER BY "LEDR_KEY"`,
      tenantId,
    );
    expect(legs).toEqual([
      { leg: '08', ac: 'WHCUST', dr: 0, cr: 14965 },
      { leg: '09', ac: '00008', dr: 14965, cr: 0 },
      { leg: '45', ac: 'WHCUST', dr: 14965, cr: 0 },
      { leg: '46', ac: 'CASH', dr: 0, cr: 14965 },
    ]);
  });

  it('G14 (WP-W1): prints the RATE CUT book under its own right; a voucher with no lines prints RateCutBill', async () => {
    // BtnPrint_Click: RATE_CUT_ISU_REC empty -> RateCutBill (TR_WH_SALE.cs:13782-13786), selected to the voucher.
    const files = await request('ratecutter', 'GET', '/rate-cut/print-files?coBook=RTC');
    expect(files.statusCode, files.body).toBe(200);
    // PrintVchSet's fallback for a RATE CUT book with no PRINT_MAST row is RateCutItmBill (:11975-11984).
    expect(files.json().selected).toBe('RateCutItmBill');
    const printed = await request(
      'ratecutter',
      'GET',
      '/rate-cut/1/print?coBook=RTC&format=html&copies=O',
    );
    expect(printed.statusCode, printed.body).toBe(200);
    expect(printed.headers['x-print-template']).toBe('rate-cut-bill; file=RateCutBill');
    // U359: the received fine is 0, so its row is suppressed; the 2.050 cut prints.
    expect(printed.body).not.toContain('Receive (Jama) Fine :');
    expect(printed.body).toMatch(/Issue \(Udhar\) Fine :<\/td><td class="r">2\.050</);
    expect(printed.body).toContain('14965.00');
    expect(printed.body).toContain('ORIGINAL');
    // The Wh Sales right does not print a Rate Cut voucher, and the Wh Sales print refuses the RATE CUT book.
    const other = await request('wholesaler', 'GET', '/rate-cut/1/print?coBook=RTC&format=html');
    expect(other.statusCode).toBe(403);
    const wrongBook = await request(
      'ratecutter',
      'GET',
      '/wholesale-sales/1/print?coBook=RTC&format=html',
    );
    expect(wrongBook.statusCode).toBe(403);
  });

  it('persists and prints a Wholesale Quotation only under its own right and WH QUOT book', async () => {
    const quote = {
      coBook: 'WHQ',
      vchDate: DAY,
      acCode: 'WHCUST',
      acName: 'Wholesale Customer',
      itType: 'G',
      lines: [
        { itCode: 'T999', itemName: '999 GOLD', grossWt: 5, netWt: 5, touch: 92, rate: 6400 },
      ],
      receivedLines: [
        { itCode: 'T999', itemName: 'OLD GOLD', grossWt: 1, netWt: 1, touch: 90, rate: 6000 },
      ],
    };
    const created = await request('quoter', 'POST', '/wholesale-quotations', quote);
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = String(created.json().vchNo);
    const opened = await request('quoter', 'GET', `/wholesale-quotations/${vchNo}?coBook=WHQ`);
    expect(opened.statusCode, opened.body).toBe(200);
    expect(opened.json()).toMatchObject({
      acCode: 'WHCUST',
      lines: [{ itCode: 'T999' }],
      receivedLines: [{ itCode: 'T999' }],
    });
    const printed = await request(
      'quoter',
      'GET',
      `/wholesale-quotations/${vchNo}/print?coBook=WHQ&format=html&copy=O`,
    );
    expect(printed.statusCode, printed.body).toBe(200);
    expect(printed.body).toContain('Wholesale Quotation');
    expect(printed.body).toContain('ORIGINAL FOR RECIPIENT');
    expect(printed.body).toContain('999 GOLD');

    const wrongRight = await request('wholesaler', 'POST', '/wholesale-quotations', quote);
    expect(wrongRight.statusCode).toBe(403);
    // N51 (D17): the delete must carry the version the reopen returned; a missing one is refused first.
    const noToken = await request('quoter', 'DELETE', `/wholesale-quotations/${vchNo}?coBook=WHQ`);
    expect(noToken.statusCode, noToken.body).toBe(400);
    expect(noToken.json().error).toBe('VoucherVersionValidationError');
    const removed = await request(
      'quoter',
      'DELETE',
      `/wholesale-quotations/${vchNo}?coBook=WHQ&expectedVersion=${opened.json().version}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
  });

  it('an edit that drops the tag returns it to stock; the delete audits the signed-in user', async () => {
    const opened = await request('wholesaler', 'GET', '/wholesale-sales/1?coBook=WHS');
    const edited = await request('wholesaler', 'PUT', '/wholesale-sales/1', {
      ...sale,
      lines: [],
      expectedVersion: opened.json().version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await available('LRG00001')).toBe(1);
    const hiddenBeforeDelete = await query<Array<{ hd: string; temp: number }>>(
      `SELECT h."HD_VCH_NO" hd,
              (SELECT count(*)::int FROM "TEMP_BOOK_DATA" t WHERE t.tenant_id=h.tenant_id
                AND t."CO_CODE"=h."CO_CODE" AND t."LC_CODE"=h."LC_CODE" AND t."CO_BOOK"=h."CO_BOOK"
                AND t."VCH_NO"=h."HD_VCH_NO") temp
         FROM "RATE_CUT_DATA" h WHERE h.tenant_id=$1 AND h."CO_BOOK"='WHS' AND h."VCH_NO"='00001'`,
      tenantId,
    );
    expect(hiddenBeforeDelete[0]).toEqual({ hd: '00001', temp: 1 });

    const current = await request('wholesaler', 'GET', '/wholesale-sales/1?coBook=WHS');
    const removed = await request(
      'wholesaler',
      'DELETE',
      `/wholesale-sales/1?expectedVersion=${current.json().version}`,
      { book: 'WHS' },
    );
    expect(removed.statusCode, removed.body).toBe(200);
    const tempAfterDelete = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS'`,
      tenantId,
    );
    expect(tempAfterDelete[0]?.n).toBe(0);
    const audit = await query<Array<Record<string, unknown>>>(
      `SELECT "VCH_TYPE","BOOK_NAME","DELETE_USER","MAIN_USER" FROM "DELETE_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='WHS'`,
      tenantId,
    );
    expect(audit).toEqual([
      {
        VCH_TYPE: 'WSALE',
        BOOK_NAME: 'Wholesale Sale',
        DELETE_USER: 'wholesaler',
        MAIN_USER: 'wholesaler',
      },
    ]);
  });

  it('N51 (D17): a rate-cut edit or delete must carry the version its read returned', async () => {
    // The header-only rate cut voucher 1 on the provisioned RTC book, as posted earlier in this suite.
    const cut = {
      coBook: 'RTC',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      lines: [],
      receivedLines: [],
      fineRate: 7300,
      settleDrFine: 2.05,
      receivedPay: { cash: 14965 },
    };
    const opened = await request('ratecutter', 'GET', '/rate-cut/1?coBook=RTC');
    expect(opened.statusCode, opened.body).toBe(200);
    expect(opened.json().version).toMatch(/^[0-9a-f]{64}$/);
    const stale = opened.json().version;
    // A save without the token is the refusal every versioned route answers.
    const missing = await request('ratecutter', 'PUT', '/rate-cut/1', { ...cut, fineRate: 7400 });
    expect(missing.statusCode, missing.body).toBe(400);
    expect(missing.json().error).toBe('VoucherVersionValidationError');
    // One operator saves with the token they read; the save returns the fresh version.
    const one = await request('ratecutter', 'PUT', '/rate-cut/1', {
      ...cut,
      fineRate: 7400,
      expectedVersion: stale,
    });
    expect(one.statusCode, one.body).toBe(200);
    expect(one.json().version).toMatch(/^[0-9a-f]{64}$/);
    expect(one.json().version).not.toBe(stale);
    // The other operator's stale save is refused with 409 and writes nothing.
    const two = await request('ratecutter', 'PUT', '/rate-cut/1', {
      ...cut,
      fineRate: 7500,
      expectedVersion: stale,
    });
    expect(two.statusCode, two.body).toBe(409);
    expect(two.json()).toMatchObject({ error: 'voucher-version-conflict' });
    const [stored] = await query<Array<{ rate: number }>>(
      `SELECT "FINE_RATE"::float8 rate FROM "RATE_CUT_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='RTC' AND "VCH_NO"='00001'`,
      tenantId,
    );
    expect(Number(stored?.rate)).toBe(7400);
    // A delete from the stale copy is refused and deletes nothing.
    const refused = await request(
      'ratecutter',
      'DELETE',
      `/rate-cut/1?coBook=RTC&expectedVersion=${stale}`,
    );
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error).toBe('voucher-version-conflict');
    const headersAfterRefusal = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RTC'`,
      tenantId,
    );
    expect(headersAfterRefusal[0]?.n).toBe(1);
    // With the current version the delete succeeds.
    const current = await request('ratecutter', 'GET', '/rate-cut/1?coBook=RTC');
    const removed = await request(
      'ratecutter',
      'DELETE',
      `/rate-cut/1?coBook=RTC&expectedVersion=${current.json().version}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    const gone = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RTC'`,
      tenantId,
    );
    expect(gone[0]?.n).toBe(0);
  });
});
