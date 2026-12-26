import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { WHOLESALE_MESSAGES } from '../src/modules/sales/wholesaleSaveChecks.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Proofs for rows of docs/parity/functions/wh-sales.md that no test had read, through HTTP. Every expected value is worked
 * from the desktop line named beside it (TR_WH_SALE.cs unless another file is named).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-proofs-db';
const PASSWORD = 'Wholesale-Proofs!2026';
const SECRET = 'wholesale-proofs-only-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Wh Sales functions proved against the desktop lines', () => {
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
  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
    as = cookie,
  ) =>
    app.inject({
      method,
      url,
      headers: { cookie: as },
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

  const signIn = async (loginName: string): Promise<string> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    return (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','WHCUST','Wholesale Customer','10'),($1,'01','01','OTHER','Other Party','10'),
              ($1,'01','01','7101','Bank Two','02'),($1,'01','01','7102','Bank Loan','22'),($1,'01','01','7103','Bank Three','03'),
              ($1,'01','01','7104','Bank Card','23'),($1,'01','01','7105','Card Machine','19')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G'),($1,'01','SIL1','SILVER ONE','S','SI','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','wholesaler',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    cookie = await signIn('wholesaler');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const many = (sql: string, ...params: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(sql, tenantId, ...params);
  const loose = (itCode: string, weight: number, extra: Record<string, unknown> = {}) => ({
    itCode,
    grossWt: weight,
    netWt: weight,
    touch: 100,
    rateType: 'G',
    ...extra,
  });
  const version = async (no: string) =>
    (await call('GET', `/wholesale-sales/${no}?book=WHS`)).json().version as string;
  const remove = async (no: string, as = cookie) =>
    call(
      'DELETE',
      `/wholesale-sales/${no}?expectedVersion=${encodeURIComponent(await version(no))}`,
      { book: 'WHS' },
      as,
    );

  it('WHS-268, 283, 284, 286, 293, 341: a silver voucher that buys metal, paid by cheque, card and cash', async () => {
    // 100.000 silver at 80 = 8000 item, 150 labour, 25 other: the receive grid's three totals.
    const made = await call('POST', '/wholesale-sales', {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'S',
      lines: [],
      receivedLines: [loose('SIL1', 100, { rate: 80, lbrAmt: 150, othAmt: 25 })],
      receivedPay: {
        chq: 2000,
        chqNo: '445566',
        bankAc: '7101',
        card: 500,
        cardAc: '7105',
        cash: 1000,
        kasar: 5,
      },
    });
    expect(made.statusCode, made.body).toBe(201);
    const no = voucherNo(made);
    const head = await one(
      `SELECT "IT_TYPE","PR_ITM_AMT"::float AS itm,"PR_LBR_AMT"::float AS lbr,"PR_OTH_AMT"::float AS oth,"PR_NET_AMT"::float AS net,
              "PR_TOT_AMT"::float AS tot,"PR_CHQ_AMT"::float AS chq,"PR_CARD_AMT"::float AS card,"PR_CASH_AMT"::float AS cash,
              "PR_KASAR_AMT"::float AS kasar,"PR_BILL_OS"::float AS os,"CARD_AC","BANK_AC","CHQ_NO","USER_UPDATE","USER_DELETE","MOB_ENTRY_SAVE"
         FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
      no,
    );
    expect(head).toEqual({
      IT_TYPE: 'S', // :12958
      itm: 8000, // :12979
      lbr: 150,
      oth: 25,
      net: 8175, // MSG2_TOTAL[1,3], in both columns (:12982, :12984)
      tot: 8175,
      chq: 2000, // :12985-12989
      card: 500,
      cash: 1000,
      kasar: 5,
      os: 4670,
      CARD_AC: '7105', // :12991-12993
      BANK_AC: '7101',
      CHQ_NO: '445566',
      USER_UPDATE: 'N', // :13016-13018
      USER_DELETE: 'N',
      MOB_ENTRY_SAVE: 'Y',
    });
    const legs = await many(
      `SELECT right("LEDR_KEY",2) AS leg,"AC_CODE" AS ac,"LD_CODE" AS ld,"CR_AMT"::float AS cr,
              "DR_AMT"::float AS dr,"IT_TYPE" AS metal,"SIGN" AS sign
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY 1`,
      no,
    );
    const control = await one(
      `SELECT "AC_CODE" AS ac FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "SR_NO"=9`,
    );
    const pick = (code: string) => legs.filter((leg) => leg.leg === code);
    // Ac_Ledr.cs:644, :646: party credit, metal account debit, on slot 9; the gold numbers 08 and 09 stay away.
    expect(pick('11')).toEqual([
      expect.objectContaining({
        ac: 'WHCUST',
        ld: control.ac,
        cr: 8000,
        dr: 0,
        metal: 'S',
        sign: '-',
      }),
    ]);
    expect(pick('12')).toEqual([
      expect.objectContaining({ ac: control.ac, ld: 'WHCUST', cr: 0, dr: 8000 }),
    ]);
    expect([...pick('08'), ...pick('09')]).toEqual([]);
  });

  it('WHS-302: a tag sold with another weight keeps the weights of the tag in TAG_GWT and TAG_NWT', async () => {
    await tag('PRF00302', 9302);
    const made = await call(
      'POST',
      '/wholesale-sales',
      sale([
        {
          tagNo: 'PRF00302',
          vchSrno: 9302,
          itCode: 'LR916',
          grossWt: 9.5,
          netWt: 9.4,
          touch: 91.6,
        },
      ]),
    );
    expect(made.statusCode, made.body).toBe(201);
    // Columns 98 and 99 are filled from the tag (:10632-10634) and are not touched by typing in 15 and 17.
    expect(
      await one(
        `SELECT "ITM_GWT"::float AS gwt,"ITM_NWT"::float AS nwt,"TAG_GWT"::float AS tg,"TAG_NWT"::float AS tn
           FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "TAG_NO"='PRF00302'`,
      ),
    ).toEqual({ gwt: 9.5, nwt: 9.4, tg: 10, tn: 10 });
  });

  it('WHS-365: billing an approval row brings it back in beside the sale, as stock row 7', async () => {
    await tag('PRF00365', 9365, { APR_ISU: 'Y' });
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE","AC_CODE",
         "IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE","TBL_CODE","ISU_REC","IT_TYPE")
       VALUES ($1,'01','01',$2,'TUR','00365',1,1,$3::date,'WHCUST','LR916','PRF00365',9365,1,10,10,91.6,9.16,'001','N','G')`,
      tenantId,
      YEAR,
      DAY,
    );
    const made = await call(
      'POST',
      '/wholesale-sales',
      sale([
        {
          tagNo: 'PRF00365',
          vchSrno: 9365,
          isuRef: { yrcd: YEAR, dbcd: 'TUR', no: '00365', srno: 1 },
        },
      ]),
    );
    expect(made.statusCode, made.body).toBe(201);
    // Ac_Stock.cs:150: 7, 'APRTN', 'I', '+', the tag and its weights, no employee, DATA_TYPE 'A'.
    expect(
      await many(
        `SELECT "SR_NO"::int AS sr,"VCH_TYPE" AS type,"TR_TYPE" AS tr,"ITM_SIGN" AS sign,"TAG_NO" AS tag,"VCH_SRNO"::int AS srno,
                "ITM_NWT"::float AS nwt,coalesce("EMP_CODE",'') AS emp,"DATA_TYPE" AS data
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "TAG_NO"='PRF00365' AND "SR_NO"=7`,
      ),
    ).toEqual([
      {
        sr: 7,
        type: 'APRTN',
        tr: 'I',
        sign: '+',
        tag: 'PRF00365',
        srno: 9365,
        nwt: 10,
        emp: '',
        data: 'A',
      },
    ]);
  });

  it('WHS-367: with OLD_GOLD_TYPE = G received old gold enters stock on its gross weight', async () => {
    const received = async () => {
      const made = await call('POST', '/wholesale-sales', {
        coBook: 'WHS',
        vchDate: DAY,
        acCode: 'WHCUST',
        itType: 'G',
        lines: [],
        receivedLines: [
          { ...loose('OG', 12), netWt: 11, othWt: 1 },
          { ...loose('LR916', 12), netWt: 11, othWt: 1 },
        ],
      });
      expect(made.statusCode, made.body).toBe(201);
      return many(
        `SELECT "IT_CODE" AS item,"ITM_GWT"::float AS gwt,"ITM_NWT"::float AS nwt FROM "MAIN_STOCK"
          WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 AND "SR_NO"=2 ORDER BY "ISR_NO"`,
        voucherNo(made),
      );
    };
    const net = [
      { item: 'OG', gwt: 12, nwt: 11 },
      { item: 'LR916', gwt: 12, nwt: 11 },
    ];
    expect(await received()).toEqual(net);
    await exec(`UPDATE "CO_SET_NEW" SET "OLD_GOLD_TYPE"='G' WHERE tenant_id=$1`, tenantId);
    try {
      // Ac_Stock.cs:143, :146: only the items OG and OS.
      expect(await received()).toEqual([{ item: 'OG', gwt: 12, nwt: 12 }, net[1]]);
    } finally {
      await exec(`UPDATE "CO_SET_NEW" SET "OLD_GOLD_TYPE"='N' WHERE tenant_id=$1`, tenantId);
    }
  });

  it('WHS-262: of two sales of one tag at the same moment one is saved and the other refused', async () => {
    await tag('PRF00262', 9262);
    const line = { tagNo: 'PRF00262', vchSrno: 9262, itCode: 'LR916' };
    const answers = await Promise.all([
      call('POST', '/wholesale-sales', sale([line])),
      call('POST', '/wholesale-sales', sale([line])),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 400]);
    expect(
      await many(
        `SELECT "ITM_SIGN" AS sign FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"='PRF00262' ORDER BY 1`,
      ),
    ).toEqual([{ sign: '+' }, { sign: '-' }]);
  });

  it('WHS-392: two vouchers saved at the same moment take two numbers', async () => {
    const answers = await Promise.all(
      [1, 2].map((weight) =>
        call('POST', '/wholesale-sales', {
          coBook: 'WHS',
          vchDate: DAY,
          acCode: 'WHCUST',
          itType: 'G',
          lines: [],
          receivedLines: [loose('LR916', weight)],
        }),
      ),
    );
    for (const answer of answers) expect(answer.statusCode, answer.body).toBe(201);
    const [first, second] = answers
      .map((answer) => Number(voucherNo(answer)))
      .sort((a, b) => a - b);
    // :12877-12888: the second takes the highest number + 1.
    expect(second).toBe(first! + 1);
  });

  it('WHS-203: labour is whole rupees whatever LBR_ROF says', async () => {
    await exec(`UPDATE "CO_SET" SET "LBR_ROF"=2 WHERE tenant_id=$1`, tenantId);
    // The Lite setup hides the labour cells, and hidden cells carry no labour (B248); this company shows them.
    await exec(
      `UPDATE "COL_MAST" SET "YES_NO"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='WH_ISU'`,
      tenantId,
    );
    const made = await call(
      'POST',
      '/wholesale-sales',
      sale([loose('LR916', 10, { touch: 91.6, lbrType: 'G', lbrRate: 12.345 })]),
    );
    expect(made.statusCode, made.body).toBe(201);
    // 10.000 x 12.345 = 123.45; :9763 rounds to 0 places with no setting.
    expect(
      await one(
        `SELECT "LBR_AMT"::float AS lbr FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        voucherNo(made),
      ),
    ).toEqual({ lbr: 123 });
  });

  it('WHS-256: a tag without its id is found by its number, on a new and on an opened voucher', async () => {
    await tag('PRF00256', 9256);
    const body = sale([{ tagNo: 'PRF00256', itCode: 'LR916' }]);
    const unknown = await call(
      'POST',
      '/wholesale-sales',
      sale([{ tagNo: 'NOSUCHTAG', itCode: 'LR916' }]),
    );
    expect(unknown.statusCode, unknown.body).toBe(400);
    const made = await call('POST', '/wholesale-sales', body);
    expect(made.statusCode, made.body).toBe(201);
    const no = voucherNo(made);
    const stored = () =>
      one(
        `SELECT "TAG_NO" AS tag,"VCH_SRNO"::int AS id FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        no,
      );
    expect(await stored()).toEqual({ tag: 'PRF00256', id: 9256 }); // :12861-12866
    const edited = await call('PUT', `/wholesale-sales/${no}`, {
      ...body,
      expectedVersion: await version(no),
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await stored()).toEqual({ tag: 'PRF00256', id: 9256 });
  });

  it('WHS-385: a voucher on or before the lock date is not deleted', async () => {
    const made = await call(
      'POST',
      '/wholesale-sales',
      sale([loose('LR916', 10, { touch: 91.6 })]),
    );
    expect(made.statusCode, made.body).toBe(201);
    const no = voucherNo(made);
    await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, tenantId, DAY);
    try {
      const refused = await remove(no);
      expect(refused.statusCode, refused.body).toBe(400);
      // :13516
      expect(refused.json().message).toBe(WHOLESALE_MESSAGES.lockDate(DAY));
    } finally {
      await exec(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`, tenantId);
    }
    const gone = await remove(no);
    expect(gone.statusCode, gone.body).toBe(200);
  });

  it('WHS-021, 077, 237, 239: the party, item, bank and card helps', async () => {
    const list = async (url: string) => {
      const answer = await call('GET', url);
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json() as any[];
    };
    await exec(
      `UPDATE "AC_MAST" SET "AC_AREA"='Zaveri',"AC_ADD1"='12 Gold Street',"AC_CITY"='Rajkot',"AC_MOBILE"='9000000001'
        WHERE tenant_id=$1 AND "AC_CODE"='WHCUST'`,
      tenantId,
    );
    const group = await one(
      `SELECT "AC_GR_NAME" AS name FROM "AC_GROUP" WHERE tenant_id=$1 AND "AC_GR"='10'`,
    );
    // :14528-14541
    expect(
      (await list('/lookup/accounts?help=Y')).find((row) => row.code === 'WHCUST'),
    ).toMatchObject({
      name: 'Wholesale Customer',
      group: group.name,
      area: 'Zaveri',
      address: '12 Gold Street',
      AC_CITY: 'Rajkot',
      AC_MOBILE: '9000000001',
    });
    await exec(
      `UPDATE "ITEM_MAST" SET "GR_CODE"=(SELECT "GR_CODE" FROM "GROUP_MAST" WHERE tenant_id=$1 LIMIT 1),"BULK_SALE"='Y'
        WHERE tenant_id=$1 AND "IT_CODE"='LR916'`,
      tenantId,
    );
    const itemGroup = await one(
      `SELECT "GR_NAME" AS name FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_CODE"=(SELECT "GR_CODE" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='LR916')`,
    );
    // :11062: name, code and group, of the voucher's metal.
    const items = await list('/lookup/items?form=sale&itType=G&help=Y');
    expect(items.find((row) => row.code === 'LR916')).toMatchObject({
      name: 'L RING 916',
      group: itemGroup.name,
    });
    expect(items.some((row) => row.code === 'SIL1')).toBe(false);
    // :15077, :15081
    const codes = async (groups: string) =>
      (await list(`/lookup/accounts?acGroups=${groups}&help=Y`))
        .map((row) => String(row.code))
        .filter((code) => /^710|^WHCUST$/.test(code))
        .sort();
    expect(await codes('02,22,03,23')).toEqual(['7101', '7102', '7103', '7104']);
    expect(await codes('19,22,23')).toEqual(['7102', '7104', '7105']);
    const banks = await one(
      `SELECT "AC_GR_NAME" AS name FROM "AC_GROUP" WHERE tenant_id=$1 AND "AC_GR"='02'`,
    );
    expect(await list('/lookup/accounts?acGroups=02&help=Y')).toContainEqual({
      code: '7101',
      name: 'Bank Two',
      group: banks.name,
    });
    // SOR-090, TR_SALE_ORD.cs:3828-3845: the Sales Order's UPI help is these groups with 21 and without 03, in the party
    // help's columns; the typed code of any other account is still found.
    const upi = await list('/lookup/accounts?form=order-upi&help=Y');
    expect(
      upi
        .map((row) => String(row.code))
        .filter((code) => /^710|^WHCUST$/.test(code))
        .sort(),
    ).toEqual(['7101', '7102', '7104', '7105']);
    expect(Object.keys(upi[0]!)).toEqual(
      expect.arrayContaining(['name', 'code', 'group', 'area', 'address', 'AC_CITY', 'AC_MOBILE']),
    );
    expect((await list('/lookup/accounts?form=order-upi&q=7103')).map((row) => row.code)).toContain(
      '7103',
    );
  });

  it('WHS-001: edit, delete and print follow the rights of the signed-in user', async () => {
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','counter',$2,'USER','N','N','N','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01','counter','Transaction','Wh Sales','Y','N','N','N')`,
      tenantId,
    );
    const body = sale([loose('LR916', 10, { touch: 91.6 })]);
    const made = await call('POST', '/wholesale-sales', body);
    expect(made.statusCode, made.body).toBe(201);
    const no = voucherNo(made);
    const tries = async () => {
      const as = await signIn('counter');
      const edit = await call(
        'PUT',
        `/wholesale-sales/${no}`,
        { ...body, expectedVersion: await version(no) },
        as,
      );
      const print = await call('GET', `/wholesale-sales/${no}/print?book=WHS`, undefined, as);
      const gone = await remove(no, as);
      return [edit, print, gone].map((answer) => answer.statusCode);
    };
    expect(await tries()).toEqual([403, 403, 403]);
    await exec(
      `UPDATE "USER_SET" SET "FRM_EDIT"='Y',"FRM_DELETE"='Y',"FRM_PRINT"='Y' WHERE tenant_id=$1 AND "USER_NAME"='counter'`,
      tenantId,
    );
    expect(await tries()).toEqual([200, 200, 200]);
  });
});
