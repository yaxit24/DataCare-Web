import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-T4: the Wh Sales links, through HTTP on a web-provisioned company. Expected values are the desktop's own
 * statements, not the web's output:
 * - B05 / G12: F1 on the tag column with no IsuNo lists the party's order-reserved tags whose order line is not
 *   delivered (TR_WH_SALE.cs:10295); the pick puts the order's VCH_NO / CO_YEAR / CO_BOOK / OLD_SRNO into cols
 *   42/80/81/82 (:10317-10330 → RATE_CUT_ISU.ISU_*, :13138); the save sets SL_ORD_DETL.TAG_SALE = 'Y' through that
 *   link (:13341) and the delete sets it back to 'N' (:13571) and marks the tag APR_ISU 'Y', APP_TRFR 'N' (:13575-13577).
 * - G11: the IsuNo help lists open APR ISU vouchers (:16224), the import gives their open lines (:16576); the save sets
 *   APR_DETL.ISU_REC = 'Y' and BAR_DETL.APR_ISU = 'N' (:13343-13345), the delete reverses both (:13573-13575).
 * - G13: the "Q" help lists WH QUOT vouchers (:17440); an approval-issued quotation tag refuses the import with the
 *   desktop text (:17703); the sale consumes the quotation's rows (:13360-13365).
 * - U14: F1 on West % saves TOUCH_MAST (AC_TOUCH = the line touch, AC_WEST = typed) and says "Touch Update..."
 *   (:10364, :10382); a second F1 on Lbr Rate changes only AC_LBR_RATE (:10379).
 * - WP-T4F (B129): the approval statements name book '018' (:13343, :13573) and the "Q" help book '434' (:17440); a
 *   web company numbers its own books, so both rules are held by what the book is (APR ISU, WH QUOT). A bill with no
 *   date takes the shop's day (MsSysDate = Now, MS_OPNCOMP.cs:1366). Tour Sale keeps out of these statements:
 *   tourSaleLinks.routes.db.test.ts.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-links-db';
const PASSWORD = 'Wholesale-Links!2026';
const SECRET = 'wholesale-links-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Wh Sales order, approval and quotation links (WP-T4)', () => {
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
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) =>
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
  const remove = async (vchNo: string) => {
    const view = await call('GET', `/wholesale-sales/${vchNo}?coBook=WHS`);
    expect(view.statusCode, view.body).toBe(200);
    const deleted = await call(
      'DELETE',
      `/wholesale-sales/${vchNo}?expectedVersion=${view.json().version}`,
      { book: 'WHS' },
    );
    expect(deleted.statusCode, deleted.body).toBe(200);
  };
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

  it('B05/G12: an order-reserved tag is listed, sold through its order link, and given back on delete', async () => {
    // Order 00001 line 1 of the party, with tag ORD00001 reserved for it; a delivered line of another order.
    await exec(
      `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "AC_CODE","IT_CODE","IT_TYPE","TAG_SALE")
       VALUES ($1,'01','01',$2,'SOR','00001',1,1,'WHCUST','LR916','G','N'),
              ($1,'01','01',$2,'SOR','00002',1,1,'WHCUST','LR916','G','Y')`,
      tenantId,
      YEAR,
    );
    const order = (no: string) => ({
      ORD_NO: no,
      ORD_YRCD: YEAR,
      ORD_DBCD: 'SOR',
      ORD_SRNO: 1,
      ORD_AC: 'WHCUST',
    });
    await tag('ORD00001', 1001, order('00001'));
    await tag('ORD00002', 1002, order('00002'));
    await tag('FREE0001', 1003);

    const help = await call('GET', '/wholesale-sales/help/order-tags?acCode=WHCUST&coBook=WHS');
    expect(help.statusCode, help.body).toBe(200);
    expect(help.json()).toEqual([
      expect.objectContaining({
        ordNo: '00001',
        tagNo: 'ORD00001',
        itCode: 'LR916',
        ordYear: YEAR,
        ordBook: 'SOR',
        ordSrNo: 1,
        vchSrno: 1001,
        partyName: 'Wholesale Customer',
      }),
    ]);
    const other = await call('GET', '/wholesale-sales/help/order-tags?acCode=OTHER&coBook=WHS');
    expect(other.json()).toEqual([]);

    const saved = await call(
      'POST',
      '/wholesale-sales',
      sale([{ tagNo: 'ORD00001', isuRef: { yrcd: YEAR, dbcd: 'SOR', no: '00001', srno: 1 } }]),
    );
    expect(saved.statusCode, saved.body).toBe(201);
    const vchNo = voucherNo(saved);
    expect(
      await one(
        `SELECT "ISU_NO","ISU_YRCD","ISU_DBCD","ISU_SRNO"::float8 srno FROM "RATE_CUT_ISU"
          WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        vchNo,
      ),
    ).toEqual({ ISU_NO: '00001', ISU_YRCD: YEAR, ISU_DBCD: 'SOR', srno: 1 });
    const orderLine = (no: string) =>
      one(`SELECT "TAG_SALE" FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2`, no);
    expect(await orderLine('00001')).toEqual({ TAG_SALE: 'Y' });
    expect(await orderLine('00002')).toEqual({ TAG_SALE: 'Y' });
    // Delivered: the help no longer offers it.
    expect(
      (await call('GET', '/wholesale-sales/help/order-tags?acCode=WHCUST&coBook=WHS')).json(),
    ).toEqual([]);

    await remove(vchNo);
    expect(await orderLine('00001')).toEqual({ TAG_SALE: 'N' });
    expect(
      await one(
        `SELECT "APR_ISU","APP_TRFR" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='ORD00001'`,
      ),
    ).toEqual({ APR_ISU: 'Y', APP_TRFR: 'N' });
    // An untouched tag of the same company keeps its flags.
    expect(
      await one(`SELECT "APR_ISU" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='FREE0001'`),
    ).toEqual({ APR_ISU: null });
  });

  it('G11: an approval-issued tag is imported, billed and given back on delete; a billed line is refused', async () => {
    await tag('APR00001', 2001, { APR_ISU: 'Y' });
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE",
         "TBL_CODE","ISU_REC","IT_TYPE")
       VALUES ($1,'01','01',$2,'TUR','00007',1,1,$3::date,'WHCUST','LR916','APR00001',2001,1,10,10,91.6,9.16,
               '001','N','G')`,
      tenantId,
      YEAR,
      DAY,
    );
    const help = await call('GET', '/wholesale-sales/help/approvals');
    expect(help.statusCode, help.body).toBe(200);
    expect(help.json()).toEqual([
      expect.objectContaining({ vchNo: '00007', year: YEAR, book: 'TUR', tagQty: 1 }),
    ]);
    const imported = await call(
      'GET',
      `/wholesale-sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=7`,
    );
    expect(imported.statusCode, imported.body).toBe(200);
    expect(imported.json()).toMatchObject({
      found: true,
      acCode: 'WHCUST',
      acName: 'Wholesale Customer',
      lines: [
        {
          TAG_NO: 'APR00001',
          VCH_SRNO: 2001,
          IT_CODE: 'LR916',
          TBL_CODE: '001',
          ITM_FINE: 9.16,
          isuNo: '00007',
          isuYear: YEAR,
          isuBook: 'TUR',
          isuSrNo: 1,
        },
      ],
    });
    const line = {
      tagNo: 'APR00001',
      vchSrno: 2001,
      isuRef: { yrcd: YEAR, dbcd: 'TUR', no: '00007', srno: 1 },
    };
    // Another party may not bill this party's approval.
    const foreign = await call('POST', '/wholesale-sales', sale([line], { acCode: 'OTHER' }));
    expect(foreign.statusCode, foreign.body).toBe(400);
    expect(foreign.json().message).toMatch(/belongs to another party/);

    const saved = await call('POST', '/wholesale-sales', sale([line]));
    expect(saved.statusCode, saved.body).toBe(201);
    const vchNo = voucherNo(saved);
    const approval = () =>
      one(`SELECT "ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00007'`);
    const bar = () =>
      one(`SELECT "APR_ISU","APP_TRFR" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='APR00001'`);
    expect(await approval()).toEqual({ ISU_REC: 'Y' });
    expect(await bar()).toMatchObject({ APR_ISU: 'N' });
    expect((await call('GET', '/wholesale-sales/help/approvals')).json()).toEqual([]);

    // The same approval line cannot be billed twice, and the refusal writes nothing.
    const count = async () =>
      Number(
        (
          await one(
            `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS'`,
          )
        ).n,
      );
    const before = await count();
    const twice = await call('POST', '/wholesale-sales', sale([line]));
    expect(twice.statusCode, twice.body).toBe(400);
    expect(twice.json().message).toMatch(/is not open/);
    expect(await count()).toBe(before);

    await remove(vchNo);
    expect(await approval()).toEqual({ ISU_REC: 'N' });
    expect(await bar()).toEqual({ APR_ISU: 'Y', APP_TRFR: 'N' });
  });

  it('G13: a quotation is listed, refused while a tag is out on approval, and consumed by the bill', async () => {
    await tag('QUO00001', 3001);
    const quote = await call('POST', '/wholesale-quotations', {
      coBook: 'WHQ',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      vchDesc: 'Quoted',
      lines: [{ tagNo: 'QUO00001', vchSrno: 3001, itCode: 'LR916', grossWt: 10, touch: 91.6 }],
      fineRate: 6500,
      settleCrFine: 9.16,
    });
    expect(quote.statusCode, quote.body).toBe(201);
    const qtNo = voucherNo(quote);
    const list = await call('GET', '/wholesale-sales/help/quotations');
    expect(list.json()).toEqual([
      expect.objectContaining({ vchNo: qtNo, book: 'WHQ', vchDesc: 'Quoted' }),
    ]);

    await exec(
      `UPDATE "BAR_DETL" SET "APR_ISU"='Y' WHERE tenant_id=$1 AND "TAG_NO"='QUO00001'`,
      tenantId,
    );
    const refused = await call('GET', `/wholesale-sales/quotation-import?qtBook=WHQ&qtNo=${qtNo}`);
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe(
      'This Tag Is Apr Isu After Sales Quatation Genrate Pleas Return Tag No First In Apr Return Tag No = QUO00001 Then Try...',
    );
    await exec(
      `UPDATE "BAR_DETL" SET "APR_ISU"='N' WHERE tenant_id=$1 AND "TAG_NO"='QUO00001'`,
      tenantId,
    );
    const imported = await call('GET', `/wholesale-sales/quotation-import?qtBook=WHQ&qtNo=${qtNo}`);
    expect(imported.statusCode, imported.body).toBe(200);
    expect(imported.json()).toMatchObject({ acCode: 'WHCUST', lines: [{ tagNo: 'QUO00001' }] });

    const saved = await call(
      'POST',
      '/wholesale-sales',
      sale([{ tagNo: 'QUO00001', vchSrno: 3001 }], { quotation: { coBook: 'WHQ', vchNo: qtNo } }),
    );
    expect(saved.statusCode, saved.body).toBe(201);
    for (const table of ['RATE_CUT_DATA', 'RATE_CUT_ISU', 'RATE_CUT_REC', 'SL_IDTL'])
      expect(
        await one(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='WHQ'`),
        table,
      ).toEqual({ n: 0 });
    // A non-quotation book is never deleted from.
    const wrong = await call(
      'POST',
      '/wholesale-sales',
      sale([{ itCode: 'LR916', grossWt: 10, touch: 91.6 }], {
        quotation: { coBook: 'WHS', vchNo: voucherNo(saved) },
      }),
    );
    expect(wrong.statusCode, wrong.body).toBe(400);
    expect(
      await one(
        `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        voucherNo(saved),
      ),
    ).toEqual({ n: 1 });
  });

  it('B129: an approval line is billed and given back on its own book, whichever Approval Issue book it is', async () => {
    // TR_WH_SALE.cs:13343 and :13573 add `AND APR_DETL.CO_BOOK = '018'` to the APR_DETL update: the standard template's
    // one Approval Issue book (MAIN_BOOK 'APR ISU'), so a line of another book is never touched. A web company numbers
    // its own books (TUR here, desktop-adaptations.md "Wh Sales approval and quotation books"; the engineering
    // standards forbid literal book codes), so the rule names the book by what it is: the line's own Approval Issue
    // book, matched on year, book, number and line. A second Approval Issue book (TU2) holds the same voucher number
    // and line: billing the TU2 line leaves the TUR line (billed 'Y' elsewhere) as it was, on save and on delete.
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT",
         "ITM_TYPE","BOOK_TBL_NAME")
       SELECT tenant_id,"CO_CODE","LC_CODE",'TU2','Approval Issue 2',"BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","ITM_TYPE",
              "BOOK_TBL_NAME"
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='TUR'`,
      tenantId,
    );
    const approvalLine = (book: string, tagNo: string, srno: number, billed: string) =>
      exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE",
           "TBL_CODE","ISU_REC","IT_TYPE")
         VALUES ($1,'01','01',$2,$3,'00009',1,1,$4::date,'WHCUST','LR916',$5,$6,1,10,10,91.6,9.16,
                 '001',$7,'G')`,
        tenantId,
        YEAR,
        book,
        DAY,
        tagNo,
        srno,
        billed,
      );
    await tag('TUR00009', 2601);
    await tag('TU200009', 2602);
    await approvalLine('TUR', 'TUR00009', 2601, 'Y');
    await approvalLine('TU2', 'TU200009', 2602, 'N');
    const billed = async () =>
      (
        (await owner.$queryRawUnsafe(
          `SELECT "CO_BOOK","ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "VCH_NO"='00009' ORDER BY "CO_BOOK"`,
          tenantId,
        )) as Array<{ CO_BOOK: string; ISU_REC: string }>
      ).map((row) => `${row.CO_BOOK}:${row.ISU_REC}`);
    expect(await billed()).toEqual(['TU2:N', 'TUR:Y']);
    const saved = await call(
      'POST',
      '/wholesale-sales',
      sale([
        {
          tagNo: 'TU200009',
          vchSrno: 2602,
          isuRef: { yrcd: YEAR, dbcd: 'TU2', no: '00009', srno: 1 },
        },
      ]),
    );
    expect(saved.statusCode, saved.body).toBe(201);
    expect(await billed()).toEqual(['TU2:Y', 'TUR:Y']);
    await remove(voucherNo(saved));
    expect(await billed()).toEqual(['TU2:N', 'TUR:Y']);
  });

  it('B129: the Q help lists Wh Quotation books only (the desktop reads book 434)', async () => {
    // TR_WH_SALE.cs:17436-17441: `RATE_CUT_DATA ... AND A.CO_BOOK = '434'`, the one Wh Quotation book (MAIN_BOOK
    // 'WH QUOT'; WHQ in a web company). A Wh Sales voucher of the same location and year is never listed, nor can it
    // be imported as a quotation.
    await tag('QLS00001', 3501);
    const sold = await call('POST', '/wholesale-sales', sale([{ tagNo: 'QLS00001' }]));
    expect(sold.statusCode, sold.body).toBe(201);
    const quote = await call('POST', '/wholesale-quotations', {
      coBook: 'WHQ',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      vchDesc: 'Listed',
      lines: [{ itCode: 'LR916', grossWt: 10, touch: 91.6 }],
      fineRate: 6500,
      settleCrFine: 9.16,
    });
    expect(quote.statusCode, quote.body).toBe(201);
    const list = await call('GET', '/wholesale-sales/help/quotations');
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json()).toEqual([
      expect.objectContaining({ vchNo: voucherNo(quote), book: 'WHQ', vchDesc: 'Listed' }),
    ]);
    const notQuotation = await call(
      'GET',
      `/wholesale-sales/quotation-import?qtBook=WHS&qtNo=${voucherNo(sold)}`,
    );
    expect(notQuotation.statusCode, notQuotation.body).toBe(400);
    expect(notQuotation.json().message).toMatch(/use the wholesale sale workflow/);
    await remove(voucherNo(sold));
  });

  it('B129: a bill with no date takes the shop day in the business time zone, not the server day', async () => {
    // MsSysDate = Now (MS_OPNCOMP.cs:1366) is the voucher date of a new Wh Sales bill. The server runs in UTC, so the
    // shop's day is read in BUSINESS_TIME_ZONE (WP-X3). Of Kiritimati (UTC+14) and Pago Pago (UTC-11) one is always
    // on another calendar day than UTC; that zone is the shop's here, and its day (worked out below with Intl, not
    // with the writer's clock) is what the voucher must carry.
    const dayIn = (zone: string) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    const utcDay = new Date().toISOString().slice(0, 10);
    const inYear = (day: string) => day >= `${startYear}-04-01` && day <= `${startYear + 1}-03-31`;
    const zone = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].find(
      (z) => dayIn(z) !== utcDay && inYear(dayIn(z)),
    );
    // Only in the hours around 1 April does the other day fall outside the session's year: nothing to compare then.
    if (!zone) return;
    const wanted = dayIn(zone);
    await tag('DAT00001', 3801);
    const previous = process.env.BUSINESS_TIME_ZONE;
    process.env.BUSINESS_TIME_ZONE = zone;
    const saved = await (async () => {
      try {
        return await call('POST', '/wholesale-sales', {
          ...sale([{ tagNo: 'DAT00001' }]),
          vchDate: undefined,
        });
      } finally {
        if (previous === undefined) delete process.env.BUSINESS_TIME_ZONE;
        else process.env.BUSINESS_TIME_ZONE = previous;
      }
    })();
    expect(saved.statusCode, saved.body).toBe(201);
    expect(
      await one(
        `SELECT left("VCH_DATE"::text,10) AS day FROM "RATE_CUT_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        voucherNo(saved),
      ),
    ).toEqual({ day: wanted });
    await remove(voucherNo(saved));
  });

  it('U14: F1 on West % and Lbr Rate saves the party-item touch master', async () => {
    const west = await call('POST', '/wholesale-sales/touch', {
      acCode: 'WHCUST',
      itCode: 'LR916',
      column: 'west',
      value: '1.5',
      touch: '91.6',
    });
    expect(west.statusCode, west.body).toBe(200);
    expect(west.json()).toEqual({ message: 'Touch Update...' });
    const row = () =>
      one(
        `SELECT "AC_TOUCH"::float8 t,"AC_WEST"::float8 w,"AC_LBR_RATE"::float8 l FROM "TOUCH_MAST"
          WHERE tenant_id=$1 AND "AC_CODE"='WHCUST' AND "AC_IT_CODE"='LR916'`,
      );
    expect(await row()).toEqual({ t: 91.6, w: 1.5, l: 0 });
    await call('POST', '/wholesale-sales/touch', {
      acCode: 'WHCUST',
      itCode: 'LR916',
      column: 'labour',
      value: 450,
    });
    expect(await row()).toEqual({ t: 91.6, w: 1.5, l: 450 });
    const bad = await call('POST', '/wholesale-sales/touch', {
      acCode: 'WHCUST',
      itCode: 'LR916',
      column: 'rate',
      value: 1,
    });
    expect(bad.statusCode).toBe(400);
  });
});
