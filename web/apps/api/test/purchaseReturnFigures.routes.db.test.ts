import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Purchase Rtn figures and stored records against the Lite form (TR_KR_ISU.cs, `PURC RETURN` mode). Every expected figure
 * is worked by hand from the desktop formula named beside it.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'prt-figures-route';
const PASSWORD = 'Purchase-Return-Figures!2026';
const SECRET = 'purchase-return-figures-signing-secret-over-thirty-two-chars';
const FULL = 'figfull';
const NOPRINT = 'fignoprint';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const BOOK = '348';
const Q = `coBook=${BOOK}&coYear=${YEAR}&lcCode=01`;
const LINE = {
  itCode: 'GOLD',
  pcs: 1,
  grossWt: 5.2,
  netWt: 5,
  touch: 80,
  rate: 1500,
  labourType: 'per_gram',
  labourRate: 40,
};

(enabled ? describe : describe.skip)('Purchase Return desktop figures and records', () => {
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
    user: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url,
      headers: { cookie: cookies[user] ?? '' },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  const create = async (overrides: Record<string, unknown> = {}) => {
    const saved = await request(FULL, 'POST', '/purchase-returns', {
      coBook: BOOK,
      vchDate: DAY,
      acCode: 'SUPP01',
      acName: 'Return Supplier',
      billNo: 'RB-77',
      taxRatePct: 3,
      interState: false,
      lines: [LINE],
      ...overrides,
    });
    expect(saved.statusCode, saved.body).toBe(201);
    return String(saved.json().vchNo).padStart(5, '0');
  };
  const read = async (vchNo: string) => {
    const response = await request(FULL, 'GET', `/purchase-returns/${vchNo}?${Q}`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json() as Record<string, any>;
  };
  const detail = (vchNo: string) =>
    query<Array<Record<string, any>>>(
      `SELECT "IT_CODE" it,"TAG_NO"::text tag,"ITM_AMT"::float amt,"ITM_RATE"::float rate,"RATE_TYPE" rt,"LBR_TYPE" lt,
                "LBR_AMT"::float lbr,"ITM_FINE"::float fine,"NET_AMT"::float net,"ITM_MRP"::float mrp,"LBR_PRC"::float prc
           FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const header = async (vchNo: string) =>
    (
      await query<Array<Record<string, any>>>(
        `SELECT * FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      )
    )[0]!;
  const setBookType = (type: string | null) =>
    exec(
      `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$3 WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
      tenantId,
      BOOK,
      type,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    // A new company has the installer's Debit Note 348 (WP-FX15); this file brings its own.
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='348'`, tenantId);
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','SUPP01','Return Supplier','L','40')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','SUPP02','Other State Supplier','I','40')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC","HSN_CODE")
       VALUES ($1,'01','G01','Gold','PURCHASE','7113')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","OTH_DETL_POSTING")
       VALUES ($1,'01','GOLD','Gold Ornament','G','G01','Y')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
       VALUES ($1,'01','01','348','Purchase Return 348','P348','PURC RETURN','O','Y','PR_DATA')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,'01','01','348',1,'PURCHASE','PURC RETURN','O'),
              ($1,'01','01','348',2,'CASH','PURC RETURN','O'),
              ($1,'01','01','348',3,'ROUNDOFF','PURC RETURN','O'),
              ($1,'01','01','348',5,'DISCOUNT','PURC RETURN','O')`,
      tenantId,
    );
    // Rate types P (per piece), 1 (per 10 g) and K (per kg), TR_KR_ISU.cs:3945-3955.
    for (const [code, type] of [
      ['PIECE', 'P'],
      ['TENG', '1'],
      ['PERKG', 'K'],
    ])
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE")
         VALUES ($1,'01',$2,$2,'G','G01',$3)`,
        tenantId,
        code,
        type,
      );
    for (const [srNo, group] of [
      [0, null],
      [1, 'SGST'],
      [2, 'CGST'],
      [3, 'IGST'],
    ])
      await exec(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","TAX_NAME","TAX_PRC","SR_NO","TAX_GROUP")
         VALUES ($1,'01','09','GST 0%',0,$2,$3)`,
        tenantId,
        srNo,
        group,
      );
    for (const [login, print] of [
      [FULL, 'Y'],
      [NOPRINT, 'N'],
    ] as const) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','Y','Y',$4,'N')`,
        tenantId,
        login,
        await hashPassword(PASSWORD),
        print,
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Purchase','Purchase Return','Y','Y','Y',$3)`,
        tenantId,
        login,
        print,
      );
      // The cases that need stock buy it through the Purchase form.
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Purchase','Purchase Invoice','Y','Y','Y',$3)`,
        tenantId,
        login,
        print,
      );
    }
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const login of [FULL, NOPRINT]) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: {
          coCode: '01',
          lcCode: '01',
          coYear: YEAR,
          loginName: login,
          password: PASSWORD,
        },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[login] = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('PRT-080 to 082: a line without an amount is priced by the item rate type', async () => {
    const line = { pcs: 2, grossWt: 100, netWt: 100, touch: 90 };
    const vchNo = await create({
      taxRatePct: 0,
      lines: [
        { ...line, itCode: 'PIECE', rate: 150 },
        { ...line, itCode: 'TENG', rate: 800 },
        { ...line, itCode: 'PERKG', rate: 80000 },
        { ...line, itCode: 'GOLD', rate: 80 },
      ],
    });
    // 2 x 150; 90 x 800 / 10; 90 x 80,000 / 1000; 90 x 80.
    expect((await detail(vchNo)).map((l) => [l.rt, l.fine, l.amt])).toEqual([
      ['P', 90, 300],
      ['1', 90, 7200],
      ['K', 90, 7200],
      ['', 90, 7200],
    ]);
  });

  it('PRT-092, 105, 169: blank L Type charges on gross, the rate keeps two decimals, MRP and L % stay 0', async () => {
    const vchNo = await create({
      taxRatePct: 0,
      lines: [{ ...LINE, rate: 1500.55, labourType: '', mrp: 999, labourPct: 5 }],
    });
    // 5.2 x 40 = 208; fine 4 x 1,500.55 = 6,002.20 -> 6,002.
    expect((await detail(vchNo))[0]).toMatchObject({
      lbr: 208,
      rate: 1500.55,
      amt: 6002,
      mrp: 0,
      prc: 0,
    });
  });

  it('PRT-078, 084, 085: amounts the screen sends are stored as they stand', async () => {
    const vchNo = await create({
      taxRatePct: 0,
      lines: [
        {
          ...LINE,
          fineWt: 4.1,
          metalAmount: 6100.25,
          labourAmount: 0,
          labourRate: 0,
          otherAmount: 9.5,
        },
      ],
    });
    expect((await detail(vchNo))[0]).toMatchObject({
      fine: 4.1,
      amt: 6100.25,
      lbr: 0,
      net: 6109.75,
    });
  });

  it('PRT-115: tax is on net less discount as it stands, not on whole rupees', async () => {
    // 10 x 100 = 1,000 less 0.50 = 999.50; x 3% = 29.985, two decimals 29.98 (a rupee-rounded base gives 30.00).
    const vchNo = await create({
      discountAmount: 0.5,
      discountPct: 1,
      lines: [{ itCode: 'GOLD', grossWt: 10, netWt: 10, touch: 100, rate: 100 }],
    });
    const h = await header(vchNo);
    expect(Number(h.TAX_AMT)).toBe(29.98);
    expect(Number(h.TOT_AMT)).toBe(1029);
    expect(Number(h.DISC_PRC)).toBe(1);
  });

  it('PRT-117, 184, 195: a typed round-off posts to slot 3 and, with slot 5, the day book and leaves the total', async () => {
    for (const [roundOff, cr, dr] of [
      [5, 5, 0],
      [-3, 0, 3],
    ] as const) {
      const vchNo = await create({ roundOff });
      const h = await header(vchNo);
      expect([Number(h.ROF_AMT), Number(h.TOT_AMT)]).toEqual([roundOff, 6386]);
      const legs = await query<Array<Record<string, any>>>(
        `SELECT "AC_CODE" ac,"CR_AMT"::float cr,"DR_AMT"::float dr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "LEDR_KEY" LIKE '%24'`,
        tenantId,
        BOOK,
        vchNo,
      );
      expect(legs).toEqual([{ ac: 'ROUNDOFF', cr, dr }]);
      const book = await query<Array<Record<string, any>>>(
        `SELECT "CR_AMT"::float cr,"DR_AMT"::float dr FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "LEDR_KEY" LIKE '%10'`,
        tenantId,
        BOOK,
        vchNo,
      );
      expect(book).toEqual([{ cr, dr }]);
    }
  });

  it('PRT-014, 019, 120, 151: address, bank name and cheque number are stored; a blank Ref No stays blank', async () => {
    const vchNo = await create({
      billNo: '',
      add1: 'Lane 1',
      add2: 'Lane 2',
      add3: 'Lane 3',
      city: 'Town',
      bankName: 'City Bank',
      chequeNo: '123456',
    });
    expect(await header(vchNo)).toMatchObject({
      BILL_NO: '',
      ADD1: 'Lane 1',
      ADD2: 'Lane 2',
      ADD3: 'Lane 3',
      CITY: 'Town',
      BANK_NAME: 'City Bank',
      CHQ_NO: '123456',
    });
    expect(await read(vchNo)).toMatchObject({
      billNo: '',
      add1: 'Lane 1',
      city: 'Town',
      bankName: 'City Bank',
      chequeNo: '123456',
    });
  });

  it('PRT-198: a T book registers a 0% return, a code without component rows does not', async () => {
    await setBookType('T');
    try {
      const register = async (vchNo: string) =>
        query<Array<Record<string, any>>>(
          `SELECT "TAX_AMT"::float tax FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          tenantId,
          BOOK,
          vchNo,
        );
      const nil = await register(await create({ taxCode: '09', taxRatePct: 0 }));
      expect(nil.length).toBeGreaterThan(0);
      expect(nil.every((row) => row.tax === 0)).toBe(true);
      expect(await register(await create({ taxCode: '00', taxRatePct: 0 }))).toEqual([]);
    } finally {
      await setBookType(null);
    }
  });

  it('PRT-202: a Vch Desc is copied to REMARK_DATA, follows an edit and goes with the voucher', async () => {
    const remarks = (vchNo: string) =>
      query<Array<Record<string, any>>>(
        `SELECT "SR_NO"::int sr,"VCH_REMARK" remark,"AC_NAME" name FROM "REMARK_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      );
    expect(await remarks(await create())).toEqual([]);
    const vchNo = await create({ vchDesc: 'BACK TO MAKER' });
    expect(await remarks(vchNo)).toEqual([
      { sr: 0, remark: 'BACK TO MAKER', name: 'Return Supplier' },
    ]);
    const view = await read(vchNo);
    const edited = await request(FULL, 'PUT', `/purchase-returns/${vchNo}`, {
      ...view,
      coBook: BOOK,
      vchDesc: 'CHANGED',
      expectedVersion: view.version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((await remarks(vchNo)).map((r) => r.remark)).toEqual(['CHANGED']);
  });

  it('PRT-205, 207: labour types G, K and blank reopen and save again unchanged', async () => {
    const vchNo = await create({
      taxRatePct: 0,
      lines: ['G', 'K', ''].map((labourType) => ({ ...LINE, labourType, labourRate: 1000 })),
    });
    const before = await detail(vchNo);
    // Gross 5.2 x 1,000; net 5 x 1,000 / 1000; blank on gross.
    expect(before.map((l) => l.lbr)).toEqual([5200, 5, 5200]);
    const view = await read(vchNo);
    expect(view.lines.map((l: any) => [l.labourType, l.labourRate])).toEqual([
      ['G', 1000],
      ['K', 1000],
      ['', 1000],
    ]);
    const saved = await request(FULL, 'PUT', `/purchase-returns/${vchNo}`, {
      ...view,
      coBook: BOOK,
      expectedVersion: view.version,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(await detail(vchNo)).toEqual(before);
  });

  it('PRT-219, 220: a delete records one row for each line with its party, value and weight', async () => {
    const vchNo = await create({ lines: [LINE, { ...LINE, itCode: 'PIECE', pcs: 3, rate: 100 }] });
    const view = await read(vchNo);
    const gone = await request(
      FULL,
      'DELETE',
      `/purchase-returns/${vchNo}?${Q}&expectedVersion=${encodeURIComponent(view.version)}`,
    );
    expect(gone.statusCode, gone.body).toBe(200);
    const rows = await query<Array<Record<string, any>>>(
      `SELECT "SR_NO"::int sr,"AC_CODE" ac,"VCH_VAL_DR"::float value,"VCH_FINE_CR"::float fine FROM "DELETE_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
    expect(rows).toEqual([
      { sr: 1, ac: 'SUPP01', value: 6200, fine: 5 },
      { sr: 2, ac: 'SUPP01', value: 500, fine: 5 },
    ]);
  });

  it('PRT-022, 028: the Purc Bill help lists purchases of PURCHASE books, the item label its loose stock', async () => {
    const bought = await request(FULL, 'POST', '/purchases', {
      coBook: 'PR',
      vchDate: DAY,
      acCode: 'SUPP01',
      billNo: 'P-1',
      taxRatePct: 0,
      lines: [{ ...LINE, itCode: 'TENG', pcs: 4, withStock: true }],
    });
    expect(bought.statusCode, bought.body).toBe(201);
    const bills = await request(FULL, 'GET', `/purchase-returns/purchase-bills?${Q}`);
    expect(bills.json()).toEqual([
      expect.objectContaining({
        vchNo: String(bought.json().vchNo).padStart(5, '0'),
        party: 'Return Supplier',
        grossWt: 5.2,
        otherWt: 0.2,
        netWt: 5,
        year: YEAR,
        book: 'PR',
      }),
    ]);
    const stock = await request(
      FULL,
      'GET',
      `/purchase-returns/item-stock?${Q}&itCode=GOLD&date=${DAY}&tagged=N`,
    );
    const [sum] = await query<Array<Record<string, any>>>(
      `SELECT -sum("ITM_PCS")::float pcs FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"='GOLD'`,
      tenantId,
    );
    expect(stock.json().stock.pcs).toBe(sum!.pcs);
    const none = await request(
      FULL,
      'GET',
      `/purchase-returns/item-stock?${Q}&itCode=NOSUCH&date=${DAY}&tagged=N`,
    );
    expect(none.json()).toEqual({ stock: null });
  });

  it('PRT-144, 145: a tag in stock returns beside an original of another supplier that does not hold it', async () => {
    const buy = async (acCode: string, tagNo?: string) => {
      const bought = await request(FULL, 'POST', '/purchases', {
        coBook: 'PR',
        vchDate: DAY,
        acCode,
        billNo: `P-${acCode}`,
        taxRatePct: 0,
        interState: acCode === 'SUPP02',
        lines: [{ ...LINE, ...(tagNo ? { tagNo } : {}) }],
      });
      expect(bought.statusCode, bought.body).toBe(201);
      return String(bought.json().vchNo);
    };
    await buy('SUPP01', 'FIGTAG1');
    const vchNo = await create({
      taxRatePct: 0,
      origVchNo: await buy('SUPP02'),
      origBook: 'PR',
      origYear: YEAR,
      lines: [{ ...LINE, tagNo: 'FIGTAG1' }],
    });
    expect((await detail(vchNo)).map((l) => l.tag)).toEqual(['FIGTAG1']);
    // The tag has left stock: a second return of it is refused.
    const again = await request(FULL, 'POST', '/purchase-returns', {
      coBook: BOOK,
      vchDate: DAY,
      acCode: 'SUPP01',
      taxRatePct: 0,
      lines: [{ ...LINE, tagNo: 'FIGTAG1' }],
    });
    expect(again.statusCode, again.body).toBe(400);
  });

  it('PRT-254: each ticked copy prints with its caption', async () => {
    const vchNo = await create();
    const print = async (copies: string) =>
      (
        await request(
          FULL,
          'GET',
          `/purchase-returns/${vchNo}/print?${Q}&format=html&copies=${copies}`,
        )
      ).body;
    const three = await print('ODT');
    for (const caption of ['ORIGINAL', 'DUPLICATE', 'TRIPLICATE'])
      expect(three.toUpperCase()).toContain(caption);
    expect((await print('O')).toUpperCase()).not.toContain('DUPLICATE');
  });
});
