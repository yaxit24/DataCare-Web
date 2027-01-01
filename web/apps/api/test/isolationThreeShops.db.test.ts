import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import * as core from '@datacare/core';
import { formAvailability } from '@datacare/core';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MASTERS } from '../src/modules/masters/configs.js';
import { LOOKUP_ENTITIES } from '../src/modules/masters/lookup.js';
import { routePolicyFor } from '../src/modules/rbac/routePolicy.js';
import { REPORT_SLUGS } from '../src/modules/reports/reportAuthorization.js';
import {
  foreignTraces,
  type IsolationWorld,
  type Mode,
  type RegisteredRoute,
  registeredRoutes,
  responseText,
  seedIsolationShops,
  SHOP_KEYS,
  SHOPS,
  type ShopKey,
  signInAs,
  TAG_PICTURE,
  TextPdfRenderer,
  uploadPictures,
  YEAR,
} from './support/isolationShops.js';

/**
 * Phase B, S3 (#480): three shops in one database; each must see nothing of the others.
 *
 * Every route the app registered (read from its router) is called as each of the three shops, in turn, on ONE app, so an
 * in-process cache that kept shop A's answer would hand it to B: every response — JSON, page, CSV, sheet, print, backup —
 * is searched for the other shops' markers, tenant ids and owner names. Beside it: the rows each shop's database session
 * sees under forced row-level security, the pictures, the backup, the sign-in rate limit, and (after S1 part 2a, #782)
 * a shop that may only read and a route outside the Lite menus.
 *
 * S3_SWEEP_MODES picks the deployments swept (default `single,saas`); S3_REPORT names a JSON file (outside the
 * repository) that receives the route-by-route result.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const SWEEP_MODES = (process.env.S3_SWEEP_MODES ?? 'single,saas')
  .split(',')
  .map((mode) => mode.trim())
  .filter((mode): mode is Mode => mode === 'single' || mode === 'saas');
/** S1 part 2a (#782): the shop's state and the Lite menus. Its tests run once it is merged. */
const PART_2A = existsSync(new URL('../src/modules/platform/shopState.ts', import.meta.url));
const LITE_MENU_FORMS = (core as Record<string, unknown>).LITE_MENU_FORMS as
  ReadonlySet<string> | undefined;
const SECRET = 's3-isolation-three-shops-signing-secret-over-32';
const SCOPE = { coCode: '01', lcCode: '01', coYear: YEAR };
const WIDE = {
  ...SCOPE,
  fromDate: '2025-04-01',
  toDate: '2026-03-31',
  asOf: '2026-03-31',
  date: '2026-03-30',
  vchDate: '2026-03-30',
  acCode: 'CUST2',
  itCode: 'ORG',
  coBook: 'SL',
  vchNo: '00001',
  tagNo: 'DAY1',
  // Voucher prints answer their HTML document: the PDF of it is made in Chromium, not by the app's renderer.
  format: 'html',
};

/** Values tried for a path parameter, in order; `expand` parameters make one target per value instead. */
const EXPAND: Record<string, readonly string[]> = {
  report: REPORT_SLUGS,
  name: Object.keys(MASTERS),
  entity: LOOKUP_ENTITIES,
};
const CODE_BY_PREFIX: Array<[string, string[]]> = [
  ['/masters/party-master', ['CUST2', 'CUST1']],
  ['/masters/item-master', ['ORG']],
  ['/masters/tax-master', ['10']],
  ['/masters/group-master', ['20', '01']],
  ['/masters/books-master', ['SL']],
  ['/company-identity', ['01']],
];
const TRY: Record<string, readonly string[]> = {
  vchNo: ['00001', '00002'],
  acCode: ['CUST2', 'CUST1'],
  ac: ['CUST2'],
  isuNo: ['00001'],
  type: ['G', 'S'],
  kind: ['customers', 'accounts', 'items', 'A', 'C'],
  family: ['sales', 'purchase'],
  tileName: ['rate', 'sales'],
  refNo: ['1'],
  employeeCode: ['01'],
  coBook: ['SL'],
  id: ['1'],
};

interface Target {
  route: RegisteredRoute;
  /** The address with expand parameters filled and the others still `:name`. */
  path: string;
}
interface Outcome {
  key: string;
  target: string;
  url?: string;
  status: number;
  /** The first words of the refusal, where no sample address was answered. */
  error?: string;
  viewers: Partial<Record<ShopKey, { status: number; ownMarker: boolean; foreign: string[] }>>;
}

function targetsOf(routes: RegisteredRoute[]): { targets: Target[]; skipped: string[] } {
  const targets: Target[] = [];
  const skipped: string[] = [];
  for (const route of routes) {
    const read = route.method === 'GET';
    const printOrRead =
      route.method === 'POST' && (route.action === 'print' || route.action === 'read');
    if (!read && !printOrRead) continue;
    if (route.path === '/auth/login' || route.path === '/') {
      skipped.push(`${route.key} (sign-in / dev harness; covered by the sign-in tests)`);
      continue;
    }
    let paths = [route.path];
    for (const [param, values] of Object.entries(EXPAND))
      if (route.path.includes(`:${param}`))
        paths = paths.flatMap((p) => values.map((v) => p.replace(`:${param}`, v)));
    for (const path of paths) targets.push({ route, path });
  }
  return { targets, skipped };
}

/** The addresses tried for a target, in order. */
function candidates(path: string, viewer: ShopKey): string[] {
  let filled = [path];
  for (const param of [...path.matchAll(/:([A-Za-z]+)/g)].map((m) => m[1]!)) {
    const values =
      param === 'code'
        ? (CODE_BY_PREFIX.find(([prefix]) => path.startsWith(prefix))?.[1] ?? ['01'])
        : param === 'loginName'
          ? [SHOPS[viewer].login]
          : (TRY[param] ?? ['1']);
    filled = filled.flatMap((p) => values.map((v) => p.replace(`:${param}`, v)));
  }
  return filled.slice(0, 6);
}

(enabled ? describe : describe.skip)(
  'S3: three shops in one database see nothing of each other',
  () => {
    let world: IsolationWorld;
    let runtime: PrismaClient;
    let owner: PrismaClient;
    const apps = {} as Record<Mode, FastifyInstance>;
    const cookies = { single: {}, saas: {} } as Record<Mode, Record<ShopKey, string>>;
    const report: Record<string, unknown> = {};

    const call = (mode: Mode, key: ShopKey, method: string, url: string, payload?: unknown) =>
      apps[mode].inject({
        method: method as 'GET',
        url,
        headers: { cookie: cookies[mode][key] },
        ...(payload === undefined ? {} : { payload: payload as never }),
      });

    /** The books that hold vouchers in the seeded shop: a voucher address is tried in each. */
    let books: string[] = [];

    const ask = (mode: Mode, key: ShopKey, route: RegisteredRoute, address: string) =>
      route.method === 'GET'
        ? call(mode, key, 'GET', address)
        : call(mode, key, 'POST', address, { ...WIDE });

    /**
     * Finds an address of the target that shop A is answered on: each sample path value, each book of the shop (for a
     * voucher address, or where the first refusal names the book), and a query that drops what the route refuses. Gives
     * the first answered address, or the first refusal (the most telling one) with its words.
     */
    const probe = async (
      mode: Mode,
      target: Target,
    ): Promise<{ url: string; status: number; error?: string }> => {
      let first: { url: string; status: number; error?: string } | undefined;
      const paths = candidates(target.path, 'A');
      for (const path of paths) {
        let bookList = [WIDE.coBook];
        for (let b = 0; b < bookList.length; b += 1) {
          let query: Record<string, string> = { ...WIDE, coBook: bookList[b]! };
          for (let attempt = 0; attempt < 5; attempt += 1) {
            const address = `${path}?${new URLSearchParams(query)}`;
            const response = await ask(mode, 'A', target.route, address);
            const status = response.statusCode;
            if (status < 400) return { url: address, status };
            const error = response.body.slice(0, 160).replace(/\s+/g, ' ');
            first ??= { url: address, status, error };
            if (status === 403) return first;
            if (
              b === 0 &&
              attempt === 0 &&
              bookList.length === 1 &&
              (target.path.includes(':vchNo') || /book/i.test(error))
            )
              bookList = [WIDE.coBook, ...books.filter((book) => book !== WIDE.coBook)];
            let fields: string[] = [];
            try {
              fields = ((response.json() as { fields?: unknown }).fields ?? []) as string[];
            } catch {
              fields = [];
            }
            const drop = fields
              .filter((f) => typeof f === 'string' && f.startsWith('query.'))
              .map((f) => f.slice(6))
              .filter((k) => k !== 'coBook' || b === 0);
            if (drop.length && drop.some((k) => k in query))
              query = Object.fromEntries(Object.entries(query).filter(([k]) => !drop.includes(k)));
            else if (Object.keys(query).length > Object.keys(SCOPE).length + 1)
              query = { ...SCOPE, coBook: bookList[b]! };
            else if (b === 0 && Object.keys(query).length) query = {};
            else break;
          }
        }
      }
      return first!;
    };

    beforeAll(async () => {
      world = await seedIsolationShops();
      owner = world.seeded.owner;
      runtime = new PrismaClient();
      const common = { prisma: runtime, secret: SECRET, pdfRenderer: new TextPdfRenderer() };
      apps.single = await buildApp(common);
      apps.saas = await buildApp({ ...common, mode: 'saas', allowTenantHeader: false });
      for (const mode of ['single', 'saas'] as const)
        for (const key of SHOP_KEYS)
          cookies[mode][key] = await signInAs(apps[mode], SHOPS[key], mode);
      await uploadPictures(apps.single, cookies.single);
      books = (
        await owner.$queryRawUnsafe<Array<{ book: string }>>(
          `SELECT DISTINCT b AS book FROM (
           SELECT "CO_BOOK" b FROM "MAIN_STOCK" WHERE tenant_id=$1 UNION SELECT "CO_BOOK" FROM "OP_DATA" WHERE tenant_id=$1
           UNION SELECT "CO_BOOK" FROM "TAX_DATA" WHERE tenant_id=$1) x WHERE coalesce(b,'') <> '' ORDER BY 1`,
          SHOPS.A.tenantId,
        )
      ).map((row) => row.book);
      report.voucherBooks = books;
      report.markedColumns = world.markedColumns;
    }, 600_000);

    afterAll(async () => {
      if (process.env.S3_REPORT)
        writeFileSync(process.env.S3_REPORT, JSON.stringify(report, null, 1));
      for (const app of Object.values(apps)) await app?.close();
      await world?.close();
      await runtime?.$disconnect();
    }, 120_000);

    it('marks every shop: names, narrations and addresses carry S3A-, S3B-, S3C-', () => {
      expect(world.markedColumns).toEqual(
        expect.arrayContaining(['AC_MAST.AC_NAME', 'CO_MAST.CO_NAME']),
      );
    });

    describe('the database: forced row-level security under the app role', () => {
      const tables = async (): Promise<string[]> =>
        (
          await owner.$queryRawUnsafe<Array<{ t: string }>>(
            `SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables x
              ON x.table_name=c.table_name AND x.table_schema='public' AND x.table_type='BASE TABLE'
            WHERE c.table_schema='public' AND c.column_name='tenant_id' ORDER BY 1`,
          )
        ).map((row) => row.t);

      it('a session of one shop counts exactly its own rows in every table, and none of the others', async () => {
        const names = await tables();
        const wrong: string[] = [];
        let compared = 0;
        for (const key of SHOP_KEYS) {
          const tenant = SHOPS[key].tenantId;
          const expected = new Map(
            (
              await owner.$queryRawUnsafe<Array<{ t: string; n: number }>>(
                names
                  .map(
                    (t) =>
                      `SELECT '${t}' AS t, count(*)::int AS n FROM "${t}" WHERE tenant_id = $1`,
                  )
                  .join(' UNION ALL '),
                tenant,
              )
            ).map((row) => [row.t, row.n]),
          );
          await runtime.$transaction(
            async (tx) => {
              await tx.$executeRawUnsafe(`SELECT set_config('app.tenant_id', $1, true)`, tenant);
              for (const t of names) {
                const [row] = await tx.$queryRawUnsafe<Array<{ own: number; foreign: number }>>(
                  `SELECT count(*) FILTER (WHERE tenant_id = $1)::int AS own,
                        count(*) FILTER (WHERE tenant_id <> $1)::int AS foreign FROM "${t}"`,
                  tenant,
                );
                compared += 1;
                if (row!.foreign !== 0 || row!.own !== expected.get(t))
                  wrong.push(
                    `${key} ${t}: own ${row!.own}/${expected.get(t)}, foreign ${row!.foreign}`,
                  );
              }
            },
            { timeout: 120_000 },
          );
        }
        report.sqlTablesCompared = compared / 3;
        expect(wrong).toEqual([]);
      }, 300_000);

      it('a session with no shop sees no row; one shop cannot change or add a row of another', async () => {
        await runtime.$transaction(async (tx) => {
          const [none] = await tx.$queryRawUnsafe<Array<{ n: number }>>(
            `SELECT count(*)::int AS n FROM "AC_MAST"`,
          );
          expect(none!.n).toBe(0);
        });
        await runtime.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(
            `SELECT set_config('app.tenant_id', $1, true)`,
            SHOPS.A.tenantId,
          );
          const changed = await tx.$executeRawUnsafe(
            `UPDATE "AC_MAST" SET "AC_NAME" = 'S3A-TAKEN' WHERE tenant_id = $1`,
            SHOPS.B.tenantId,
          );
          expect(changed).toBe(0);
        });
        await expect(
          runtime.$transaction(async (tx) => {
            await tx.$executeRawUnsafe(
              `SELECT set_config('app.tenant_id', $1, true)`,
              SHOPS.A.tenantId,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES ($1,'01','01','S3X','S3A-PLANTED')`,
              SHOPS.B.tenantId,
            );
          }),
        ).rejects.toThrow();
      });

      it('the app role reads no table of the service; this_shop_logins gives only the own shop', async () => {
        await expect(
          runtime.$transaction((tx) => tx.$queryRawUnsafe(`SELECT * FROM platform.login`)),
        ).rejects.toThrow();
        await expect(
          runtime.$transaction((tx) => tx.$queryRawUnsafe(`SELECT * FROM platform.shop`)),
        ).rejects.toThrow();
        for (const key of SHOP_KEYS) {
          const logins = await runtime.$transaction(async (tx) => {
            await tx.$executeRawUnsafe(
              `SELECT set_config('app.tenant_id', $1, true)`,
              SHOPS[key].tenantId,
            );
            return tx.$queryRawUnsafe<Array<{ login: string }>>(
              `SELECT login FROM platform.this_shop_logins()`,
            );
          });
          expect(logins.map((row) => row.login)).toContain(SHOPS[key].login);
          for (const other of SHOP_KEYS.filter((k) => k !== key))
            expect(logins.map((row) => row.login)).not.toContain(SHOPS[other].login);
        }
      });
    });

    describe.each(SWEEP_MODES)('every registered route (APP_MODE=%s)', (mode) => {
      it('answers each shop with its own data only, asked A then B then C on one app', async () => {
        const routes = registeredRoutes(apps[mode]);
        const { targets, skipped } = targetsOf(routes);
        const outcomes: Outcome[] = [];
        for (const target of targets) {
          const outcome: Outcome = {
            key: target.route.key,
            target: target.path,
            status: 0,
            viewers: {},
          };
          // Find an address that works, as shop A; the same address is then asked as B and C.
          const found = await probe(mode, target);
          const { url, status } = found;
          outcome.error = found.error;
          outcome.url = url;
          outcome.status = status;
          for (const viewer of SHOP_KEYS) {
            const viewerUrl = url!.replaceAll(SHOPS.A.login, SHOPS[viewer].login);
            const response =
              target.route.method === 'GET'
                ? await call(mode, viewer, 'GET', viewerUrl)
                : await call(mode, viewer, 'POST', viewerUrl, { ...WIDE });
            const text = responseText(response.rawPayload);
            outcome.viewers[viewer] = {
              status: response.statusCode,
              ownMarker: text.toLowerCase().includes(SHOPS[viewer].marker.toLowerCase()),
              foreign: foreignTraces(text, viewer),
            };
          }
          outcomes.push(outcome);
        }
        const leaks = outcomes.flatMap((o) =>
          SHOP_KEYS.filter((v) => o.viewers[v]!.foreign.length).map(
            (v) => `${v} ${o.url} -> ${o.viewers[v]!.foreign.join(',')}`,
          ),
        );
        const answered = outcomes.filter((o) => o.status < 400);
        const routeKeys = new Set(outcomes.map((o) => o.key));
        const answeredKeys = new Set(answered.map((o) => o.key));
        report[mode] = {
          registeredRoutes: routes.length,
          routesSwept: routeKeys.size,
          targets: outcomes.length,
          answered: answered.length,
          answeredRoutes: answeredKeys.size,
          ownMarkerSeen: answered.filter((o) => SHOP_KEYS.every((v) => o.viewers[v]!.ownMarker))
            .length,
          notReadRoutes: routes
            .filter((r) => !routeKeys.has(r.key))
            .map((r) => `${r.key} (${r.action ?? r.method}: not a read; not called)`),
          skipped,
          notCallable: outcomes
            .filter((o) => o.status >= 400)
            .map((o) => `${o.status} ${o.url} ${o.error ?? ''}`.trim()),
          leaks,
        };
        expect(leaks).toEqual([]);
        // The sweep proves something only where the shop's own data came back.
        expect(answered.filter((o) => o.viewers.A!.ownMarker).length).toBeGreaterThan(100);
      }, 3_600_000);
    });

    describe.each(['single', 'saas'] as const)('APP_MODE=%s', (mode) => {
      it('the same tag picture key gives each shop its own picture', async () => {
        const query = new URLSearchParams(
          Object.entries({ ...SCOPE, ...TAG_PICTURE }).map(([k, v]): [string, string] => [
            k,
            String(v),
          ]),
        );
        for (const key of SHOP_KEYS) {
          const response = await call(mode, key, 'GET', `/stock/tag-image?${query}`);
          expect(response.statusCode, response.body).toBe(200);
          expect(createHash('sha256').update(response.rawPayload).digest('hex')).toBe(
            world.imageHash[key],
          );
        }
      });

      it('the backup of each shop holds its rows and nothing of the others', async () => {
        for (const key of SHOP_KEYS) {
          const response = await call(mode, key, 'GET', '/backup');
          expect(response.statusCode, response.body.slice(0, 300)).toBe(200);
          const text = responseText(response.rawPayload);
          expect(text).toContain(SHOPS[key].marker);
          expect(foreignTraces(text, key)).toEqual([]);
        }
      }, 300_000);

      it('the same voucher number opens each shop its own bill, in the screen and the print', async () => {
        for (const key of SHOP_KEYS) {
          const bill = await call(mode, key, 'GET', `/sales/00001?coBook=SL`);
          expect(bill.statusCode, bill.body).toBe(200);
          expect(foreignTraces(bill.body, key)).toEqual([]);
          // A voucher print renders in Chromium whatever renderer the app was given; its HTML is the same document.
          const print = await call(mode, key, 'GET', `/sales/00001/print?coBook=SL&format=html`);
          expect(print.statusCode, print.body.slice(0, 300)).toBe(200);
          expect(print.body).toContain(SHOPS[key].marker);
          expect(foreignTraces(print.body, key)).toEqual([]);
        }
      });

      it('a burst of wrong sign-ins of one shop does not stop another shop signing in', async () => {
        const app = await buildApp({
          prisma: runtime,
          secret: SECRET,
          ...(mode === 'saas' ? { mode: 'saas' as const, allowTenantHeader: false } : {}),
        });
        try {
          const wrong = (shop: (typeof SHOPS)[ShopKey]) =>
            app.inject({
              method: 'POST',
              url: '/auth/login',
              headers: mode === 'single' ? { 'x-tenant-id': shop.tenantId } : {},
              payload: {
                loginName: shop.login,
                password: 'not-the-password',
                ...(mode === 'single' ? { coCode: '01' } : {}),
              },
            });
          const statuses: number[] = [];
          for (let i = 0; i < 12; i += 1) statuses.push((await wrong(SHOPS.A)).statusCode);
          expect(statuses.at(-1)).toBe(429);
          // Per address, shop and name by design (loginRateLimitKey): B, from the same address, is not held.
          await expect(signInAs(app, SHOPS.B, mode)).resolves.toContain('access=');
        } finally {
          await app.close();
        }
      });

      it('the session of one shop names its own shop only (/me, companies, users)', async () => {
        const keys = new Set<string>();
        for (const key of SHOP_KEYS) {
          const me = await call(mode, key, 'GET', '/me');
          expect(me.statusCode).toBe(200);
          keys.add(me.json().tenantKey);
          for (const url of ['/context/companies', '/admin/users'])
            expect(foreignTraces((await call(mode, key, 'GET', url)).body, key)).toEqual([]);
        }
        expect(keys.size).toBe(3);
      });
    });

    it('saas: the header names no shop, a session keeps its own shop whatever the request says', async () => {
      const response = await apps.saas.inject({
        method: 'GET',
        url: '/masters/accounts?coCode=01',
        headers: { cookie: cookies.saas.A, 'x-tenant-id': SHOPS.B.tenantId },
      });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.body).toContain(SHOPS.A.marker);
      expect(foreignTraces(response.body, 'A')).toEqual([]);
    });

    it('saas: a route of a higher edition is refused to a Lite shop', async () => {
      const pro = registeredRoutes(apps.saas).find((r) => {
        const policy = routePolicyFor(r.method, r.path);
        return (
          r.method === 'GET' &&
          !r.path.includes(':') &&
          policy?.kind === 'form' &&
          typeof policy.form === 'string' &&
          !policy.form.startsWith('@') &&
          formAvailability(policy.form, { code: 'L', beta: false }) === 'unavailable'
        );
      });
      expect(pro, 'a GET route of a form above Lite').toBeDefined();
      report.proRoute = pro!.key;
      const response = await call('saas', 'A', 'GET', `${pro!.path}?${new URLSearchParams(SCOPE)}`);
      expect(response.statusCode, response.body).toBe(403);
      expect(response.json().error).toBe('edition-unavailable');
    });

    // S1 part 2a (#782): these run once it is merged; until then they are skipped, never passed.
    it.skipIf(!PART_2A || !LITE_MENU_FORMS)(
      'saas, after #782: a route outside the Lite menus is refused to a Lite shop [skipped until #782 merges]',
      async () => {
        const outside = registeredRoutes(apps.saas).find((r) => {
          const policy = routePolicyFor(r.method, r.path);
          return (
            r.method === 'GET' &&
            !r.path.includes(':') &&
            policy?.kind === 'form' &&
            typeof policy.form === 'string' &&
            !policy.form.startsWith('@') &&
            formAvailability(policy.form, { code: 'L', beta: false }) !== 'unavailable' &&
            !LITE_MENU_FORMS!.has(policy.form)
          );
        });
        expect(outside, 'a GET route of a Lite form outside the menus').toBeDefined();
        const response = await call(
          'saas',
          'A',
          'GET',
          `${outside!.path}?${new URLSearchParams(SCOPE)}`,
        );
        expect(response.statusCode, response.body).toBe(403);
        for (const url of ['/ops/metrics', '/ops/invariants', '/audit'])
          expect((await call('saas', 'A', 'GET', url)).statusCode, url).toBe(403);
      },
    );

    it.skipIf(!PART_2A)(
      'saas, after #782: a read_only shop reads, prints, exports and backs up, and saves nothing [skipped until #782 merges]',
      async () => {
        await owner.$executeRawUnsafe(
          `UPDATE platform.shop SET status='read_only' WHERE tenant_id=$1`,
          SHOPS.C.tenantId,
        );
        try {
          const party = {
            ...SCOPE,
            code: 'S3RO1',
            name: 'S3C-READ-ONLY',
            group: '20',
            gstType: 'L',
          };
          const refused = await call('saas', 'C', 'POST', '/masters/party-master', party);
          expect(refused.statusCode, refused.body).toBe(403);
          expect(refused.json().error).toBe('shop-read-only');
          for (const url of [
            `/sales/00001?coBook=SL`,
            `/reports/sales-register/export.csv?${new URLSearchParams({ ...SCOPE, fromDate: '2025-04-01', toDate: '2026-03-31' })}`,
            '/backup',
          ]) {
            const answer = await call('saas', 'C', 'GET', url);
            expect(answer.statusCode, `${url}: ${answer.body.slice(0, 200)}`).toBe(200);
          }
          // Another shop is not touched by C's state: its write reaches validation, not the shop's refusal.
          const other = await call('saas', 'A', 'POST', '/masters/party-master', { ...SCOPE });
          expect(other.json().error).not.toBe('shop-read-only');
        } finally {
          await owner.$executeRawUnsafe(
            `UPDATE platform.shop SET status='active' WHERE tenant_id=$1`,
            SHOPS.C.tenantId,
          );
        }
      },
    );
  },
);
