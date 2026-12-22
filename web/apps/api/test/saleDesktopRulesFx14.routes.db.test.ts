import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The Sales Invoice's desktop rules of WP-FX14 over HTTP on a provisioned company. Expected figures are worked by hand from
 * the NextDm formula cited at each case (TR_SALE.cs unless named).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-fx14-sale-rules';
const PASSWORD = 'Wp-Fx14-Sale-Rules!2026';
const SECRET = 'wp-fx14-sale-rules-route-test-signing-secret-32+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-04-15`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
/** 10 g at 6000 a gram = 60,000 and 10 g at 100 = 1,000 labour. */
const LINE = {
  ...{ itCode: 'GLD01', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6, rate: 6000 },
  ...{ labourType: 'per_gram', labourRate: 100, labourBasis: 'N' },
};

(enabled ? describe : describe.skip)('WP-FX14 Sales Invoice desktop rules', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const rows = <T = Record<string, any>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe<T[]>(sql, tenantId, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const as = (login: string) => (method: 'POST' | 'PUT' | 'GET', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie: cookies[login]! }, payload: payload as any });
  const call = as('owner1');
  const bill = (extra: Record<string, unknown> = {}) => ({
    ...{ coBook: 'SL', acCode: 'CUST01', acName: 'LOCAL CUSTOMER', vchDate: DAY },
    ...{ taxRatePct: 3, interState: false, lines: [LINE], ...extra },
  });
  const save = async (extra: Record<string, unknown> = {}) => {
    const r = await call('POST', '/sales', bill(extra));
    expect(r.statusCode, r.body).toBe(201);
    return String(r.json().vchNo).padStart(5, '0');
  };
  const refused = async (extra: Record<string, unknown>) => {
    const r = await call('POST', '/sales', bill(extra));
    expect(r.statusCode, r.body).toBe(400);
    return r.json().message as string;
  };
  const reopen = async (no: string, book = 'SL') => {
    const r = await call('GET', `/sales/${no}?coBook=${book}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE'),($1,'01','E2','E2E STONE','SALES','PURCHASE')`,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE","IT_LBR_RATE","LBR_PRC",
          "OTH_RATE","CON_PRC","OTH_DETL_POSTING","BULK_SALE")
       VALUES ($1,'01','GLD01','GOLD 22K ORNAMENT','G','E1','G',250,8,0,0,'N','Y'),
              ($1,'01','SLV01','SILVER ORNAMENT','S','E1','K',0,0,0,0,'N','Y'),
              ($1,'01','TAGON','TAG ONLY GOLD','G','E1','P',0,0,0,0,'N','N'),
              ($1,'01','DIA01','DIAMOND','D','E2','',0,0,45000,0.2,'Y','Y'),
              ($1,'01','CZ001','CZ STONE','D','E2','',0,0,0,0,'N','Y')`,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR","AC_PANNO")
       VALUES ($1,'01','01','CUST01','LOCAL CUSTOMER','L','10',''),($1,'01','01','CUST02','SECOND CUSTOMER','L','10','')`,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','owner1',$2,'ADMIN','Y','Y','Y','N'),($1,'01','clerk1',$2,'USER','Y','Y','Y','N')`,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01','clerk1','Sales','Sales Invoice','Y','Y','N','Y')`,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const loginName of ['owner1', 'clerk1']) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[loginName] = (Array.isArray(value) ? value : [value ?? ''])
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

  /** A loose piece returned by a customer: BAR_DETL TAG_NO 'N' and its '+' stock row (TR_SALE_RTN.cs:13895-13979). */
  const piece = async (serial: number, net: number, day: string, issued = 'N') => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","TAG_NO","VCH_SRNO",
          "IT_CODE","IT_TYPE","ITM_PCS","ITM_GWT","ITM_NWT","EMP_ISU","APR_ISU")
       VALUES ($1,'01','01',$2,'046','00001',$3,$4::date,'N',$3,'GLD01','G',1,$5,$5,$6,'N')`,
      ...[YEAR, serial, day, net, issued],
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE",
          "TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'046','00001',9,$3,$4::date,'GLD01','N',$3,'+',1,$5,$5)`,
      ...[YEAR, serial, day, net],
    );
  };
  const get = async (url: string) => {
    const r = await call('GET', url);
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };
  const pieces = async () =>
    (await get('/sales/loose-pieces?itType=G')).map((p: any) => [p.vchSrno, p.netWt]);
  const edit = async (no: string, extra: Record<string, unknown>) => {
    const { version } = await reopen(no);
    return call('PUT', `/sales/${no}`, { ...bill(extra), expectedVersion: version });
  };
  const remove = async (no: string) => {
    const { version } = await reopen(no);
    const r = await app.inject({
      method: 'DELETE',
      url: `/sales/${no}?coBook=SL&expectedVersion=${encodeURIComponent(version)}`,
      headers: { cookie: cookies.owner1! },
    });
    expect(r.statusCode, r.body).toBe(200);
  };

  describe('loose pieces (SAL-060, TR_SALE.cs:12234-12342)', () => {
    const LOOSE = { ...LINE, tagNo: 'N', vchSrno: 501, grossWt: 5, netWt: 5 };
    const stored = async (no: string) => {
      const [line] = await rows(
        `SELECT "TAG_NO" tag,"VCH_SRNO"::int srno FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        no,
      );
      const [stock] = await rows(
        `SELECT "TAG_NO" tag,"VCH_SRNO"::int srno,"ITM_SIGN" sign FROM "MAIN_STOCK"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        no,
      );
      return { line, stock };
    };
    it('lists the pieces in stock, newest first, and sells one by its serial', async () => {
      await piece(501, 5, DAY);
      await piece(502, 3.25, `${startYear}-04-16`);
      await piece(503, 4, DAY, 'Y'); // with an employee (:12234 EMP_ISU <> 'Y')
      expect(await pieces()).toEqual([
        [502, '3.250'],
        [501, '5.000'],
      ]);
      const no = await save({ lines: [LOOSE] });
      expect(await stored(no)).toEqual({
        line: { tag: 'N', srno: 501 },
        stock: { tag: 'N', srno: 501, sign: '-' },
      });
      expect(await pieces()).toEqual([[502, '3.250']]);
      expect(await refused({ lines: [LOOSE] })).toBe(
        'The loose piece on row 1 (GLD01) is not in stock any more',
      );
      const [line] = (await reopen(no)).lines;
      expect([line.tagNo, line.vchSrno]).toEqual(['', 501]);

      const again = await edit(no, { lines: [{ ...LOOSE, tagNo: undefined, rate: 5900 }] });
      expect(again.statusCode, again.body).toBe(200);
      expect((await stored(no)).line).toEqual({ tag: 'N', srno: 501 });
      await remove(no);
      expect(await pieces()).toEqual([
        [502, '3.250'],
        [501, '5.000'],
      ]);
    });
    it('refuses one piece on two rows, and an item that is not the piece takes no serial', async () => {
      expect(await refused({ lines: [LOOSE, LOOSE] })).toBe(
        'The loose piece on row 2 (GLD01) is not in stock any more',
      );
      const no = await save({ lines: [{ ...LOOSE, itCode: 'SLV01', rate: 80 }] });
      expect((await stored(no)).line).toEqual({ tag: 'N', srno: 0 });
      await remove(no);
    });
  });

  describe('helps of the item row', () => {
    beforeAll(async () => {
      // Order 00011: CUST01, no advance, line 1 with a tag; 00012: CUST02, advance 500; 00013: CUST02, nothing open.
      for (const [no, ac, adv, loc] of [
        ['00011', 'CUST01', 0, '01'],
        ['00012', 'CUST02', 500, '01'],
        ['00013', 'CUST02', 0, '01'],
        ['00014', 'CUST01', 500, '02'],
      ] as const) {
        await exec(
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","AC_NAME","ADV_AMT","ORD_ADJ_AMT")
           VALUES ($1,'01',$6,$2,'041',$3,$3,$7::date,$4,$4,$5,0)`,
          ...[YEAR, no, ac, adv, loc, DAY],
        );
        await exec(
          `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE","IT_CODE","IT_TYPE",
              "ITM_REMARK","DESIGN_NO","ITM_GWT","ITM_RATE","LBR_RATE","LBR_AMT","ITM_GHT_WT","RATE_FIX","TAG_SALE","TAG_STK_LESS")
           VALUES ($1,'01',$4,$2,'041',$3,1,1,$5::date,'GLD01','G','RING','D9',10.5,5800,120,1200,0.25,'Y','N','N')`,
          ...[YEAR, no, loc, DAY],
        );
      }
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","IT_TYPE","DESIGN_NO","ITM_PCS","ITM_GWT",
            "ITM_NWT","ITM_MRP","ORD_NO","ORD_YRCD","ORD_DBCD","ORD_SRNO","ORD_AC")
         VALUES ($1,'01','01','OT1',71,'GLD01','G','D9',1,10,10,0,'00011',$2,'041',1,'CUST01')`,
        YEAR,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE",
            "TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,'01','01',$2,'TOP','00001',9,1,$3::date,'GLD01','OT1',71,'+',1,10,10)`,
        ...[YEAR, DAY],
      );
    });
    it("SAL-082, 083: F1 in TagNo lists the party's order tags; the sold one leaves the order (:11891-11951)", async () => {
      const list = () => get('/sales/order-tags?acCode=CUST01&itType=G');
      expect(await list()).toEqual([
        {
          ...{ ordNo: '00011', acName: 'LOCAL CUSTOMER', tagNo: 'OT1', designNo: 'D9' },
          ...{ itName: 'GOLD 22K ORNAMENT', itCode: 'GLD01', grossWt: '10.000', netWt: '10.000' },
          ...{ mrp: '0.00', vchSrno: '71', ordYrcd: YEAR, ordDbcd: '041', ordSrno: '1' },
          tagStkLess: 'N',
        },
      ]);
      expect(await get('/sales/order-tags?acCode=CUST02&itType=G')).toEqual([]);
      const order = { ordNo: '00011', ordYrcd: YEAR, ordDbcd: '041', ordSrno: 1 };
      const no = await save({ lines: [{ ...LINE, tagNo: 'OT1', vchSrno: 71, ...order }] });
      const sold = async () =>
        (
          await rows(
            `SELECT "TAG_SALE" s FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00011'`,
          )
        )[0]!.s;
      expect(await sold()).toBe('Y');
      expect(await list()).toEqual([]);
      await remove(no);
      expect(await sold()).toBe('N');
    });
    it('SAL-102: F1 in ItRate lists open advances and this party, of this location (:12069)', async () => {
      const list = await get('/sales/order-rates?acCode=CUST01');
      expect(list.map((r: any) => r.orderNo)).toEqual(['00012', '00011']);
      expect(list[1]).toEqual({
        ...{ acName: 'CUST01', orderDt: `15/04/${startYear}`, orderNo: '00011', itemName: 'RING' },
        ...{ designNo: 'D9', grossWt: '10.500', rate: '5800.00', lbrRate: '120.00' },
        ...{ lbrAmt: '1200.00', ghtWt: '0.250', rateFix: 'Y' },
      });
    });
    it("SAL-097 to 100: the item's name and its stock on the bill date (:13043, :13058)", async () => {
      const at = (query: string) => get(`/sales/item-stock?itCode=GLD01&${query}`);
      // The untagged pieces 501 (5 g) and 503 (4 g) of 15 April; 502 (3.25 g) came on the 16th.
      expect(await at(`vchDate=${DAY}`)).toEqual({
        itName: 'GOLD 22K ORNAMENT',
        stock: { pcs: 2, grossWt: '9.00', netWt: '9.00' },
      });
      expect((await at(`vchDate=${startYear}-04-16`)).stock.netWt).toBe('12.25');
      // A tagged row counts the tag OT1 (10 g) too.
      expect((await at(`vchDate=${DAY}&tagged=Y`)).stock).toEqual({
        ...{ pcs: 3, grossWt: '19.00', netWt: '19.00' },
      });
      expect((await at(`vchDate=${startYear}-04-14`)).stock).toBeNull();
    });
  });

  it("SAL-101: the row's picture, a tag's own or the design's (:16666-16767)", async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    for (const [type, key, instance, imageType] of [
      ['TAG', 'OT1', 71, 'T'],
      ['DESIGN', 'DG1', 0, 'D'],
    ] as const)
      await exec(
        `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES")
         VALUES ($1,'01',$2,$3,$4,$5,$6,'image/png',$7,$8)`,
        ...[type === 'TAG' ? '01' : '', type, key, instance, imageType, png.length, png],
      );
    const picture = (query: string) => get(`/sales/row-image?${query}`);
    const shown = { image: { mimeType: 'image/png', data: png.toString('base64') } };
    expect(await picture('tagNo=OT1&vchSrno=71')).toEqual(shown);
    expect(await picture('tagNo=&vchSrno=0&designNo=D9&designImageId=DG1')).toEqual(shown);
    expect(await picture('tagNo=N&vchSrno=501')).toEqual({ image: null });
    expect(await picture('tagNo=NONE&vchSrno=1')).toEqual({ image: null });
  });

  describe('header helps', () => {
    it('SAL-421: the reopened bill shows its stored time (:14263)', async () => {
      const no = await save();
      const [row] = await rows(
        `SELECT to_char("VCH_TIME",'HH24:MI:SS') t FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        no,
      );
      expect((await reopen(no)).vchTime).toBe(row!.t);
      await remove(no);
    });
    it('SAL-408, 409, 413: every bill of the book, and those whose name is not the master (:16534, :16874)', async () => {
      const first = await save({ billNo: 'R-1', description: 'GIFT' });
      const second = await save({ acName: 'OTHER NAME' });
      const all = await get('/sales/bills?coBook=SL');
      expect(all.map((b: any) => b.vchNo)).toEqual([first, second]);
      // 60,000 + 1,000 = 61,000, tax 1,830.
      expect(all[0]).toMatchObject({
        ...{ vchDate: `15/04/${startYear}`, refNo: 'R-1', partyName: 'LOCAL CUSTOMER' },
        ...{ vchDesc: 'GIFT', refBy: '', user: 'owner1', billAmt: '62830.00' },
      });
      const differs = await get('/sales/bills?coBook=SL&differs=Y');
      expect(differs).toHaveLength(1);
      expect(differs[0]).toMatchObject({
        ...{ vchNo: second, masterAc: 'CUST01', masterName: 'LOCAL CUSTOMER' },
        partyName: 'OTHER NAME',
      });
      // SAL-434, :14274: the opening of a saved bill is before that bill; a new bill's has both.
      const opening = async (no: string, day = DAY) =>
        (await get(`/sales/opening-balance?coBook=SL&acCode=CUST01&vchDate=${day}&vchNo=${no}`))
          .amount;
      expect(await opening(first)).toBe(0);
      expect(await opening('', `${startYear}-04-16`)).toBe(-125660);
      // :14288-14299: what AD_ADJ holds against the bill comes off a balance that is not zero.
      await exec(
        `UPDATE "SL_DATA" SET "VCH_TIME"="VCH_TIME"+interval '1 day' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        second,
      );
      expect(await opening(second)).toBe(-125660);
      await exec(
        `INSERT INTO "AD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","SBILL_YRCD","SBILL_DBCD","SBILL_NO","ADJ_AMT")
         VALUES ($1,'01','01',$2,'CR','00001',1,$2,'SL',$3,660)`,
        ...[YEAR, second],
      );
      expect(await opening(second)).toBe(-126320);
    });
    it('SAL-451: the PAN box writes the PAN of a party without one (:20367-20378)', async () => {
      const pan = (value: string) =>
        call('POST', '/sales/party-pan', { acCode: 'CUST02', pan: value });
      const saved = await pan('abcde1234f');
      expect(saved.statusCode, saved.body).toBe(200);
      const [party] = await rows(
        `SELECT "AC_PANNO" pan FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"='CUST02'`,
      );
      expect(party!.pan).toBe('ABCDE1234F');
      expect((await pan('ZZZZZ9999Z')).json().message).toBe('This party already has a Pan No');
      expect((await pan('')).statusCode).toBe(400);
    });
  });
});
