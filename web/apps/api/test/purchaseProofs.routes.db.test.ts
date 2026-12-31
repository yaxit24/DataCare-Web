import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { tenantTables } from './support/tenantSnapshot.js';

/**
 * Purchase, the functions of docs/parity/functions/purchase.md that were read as the same but had no test (Part A step 1).
 * Every expected value is worked out from the desktop line named on the case, never from the web's output.
 * Line: 10 g net at 75% = 7.500 fine x 6,000 = 45,000.00.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'purchase-proofs-db';
const PASSWORD = 'WpT1-Purchase-Items!2026';
const SECRET = 'purchase-proofs-route-test-signing-secret-32';
const LOGIN = 'buyert1';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-05-10`;
const LINE = { itCode: 'GT1', pcs: 1, grossWt: 10, netWt: 10, touch: 75, rate: 6000 };

(enabled ? describe : describe.skip)('Purchase: functions proven against TR_PURC', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T = Array<Record<string, any>>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const wipe = async () => {
    for (const table of await tenantTables(owner))
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });
  const purchase = (book: string, lines: unknown[], extra: Record<string, unknown> = {}) => ({
    coBook: book,
    acCode: 'SUPT1',
    vchDate: DAY,
    taxRatePct: 0,
    interState: false,
    lines,
    ...extra,
  });
  const create = async (url: string, payload: unknown) => {
    const saved = await call('POST', url, payload);
    expect(saved.statusCode, saved.body).toBe(201);
    return String(saved.json().vchNo).padStart(5, '0');
  };
  const rows = (table: string, book: string, vchNo: string, order = '"SR_NO"') =>
    query(
      `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY ${order}`,
      tenantId,
      book,
      vchNo,
    );
  const setFlag = async (table: 'CO_SET' | 'CO_SET_NEW', column: string, value: string) => {
    const updated = await exec(
      `UPDATE "${table}" SET "${column}"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      value,
    );
    if (!updated)
      await exec(
        `INSERT INTO "${table}"(tenant_id,"CO_CODE","${column}") VALUES ($1,'01',$2)`,
        tenantId,
        value,
      );
  };
  const rights = (edit: string, del: string) =>
    exec(
      `UPDATE "USER_SET" SET "FRM_EDIT"=$2,"FRM_DELETE"=$3 WHERE tenant_id=$1`,
      tenantId,
      edit,
      del,
    );
  /** The ledger of a voucher: the code at the end of LEDR_KEY (Purc_Ledr), account, other account, debit, credit. */
  const legs = async (vchNo: string) =>
    (await rows('AC_DATA', 'PR', vchNo, '"LEDR_KEY"')).map((r) => [
      String(r.LEDR_KEY).slice(-2),
      r.AC_CODE,
      r.LD_CODE,
      Number(r.DR_AMT),
      Number(r.CR_AMT),
    ]);
  const refused = async (payload: unknown, message: string) => {
    const answer = await call('POST', '/purchases', payload);
    expect(answer.statusCode, answer.body).toBe(400);
    expect(answer.body).toContain(message);
    expect(await query(`SELECT 1 FROM "PR_DATA" WHERE tenant_id=$1`, tenantId)).toEqual([]);
  };
  const version = async (vchNo: string) =>
    (await call('GET', `/purchases/${vchNo}?coBook=PR`)).json().version;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','T1','WPT1 GOLD','SALES','PURCHASE')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,'01','GT1','WPT1 GOLD ORNAMENT','G','T1')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','SUPT1','WPT1 SUPPLIER','L','40')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME")
       VALUES ($1,'01','E07','WPT1 CLERK',$2)`,
      tenantId,
      LOGIN,
    );
    for (const [code, name] of [
      ['BNKP', 'PROOF BANK'],
      ['CRDP', 'PROOF CARD MACHINE'],
      ['TCSP', 'PROOF TCS'],
      ['TDSP', 'PROOF TDS'],
    ])
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'22')`,
        tenantId,
        code,
        name,
      );
    for (const [code, name, pct, account] of [
      ['PC', 'PROOF TCS 1', 1, 'TCSP'],
      ['PD', 'PROOF TDS 1', 1, 'TDSP'],
    ])
      await exec(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC","TAX_AC") VALUES ($1,'01',$2,0,$3,$4,$5)`,
        tenantId,
        code,
        name,
        pct,
        account,
      );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Transaction','Purchase Invoice','Y','Y','Y','Y'),
             ($1,'01','01',$2,'Purchase','Purchase Return','Y','Y','Y','Y')`,
      tenantId,
      LOGIN,
    );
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
  }, 60_000);

  beforeEach(async () => {
    for (const table of await tenantTables(owner)) {
      const cols = (await owner.$queryRawUnsafe(
        `SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name='VCH_NO'`,
        table,
      )) as unknown[];
      if (cols.length && table !== 'BOOK_DATA' && table !== 'BOOK_DETL')
        await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
    }
    await setFlag('CO_SET_NEW', 'NEGATIVE_STK_SALE', 'Y');
    await setFlag('CO_SET', 'EMP_CODE_MANDATORY', 'N');
    await setFlag('CO_SET_NEW', 'COUNTER_STK', 'N');
    await rights('Y', 'Y');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('PUR-175/176: employee, cheque bank and card bank are asked for before anything is saved (TR_PURC.cs:12402-12419)', async () => {
    await setFlag('CO_SET', 'EMP_CODE_MANDATORY', 'Y');
    await refused(purchase('PR', [LINE]), 'Please Select Employee Code and Try......');
    await setFlag('CO_SET', 'EMP_CODE_MANDATORY', 'N');
    await refused(
      purchase('PR', [LINE], { chequeAmt: 1000 }),
      'Please Select Bank Account And Try Because Chq Rec Amt <> 0......',
    );
    await refused(
      purchase('PR', [LINE], { cardAmt: 500, bankAc: 'BNKP' }),
      'Please Select Card Bank Account And Try Because Card Amt <> 0......',
    );
  });

  it('PUR-178: company type B refuses a new bill and still lets an old one be changed (TR_PURC.cs:12420)', async () => {
    const vchNo = await create('/purchases', purchase('PR', [LINE]));
    const type = async (value: string | null) =>
      exec(`UPDATE "CO_MAST" SET "CO_TYPE"=$2 WHERE tenant_id=$1`, tenantId, value);
    const [prior] = await query(`SELECT "CO_TYPE" t FROM "CO_MAST" WHERE tenant_id=$1`, tenantId);
    try {
      await type('B');
      const answer = await call('POST', '/purchases', purchase('PR', [LINE]));
      expect(answer.statusCode).toBe(400);
      expect(answer.body).toContain(
        'You Cant Save This Voucher Becouse This Company Type is B......',
      );
      const edited = await call('PUT', `/purchases/${vchNo}?coBook=PR`, {
        ...purchase('PR', [LINE], { billNo: 'B-9' }),
        expectedVersion: await version(vchNo),
      });
      expect(edited.statusCode, edited.body).toBe(200);
    } finally {
      await type((prior?.t as string | null) ?? null);
    }
  });

  it('PUR-179: a date before the first or after the last day of the year is refused, both days are taken (TR_PURC.cs:12427)', async () => {
    const message =
      'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
    await refused(purchase('PR', [LINE], { vchDate: `${startYear}-03-31` }), message);
    await refused(purchase('PR', [LINE], { vchDate: `${startYear + 1}-04-01` }), message);
    await create('/purchases', purchase('PR', [LINE], { vchDate: `${startYear}-04-01` }));
    await create('/purchases', purchase('PR', [LINE], { vchDate: `${startYear + 1}-03-31` }));
  });

  it('PUR-181/253: without the Edit or Delete right the bill stays, unless the bill itself allows it (TR_PURC.cs:12439, :13429)', async () => {
    const vchNo = await create('/purchases', purchase('PR', [LINE]));
    const before = await legs(vchNo);
    await rights('N', 'N');
    const edit = async () =>
      call('PUT', `/purchases/${vchNo}?coBook=PR`, {
        ...purchase('PR', [{ ...LINE, rate: 7000 }]),
        expectedVersion: await version(vchNo),
      });
    const remove = async () =>
      call('DELETE', `/purchases/${vchNo}?coBook=PR&expectedVersion=${await version(vchNo)}`);
    for (const answer of [await edit(), await remove()]) {
      expect([400, 403]).toContain(answer.statusCode);
      expect(answer.body).toContain('You Have No Rights.....');
    }
    expect(await legs(vchNo)).toEqual(before);
    // UsUPdate and UsDelete are the bill's own USER_UPDATE and USER_DELETE.
    await exec(
      `UPDATE "PR_DATA" SET "USER_UPDATE"='Y',"USER_DELETE"='Y' WHERE tenant_id=$1`,
      tenantId,
    );
    expect((await edit()).statusCode).toBe(200);
    await exec(`UPDATE "PR_DATA" SET "USER_DELETE"='Y' WHERE tenant_id=$1`, tenantId);
    expect((await remove()).statusCode).toBe(200);
  });

  it('PUR-182: a bill without a party (TR_PURC.cs:12445)', async () => {
    const answer = await call('POST', '/purchases', purchase('PR', [LINE], { acCode: '' }));
    expect(answer.statusCode).toBe(400);
    expect(answer.body.toLowerCase()).toContain('please insert party and try');
  });

  it('PUR-184/185: with COUNTER_STK Y a tag needs its counter, an item line does not (TR_PURC.cs:12460-12478)', async () => {
    await setFlag('CO_SET_NEW', 'COUNTER_STK', 'Y');
    await refused(
      purchase('PR', [{ ...LINE, tagNo: 'PF1001' }]),
      'Please Insert Tag Entry Counter Code and Try Because It is Mandatory...',
    );
    await create('/purchases', purchase('PR', [LINE]));
    const vchNo = await create(
      '/purchases',
      purchase('PR', [{ ...LINE, tagNo: 'PF1002', tblCode: '01', designNo: 'D7' }]),
    );
    // On the item line and on the tag itself (TR_PURC_HM.cs:8220-8221).
    for (const table of ['PR_DETL', 'BAR_DETL'])
      expect((await rows(table, 'PR', vchNo)).map((r) => [r.TBL_CODE, r.DESIGN_NO])).toEqual([
        ['01', 'D7'],
      ]);
    // The tag grid under an item line (TR_PURC.cs:12460-12478, :12954).
    const tags = (tblCode?: string) => [
      { tagNo: 'PF1003', pcs: 1, grossWt: 10, netWt: 10, tblCode },
    ];
    const blank = await call('POST', '/purchases', purchase('PR', [{ ...LINE, tags: tags() }]));
    expect(blank.statusCode).toBe(400);
    expect(blank.body).toContain('Please Insert Tag Entry Counter Code and Try');
    const grid = await create('/purchases', purchase('PR', [{ ...LINE, tags: tags('01') }]));
    expect((await rows('BAR_DETL', 'PR', grid)).map((r) => r.TBL_CODE)).toEqual(['01']);
  });

  it('PUR-198/234: metal bought without a rate is owed in fine, gold and silver (TR_PURC.cs:7548, :12579; Ac_Ledr.cs:466-468)', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [{ ...LINE, rate: 0, otherFineWt: 0.5, silverFineWt: 2 }]),
    );
    const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
    // PurcAcFine = 7.500 + 0.500 of the unpriced line; the save adds the OFine total 0.500 once more.
    expect(Number(head!.PARTY_FINE)).toBe(8.5);
    const fine = (await rows('AC_DATA', 'PR', vchNo, '"LEDR_KEY"')).map((r) => [
      String(r.LEDR_KEY).slice(-2),
      r.AC_CODE,
      r.LD_CODE,
      r.IT_TYPE,
      r.SIGN,
      Number(r.FINE_WT),
      Number(r.DR_AMT) + Number(r.CR_AMT),
    ]);
    // 29: ITM_FINE + ITM_OTH_FINE against the group's PURC_AC; 30: SILVER_FINE against 00009. No money.
    expect(fine).toEqual([
      ['29', 'SUPT1', 'PURCHASE', 'G', '+', 8, 0],
      ['30', 'SUPT1', '00009', 'S', '+', 2, 0],
    ]);
  });

  it('PUR-225: with PURC_WITH_LBR N labour and other amount go to the account of slot 4 (Ac_Ledr.cs:416-421)', async () => {
    const [slot] = await query(
      `SELECT "AC_CODE" ac FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='PR' AND "SR_NO"=4`,
      tenantId,
    );
    const line = { ...LINE, labourAmount: 300, otherAmount: 50 };
    // PURC_WITH_LBR is read only for a book whose Item Type is not A; an A book posts every line (Ac_Ledr.cs:410, :414).
    const itemType = (value: unknown) =>
      exec(
        `UPDATE "BOOK_DATA" SET "ITM_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='PR'`,
        tenantId,
        value,
      );
    const [book] = await query(
      `SELECT "ITM_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PR'`,
      tenantId,
    );
    const debits = async () =>
      (await legs(await create('/purchases', purchase('PR', [line])))).filter((l) => l[3] !== 0);
    try {
      await itemType('G');
      await setFlag('CO_SET', 'PURC_WITH_LBR', 'N');
      // A G book posts to its slot 1, the installer's 00008 PURCHASE GOLD A/C on a company provisioned since O7.
      expect(await debits()).toEqual([
        ['10', '00008', 'SUPT1', 45000, 0],
        ['11', slot!.ac, 'SUPT1', 350, 0],
      ]);
      await setFlag('CO_SET', 'PURC_WITH_LBR', 'Y');
      expect((await debits()).map((l) => l.slice(1))).toEqual([['00008', 'SUPT1', 45350, 0]]);
    } finally {
      await itemType(book?.t);
      await setFlag('CO_SET', 'PURC_WITH_LBR', 'Y');
    }
  });

  it('PUR-227/230: TCS, cheque and card post their own pairs (Ac_Ledr.cs:434, :444-450)', async () => {
    const vchNo = await create(
      '/purchases',
      purchase('PR', [LINE], {
        ...{ tcsCode: 'PC', tcsPct: 1, chequeAmt: 1000, bankAc: 'BNKP' },
        ...{ cardAmt: 500, cardAc: 'CRDP' },
      }),
    );
    const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
    // TCS 1% of 45,000 = 450; 45,450 less 1,500 paid.
    expect([head!.TCS_AMT, head!.TOT_AMT, head!.BILL_OS].map(Number)).toEqual([450, 45450, 43950]);
    const found = await legs(vchNo);
    expect(found.filter((l) => l[0] !== '01' && l[1] !== 'PURCHASE')).toEqual([
      ['13', 'TCSP', 'SUPT1', 450, 0],
      ['18', 'SUPT1', 'BNKP', 1000, 0],
      ['19', 'BNKP', 'SUPT1', 0, 1000],
      ['20', 'SUPT1', 'CRDP', 500, 0],
      ['21', 'CRDP', 'SUPT1', 0, 500],
    ]);
    const sum = (at: 3 | 4) => found.reduce((n, l) => n + Number(l[at]), 0);
    expect(sum(3)).toBe(sum(4));
  });

  it('PUR-199/237: TDS is kept on the bill and has its row in the day book (TR_PURC.cs:12590-12597, Ac_Rojmel.cs:140)', async () => {
    try {
      await setFlag('CO_SET_NEW', 'PR_TDS_TAX', 'Y');
      const vchNo = await create(
        '/purchases',
        purchase('PR', [LINE], { tdsCode: 'PD', tdsPct: 1 }),
      );
      const [head] = await rows('PR_DATA', 'PR', vchNo, '"VCH_NO"');
      expect(head!.TDS_CODE).toBe('PD');
      expect(
        [head!.TDS_PRC, head!.TDS_AMT, head!.ROF_AMT, head!.TOT_AMT, head!.BILL_OS].map(Number),
      ).toEqual([1, 450, 0, 45000, 44550]);
      const day = (await rows('ROJ_MEL_DATA', 'PR', vchNo, '"LEDR_KEY"')).find(
        (r) => r.AC_CODE === 'TDSP',
      );
      expect([String(day!.LEDR_KEY).slice(-2), day!.LD_CODE, Number(day!.DR_AMT)]).toEqual([
        '08',
        'SUPT1',
        450,
      ]);
    } finally {
      await setFlag('CO_SET_NEW', 'PR_TDS_TAX', 'N');
    }
  });

  it('PUR-244: a save that fails at its last table leaves nothing behind (TR_PURC.cs:12557-13279, PurcTran)', async () => {
    const holding = async () => {
      const found: string[] = [];
      for (const table of await tenantTables(owner)) {
        const cols = await query(
          `SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name='VCH_NO'`,
          table,
        );
        if (!cols.length || table === 'BOOK_DATA' || table === 'BOOK_DETL') continue;
        const [n] = await query(
          `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1`,
          tenantId,
        );
        if (n!.n) found.push(table);
      }
      return found;
    };
    const payload = purchase('PR', [{ ...LINE, tagNo: 'PF3001' }], { cashAmt: 100 });
    await exec(
      `CREATE FUNCTION proof_refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'proof'; END $$`,
    );
    // Deferred: it fires at the commit, after every table of the bill was written.
    await exec(
      `CREATE CONSTRAINT TRIGGER proof_refuse AFTER INSERT ON "ROJ_MEL_DATA" DEFERRABLE INITIALLY DEFERRED
         FOR EACH ROW WHEN (NEW.tenant_id='${tenantId}') EXECUTE FUNCTION proof_refuse()`,
    );
    try {
      const answer = await call('POST', '/purchases', payload);
      expect(answer.statusCode).toBeGreaterThanOrEqual(400);
      expect(await holding()).toEqual([]);
    } finally {
      await exec(`DROP TRIGGER proof_refuse ON "ROJ_MEL_DATA"`);
      await exec(`DROP FUNCTION proof_refuse()`);
    }
    await create('/purchases', payload);
    expect(await holding()).toEqual(
      expect.arrayContaining(['AC_DATA', 'BAR_DETL', 'MAIN_STOCK', 'PR_DATA', 'PR_DETL']),
    );
  });

  it('PUR-252: a bill on or before the lock date is not deleted, the day after it is (TR_PURC.cs:13424)', async () => {
    const vchNo = await create('/purchases', purchase('PR', [LINE]));
    const [prior] = await query(`SELECT "LOCK_DATE" d FROM "CO_SET" WHERE tenant_id=$1`, tenantId);
    const lock = (day: unknown) =>
      exec(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, tenantId, day);
    const remove = async () =>
      call('DELETE', `/purchases/${vchNo}?coBook=PR&expectedVersion=${await version(vchNo)}`);
    try {
      await lock(DAY);
      const answer = await remove();
      expect(answer.statusCode).toBe(400);
      expect(answer.body).toContain('You Cant Save and Delete This Voucher Becouse Lock Date is =');
      await lock(`${startYear}-05-09`);
      expect((await remove()).statusCode).toBe(200);
    } finally {
      await lock(prior?.d ?? null);
    }
  });

  it.each([
    ['P', 2, 150], // 300 / 2 pieces
    ['N', 2, 30], // 300 / 10.000 net
    ['K', 2, 30000], // 300 / 10.000 net x 1000
    ['G', 2, 25], // 300 / 12.000 gross
  ])(
    'PUR-133: LBR_RATE_GEN Y works the %s rate back from a typed amount (TR_PURC.cs:7239-7257)',
    async (type, pcs, rate) => {
      try {
        await setFlag('CO_SET', 'LBR_RATE_GEN', 'Y');
        const vchNo = await create(
          '/purchases',
          purchase('PR', [{ ...LINE, pcs, grossWt: 12, labourType: type, labourAmount: 300 }]),
        );
        const [line] = await rows('PR_DETL', 'PR', vchNo);
        expect([Number(line!.LBR_AMT), Number(line!.LBR_RATE)]).toEqual([300, rate]);
      } finally {
        await setFlag('CO_SET', 'LBR_RATE_GEN', 'N');
      }
    },
  );
});
