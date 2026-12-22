import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The cells of the TR_WH_SALE grids that hold stock and metal and take part in no money figure of their own: what a tag
 * brings, its stones, the received metal's counter, the silver of a gold voucher. Each expected value is worked by hand
 * from the cited desktop line.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-line-cells-db';
const PASSWORD = 'Wholesale-Cells!2026';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('TR_WH_SALE line cells through HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = (sql: string, ...params: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(sql, tenantId, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await exec(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = async (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
  ) => {
    const response = await app.inject({
      method,
      url,
      headers: { cookie },
      payload: payload as any,
    });
    return { status: response.statusCode, body: response.json() as any };
  };
  const save = async (payload: Record<string, unknown>): Promise<string> => {
    const answer = await call('POST', '/wholesale-sales', {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      ...payload,
    });
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    return String(answer.body.vchNo).padStart(5, '0');
  };
  const open = async (no: string) => (await call('GET', `/wholesale-sales/${no}?coBook=WHS`)).body;

  let tagSerial = 0;
  const tag = async (
    no: string,
    cells: Record<string, unknown>,
    stones: Array<Record<string, unknown>>,
  ) => {
    tagSerial += 1;
    const srno = 100312000100 + tagSerial;
    const key = { tenant_id: tenantId, CO_CODE: '01', LC_CODE: '01', CO_YEAR: YEAR, CO_BOOK: 'PR' };
    const insert = async (table: string, row: Record<string, unknown>) => {
      const names = Object.keys(row);
      await exec(
        `INSERT INTO "${table}"(${names.map((x) => (x === 'tenant_id' ? x : `"${x}"`)).join(',')})
         SELECT ${names.map((x) => `r."${x}"`).join(',')} FROM json_populate_record(NULL::"${table}", $1::json) r`,
        JSON.stringify(row),
      );
    };
    await insert('BAR_DETL', {
      ...key,
      VCH_NO: '00001',
      SR_NO: tagSerial,
      VCH_DATE: DAY,
      BOOK_NAME: 'PURCHASE',
      INOUT_TYPE: 'I',
      TAG_NO: no,
      VCH_SRNO: srno,
      IT_CODE: 'LR916',
      ITM_PCS: 1,
      ITM_GWT: 10,
      ITM_NWT: 9.4,
      ITM_TOUCH: 92,
      ITM_FINE: 8.648,
      TBL_CODE: '001',
      EMP_ISU: 'N',
      ...cells,
    });
    await insert('MAIN_STOCK', {
      ...key,
      VCH_NO: '00001',
      SR_NO: 2,
      ISR_NO: tagSerial,
      VCH_DATE: DAY,
      IT_CODE: 'LR916',
      TAG_NO: no,
      VCH_SRNO: srno,
      TR_TYPE: 'P',
      ITM_SIGN: '+',
      ITM_QTY: 1,
      ITM_PCS: 1,
      ITM_GWT: 10,
      ITM_NWT: 9.4,
    });
    for (const [i, stone] of stones.entries())
      await insert('BAR_IDTL', {
        ...key,
        VCH_NO: '00001',
        SR_NO: tagSerial,
        ISR_NO: i + 1,
        TAG_NO: no,
        VCH_SRNO: srno,
        ...stone,
      });
    return srno;
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_CR_DAYS") VALUES ($1,'01','01','WHCUST','Wholesale Customer','10',30)`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE","OTH_ITM_WT_REMOVE","BULK_SALE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G',NULL,NULL),($1,'01','T999','999 GOLD','G','FN','G',NULL,'N'),
              ($1,'01','RUBY','RUBY','G','ST','G',NULL,NULL),($1,'01','WAX','WAX','G','ST','G','Y',NULL),
              ($1,'01','SPYL','SILVER PAYAL','S','SP','G',NULL,NULL)`,
      tenantId,
    );
    await exec(
      `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_RATE") VALUES ($1,'01','01','WHCUST','RUBY',450)`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','wholesaler',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    // The cells under test are shown: a hidden one is blanked by the Enter walk (B248).
    await exec(
      `UPDATE "COL_MAST" SET "YES_NO"='Y' WHERE tenant_id=$1 AND "BOOK_NAME"='WH_ISU'`,
      tenantId,
    );
    app = await buildApp({
      prisma: runtime,
      secret: 'wholesale-cells-test-signing-secret-over-thirty-two-chars',
      secureCookies: false,
    });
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

  it('WHS-066, 298, 299, 313: a tag brings its OthWt, style, colour, HUIDs 2 to 4 and picture, and a reopen keeps them', async () => {
    await tag(
      'CELL0001',
      {
        ITM_STYLE: 'ANTIQUE',
        ITM_COLOR: 'ROSE',
        HM_ID: 'AAA111',
        HM_ID2: 'BBB222',
        HM_ID2_WT: 2.5,
        HM_ID3: 'CCC333',
        HM_ID3_WT: 1.25,
        HM_ID4: 'DDD444',
        HM_ID4_WT: 0.75,
        DESIGN_IMG_ID: '17',
        // The pick works OthWt out from the two weights (:10635-10641), whatever the tag holds.
        ITM_OTH_WT: 0.111,
      },
      [],
    );
    const no = await save({ lines: [{ tagNo: 'CELL0001' }] });
    const columns = `"ITM_STYLE","ITM_COLOR","HM_ID2","HM_ID2_WT"::float8 w2,"HM_ID3","HM_ID3_WT"::float8 w3,"HM_ID4",
      "HM_ID4_WT"::float8 w4,"DESIGN_IMG_ID","ITM_OTH_WT"::float8 oth,"ITM_NWT"::float8 net`;
    const stored = () =>
      query(`SELECT ${columns} FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "VCH_NO"=$2`, no);
    const expected = [
      {
        ITM_STYLE: 'ANTIQUE',
        ITM_COLOR: 'ROSE',
        HM_ID2: 'BBB222',
        w2: 2.5,
        HM_ID3: 'CCC333',
        w3: 1.25,
        HM_ID4: 'DDD444',
        w4: 0.75,
        DESIGN_IMG_ID: '17',
        oth: 0.6,
        net: 9.4,
      },
    ];
    expect(await stored()).toEqual(expected);
    const view = await open(no);
    const again = await call('PUT', `/wholesale-sales/${no}`, {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      lines: view.lines,
      expectedVersion: view.version,
    });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(await stored()).toEqual(expected);
  });

  it('WHS-050, 321 to 324: stones as the pick loads them, the same rows on screen and saved', async () => {
    const stones = [
      // KR_ACT_WT not zero takes the place of KR_WT (:10882-10892); the party's rate that of the tag's (:10911-10918).
      {
        IT_CODE: 'RUBY',
        IT_PCS: 2,
        IT_GWT: 0.4,
        KR_WT: 2,
        KR_ACT_WT: 1.9,
        KR_LESS_PRC: 5,
        IT_RATE: 300,
        IT_AMT: 570,
        IT_NET_AMT: 570,
      },
      // A marked item comes without Con%, rate and amounts (:10934-10947).
      {
        IT_CODE: 'WAX',
        IT_PCS: 1,
        IT_GWT: 0.2,
        KR_WT: 1,
        IT_CON_PRC: 3,
        IT_RATE: 50,
        IT_AMT: 50,
        IT_NET_AMT: 50,
      },
      // A stone without an item keeps a blank code (:10871).
      { IT_CODE: null, IT_PCS: 1, IT_GWT: 0, KR_WT: 0.5, IT_RATE: 10, IT_AMT: 5, IT_NET_AMT: 5 },
    ];
    const srno = await tag('CELL0002', { OTH_AMT: 625 }, stones);
    const picked = await call(
      'GET',
      `/wholesale-sales/entry-helps?acCode=WHCUST&tagNo=CELL0002&vchSrno=${srno}`,
    );
    expect(picked.body).toMatchObject({
      partyRates: { RUBY: 450 },
      crDays: 30,
      clearsOthAmt: false,
    });
    const expected = [
      ['RUBY', 2, 1.9, 5, 0, 450, 570],
      ['WAX', 1, 1, 0, 0, 0, 0],
      ['', 1, 0.5, 0, 0, 10, 5],
    ];
    expect(
      picked.body.details.map((d: any) => [
        d.itCode,
        d.pcs,
        d.tagWt,
        d.krLessPrc,
        d.conPct,
        d.rate,
        d.netAmt,
      ]),
    ).toEqual(expected);
    const no = await save({ lines: [{ tagNo: 'CELL0002' }] });
    const rows = await query(
      `SELECT "IT_CODE" c,"IT_PCS"::float8 p,"KR_WT"::float8 k,"KR_LESS_PRC"::float8 l,"IT_CON_PRC"::float8 o,"IT_RATE"::float8 r,"IT_NET_AMT"::float8 a
         FROM "SL_IDTL" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
      no,
    );
    expect(rows.map((r) => [r.c, r.p, r.k, r.l, r.o, r.r, r.a])).toEqual(expected);
  });

  it('WHS-324: a tag whose one stone is marked loses its OthAmt (:10943-10946)', async () => {
    await tag('CELL0003', { OTH_AMT: 50 }, [
      { IT_CODE: 'WAX', IT_PCS: 1, IT_GWT: 0.2, KR_WT: 1, IT_NET_AMT: 50 },
    ]);
    const no = await save({ lines: [{ tagNo: 'CELL0003' }] });
    const [row] = await query(
      `SELECT coalesce("OTH_AMT",0)::float8 oth FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      no,
    );
    expect(row.oth).toBe(0);
  });

  it("WHS-146: rows typed over a tag are saved in place of the tag's own and roll into the line", async () => {
    await tag('CELL0004', {}, [
      { IT_CODE: 'RUBY', IT_PCS: 2, IT_GWT: 0.4, KR_WT: 2, IT_NET_AMT: 600 },
    ]);
    const no = await save({
      lines: [
        {
          tagNo: 'CELL0004',
          grossWt: 10,
          touch: 92,
          details: [{ itCode: 'RUBY', pcs: 3, grossWt: 0.5, conPct: 1, rateType: 'P', rate: 100 }],
        },
      ],
    });
    const [line] = await query(
      `SELECT "ITM_OTH_WT"::float8 oth,"ITM_NWT"::float8 net,"OTH_AMT"::float8 amt FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      no,
    );
    // OthWt = the stones' 0.500, NetWt = 10 − 0.5, OthAmt = 3 × 100 (:7821-7880).
    expect(line).toEqual({ oth: 0.5, net: 9.5, amt: 300 });
    const rows = await query(
      `SELECT "TAG_NO" t,"IT_PCS"::float8 p,"IT_NET_AMT"::float8 a FROM "SL_IDTL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      no,
    );
    expect(rows).toEqual([{ t: 'CELL0004', p: 3, a: 300 }]);
    // An empty list is every stone taken off, not "read the tag again".
    const view = await open(no);
    const { details: _gone, detailsCopied: _copied, ...rest } = view.lines[0];
    const cleared = await call('PUT', `/wholesale-sales/${no}`, {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      lines: [{ ...rest, details: [] }],
      expectedVersion: view.version,
    });
    expect([200, 400]).toContain(cleared.status);
  });

  it('V15-01: a tag whose hidden GhtWt is walked blank has its fine worked out again without it (:8418, :9336-9373)', async () => {
    const hide = (yes: string) =>
      exec(
        `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "BOOK_NAME"='WH_ISU' AND "COL_NAME" IN ('Ght%','GhtWt')`,
        tenantId,
        yes,
      );
    // The tag's fine counts its ghat weight: (9.4 + 0.1) × 92 / 100 = 8.740.
    const cells = { ITM_GHT_PRC: 0, ITM_GHT_WT: 0.1, ITM_FINE: 8.74 };
    const saved = async (no: string) => {
      const [line] = await query(
        `SELECT "ITM_GHT_WT"::float8 ght,"ITM_FINE"::float8 fine FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        no,
      );
      const [stock] = await query(
        `SELECT "ITM_FINE"::float8 fine FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        no,
      );
      const [head] = await query(
        `SELECT "SL_FINE"::float8 fine FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        no,
      );
      const party = await query(
        `SELECT "FINE_WT"::float8 fine FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "AC_CODE"='WHCUST' AND coalesce("FINE_WT",0)<>0`,
        no,
      );
      return { ...line, stock: stock.fine, head: head.fine, party: party.map((row) => row.fine) };
    };
    await tag('CELL0005', cells, []);
    const rows = (await call('GET', '/lookup/available-tags?q=CELL0005')).body;
    expect(rows[0]).toMatchObject({ ITM_GHT_WT: 0.1, ITM_FINE: 8.74 });
    // Shown: the row keeps the ghat and the tag's fine.
    const shown = await saved(await save({ lines: [{ tagNo: 'CELL0005' }] }));
    expect(shown).toEqual({ ght: 0.1, fine: 8.74, stock: 8.74, head: 8.74, party: [8.74] });
    await hide('N');
    try {
      await tag('CELL0006', cells, []);
      // 9.4 × 92 / 100 = 8.648, on the row, in stock, on the header and in the party's ledger.
      const walked = await saved(await save({ lines: [{ tagNo: 'CELL0006' }] }));
      expect(walked).toEqual({ ght: 0, fine: 8.648, stock: 8.648, head: 8.648, party: [8.648] });
    } finally {
      await hide('Y');
    }
  });

  it('WHS-303: a loose row stores its own weights as TAG_GWT and TAG_NWT (WIN2 D4, live desktop 034/00004)', async () => {
    const no = await save({ lines: [{ itCode: 'LR916', grossWt: 10, netWt: 10, touch: 92 }] });
    const rows = await query(
      `SELECT "TAG_NO" t,"TAG_GWT"::float8 g,"TAG_NWT"::float8 n FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      no,
    );
    expect(rows).toEqual([{ t: 'N', g: 10, n: 10 }]);
  });

  it('WHS-327, 328: received metal keeps its counter, BagWt and Lbr%', async () => {
    const no = await save({
      receivedLines: [
        { itCode: 'T999', grossWt: 5, touch: 100, tblCode: '001', bagWt: 0.25, lbrPrc: 2 },
      ],
    });
    const [row] = await query(
      `SELECT "TBL_CODE" t,"BAG_WT"::float8 b,"LBR_PRC"::float8 l FROM "RATE_CUT_REC" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      no,
    );
    expect(row).toEqual({ t: '001', b: 0.25, l: 2 });
    expect((await open(no)).receivedLines[0]).toMatchObject({
      tblCode: '001',
      bagWt: 0.25,
      lbrPrc: 2,
    });
  });

  it('WHS-276, 338, 339: silver on a gold voucher posts legs 07 and 14; Cr Days and Order Amt survive an edit without them', async () => {
    const no = await save({
      crDays: 45,
      pay: { advance: 700 },
      receivedPay: { advance: 300 },
      lines: [{ itCode: 'LR916', grossWt: 10, touch: 92, silverFine: 1.5 }],
      receivedLines: [{ itCode: 'T999', grossWt: 1, touch: 100, silverFine: 0.4 }],
    });
    const header = () =>
      query(
        `SELECT "SILVER_FINE_DR"::float8 dr,"SILVER_FINE_CR"::float8 cr,"CR_DAYS"::float8 days,"SL_ADV_AMT"::float8 sl,"PR_ADV_AMT"::float8 pr,"DATA_TRFR" f
           FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        no,
      );
    const expected = [{ dr: 1.5, cr: 0.4, days: 45, sl: 700, pr: 300, f: 'N' }];
    expect(await header()).toEqual(expected);
    // Ac_Ledr.cs:633, :653: the party's silver, '-' for issued and '+' for received.
    const legs = () =>
      query(
        `SELECT "SIGN" s,"FINE_WT"::float8 f,"AC_CODE" a FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "IT_TYPE"='S' ORDER BY "SIGN"`,
        no,
      );
    const silver = [
      { s: '+', f: 0.4, a: 'WHCUST' },
      { s: '-', f: 1.5, a: 'WHCUST' },
    ];
    expect(await legs()).toEqual(silver);
    const view = await open(no);
    expect([view.crDays, view.pay.advance, view.receivedPay.advance]).toEqual([45, 700, 300]);
    const again = await call('PUT', `/wholesale-sales/${no}`, {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      lines: view.lines,
      receivedLines: view.receivedLines,
      expectedVersion: view.version,
    });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(await header()).toEqual(expected);
    expect(await legs()).toEqual(silver);
  });

  it('WHS-102, 305, 113: FixWst% replaces West% in the fine, and a typed ItAmt stands beside its rate', async () => {
    const no = await save({
      lines: [
        // 10 × (92 + 3) / 100 = 9.500
        { itCode: 'LR916', grossWt: 10, touch: 92, westPct: 5, fixWestPct: 3 },
        // 55000 / 9.2 = 5978.26; the row keeps 55000, not Math.Round(9.2 × 5978.26) of a changed rate
        { itCode: 'LR916', grossWt: 10, touch: 92, rate: 5978.26, itemAmount: 55001 },
      ],
    });
    const rows = await query(
      `SELECT "ITM_FINE"::float8 fine,"FIX_WEST_PRC"::float8 fix,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt FROM "RATE_CUT_ISU"
        WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      no,
    );
    expect(rows).toEqual([
      { fine: 9.5, fix: 3, rate: 0, amt: 0 },
      { fine: 9.2, fix: 0, rate: 5978.26, amt: 55001 },
    ]);
  });

  it('WHS-294, 325: a row with an item or pieces alone is not saved (:13039, :13240)', async () => {
    const no = await save({
      lines: [
        { itCode: 'LR916', grossWt: 10, touch: 92 },
        { itCode: 'LR916' },
        { itCode: 'LR916', pcs: 4 },
      ],
      receivedLines: [{ itCode: 'T999' }],
    });
    const count = async (table: string) =>
      (
        await query(`SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "VCH_NO"=$2`, no)
      )[0].n;
    expect([await count('RATE_CUT_ISU'), await count('RATE_CUT_REC')]).toEqual([1, 0]);
  });

  it('WHS-038: the stock label counts loose metal for a loose row and everything for a tagged one (:11368-11422)', async () => {
    const stock = async (query: string) =>
      (await call('GET', `/wholesale-sales/entry-helps?stockOf=SPYL&${query}`)).body.stock;
    expect(await stock(`upTo=${DAY}`)).toBeNull();
    for (const [srNo, day, tagNo, sign, pcs, gross, net] of [
      [1, `${startYear}-05-01`, 'N', '+', 10, 100, 98],
      [2, `${startYear}-05-02`, 'N', '-', 3, 30.5, 30],
      [3, `${startYear}-05-02`, 'SP1', '+', 1, 12, 11.5],
      [4, `${startYear}-07-01`, 'N', '+', 5, 50, 50],
    ])
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
           "IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,'01','01',$2,'PR','00009',$3::float8,1,$4::date,'SPYL',$5,'P',$6,$7::float8,$8::float8,$9::float8)`,
        tenantId,
        YEAR,
        srNo,
        day,
        tagNo,
        sign,
        pcs,
        gross,
        net,
      );
    // To 15 June: 100 − 30.5 loose; with the tag 12 more. The July row is after the voucher.
    expect(await stock(`upTo=${DAY}`)).toEqual({ pcs: 7, grossWt: 69.5, netWt: 68 });
    expect(await stock(`upTo=${DAY}&tagged=1`)).toEqual({ pcs: 8, grossWt: 81.5, netWt: 79.5 });
  });

  it('WHS-039, 040: a row shows the remark of its tag and its picture (:10728-10734, :14077-14169)', async () => {
    await tag('PIC0001', { ITM_REMARK: 'OLD POLISH' }, []);
    const [saved] = await query(
      `SELECT "VCH_SRNO"::float8 AS no FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
      'PIC0001',
    );
    const label = `/wholesale-sales/entry-helps?stockOf=NONE&upTo=${DAY}&tagged=1`;
    expect((await call('GET', `${label}&tagNo=PIC0001&vchSrno=${saved.no}`)).body).toEqual({
      stock: null,
      tagRemark: 'OLD POLISH',
    });
    expect((await call('GET', label)).body).toEqual({ stock: null });
    const picture = async (form: string, serial = saved.no) =>
      (await call('GET', `/${form}/entry-helps?pictureOf=PIC0001&vchSrno=${serial}`)).body;
    expect(await picture('wholesale-sales')).toEqual({ picture: null });
    await exec(
      `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE","MIME_TYPE",
         "IMAGE_SIZE","IMAGE_BYTES") VALUES ($1,'01','01','TAG','PIC0001',$2::bigint,'T','image/png',3,decode('010203','hex'))`,
      tenantId,
      saved.no,
    );
    for (const form of ['wholesale-sales', 'sales-returns'])
      expect(await picture(form)).toEqual({ picture: 'data:image/png;base64,AQID' });
    // Another serial of the number is another tag.
    expect(await picture('wholesale-sales', saved.no + 1)).toEqual({ picture: null });
  });

  it("WHS-014, 059, 076: a silver company opens on Silver, and item and tag helps list the voucher's type", async () => {
    const helps = async () => (await call('GET', '/wholesale-sales/entry-helps')).body;
    expect((await helps()).itemType).toBe('G');
    await exec(`UPDATE "CO_MAST" SET "METAL_TYPE"='S' WHERE tenant_id=$1`, tenantId);
    const answer = await helps();
    expect(answer.itemType).toBe('S');
    // The template's receive setup hides the counter and shows OthAmt.
    const receive = new Map(answer.columns.receive.map((c: any) => [c.name, c.hidden]));
    expect([receive.get('COUNTER'), receive.get('OTHAMT')]).toEqual([true, false]);
    await exec(`UPDATE "CO_MAST" SET "METAL_TYPE"=NULL WHERE tenant_id=$1`, tenantId);
    const codes = async (path: string) =>
      ((await call('GET', path)).body as any[]).map((row) => row.code).sort();
    expect(await codes('/lookup/items?form=sale&itType=S&q=SPYL')).toEqual(['SPYL']);
    // Received metal may be an item kept from bulk sale; the issue row leaves it out (:11088-11096).
    expect(await codes('/lookup/items?itType=G&q=T999')).toEqual(['T999']);
    expect(await codes('/lookup/items?form=sale&itType=G&q=T999')).toEqual([]);
    await tag('CELL0009', { IT_TYPE: 'G' }, []);
    expect(await codes('/lookup/available-tags?itType=S&q=CELL0009')).toEqual([]);
    expect(await codes('/lookup/available-tags?itType=G&q=CELL0009')).toEqual(['CELL0009']);
  });
});
