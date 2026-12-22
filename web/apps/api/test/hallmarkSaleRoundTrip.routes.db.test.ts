import { PrismaClient } from '@datacare/db';
import {
  blankHallmarkHeader,
  blankHallmarkLine,
  hallmarkHeaderFromView,
  hallmarkLineFromView,
  hallmarkSaleCommand,
} from '@datacare/core';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * N40 / G45 over HTTP and the real database. A hallmark sale saved with distinct values in every field the
 * screen can carry is reopened through `GET /sales/:vchNo`. It is then saved unchanged through the screen's
 * own view → editor → command mapping (`@datacare/core` hallmarkSaleForm) with `PUT /sales/:vchNo`.
 * Every row of every voucher table must be identical afterwards, apart from the row ids of rebuilt rows.
 *
 * Before the fix, the screen restored about 13 line fields and no hidden header fields. That save blanked
 * HUID 2–4 and their weights, the line discount, descriptors and the salesperson, and moved the voucher to
 * today's date.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'hallmark-roundtrip-db';
const PASSWORD = 'Hallmark-Roundtrip!2026';
const SECRET = 'hallmark-roundtrip-test-signing-secret-over-thirty-two';
const LOGIN = 'manager';
const BOOK = 'SL';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
// A past date inside the fiscal year, so an edit that silently re-dated the voucher to today would show.
const DAY = `${startYear}-05-17`;

const canonical = (value: unknown): unknown => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in (value as object))
    return Number((value as { toNumber: () => number }).toNumber());
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number') return Math.round(value * 1e6) / 1e6;
  if (typeof value === 'string') return value.trim();
  return value;
};

/** Human-readable differences between two write sets: tables gained or lost, and changed columns. */
function differences(
  before: Record<string, Array<Record<string, unknown>>>,
  after: Record<string, Array<Record<string, unknown>>>,
): string[] {
  const out: string[] = [];
  for (const table of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[table] ?? [];
    const b = after[table] ?? [];
    if (a.length !== b.length) {
      out.push(`${table}: ${a.length} row(s) before, ${b.length} after`);
      continue;
    }
    a.forEach((row, i) => {
      for (const column of new Set([...Object.keys(row), ...Object.keys(b[i] ?? {})]))
        if (JSON.stringify(row[column]) !== JSON.stringify(b[i]?.[column]))
          out.push(
            `${table}[${i}].${column}: ${JSON.stringify(row[column])} -> ${JSON.stringify(b[i]?.[column])}`,
          );
    });
  }
  return out;
}

(enabled ? describe : describe.skip)(
  'hallmark sale: an unchanged reopen and save changes nothing',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    let voucherTables: string[] = [];
    const wipe = async () => {
      const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of rows)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${row.table_name}" WHERE tenant_id=$1`,
          tenantId,
        );
    };
    const request = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
      app.inject({
        method,
        url,
        headers: { cookie },
        ...(payload === undefined ? {} : { payload: payload as any }),
      });
    /** Every row of every voucher table for this voucher, canonicalised, without row ids. */
    const writeSet = async (vchNo: string) => {
      const out: Record<string, Array<Record<string, unknown>>> = {};
      for (const table of voucherTables) {
        // An edit records who edited what (USER_DATA), as the desktop does. That is the edit's own trail,
        // not part of the voucher's write set.
        if (table === 'USER_DATA') continue;
        const rows = (await owner.$queryRawUnsafe(
          `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4`,
          tenantId,
          YEAR,
          BOOK,
          vchNo,
        )) as Array<Record<string, unknown>>;
        if (!rows.length) continue;
        out[table] = rows
          .map((row) =>
            Object.fromEntries(
              Object.entries(row)
                .filter(([column]) => column !== 'row_id')
                .map(([column, value]) => [column, canonical(value)]),
            ),
          )
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      }
      return out;
    };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      await owner.$executeRawUnsafe(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE") VALUES ($1,'01','01','CUST07','Asha Jewellers','10','L')`,
        tenantId,
      );
      // Settlement accounts in the desktop's help groups: bank 02, card 19, scheme 04 (TR_SALE_HM.cs:13311-13322).
      for (const [code, name, group] of [
        ['HDFC01', 'HDFC BANK', '02'],
        ['UPI01', 'UPI BANK', '02'],
        ['CARD01', 'CARD SWIPE', '19'],
        ['SCH01', 'GOLD SCHEME', '04'],
        ['TXB11', 'GST 5% OUTPUT', '11'],
        ['TXB21', 'GST SECOND OUTPUT', '11'],
      ])
        await owner.$executeRawUnsafe(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE") VALUES ($1,'01','01',$2,$3,$4,'L')`,
          tenantId,
          code,
          name,
          group,
        );
      await owner.$executeRawUnsafe(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC") VALUES ($1,'01','G01','Gold','SALES')`,
        tenantId,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','GOLD','Gold','G','G01')`,
        tenantId,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
        tenantId,
        LOGIN,
        await hashPassword(PASSWORD),
      );
      const tables = (await owner.$queryRawUnsafe(
        `SELECT table_name AS name FROM information_schema.columns
        WHERE table_schema='public' AND column_name IN ('tenant_id','CO_YEAR','CO_BOOK','VCH_NO')
        GROUP BY table_name HAVING count(DISTINCT column_name)=4 ORDER BY 1`,
      )) as Array<{ name: string }>;
      voucherTables = tables.map((t) => t.name);
      expect(voucherTables.length).toBeGreaterThan(40);
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
      });
      expect(login.statusCode, login.body).toBe(200);
      const value = login.headers['set-cookie'];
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

    it('B17: the cheque, card and scheme rows offer the accounts of their desktop groups', async () => {
      const codes = async (kind: string, q = '') => {
        const res = await request('GET', `/sales/settlement-accounts?kind=${kind}&q=${q}&limit=20`);
        expect(res.statusCode, res.body).toBe(200);
        return (res.json() as Array<{ code: string; name: string }>).map((r) => r.code);
      };
      // Groups: bank 02/22/03/23, card 19/22/23, scheme 04 (TR_SALE_HM.cs:13313, :13317, :13321); by name.
      // Ordered by name in SQL (TR_SALE_HM.cs:13313 ORDER BY A.AC_NAME): BANK A/C, HDFC BANK, UPI BANK.
      expect(await codes('bank')).toEqual(['BANK', 'HDFC01', 'UPI01']);
      // The typed text is literal: % and _ match only themselves.
      expect(await codes('bank', encodeURIComponent('%'))).toEqual([]);
      expect(await codes('bank', '_')).toEqual([]);
      const first = await request('GET', '/sales/settlement-accounts?kind=bank&limit=1');
      expect((first.json() as Array<{ code: string }>).map((r) => r.code)).toEqual(['BANK']);
      expect(await codes('bank')).not.toContain('CARD01');
      expect(await codes('bank', 'hdfc')).toEqual(['HDFC01']);
      // The seeded BANK A/C (group 22) is in both the bank and the card help, the seeded CARD A/C (group 19, the installer
      // 00040, B246) in the card help, by name; ORDER ADVANCE (04) in the scheme help.
      expect(await codes('card')).toEqual(['BANK', 'CARD', 'CARD01']);
      expect(await codes('scheme')).toEqual(['SCH01', 'ORDADV']);
      const bad = await request('GET', '/sales/settlement-accounts?kind=cash');
      expect(bad.statusCode).toBe(400);
    });

    it('keeps every header, line and old-metal value through the screen mapping', async () => {
      // Old metal is typed in the bill on a book that is not T only (TR_SALE.cs:18843-18847, :19098-19123): the round
      // trip runs on the book as an estimate (M) one.
      const bookType = (type: string) =>
        owner.$executeRawUnsafe(
          `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"=$3`,
          tenantId,
          type,
          BOOK,
        );
      await bookType('M');
      onTestFinished(async () => void (await bookType('T')));
      const created = await request('POST', '/sales', {
        coBook: BOOK,
        coYear: YEAR,
        lcCode: '01',
        vchDate: DAY,
        billNo: 'B-881',
        acCode: 'CUST07',
        acName: 'Asha Jewellers',
        taxRatePct: 3,
        interState: false,
        discountAmount: 150,
        hallmarkAmount: 245,
        // U25: the Hallmark Sale screen's own save (hallmarkSaleCommand sends it on every save).
        hallmarkForm: true,
        cashAmt: 20000,
        // B17 / G16 / B113: the totals grid's accounts and amounts (TR_SALE_HM.cs:11086-11123), the UPI grid
        // (:11544-11575) and the bill tax by its code (:10316-10328).
        taxCode: '10',
        chequeAmt: 7000,
        bankAc: 'HDFC01',
        chequeNo: '004512',
        bankName: 'HDFC MG ROAD',
        cardAmt: 3000,
        cardAc: 'CARD01',
        schemeAc: 'SCH01',
        schemeAmount: 500,
        kasarAmount: 4,
        upiRows: [
          { acCode: 'UPI01', acName: 'UPI BANK', type: 'GPAY', upiId: 'asha@upi', amount: 900 },
        ],
        upiAmt: 900,
        empCode: 'E09',
        description: 'Wedding order',
        address1: 'Ring Road',
        city: 'Surat',
        mobile: '9800000000',
        oldGold: [{ itCode: 'OG', netWt: 5.3, touch: 84, rate: 5800, amount: 25000 }],
        lines: [
          {
            itCode: 'GOLD',
            pcs: 2,
            grossWt: 10.511,
            netWt: 9.822,
            touch: 91.6,
            ghtWt: 0.133,
            westPct: 1.25,
            rate: 6123,
            labourType: 'per_gram',
            labourRate: 455,
            otherAmount: 117,
            discountPct: 2.5,
            discountAmount: 311,
            ghatAmount: 823,
            mrp: 71234,
            designNo: 'DSN-41',
            itmSize: '18',
            style: 'Antique',
            itemLot: 'LOT-9',
            remark: 'Bridal set',
            bagWt: 0.051,
            tagGrossWt: 10.611,
            tagNetWt: 9.922,
            karigarName: 'KRRAJ',
            karigarNetWt: 9.701,
            karigarTouch: 92.1,
            karigarWestPct: 0.75,
            karigarFine: 9.007,
            huid: 'HUID01',
            hallmarkId2: 'HUID02',
            hallmarkId3: 'HUID03',
            hallmarkId4: 'HUID04',
            hallmarkIdWt: 2.101,
            hallmarkId2Wt: 2.202,
            hallmarkId3Wt: 2.303,
            hallmarkId4Wt: 2.404,
          },
          {
            itCode: 'GOLD',
            pcs: 1,
            grossWt: 4.1,
            netWt: 4,
            touch: 91.6,
            rate: 6123,
            huid: 'HUIDB1',
          },
        ],
      });
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      const before = await writeSet(vchNo);
      expect(Object.keys(before)).toEqual(
        expect.arrayContaining(['SL_DATA', 'SL_DETL', 'AC_DATA']),
      );

      // G83, on the fixture where it was found: 5.3 g at 84 touch is 4.452 g fine (three decimals,
      // TR_SALE.cs:7905) and Math.Round(4.452 x 5800, 0) = 25822. The posted 25,000 is not the amount of that
      // rate, so it is ignored (a typed NetAmt would have set the rate, TR_SALE.cs:7896-7906), and the
      // detail, the header and the old-gold ledger leg all carry the one valued figure.
      const exchange = before.SL_PR_DETL ?? [];
      expect(exchange.map((row) => [Number(row.ITM_FINE), Number(row.NET_AMT)])).toEqual([
        [4.452, 25822],
      ]);
      expect(Number(before.SL_DATA?.[0]?.OLD_GL_AMT)).toBe(25822);
      const oldGoldLeg = (before.AC_DATA ?? []).filter(
        (row) => row.AC_CODE === 'OLDGOLD' && Number(row.DR_AMT) !== 0,
      );
      expect(oldGoldLeg.map((row) => Number(row.DR_AMT))).toEqual([25822]);
      // The totals grid's accounts reach SL_DATA as TR_SALE_HM.cs:11086-11123 stores them; UPI rows reach UPI_DATA.
      expect(before.SL_DATA?.[0]).toMatchObject({
        TAX_CODE: '10',
        CHQ_AMT: 7000,
        BANK_AC: 'HDFC01',
        CHQ_NO: '004512',
        BANK_NAME: 'HDFC MG ROAD',
        CARD_AMT: 3000,
        CARD_AC: 'CARD01',
        SCHM_AC: 'SCH01',
        SCHM_AMT: 500,
        KASAR_AMT: 4,
        UPI_AMT: 900,
      });
      expect(
        (before.UPI_DATA ?? []).map((row) => [row.UPI_AC_CODE, Number(row.UPI_AMT), row.UPI_ID]),
      ).toEqual([['UPI01', 900, 'asha@upi']]);
      // Scheme Amt settles the bill: Sales_Ledr legs 19 (party Cr, LD SCHM_AC) and 20 (SCHM_AC Dr) when SCHM_AMT <> 0
      // AND SCHM_AC <> '' (Ac_Ledr.cs:124-128), and the Os row subtracts it (TR_SALE_HM.cs:13966):
      // Os = Total − UPI 900 − Cheque 7,000 − Card 3,000 − Old Gold 25,822 − Scheme 500 − Cash 20,000 − Kasar 4.
      const leg = (suffix: string) =>
        (before.AC_DATA ?? [])
          .filter((row) => String(row.LEDR_KEY) === `0101${YEAR}${BOOK}${vchNo}${suffix}`)
          .map((row) => [row.AC_CODE, row.LD_CODE, Number(row.CR_AMT), Number(row.DR_AMT)]);
      expect(leg('19')).toEqual([['CUST07', 'SCH01', 500, 0]]);
      expect(leg('20')).toEqual([['SCH01', 'CUST07', 0, 500]]);
      const total = Number(before.SL_DATA?.[0]?.TOT_AMT);
      const os = Math.round((total - 900 - 7000 - 3000 - 25822 - 500 - 20000 - 4) * 100) / 100;
      expect(Number(before.SL_DATA?.[0]?.BILL_OS)).toBe(os);
      expect((before.BILL_OS_DATA ?? []).map((row) => Number(row.REC_AMT))).toEqual([
        Math.round((total - (os + 4)) * 100) / 100,
      ]);
      const dr = (before.AC_DATA ?? []).reduce((s, row) => s + Number(row.DR_AMT), 0);
      const cr = (before.AC_DATA ?? []).reduce((s, row) => s + Number(row.CR_AMT), 0);
      // Only the bill's unposted rounding is left (saleRoundingResidue; at most 1 rupee on the line path).
      expect(Math.abs(dr - cr)).toBeLessThanOrEqual(1);
      const pair = [...leg('19'), ...leg('20')];
      expect(pair.reduce((s, r) => s + Number(r[2]) - Number(r[3]), 0)).toBe(0);

      // Reopen as the screen does, then save without touching anything.
      const loadedResponse = await request(
        'GET',
        `/sales/${vchNo}?coBook=${BOOK}&coYear=${YEAR}&lcCode=01`,
      );
      expect(loadedResponse.statusCode, loadedResponse.body).toBe(200);
      const view = loadedResponse.json() as Record<string, unknown>;
      const header = hallmarkHeaderFromView(view);
      // The screen's grids hand back what they loaded: the exchange rows and the UPI rows.
      const oldGold = view.oldGold as Array<Record<string, unknown>>;
      const lines = ((view.lines as Array<Record<string, unknown>>) ?? []).map(
        hallmarkLineFromView,
      );
      const command = hallmarkSaleCommand({
        scope: { coBook: BOOK, coYear: YEAR, lcCode: '01' },
        header,
        oldGold,
        extra: { upiRows: view.upiRows, upiAmt: view.upiAmt },
        lines,
        loaded: { view, header },
      });
      // N51: the update carries the version the voucher was read with.
      const saved = await request('PUT', `/sales/${vchNo}`, {
        ...command,
        expectedVersion: view.version,
      });
      expect(saved.statusCode, saved.body).toBe(200);

      const after = await writeSet(vchNo);
      expect(differences(before, after)).toEqual([]);
      expect(after).toEqual(before);
      const [detail] = after.SL_DETL ?? [];
      expect(detail).toBeDefined();
      const huidLine = (after.SL_DETL ?? []).find((row) => row.HM_ID === 'HUID01');
      expect(huidLine).toMatchObject({
        HM_ID2: 'HUID02',
        HM_ID3: 'HUID03',
        HM_ID4: 'HUID04',
        HM_ID4_WT: 2.404,
        DISC_AMT: 311,
        ITM_REMARK: 'Bridal set',
      });
      // U25: TR_SALE_HM spreads the header tax into IT_TAX_AMT (TR_SALE_HM.cs:11660-11683) but never the header
      // discount (150 here) into IT_DISC_AMT, which keeps its default 0 on every line, at the create and the edit.
      for (const set of [before, after])
        for (const row of set.SL_DETL ?? []) {
          expect(Number(row.IT_DISC_AMT)).toBe(0);
          expect(Number(row.IT_TAX_AMT)).toBeGreaterThan(0);
        }
      expect(String(after.SL_DATA?.[0]?.VCH_DATE)).toContain(DAY);
    });

    it('B113: with a second tax master at the same rate the screen command saves by its code', async () => {
      // A second 3% master, code 21, copied from code 10 with its own account (an ordinary Tax master action).
      const cols = (
        (await owner.$queryRawUnsafe(
          `SELECT column_name c FROM information_schema.columns
            WHERE table_schema='public' AND table_name='TAX_MAST' AND column_name<>'row_id'
            ORDER BY ordinal_position`,
        )) as Array<{ c: string }>
      ).map((r) => r.c);
      const select = cols
        .map((c) =>
          c === 'TAX_CODE'
            ? `'21'`
            : c === 'TAX_NAME'
              ? `'GST 3% SECOND'`
              : c === 'TAX_AC'
                ? `'TXB21'`
                : `"${c}"`,
        )
        .join(',');
      await owner.$executeRawUnsafe(
        `INSERT INTO "TAX_MAST"(${cols.map((c) => `"${c}"`).join(',')})
         SELECT ${select} FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "TAX_CODE"='10'`,
        tenantId,
      );
      const command = (taxCode: string) =>
        hallmarkSaleCommand({
          scope: { coBook: BOOK, coYear: YEAR, lcCode: '01' },
          header: {
            ...blankHallmarkHeader(),
            acCode: 'CUST07',
            taxCode,
            taxRatePct: '3',
            cashAmt: '1000',
          },
          lines: [
            {
              ...blankHallmarkLine(),
              itCode: 'GOLD',
              netWt: '2',
              touch: '91.6',
              rate: '6000',
              huid: 'HUIDT1',
            },
          ],
        });
      // Without a code the rate is ambiguous and nothing is written (the B100 refusal).
      const counts = async () =>
        (await owner.$queryRawUnsafe(
          `SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1)::int sl,
                  (SELECT count(*) FROM "SL_DETL" WHERE tenant_id=$1)::int detl,
                  (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1)::int ac,
                  (SELECT count(*) FROM "TAX_DATA" WHERE tenant_id=$1)::int tax,
                  (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1)::int stock`,
          tenantId,
        )) as Array<Record<string, number>>;
      const beforeRefusal = await counts();
      const refused = await request('POST', '/sales', command(''));
      expect(refused.statusCode).toBe(400);
      expect(refused.body).toContain('tax rate maps to multiple configurations: 3');
      expect(await counts()).toEqual(beforeRefusal);
      // 2 g × 6,000 = 12,000; 3% = 360; CGST = SGST = 180.
      for (const [code, account] of [
        ['21', 'TXB21'],
        ['10', 'GST'],
      ] as const) {
        const saved = await request('POST', '/sales', command(code));
        expect(saved.statusCode, saved.body).toBe(201);
        const vchNo = String(saved.json().vchNo).padStart(5, '0');
        const set = await writeSet(vchNo);
        expect(set.SL_DATA?.[0]).toMatchObject({ TAX_CODE: code, TAX_AMT: 360 });
        expect(
          (set.TAX_DATA ?? []).map((row) => [row.TAX_CODE, row.TAX_TYPE, Number(row.TAX_AMT)]),
        ).toEqual(
          expect.arrayContaining([
            [code, 'SGST', 180],
            [code, 'CGST', 180],
          ]),
        );
        const taxLeg = (set.AC_DATA ?? []).filter(
          (row) => row.AC_CODE === account && Number(row.CR_AMT) !== 0,
        );
        expect(taxLeg.map((row) => Number(row.CR_AMT))).toEqual([360]);
        if (code !== '21') continue;
        // Edit through the screen mapping: the reopened bill changes its tax to code 10; the rows move with it.
        const loadedRes = await request(
          'GET',
          `/sales/${vchNo}?coBook=${BOOK}&coYear=${YEAR}&lcCode=01`,
        );
        const view = loadedRes.json() as Record<string, unknown>;
        const header = hallmarkHeaderFromView(view);
        expect(header.taxCode).toBe('21');
        const edit = hallmarkSaleCommand({
          scope: { coBook: BOOK, coYear: YEAR, lcCode: '01' },
          header: { ...header, taxCode: '10' },
          lines: ((view.lines as Array<Record<string, unknown>>) ?? []).map(hallmarkLineFromView),
          loaded: { view, header },
        });
        const put = await request('PUT', `/sales/${vchNo}`, {
          ...edit,
          expectedVersion: view.version,
        });
        expect(put.statusCode, put.body).toBe(200);
        const after = await writeSet(vchNo);
        expect(after.SL_DATA?.[0]).toMatchObject({ TAX_CODE: '10', TAX_AMT: 360 });
        expect([...new Set((after.TAX_DATA ?? []).map((row) => row.TAX_CODE))]).toEqual(['10']);
        expect(
          (after.AC_DATA ?? []).filter(
            (row) => row.AC_CODE === 'TXB21' && Number(row.CR_AMT) !== 0,
          ),
        ).toEqual([]);
      }
    });

    it('B113: the hallmark charge is the HmAmt sum of the lines with its own tax code (TR_SALE_HM.cs:13833-13836)', async () => {
      await owner.$executeRawUnsafe(
        `UPDATE "TAX_MAST" SET "TAX_AC"='TXB11' WHERE tenant_id=$1 AND "TAX_CODE"='11' AND coalesce("SR_NO",0)=0`,
        tenantId,
      );
      const setFlag = (value: string) =>
        owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "SALES_WITH_HMTAX"=$2 WHERE tenant_id=$1`,
          tenantId,
          value,
        );
      const sell = async (hmTax: Record<string, unknown> = { hmTaxCode: '11' }) => {
        const res = await request('POST', '/sales', {
          coBook: BOOK,
          coYear: YEAR,
          lcCode: '01',
          acCode: 'CUST07',
          taxCode: '10',
          taxRatePct: 3,
          interState: false,
          ...hmTax,
          cashAmt: 1000,
          lines: [
            {
              itCode: 'GOLD',
              netWt: 1,
              touch: 91.6,
              rate: 6000,
              huid: 'HMC001',
              hallmarkCharge: 45.4,
            },
            {
              itCode: 'GOLD',
              netWt: 1,
              touch: 91.6,
              rate: 6000,
              huid: 'HMC002',
              hallmarkCharge: 30,
            },
          ],
        });
        expect(res.statusCode, res.body).toBe(201);
        return writeSet(String(res.json().vchNo).padStart(5, '0'));
      };
      try {
        await setFlag('Y');
        const on = await sell();
        // HM_AMT = Math.Round(45.4 + 30, 0) = 75; GST 5% of code 11 = 3.75, its own account TXB11.
        expect(on.SL_DATA?.[0]).toMatchObject({
          HM_AMT: 75,
          HM_TAX_CODE: '11',
          HM_TAX_PRC: 5,
          HM_TAX_AMT: 3.75,
        });
        expect((on.SL_DETL ?? []).map((row) => Number(row.HM_AMT)).sort()).toEqual([30, 45.4]);
        const hmLeg = (on.AC_DATA ?? []).filter((row) =>
          /^0101.{9}SL\d{5}12$/.test(String(row.LEDR_KEY)),
        );
        expect(hmLeg.map((row) => [row.AC_CODE, Number(row.CR_AMT)])).toEqual([['TXB11', 3.75]]);
        // Sales_GST rows 10/20 (Ac_Tax.cs:98-100): code 11's SGST/CGST at 2.5%, HM_TAX_AMT / 2 each.
        const hmRows = (on.TAX_DATA ?? [])
          .filter((row) => [10, 20].includes(Number(row.SR_NO)))
          .map((row) => [
            Number(row.SR_NO),
            row.TAX_TYPE,
            Number(row.TAX_PRC),
            Number(row.NET_AMT),
            Number(row.TAX_AMT),
            Number(row.TOT_AMT),
          ])
          .sort((a, b) => Number(a[0]) - Number(b[0]));
        expect(hmRows).toEqual([
          [10, 'SGST', 2.5, 75, 1.875, 78.75],
          [20, 'CGST', 2.5, 75, 1.875, 78.75],
        ]);
        // A blank Hm Tax row is no hallmark tax (TR_SALE_HM.cs:13510-13514), sent as an explicit 0.
        const blankRow = await sell({ hmTaxPct: 0 });
        expect(blankRow.SL_DATA?.[0]).toMatchObject({ HM_AMT: 75, HM_TAX_CODE: '', HM_TAX_AMT: 0 });
        // SALES_WITH_HMTAX 'N': the charge posts, its tax and code do not.
        await setFlag('N');
        const off = await sell();
        expect(off.SL_DATA?.[0]).toMatchObject({ HM_AMT: 75, HM_TAX_CODE: '', HM_TAX_AMT: 0 });
      } finally {
        await setFlag('');
      }
    });
  },
);
