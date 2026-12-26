import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The rows of Approval Isu and Approval Rtn as TR_APR_ISU saves them. Expected figures are worked by hand from:
 * - MSG_EnterCell (TR_APR_ISU.cs:3465-3627): the return's weights, purity, labour and amounts are typed as on the issue;
 * - the save (:6101-6258): the rows are deleted and written again from the grid, a row counts when `ITM_GWT + LBR_AMT +
 *   OTH_AMT <> 0` or it has an item and an Mrp (:6156), a row without a tag saves TAG_NO 'N' (:6192-6195);
 * - `UPDATE APR_DETL SET ISU_REC = 'Y'` for the named issue line (:6412-6417), whatever weight came back;
 * - Ac_Stock.Apr_Isu_Stk (Ac_Stock.cs:60-85): '-' on the issue, '+' on the return, with the row's own figures.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'apr-rows-desktop';
const PASSWORD = 'Approval-Rows!2026';
const SECRET = 'approval-rows-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const PARTY = 'APRROW1';
const LOOSE = 'LOOSE';
const DIA = 'DIA01';

(enabled ? describe : describe.skip)('Approval Isu / Rtn rows as the desktop', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const wipe = async () => {
    const found = await query<Array<{ table_name: string }>>(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of found)
      await exec(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const inject = (
    method: 'POST' | 'PUT' | 'GET' | 'DELETE',
    url: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) => app.inject({ method, url, headers: { cookie, ...headers }, payload: payload as any });
  const ok = async (status: number, ...args: Parameters<typeof inject>) => {
    const answer = await inject(...args);
    expect(answer.statusCode, answer.body).toBe(status);
    return answer.json() as any;
  };

  const head = { vchDate: DAY, partyAc: PARTY, empCode: 'E01' };
  /** 5 loose pieces of 10.000 g gross and net, touch 91.60, labour 5 a piece = 25.00. */
  const loose = {
    itCode: LOOSE,
    pcs: 5,
    grossWt: 10,
    netWt: 10,
    touch: 91.6,
    fineWt: 9.16,
    labourType: 'P',
    labourRate: 5,
    labourAmount: 25,
  };
  const stone = {
    itCode: DIA,
    pcs: 4,
    grossWt: 0.5,
    karigarWt: 0.5,
    rateType: 'W',
    rate: 1000,
    amount: 500,
    netAmount: 500,
    conWt: 0.1,
  };
  const issue = (lines: unknown[]) =>
    ok(201, 'POST', '/tour/issue', { coBook: 'TUR', ...head, lines });
  const giveBack = (lines: unknown[], extra: object = {}) =>
    inject('POST', '/tour/return', { coBook: 'TRR', ...head, ...extra, lines });
  const from = (issueNo: string, origSrNo = 1) => ({
    origSrNo,
    isuNo: issueNo,
    isuYrcd: YEAR,
    isuDbcd: 'TUR',
    isuSrNo: origSrNo,
  });
  /** The operator's Yes to what stays out of an issue line (approvalPartReturn.ts). */
  const rest = (issueNo: string, restPcs: number, restGross: number, restNet = restGross) => ({
    partReturnAck: [{ issueKey: `${YEAR}/TUR/${issueNo}/1`, restPcs, restGross, restNet }],
  });
  const stock = async (itCode: string) =>
    (
      await query<Array<Record<string, number>>>(
        `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_PCS" ELSE -"ITM_PCS" END),0)::float8 pcs,
                coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_GWT" ELSE -"ITM_GWT" END),0)::float8 gwt,
                coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_NWT" ELSE -"ITM_NWT" END),0)::float8 nwt
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
        tenantId,
        itCode,
      )
    )[0];
  const details = (book: string) =>
    query<Array<Record<string, unknown>>>(
      `SELECT "VCH_NO" vch,"OLD_SRNO"::float8 sr,"IT_CODE" item,"TAG_NO" tag,"ITM_PCS"::float8 pcs,"ITM_GWT"::float8 gwt,
              "ITM_NWT"::float8 nwt,"ITM_FINE"::float8 fine,"LBR_AMT"::float8 lbr,"OTH_AMT"::float8 oth,
              "NET_AMT"::float8 net,"ISU_REC" rec,"ISU_NO" isu
         FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY "VCH_NO","SR_NO"`,
      tenantId,
      book,
    );
  const pending = () =>
    ok(200, 'GET', `/tour/return/pending-tags?coBook=TRR&partyAc=${PARTY}`) as Promise<any[]>;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,'Rows Party','10')`,
      tenantId,
      PARTY,
    );
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','E01','Rows Employee')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE","OTH_DETL_POSTING")
       VALUES ($1,'01',$2,'Loose Chain','G','LC','G','N'),($1,'01',$3,'Round Diamond','D','DI','W','Y')`,
      tenantId,
      LOOSE,
      DIA,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','rows',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: 'rows', password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });
  beforeEach(async () => {
    for (const table of [
      'APR_DATA',
      'APR_DETL',
      'APR_IDTL',
      'MAIN_STOCK',
      'DM_DATA',
      'REMARK_DATA',
      'TEMP_BOOK_DATA',
      'DELETE_DATA',
      'TOUCH_MAST',
      'COL_MAST',
      'DESIGN_DETL',
    ])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
    await exec(
      `UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('takes 3 of 5 loose pieces back, closes the issue line, and the rest comes back as a row typed by hand', async () => {
    const out = await issue([loose]);
    expect(await stock(LOOSE)).toEqual({ pcs: -5, gwt: -10, nwt: -10 });

    // 3 pieces, 6.000 g: fine 6.000 x 91.60 / 100 = 5.496; labour 3 x 5 = 15.00.
    const first = await giveBack(
      [{ ...from(out.voucherNo), itCode: LOOSE, pcs: 3, grossWt: 6, netWt: 6, labourAmount: 15 }],
      { origBook: 'TUR', origYear: YEAR, origVchNo: out.voucherNo, ...rest(out.voucherNo, 2, 4) },
    );
    expect(first.statusCode, first.body).toBe(201);
    expect(await details('TRR')).toEqual([
      expect.objectContaining({
        item: LOOSE,
        tag: 'N',
        pcs: 3,
        gwt: 6,
        nwt: 6,
        fine: 5.496,
        lbr: 15,
        isu: out.voucherNo,
      }),
    ]);
    // -5 + 3 = -2 pieces, -10 + 6 = -4 g stay out, but nothing is pending: the line is closed in full (:6412-6417).
    expect(await stock(LOOSE)).toEqual({ pcs: -2, gwt: -4, nwt: -4 });
    expect((await details('TUR'))[0]).toMatchObject({ rec: 'Y', pcs: 5, gwt: 10 });
    expect(await pending()).toEqual([]);

    // A second return cannot name the closed line again...
    const again = await giveBack([
      { ...from(out.voucherNo), itCode: LOOSE, pcs: 2, grossWt: 4, netWt: 4 },
    ]);
    expect(again.statusCode).toBe(400);
    expect(await stock(LOOSE)).toEqual({ pcs: -2, gwt: -4, nwt: -4 });

    // ...the rest comes back as a row typed by hand, which names no issue (:5224-5262, :6192-6195).
    const byHand = await giveBack([{ itCode: LOOSE, pcs: 2, grossWt: 4, netWt: 4, touch: 91.6 }]);
    expect(byHand.statusCode, byHand.body).toBe(201);
    expect(await stock(LOOSE)).toEqual({ pcs: 0, gwt: 0, nwt: 0 });
    expect((await details('TRR'))[1]).toMatchObject({
      item: LOOSE,
      tag: 'N',
      pcs: 2,
      fine: 3.664,
      isu: null,
    });

    // It opens, is edited, and is deleted; the first return's delete opens the issue line again.
    const restNo = byHand.json().voucherNo;
    const view = await ok(200, 'GET', `/tour/return/${restNo}?coBook=TRR`);
    expect(view.lines[0]).toMatchObject({ itCode: LOOSE, itName: 'Loose Chain', pcs: 2 });
    const edited = await ok(200, 'PUT', `/tour/return/${restNo}`, {
      coBook: 'TRR',
      ...head,
      expectedVersion: view.version,
      lines: [{ ...view.lines[0], grossWt: 3.5, netWt: 3.5, fineWt: 3.206, itName: undefined }].map(
        ({ oldSrNo, itCode, pcs, grossWt, netWt, fineWt }) => ({
          oldSrNo,
          itCode,
          pcs,
          grossWt,
          netWt,
          fineWt,
        }),
      ),
    });
    expect(await stock(LOOSE)).toEqual({ pcs: 0, gwt: -0.5, nwt: -0.5 });
    await ok(200, 'DELETE', `/tour/return/${restNo}?coBook=TRR&expectedVersion=${edited.version}`);
    const firstNo = first.json().voucherNo;
    const firstView = await ok(200, 'GET', `/tour/return/${firstNo}?coBook=TRR`);
    await ok(
      200,
      'DELETE',
      `/tour/return/${firstNo}?coBook=TRR&expectedVersion=${firstView.version}`,
    );
    expect(await stock(LOOSE)).toEqual({ pcs: -5, gwt: -10, nwt: -10 });
    expect(await pending()).toHaveLength(1);
  });

  it('asks before a part return closes the issue line in full, and saves nothing until the answer (:6412-6417)', async () => {
    const out = await issue([loose]);
    const line = { ...from(out.voucherNo), itCode: LOOSE, pcs: 3, grossWt: 6, netWt: 6 };
    const key = { 'idempotency-key': 'part-return-draft-0001' };
    const send = (lines: unknown[], extra: object = {}) =>
      inject('POST', '/tour/return', { coBook: 'TRR', ...head, ...extra, lines }, key);
    const nothing = async () => {
      expect(await details('TRR')).toEqual([]);
      expect(await stock(LOOSE)).toEqual({ pcs: -5, gwt: -10, nwt: -10 });
      expect((await details('TUR'))[0]!.rec).toBe('N');
      expect(await pending()).toHaveLength(1);
    };
    const asked = await send([line]);
    expect(asked.statusCode, asked.body).toBe(409);
    const refusal = asked.json();
    expect(refusal.error).toBe('approval-part-return');
    expect(refusal.details).toMatchObject({
      reason: 'confirm',
      rows: [
        {
          issueKey: `${YEAR}/TUR/${out.voucherNo}/1`,
          line: 1,
          restPcs: 2,
          restGross: 4,
          restNet: 4,
        },
      ],
    });
    expect(refusal.details.rows[0].question).toBe(
      `Loose Chain (${LOOSE}) of Approval Isu ${out.voucherNo}: 10.000 g went out and 6.000 g comes back. The other 4.000 g, 2 pcs will no longer be offered for a return or appear in any report.`,
    );
    await nothing();
    // A Yes to other figures, or to another line, is no answer.
    const stale = await send([line], rest(out.voucherNo, 2, 3));
    expect(stale.statusCode).toBe(409);
    expect(stale.json().details.reason).toBe('stale');
    expect((await send([line], rest('99999', 2, 4))).statusCode).toBe(409);
    await nothing();
    // The Yes goes under the draft's own key; the same request again answers with the saved voucher.
    const yes = await send([line], rest(out.voucherNo, 2, 4));
    expect(yes.statusCode, yes.body).toBe(201);
    const replay = await send([line], rest(out.voucherNo, 2, 4));
    expect(replay.json().voucherNo).toBe(yes.json().voucherNo);
    expect(await details('TRR')).toHaveLength(1);
    expect((await details('TUR'))[0]!.rec).toBe('Y');
  });

  it('asks for a changed rest on an edit, not for the one already accepted, and never for a whole return', async () => {
    const out = await issue([loose]);
    const whole = { ...from(out.voucherNo), itCode: LOOSE };
    const made = await giveBack([whole]);
    expect(made.statusCode, made.body).toBe(201);
    const no = made.json().voucherNo;
    const put = (version: string, extra: object) =>
      inject('PUT', `/tour/return/${no}`, {
        coBook: 'TRR',
        ...head,
        expectedVersion: version,
        ...extra,
      });
    const less = { ...whole, oldSrNo: 1, pcs: 5, grossWt: 9, netWt: 9, fineWt: 8.244 };
    const { version } = made.json();
    const asked = await put(version, { lines: [less] });
    expect(asked.statusCode).toBe(409);
    expect(asked.json().details.rows[0]).toMatchObject({ restPcs: 0, restGross: 1 });
    expect((await details('TRR'))[0]).toMatchObject({ gwt: 10 });
    const saved = await put(version, { lines: [less], ...rest(out.voucherNo, 0, 1) });
    expect(saved.statusCode, saved.body).toBe(200);
    const again = await put(saved.json().version, { lines: [less], vchDesc: 'AGAIN' });
    expect(again.statusCode, again.body).toBe(200);
    expect((await details('TRR'))[0]).toMatchObject({ gwt: 9 });
  });

  it('keeps a changed part return on an edit of its remark, and takes a changed weight on an edit', async () => {
    const out = await issue([loose]);
    const made = await giveBack(
      [{ ...from(out.voucherNo), itCode: LOOSE, pcs: 3, grossWt: 6, netWt: 6, labourAmount: 15 }],
      rest(out.voucherNo, 2, 4),
    );
    const no = made.json().voucherNo;
    const view = await ok(200, 'GET', `/tour/return/${no}?coBook=TRR`);
    const row = { oldSrNo: 1, ...from(out.voucherNo), itCode: LOOSE };
    const same = await ok(200, 'PUT', `/tour/return/${no}`, {
      coBook: 'TRR',
      ...head,
      vchDesc: 'PART RETURN',
      expectedVersion: view.version,
      lines: [row],
    });
    expect((await details('TRR'))[0]).toMatchObject({ pcs: 3, gwt: 6, fine: 5.496, lbr: 15 });
    await ok(200, 'PUT', `/tour/return/${no}`, {
      coBook: 'TRR',
      ...head,
      expectedVersion: same.version,
      lines: [{ ...row, pcs: 4, grossWt: 8, netWt: 8, fineWt: 7.328 }],
      ...rest(out.voucherNo, 1, 2),
    });
    expect(await stock(LOOSE)).toEqual({ pcs: -1, gwt: -2, nwt: -2 });
  });

  it('returns with a stone lowered or taken off', async () => {
    const out = await issue([{ ...loose, stones: [stone] }]);
    const lowered = await giveBack([
      {
        ...from(out.voucherNo),
        itCode: LOOSE,
        stones: [{ ...stone, isrNo: 1, pcs: 3, grossWt: 0.4, amount: 400, netAmount: 400 }],
      },
    ]);
    expect(lowered.statusCode, lowered.body).toBe(201);
    const stones = () =>
      query<Array<Record<string, unknown>>>(
        `SELECT "CO_BOOK" book,"IT_PCS"::float8 pcs,"IT_GWT"::float8 gwt,"IT_NET_AMT"::float8 net FROM "APR_IDTL"
          WHERE tenant_id=$1 ORDER BY "CO_BOOK"`,
        tenantId,
      );
    expect(await stones()).toEqual([
      { book: 'TRR', pcs: 3, gwt: 0.4, net: 400 },
      { book: 'TUR', pcs: 4, gwt: 0.5, net: 500 },
    ]);
    // DM_DATA (Ac_Stock.cs:887-892): 0.500 out, 0.400 back.
    expect(
      await query(
        `SELECT "CO_BOOK" book,"DM_SIGN" sign,"DM_WT"::float8 wt FROM "DM_DATA" WHERE tenant_id=$1 ORDER BY "CO_BOOK"`,
        tenantId,
      ),
    ).toEqual([
      { book: 'TRR', sign: '+', wt: 0.4 },
      { book: 'TUR', sign: '-', wt: 0.5 },
    ]);
    const no = lowered.json().voucherNo;
    const view = await ok(200, 'GET', `/tour/return/${no}?coBook=TRR`);
    await ok(200, 'PUT', `/tour/return/${no}`, {
      coBook: 'TRR',
      ...head,
      expectedVersion: view.version,
      lines: [{ oldSrNo: 1, ...from(out.voucherNo), itCode: LOOSE, stones: [] }],
    });
    expect(await stones()).toEqual([{ book: 'TUR', pcs: 4, gwt: 0.5, net: 500 }]);
  });

  it('refuses a tag on the return that names no issue line', async () => {
    const answer = await giveBack([
      { itCode: LOOSE, tagNo: 'T0001', vchSrno: 1, pcs: 1, grossWt: 1 },
    ]);
    expect(answer.statusCode).toBe(400);
    expect(await stock(LOOSE)).toEqual({ pcs: 0, gwt: 0, nwt: 0 });
  });

  it('passes over a row without weight, labour, other amount or Mrp and names a weight without an item', async () => {
    // :6156: the second row is no row; the desktop writes the others without a word.
    await issue([loose, { itCode: LOOSE, pcs: 1 }]);
    expect(await details('TUR')).toHaveLength(1);
    const refused = await inject('POST', '/tour/issue', {
      coBook: 'TUR',
      ...head,
      lines: [loose, { itCode: '', grossWt: 2, netWt: 2 }],
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toContain('approval line 2 needs an item');
    expect(await details('TUR')).toHaveLength(1);
  });

  it('fills the product and rate type of an item typed by hand from its master', async () => {
    await issue([loose]);
    expect(
      await query(
        `SELECT "PR_CODE" pr,"RATE_TYPE" rt,"IT_TYPE" it FROM "APR_DETL" WHERE tenant_id=$1`,
        tenantId,
      ),
    ).toEqual([{ pr: 'LC', rt: 'G', it: 'G' }]);
  });

  it('deletes an opened voucher that is saved with every row taken off', async () => {
    // :6101-6142 deletes the header and rows and writes neither back when no row has a figure.
    const out = await issue([loose]);
    const back = await giveBack([{ ...from(out.voucherNo), itCode: LOOSE }]);
    const backNo = back.json().voucherNo;
    const view = await ok(200, 'GET', `/tour/return/${backNo}?coBook=TRR`);
    const gone = await ok(200, 'PUT', `/tour/return/${backNo}`, {
      coBook: 'TRR',
      ...head,
      expectedVersion: view.version,
      lines: [],
    });
    expect(gone).toMatchObject({ emptied: true });
    expect(await details('TRR')).toEqual([]);
    expect(await stock(LOOSE)).toEqual({ pcs: -5, gwt: -10, nwt: -10 });
    expect(await pending()).toHaveLength(1);

    const outView = await ok(200, 'GET', `/tour/${out.voucherNo}?coBook=TUR`);
    await ok(200, 'PUT', `/tour/${out.voucherNo}`, {
      coBook: 'TUR',
      ...head,
      expectedVersion: outView.version,
      lines: [],
    });
    for (const table of ['APR_DATA', 'APR_DETL', 'MAIN_STOCK', 'TEMP_BOOK_DATA'])
      expect(
        await query(
          `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK" IN ('TUR','TRR')`,
          tenantId,
        ),
        table,
      ).toEqual([{ n: 0 }]);
    // A new voucher without rows is still refused.
    expect(
      (await inject('POST', '/tour/issue', { coBook: 'TUR', ...head, lines: [] })).statusCode,
    ).toBe(400);
  });

  it('does not empty an issue whose line came back', async () => {
    const out = await issue([loose]);
    await giveBack([{ ...from(out.voucherNo), itCode: LOOSE }]);
    const view = await ok(200, 'GET', `/tour/${out.voucherNo}?coBook=TUR`);
    // What Delete checks before it asks (:6627-6634).
    expect(view.deleteRefusal).toContain('Approval Returne');
    const refused = await inject('PUT', `/tour/${out.voucherNo}`, {
      coBook: 'TUR',
      ...head,
      expectedVersion: view.version,
      lines: [],
    });
    expect(refused.statusCode).toBe(400);
    expect(await details('TUR')).toHaveLength(1);
  });

  it('gives the lock date with the voucher', async () => {
    const out = await issue([loose]);
    await exec(
      `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
      DAY,
    );
    expect(await ok(200, 'GET', `/tour/${out.voucherNo}?coBook=TUR`)).toMatchObject({
      lockDate: DAY,
      userDelete: false,
      deleteRefusal: '',
    });
  });

  it("reads the party's stone rates, the column setup and the design help", async () => {
    await exec(
      `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_RATE") VALUES ($1,'01','01',$2,$3,410)`,
      tenantId,
      PARTY,
      DIA,
    );
    const rateUrl = `/tour/tag-rate?coBook=TUR&tagNo=NONE&vchDate=${DAY}`;
    expect(await ok(200, 'GET', `${rateUrl}&partyAc=${PARTY}`)).toMatchObject({
      stoneRates: { [DIA]: 410 },
    });
    expect(await ok(200, 'GET', rateUrl)).not.toHaveProperty('stoneRates');

    await exec(
      `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO")
       VALUES ($1,'01','APR_DETL','LsWt','Less','Y'),($1,'01','TAG_IDTL','DmCode','DmCode','N')`,
      tenantId,
    );
    const helps = await ok(200, 'GET', '/tour/return/entry-helps?coBook=TRR');
    expect(helps.columns).toEqual([{ name: 'LsWt', caption: 'Less', hidden: false }]);
    expect(helps.stoneColumns).toEqual([expect.objectContaining({ name: 'DmCode', hidden: true })]);

    await exec(
      `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","BOOK_NAME","PR_CODE","SR_NO","DESIGN_NO","ITM_SIZE","KR_NAME","ITM_GWT","ITM_TOUCH","ITM_WEST_PRC","LBR_PRC","LBR_RATE")
       VALUES ($1,'01','BOOK A','LC',1,'CH-1','18','KR1',12.5,91.6,3,0,250),($1,'01','BOOK A','DI',1,'OTHER','','',1,1,1,1,1)`,
      tenantId,
    );
    expect(await ok(200, 'GET', `/tour/design-help?coBook=TUR&itCode=${LOOSE}`)).toEqual([
      expect.objectContaining({
        designNo: 'CH-1',
        size: '18',
        karigar: 'KR1',
        grossWt: 12.5,
        labourPct: 0,
        labourRate: 250,
      }),
    ]);
  });
});
