import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-T3 over HTTP on a provisioned company (expected values worked from the desktop source, cited per case):
 * - G104: seedCompany provisions the template's 041/042 tax purchase books and 043/044 URD purchase books.
 * - B35/B36: GET /sales/tag-scan prices a no-MRP tag from RATE_MAST and carries its labour (TR_SALE.cs:12487-12640).
 * - B13: AC_MAST.AMT_LIMIT refuses a bill whose outstanding passes it (TR_SALE.cs:14920-14966), nothing written.
 * - B14: a UPI id used before (TR_SALE.cs:7069-7078), a credit note above its value (:6602-6664), the Lbr% minimum
 *   warning (:13113-13130).
 * - G105: the Ord No help lists the open advance (TR_SALE.cs:7293-7356).
 * - G07: the Sales Order cash received limit (TR_SALE_ORD.cs:8967-8974).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-t3-sale-checks';
const LOGIN = 'counter';
const PASSWORD = 'Wp-T3-Sale-Checks!2026';
const SECRET = 'wp-t3-sale-checks-route-test-signing-secret-32+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
/** The desktop's MsSysDate, the day the login loads its rate view (shared/businessClock.ts businessToday). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
const LINE = { itCode: 'GLD01', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6, rate: 6000 };

(enabled ? describe : describe.skip)('WP-T3 Sales and Sales Order checks over HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows = <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe<T[]>(sql, tenantId, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });
  const sale = (extra: Record<string, unknown> = {}) => ({
    coBook: 'SL',
    acCode: 'CUST01',
    vchDate: DAY,
    taxRatePct: 3,
    interState: false,
    lines: [LINE],
    ...extra,
  });
  const saleCount = async () =>
    Number(
      (await rows<{ n: number }>(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`))[0]!.n,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE") VALUES ($1,'01','GLD01','GOLD 22K ORNAMENT','G','E1','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR","AMT_LIMIT")
       VALUES ($1,'01','01','CUST01','LOCAL CUSTOMER','L','10',NULL),($1,'01','01','CUST02','LIMITED CUSTOMER','L','10',50000),
              ($1,'01','01','CUST03','ORDER CASH CUSTOMER','L','10',NULL),($1,'01','01','CUST04','STOCK CUSTOMER','L','10',NULL),
              ($1,'01','01','CUST05','ITEM CUSTOMER','L','10',NULL)`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    // B13: the defaulter and amount-limit refusals run in the A / E editions (TR_SALE.cs:14920), so this app runs A.
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      edition: { code: 'A', beta: false },
    });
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

  it('G104: a new company has the template tax and URD purchase books, and the sale resolves 043 / 044', async () => {
    const books = await rows(
      `SELECT d."CO_BOOK" b,d."BOOK_NAME" n,d."BOOK_SNAME" s,d."MAIN_BOOK" m,d."BOOK_INOUT" io,d."BOOK_TYPE" t,
              d."ITM_TYPE" it,d."CUR_USE" u,
              (SELECT x."AC_CODE" FROM "BOOK_DETL" x WHERE x.tenant_id=d.tenant_id AND x."CO_BOOK"=d."CO_BOOK"
                  AND x."SR_NO"=1) s1
         FROM "BOOK_DATA" d WHERE d.tenant_id=$1 AND d."CO_BOOK" IN ('041','042','043','044') ORDER BY 1`,
    );
    expect(books).toEqual([
      {
        b: '041',
        n: 'Gold Purchase Tax',
        s: 'TGLPR',
        m: 'PURCHASE',
        io: 'I',
        t: 'T',
        it: 'G',
        u: 'Y',
        s1: '00008', // the installer's 041 SR_NO 1 (O7)
      },
      {
        b: '042',
        n: 'Silver Purchase Tax',
        s: 'TSLPR',
        m: 'PURCHASE',
        io: 'I',
        t: 'T',
        it: 'S',
        u: 'Y',
        s1: 'SLVPURC',
      },
      {
        b: '043',
        n: 'Gold URD Purchase',
        s: 'GLURD',
        m: 'PURCHASE',
        io: 'I',
        t: 'T',
        it: 'G',
        u: 'Y',
        s1: 'OLDGOLD',
      },
      {
        b: '044',
        n: 'Silver URD Purchase',
        s: 'SLURD',
        m: 'PURCHASE',
        io: 'I',
        t: 'T',
        it: 'S',
        u: 'Y',
        s1: 'OLDSLVPR',
      },
    ]);
    const urd = await call('GET', '/sales/urd-books');
    expect(urd.statusCode, urd.body).toBe(200);
    expect(urd.json().resolved).toEqual({
      gold: { coBook: '043', bookName: 'Gold URD Purchase' },
      silver: { coBook: '044', bookName: 'Silver URD Purchase' },
    });
  });

  it('B35/B36: a scanned tag without MRP takes the group rate / 10 and carries its labour and karigar net', async () => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_OTH_WT",
          "ITM_NWT","ITM_TOUCH","LBR_PRC","LBR_TYPE","LBR_RATE","LBR_AMT","OTH_AMT","ITM_MRP","ITM_RATE","KR_NET_WT","KR_GHT_WT","ITM_GHT_WT")
       VALUES ($1,'01','01','RNG000001',7,'GLD01',1,5.25,0,5,91.6,0,'N',450,0,25,0,0,4.8,0.15,0.5),
              ($1,'01','01','MRP000001',8,'GLD01',1,3,0,3,91.6,0,'',0,0,0,12500,0,3,0,0)`,
      tenantId,
    );
    const scan = (tag: string, serial: number, date = DAY) =>
      call('GET', `/sales/tag-scan?tagNo=${tag}&vchSrno=${serial}&vchDate=${date}`);
    // No rate saved today: the login has no rate view (MS_OPNCOMP.cs:1366-1386) and the rate cell is left alone.
    const none = await scan('RNG000001', 7);
    expect(none.statusCode, none.body).toBe(200);
    expect(none.json().rate).toBeUndefined();
    expect(none.json().ghtWt).toBe(0.5); // the tag's ITM_GHT_WT (TR_SALE.cs:12401)
    await exec(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
       VALUES ($1,'01','01',$2::date,1,'E1',71000)`,
      tenantId,
      TODAY,
    );
    // Only today's rate: the rate view's GR_RATE 71,000 / 10 = 7,100.00 (RateType G, :12550-12566).
    const fromView = await scan('RNG000001', 7, DAY === TODAY ? `${startYear}-06-16` : DAY);
    expect(fromView.json().rate).toBe(7100);
    if (DAY !== TODAY)
      await exec(
        `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
         VALUES ($1,'01','01',$2::date,1,'E1',72345)`,
        tenantId,
        DAY,
      );
    const tagged = await scan('RNG000001', 7);
    expect(tagged.statusCode, tagged.body).toBe(200);
    // The voucher date's row wins: Math.Round(72,345 / 10, 2) = 7,234.50 (:12547-12566).
    expect(tagged.json()).toMatchObject({
      found: true,
      tagNo: 'RNG000001',
      vchSrno: 7,
      itCode: 'GLD01',
      rateType: 'G',
      rate: DAY === TODAY ? 7100 : 7234.5,
      grossWt: 5.25,
      netWt: 5,
      // :12527-12529: gross 5.250 and net 5.000 with no less weight show 0.250 as less weight.
      lessWt: 0.25,
      touch: 91.6,
      labourCode: 'N',
      labourRate: 450,
      otherAmount: 25,
      mrp: 0,
      // :12594: KR_NET_WT 4.800 + KR_GHT_WT 0.150.
      karigarNetWt: 4.95,
    });
    // A tag with an MRP keeps its rate cell (:12545 `ITM_MRP == 0`).
    const mrp = await scan('MRP000001', 8);
    expect(mrp.json()).toMatchObject({ found: true, mrp: 12500 });
    expect(mrp.json().rate).toBeUndefined();
  });

  it('B13: a party with AMT_LIMIT 50,000 cannot be billed 61,800 on credit; nothing is written', async () => {
    const before = await saleCount();
    // 10 g x 6,000 = 60,000 + 3% GST 1,800 = 61,800 outstanding, no ledger rows: the bill alone passes the limit.
    const refused = await call('POST', '/sales', sale({ acCode: 'CUST02' }));
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe(
      ' You Cant Save Entry Because This Party Amount Os Limit Is 50000...Please Change It',
    );
    expect(await saleCount()).toBe(before);
    // Paid in cash the outstanding is 0, under the limit.
    const paid = await call('POST', '/sales', sale({ acCode: 'CUST02', cashAmt: 61800 }));
    expect(paid.statusCode, paid.body).toBe(201);
    expect(await saleCount()).toBe(before + 1);
  });

  it('B13: the balance counts every year of the party up to the voucher date (TR_SALE.cs:14937, no CO_YEAR filter)', async () => {
    const prior = `${startYear - 1}-${startYear}`;
    await exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","LEDR_KEY","AC_CODE","LD_CODE","DR_AMT","CR_AMT")
       VALUES ($1,'01','01',$2,'SL','00901',$3::date,'WPT3-PRIOR-YEAR','CUST02','SALES',30000,0)`,
      tenantId,
      prior,
      `${startYear - 1}-06-15`,
    );
    const before = await saleCount();
    // A 30,000 debit last year + this bill 5 g x 6,000 = 30,000 + GST 900 = 30,900 on credit: 60,900 > 50,000. The
    // bill alone (30,900) is under the limit, so only the previous year's row refuses it.
    const refused = await call(
      'POST',
      '/sales',
      sale({ acCode: 'CUST02', lines: [{ ...LINE, grossWt: 5, netWt: 5 }] }),
    );
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe(
      ' You Cant Save Entry Because This Party Amount Os Limit Is 50000...Please Change It',
    );
    expect(await saleCount()).toBe(before);
  });

  it('B14: a UPI id already on a voucher is refused with its book and number', async () => {
    const upi = { upiAmt: 1000, upiRows: [{ acCode: 'BANK', upiId: 'WPT3-UPI-1', amount: 1000 }] };
    const first = await call('POST', '/sales', sale(upi));
    expect(first.statusCode, first.body).toBe(201);
    const vchNo = String(first.json().vchNo).padStart(5, '0');
    const before = await saleCount();
    const second = await call('POST', '/sales', sale(upi));
    expect(second.statusCode, second.body).toBe(400);
    expect(second.json().message).toBe(
      `This UpiId already Exist In Book No =  SL AND VchNo = ${vchNo} Please Change Upi Id ...`,
    );
    expect(await saleCount()).toBe(before);
  });

  it('B14: a credit-note row above the note value less what other bills used is refused', async () => {
    await exec(
      `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","RTN_BILL_OS")
       VALUES ($1,'01','01',$2,'SRT','00091',$3::date,'CUST01',1000)`,
      tenantId,
      YEAR,
      DAY,
    );
    const before = await saleCount();
    const refused = await call(
      'POST',
      '/sales',
      sale({
        currentAdjustmentAmount: 1500,
        creditNotes: [{ crntNo: '00091', crntYear: YEAR, crntBook: 'SRT', amount: 1500 }],
      }),
    );
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe(
      'Cant Insert Mor Then CreditNot Value CreditNot Value Is 1000 Please Insert Less Value...',
    );
    expect(await saleCount()).toBe(before);
    // Another bill already used 400 of it: the help's CrntAmtR - AdjAmtR (TR_SALE.cs:6602, :6639-6649) leaves 600.
    await exec(
      `INSERT INTO "CRNT_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","CRNT_NO","CRNT_YRCD","CRNT_DBCD","CRNT_AMT")
       VALUES ($1,'01','01',$2,'SL','00902',1,'00091',$2,'SRT',400)`,
      tenantId,
      YEAR,
    );
    const less = await call(
      'POST',
      '/sales',
      sale({
        currentAdjustmentAmount: 700,
        creditNotes: [{ crntNo: '00091', crntYear: YEAR, crntBook: 'SRT', amount: 700 }],
      }),
    );
    expect(less.statusCode, less.body).toBe(400);
    expect(less.json().message).toBe(
      'Cant Insert Mor Then CreditNot Value CreditNot Value Is 600 Please Insert Less Value...',
    );
    const fits = await call(
      'POST',
      '/sales',
      sale({
        cashAmt: 61200,
        currentAdjustmentAmount: 600,
        creditNotes: [{ crntNo: '00091', crntYear: YEAR, crntBook: 'SRT', amount: 600 }],
      }),
    );
    expect(fits.statusCode, fits.body).toBe(201);
  });

  it('B14: Lbr% below the weight band minimum answers the desktop warning', async () => {
    await exec(
      `INSERT INTO "ITM_WT_MAST"(tenant_id,"CO_CODE","IT_CODE","SR_NO","FROM_WT","TO_WT","MIN_LBR_PRC")
       VALUES ($1,'01','GLD01',1,0,20,10)`,
      tenantId,
    );
    const low = await call('GET', '/sales/min-labour?itCode=GLD01&grossWt=10&labourPct=8');
    expect(low.statusCode, low.body).toBe(200);
    expect(low.json()).toEqual({
      message: 'You Cant Insert Lbr% Less then  10....',
      minLabourPct: 10,
    });
    const ok = await call('GET', '/sales/min-labour?itCode=GLD01&grossWt=10&labourPct=12');
    expect(ok.json().message).toBeNull();
    const outside = await call('GET', '/sales/min-labour?itCode=GLD01&grossWt=25&labourPct=8');
    expect(outside.json()).toEqual({ message: null, minLabourPct: null });
  });

  it('U210: the cheque and card account help lists the desktop groups by name (TR_SALE.cs:18626, :18630)', async () => {
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','U210A','U210 BANK A','02'),($1,'01','01','U210B','U210 CARD B','19'),
              ($1,'01','01','U210C','U210 CASH C','03'),($1,'01','01','U210D','U210 PARTY D','10')`,
      tenantId,
    );
    try {
      const codes = async (kind: string) => {
        const res = await call('GET', `/sales/settlement-accounts?form=sale&kind=${kind}&q=U210`);
        expect(res.statusCode, res.body).toBe(200);
        return (res.json() as Array<{ code: string }>).map((r) => r.code);
      };
      // Cheque: AC_GR 02, 22, 03, 23; card: 02, 19, 22, 23; ordered by AC_NAME; a party (10) is in neither.
      expect(await codes('bank')).toEqual(['U210A', 'U210C']);
      expect(await codes('card')).toEqual(['U210A', 'U210B']);
      // Hallmark Sale's card row has no group 02 (TR_SALE_HM.cs:13317): the default form keeps it out.
      const hallmarkCard = await call('GET', '/sales/settlement-accounts?kind=card&q=U210');
      expect((hallmarkCard.json() as Array<{ code: string }>).map((r) => r.code)).toEqual([
        'U210B',
      ]);
      expect((await call('GET', '/sales/settlement-accounts?form=sale&kind=upi')).statusCode).toBe(
        400,
      );
    } finally {
      await exec(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" LIKE 'U210%'`, tenantId);
    }
  });

  it('G105: the Ord No help lists an order with its open advance', async () => {
    await exec(
      `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","ADV_AMT","HD_VCH_NO")
       VALUES ($1,'01','01',$2,'SOR','00077',$3::date,'CUST01','LOCAL CUSTOMER',5000,'00077')`,
      tenantId,
      YEAR,
      DAY,
    );
    // A sale already used 1,200 of the advance (SL_ORD_ADJ ORD_SIGN '-'): open ADV_AMT - AdjAmount = 3,800
    // (TR_SALE.cs:7302 AdjAmountR, :7339-7349).
    await exec(
      `INSERT INTO "SL_ORD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ORD_NO","ORD_LC","ORD_YRCD","ORD_DBCD","ORD_SIGN","ORD_AMT")
       VALUES ($1,'01','01',$2,'SL','00903',1,'00077','01',$2,'SOR','-',1200)`,
      tenantId,
      YEAR,
    );
    const help = await call('GET', '/sales/pending-orders');
    expect(help.statusCode, help.body).toBe(200);
    expect(help.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ordNo: '00077',
          ordBook: 'SOR',
          advAmt: 5000,
          adjAmt: 1200,
          openAmt: 3800,
        }),
      ]),
    );
  });

  it('B212: a Sales Order saved with a blank Customer Name stores the account name (TR_SALE_ORD.cs:9118, :10505-10509)', async () => {
    const order = (acName: string) => ({
      acCode: 'CUST04',
      acName,
      vchDate: DAY,
      taxRatePct: 0,
      lines: [
        {
          itCode: 'GLD01',
          designImageId: 'N',
          pcs: 1,
          grossWt: 2,
          netWt: 2,
          touch: 91.6,
          rate: 6000,
          components: [],
        },
      ],
    });
    const name = async (vchNo: number) =>
      (
        await rows<{ n: string | null }>(
          `SELECT "AC_NAME" n FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"=$2`,
          String(vchNo).padStart(5, '0'),
        )
      )[0]?.n;
    const blank = await call('POST', '/sales-orders?coBook=SOR', order(''));
    expect(blank.statusCode, blank.body).toBe(201);
    expect(await name(blank.json().vchNo)).toBe('STOCK CUSTOMER');
    // A typed name is the box's text, as the desktop saves it.
    const typed = await call('POST', '/sales-orders?coBook=SOR', order('WALK IN NAME'));
    expect(typed.statusCode, typed.body).toBe(201);
    expect(await name(typed.json().vchNo)).toBe('WALK IN NAME');
  });

  it('G07: a Sales Order whose cash passes CASH_LIMIT is refused with the desktop text', async () => {
    await exec(`UPDATE "CO_SET" SET "CASH_LIMIT"=1000 WHERE tenant_id=$1`, tenantId);
    try {
      const order = (advanceAmount: number) => ({
        acCode: 'CUST03',
        acName: 'LOCAL CUSTOMER',
        vchDate: DAY,
        advanceAmount,
        taxRatePct: 0,
        lines: [
          {
            itCode: 'GLD01',
            designImageId: 'N',
            pcs: 1,
            grossWt: 10,
            netWt: 10,
            touch: 91.6,
            rate: 6000,
            components: [],
          },
        ],
      });
      const count = async () =>
        Number(
          (
            await rows<{ n: number }>(
              `SELECT count(*)::int n FROM "SL_ORD_DATA" WHERE tenant_id=$1`,
            )
          )[0]!.n,
        );
      const before = await count();
      const refused = await call('POST', '/sales-orders?coBook=SOR', order(1500));
      expect(refused.statusCode, refused.body).toBe(400);
      expect(refused.json().message).toBe(
        'Cash Recieved Limit Amount = 1000 \r\nOld Ledr Value Is 0 \r\nAnd Total Cash Amount Is 1500 You Can Not Receive More Then Cash Limit ...',
      );
      expect(await count()).toBe(before);
      const saved = await call('POST', '/sales-orders?coBook=SOR', order(800));
      expect(saved.statusCode, saved.body).toBe(201);
      // The second order counts the first one's cash leg (DC_Main.cs:2149-2165 LedrCash).
      const again = await call('POST', '/sales-orders?coBook=SOR', order(300));
      expect(again.statusCode, again.body).toBe(400);
      expect(again.json().message).toContain('Old Ledr Value Is 800');
      // TR_SALE_ORD.cs:8967-8969 compares the cash plus AcCash whatever the order's cash: with the limit under the
      // party's 800 already received, an order without cash is refused too.
      await exec(`UPDATE "CO_SET" SET "CASH_LIMIT"=500 WHERE tenant_id=$1`, tenantId);
      const noCash = await call('POST', '/sales-orders?coBook=SOR', order(0));
      expect(noCash.statusCode, noCash.body).toBe(400);
      expect(noCash.json().message).toBe(
        'Cash Recieved Limit Amount = 500 \r\nOld Ledr Value Is 800 \r\nAnd Total Cash Amount Is 800 You Can Not Receive More Then Cash Limit ...',
      );
    } finally {
      await exec(`UPDATE "CO_SET" SET "CASH_LIMIT"=NULL WHERE tenant_id=$1`, tenantId);
    }
  });

  const savedSale = async (extra: Record<string, unknown>) => {
    const saved = await call('POST', '/sales', sale(extra));
    expect(saved.statusCode, saved.body).toBe(201);
    return String(saved.json().vchNo).padStart(5, '0');
  };

  it('B213: a tag-less line saves the item PR_CODE, RATE_TYPE and name as ITM_REMARK (TR_SALE.cs:12830-12833, :15443-15449)', async () => {
    await exec(
      `UPDATE "ITEM_MAST" SET "PR_CODE"='OR' WHERE tenant_id=$1 AND "IT_CODE"='GLD01'`,
      tenantId,
    );
    try {
      const plain = await savedSale({ acCode: 'CUST05', cashAmt: 61800, lines: [LINE] });
      const typed = await savedSale({
        acCode: 'CUST05',
        cashAmt: 61800,
        lines: [{ ...LINE, prCode: 'XX', remark: 'PRINT NAME' }],
      });
      const line = async (vchNo: string) =>
        (
          await rows(
            `SELECT "PR_CODE" pr,"RATE_TYPE" rt,"ITM_REMARK" rm FROM "SL_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_BOOK"='SL'`,
            vchNo,
          )
        )[0];
      expect(await line(plain)).toEqual({ pr: 'OR', rt: 'G', rm: 'GOLD 22K ORNAMENT' });
      // Values the grid carries win, as the desktop saves the cells.
      expect(await line(typed)).toEqual({ pr: 'XX', rt: 'G', rm: 'PRINT NAME' });
    } finally {
      await exec(
        `UPDATE "ITEM_MAST" SET "PR_CODE"=NULL WHERE tenant_id=$1 AND "IT_CODE"='GLD01'`,
        tenantId,
      );
    }
  });

  it('B128: a bill discount leaves TAX_DATA.NET_AMT before the discount and spreads tax and discount on the lines', async () => {
    // Lines 10 g and 5 g x 6,000 = 60,000 + 30,000 = 90,000; discount 1,000; tax 3% of 89,000 = 2,670, half 1,335.
    const vchNo = await savedSale({
      cashAmt: 91670,
      discountAmount: 1000,
      lines: [LINE, { ...LINE, grossWt: 5, netWt: 5 }],
    });
    const tax = await rows<{ sr: number; net: number; disc: number; tax: number }>(
      `SELECT "SR_NO"::int sr,"NET_AMT"::float net,"DISC_AMT"::float disc,"TAX_AMT"::float tax FROM "TAX_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
    // Ac_Tax.cs:92-96: SL_DATA.NET_AMT and DISC_AMT, TAX_AMT / 2 on each of SGST and CGST.
    expect(tax).toEqual([
      { sr: 1, net: 90000, disc: 1000, tax: 1335 },
      { sr: 2, net: 90000, disc: 1000, tax: 1335 },
    ]);
    const lines = await rows<{ net: number; tax: number; disc: number }>(
      `SELECT "NET_AMT"::float net,"IT_TAX_AMT"::float tax,"IT_DISC_AMT"::float disc FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
    // TR_SALE.cs:16138-16187: Math.Round(line NET_AMT x header / header NET_AMT, 2).
    expect(lines).toEqual([
      { net: 60000, tax: 1780, disc: 666.67 },
      { net: 30000, tax: 890, disc: 333.33 },
    ]);
  });

  it('B27: a company of type P writes Sale_Stk rows 1 against ITEM_MAST.AC_ITEM; any other the 3 rows (Ac_Stock.cs:104-116)', async () => {
    const stock = (vchNo: string) =>
      rows<{ sr: number; it: string; tag: string; srno: number; mrp: number }>(
        `SELECT "SR_NO"::int sr,"IT_CODE" it,"TAG_NO" tag,coalesce("VCH_SRNO",0)::int srno,coalesce("ITM_MRP",0)::float mrp
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        vchNo,
      );
    const plain = await savedSale({ acCode: 'CUST04', cashAmt: 61800, lines: [LINE] });
    expect(await stock(plain)).toEqual([{ sr: 3, it: 'GLD01', tag: 'N', srno: 0, mrp: 0 }]);
    await exec(`UPDATE "CO_MAST" SET "CO_TYPE"='P' WHERE tenant_id=$1`, tenantId);
    await exec(
      `UPDATE "ITEM_MAST" SET "AC_ITEM"='ACI01' WHERE tenant_id=$1 AND "IT_CODE"='GLD01'`,
      tenantId,
    );
    try {
      const typeP = await savedSale({ acCode: 'CUST04', cashAmt: 61800, lines: [LINE] });
      // :106: SR_NO 1, IT_CODE C.AC_ITEM, TAG_NO '', VCH_SRNO 0.
      expect(await stock(typeP)).toEqual([{ sr: 1, it: 'ACI01', tag: '', srno: 0, mrp: 0 }]);
    } finally {
      await exec(`UPDATE "CO_MAST" SET "CO_TYPE"=NULL WHERE tenant_id=$1`, tenantId);
    }
  });

  it('B342: an approval line is priced by the rates of today, and by those of the bill date when today has none', async () => {
    const [billDay, noRates] = [`${startYear}-06-20`, `${startYear}-06-21`];
    await exec(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
       VALUES ($1,'01','01',$2::date,1,'E1',57040)`,
      tenantId,
      billDay,
    );
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE","AC_CODE","IT_CODE","TAG_NO",
          "ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","RATE_TYPE","ISU_REC")
       VALUES ($1,'01','01',$2,'TUR','00072',1,1,$3::date,'CUST01','GLD01','N',1,6.4,6.4,91.6,'G','N')`,
      tenantId,
      YEAR,
      billDay,
    );
    const setToday = async (rate: number | null) => {
      await exec(
        `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "VCH_DATE"::date=$2::date`,
        tenantId,
        TODAY,
      );
      if (rate != null)
        await exec(
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
           VALUES ($1,'01','01',$2::date,1,'E1',$3)`,
          tenantId,
          TODAY,
          rate,
        );
    };
    const importedRate = async (vchDate: string) => {
      const got = await call(
        'GET',
        `/sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=00072&vchDate=${vchDate}`,
      );
      expect(got.statusCode, got.body).toBe(200);
      return got.json().lines[0].rate as number | undefined;
    };
    try {
      await setToday(71000);
      expect(await importedRate(billDay)).toBe(7100);
      await setToday(null);
      expect(await importedRate(billDay)).toBe(5704);
      expect(await importedRate(noRates)).toBeUndefined();
      const refused = await call(
        'GET',
        `/sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=00072&vchDate=20-06`,
      );
      expect(refused.statusCode).toBe(400);
    } finally {
      await setToday(71000); // as the tag scan case left it
      await exec(
        `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "VCH_DATE"::date=$2::date`,
        tenantId,
        billDay,
      );
      await exec(`DELETE FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00072'`, tenantId);
    }
  });

  it('B341: a rate with paise is multiplied as typed although ITM_RATE_ROF is 0 (TR_SALE.cs:10795-10811)', async () => {
    const [set] = await rows<{ rof: string | null }>(
      `SELECT "ITM_RATE_ROF"::text rof FROM "CO_SET" WHERE tenant_id=$1 LIMIT 1`,
    );
    await exec(`UPDATE "CO_SET" SET "ITM_RATE_ROF"=0 WHERE tenant_id=$1`, tenantId);
    try {
      // 20 g x 61.60 = 1,232; the rounded rate 62 gave 1,240.
      const vchNo = await savedSale({
        cashAmt: 1268.96,
        lines: [{ ...LINE, grossWt: 20, netWt: 20, rate: 61.6 }],
      });
      expect(
        await rows(
          `SELECT "ITM_RATE"::float rate,"ITM_AMT"::float amt FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          vchNo,
        ),
      ).toEqual([{ rate: 61.6, amt: 1232 }]);
    } finally {
      await exec(
        `UPDATE "CO_SET" SET "ITM_RATE_ROF"=$2::numeric WHERE tenant_id=$1`,
        tenantId,
        set!.rof,
      );
    }
  });

  it('B114/G107: an approval line imports its LBR_TYPE as stored, blank included, and the bill posts and reopens by it (TR_SALE.cs:20245-20257)', async () => {
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE","AC_CODE","IT_CODE","TAG_NO",
          "ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","LBR_PRC","LBR_TYPE","LBR_RATE","LBR_AMT","ISU_REC")
       VALUES ($1,'01','01',$2,'TUR','00071',1,1,$3::date,'CUST01','GLD01','N',1,10.25,10,91.6,0,'G',500,5125,'N'),
              ($1,'01','01',$2,'TUR','00071',2,2,$3::date,'CUST01','GLD01','N',1,5,5,91.6,0,'G',0,750,'N'),
              ($1,'01','01',$2,'TUR','00071',3,3,$3::date,'CUST01','GLD01','N',1,5.25,5,91.6,0,'',450,2250,'N'),
              ($1,'01','01',$2,'TUR','00071',4,4,$3::date,'CUST01','GLD01','N',1,4,4,91.6,0,'K',0,900,'N')`,
      tenantId,
      YEAR,
      DAY,
    );
    const imported = await call(
      'GET',
      `/sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=00071`,
    );
    expect(imported.statusCode, imported.body).toBe(200);
    const lines = imported.json().lines as Array<Record<string, unknown>>;
    // :20249 copies column 25 as stored, a blank one too; a zero LBR_RATE leaves the copied LBR_AMT (:20253-20257).
    expect(lines.map((l) => [l.labourType, l.labourRate, l.labourBasis, l.labourFixed])).toEqual([
      ['per_gram', 500, 'G', undefined],
      ['fixed', 0, 'G', 750],
      ['per_gram', 450, '', undefined],
      ['fixed', 0, 'K', 900],
    ]);
    const vchNo = await savedSale({
      lines: lines.map(
        ({ itName: _n, stones: _s, isuNo: _i, isuYrcd: _y, isuDbcd: _d, isuSrno: _r, ...l }) => ({
          ...l,
          rate: 6000,
        }),
      ),
    });
    const detail = () =>
      rows<{ t: string; rate: number; amt: number }>(
        `SELECT "LBR_TYPE" t,"LBR_RATE"::float rate,"LBR_AMT"::float amt FROM "SL_DETL"
          WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        vchNo,
      );
    // G: Math.Round(10.25 x 500, 0) = 5,125 on gross; the rate-less lines keep 750 and 900 with their LType beside them
    // (:15425 saves column 25 whatever priced the amount); the blank code is saved blank and priced by CommPassTotal's
    // default branch, (5 + 0 ghat) x 450 = 2,250 (:11099-11100), not by the company's G (5.25 x 450 = 2,362).
    const saved = await detail();
    expect(saved.map((r) => [r.t, r.rate, r.amt])).toEqual([
      ['G', 500, 5125],
      ['G', 0, 750],
      ['', 450, 2250],
      ['K', 0, 900],
    ]);
    // Reopen (TR_SALE.cs:21091-21096): column 25 comes back as stored, with the rate or the fixed amount.
    const read = await call('GET', `/sales/${vchNo}?coBook=SL`);
    expect(read.statusCode, read.body).toBe(200);
    const view = read.json();
    expect(view.lines.map((l: any) => [l.labourBasis, l.labourRate, l.labourAmount])).toEqual([
      ['G', 500, 5125],
      ['G', 0, 750],
      ['', 450, 2250],
      ['K', 0, 900],
    ]);
    // An unchanged save, as the screen sends a reopened row (lib/saleResidual.ts saleLineFromView, then
    // lib/lineRecalc.ts saleGridRowLabour): Making/g = LBR_RATE when not 0, else LbrAmt = LBR_AMT, and column 25 as
    // stored. Every SL_DETL labour cell is written back as it was.
    const put = await call('PUT', `/sales/${vchNo}`, {
      ...sale(),
      expectedVersion: view.version,
      lines: view.lines.map((l: any) => ({
        itCode: l.itCode,
        pcs: l.pcs,
        grossWt: l.grossWt,
        netWt: l.netWt,
        touch: l.touch,
        rate: l.rate,
        labourBasis: l.labourBasis,
        ...(l.labourRate
          ? { labourType: 'per_gram', labourRate: l.labourRate }
          : { labourType: 'fixed', labourFixed: l.labourAmount }),
      })),
    });
    expect(put.statusCode, put.body).toBe(200);
    expect(await detail()).toEqual(saved);
  });

  it('B120/B114/B36: a line posts its labour by its LBR_TYPE (G gross, K per kg) and writes that type', async () => {
    const vchNo = await savedSale({
      lines: [
        { ...LINE, grossWt: 10.25, labourType: 'per_gram', labourRate: 450, labourBasis: 'G' },
        { ...LINE, labourType: 'per_gram', labourRate: 45000, labourBasis: 'K' },
        { ...LINE, labourType: 'per_gram', labourRate: 450 },
      ],
    });
    const lines = await rows<{ type: string; rate: number; amt: number }>(
      `SELECT "LBR_TYPE" type,"LBR_RATE"::float rate,"LBR_AMT"::float amt FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
    // G: Math.Round(10.25 x 450, 0) = 4,612.5 -> 4,612 (half to even); K: 10 x 45,000 / 1000 = 450; N: 10 x 450.
    expect(lines).toEqual([
      { type: 'G', rate: 450, amt: 4612 },
      { type: 'K', rate: 45000, amt: 450 },
      { type: 'N', rate: 450, amt: 4500 },
    ]);
    const bad = await call(
      'POST',
      '/sales',
      sale({ lines: [{ ...LINE, labourType: 'per_gram', labourRate: 1, labourBasis: 'XY' }] }),
    );
    expect(bad.statusCode, bad.body).toBe(400);
  });

  it('B36/B229/B213/B231: a scanned tag saves its counter, design, size, print name and rate-less labour with its LType; an untagged line copies its weights to TAG_GWT / TAG_NWT', async () => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","TAG_NO","VCH_SRNO","IT_CODE",
          "ITM_PCS","ITM_GWT","ITM_OTH_WT","ITM_NWT","ITM_TOUCH","LBR_PRC","LBR_TYPE","LBR_RATE","LBR_AMT","ITM_MRP","ITM_RATE",
          "DESIGN_NO","ITM_SIZE","TBL_CODE","ITM_REMARK","APR_ISU","APP_TRFR")
       VALUES ($1,'01','01',$2,'TOP','09301',1,$3::date,'DSN000001',31,'GLD01',1,6.2,0.2,6,91.6,0,'K',0,750,0,0,'D8','8','001','','N','N'),
              ($1,'01','01',$2,'TOP','09301',2,$3::date,'DSN000002',32,'GLD01',1,4,0,4,91.6,0,'',0,0,0,0,'','','002','RING PRINT','N','N')`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE","TAG_NO",
          "VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09301',1,1,$3::date,'GLD01','DSN000001',31,'P','+',1,1,6.2,6),
              ($1,'01','01',$2,'TOP','09301',2,2,$3::date,'GLD01','DSN000002',32,'P','+',1,1,4,4)`,
      tenantId,
      YEAR,
      DAY,
    );
    const scan = async (tag: string, serial: number) => {
      const answer = await call(
        'GET',
        `/sales/tag-scan?tagNo=${tag}&vchSrno=${serial}&vchDate=${DAY}`,
      );
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json();
    };
    const first = await scan('DSN000001', 31);
    // :12513-12516 the tag's counter, design and size; :12487-12500 a blank ITM_REMARK prints the item name;
    // :12586-12592 LBR_TYPE K with no rate keeps its LBR_AMT.
    expect(first).toMatchObject({
      tblCode: '001',
      designNo: 'D8',
      itmSize: '8',
      remark: 'GOLD 22K ORNAMENT',
      labourCode: 'K',
      labourRate: 0,
      labourAmount: 750,
    });
    const second = await scan('DSN000002', 32);
    expect(second).toMatchObject({
      tblCode: '002',
      designNo: '',
      remark: 'RING PRINT',
      labourCode: '',
    });
    // The rows as the screen sends a scanned row (lib/saleTagScan.ts applySaleTagScan, lib/lineRecalc.ts
    // saleGridRowLabour): the tag's cells, the rate-less amount as fixed labour with the tag's LType; the second tag
    // has no LType, so its row keeps the company's G (TR_SALE.cs:9135).
    const tagged = (t: any) => ({
      itCode: t.itCode,
      tagNo: t.tagNo,
      vchSrno: t.vchSrno,
      pcs: t.pcs,
      grossWt: t.grossWt,
      lessWt: t.lessWt,
      netWt: t.netWt,
      touch: t.touch,
      rate: 6000,
      tblCode: t.tblCode || undefined,
      designNo: t.designNo || undefined,
      itmSize: t.itmSize || undefined,
      remark: t.remark || undefined,
      tagGrossWt: t.grossWt,
      tagNetWt: t.netWt,
    });
    const vchNo = await savedSale({
      lines: [
        { ...tagged(first), labourType: 'fixed', labourFixed: 750, labourBasis: 'K' },
        { ...tagged(second), labourType: 'per_gram', labourRate: 450, labourBasis: 'G' },
        { ...LINE, grossWt: 5.2, lessWt: 0.2, netWt: 5 },
      ],
    });
    const detail = await rows(
      `SELECT "TAG_NO" tag,"TBL_CODE" tbl,"DESIGN_NO" design,"ITM_SIZE" size,"ITM_REMARK" remark,"LBR_TYPE" lt,
              "LBR_RATE"::float rate,"LBR_AMT"::float amt,"TAG_GWT"::float tgw,"TAG_NWT"::float tnw
         FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
    // :15388-15399 TBL_CODE the tag's (a blank untagged cell '001'); :15402-15404 DESIGN_NO, ITM_SIZE; :15449 ITM_REMARK
    // the Print Name box; :15425-15427 LBR_TYPE / LBR_RATE / LBR_AMT as the cells hold them (G: Math.Round(4 x 450) =
    // 1,800); :15409-15417 TAG_GWT / TAG_NWT the tag's, or on the untagged line its Gr Wt 5.2 and Net Wt 5.
    expect(detail).toEqual([
      {
        tag: 'DSN000001',
        tbl: '001',
        design: 'D8',
        size: '8',
        remark: 'GOLD 22K ORNAMENT',
        lt: 'K',
        rate: 0,
        amt: 750,
        tgw: 6.2,
        tnw: 6,
      },
      {
        tag: 'DSN000002',
        tbl: '002',
        design: '',
        size: '',
        remark: 'RING PRINT',
        lt: 'G',
        rate: 450,
        amt: 1800,
        tgw: 4,
        tnw: 4,
      },
      {
        tag: 'N',
        tbl: '001',
        design: '',
        size: '',
        remark: 'GOLD 22K ORNAMENT',
        // A new row's column 25 is the company LBR_TYPE (the template's G, TR_SALE.cs:9135), saved with no labour.
        lt: 'G',
        rate: 0,
        amt: 0,
        tgw: 5.2,
        tnw: 5,
      },
    ]);
    // Sale_Stk copies DESIGN_NO and ITM_SIZE to the stock row (Ac_Stock.cs:114).
    const stock = await rows(
      `SELECT "ISR_NO"::int line,"TAG_NO" tag,"DESIGN_NO" design,"ITM_SIZE" size FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 AND "SR_NO"=3 ORDER BY "ISR_NO"`,
      vchNo,
    );
    expect(stock).toEqual([
      { line: 1, tag: 'DSN000001', design: 'D8', size: '8' },
      { line: 2, tag: 'DSN000002', design: '', size: '' },
      { line: 3, tag: 'N', design: '', size: '' },
    ]);
  });

  it('B228: a card or cheque account that is no AC_MAST code is refused with the desktop text and nothing is written', async () => {
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','CARD40','CARD A/C','19'),($1,'01','01','BANK40','HDFC BANK','02')`,
      tenantId,
    );
    const before = await saleCount();
    // 10 g x 6,000 = 60,000 + 3% GST 1,800 = 61,800. The typed text 'CARD A/C' is the account's name, not its code.
    const card = await call('POST', '/sales', sale({ cardAmt: 61800, cardAc: 'CARD A/C' }));
    expect(card.statusCode, card.body).toBe(400);
    // TR_SALE.cs:15040-15045, :15034-15039.
    expect(card.json().message).toBe(
      'Please Select Card Bank Account And Try Because Card Amt <> 0......',
    );
    const cheque = await call('POST', '/sales', sale({ chequeAmt: 61800, bankAc: 'xyz' }));
    expect(cheque.statusCode, cheque.body).toBe(400);
    expect(cheque.json().message).toBe(
      'Please Select Bank Account And Try Because Chq Rec Amt <> 0......',
    );
    expect(await saleCount()).toBe(before);
    // The codes the help picks: SL_DATA and the ledger carry them (Ac_Ledr.cs:116-122).
    const vchNo = await savedSale({
      cardAmt: 30000,
      cardAc: 'CARD40',
      chequeAmt: 31800,
      bankAc: 'BANK40',
    });
    const [head] = await rows(
      `SELECT "CARD_AC" card,"BANK_AC" bank FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      vchNo,
    );
    expect(head).toEqual({ card: 'CARD40', bank: 'BANK40' });
    const legs = await rows(
      `SELECT "AC_CODE" ac,sum("DR_AMT")::float dr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 AND "AC_CODE" IN ('CARD40','BANK40') GROUP BY 1 ORDER BY 1`,
      vchNo,
    );
    expect(legs).toEqual([
      { ac: 'BANK40', dr: 31800 },
      { ac: 'CARD40', dr: 30000 },
    ]);
  });

  it("G108: with EMP_AS_USER a new bill proposes the user's own employee (TR_SALE.cs:14110-14114, MS_OPNCOMP.cs:1438-1446)", async () => {
    const helps = async () => {
      const answer = await call('GET', '/sales/entry-helps');
      expect(answer.statusCode, answer.body).toBe(200);
      const body = answer.json() as {
        employee: unknown;
        hiddenColumns: string[];
        hiddenStoneColumns: string[];
      };
      return {
        ...body,
        hiddenColumns: [...body.hiddenColumns].sort(),
        hiddenStoneColumns: [...body.hiddenStoneColumns].sort(),
      };
    };
    // B157: the same answer carries the Sales cells company 01 hides — the installer's COL_MAST 'SALES' rows with
    // YES_NO 'N' (test/fixtures/desktop-template/COL_MAST.json, TR_SALE.cs:8963-8979 NextDm), upper-cased; without Lbr%,
    // which a company made on the web shows (owner decision, 31 Dec).
    const hiddenColumns = [
      'BAGWT',
      'COUNTER',
      'EMPCOD',
      'FINE',
      'GHT%',
      'GHTAMT',
      'GHTWT',
      'LDISC%',
      'LDISCAMT',
      'LOTNO',
      'MRP',
      'PRCOST',
      'RTWITH',
      'STYLE',
      'TOUCH',
      'WEST%',
    ].sort();
    // SAL-105: and the stone grid's own hidden cells, the 'TAG_IDTL' rows (TR_SALE.cs:8038-8053), LbrRate and LbrAmt among them.
    const hiddenStoneColumns = [
      'DISC%',
      'DISCAMT',
      'DMCODE',
      'DMCOLOR',
      'DMNAME',
      'DMORIGIN',
      'DMREMARK',
      'DMSFNO',
      'DMSIZE',
      'KRA%',
      'KRAMT',
      'KRAWT',
      'KRCON%',
      'KRLAMT',
      'KRLRATE',
      'KRNETAMT',
      'KRP/W',
      'KRRATE',
      'LBRAMT',
      'LBRRATE',
      'LEBNAME',
      'LESS%',
      'PCSWT',
      'PRAMT',
      'PRATE',
      'SFNO',
    ].sort();
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','007','COUNTER STAFF',$2)`,
      tenantId,
      LOGIN,
    );
    // The template's EMP_AS_USER is 'N': nothing is proposed, the screen keeps 001 (:14103-14108).
    // `edition` is the deployment's, this app's A (issue #480 D2: it gates the Lite walk of the hidden cells).
    // SAL-022, TR_SALE.cs:8963-8979: the installer's COL_NEW_NAME of each 'SALES' column, by its COL_NAME.
    const columnCaptions = Object.fromEntries(
      (
        await owner.$queryRawUnsafe<Array<{ name: string; caption: string }>>(
          `SELECT "COL_NAME" AS name,"COL_NEW_NAME" AS caption FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='SALES'`,
          tenantId,
        )
      ).map((row) => [row.name.trim().toUpperCase(), row.caption.trim()]),
    );
    expect(columnCaptions).toMatchObject({ LBRRATE: 'LbrRate', FINE: 'Fine' });
    expect(await helps()).toEqual({
      employee: null,
      hiddenColumns,
      hiddenStoneColumns,
      rowChange: false, // B265: the installer's SL_ROW_CHANGE is 'N' (MS_OPNCOMP.cs:673)
      rateUnfixOffered: false, // the box is a UAE company's (TR_SALE.cs:13741-13744)
      edition: 'A',
      upiTypes: [], // SAL-135: the UPI types saved so far (TR_SALE.cs:6983), none here
      columnCaptions,
      cashParty: 'WALKIN', // C13: this company's own cash party
    });
    await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`, tenantId);
    try {
      expect(await helps()).toEqual({
        employee: { empCode: '007', empName: 'COUNTER STAFF' },
        hiddenColumns,
        hiddenStoneColumns,
        rowChange: false,
        rateUnfixOffered: false,
        edition: 'A',
        upiTypes: [],
        columnCaptions,
        cashParty: 'WALKIN',
      });
    } finally {
      await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='N' WHERE tenant_id=$1`, tenantId);
    }
  });

  it("U209: the tag scan carries the tag's stones; a stone grid the operator changed is saved as typed, its blank row dropped, ISR_NO 1..n with the tag serial (TR_SALE.cs:12683-12712, :15546-15600)", async () => {
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','DIA01','ROUND DIAMOND','D','E1')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","TAG_NO","VCH_SRNO","IT_CODE",
          "ITM_PCS","ITM_GWT","ITM_OTH_WT","ITM_NWT","ITM_TOUCH","APR_ISU","APP_TRFR")
       VALUES ($1,'01','01',$2,'TOP','09401',1,$3::date,'STN000001',41,'GLD01',1,6.2,0.2,6,91.6,'N','N')`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE","TAG_NO",
          "VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09401',1,1,$3::date,'GLD01','STN000001',41,'P','+',1,1,6.2,6)`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","TAG_NO","VCH_SRNO",
          "IT_CODE","IT_TYPE","IT_PCS","IT_GWT","KR_WT","IT_CON_PRC","IT_CON_WT","IT_RATE_TYPE","IT_RATE","IT_AMT","IT_NET_AMT")
       VALUES ($1,'01','01',$2,'TOP','09401',1,1,$3::date,'STN000001',41,'DIA01','D',2,1,1,0.2,0.2,'',4000,4000,4000)`,
      tenantId,
      YEAR,
      DAY,
    );
    const answer = await call('GET', `/sales/tag-scan?tagNo=STN000001&vchSrno=41&vchDate=${DAY}`);
    expect(answer.statusCode, answer.body).toBe(200);
    const scan = answer.json();
    // :12683-12712: SELECT A.*,B.IT_NAME FROM BAR_IDTL for the tag and its serial.
    expect(scan.stones).toEqual([
      expect.objectContaining({
        IT_CODE: 'DIA01',
        IT_NAME: 'ROUND DIAMOND',
        IT_TYPE: 'D',
        IT_PCS: 2,
        IT_GWT: 1,
        IT_CON_PRC: 0.2,
        IT_CON_WT: 0.2,
        IT_RATE: 4000,
        IT_AMT: 4000,
        IT_NET_AMT: 4000,
      }),
    ]);
    // The screen's request after the operator changed the rate to 4500 and left a blank row (lib/saleStones.ts
    // saleStonesForSave keeps the blank row out; the writer drops it too, :15561).
    const vchNo = await savedSale({
      lines: [
        {
          itCode: 'GLD01',
          tagNo: 'STN000001',
          vchSrno: 41,
          pcs: 1,
          grossWt: 6.2,
          lessWt: 0.2,
          netWt: 6,
          touch: 91.6,
          rate: 6000,
          stones: [
            {
              IT_CODE: 'DIA01',
              IT_TYPE: 'D',
              IT_PCS: 2,
              IT_GWT: 1,
              KR_WT: 1,
              IT_CON_PRC: 0.2,
              IT_CON_WT: 0.2,
              IT_RATE_TYPE: '',
              IT_RATE: 4500,
              IT_AMT: 4500,
              IT_NET_AMT: 4500,
              ISR_NO: 1,
            },
            { IT_CODE: 'DIA01', IT_PCS: 0, IT_GWT: 0, IT_NET_AMT: 0, ISR_NO: 2 },
          ],
        },
      ],
    });
    const idtl = await rows(
      `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TAG_NO" tag,"VCH_SRNO"::int serial,"IT_CODE" it,"IT_PCS"::float pcs,
              "IT_GWT"::float gwt,"IT_RATE"::float rate,"IT_NET_AMT"::float net
         FROM "SL_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
      vchNo,
    );
    expect(idtl).toEqual([
      {
        sr: 1,
        isr: 1,
        tag: 'STN000001',
        serial: 41,
        it: 'DIA01',
        pcs: 2,
        gwt: 1,
        rate: 4500,
        net: 4500,
      },
    ]);
  });

  it("U209: an emptied stone grid on a tagged line writes no SL_IDTL row instead of the tag's own; typed rows carry the user; the stones change nothing else", async () => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","TAG_NO","VCH_SRNO","IT_CODE",
          "ITM_PCS","ITM_GWT","ITM_OTH_WT","ITM_NWT","ITM_TOUCH","APR_ISU","APP_TRFR")
       VALUES ($1,'01','01',$2,'TOP','09402',1,$3::date,'STN000002',42,'GLD01',1,6.2,0.2,6,91.6,'N','N')`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE","TAG_NO",
          "VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09402',1,1,$3::date,'GLD01','STN000002',42,'P','+',1,1,6.2,6)`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "BAR_IDTL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","TAG_NO","VCH_SRNO",
          "IT_CODE","IT_TYPE","IT_PCS","IT_GWT","IT_RATE","IT_AMT","IT_NET_AMT")
       VALUES ($1,'01','01',$2,'TOP','09402',1,1,$3::date,'STN000002',42,'DIA01','D',2,1,4000,4000,4000)`,
      tenantId,
      YEAR,
      DAY,
    );
    const tagged = {
      itCode: 'GLD01',
      tagNo: 'STN000002',
      vchSrno: 42,
      pcs: 1,
      grossWt: 6.2,
      lessWt: 0.2,
      netWt: 6,
      touch: 91.6,
      rate: 6000,
    };
    // The operator blanked the tag's stone row: the screen sends an empty grid it typed (lib/saleStones.ts).
    const emptied = await savedSale({ lines: [{ ...tagged, stones: [], stonesTyped: true }] });
    const none = await rows(
      `SELECT count(*)::int n FROM "SL_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      emptied,
    );
    expect(none[0]!.n).toBe(0);

    // The same untagged bill saved twice, once with a typed stone row (Oth Amt already carries its 500 on both): the
    // stone row is the only difference, and it carries the user (:15598).
    const line = { ...LINE, otherAmount: 500 };
    const stone = {
      IT_CODE: 'DIA01',
      IT_TYPE: 'D',
      IT_PCS: 1,
      IT_GWT: 0.5,
      KR_WT: 0.5,
      IT_CON_PRC: 0.2,
      IT_CON_WT: 0.1,
      IT_RATE_TYPE: '',
      IT_RATE: 1000,
      IT_AMT: 500,
      IT_NET_AMT: 500,
      ISR_NO: 1,
    };
    const plain = await savedSale({ lines: [line] });
    const withStone = await savedSale({ lines: [{ ...line, stones: [stone], stonesTyped: true }] });
    const typed = await rows(
      `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TAG_NO" tag,"IT_CODE" it,"MAIN_USER" usr FROM "SL_IDTL"
        WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      withStone,
    );
    // TAG_NO is the grid cell, blank on an untagged line (:15585; only SL_DETL writes 'N', :15390).
    expect(typed).toEqual([{ sr: 1, isr: 1, tag: '', it: 'DIA01', usr: LOGIN }]);
    const KEYS = new Set([
      'row_id',
      'VCH_NO',
      'HD_VCH_NO',
      'VCH_TIME',
      'LEDR_KEY',
      'ENTRY_TIME',
      'created_at',
      'updated_at',
      'version',
    ]);
    // B257: the one field the stones do change is SL_DETL.KR_NET_WT, KrNwt = Gr Wt - sum(round(KrWt x Con %, 3))
    // (NextDm TR_SALE.cs:8487-8507, :8545-8566): 10 - 0.5 x 0.2 = 9.900 against 10 on the plain bill. It is checked on
    // its own and left out of the "nothing else" comparison below, with the stock row's KR_NWT, which Sale_Stk copies
    // from A.KR_NET_WT (NextDm Ac_Stock.cs:100-114).
    const krNet = async (vchNo: string) =>
      (
        await rows<{ kr: number; stk: number }>(
          `SELECT d."KR_NET_WT"::float kr, s."KR_NWT"::float stk FROM "SL_DETL" d
             JOIN "MAIN_STOCK" s ON s.tenant_id=d.tenant_id AND s."CO_BOOK"=d."CO_BOOK" AND s."VCH_NO"=d."VCH_NO"
            WHERE d.tenant_id=$1 AND d."CO_BOOK"='SL' AND d."VCH_NO"=$2`,
          vchNo,
        )
      ).map((r) => [r.kr, r.stk]);
    expect(await krNet(plain)).toEqual([[10, 10]]);
    expect(await krNet(withStone)).toEqual([[9.9, 9.9]]);
    const shape = async (table: string, vchNo: string) =>
      (
        await rows<Record<string, unknown>>(
          `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          vchNo,
        )
      )
        .map((r) =>
          JSON.stringify(
            Object.fromEntries(
              Object.entries(r)
                .filter(
                  ([k]) =>
                    !KEYS.has(k) &&
                    !(table === 'SL_DETL' && k === 'KR_NET_WT') &&
                    !(table === 'MAIN_STOCK' && k === 'KR_NWT'),
                )
                .sort(),
            ),
          ),
        )
        .sort();
    for (const table of ['SL_DATA', 'SL_DETL', 'AC_DATA', 'MAIN_STOCK', 'TAX_DATA', 'ROJ_MEL_DATA'])
      expect(await shape(table, withStone), table).toEqual(await shape(table, plain));
  });
});
