import { randomInt } from 'node:crypto';
import type { PrismaClient } from '@datacare/db';
import { hashPassword } from '../auth/password.js';
import type { ShopDetail, ShopRow } from './pages.js';

export const SHOPS_A_PAGE = 50;

const COLUMNS = `s.tenant_id AS "tenantId",s.shop_name AS "shopName",s.status,s.created_at AS "createdAt"`;
type Found = Pick<ShopRow, 'tenantId' | 'shopName' | 'status' | 'createdAt'>;

async function withUse(db: PrismaClient, shops: Found[]): Promise<ShopRow[]> {
  const use = await db.$queryRawUnsafe<Array<Omit<ShopRow, keyof Found> & { tenantId: string }>>(
    `SELECT tenant_id AS "tenantId",companies,users,last_used_at AS "lastUsedAt",days_used AS "daysUsed"
       FROM platform.shop_use($1::text[])`,
    shops.map((shop) => shop.tenantId),
  );
  const of = new Map(use.map((row) => [row.tenantId, row]));
  return shops.map((shop) => ({ ...shop, ...of.get(shop.tenantId)! }));
}

/** The shops, the newest first, by a part of their name, a user name, a mobile number or an e-mail address. */
export async function listShops(
  db: PrismaClient,
  search: string,
  page: number,
): Promise<{ shops: ShopRow[]; more: boolean; total: number }> {
  const like = `%${search
    .trim()
    .toLowerCase()
    .replace(/[\\%_]/g, '\\$&')}%`;
  const where = `lower(s.shop_name) LIKE $1
      OR EXISTS (SELECT 1 FROM platform.login l WHERE l.tenant_id=s.tenant_id AND l.login LIKE $1)
      OR EXISTS (SELECT 1 FROM platform.contact c WHERE c.tenant_id=s.tenant_id AND lower(c.value) LIKE $1)`;
  const [{ total }] = await db.$queryRawUnsafe<[{ total: number }]>(
    `SELECT count(*)::int AS total FROM platform.shop s WHERE ${where}`,
    like,
  );
  const found = await db.$queryRawUnsafe<Found[]>(
    `SELECT ${COLUMNS} FROM platform.shop s WHERE ${where}
      ORDER BY s.created_at DESC,s.tenant_id LIMIT $2::int OFFSET $3::int`,
    like,
    SHOPS_A_PAGE,
    (page - 1) * SHOPS_A_PAGE,
  );
  return { shops: await withUse(db, found), more: page * SHOPS_A_PAGE < total, total };
}

export async function shopDetail(db: PrismaClient, tenantId: string): Promise<ShopDetail | null> {
  const found = await db.$queryRawUnsafe<Found[]>(
    `SELECT ${COLUMNS} FROM platform.shop s WHERE s.tenant_id=$1`,
    tenantId,
  );
  if (!found.length) return null;
  const [shop] = await withUse(db, found);
  return {
    shop: shop!,
    contacts: await db.$queryRawUnsafe(
      `SELECT kind,value FROM platform.contact WHERE tenant_id=$1 ORDER BY kind DESC`,
      tenantId,
    ),
    administrators: await db.$queryRawUnsafe(
      `SELECT login,companies,paused,must_change AS "mustChange" FROM platform.shop_administrators($1)`,
      tenantId,
    ),
    events: await db.$queryRawUnsafe(
      `SELECT at,actor,action,detail FROM platform.event WHERE tenant_id=$1 ORDER BY event_id DESC LIMIT 50`,
      tenantId,
    ),
  };
}

/** Sets a shop's state, when it still is the one the operator saw. Its users meet it at their next request. */
export async function setShopState(
  db: PrismaClient,
  change: {
    tenantId: string;
    seen: string;
    to: 'suspended' | 'active';
    actor: string;
    reason?: string;
  },
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const changed = await tx.$executeRawUnsafe(
      `UPDATE platform.shop SET status=$3 WHERE tenant_id=$1 AND status=$2 AND status<>$3`,
      change.tenantId,
      change.seen,
      change.to,
    );
    if (!changed) return false;
    await tx.$executeRawUnsafe(
      `INSERT INTO platform.event(tenant_id,actor,action,detail)
       VALUES ($1,$2,$3,jsonb_strip_nulls(jsonb_build_object('from',$4::text,'reason',$5::text)))`,
      change.tenantId,
      change.actor,
      change.to === 'active' ? 'shop-reopened' : 'shop-suspended',
      change.seen,
      change.reason ?? null,
    );
    return true;
  });
}

/** Letters and digits nobody mixes up when they are read out on the telephone: no i, l, o, 0 or 1. */
const READABLE = 'abcdefghjkmnpqrstuvwxyz23456789';
const readablePassword = (): string =>
  [0, 1, 2]
    .map(() => Array.from({ length: 5 }, () => READABLE[randomInt(READABLE.length)]).join(''))
    .join('-');

/** A new password for an administrator of the shop, or null when the shop has none of that name. */
export async function givePassword(
  db: PrismaClient,
  who: { tenantId: string; login: string; actor: string; reason: string },
): Promise<string | null> {
  const password = readablePassword();
  const [{ done }] = await db.$queryRawUnsafe<[{ done: boolean }]>(
    `SELECT platform.new_password($1,$2,$3,$4,$5) AS done`,
    who.tenantId,
    who.login,
    await hashPassword(password),
    who.actor,
    who.reason,
  );
  return done ? password : null;
}
