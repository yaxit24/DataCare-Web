import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { saveEntityImage } from '../src/modules/images/entityImage.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Package C8, the Wh Sales form (TR_WH_SALE), through HTTP. Every expected value is the desktop statement named beside it.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-c8-db';
const PASSWORD = 'Wholesale-C8!2026';
const SECRET = 'wholesale-c8-only-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Wh Sales rows of package C8', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const one = async (sql: string, ...params: unknown[]): Promise<any> =>
    ((await owner.$queryRawUnsafe(sql, tenantId, ...params)) as any[])[0];
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie },
      ...(payload ? { payload: payload as any } : {}),
    });
  const tag = async (tagNo: string, srno: number, extra: Record<string, unknown> = {}) => {
    const cols = Object.keys(extra);
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
         "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
         "ITM_FINE","TBL_CODE","EMP_ISU"${cols.map((c) => `,"${c}"`).join('')})
       VALUES ($1,'01','01',$2,'PR','00001',1,$3::date,'PURCHASE','I',$4,$5,'LR916',1,10,10,91.6,9.16,'001','N'
         ${cols.map((_, i) => `,$${i + 6}`).join('')})`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      srno,
      ...cols.map((c) => extra[c]),
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',2,1,$3::date,'LR916',$4,$5,'P','+',1,1,10,10)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      srno,
    );
  };
  // 9.160 fine cut at 6500 = 59540 cash: the bill settles in full.
  const sale = (lines: unknown[], extra: Record<string, unknown> = {}) => ({
    coBook: 'WHS',
    vchDate: DAY,
    acCode: 'WHCUST',
    itType: 'G',
    lines,
    fineRate: 6500,
    settleCrFine: 9.16 * lines.length,
    pay: { cash: 59540 * lines.length },
    ...extra,
  });
  const voucherNo = (response: { json: () => any }) =>
    String(response.json().vchNo).padStart(5, '0');

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','WHCUST','Wholesale Customer','10'),($1,'01','01','OTHER','Other Party','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','wholesaler',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: YEAR,
        loginName: 'wholesaler',
        password: PASSWORD,
      },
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

  const rows = (table: string, vchNo: string) =>
    owner.$queryRawUnsafe<any[]>(
      `SELECT "SR_NO"::int AS sr,"TAG_NO" AS tag,"IT_CODE" AS item FROM "${table}"
        WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      tenantId,
      vchNo,
    );
  const loose = (weight: number, extra: Record<string, unknown> = {}) => ({
    itCode: 'LR916',
    grossWt: weight,
    netWt: weight,
    touch: 91.6,
    rateType: 'G',
    ...extra,
  });

  it('WHS-140: the rows under a removed row keep their numbers in the lines, the stock and the stones', async () => {
    const stone = { itCode: 'LR916', pcs: 1, grossWt: 0.5, conPct: 1 };
    // Row 2 was removed on the form: an empty numbered row, left out of the save (TR_WH_SALE.cs:13040, :13058).
    const body = sale([loose(1, { srNo: 1 }), loose(2, { srNo: 3, details: [stone] })], {
      receivedLines: [loose(1, { srNo: 2 })],
    });
    const made = await call('POST', '/wholesale-sales', body);
    expect(made.statusCode, made.body).toBe(201);
    const no = voucherNo(made);
    expect((await rows('RATE_CUT_ISU', no)).map((r) => r.sr)).toEqual([1, 3]);
    expect((await rows('RATE_CUT_REC', no)).map((r) => r.sr)).toEqual([2]);
    // WHS-318: the stone of a loose line has the line's own empty tag cell (:13187).
    expect(await rows('SL_IDTL', no)).toEqual([{ sr: 3, tag: '', item: 'LR916' }]);
    const stock: any[] = await owner.$queryRawUnsafe(
      `SELECT DISTINCT "ISR_NO"::int AS isr FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2
        AND "ITM_SIGN"='-' ORDER BY 1`,
      tenantId,
      no,
    );
    expect(stock.map((r) => r.isr)).toEqual([1, 3]);
    const falling = await call('POST', '/wholesale-sales', {
      ...body,
      lines: [loose(1, { srNo: 3 }), loose(2, { srNo: 2 })],
    });
    expect(falling.statusCode).toBe(400);
  });

  it('WHS-049: the Oth Wt Less box keeps the marked stones of a tag, with Con% 1.00 and their weight', async () => {
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","OTH_ITM_WT_REMOVE")
       VALUES ($1,'01','BEAD','BEADS','O','Y')`,
      tenantId,
    );
    await tag('C8OTH001', 8001);
    await exec(
      `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","TAG_NO","VCH_SRNO",
         "IT_CODE","IT_PCS","IT_GWT","IT_CON_PRC","IT_CON_WT","IT_RATE_TYPE","IT_RATE","IT_AMT","IT_NET_AMT")
       VALUES ($1,'01','01',$2,'PR','00001',1,1,'C8OTH001',8001,'BEAD',2,0.4,0.2,0.08,'G',100,40,40)`,
      tenantId,
      YEAR,
    );
    const pick = async (box: string) => {
      const answer = await call(
        'GET',
        `/wholesale-sales/entry-helps?coBook=WHS&acCode=WHCUST&tagNo=C8OTH001&vchSrno=8001${box}`,
      );
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json();
    };
    // :10934-10947: without the box the marked stone comes with no Con%, rate and amounts, and the OthAmt goes.
    expect(await pick('')).toMatchObject({
      clearsOthAmt: true,
      details: [{ conPct: 0, conWt: 0, rate: 0, netAmt: 0 }],
    });
    // :10893-10910
    expect(await pick('&othWtLess=1')).toMatchObject({
      clearsOthAmt: false,
      details: [{ conPct: 1, conWt: 0.4, rate: 100, netAmt: 40 }],
    });
  });

  it('WHS-074: a lot with stock answers its weight, any other text the list of lots', async () => {
    const stock = (srNo: number, lot: string, sign: string, weight: number) =>
      exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
           "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT","ITM_LOT")
         VALUES ($1,'01','01',$2,'PR','00074',$3,1,$4::date,'LR916','N',0,'P',$5,1,1,$6,$6,$7)`,
        tenantId,
        YEAR,
        srNo,
        DAY,
        sign,
        weight,
        lot,
      );
    await stock(1, 'LOTA', '+', 25.5);
    await stock(2, 'LOTA', '-', 5.25);
    await stock(3, 'LOTB', '+', 3);
    await stock(4, 'LOTB', '-', 3);
    const read = async (lot: string, type = 'G') =>
      (
        await call('GET', `/wholesale-sales/entry-helps?coBook=WHS&lotOf=${lot}&itType=${type}`)
      ).json();
    expect(await read('LOTA')).toEqual({ grossWt: 20.25, lots: [] });
    // LOTB has nothing left, but the list has no stock condition (:11014).
    expect(await read('LOTB')).toEqual({
      grossWt: null,
      lots: [
        { itemLot: 'LOTA', itCode: 'LR916', itemName: 'L RING 916', grossWt: 20.25 },
        { itemLot: 'LOTB', itCode: 'LR916', itemName: 'L RING 916', grossWt: 0 },
      ],
    });
    expect(await read('LOTA', 'S')).toEqual({ grossWt: null, lots: [] });
  });

  it('WHS-137: with TOUCH_AUTO_SAVE = Y the last row goes into the party list, by the desktop cases', async () => {
    const save = async (touch: number, west: number, labour: number, labourType = 'N') => {
      const answer = await call('POST', '/wholesale-sales/touch', {
        row: true,
        acCode: 'OTHER',
        itCode: 'LR916',
        touch,
        west,
        labour,
        labourType,
      });
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json().saved;
    };
    const row = () =>
      one(
        `SELECT "AC_TOUCH"::float8 t,"AC_WEST"::float8 w,"AC_LBR_RATE"::float8 l,"AC_LBR_TYPE" b FROM "TOUCH_MAST"
          WHERE tenant_id=$1 AND "AC_CODE"='OTHER' AND "AC_IT_CODE"='LR916'`,
      );
    const setting = (value: string) =>
      exec(`UPDATE "CO_SET" SET "TOUCH_AUTO_SAVE"=$2 WHERE tenant_id=$1`, tenantId, value);
    await setting('N');
    expect(await save(91.6, 1, 50)).toBe(false);
    expect(await row()).toBeUndefined();
    await setting('Y');
    // :11311 a new item is added as it stands, zeroes included.
    expect(await save(91.6, 0, 0)).toBe(true);
    expect(await row()).toEqual({ t: 91.6, w: 0, l: 0, b: 'N' });
    // :11313 all three, :11317 no labour empties it, :11321 no West % makes it 0, else nothing.
    expect(await save(92, 1.5, 50, 'G')).toBe(true);
    expect(await row()).toEqual({ t: 92, w: 1.5, l: 50, b: 'G' });
    expect(await save(93, 2, 0, 'G')).toBe(true);
    expect(await row()).toEqual({ t: 93, w: 2, l: 0, b: '' });
    expect(await save(94, 0, 60, 'P')).toBe(true);
    expect(await row()).toEqual({ t: 94, w: 0, l: 60, b: 'P' });
    expect(await save(0, 3, 70)).toBe(false);
    expect(await save(95, 0, 0)).toBe(false);
    expect(await row()).toEqual({ t: 94, w: 0, l: 60, b: 'P' });
    await setting('N');
  });

  it('WHS-055: a new print name joins the list of its book once', async () => {
    const add = () =>
      call('POST', '/wholesale-sales/print-files?coBook=WHS', { file: 'C8NewBill' });
    const first = await add();
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().message).toBe(
      'New Report is Insert ok...Please This Form Close And Reopen...',
    );
    expect((await add()).json().message).toBe('This Report is Alrady Exsist...');
    const saved: any[] = await owner.$queryRawUnsafe(
      `SELECT "CO_CODE","PRINT_TYPE","PRINT_SET_A" FROM "PRINT_MAST" WHERE tenant_id=$1 AND "PRINT_FILE"='C8NewBill'`,
      tenantId,
    );
    expect(saved).toEqual([{ CO_CODE: '01', PRINT_TYPE: 'WH SALES', PRINT_SET_A: 'N' }]);
    const list = await call('GET', '/wholesale-sales/print-files?coBook=WHS');
    expect(list.json().files).toContain('C8NewBill');
    // Web change: an empty name would stand in the list every company reads (TR_WH_SALE.cs:17320-17328 saves it).
    for (const file of ['', '   ']) {
      const empty = await call('POST', '/wholesale-sales/print-files?coBook=WHS', { file });
      expect(empty.statusCode, empty.body).toBe(400);
      expect(empty.json().message).toBe('Please Enter Print Name.....');
    }
    const [count]: any[] = await owner.$queryRawUnsafe(
      `SELECT count(*)::int c FROM "PRINT_MAST" WHERE tenant_id=$1 AND btrim("PRINT_FILE")=''`,
      tenantId,
    );
    expect(count.c).toBe(0);
  });

  it('WHS-051: the Itm Img print carries the pictures of the tagged rows, only where WH_BILL_IMG = Y', async () => {
    await tag('C8IMG001', 8051);
    const made = await call(
      'POST',
      '/wholesale-sales',
      sale([{ tagNo: 'C8IMG001', vchSrno: 8051 }]),
    );
    expect(made.statusCode, made.body).toBe(201);
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await saveEntityImage(
      runtime,
      {
        tenantId,
        coCode: '01',
        lcCode: '01',
        entityType: 'TAG',
        entityKey: 'C8IMG001',
        instance: 8051,
      },
      { data: png, mimeType: 'image/png' },
    );
    const print = async (box: string) =>
      (await call('GET', `/wholesale-sales/${voucherNo(made)}/print?coBook=WHS&format=html${box}`))
        .body;
    await exec(`UPDATE "CO_SET_NEW" SET "WH_BILL_IMG"='N' WHERE tenant_id=$1`, tenantId);
    expect(await print('&pictures=1')).not.toContain('data-bill-pictures');
    await exec(`UPDATE "CO_SET_NEW" SET "WH_BILL_IMG"='Y' WHERE tenant_id=$1`, tenantId);
    expect(await print('')).not.toContain('data-bill-pictures');
    const page = await print('&pictures=1');
    expect(page).toContain('data-bill-pictures');
    expect(page).toContain('alt="C8IMG001"');
    // WHS-412: the WhSalesImage layout in place of the bill (TR_WH_SALE.cs:13735-13737, :13808-13815).
    expect(page).toContain('<th>Itm Image</th>');
    expect(page).toContain('ESTIMATE');
    expect(page).not.toContain('Closing Bal');
    // WHS-411: HuId Prn prints WhHuidPrint once per ticked copy; with both boxes the pictures follow (:13730-13733).
    const huid = await print('&huid=1&copies=OD');
    expect(huid).toContain('Huid Print');
    expect(huid.match(/data-huid-print/g)).toHaveLength(2);
    expect(huid).toContain('DUPLICATE');
    expect(huid).toMatch(/C8IMG001 - /);
    expect(huid).not.toContain('Closing Bal');
    const both = await print('&huid=1&pictures=1');
    expect(both.indexOf('data-huid-print')).toBeLessThan(both.indexOf('data-bill-pictures'));
  });
});
