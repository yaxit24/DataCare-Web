import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { postWholesaleSale } from '../src/modules/sales/rateCut.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { cloneRows } from './support/linkLifecycle.js';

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
 * - WP-T4F (B129): the approval statements name book '018' (:13343, :13573) and the "Q" help book '434' (:17440). A web
 *   company numbers its own books, so each is the company's own: the desktop's number when it has that book, else the
 *   first book of the class (`resolveStandardBookTx`). A second Approval Issue or Wh Quotation book is never billed,
 *   reopened, listed or consumed. A bill with no date takes the shop's day (MsSysDate = Now, MS_OPNCOMP.cs:1366). Tour
 *   Sale has statements of its own: tourSaleLinks.routes.db.test.ts; Rate Cut shares these: rateCutLinks.routes.db.test.ts.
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
      // No approval line holds the tag, so the delete leaves it off approval, as Approval Adj would mark it; the desktop
      // marks it 'Y' (TR_WH_SALE.cs:13571-13577; shared/approvalTagFlag.ts, owner decision 2 Jan 2027).
    ).toEqual({ APR_ISU: 'N', APP_TRFR: 'N' });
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
         "TBL_CODE","ISU_REC","IT_TYPE","BOOK_NAME")
       VALUES ($1,'01','01',$2,'TUR','00007',1,1,$3::date,'WHCUST','LR916','APR00001',2001,1,10,10,91.6,9.16,
               '001','N','G','APR ISU')`,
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

  /** A book of another number and the same class as `like`, created after it (so after it in BOOK_DATA's own order). */
  const addBook = (coBook: string, like: string, name: string) =>
    cloneRows(owner, 'BOOK_DATA', `tenant_id=$1 AND "CO_BOOK"=$2`, [tenantId, like], {
      CO_BOOK: coBook,
      BOOK_NAME: name,
    });
  const dropBook = (coBook: string) =>
    exec(`DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, tenantId, coBook);

  it('B129: only the company’s Approval Issue book is billed and given back; a second one is left as it is', async () => {
    // TR_WH_SALE.cs:13343 and :13573 add `AND APR_DETL.CO_BOOK = '018'` to the APR_DETL update: the template's one
    // Approval Issue book, so a line of another book is never touched, though the IsuNo help lists every APR ISU book
    // (:16224) and the line can be imported. A web company numbers its own books (TUR here; the engineering standards
    // forbid literal book codes), so the one book is the desktop's number when the company has it, else its first
    // Approval Issue book. A second one (TU2, created after TUR) is named by a bill and stays as it was.
    await addBook('TU2', 'TUR', 'Approval Issue 2');
    const approvalLine = (book: string, voucher: string, tagNo: string, srno: number) =>
      exec(
        `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE",
           "TBL_CODE","ISU_REC","IT_TYPE")
         VALUES ($1,'01','01',$2,$3,$4,1,1,$5::date,'WHCUST','LR916',$6,$7,1,10,10,91.6,9.16,'001','N','G')`,
        tenantId,
        YEAR,
        book,
        voucher,
        DAY,
        tagNo,
        srno,
      );
    const isuRec = async (book: string, voucher: string) =>
      (
        await one(
          `SELECT "ISU_REC" FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          book,
          voucher,
        )
      ).ISU_REC;
    const sell = async (book: string, voucher: string, tagNo: string, srno: number) => {
      const saved = await call(
        'POST',
        '/wholesale-sales',
        sale([
          {
            tagNo,
            vchSrno: srno,
            isuRef: { yrcd: YEAR, dbcd: book, no: voucher, srno: 1 },
          },
        ]),
      );
      expect(saved.statusCode, saved.body).toBe(201);
      return voucherNo(saved);
    };
    for (const [book, voucher, tagNo, srno] of [
      ['TUR', '00009', 'TUR00009', 2601],
      ['TU2', '00009', 'TU200009', 2602],
    ] as const) {
      await tag(tagNo, srno, { APR_ISU: 'Y' });
      await approvalLine(book, voucher, tagNo, srno);
    }

    // A bill naming the second book's line leaves it open on save; billed elsewhere, it stays billed through the delete.
    const second = await sell('TU2', '00009', 'TU200009', 2602);
    expect(await isuRec('TU2', '00009')).toBe('N');
    expect(await isuRec('TUR', '00009')).toBe('N');
    await exec(
      `UPDATE "APR_DETL" SET "ISU_REC"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='TU2' AND "VCH_NO"='00009'`,
      tenantId,
    );
    await remove(second);
    expect(await isuRec('TU2', '00009')).toBe('Y');

    // The company's own book is billed and given back.
    const own = await sell('TUR', '00009', 'TUR00009', 2601);
    expect(await isuRec('TUR', '00009')).toBe('Y');
    expect(await isuRec('TU2', '00009')).toBe('Y');
    await remove(own);
    expect(await isuRec('TUR', '00009')).toBe('N');
    expect(await isuRec('TU2', '00009')).toBe('Y');

    // The desktop's own number is the book when the company has it: book 018 (created after TUR) takes TUR's place.
    await addBook('018', 'TUR', 'Approval Issue 018');
    for (const [book, voucher, tagNo, srno] of [
      ['018', '00011', 'T01800011', 2603],
      ['TUR', '00011', 'TUR00011', 2604],
    ] as const) {
      await tag(tagNo, srno, { APR_ISU: 'Y' });
      await approvalLine(book, voucher, tagNo, srno);
    }
    const turBill = await sell('TUR', '00011', 'TUR00011', 2604);
    expect(await isuRec('TUR', '00011')).toBe('N');
    await remove(turBill);
    const desktopBill = await sell('018', '00011', 'T01800011', 2603);
    expect(await isuRec('018', '00011')).toBe('Y');
    expect(await isuRec('TUR', '00011')).toBe('N');
    await remove(desktopBill);
    expect(await isuRec('018', '00011')).toBe('N');
    await dropBook('018');
  });

  it('B129: the Q help lists the company’s Wh Quotation book only; a second one is neither imported nor consumed', async () => {
    // TR_WH_SALE.cs:17436-17441: `RATE_CUT_DATA ... AND A.CO_BOOK = '434'`, the template's one Wh Quotation book. A
    // Wh Sales voucher is never listed (a book of another class). The company's own book is the desktop's number when
    // it has it, else its first Wh Quotation book (WHQ here); a second one (WQ2, created after it) is not listed, its
    // quotation cannot be imported and a bill naming it is refused, leaving the quotation where it is.
    await addBook('WQ2', 'WHQ', 'Wh Quotation 2');
    await tag('QLS00001', 3501);
    const sold = await call('POST', '/wholesale-sales', sale([{ tagNo: 'QLS00001' }]));
    expect(sold.statusCode, sold.body).toBe(201);
    const quoteIn = async (coBook: string, vchDesc: string) => {
      const quote = await call('POST', '/wholesale-quotations', {
        coBook,
        vchDate: DAY,
        acCode: 'WHCUST',
        itType: 'G',
        vchDesc,
        lines: [{ itCode: 'LR916', grossWt: 10, touch: 91.6 }],
        fineRate: 6500,
        settleCrFine: 9.16,
      });
      expect(quote.statusCode, quote.body).toBe(201);
      return voucherNo(quote);
    };
    const own = await quoteIn('WHQ', 'Listed');
    const extra = await quoteIn('WQ2', 'Not listed');
    const listed = async () => (await call('GET', '/wholesale-sales/help/quotations')).json();
    expect(await listed()).toEqual([
      expect.objectContaining({ vchNo: own, book: 'WHQ', vchDesc: 'Listed' }),
    ]);
    const rows = async (coBook: string) =>
      (
        await one(
          `SELECT count(*)::int n FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          coBook,
        )
      ).n;

    const wrongClass = await call(
      'GET',
      `/wholesale-sales/quotation-import?qtBook=WHS&qtNo=${voucherNo(sold)}`,
    );
    expect(wrongClass.statusCode, wrongClass.body).toBe(400);
    expect(wrongClass.json().message).toMatch(/use the wholesale sale workflow/);
    const second = await call('GET', `/wholesale-sales/quotation-import?qtBook=WQ2&qtNo=${extra}`);
    expect(second.statusCode, second.body).toBe(400);
    expect(second.json().message).toBe('book WQ2 is not the Wh Quotation book of this company');
    const bills = await rows('WHS');
    const refused = await call(
      'POST',
      '/wholesale-sales',
      sale([{ itCode: 'LR916', grossWt: 10, touch: 91.6 }], {
        quotation: { coBook: 'WQ2', vchNo: extra },
      }),
    );
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe('book WQ2 is not the Wh Quotation book of this company');
    expect(await rows('WQ2')).toBe(1);
    expect(await rows('WHS')).toBe(bills); // the refusal wrote no bill

    // The desktop's own number is the book when the company has it: book 434 takes WHQ's place, WHQ's is not listed.
    await addBook('434', 'WHQ', 'Wh Quotation 434');
    const desktop = await quoteIn('434', 'Book 434');
    expect(await listed()).toEqual([
      expect.objectContaining({ vchNo: desktop, book: '434', vchDesc: 'Book 434' }),
    ]);
    const old = await call('GET', `/wholesale-sales/quotation-import?qtBook=WHQ&qtNo=${own}`);
    expect(old.statusCode, old.body).toBe(400);
    const billed = await call(
      'POST',
      '/wholesale-sales',
      sale([{ itCode: 'LR916', grossWt: 10, touch: 91.6 }], {
        quotation: { coBook: '434', vchNo: desktop },
      }),
    );
    expect(billed.statusCode, billed.body).toBe(201);
    expect(await rows('434')).toBe(0);
    expect(await rows('WHQ')).toBe(1);
    await remove(voucherNo(billed));
    await remove(voucherNo(sold));
    await dropBook('434');
  });

  describe('a bill with no date', () => {
    afterEach(() => vi.useRealTimers());
    it('B129: takes the shop’s day in the business time zone, not the server’s day', async () => {
      // MsSysDate = Now (MS_OPNCOMP.cs:1366) is the voucher date of a new Wh Sales bill, and `rateCut.ts` has read it
      // through the business clock (`voucherDate`) since WP-X3, not `new Date()` (B129 named the old line). The server
      // runs in UTC; the shop is in India. 15 June 20:30 UTC is 16 June 02:00 in the shop: the bill is dated the 16th.
      const frozen = new Date(Date.UTC(startYear, 5, 15, 20, 30, 0));
      const shopDay = `${startYear}-06-16`;
      expect(frozen.toISOString().slice(0, 10)).not.toBe(shopDay);
      await tag('DAT00001', 3801);
      const previous = process.env.BUSINESS_TIME_ZONE;
      process.env.BUSINESS_TIME_ZONE = 'Asia/Kolkata';
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(frozen);
      let saved: { vchNo: number | string };
      try {
        saved = await postWholesaleSale(runtime, {
          ...sale([{ tagNo: 'DAT00001' }]),
          vchDate: undefined,
          scope: { tenantId, coCode: '01', lcCode: '01', coYear: YEAR, coBook: 'WHS' },
          mainUser: 'wholesaler',
        } as any);
      } finally {
        vi.useRealTimers();
        if (previous === undefined) delete process.env.BUSINESS_TIME_ZONE;
        else process.env.BUSINESS_TIME_ZONE = previous;
      }
      const vchNo = String(saved.vchNo).padStart(5, '0');
      expect(
        await one(
          `SELECT left("VCH_DATE"::text,10) AS day,left("VCH_TIME"::text,10) AS time FROM "RATE_CUT_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          vchNo,
        ),
      ).toEqual({ day: shopDay, time: shopDay });
      await remove(vchNo);
    });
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
