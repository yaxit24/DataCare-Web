import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { saveEntityImage } from '../src/modules/images/entityImage.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * WP-V3: the Approval Isu / Approval Rtn helps of TR_APR_ISU through the real routes on forced RLS.
 * Expected values come from the desktop source:
 *
 * - BtnF1_Click (TR_APR_ISU.cs:6906-6933) lists VchNo, VchDate, PartyName, VchDesc, User of APR_DATA for the
 *   session's company, location, year and the open book, ORDER BY VCH_NO.
 * - btnIsuNo_Click APR RTN (:7572-7589) lists APR ISU vouchers that still have ISU_REC = 'N' lines, any year,
 *   with COUNT(*) of those lines (TagQtyM), year and book.
 * - tIsuNo_KeyDown (:7599-7774) loads the issue's ISU_REC = 'N' lines and sets the Party from APR_DETL.AC_CODE
 *   (:7621-7628) before "All Item In This Voucher Import?".
 * - The Tag No cell (:4741-4777) finds the party's open APR ISU line by tag, in the typed Isu No or across all the
 *   party's issues, otherwise lists every open line of the party ORDER BY CO_YEAR, CO_BOOK, VCH_NO, SR_NO.
 * - Save (:6133, :6174-6237) writes the header ISU_NO from the Isu No box and ISU_NO/ISU_YRCD/ISU_DBCD/ISU_SRNO
 *   per grid row, so one return can close lines of several issues; :6414 marks each source line ISU_REC = 'Y'.
 * - btnExel_Click (:8194-8199) needs the print right.
 * - MSG_RowColChange (:7135-7177) shows the line's tag picture from TAG_IMAGE_DATA (TAG_NO, VCH_SRNO).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wpv3-apr-help';
const sentinelTenant = 'wpv3-apr-help-sentinel';
const PASSWORD = 'WPV3-Approval-Test!2026';
const SECRET = 'wpv3-approval-help-signing-secret-over-thirty-two';
const ADMIN = 'aphadmin';
const VIEWER = 'aphviewer';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const ISSUE_BOOK = 'TUR';
const RETURN_BOOK = 'TRR';
const PARTY = 'APHPARTY';
const PARTY_NAME = 'Approval Help Customer';
const OTHER = 'APHOTHER';
const ITEM = 'APH01';
const TAGS = ['APH00001', 'APH00002', 'APH00003'] as const;
const SRNO = 992200001;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

const BUSINESS_TABLES = [
  'APR_DATA',
  'APR_DETL',
  'APR_IDTL',
  'MAIN_STOCK',
  'DM_DATA',
  'BAR_DETL',
  'TEMP_BOOK_DATA',
  'REMARK_DATA',
  'DELETE_DATA',
] as const;
const NO_CHANGE = { added: {}, removed: {} };

type Cookie = string;

(enabled ? describe : describe.skip)('WP-V3 Approval Isu / Rtn helps', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let adminCookie: Cookie;
  let viewerCookie: Cookie;

  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const request = (cookie: Cookie, method: string, url: string, payload?: unknown) =>
    app.inject({
      method: method as never,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
  const admin = (method: string, url: string, payload?: unknown) =>
    request(adminCookie, method, url, payload);

  const wipeTenant = async (tenant: string) => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
  };

  const login = async (name: string): Promise<Cookie> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    return (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };

  const seedTag = async (tagNo: string, serial: number) => {
    const sr = serial - SRNO + 1;
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
         "VCH_DATE","BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT",
         "ITM_TOUCH","ITM_FINE","IT_TYPE","APR_ISU","APP_TRFR")
       VALUES ($1,'01','01',$2,'TOP','09002',$3,$3,$4::date,'TAG OPENING','I',$5,$6,$7,1,$8,$9,91.6,0,
               'G','N','N')`,
      tenantId,
      YEAR,
      sr,
      DAY,
      tagNo,
      serial,
      ITEM,
      10 + sr,
      9 + sr,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TOP','09002',$3,1,$4::date,$5,$6,$7,'P','+',1,1,$8,$9)`,
      tenantId,
      YEAR,
      sr,
      DAY,
      ITEM,
      tagNo,
      serial,
      10 + sr,
      9 + sr,
    );
  };

  const tagLine = (index: number) => ({
    itCode: ITEM,
    tagNo: TAGS[index],
    vchSrno: SRNO + index,
    pcs: 1,
    grossWt: 11 + index,
    netWt: 10 + index,
    touch: 91.6,
    designNo: `D-${index + 1}`,
  });

  const issue = async (partyAc: string, lines: unknown[], vchDesc = 'ON APPROVAL') => {
    const response = await admin('POST', '/tour/issue', {
      coBook: ISSUE_BOOK,
      vchDate: DAY,
      partyAc,
      vchDesc,
      lines,
    });
    expect(response.statusCode, response.body).toBe(201);
    return (response.json() as { voucherNo: string }).voucherNo;
  };

  const isuRec = async (vchNo: string) =>
    (
      await query<Array<{ sr: number; rec: string }>>(
        `SELECT "OLD_SRNO"::int sr,"ISU_REC" rec FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2
          AND "VCH_NO"=$3 ORDER BY "OLD_SRNO"`,
        tenantId,
        ISSUE_BOOK,
        vchNo,
      )
    ).map((row) => `${row.sr}:${row.rec}`);

  const barFlags = async (tag: string) =>
    (
      await query<Array<{ apr: string; transfer: string }>>(
        `SELECT "APR_ISU" apr,"APP_TRFR" transfer FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        tenantId,
        tag,
      )
    ).map((row) => `${row.apr}/${row.transfer}`);
  const returnStock = (vchNo: string) =>
    query<Array<Record<string, unknown>>>(
      `SELECT "TAG_NO" tag,"TR_TYPE" tr,"ITM_SIGN" sign,"BOOK_NAME" book FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO","ISR_NO"`,
      tenantId,
      RETURN_BOOK,
      vchNo,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipeTenant(tenantId);
    await wipeTenant(sentinelTenant);
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01',$2,$3,'10'),($1,'01','01',$4,'Other Approval Party','10')`,
      tenantId,
      PARTY,
      PARTY_NAME,
      OTHER,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE")
       VALUES ($1,'01',$2,'Approval Help Ring','G','AP')`,
      tenantId,
      ITEM,
    );
    const hash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N'),($1,'01',$4,$3,'USER','N','N','N','N')`,
      tenantId,
      ADMIN,
      hash,
      VIEWER,
    );
    for (const subMenu of ['Approval Isu', 'Approval Rtn'])
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Sales',$3,'Y','N','N','N')`,
        tenantId,
        VIEWER,
        subMenu,
      );
    // A voucher of another tenant with the same visible number must never be listed.
    await exec(
      `INSERT INTO "APR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE")
       VALUES ($1,'01','01',$2,'TUR','00001',$3::date,'SENTINEL')`,
      sentinelTenant,
      YEAR,
      DAY,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    adminCookie = await login(ADMIN);
    viewerCookie = await login(VIEWER);
  });

  beforeEach(async () => {
    for (const table of [
      'APR_IDTL',
      'DM_DATA',
      'REMARK_DATA',
      'TEMP_BOOK_DATA',
      'DELETE_DATA',
      'APR_DETL',
      'APR_DATA',
      'ENTITY_IMAGE',
      'TAG_IMAGE_DATA',
    ])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
    await exec(
      `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK" IN ('TOP','TUR','TRR')`,
      tenantId,
    );
    await exec(`DELETE FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='TOP'`, tenantId);
    for (const [index, tag] of TAGS.entries()) await seedTag(tag, SRNO + index);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipeTenant(tenantId);
    if (owner) await wipeTenant(sentinelTenant);
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('lists the open book vouchers for F1 with the desktop columns, in voucher order', async () => {
    const first = await issue(PARTY, [tagLine(0)], 'first desc');
    const second = await issue(OTHER, [{ itCode: ITEM, pcs: 2, grossWt: 5, netWt: 5, touch: 75 }]);
    const users = await query<Array<{ vch: string; usr: string }>>(
      `SELECT "VCH_NO" vch,"MAIN_USER" usr FROM "APR_DATA" WHERE tenant_id=$1 ORDER BY "VCH_NO"`,
      tenantId,
    );
    const response = await admin('GET', `/tour/list?coBook=${ISSUE_BOOK}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual([
      {
        vchNo: first,
        vchDate: DAY,
        partyName: PARTY_NAME,
        vchDesc: 'FIRST DESC',
        user: users[0]!.usr,
      },
      {
        vchNo: second,
        vchDate: DAY,
        partyName: 'Other Approval Party',
        vchDesc: 'ON APPROVAL',
        user: users[1]!.usr,
      },
    ]);
    // The return book has none of them; a book of another family is refused.
    const returns = await admin('GET', `/tour/return/list?coBook=${RETURN_BOOK}`);
    expect(returns.statusCode, returns.body).toBe(200);
    expect(returns.json()).toEqual([]);
    expect((await admin('GET', `/tour/list?coBook=${RETURN_BOOK}`)).statusCode).toBe(400);
    expect((await request(viewerCookie, 'GET', `/tour/list?coBook=${ISSUE_BOOK}`)).statusCode).toBe(
      200,
    );
  });

  it('offers pending issues with issued, adjusted and balance lines, and imports one with its party', async () => {
    const first = await issue(PARTY, [tagLine(0), tagLine(1)]);
    const second = await issue(PARTY, [tagLine(2)]);
    const returned = await admin('POST', '/tour/return', {
      coBook: RETURN_BOOK,
      origBook: ISSUE_BOOK,
      origYear: YEAR,
      origVchNo: first,
      vchDate: DAY,
      partyAc: PARTY,
      lines: [{ origSrNo: 1, itCode: ITEM, tagNo: TAGS[0], vchSrno: SRNO }],
    });
    expect(returned.statusCode, returned.body).toBe(201);

    const pending = await admin('GET', `/tour/return/pending-issues?coBook=${RETURN_BOOK}`);
    expect(pending.statusCode, pending.body).toBe(200);
    expect(pending.json()).toEqual([
      {
        vchNo: first,
        vchDate: DAY,
        partyAc: PARTY,
        partyName: PARTY_NAME,
        issued: 2,
        adjusted: 1,
        balance: 1,
        year: YEAR,
        book: ISSUE_BOOK,
      },
      {
        vchNo: second,
        vchDate: DAY,
        partyAc: PARTY,
        partyName: PARTY_NAME,
        issued: 1,
        adjusted: 0,
        balance: 1,
        year: YEAR,
        book: ISSUE_BOOK,
      },
    ]);

    // B115: the import brings the issue's party; only the line still out comes back (tIsuNo_KeyDown).
    const source = await admin(
      'GET',
      `/tour/return/source?coBook=${RETURN_BOOK}&isuBook=${ISSUE_BOOK}&isuYear=${YEAR}&isuNo=${first}`,
    );
    expect(source.statusCode, source.body).toBe(200);
    const body = source.json() as { partyAc: string; partyName: string; lines: any[] };
    expect(body.partyAc).toBe(PARTY);
    expect(body.partyName).toBe(PARTY_NAME);
    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]).toMatchObject({
      itCode: ITEM,
      itName: 'Approval Help Ring',
      tagNo: TAGS[1],
      vchSrno: SRNO + 1,
      grossWt: 12,
      netWt: 11,
      touch: 91.6,
      designNo: 'D-2',
      origSrNo: 2,
      isuNo: first,
      isuYrcd: YEAR,
      isuDbcd: ISSUE_BOOK,
      isuSrNo: 2,
    });
    expect(body.lines[0]).not.toHaveProperty('oldSrNo');

    // A return book is required on the route, and the issue book must be an APR ISU book.
    const wrongBook = await admin(
      'GET',
      `/tour/return/source?coBook=${RETURN_BOOK}&isuBook=${RETURN_BOOK}&isuNo=${first}`,
    );
    expect(wrongBook.statusCode, wrongBook.body).toBe(400);
  });

  it('scans a tag across the party issues and lists the party open lines for help', async () => {
    const first = await issue(PARTY, [tagLine(0), tagLine(1)]);
    const second = await issue(PARTY, [tagLine(2)]);
    await issue(OTHER, [{ itCode: ITEM, pcs: 2, grossWt: 5, netWt: 5, touch: 75 }]);
    const tags = (url: string) =>
      admin('GET', `/tour/return/pending-tags?coBook=${RETURN_BOOK}&${url}`).then((r) => {
        expect(r.statusCode, r.body).toBe(200);
        return (r.json() as any[]).map((line) => `${line.isuNo}/${line.isuSrNo}/${line.tagNo}`);
      });
    // :4749: no Isu No, the tag is searched in all the party's open issues.
    expect(await tags(`partyAc=${PARTY}&tagNo=${TAGS[2]}`)).toEqual([`${second}/1/${TAGS[2]}`]);
    // :4745: an Isu No restricts the search to that issue.
    expect(
      await tags(
        `partyAc=${PARTY}&tagNo=${TAGS[2]}&isuBook=${ISSUE_BOOK}&isuYear=${YEAR}&isuNo=${first}`,
      ),
    ).toEqual([]);
    // Another party's tag is never offered.
    expect(await tags(`partyAc=${OTHER}&tagNo=${TAGS[0]}`)).toEqual([]);
    // :4756-4777: the help list, by year, book, voucher and line; the other party's line is not in it.
    expect(await tags(`partyAc=${PARTY}`)).toEqual([
      `${first}/1/${TAGS[0]}`,
      `${first}/2/${TAGS[1]}`,
      `${second}/1/${TAGS[2]}`,
    ]);
    expect(await tags(`partyAc=`)).toEqual([]);
  });

  it('saves one return across two issues with each line source, reopens, no-ops and reverses on delete', async () => {
    const first = await issue(PARTY, [tagLine(0), tagLine(1)]);
    const second = await issue(PARTY, [tagLine(2)]);
    const lines = [
      {
        origSrNo: 2,
        itCode: ITEM,
        tagNo: TAGS[1],
        vchSrno: SRNO + 1,
        isuNo: first,
        isuYrcd: YEAR,
        isuDbcd: ISSUE_BOOK,
      },
      {
        origSrNo: 1,
        itCode: ITEM,
        tagNo: TAGS[2],
        vchSrno: SRNO + 2,
        isuNo: second,
        isuYrcd: YEAR,
        isuDbcd: ISSUE_BOOK,
      },
    ];
    // No line source and no Isu No: refused before any write.
    const before = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const refused = await admin('POST', '/tour/return', {
      coBook: RETURN_BOOK,
      vchDate: DAY,
      partyAc: PARTY,
      lines: [{ origSrNo: 1, itCode: ITEM, tagNo: TAGS[0], vchSrno: SRNO }],
    });
    expect(refused.statusCode, refused.body).toBe(400);
    expect(diffTenant(before, await snapshotTenant(owner, tenantId, BUSINESS_TABLES))).toEqual(
      NO_CHANGE,
    );

    const created = await admin('POST', '/tour/return', {
      coBook: RETURN_BOOK,
      vchDate: DAY,
      partyAc: PARTY,
      lines,
    });
    expect(created.statusCode, created.body).toBe(201);
    const { voucherNo, version } = created.json() as { voucherNo: string; version: string };
    const [header] = await query<Array<Record<string, unknown>>>(
      `SELECT "ISU_NO" no,"ISU_YRCD" yr,"ISU_DBCD" book FROM "APR_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenantId,
      RETURN_BOOK,
      voucherNo,
    );
    expect(header).toEqual({ no: null, yr: null, book: null });
    const details = await query<Array<Record<string, unknown>>>(
      `SELECT "SR_NO"::int sr,"TAG_NO" tag,"ISU_NO" no,"ISU_YRCD" yr,"ISU_DBCD" book,"ISU_SRNO"::int isr,
              "ISU_LC_CODE" lc,"ISU_REC" rec,"BOOK_NAME" bn,"INOUT_TYPE" io
         FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      RETURN_BOOK,
      voucherNo,
    );
    expect(details).toEqual([
      {
        sr: 1,
        tag: TAGS[1],
        no: first,
        yr: YEAR,
        book: ISSUE_BOOK,
        isr: 2,
        lc: '01',
        rec: 'N',
        bn: 'APR RTN',
        io: 'I',
      },
      {
        sr: 2,
        tag: TAGS[2],
        no: second,
        yr: YEAR,
        book: ISSUE_BOOK,
        isr: 1,
        lc: '01',
        rec: 'N',
        bn: 'APR RTN',
        io: 'I',
      },
    ]);
    expect(await isuRec(first)).toEqual(['1:N', '2:Y']);
    expect(await isuRec(second)).toEqual(['1:Y']);
    // :6416 clears BAR_DETL.APR_ISU and APP_TRFR of every returned tag; Apr_Rtn_Stk writes I/+ (Ac_Stock.cs:60-85).
    expect(await barFlags(TAGS[0])).toEqual(['Y/N']);
    expect(await barFlags(TAGS[1])).toEqual(['N/N']);
    expect(await barFlags(TAGS[2])).toEqual(['N/N']);
    expect(await returnStock(voucherNo)).toEqual([
      { tag: TAGS[1], tr: 'I', sign: '+', book: 'APR RTN' },
      { tag: TAGS[2], tr: 'I', sign: '+', book: 'APR RTN' },
    ]);
    const view = await admin('GET', `/tour/return/${voucherNo}?coBook=${RETURN_BOOK}`);
    expect(view.statusCode, view.body).toBe(200);
    const opened = view.json() as { origVchNo: string; lines: any[] };
    expect(opened.origVchNo).toBe('');
    expect(opened.lines.map((line) => [line.isuNo, line.isuDbcd, line.origSrNo])).toEqual([
      [first, ISSUE_BOOK, 2],
      [second, ISSUE_BOOK, 1],
    ]);

    // Save unchanged: nothing changes.
    const unchangedBefore = await snapshotTenant(owner, tenantId, BUSINESS_TABLES);
    const same = await admin('PUT', `/tour/return/${voucherNo}`, {
      coBook: RETURN_BOOK,
      vchDate: DAY,
      partyAc: PARTY,
      expectedVersion: version,
      lines: opened.lines.map((line) => ({
        oldSrNo: line.oldSrNo,
        origSrNo: line.origSrNo,
        itCode: line.itCode,
        tagNo: line.tagNo,
        vchSrno: line.vchSrno,
        isuNo: line.isuNo,
        isuYrcd: line.isuYrcd,
        isuDbcd: line.isuDbcd,
      })),
    });
    expect(same.statusCode, same.body).toBe(200);
    expect((same.json() as { version: string }).version).toBe(version);
    expect(
      diffTenant(unchangedBefore, await snapshotTenant(owner, tenantId, BUSINESS_TABLES)),
    ).toEqual(NO_CHANGE);

    // Edit: drop the line of issue 2. The edit first reopens every source (:6666) and then closes the kept lines
    // again (:6414), so issue 2 is open and its tag is back on approval; issue 1 line 2 stays returned.
    const edited = await admin('PUT', `/tour/return/${voucherNo}`, {
      coBook: RETURN_BOOK,
      vchDate: DAY,
      partyAc: PARTY,
      expectedVersion: version,
      lines: [opened.lines[0]].map((line) => ({
        oldSrNo: line.oldSrNo,
        origSrNo: line.origSrNo,
        itCode: line.itCode,
        tagNo: line.tagNo,
        vchSrno: line.vchSrno,
        isuNo: line.isuNo,
        isuYrcd: line.isuYrcd,
        isuDbcd: line.isuDbcd,
      })),
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const editedVersion = (edited.json() as { version: string }).version;
    expect(await isuRec(first)).toEqual(['1:N', '2:Y']);
    expect(await isuRec(second)).toEqual(['1:N']);
    expect(await barFlags(TAGS[1])).toEqual(['N/N']);
    expect(await barFlags(TAGS[2])).toEqual(['Y/N']);
    expect(await returnStock(voucherNo)).toEqual([
      { tag: TAGS[1], tr: 'I', sign: '+', book: 'APR RTN' },
    ]);

    const removed = await admin(
      'DELETE',
      `/tour/return/${voucherNo}?coBook=${RETURN_BOOK}&expectedVersion=${editedVersion}`,
    );
    expect(removed.statusCode, removed.body).toBe(200);
    expect(await isuRec(first)).toEqual(['1:N', '2:N']);
    expect(await isuRec(second)).toEqual(['1:N']);
    // :6674-6680: the delete puts every returned tag back on approval.
    expect(await barFlags(TAGS[1])).toEqual(['Y/N']);
    expect(await barFlags(TAGS[2])).toEqual(['Y/N']);
    expect(await returnStock(voucherNo)).toEqual([]);
    const [left] = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
      tenantId,
      RETURN_BOOK,
    );
    expect(left!.n).toBe(0);
  });

  it('keeps a saved Isu No on edit: tIsuNo is read-only and Save writes it back (TR_APR_ISU.cs:2296, :5814, :6133)', async () => {
    const first = await issue(PARTY, [tagLine(0)]);
    const created = await admin('POST', '/tour/return', {
      coBook: RETURN_BOOK,
      origBook: ISSUE_BOOK,
      origYear: YEAR,
      origVchNo: first,
      vchDate: DAY,
      partyAc: PARTY,
      lines: [{ origSrNo: 1, itCode: ITEM, tagNo: TAGS[0], vchSrno: SRNO }],
    });
    expect(created.statusCode, created.body).toBe(201);
    const { voucherNo, version } = created.json() as { voucherNo: string; version: string };
    const header = () =>
      query<Array<Record<string, unknown>>>(
        `SELECT "ISU_NO" no,"ISU_YRCD" yr,"ISU_DBCD" book FROM "APR_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        RETURN_BOOK,
        voucherNo,
      );
    expect(await header()).toEqual([{ no: first, yr: YEAR, book: ISSUE_BOOK }]);
    const opened = (
      await admin('GET', `/tour/return/${voucherNo}?coBook=${RETURN_BOOK}`)
    ).json() as {
      lines: any[];
    };
    const line = opened.lines[0];
    // Neither a blank Isu No nor another issue in the request changes the saved header source.
    const edited = await admin('PUT', `/tour/return/${voucherNo}`, {
      coBook: RETURN_BOOK,
      vchDate: DAY,
      partyAc: PARTY,
      vchDesc: 'EDITED',
      origVchNo: '',
      expectedVersion: version,
      lines: [
        {
          oldSrNo: line.oldSrNo,
          origSrNo: line.origSrNo,
          itCode: line.itCode,
          tagNo: line.tagNo,
          vchSrno: line.vchSrno,
          isuNo: line.isuNo,
          isuYrcd: line.isuYrcd,
          isuDbcd: line.isuDbcd,
        },
      ],
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await header()).toEqual([{ no: first, yr: YEAR, book: ISSUE_BOOK }]);
    // The line keeps its own source and the issue line stays returned.
    const [detail] = await query<Array<Record<string, unknown>>>(
      `SELECT "ISU_NO" no,"ISU_SRNO"::int sr FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenantId,
      RETURN_BOOK,
      voucherNo,
    );
    expect(detail).toEqual({ no: first, sr: 1 });
    expect(await isuRec(first)).toEqual(['1:Y']);
  });

  it('returns an open line of an Approval Isu book that is no longer in use (CUR_USE N)', async () => {
    const first = await issue(PARTY, [tagLine(0)]);
    await exec(
      `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
      tenantId,
      ISSUE_BOOK,
    );
    try {
      // btnIsuNo_Click (:7572) and the Tag No scan (:4749) take any APR ISU book; Save checks no book state.
      const pending = await admin('GET', `/tour/return/pending-issues?coBook=${RETURN_BOOK}`);
      expect((pending.json() as Array<{ vchNo: string }>).map((row) => row.vchNo)).toEqual([first]);
      const created = await admin('POST', '/tour/return', {
        coBook: RETURN_BOOK,
        vchDate: DAY,
        partyAc: PARTY,
        lines: [
          {
            origSrNo: 1,
            itCode: ITEM,
            tagNo: TAGS[0],
            vchSrno: SRNO,
            isuNo: first,
            isuYrcd: YEAR,
            isuDbcd: ISSUE_BOOK,
          },
        ],
      });
      expect(created.statusCode, created.body).toBe(201);
      expect(await isuRec(first)).toEqual(['1:Y']);
    } finally {
      await exec(
        `UPDATE "BOOK_DATA" SET "CUR_USE"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
        tenantId,
        ISSUE_BOOK,
      );
    }
  });

  it('exports the grid on the screen to Excel, saved or not, only with the print right', async () => {
    const lines = [{ ...tagLine(0), fineWt: 9.16 }, { ...tagLine(1) }];
    const response = await admin('POST', '/tour/excel', { coBook: ISSUE_BOOK, lines });
    expect(response.statusCode, response.body).toBe(200);
    const sheet = response.json() as { fileName: string; contentType: string; data: string };
    expect(sheet.contentType).toContain('spreadsheetml');
    expect(sheet.fileName).toMatch(/\.xlsx$/);
    const bytes = Buffer.from(sheet.data, 'base64');
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    // Nothing was saved: the export is a read.
    const [saved] = await query<Array<{ n: number }>>(
      `SELECT count(*)::int n FROM "APR_DATA" WHERE tenant_id=$1`,
      tenantId,
    );
    expect(saved!.n).toBe(0);
    const denied = await request(viewerCookie, 'POST', '/tour/excel', {
      coBook: ISSUE_BOOK,
      lines,
    });
    expect(denied.statusCode).toBe(403);
    // The menu's own book family only.
    expect((await admin('POST', '/tour/excel', { coBook: RETURN_BOOK, lines })).statusCode).toBe(
      400,
    );
    expect(
      (await admin('POST', '/tour/excel', { coBook: ISSUE_BOOK, lines: [{ ...tagLine(0), x: 1 }] }))
        .statusCode,
    ).toBe(400);
  });

  it('shows the line picture: a picked tag before save, the design image, and only on the menu book', async () => {
    const url = (query: Record<string, string>, book = ISSUE_BOOK) =>
      `/tour/image?${new URLSearchParams({ coBook: book, ...query }).toString()}`;
    for (const [index, tag] of TAGS.entries())
      await saveEntityImage(
        runtime,
        {
          tenantId,
          coCode: '01',
          lcCode: '01',
          entityType: 'TAG',
          entityKey: tag,
          instance: SRNO + index,
        },
        { data: JPEG.toString('base64'), mimeType: 'image/jpeg', user: ADMIN },
      );
    // A tag picked on a new issue has a BAR_DETL source and no approval line yet (:7081-7167 runs on row change).
    const unsaved = await request(
      viewerCookie,
      'GET',
      url({ tagNo: TAGS[0], vchSrno: String(SRNO) }),
    );
    expect(unsaved.statusCode, unsaved.body).toBe(200);
    expect(unsaved.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(unsaved.rawPayload, JPEG)).toBe(0);
    // A tag that is on no approval line and no BAR_DETL tag of this location is not opened.
    expect((await admin('GET', url({ tagNo: 'NOSUCH', vchSrno: '1' }))).statusCode).toBe(404);
    // The menu's book is checked like the other helps.
    expect(
      (await admin('GET', url({ tagNo: TAGS[0], vchSrno: String(SRNO) }, RETURN_BOOK))).statusCode,
    ).toBe(400);

    // Design image (:7033-7065): a line with a design and an image id other than 'N' shows the design picture.
    await exec(
      `INSERT INTO "DESIGN_DETL"(tenant_id,"CO_CODE","BOOK_NAME","PR_CODE","SR_NO","DESIGN_NO","DESIGN_IMG_ID")
       VALUES ($1,'01','DESIGN BOOK','AP',1,'D-1','APH-DIMG')`,
      tenantId,
    );
    try {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      await saveEntityImage(
        runtime,
        {
          tenantId,
          coCode: '01',
          lcCode: '',
          entityType: 'DESIGN',
          entityKey: 'APH-DIMG',
          instance: 0,
          imageType: 'D',
          requireDesignParent: true,
        },
        { data: png.toString('base64'), mimeType: 'image/png', user: ADMIN },
      );
      const design = await admin(
        'GET',
        url({ tagNo: TAGS[0], vchSrno: String(SRNO), designNo: 'D-1', designImageId: 'APH-DIMG' }),
      );
      expect(design.statusCode, design.body).toBe(200);
      expect(design.headers['content-type']).toBe('image/png');
      // 'N' (the desktop column default) or a blank id falls back to the tag picture.
      for (const id of ['N', ''])
        expect(
          (
            await admin(
              'GET',
              url({ tagNo: TAGS[0], vchSrno: String(SRNO), designNo: 'D-1', designImageId: id }),
            )
          ).headers['content-type'],
        ).toBe('image/jpeg');
    } finally {
      await exec(`DELETE FROM "DESIGN_DETL" WHERE tenant_id=$1`, tenantId);
    }
  });
});
