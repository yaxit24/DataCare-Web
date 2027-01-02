import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  parseDataRefreshArgs,
  runDataRefreshCommand,
} from '../src/modules/utilities/dataRefreshCommand.js';
import { readArchive, uploadFile } from './support/backupArchive.js';
import {
  type IsolationWorld,
  type Mode,
  PASSWORD,
  pictureOf,
  seedIsolationShops,
  SHOPS,
  signInAs,
  TAG_PICTURE,
  TextPdfRenderer,
  YEAR,
} from './support/isolationShops.js';
import type { Json, Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import { bill2, orderBody, orderCancelBody } from './support/wholeDayRetail.js';
import { DAY2, fineJvBody, wholesaleDay, wholesaleGoldBody } from './support/wholeDayWholesale.js';

/**
 * Phase B, S3 writes: shop A works a whole retail day through the write routes while shops B and C, the same day under
 * the same codes and voucher numbers, must not move by one row.
 *
 * Every row of B, of C, of any other tenant (and of the rows with no tenant) and of the shared tables of the service is
 * read as the database OWNER (superuser: row-level security does not filter it, so a row of B changed or added by A's
 * session would be seen wherever it landed), serialised whole and hashed per table, before and after. A then works, in
 * `saas` (the username finds the shop) and in `APP_MODE=single` (the gateway's header): the wholesale menus, edits and
 * deletes of day-1 vouchers, receipts and payments, masters created, changed and deleted, tag moves, the tag picture, an
 * order left open, Year Create and every Balance TrFr button, a sale in the new year, a backup, every Data Refresh repair
 * whose preview finds something (one ledger leg of A is damaged first), and the restore of its own backup. Then every
 * table of B, C, the others and the shared ones must be identical, and A's own must have changed. The one exception is
 * `platform.turn`, the service's shared "statistics last refreshed" row (the restore asks for it): it may move, and
 * only that row. `platform.browser` (the browsers known for a user name) has no tenant of its own: there the rows of A's own
 * names are left out, and every other row is compared like the rest. Tag Transfer is no Lite menu: its refusal (403) is logged, not asserted.
 *
 * S3W_MODES picks the rounds (default `saas,single`); S3W_REPORT names a JSON file (outside the repository) that
 * receives the tables compared, the actions and their answers.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const MODES = (process.env.S3W_MODES ?? 'saas,single')
  .split(',')
  .map((mode) => mode.trim())
  .filter((mode): mode is Mode => mode === 'single' || mode === 'saas');
const SECRET = 's3-isolation-writes-signing-secret-over-32-chars';
const NEXT = '2026-2027';
const DAY3 = '2026-04-01';
const SALE = `coBook=SL&coYear=${YEAR}&lcCode=01`;
const REASON = 'S3 writes: shop A restores its own backup';
const BUTTONS = [
  'ac-balance',
  'item-stock',
  'tag-stock',
  'sales-order',
  'approval',
  'bill-os',
  'bill-orna-isu',
  'item-lot',
];

const TURN = 'shared platform.turn';
/** A sign-in is kept under its user name: the rows of A's own names are A's, all others belong to somebody else. */
const BROWSERS_NOT_OF_A =
  'WHERE NOT EXISTS (SELECT 1 FROM platform.login l WHERE l.login = x.login AND l.tenant_id = $1)';

// ---- The snapshot of everything that is not shop A ------------------------------------------------------------------

interface TableState {
  rows: number;
  hash: string;
  lines: string[];
}
/** `scope schema.table` -> its rows, serialised whole (to_jsonb), sorted, and their sha256. */
type State = Map<string, TableState>;

async function tableList(owner: PrismaClient, withTenant: boolean): Promise<string[]> {
  const rows = await owner.$queryRawUnsafe<Array<{ t: string }>>(
    `SELECT format('%I.%I', t.table_schema, t.table_name) AS t FROM information_schema.tables t
      WHERE t.table_schema IN ('public','platform') AND t.table_type='BASE TABLE'
        AND t.table_name <> '_prisma_migrations'
        AND ${withTenant ? '' : 'NOT'} EXISTS (SELECT 1 FROM information_schema.columns c
              WHERE c.table_schema=t.table_schema AND c.table_name=t.table_name AND c.column_name='tenant_id')
      ORDER BY 1`,
  );
  return rows.map((row) => row.t);
}

async function readRows(
  owner: PrismaClient,
  table: string,
  where: string,
  ...params: unknown[]
): Promise<TableState> {
  const rows = await owner.$queryRawUnsafe<Array<{ j: string }>>(
    `SELECT to_jsonb(x)::text AS j FROM ${table} x ${where}`,
    ...params,
  );
  const lines = rows.map((row) => row.j).sort();
  return {
    rows: lines.length,
    hash: createHash('sha256').update(lines.join('\n')).digest('hex'),
    lines,
  };
}

/** B, C, every other tenant and the rows of no tenant, per tenant table; and the tables of the service without one. */
async function snapshotNotA(owner: PrismaClient): Promise<State> {
  const out: State = new Map();
  const known = [SHOPS.A.tenantId, SHOPS.B.tenantId, SHOPS.C.tenantId];
  for (const table of await tableList(owner, true)) {
    for (const key of ['B', 'C'] as const)
      out.set(
        `${key} ${table}`,
        await readRows(owner, table, 'WHERE tenant_id = $1', SHOPS[key].tenantId),
      );
    out.set(
      `other ${table}`,
      await readRows(
        owner,
        table,
        'WHERE tenant_id IS NULL OR tenant_id <> ALL($1::text[])',
        known,
      ),
    );
  }
  for (const table of await tableList(owner, false))
    out.set(
      `shared ${table}`,
      await (table === 'platform.browser'
        ? readRows(owner, table, BROWSERS_NOT_OF_A, SHOPS.A.tenantId)
        : readRows(owner, table, '')),
    );
  return out;
}

async function snapshotA(owner: PrismaClient): Promise<State> {
  const out: State = new Map();
  for (const table of await tableList(owner, true))
    out.set(table, await readRows(owner, table, 'WHERE tenant_id = $1', SHOPS.A.tenantId));
  return out;
}

/** The tables whose hash moved, each with the rows that went and came (a changed row is one of each). */
function differences(before: State, after: State): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(key);
    const now = after.get(key);
    if (was?.hash === now?.hash) continue;
    const old = new Set(was?.lines ?? []);
    const fresh = new Set(now?.lines ?? []);
    out[key] = {
      rows: `${was?.rows ?? 'none'} -> ${now?.rows ?? 'none'}`,
      removed: (was?.lines ?? []).filter((line) => !fresh.has(line)).slice(0, 5),
      added: (now?.lines ?? []).filter((line) => !old.has(line)).slice(0, 5),
    };
  }
  return out;
}

// ---- Shop A through the real routes of one deployment ---------------------------------------------------------------

interface RouteShop extends Shop {
  raw: (url: string) => Promise<{ status: number; body: string; raw: Buffer }>;
  cookie: () => string;
}

/** Shop A signed in through `/auth/login` of the app of `mode`, in the shape the whole-day steps take. */
function routeShop(base: Shop, app: FastifyInstance, mode: Mode): RouteShop {
  let cookie = '';
  const shop: RouteShop = {
    ...base,
    year: YEAR,
    cookie: () => cookie,
    call: async (method, url, payload, headers = {}) => {
      const r = await app.inject({
        method,
        url,
        headers: { cookie, ...headers },
        ...(payload === undefined ? {} : { payload: payload as never }),
      });
      return { status: r.statusCode, body: r.body, json: r.json.bind(r), headers: r.headers };
    },
    raw: async (url) => {
      const r = await app.inject({ method: 'GET', url, headers: { cookie } });
      return { status: r.statusCode, body: r.body, raw: r.rawPayload };
    },
    ok: async (method, url, payload) => {
      const r = await shop.call(method, url, payload);
      expect([200, 201], `${mode} A ${method} ${url}: ${r.body}`).toContain(r.status);
      return JSON.parse(r.body || '{}') as Json;
    },
    remove: async (url, query) => {
      const view = await shop.ok('GET', `${url}?${query}`);
      const expectedVersion = view.version as string | undefined;
      const book = new URLSearchParams(query).get('coBook') ?? undefined;
      const r = await shop.call(
        'DELETE',
        `${url}?${query}${expectedVersion ? `&expectedVersion=${expectedVersion}` : ''}`,
        { expectedVersion, book },
      );
      expect(r.status, `${mode} A DELETE ${url}: ${r.body}`).toBe(200);
      return JSON.parse(r.body || '{}') as Json;
    },
    openYear: async (year) => {
      shop.year = year;
      cookie = await signInAs(app, SHOPS.A, mode, year);
    },
  };
  return shop;
}

const vch = (r: Json) => String(r.vchNo ?? r.voucherNo).padStart(5, '0');

/** A master changed the way its screen saves it: opened for its version, every value sent back with the change. */
async function changeMaster(shop: Shop, master: string, code: string, patch: Json) {
  const url = `/masters/${master}/${code}`;
  const { version, values, ...now } = await shop.ok('GET', url);
  return shop.ok('PUT', url, { ...now, ...values, ...patch, expectedVersion: version });
}
async function dropMaster(shop: Shop, master: string, code: string) {
  const url = `/masters/${master}/${code}`;
  const { version } = await shop.ok('GET', url);
  const r = await shop.call('DELETE', `${url}?expectedVersion=${version}`);
  expect(r.status, `DELETE ${url}: ${r.body}`).toBe(200);
}

/** The tag picture of A saved and then replaced, through the route. */
async function savePicture(shop: Shop, colourOf: 'A' | 'B') {
  const scope = { coCode: '01', lcCode: '01', coYear: YEAR };
  const query = new URLSearchParams(
    Object.entries({ ...scope, ...TAG_PICTURE }).map(([k, v]): [string, string] => [k, String(v)]),
  );
  const state = await shop.ok('GET', `/stock/tag-image/state?${query}`);
  await shop.ok('POST', '/stock/tag-image', {
    ...scope,
    ...TAG_PICTURE,
    data: (await pictureOf(colourOf)).toString('base64'),
    mimeType: 'image/png',
    version: state.version ?? null,
  });
}

/** Takes the company backup of A through GET /backup; gives the file and its checksum (the repair's cover). */
async function backupOf(shop: RouteShop): Promise<{ file: Buffer; checksum: string }> {
  const r = await shop.raw('/backup');
  expect(r.status, r.body.slice(0, 300)).toBe(200);
  return { file: r.raw, checksum: readArchive(r.raw).footer.checksum };
}

/**
 * Damages one ledger leg of A's bill 1, then checks A with the Data Refresh server command (src/data-refresh.ts; the
 * screen left the web, owner decision, 2 Jan 2027) and applies each operation whose check found something, with --yes for
 * the typed confirmation, the reason, the password and the backup. Gives `operation: status` for the report.
 */
async function dataRefresh(
  runtime: PrismaClient,
  shop: RouteShop,
  password: string,
  backupReference: string,
): Promise<Record<string, string>> {
  const damaged = await shop.exec(
    `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+7 WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"='00001'
        AND "CO_YEAR"=$2 AND "DR_AMT">0 AND "AC_CODE"='CUST2'`,
    YEAR,
  );
  expect(damaged).toBeGreaterThan(0);
  const command = async (words: string[]) => {
    const out: string[] = [];
    const [first, ...rest] = words;
    await runDataRefreshCommand(
      runtime,
      parseDataRefreshArgs([
        first!,
        ...['--tenant', SHOPS.A.tenantId, '--company', '01', '--location', '01', '--year', YEAR],
        ...rest,
        '--json',
      ]),
      { DATACARE_OPERATOR_PASSWORD: password },
      (line) => out.push(line),
    );
    return JSON.parse(out.at(-1) ?? 'null') as Json;
  };
  const done: Record<string, string> = {};
  for (const finding of (await command(['check'])).findings as Json[]) {
    if (finding.clean || !finding.applyAvailable) {
      done[finding.id] = finding.clean ? 'clean' : 'check only';
      continue;
    }
    done[finding.id] = await command([
      'apply',
      '--area',
      finding.id,
      '--user',
      SHOPS.A.login,
      '--reason',
      'S3 writes: repair the postings of shop A',
      '--backup',
      backupReference,
      '--yes',
    ]).then(
      () => 'applied',
      (error) => `refused ${error?.code ?? error?.message}`,
    );
  }
  return done;
}

/** Restores the backup file into A through the upload, the check and the restore routes. */
async function restore(
  app: FastifyInstance,
  shop: RouteShop,
  file: Buffer,
  password: string,
): Promise<Json> {
  const checked = await shop.call('POST', '/backup/restore/preview', {
    uploadId: await uploadFile(app, shop.cookie(), file),
  });
  expect(checked.status, checked.body).toBe(200);
  return shop.ok('POST', '/backup/restore', {
    uploadId: await uploadFile(app, shop.cookie(), file),
    coCode: '01',
    password,
    reason: REASON,
  });
}

(enabled ? describe : describe.skip)(
  'S3 writes: shop A works a whole day; not one row of B or C moves',
  () => {
    let world: IsolationWorld;
    let owner: PrismaClient;
    let runtime: PrismaClient;
    const apps = {} as Record<Mode, FastifyInstance>;
    let before: State;
    let aBefore: State;
    const report: Record<string, unknown> = { modes: MODES, actions: {} };
    const log = (mode: Mode, what: string, answer: unknown = 'ok') => {
      const actions = report.actions as Record<string, Array<[string, unknown]>>;
      (actions[mode] ??= []).push([what, answer]);
    };

    beforeAll(async () => {
      const started = performance.now();
      world = await seedIsolationShops();
      owner = world.seeded.owner;
      runtime = new PrismaClient();
      const common = { prisma: runtime, secret: SECRET, pdfRenderer: new TextPdfRenderer() };
      apps.single = await buildApp(common);
      apps.saas = await buildApp({ ...common, mode: 'saas', allowTenantHeader: false });
      // B and C have signed in before, each from a browser of its own.
      await owner.$executeRawUnsafe(
        `INSERT INTO platform.browser (login, token_hash)
         SELECT login, encode(sha256(login::bytea),'hex') FROM platform.login WHERE tenant_id IN ($1,$2)`,
        SHOPS.B.tenantId,
        SHOPS.C.tenantId,
      );
      before = await snapshotNotA(owner);
      expect(before.get('shared platform.browser')?.rows).toBeGreaterThanOrEqual(2);
      aBefore = await snapshotA(owner);
      report.markedColumns = world.markedColumns;
      report.seedSeconds = Math.round((performance.now() - started) / 1000);
      report.tablesCompared = {
        perShop: [...before.keys()].filter((key) => key.startsWith('B ')).length,
        shared: [...before.keys()].filter((key) => key.startsWith('shared ')).length,
        snapshotEntries: before.size,
        rowsOfB: [...before.entries()]
          .filter(([key]) => key.startsWith('B '))
          .reduce((sum, [, state]) => sum + state.rows, 0),
        rowsOfC: [...before.entries()]
          .filter(([key]) => key.startsWith('C '))
          .reduce((sum, [, state]) => sum + state.rows, 0),
      };
    }, 600_000);

    afterAll(async () => {
      if (process.env.S3W_REPORT)
        writeFileSync(process.env.S3W_REPORT, JSON.stringify(report, null, 1));
      for (const app of Object.values(apps)) await app?.close();
      await world?.close();
      await runtime?.$disconnect();
    }, 120_000);

    it('B and C hold the same day as A, under the same codes and voucher numbers', () => {
      const count = (key: string) => before.get(key)?.rows ?? 0;
      expect(count('B public."SL_DATA"')).toBeGreaterThan(0);
      expect(count('B public."SL_DATA"')).toBe(aBefore.get('public."SL_DATA"')!.rows);
      expect(count('C public."MAIN_STOCK"')).toBe(aBefore.get('public."MAIN_STOCK"')!.rows);
      expect(count('B public."AC_DATA"')).toBe(count('C public."AC_DATA"'));
    });

    const saasDay = async (shop: RouteShop, app: FastifyInstance) => {
      const mode: Mode = 'saas';
      shop.setClock('2026-03-31T06:00:00Z');
      await shop.openYear(YEAR);
      // Day 2: the fine-weight menus.
      for (const step of wholesaleDay(shop, new DayBooks(shop, { from: '2025-04-01', to: DAY2 }))) {
        await step.run();
        log(mode, step.name);
      }
      // Corrections of day 1: edits, deletes, entered again.
      const bill = await shop.ok('GET', `/sales/00002?${SALE}`);
      await shop.ok('PUT', '/sales/00002', {
        ...bill2.body({ lines: [{ ...bill2.body().lines[0], rate: 6500 }] }),
        coYear: YEAR,
        lcCode: '01',
        expectedVersion: bill.version,
      });
      log(mode, 'Sales 00002 edited: rate 6500');
      const wholesale = await shop.ok('GET', '/wholesale-sales/1?coBook=WHS');
      await shop.ok('PUT', '/wholesale-sales/1', {
        ...wholesaleGoldBody({ settleCrFine: 2.52 }),
        expectedVersion: wholesale.version,
      });
      log(mode, 'Wh Sales 00001 edited');
      await shop.remove('/sales/00002', SALE);
      log(mode, 'Sales 00002 deleted', vch(await shop.ok('POST', '/sales', bill2.body())));
      await shop.ok('PUT', '/receipts/00001', {
        coBook: 'RCT',
        partyAc: 'CUST2',
        amount: 5500,
        mode: 'cash',
        vchDate: DAY2,
      });
      log(mode, 'Cash Received 00001 changed to 5500');
      await shop.remove('/receipts/00001', 'coBook=RCT');
      await shop.remove('/payments/00001', 'coBook=PAY');
      await shop.remove('/contra/00001', 'coBook=CON');
      log(mode, 'Cash Received, Cash Payment and Contra 00001 deleted');
      const jv = await shop.ok('GET', '/fine-jv/00001?coBook=FJV');
      await shop.ok('PUT', '/fine-jv/00001', { ...fineJvBody(0.4), expectedVersion: jv.version });
      await shop.remove('/fine-jv/00001', 'coBook=FJV');
      await shop.remove('/stock/stock-adjust/00001', 'coBook=SAJ');
      await shop.remove('/stock/tag-opening/00001', 'coBook=TGN');
      log(mode, 'Fine Jv edited and deleted; Stock Adjust and Only Tag Entry deleted');
      await shop.remove('/order-cancel/00001', 'coBook=ORC');
      log(
        mode,
        'Order Cancel deleted, cancelled again',
        vch(await shop.ok('POST', '/order-cancel', orderCancelBody())),
      );
      // Tag moves: a cancelled tag back in stock, out on approval and back, moved to another item.
      await shop.remove('/stock/tag-cancel/00001', 'coBook=TGC');
      const DAY4 = { itCode: 'ORG', tagNo: 'DAY4', vchSrno: 6, pcs: 1, grossWt: 8.5, netWt: 8 };
      const issue = vch(
        await shop.ok('POST', '/tour/issue', {
          coBook: 'TUR',
          vchDate: DAY2,
          partyAc: 'CUST1',
          empCode: '001',
          lines: [{ ...DAY4, touch: 92 }],
        }),
      );
      await shop.remove(`/tour/${issue}`, 'coBook=TUR');
      log(mode, 'Tag Cancel deleted; DAY4 issued on approval and the issue deleted');
      const moved = await shop.call('POST', '/stock/tag-transfer', {
        coBook: 'TTR',
        vchDate: DAY2,
        lines: [{ tagNo: 'DAY4', trfrItCode: '999' }],
      });
      log(mode, 'Tag Transfer of DAY4', moved.status);
      const cancelled = vch(
        await shop.ok('POST', '/stock/tag-cancel', {
          coBook: 'TGC',
          vchDate: DAY2,
          lines: [{ tagNo: moved.status < 300 ? 'GEN1' : 'DAY4' }],
        }),
      );
      log(mode, 'Tag Cancel entered again', cancelled);
      // Masters created, changed and deleted; the rate of the day.
      await shop.ok('POST', '/masters/employee-master', { code: '002', name: 'S3A-RAVI' });
      await shop.ok('POST', '/masters/party-master', {
        ...{ code: '100201', name: 'S3A-MEENA', group: '20', acType: 'A', gstType: 'L' },
        city: 'S3A-SURAT',
      });
      await shop.ok('POST', '/masters/address-master', {
        ...{ code: '010001', name: 'S3A-MEENA', city: 'S3A-SURAT', mobile: '9000000011' },
      });
      await changeMaster(shop, 'item-master', 'ORG', { name: 'S3A-BANGLES' });
      await changeMaster(shop, 'party-master', '100201', { city: 'S3A-BHUJ' });
      await changeMaster(shop, 'address-master', '010001', { city: 'S3A-BHUJ' });
      await dropMaster(shop, 'address-master', '010001');
      await dropMaster(shop, 'party-master', '100201');
      await dropMaster(shop, 'employee-master', '002');
      await shop.ok('POST', '/daily-rate', {
        ...{ date: DAY2, goldRate: 80000, silverRate: 999 },
        rows: [{ grCode: 'GO', rate: 70000 }],
      });
      log(
        mode,
        'Masters: employee, party, address created; item, party, address changed; three deleted; daily rate',
      );
      await savePicture(shop, 'A');
      await savePicture(shop, 'B');
      log(mode, 'Tag picture saved and replaced');
      // The last evening: an order left open. Then the year changes.
      const order = vch(
        await shop.ok(
          'POST',
          '/sales-orders?coBook=SOR',
          orderBody('CUST1', 'Retail One', 3, 4000),
        ),
      );
      log(mode, 'Sales Order left open', order);
      await shop.ok('POST', '/years', {
        coYear: NEXT,
        opDate: DAY3,
        clDate: '2027-03-31',
        yearMonth: '04',
      });
      for (const button of BUTTONS)
        await shop.ok('POST', `/balance-transfer/${button}`, { toYear: NEXT });
      log(mode, 'Year Create 2026-2027 and every Balance TrFr button');
      shop.setClock('2026-04-01T06:00:00Z');
      await shop.openYear(NEXT);
      const sale = vch(
        await shop.ok('POST', '/sales', {
          coBook: 'SL',
          acCode: 'CUST1',
          vchDate: DAY3,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          lines: [{ itCode: 'ORG', pcs: 1, grossWt: 3, netWt: 3, rate: 6700 }],
          orders: [{ ordNo: order, ordBook: 'SOR', ordYear: YEAR, amount: 4000 }],
        }),
      );
      log(mode, 'Sale of the new year on the carried order', sale);
      // Backup, the Data Refresh server command under it, and the restore of the backup.
      await shop.openYear(YEAR);
      const backup = await backupOf(shop);
      log(mode, 'Backup of A', { bytes: backup.file.length });
      report.dataRefreshSaas = await dataRefresh(runtime, shop, PASSWORD, backup.checksum);
      const restored = await restore(app, shop, backup.file, PASSWORD);
      log(mode, 'Restore of the backup of A', {
        restored: restored.restored,
        cleared: restored.cleared,
      });
    };

    const singleDay = async (shop: RouteShop, app: FastifyInstance) => {
      const mode: Mode = 'single';
      shop.setClock('2026-03-31T08:00:00Z');
      await shop.openYear(YEAR);
      const no = vch(
        await shop.ok('POST', '/sales', bill2.body({ orders: [], vchDate: DAY2, cashAmt: 1000 })),
      );
      const view = await shop.ok('GET', `/sales/${no}?${SALE}`);
      await shop.ok('PUT', `/sales/${no}`, {
        ...bill2.body({ orders: [], vchDate: DAY2, cashAmt: 2000 }),
        coYear: YEAR,
        lcCode: '01',
        expectedVersion: view.version,
      });
      await shop.remove(`/sales/${no}`, SALE);
      log(mode, 'Sale entered, edited and deleted', no);
      const receipt = vch(
        await shop.ok('POST', '/receipts', {
          coBook: 'RCT',
          partyAc: 'CUST1',
          amount: 100,
          kasar: 5,
          mode: 'cash',
          vchDate: DAY2,
        }),
      );
      log(mode, 'Cash Received entered', receipt);
      const purchase = vch(
        await shop.ok('POST', '/purchases', {
          coBook: 'PR',
          acCode: 'SUPP1',
          vchDate: DAY2,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          lines: [{ itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, touch: 92, rate: 6000 }],
        }),
      );
      log(mode, 'Purchase entered', purchase);
      await shop.ok('POST', '/masters/employee-master', { code: '003', name: 'S3A-ASHA' });
      await changeMaster(shop, 'employee-master', '003', { name: 'S3A-ASHA TWO', user: '' });
      await dropMaster(shop, 'employee-master', '003');
      log(mode, 'Employee created, changed and deleted');
      // The saas round made the new year; run alone, this round makes it.
      const years = await shop.rows(
        `SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_YEAR"=$2`,
        NEXT,
      );
      if (!years.length) {
        await shop.ok('POST', '/years', {
          coYear: NEXT,
          opDate: DAY3,
          clDate: '2027-03-31',
          yearMonth: '04',
        });
        log(mode, 'Year Create 2026-2027');
      }
      shop.setClock('2026-04-01T08:00:00Z');
      await shop.openYear(NEXT);
      const order = vch(
        await shop.ok('POST', '/sales-orders?coBook=SOR', {
          ...orderBody('CUST2', 'Retail Two', 2, 500),
          vchDate: DAY3,
        }),
      );
      log(mode, 'Sales Order in the new year', order);
      await shop.openYear(YEAR);
      const backup = await backupOf(shop);
      log(mode, 'Backup of A', { bytes: backup.file.length });
      report.dataRefreshSingle = await dataRefresh(runtime, shop, PASSWORD, backup.checksum);
      const restored = await restore(app, shop, backup.file, PASSWORD);
      log(mode, 'Restore of the backup of A', {
        restored: restored.restored,
        cleared: restored.cleared,
      });
    };

    for (const mode of MODES)
      it(`${mode}: A works its day through the routes; every table of B, C and the rest is as it was`, async () => {
        const started = performance.now();
        const shop = routeShop(world.seeded, apps[mode], mode);
        const aWas = await snapshotA(owner);
        if (mode === 'saas') await saasDay(shop, apps.saas);
        else await singleDay(shop, apps.single);
        const after = await snapshotNotA(owner);
        const moved = differences(before, after);
        report[`${mode}Seconds`] = Math.round((performance.now() - started) / 1000);
        // The one row of the service every shop shares on purpose: when the statistics of the whole database were last
        // refreshed (platform.take_turn, at most once in ten minutes over all shops; the restore asks for it).
        const turn = moved[TURN];
        delete moved[TURN];
        if (turn) report[`${mode}SharedTurn`] = turn;
        const turns = (turn?.added ?? []).map((line: string) => JSON.parse(line).name);
        expect(turns.filter((name: string) => name !== 'statistics')).toEqual([]);
        report[`${mode}Differences`] = moved;
        expect(moved).toEqual({});
        // The day really ran: A's own tables changed.
        const changedInA = Object.keys(differences(aWas, await snapshotA(owner)));
        report[`${mode}TablesChangedInA`] = changedInA;
        expect(changedInA).toEqual(
          expect.arrayContaining(['public."AC_DATA"', 'public."MAIN_STOCK"', 'public.audit_log']),
        );
      }, 900_000);

    it('the Data Refresh server command applied at least one repair in each round', () => {
      for (const mode of MODES) {
        const done = report[mode === 'saas' ? 'dataRefreshSaas' : 'dataRefreshSingle'] as Record<
          string,
          string
        >;
        expect(Object.values(done ?? {}), JSON.stringify(done)).toContain('applied');
      }
    });
  },
);
