import { PrismaClient, withTenant } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { hallmarkHeaderFromView, hallmarkLineFromView, hallmarkSaleCommand } from '@datacare/core';
import { buildApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { stockCheck } from '../../src/modules/utilities/stockRefresh.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import { snapshotTenant, tenantTables } from './tenantSnapshot.js';

/**
 * B131 (WP-X3F) over HTTP: every Lite writer that posts stock leaves MAIN_STOCK.ENTRY_TIME at its voucher's time, through
 * create, reopen and unchanged save, a new voucher date and delete, and never touches another scope's stock rows.
 *
 * Desktop: the stock builders copy the time of the line they post, `A.VCH_TIME` (Sale_Stk Ac_Stock.cs:114 and :116,
 * Purc_Stk :140, SaleReturn_Stk :247, Purc_Rtn_Stk :331, Tag_Opbl_Stk :28, Apr_Isu_Stk :68, Apr_Rtn_Stk :81, Tag_Can_Stk
 * :54, Wh_Sale_Stk :153). Every form writes that time as the voucher date and the time of day, `mVchDate.Text + " " +
 * mTime.Text` (TR_SALE.cs:15472, :15666; TR_PURC.cs:13148; TR_SALE_RTN.cs:13108; TR_KR_ISU.cs:5211), and keeps the saved
 * time when the voucher is reopened (TR_SALE.cs:14242). The expected value of every stock row is its
 * source row's VCH_TIME, read back from the database: the voucher date and the shop's clock at the first save.
 *
 * Sales, the hallmark sale, Purchase, Sales Return and Purchase Rtn leave ENTRY_TIME to the posting layer (B131); the
 * other writers set it themselves, and are here so that no Lite stock writer goes unasserted. The clock is fixed: 00:53 on
 * 1 December 2026 in India is still 30 November in UTC, so the suite runs with the API process in UTC and in
 * Asia/Kolkata (the `*Tz` file). Synthetic data only.
 */
const FROZEN = new Date('2026-11-30T19:23:45.678Z');
const TODAY = '2026-12-01';
/** FROZEN on a clock in India. */
const CLOCK = '00:53:45';
const DAY = '2026-11-28';
const DAY2 = '2026-11-29';
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';
const PASSWORD = 'Stock-Entry-Time-Route-1!';
const SECRET = 'stock-entry-time-route-signing-secret-over-thirty-two-chars';
const ADMIN = 'etadmin';

type Json = Record<string, any>;

/** The source tables whose VCH_TIME a stock row copies: a closed list, each with its own static query. */
const SOURCE_TABLES = [
  'SL_DETL',
  'SL_PR_DETL',
  'PR_DETL',
  'SL_DETL_RTN',
  'BAR_DETL',
  'APR_DETL',
  'BAR_CAN_DETL',
  'RATE_CUT_ISU',
] as const;
type SourceTable = (typeof SOURCE_TABLES)[number];
const SOURCE_TIMES: Readonly<Record<SourceTable, string>> = Object.freeze(
  Object.fromEntries(
    SOURCE_TABLES.map((table) => [
      table,
      `SELECT DISTINCT coalesce(to_jsonb("VCH_TIME")#>>'{}','NULL') AS d FROM "${table}"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        ORDER BY 1`,
    ]),
  ) as Record<SourceTable, string>,
);

/** The books whose voucher numbers the suite uses; another scope's rows of these books are the sentinels. */
const BOOKS = ['SL', 'PR', 'SRT', 'PRT', 'IOP', 'TUR', 'TRR', 'TGC', 'SAJ', 'WHS'] as const;
const OTHER_SCOPES = [
  { coCode: '02', lcCode: LC, coYear: YEAR },
  { coCode: CO, lcCode: '02', coYear: YEAR },
  { coCode: CO, lcCode: LC, coYear: '2025-2026' },
] as const;

const canonical = (value: unknown): unknown => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' && 'toNumber' in (value as object))
    return Number((value as { toNumber: () => number }).toNumber());
  if (typeof value === 'string') return value.trim();
  return value;
};

/** Every changed column of two write sets, as `TABLE[i].COLUMN: before -> after`. */
function differences(before: Record<string, Json[]>, after: Record<string, Json[]>): string[] {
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

interface Family {
  name: string;
  book: (typeof BOOKS)[number];
  /** The Data Refresh Stock check area of the book. */
  area: string;
  /** The source rows whose VCH_TIME the stock rows copy (the desktop builder's alias A). */
  sources: SourceTable[];
  create: (vchDate?: string) => Promise<string>;
  reopen: (vchNo: string) => Promise<Json>;
  /** Saves the reopened voucher: unchanged without a date, otherwise with that voucher date. */
  save: (vchNo: string, view: Json, vchDate?: string) => Promise<void>;
  remove: (vchNo: string, view: Json) => Promise<void>;
}

export function stockEntryTimeRoutesSuite(
  tenant: string,
  sentinelTenant: string,
  processZone: string,
): void {
  const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (enabled ? describe : describe.skip)(
    `MAIN_STOCK.ENTRY_TIME over HTTP for every Lite stock writer (B131), API process in ${processZone}`,
    () => {
      let owner: PrismaClient;
      let runtime: PrismaClient;
      let app: FastifyInstance;
      let cookie = '';
      let voucherTables: string[] = [];
      let sentinelsBefore: unknown[] = [];
      let sentinelTenantBefore: Map<string, string[]> = new Map();

      const exec = (sql: string, ...params: unknown[]) =>
        withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...params));
      const query = <R = Json>(sql: string, ...params: unknown[]) =>
        owner.$queryRawUnsafe(sql, ...params) as Promise<R[]>;
      const call = async (
        method: 'GET' | 'POST' | 'PUT' | 'DELETE',
        url: string,
        payload?: unknown,
      ) =>
        app.inject({
          method,
          url,
          headers: { cookie },
          ...(payload === undefined ? {} : { payload: payload as never }),
        });
      /** The response body of a call that must succeed with `status`. */
      const ok = async (
        status: number,
        response: Promise<{ statusCode: number; body: string }>,
      ) => {
        const r = await response;
        expect(r.statusCode, r.body).toBe(status);
        return JSON.parse(r.body || '{}') as Json;
      };
      const wipe = async () => {
        for (const id of [tenant, sentinelTenant])
          await withTenant(owner, id, async (tx: any) => {
            await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
            for (const table of await tenantTables(owner))
              await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, id);
          });
      };
      const no5 = (vchNo: unknown) => String(vchNo).padStart(5, '0');

      /** The voucher's stock rows, every column but the surrogate key, in key order. */
      const stockRows = async (book: string, vchNo: string): Promise<Json[]> =>
        (
          await query<{ r: Json }>(
            `SELECT to_jsonb(t) - 'row_id' AS r FROM "MAIN_STOCK" t
              WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
              ORDER BY "SR_NO","ISR_NO",(to_jsonb(t) - 'row_id')::text`,
            tenant,
            CO,
            LC,
            YEAR,
            book,
            vchNo,
          )
        ).map((row) => row.r);
      const sourceTimes = async (table: SourceTable, book: string, vchNo: string) => {
        const sql = SOURCE_TIMES[table];
        if (!sql) throw new Error(`${table} is not a stock source table`);
        return (await query<{ d: string }>(sql, tenant, CO, LC, YEAR, book, vchNo)).map(
          (row) => row.d,
        );
      };
      /** Every row of every voucher table of the voucher, every column but the surrogate key. */
      const writeSet = async (book: string, vchNo: string) => {
        const out: Record<string, Json[]> = {};
        for (const table of voucherTables) {
          // An edit records who edited what (USER_DATA); that is the edit's trail, not the voucher's write set.
          if (table === 'USER_DATA') continue;
          const rows = await query(
            `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4`,
            tenant,
            YEAR,
            book,
            vchNo,
          );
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
      /** The ENTRY_TIME cells the Data Refresh Stock check finds different for the voucher, and its status. */
      const stockCheckOf = async (area: string, book: string, vchNo: string) => {
        const scope = { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR };
        for (const status of ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified']) {
          const page = await stockCheck(runtime, area, scope, { status, limit: 100 });
          const voucher = page.vouchers.find((v) => v.coBook === book && v.vchNo === vchNo);
          if (voucher)
            return {
              status: voucher.status,
              entryTime: voucher.changed
                .filter((c) => c.col === 'ENTRY_TIME')
                .map((c) => `${c.key} ${String(c.stored)} ${String(c.expected)}`),
            };
        }
        throw new Error(`the Stock check does not list ${book}/${vchNo}`);
      };
      /** The stock rows of the voucher all carry one time, that of their source rows: `day` and the clock of the first save. */
      const expectStamped = async (family: Family, vchNo: string, day: string) => {
        const rows = await stockRows(family.book, vchNo);
        expect(rows.length, `${family.name}: stock rows`).toBeGreaterThan(0);
        const time = String(rows[0]!.ENTRY_TIME);
        expect(time.slice(0, 19)).toBe(`${day}T${CLOCK}`);
        expect(rows.map((row) => row.ENTRY_TIME)).toEqual(rows.map(() => time));
        for (const source of family.sources)
          expect(await sourceTimes(source, family.book, vchNo), source).toEqual([time]);
        expect((await stockCheckOf(family.area, family.book, vchNo)).entryTime).toEqual([]);
        return rows;
      };
      const sentinelRows = () =>
        query(
          `SELECT * FROM "MAIN_STOCK" WHERE (tenant_id=$1 AND NOT ("CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4))
              OR tenant_id=$5 ORDER BY tenant_id, row_id`,
          tenant,
          CO,
          LC,
          YEAR,
          sentinelTenant,
        );

      beforeAll(async () => {
        assertIsolatedTestDatabase();
        // The zone in effect, not only the TZ string: India Standard Time is UTC+05:30 (−330 min), UTC is 0.
        expect(process.env.TZ).toBe(processZone);
        expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(
          processZone === 'UTC' ? 0 : -330,
        );
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(FROZEN);
        owner = new PrismaClient({
          datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
        });
        runtime = new PrismaClient();
        await wipe();
        for (const id of [tenant, sentinelTenant])
          await seedCompany(runtime, id, CO, { coName: 'Stock Entry Time', lcCode: LC });
        await exec(
          `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
           SELECT $1::text,'01','2026-2027','2026-04-01'::timestamp,'2027-03-31'::timestamp
            WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01'
                                AND "CO_YEAR"='2026-2027')`,
        );
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
           VALUES ($1,'01','01','ETCUST','Entry Customer','L','10'),($1,'01','01','ETSUPP','Entry Supplier','L','10'),
                  ($1,'01','01','ETPARTY','Entry Party','L','10')`,
        );
        await exec(
          `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
           VALUES ($1,'01','ETG','Entry Gold','SALES','PURCHASE')`,
        );
        await exec(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
           VALUES ($1,'01','ETGL','Entry Gold 22','G','ETG')`,
        );
        await exec(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,'01','E01','Entry Employee')`,
        );
        await exec(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
           VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
          ADMIN,
          await hashPassword(PASSWORD),
        );
        // Sentinels: stock rows of the same books and voucher numbers in another company, location and year, and in
        // another tenant. Nothing the suite does may change them.
        for (const book of BOOKS)
          for (const vchNo of ['00001', '00002']) {
            for (const other of OTHER_SCOPES)
              await exec(
                `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
                   "VCH_DATE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_NWT")
                 VALUES ($1,$2,$3,$4,$5,$6,1,1,'2025-06-01','ETGL','N','P','+',1,1)`,
                other.coCode,
                other.lcCode,
                other.coYear,
                book,
                vchNo,
              );
            await withTenant(owner, sentinelTenant, (tx: any) =>
              tx.$executeRawUnsafe(
                `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
                   "VCH_DATE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_NWT")
                 VALUES ($1,'01','01',$2,$3,$4,1,1,'2026-06-01','ETGL','N','P','+',1,1)`,
                sentinelTenant,
                YEAR,
                book,
                vchNo,
              ),
            );
          }
        sentinelsBefore = await sentinelRows();
        sentinelTenantBefore = await snapshotTenant(owner, sentinelTenant);
        voucherTables = (
          await query<{ name: string }>(
            `SELECT table_name AS name FROM information_schema.columns
              WHERE table_schema='public' AND column_name IN ('tenant_id','CO_YEAR','CO_BOOK','VCH_NO')
              GROUP BY table_name HAVING count(DISTINCT column_name)=4 ORDER BY 1`,
          )
        ).map((row) => row.name);
        expect(voucherTables.length).toBeGreaterThan(40);
        app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
        const login = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': tenant },
          payload: { coCode: CO, lcCode: LC, coYear: YEAR, loginName: ADMIN, password: PASSWORD },
        });
        expect(login.statusCode, login.body).toBe(200);
        const set = login.headers['set-cookie'];
        cookie = (Array.isArray(set) ? set : [set ?? ''])
          .map((part) => part.split(';', 1)[0])
          .join('; ');
        // The tags the Tag Cancel and Wh Sales vouchers take out of stock, from a Tag Opening the suite keeps.
        await ok(
          201,
          call('POST', '/stock/tag-opening', {
            coBook: 'IOP',
            vchDate: DAY,
            lines: ['ETTC1', 'ETWH1'].map((tagNo) => ({
              tagNo,
              itCode: 'ETGL',
              pcs: 1,
              grossWt: 10,
              netWt: 10,
              touch: 90,
            })),
          }),
        );
      }, 180_000);
      afterAll(async () => {
        if (app) await app.close();
        if (owner) await wipe();
        await runtime?.$disconnect();
        await owner?.$disconnect();
        vi.useRealTimers();
      });

      const LINE = {
        itCode: 'ETGL',
        pcs: 1,
        grossWt: 2,
        netWt: 2,
        touch: 91.6,
        rate: 6000,
        labourType: 'per_gram',
        labourRate: 100,
      };
      const saleBody = (extra: Json) => ({
        coBook: 'SL',
        coYear: YEAR,
        lcCode: LC,
        acCode: 'ETCUST',
        acName: 'Entry Customer',
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
        ...extra,
      });
      /** The Sales screen's own reopen mapping (`@datacare/core` hallmarkSaleForm), as hallmarkSaleRoundTrip uses it. */
      const saleCommand = (view: Json) => {
        const header = hallmarkHeaderFromView(view);
        const oldGold = (view.oldGold as Json[] | undefined) ?? [];
        return hallmarkSaleCommand({
          scope: { coBook: 'SL', coYear: YEAR, lcCode: LC },
          header,
          oldGold,
          lines: ((view.lines as Json[]) ?? []).map(hallmarkLineFromView),
          loaded: { view, header },
        });
      };
      const sale = (name: string, extra: Json): Family => ({
        name,
        book: 'SL',
        area: 'sales',
        sources: extra.oldGold ? ['SL_DETL', 'SL_PR_DETL'] : ['SL_DETL'],
        // New in-bill old gold needs a book that is not T (TR_SALE.cs:18843-18847); the case runs on the book as M.
        create: async (vchDate = DAY) => {
          if (extra.oldGold) {
            const bookType = (type: string) =>
              exec(
                `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
                type,
              );
            await bookType('M');
            onTestFinished(async () => void (await bookType('T')));
          }
          return no5(
            (await ok(201, call('POST', '/sales', saleBody({ vchDate, ...extra })))).vchNo,
          );
        },
        reopen: (vchNo) =>
          ok(200, call('GET', `/sales/${vchNo}?coBook=SL&coYear=${YEAR}&lcCode=${LC}`)),
        save: async (vchNo, view, vchDate) =>
          void (await ok(
            200,
            call('PUT', `/sales/${vchNo}`, {
              ...saleCommand(view),
              ...(vchDate ? { vchDate } : {}),
              expectedVersion: view.version,
            }),
          )),
        remove: async (vchNo, view) =>
          void (await ok(
            200,
            call(
              'DELETE',
              `/sales/${vchNo}?coBook=SL&coYear=${YEAR}&lcCode=${LC}&expectedVersion=${view.version}`,
            ),
          )),
      });
      /** A family whose reopened view is the body of its edit (lossless reopen, D6). */
      const viewEdited = (
        family: Omit<Family, 'create' | 'reopen' | 'save' | 'remove'>,
        path: string,
        query: string,
        body: (vchDate: string) => Json,
      ): Family => ({
        ...family,
        create: async (vchDate = DAY) =>
          no5((await ok(201, call('POST', path, body(vchDate)))).vchNo),
        reopen: (vchNo) => ok(200, call('GET', `${path}/${vchNo}?${query}`)),
        save: async (vchNo, view, vchDate) =>
          void (await ok(
            200,
            call('PUT', `${path}/${vchNo}?${query}`, {
              ...view,
              coBook: family.book,
              ...(vchDate ? { vchDate } : {}),
              expectedVersion: view.version,
            }),
          )),
        remove: async (vchNo, view) =>
          void (await ok(
            200,
            call('DELETE', `${path}/${vchNo}?${query}&expectedVersion=${view.version}`),
          )),
      });
      /** A family whose edit sends its create body again, as the screen sends what it shows. */
      const bodyEdited = (
        family: Omit<Family, 'create' | 'reopen' | 'save' | 'remove'>,
        path: string,
        body: (vchDate: string) => Promise<Json> | Json,
        options: { create?: string; version: boolean } = { version: true },
      ): Family => {
        const bodies = new Map<string, Json>();
        return {
          ...family,
          create: async (vchDate = DAY) => {
            const payload = await body(vchDate);
            const created = await ok(201, call('POST', options.create ?? path, payload));
            const vchNo = no5(created.voucherNo ?? created.vchNo);
            bodies.set(vchNo, payload);
            return vchNo;
          },
          reopen: (vchNo) => ok(200, call('GET', `${path}/${vchNo}?coBook=${family.book}`)),
          save: async (vchNo, view, vchDate) =>
            void (await ok(
              200,
              call('PUT', `${path}/${vchNo}?coBook=${family.book}`, {
                ...bodies.get(vchNo),
                ...(vchDate ? { vchDate } : {}),
                ...(options.version ? { expectedVersion: view.version } : {}),
              }),
            )),
          remove: async (vchNo, view) =>
            void (await ok(
              200,
              call(
                'DELETE',
                `${path}/${vchNo}?coBook=${family.book}${options.version ? `&expectedVersion=${view.version}` : ''}`,
              ),
            )),
        };
      };
      const issueBody = (vchDate: string) => ({
        coBook: 'TUR',
        vchDate,
        partyAc: 'ETPARTY',
        empCode: 'E01',
        vchDesc: 'ENTRY ISSUE',
        lines: [
          { itCode: 'ETGL', tagNo: 'N', vchSrno: 0, pcs: 1, grossWt: 10, netWt: 10, touch: 90 },
        ],
      });
      /** Tag Cancel and Stock Adjust reopen their lines with their identity (oldSrNo), as tagCancel.routes does. */
      const cancelLines = (view: Json) =>
        (view.lines as Json[]).map((line) => ({
          tagNo: line.tagNo,
          vchSrno: line.vchSrno,
          oldSrNo: line.oldSrNo,
          itCode: line.itCode,
          itmSign: line.itmSign,
          grossWt: line.grossWt,
          netWt: line.netWt,
          touch: line.touch,
          westPct: line.westPct,
          fine: line.fine,
          krNetWt: line.krNetWt,
          krFine: line.krFine,
        }));
      const cancelFamily = (name: string, book: 'TGC' | 'SAJ', path: string, lines: Json[]) => ({
        name,
        book,
        area: 'tag-cancel',
        sources: ['BAR_CAN_DETL'] as SourceTable[],
        create: async (vchDate = DAY) =>
          no5(
            (
              await ok(
                201,
                call('POST', path, { coBook: book, vchDate, vchDesc: 'ENTRY TIME', lines }),
              )
            ).voucherNo,
          ),
        reopen: (vchNo: string) => ok(200, call('GET', `${path}/${vchNo}?coBook=${book}`)),
        save: async (vchNo: string, view: Json, vchDate?: string) =>
          void (await ok(
            200,
            call('PUT', `${path}/${vchNo}`, {
              coBook: book,
              vchDate: vchDate ?? view.vchDate,
              vchDesc: view.vchDesc,
              lines: cancelLines(view),
            }),
          )),
        remove: async (vchNo: string) =>
          void (await ok(200, call('DELETE', `${path}/${vchNo}?coBook=${book}`))),
      });

      /** The writers this change gives an ENTRY_TIME: the posting layer stamps their stock rows (B131). */
      const stamped: Family[] = [
        sale('Sales: a line and old gold (Sale_Stk SR_NO 3 and 4)', {
          lines: [LINE],
          oldGold: [{ itCode: 'OG', netWt: 1, touch: 100, rate: 6000, amount: 6000 }],
        }),
        sale('Hallmark sale: a hallmarked line with the hallmark charge (TR_SALE_HM, Sale_Stk)', {
          hallmarkAmount: 245,
          lines: [{ ...LINE, huid: 'ETHUID1' }],
        }),
        viewEdited(
          {
            name: 'Purchase (Purc_Stk SR_NO 1)',
            book: 'PR',
            area: 'purchase',
            sources: ['PR_DETL'],
          },
          '/purchases',
          'coBook=PR',
          (vchDate) => ({
            coBook: 'PR',
            vchDate,
            acCode: 'ETSUPP',
            acName: 'Entry Supplier',
            taxRatePct: 3,
            taxCode: '10',
            interState: false,
            lines: [
              {
                itCode: 'ETGL',
                pcs: 1,
                grossWt: 2,
                netWt: 2,
                touch: 90,
                metalAmount: 1000,
                metal: 'G',
                withStock: 'Y',
              },
            ],
          }),
        ),
        viewEdited(
          {
            name: 'Sales Return (SaleReturn_Stk)',
            book: 'SRT',
            area: 'sales-return',
            sources: ['SL_DETL_RTN'],
          },
          '/sales-returns',
          `coBook=SRT&coYear=${YEAR}`,
          (vchDate) => ({
            coBook: 'SRT',
            coYear: YEAR,
            acCode: 'ETCUST',
            acName: 'Entry Customer',
            vchDate,
            taxRatePct: 3,
            interState: false,
            lines: [LINE],
          }),
        ),
        {
          name: 'Purchase Rtn (Purc_Rtn_Stk)',
          book: 'PRT',
          area: 'purchase-return',
          sources: ['PR_DETL'],
          create: async (vchDate = DAY) =>
            no5(
              (
                await ok(
                  201,
                  call('POST', '/purchase-returns', {
                    coBook: 'PRT',
                    vchDate,
                    acCode: 'ETSUPP',
                    acName: 'Entry Supplier',
                    taxRatePct: 0,
                    interState: false,
                    lines: [
                      {
                        itCode: 'ETGL',
                        pcs: 1,
                        grossWt: 2,
                        netWt: 2,
                        touch: 90,
                        metalAmount: 1000,
                      },
                    ],
                  }),
                )
              ).vchNo,
            ),
          reopen: (vchNo) =>
            ok(
              200,
              call('GET', `/purchase-returns/${vchNo}?coBook=PRT&coYear=${YEAR}&lcCode=${LC}`),
            ),
          // What the Purchase Rtn screen sends back for a reopened voucher (purchaseReturnEdit.routes payloadOf).
          save: async (vchNo, view, vchDate) =>
            void (await ok(
              200,
              call('PUT', `/purchase-returns/${vchNo}`, {
                coBook: 'PRT',
                vchDate: vchDate ?? view.vchDate,
                acCode: view.acCode,
                acName: view.acName || undefined,
                billNo: view.billNo || undefined,
                origVchNo: view.origVchNo || undefined,
                origBook: view.origBook || undefined,
                origYear: view.origYear || undefined,
                taxRatePct: view.taxRatePct,
                taxCode: view.taxCode || undefined,
                interState: view.interState,
                discountAmount: view.discountAmount,
                cashAmt: view.cashAmt,
                chequeAmt: view.chequeAmt,
                cardAmt: view.cardAmt,
                kasar: view.kasar,
                bankAc: view.bankAc || undefined,
                lines: view.lines,
                expectedVersion: view.version,
              }),
            )),
          remove: async (vchNo, view) =>
            void (await ok(
              200,
              call(
                'DELETE',
                `/purchase-returns/${vchNo}?coBook=PRT&coYear=${YEAR}&lcCode=${LC}&expectedVersion=${view.version}`,
              ),
            )),
        },
      ];

      /** The Lite writers that set ENTRY_TIME themselves (VCH_TIME or the voucher date): asserted, not changed. */
      const ownTime: Family[] = [
        bodyEdited(
          {
            name: 'Tag Opening (Tag_Opbl_Stk ISR_NO 1)',
            book: 'IOP',
            area: 'tag-opening',
            sources: ['BAR_DETL'],
          },
          '/stock/tag-opening',
          (vchDate) => ({
            coBook: 'IOP',
            vchDate,
            lines: [{ tagNo: 'ETTO1', itCode: 'ETGL', pcs: 1, grossWt: 10, netWt: 10, touch: 90 }],
          }),
        ),
        bodyEdited(
          {
            name: 'Approval Isu (Apr_Isu_Stk)',
            book: 'TUR',
            area: 'approval',
            sources: ['APR_DETL'],
          },
          '/tour',
          issueBody,
          { create: '/tour/issue', version: true },
        ),
        bodyEdited(
          {
            name: 'Approval Rtn (Apr_Rtn_Stk)',
            book: 'TRR',
            area: 'approval',
            sources: ['APR_DETL'],
          },
          '/tour/return',
          async (vchDate) => {
            const issue = await ok(201, call('POST', '/tour/issue', issueBody(DAY)));
            return {
              coBook: 'TRR',
              origBook: 'TUR',
              origYear: YEAR,
              origVchNo: issue.voucherNo,
              vchDate,
              partyAc: 'ETPARTY',
              empCode: 'E01',
              vchDesc: 'ENTRY RETURN',
              lines: [{ origSrNo: 1, itCode: 'ETGL', tagNo: 'N', vchSrno: 0 }],
            };
          },
        ),
        cancelFamily('Tag Cancel (Tag_Can_Stk)', 'TGC', '/stock/tag-cancel', [{ tagNo: 'ETTC1' }]),
        cancelFamily(
          'Stock Adjust (Tag_Can_Stk on a STOCK ADJUST book)',
          'SAJ',
          '/stock/stock-adjust',
          [{ itCode: 'ETGL', itmSign: '+', grossWt: 2, netWt: 2, touch: 91.6 }],
        ),
        bodyEdited(
          {
            name: 'Wh Sales (Wh_Sale_Stk SR_NO 1)',
            book: 'WHS',
            area: 'wholesale',
            sources: ['RATE_CUT_ISU'],
          },
          '/wholesale-sales',
          (vchDate) => ({
            coBook: 'WHS',
            vchDate,
            acCode: 'ETPARTY',
            acName: 'Entry Party',
            itType: 'G',
            lines: [{ tagNo: 'ETWH1' }],
          }),
        ),
      ];

      it.each([...stamped, ...ownTime])(
        '$name: create, reopen and unchanged save, a new date and delete keep ENTRY_TIME at the voucher time',
        async (family) => {
          // Create: every stock row carries its source rows' VCH_TIME: the voucher date, never the night it was
          // saved on (1 December in India), and the clock; the Stock check finds no ENTRY_TIME cell to differ.
          const vchNo = await family.create();
          const created = await expectStamped(family, vchNo, DAY);

          // Reopen and save unchanged: no row of the voucher moves (TR_SALE.cs:14242 keeps the saved time).
          const before = await writeSet(family.book, vchNo);
          await family.save(vchNo, await family.reopen(vchNo));
          expect(differences(before, await writeSet(family.book, vchNo))).toEqual([]);

          // A new voucher date: the stock rows follow it and nothing else of them changes.
          await family.save(vchNo, await family.reopen(vchNo), DAY2);
          const moved = await expectStamped(family, vchNo, DAY2);
          const dateless = (row: Json) => {
            const { VCH_DATE: _d, STK_DATE: _s, ENTRY_TIME: _e, ...rest } = row;
            return rest;
          };
          expect(moved.map(dateless)).toEqual(created.map(dateless));
          expect(moved.map((row) => row.VCH_DATE)).toEqual(moved.map(() => DAY2));

          // Delete: the voucher's stock rows go with it, and the delete is logged.
          await family.remove(vchNo, await family.reopen(vchNo));
          expect(await stockRows(family.book, vchNo)).toEqual([]);
          const [log] = await query<{ n: number }>(
            `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            tenant,
            family.book,
            vchNo,
          );
          expect(log?.n, `${family.name}: DELETE_DATA`).toBeGreaterThan(0);
        },
      );

      it('a sale saved with no date is dated today in India, and so are its stock rows (MsSysDate)', async () => {
        const created = await ok(201, call('POST', '/sales', saleBody({ lines: [LINE] })));
        const family = stamped[0]!;
        await expectStamped({ ...family, sources: ['SL_DETL'] }, no5(created.vchNo), TODAY);
      });

      it('a web sale is a match in every cell of the Stock check, ENTRY_TIME included', async () => {
        const created = await ok(
          201,
          call('POST', '/sales', saleBody({ vchDate: DAY, lines: [LINE] })),
        );
        expect(await stockCheckOf('sales', 'SL', no5(created.vchNo))).toEqual({
          status: 'match',
          entryTime: [],
        });
      });

      /**
       * Purc_Stk (Ac_Stock.cs:140) and Purc_Rtn_Stk (:331) copy the line's MAIN_USER into the stock row
       * (`A.VCH_TIME,A.MAIN_USER`), and TR_PURC / TR_KR_ISU call them at the save (TR_PURC.cs:13682,
       * TR_KR_ISU.cs:5284). The web left it empty, so the Stock check listed every web purchase and return as
       * differing. The signed-in operator's purchase and return carry it, and no value of their stock rows differs.
       */
      it.each(['Purchase (Purc_Stk SR_NO 1)', 'Purchase Rtn (Purc_Rtn_Stk)'])(
        "%s: the stock row carries the line's MAIN_USER and no value differs in the Stock check",
        async (name) => {
          const family = stamped.find((f) => f.name === name)!;
          const vchNo = await family.create(DAY);
          const rows = await stockRows(family.book, vchNo);
          const [line] = await query<{ u: string }>(
            `SELECT "MAIN_USER" u FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4`,
            tenant,
            YEAR,
            family.book,
            vchNo,
          );
          expect(line?.u).toBeTruthy();
          expect(rows.map((row) => row.MAIN_USER)).toEqual(rows.map(() => line!.u));
          const scope = { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR };
          const listed = [];
          for (const status of ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'])
            listed.push(
              ...(await stockCheck(runtime, family.area, scope, { status, limit: 100 })).vouchers,
            );
          const voucher = listed.find((v) => v.coBook === family.book && v.vchNo === vchNo);
          expect(voucher, `${family.book}/${vchNo} listed`).toBeTruthy();
          expect(
            voucher!.changed.filter((c) => c.kind === 'value').map((c) => `${c.key} ${c.col}`),
          ).toEqual([]);
          expect(['match', 'minor']).toContain(voucher!.status);
        },
      );

      it('leaves the stock rows of every other company, location, year and tenant as they were', async () => {
        expect(await sentinelRows()).toEqual(sentinelsBefore);
        expect(sentinelsBefore).toHaveLength(BOOKS.length * 2 * (OTHER_SCOPES.length + 1));
        expect(await snapshotTenant(owner, sentinelTenant)).toEqual(sentinelTenantBefore);
      });
    },
  );
}
