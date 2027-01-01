import { createHash, randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import { hashPassword } from '../../src/modules/auth/password.js';
import { routePolicyFor } from '../../src/modules/rbac/routePolicy.js';
import type { PdfRenderer } from '../../src/modules/reports/render.js';
import { openShop, type Shop } from './wholeDay.js';
import { DayBooks } from './wholeDayBooks.js';
import { addParties, PERIOD1, retailDay, YEAR } from './wholeDayRetail.js';

/**
 * Phase B, S3: three shops in one database, each with the same retail day under its own marker, so that a response
 * given to one shop can be searched, byte for byte, for the other two.
 *
 * Shop A is entered through the real routes (the retail day of wholeDayRetail.ts); B and C are copies of every one of
 * its rows under their own tenant. Then every name, narration, remark and address column of each shop is prefixed
 * with its marker (`S3A-`, `S3B-`, `S3C-`). Voucher numbers, tag numbers and codes stay the same in all three on
 * purpose: `/sales/00001` exists in every shop, and only the marker says whose bill came back.
 */
export { YEAR };
export const PASSWORD = 'Isolation-Shop!2027';
export type ShopKey = 'A' | 'B' | 'C';
export interface IsolationShop {
  key: ShopKey;
  tenantId: string;
  marker: string;
  login: string;
  shopName: string;
}
export const SHOPS: Record<ShopKey, IsolationShop> = {
  A: {
    key: 'A',
    tenantId: 's3-shop-a',
    marker: 'S3A-',
    login: 's3a-owner',
    shopName: 'S3A Jewels',
  },
  B: {
    key: 'B',
    tenantId: 's3-shop-b',
    marker: 'S3B-',
    login: 's3b-owner',
    shopName: 'S3B Jewels',
  },
  C: {
    key: 'C',
    tenantId: 's3-shop-c',
    marker: 'S3C-',
    login: 's3c-owner',
    shopName: 'S3C Jewels',
  },
};
export const SHOP_KEYS: ShopKey[] = ['A', 'B', 'C'];
export const TENANTS = SHOP_KEYS.map((key) => SHOPS[key].tenantId);
export const others = (key: ShopKey): IsolationShop[] =>
  SHOP_KEYS.filter((k) => k !== key).map((k) => SHOPS[k]);

/** Columns that carry words a person typed or a name, never a key: each shop's marker goes in front of them. */
const WORD_COLUMN =
  /(NAME|_NM$|NARR|REMARK|RMK|^ADD\d?$|ADDRESS|ADD_?\d|CITY|DESC|NOTE|MEMO|DETAIL|HEAD|TITLE|PERSON|AREA)/i;
const NEVER_MARKED = new Set(['LOGIN_NAME', 'tenant_id', 'MAIN_USER', 'USER_NAME', 'TABLE_NAME']);
/**
 * Names the program reads as settings, not words: the table a book writes to, its serial and menu, a column of the grid
 * settings, a button, a font, a session's login. Marking them broke the writes (S3 writes: "unsafe BOOK_TBL_NAME").
 */
const SETTING_COLUMN =
  /(TBL_NAME|SR_NAME|MENU_NAME|^COL_(NEW_)?NAME|BTN_NAME|FONT_NAME|^login_name)$/;

export interface IsolationWorld {
  seeded: Shop;
  /** Text columns given a marker, as `TABLE.COLUMN`, for the report. */
  markedColumns: string[];
  /** The sha256 of each shop's tag picture, for the image routes. */
  imageHash: Record<ShopKey, string>;
  close: () => Promise<void>;
}

type Owner = Shop['owner'];
const tenantTableList = async (owner: Owner): Promise<string[]> =>
  (
    await owner.$queryRawUnsafe<Array<{ t: string }>>(
      `SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables x
          ON x.table_name=c.table_name AND x.table_schema='public' AND x.table_type='BASE TABLE'
        WHERE c.table_schema='public' AND c.column_name='tenant_id' ORDER BY 1`,
    )
  ).map((row) => row.t);

/** Removes every row of the three shops, their platform rows included. */
export async function wipeIsolationShops(owner: Owner): Promise<void> {
  const tables = await tenantTableList(owner);
  await owner.$transaction([
    // Backup and repair records are append-only; a test's own clean-up is the one caller entitled to opt in.
    owner.$executeRawUnsafe(`SELECT set_config('app.allow_repair_purge','on',true)`),
    // A run still `previewed` cannot be deleted even so (the immutability trigger returns NEW, which is NULL in a
    // DELETE); it is ended first, or the next seed would copy A's old Data Refresh runs into B and C.
    owner.$executeRawUnsafe(
      `UPDATE "data_repair_run" SET state='failed'
        WHERE tenant_id = ANY($1::text[]) AND state NOT IN ('applied','failed','undone')`,
      TENANTS,
    ),
    ...tables.map((t) =>
      owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id = ANY($1::text[])`, TENANTS),
    ),
    owner.$executeRawUnsafe(
      `DELETE FROM platform.login WHERE tenant_id = ANY($1::text[])`,
      TENANTS,
    ),
    owner.$executeRawUnsafe(`DELETE FROM platform.shop WHERE tenant_id = ANY($1::text[])`, TENANTS),
  ]);
}

async function copyShop(shop: Shop, tables: string[], to: string): Promise<void> {
  const owner = shop.owner;
  for (const table of tables) {
    // The history of A's own Data Refresh and restores is no part of the day; B and C start without any.
    if (table === 'data_repair_run' || table === 'company_reset_archive') continue;
    const rows = await owner.$queryRawUnsafe<Array<{ j: string }>>(
      `SELECT (to_jsonb(x) || jsonb_build_object('tenant_id',$2::text))::text AS j FROM "${table}" x WHERE tenant_id=$1`,
      SHOPS.A.tenantId,
      to,
    );
    if (!rows.length) continue;
    const columns = (
      await owner.$queryRawUnsafe<Array<{ c: string }>>(
        `SELECT column_name AS c FROM information_schema.columns
          WHERE table_schema='public' AND table_name=$1 AND column_name NOT IN ('row_id','id')
            AND is_generated='NEVER' AND identity_generation IS NULL`,
        table,
      )
    )
      .map((c) => `"${c.c}"`)
      .join(',');
    await owner.$executeRawUnsafe(
      `INSERT INTO "${table}"(${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::"${table}",$1::jsonb)`,
      `[${rows.map((r) => r.j).join(',')}]`,
    );
  }
}

/** Prefixes every word column of the shop with its marker; gives the columns it changed. */
async function markShop(shop: Shop, tables: string[], target: IsolationShop): Promise<string[]> {
  const owner = shop.owner;
  const columns = await owner.$queryRawUnsafe<Array<{ t: string; c: string; len: number | null }>>(
    `SELECT c.table_name AS t, c.column_name AS c, c.character_maximum_length AS len
       FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.table_name = ANY($1::text[])
        AND c.data_type IN ('character varying','text','character')
        AND coalesce(c.character_maximum_length, 999) >= 8
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum = ANY(i.indkey)
           WHERE i.indrelid = format('%I.%I', c.table_schema, c.table_name)::regclass
             AND i.indisunique AND a.attname = c.column_name)`,
    tables,
  );
  const marked: string[] = [];
  for (const { t, c, len } of columns) {
    if (!WORD_COLUMN.test(c) || NEVER_MARKED.has(c) || SETTING_COLUMN.test(c)) continue;
    const value = len ? `left($2 || "${c}", ${len})` : `$2 || "${c}"`;
    const changed = await owner.$executeRawUnsafe(
      `UPDATE "${t}" SET "${c}" = ${value} WHERE tenant_id=$1 AND coalesce(btrim("${c}"),'') <> ''`,
      target.tenantId,
      target.marker,
    );
    if (changed) marked.push(`${t}.${c}`);
  }
  return marked;
}

/** A small PNG of one colour, a different one per shop. */
export async function pictureOf(key: ShopKey): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  const colour = {
    A: { r: 200, g: 10, b: 10 },
    B: { r: 10, g: 200, b: 10 },
    C: { r: 10, g: 10, b: 200 },
  }[key];
  return sharp({ create: { width: 8, height: 8, channels: 3, background: colour } })
    .png()
    .toBuffer();
}
export const TAG_PICTURE = { entityType: 'TAG', entityKey: 'S3-TAG', instance: 1, imageType: 'T' };

/**
 * Enters the three shops: the retail day once (shop A), copied to B and C, each marked; then the shops of the service
 * (platform.shop) and one owner login per shop, whose name is unique over all shops (the saas sign-in finds the shop by it).
 */
export async function seedIsolationShops(): Promise<IsolationWorld> {
  const cleaner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  await wipeIsolationShops(cleaner);
  await cleaner.$disconnect();
  const seeded = await openShop(SHOPS.A.tenantId, '2026-03-30T06:00:00Z');
  await seeded.openYear(YEAR);
  await addParties(seeded);
  const books = new DayBooks(seeded, PERIOD1);
  for (const step of retailDay(seeded, books)) await step.run();
  const tables = await tenantTableList(seeded.owner);
  await copyShop(seeded, tables, SHOPS.B.tenantId);
  await copyShop(seeded, tables, SHOPS.C.tenantId);
  const markedColumns = new Set<string>();
  for (const key of SHOP_KEYS)
    for (const column of await markShop(seeded, tables, SHOPS[key])) markedColumns.add(column);
  // The shops of the service; the copied `dayshop` of B and C is renamed there, as a clash of names is.
  await seeded.owner.$transaction([
    seeded.owner.$executeRawUnsafe(`SELECT set_config('app.login_clash','rename',true)`),
    seeded.owner.$executeRawUnsafe(
      `INSERT INTO platform.shop(tenant_id,shop_name,status,plan) VALUES ($1,$2,'active','lite'),($3,$4,'active','lite'),($5,$6,'active','lite')`,
      SHOPS.A.tenantId,
      SHOPS.A.shopName,
      SHOPS.B.tenantId,
      SHOPS.B.shopName,
      SHOPS.C.tenantId,
      SHOPS.C.shopName,
    ),
  ]);
  const hash = await hashPassword(PASSWORD);
  for (const key of SHOP_KEYS)
    await seeded.owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      SHOPS[key].tenantId,
      SHOPS[key].login,
      hash,
    );
  const imageHash = {} as Record<ShopKey, string>;
  for (const key of SHOP_KEYS)
    imageHash[key] = createHash('sha256')
      .update(await pictureOf(key))
      .digest('hex');
  return {
    seeded,
    markedColumns: [...markedColumns].sort(),
    imageHash,
    close: async () => {
      await wipeIsolationShops(seeded.owner);
      await seeded.close();
    },
  };
}

/** Each shop saves its own picture under the same tag key, through the route. */
export async function uploadPictures(app: FastifyInstance, cookies: Record<ShopKey, string>) {
  const scope = { coCode: '01', lcCode: '01', coYear: YEAR };
  for (const key of SHOP_KEYS) {
    const query = new URLSearchParams(
      Object.entries({ ...scope, ...TAG_PICTURE }).map(([k, v]): [string, string] => [
        k,
        String(v),
      ]),
    );
    const state = await app.inject({
      url: `/stock/tag-image/state?${query}`,
      headers: { cookie: cookies[key] },
    });
    expect(state.statusCode, state.body).toBe(200);
    const saved = await app.inject({
      method: 'POST',
      url: '/stock/tag-image',
      headers: { cookie: cookies[key] },
      payload: {
        ...scope,
        ...TAG_PICTURE,
        data: (await pictureOf(key)).toString('base64'),
        mimeType: 'image/png',
        version: state.json().version ?? null,
      },
    });
    expect(saved.statusCode, saved.body).toBe(200);
  }
}

export type Mode = 'single' | 'saas';

/**
 * Signs the shop's owner in. `single` (APP_MODE=single, today's deployments): the shop comes from the trusted gateway's
 * `x-tenant-id` and the company code. `saas` (S1, #776): the username alone finds the shop; nothing in the request may
 * name it, so no header is sent. `year` is the year the session opens (the seeded one unless given).
 */
export async function signInAs(
  app: FastifyInstance,
  shop: IsolationShop,
  mode: Mode,
  year = YEAR,
): Promise<string> {
  const response =
    mode === 'saas'
      ? await app.inject({
          method: 'POST',
          url: '/auth/login',
          payload: { loginName: shop.login, password: PASSWORD },
        })
      : await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': shop.tenantId },
          payload: {
            coCode: '01',
            lcCode: '01',
            coYear: year,
            loginName: shop.login,
            password: PASSWORD,
          },
        });
  expect(response.statusCode, `${mode} sign-in of ${shop.login}: ${response.body}`).toBe(200);
  const cookie = [response.headers['set-cookie'] ?? []]
    .flat()
    .map((part) => String(part).split(';', 1)[0])
    .join('; ');
  const signed = response.json() as {
    scope?: Record<string, string>;
    context?: Record<string, string>;
  };
  if (mode === 'saas' && (signed.scope?.coYear !== year || signed.scope?.lcCode !== '01')) {
    // The saas sign-in opens what was used last; the sweep wants the seeded company, location and year.
    const context = signed.context ?? {};
    const chosen = await app.inject({
      method: 'POST',
      url: '/context/select',
      headers: {
        cookie,
        'x-session-context-id': String(context.sessionId),
        'x-session-context-epoch': String(context.contextEpoch),
      },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: year,
        expectedContextEpoch: context.contextEpoch,
        selectionId: randomUUID(),
      },
    });
    expect(chosen.statusCode, `context of ${shop.login}: ${chosen.body}`).toBe(200);
    const jar = new Map(cookie.split('; ').map((part) => [part.split('=', 1)[0]!, part]));
    for (const part of [chosen.headers['set-cookie'] ?? []].flat()) {
      const pair = String(part).split(';', 1)[0]!;
      jar.set(pair.split('=', 1)[0]!, pair);
    }
    return [...jar.values()].join('; ');
  }
  return cookie;
}

/** The PDF renderer of the tests: the document's own HTML inside the bytes, so a print is searched like a page. */
export class TextPdfRenderer implements PdfRenderer {
  async render(html: string): Promise<Buffer> {
    return Buffer.from(`%PDF-1.4\n%s3-text-renderer\n${html}\n%%EOF`, 'utf8');
  }
}

/** Every route the app has registered, read from the running app (its router), not from the source. */
export interface RegisteredRoute {
  method: string;
  path: string;
  key: string;
  action?: string;
}
export function registeredRoutes(app: FastifyInstance): RegisteredRoute[] {
  const tree = app.printRoutes({ commonPrefix: false });
  const routes: RegisteredRoute[] = [];
  const parents: string[] = [];
  for (const line of tree.split('\n')) {
    const m = /^((?:│ {3}| {4})*)(?:├── |└── )(.*?)(?: \(([A-Z, ]+)\))?$/.exec(line);
    if (!m) continue;
    const depth = m[1]!.length / 4;
    parents.length = depth;
    parents[depth] = m[2]!;
    const path = parents.join('');
    for (const method of (m[3] ?? '').split(', ').filter((name) => name && name !== 'HEAD')) {
      const policy = routePolicyFor(method, path);
      routes.push({ method, path, key: `${method} ${path}`, action: policy?.action });
    }
  }
  return routes;
}

/** The text of a response, whatever it is: a page, JSON, CSV, a sheet (unzipped), a backup (gunzipped), a print. */
export function responseText(body: Buffer): string {
  if (body.length >= 4 && body[0] === 0x50 && body[1] === 0x4b && body[2] === 3 && body[3] === 4) {
    try {
      return Object.values(unzipSync(new Uint8Array(body)))
        .map((part) => strFromU8(part))
        .join('\n');
    } catch {
      return body.toString('latin1');
    }
  }
  if (body.length >= 2 && body[0] === 0x1f && body[1] === 0x8b) {
    try {
      return gunzipSync(body).toString('utf8');
    } catch {
      return body.toString('latin1');
    }
  }
  return body.toString('utf8');
}

/** What of another shop a text holds: its marker, its tenant id or its owner's name (any case). */
export function foreignTraces(text: string, viewer: ShopKey): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const other of others(viewer))
    for (const needle of [other.marker, other.tenantId, other.login])
      if (lower.includes(needle.toLowerCase())) found.push(needle);
  return found;
}
