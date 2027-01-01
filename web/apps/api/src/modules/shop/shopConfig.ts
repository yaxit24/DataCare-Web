import {
  OWN_FIELDS_MOST,
  shopConfigProblem,
  type ShopConfigKind,
  type ShopConfigValues,
} from '@datacare/core';
import type { Tx } from '../shared/txBudget.js';

/**
 * S9a: what a shop has its own way. The only module that reads or writes `shop_config`; code elsewhere asks for a kind and
 * never for a shop. A company without rows gets an empty map, which means the standard program.
 */
export interface ShopConfigScope {
  tenantId: string;
  coCode: string;
}
export interface ShopConfigEntry<K extends ShopConfigKind = ShopConfigKind> {
  value: ShopConfigValues[K];
  version: number;
}

export class ShopConfigError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'ShopConfigError';
  }
}

const CHANGED = 'Somebody changed this setting in the meantime. Open it again.';

/** All rows of one kind, by key. A row this program cannot read (from a newer one) is left out: the standard holds there. */
export async function shopConfigTx<K extends ShopConfigKind>(
  tx: Tx,
  { tenantId, coCode }: ShopConfigScope,
  kind: K,
): Promise<Map<string, ShopConfigEntry<K>>> {
  const rows = await tx.$queryRawUnsafe<Array<{ key: string; value: unknown; version: number }>>(
    `SELECT "key","value","version" FROM "shop_config"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "kind"=$3 ORDER BY "key"`,
    tenantId,
    coCode,
    kind,
  );
  return new Map(
    rows
      .filter((row) => !shopConfigProblem(kind, row.key, row.value))
      .map((row) => [row.key, { value: row.value as ShopConfigValues[K], version: row.version }]),
  );
}

/** The keys a kind ever had in this company, those that were taken away included. */
export async function shopConfigKeysEverTx(
  tx: Tx,
  { tenantId, coCode }: ShopConfigScope,
  kind: ShopConfigKind,
): Promise<Set<string>> {
  const rows = await tx.$queryRawUnsafe<Array<{ key: string }>>(
    `SELECT DISTINCT "key" FROM "shop_config_log" WHERE tenant_id=$1 AND "co_code"=$2 AND "kind"=$3`,
    tenantId,
    coCode,
    kind,
  );
  return new Set(rows.map((row) => row.key));
}

interface Change {
  kind: string;
  key: string;
  /** Null takes the row away: the standard holds again. */
  value: unknown;
  /** The version the screen showed; 0 for a setting that was not there. */
  expectedVersion: number;
  operator: string;
}

/** Saves one setting and its line in the history. Answers the new version. */
export async function saveShopConfigTx(
  tx: Tx,
  { tenantId, coCode }: ShopConfigScope,
  { kind, key, value, expectedVersion, operator }: Change,
): Promise<number> {
  const problem = value === null ? null : shopConfigProblem(kind, key, value);
  if (problem) throw new ShopConfigError(problem);
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,
    `shop-config:${tenantId}:${coCode}`,
  );
  const [row] = await tx.$queryRawUnsafe<Array<{ value: unknown; version: number }>>(
    `SELECT "value","version" FROM "shop_config" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "kind"=$3 AND "key"=$4`,
    tenantId,
    coCode,
    kind,
    key,
  );
  if ((row?.version ?? 0) !== expectedVersion) throw new ShopConfigError(CHANGED, 409);
  if (!row && value === null) return 0;
  if (!row && kind === 'own-field') {
    const [{ n }] = await tx.$queryRawUnsafe<[{ n: number }]>(
      `SELECT count(*)::int AS n FROM "shop_config"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "kind"='own-field' AND split_part("key",'/',1)=split_part($3,'/',1)`,
      tenantId,
      coCode,
      key,
    );
    if (n >= OWN_FIELDS_MOST)
      throw new ShopConfigError(`There can be at most ${OWN_FIELDS_MOST} own fields here.`);
  }
  // A setting that was taken away goes on counting from its history, so a version never comes twice.
  const [{ version }] = await tx.$queryRawUnsafe<[{ version: number }]>(
    `SELECT greatest($5::int,coalesce(max("version"),0))+1 AS version FROM "shop_config_log"
      WHERE tenant_id=$1 AND "co_code"=$2 AND "kind"=$3 AND "key"=$4`,
    tenantId,
    coCode,
    kind,
    key,
    row?.version ?? 0,
  );
  if (value === null)
    await tx.$executeRawUnsafe(
      `DELETE FROM "shop_config" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "kind"=$3 AND "key"=$4`,
      tenantId,
      coCode,
      kind,
      key,
    );
  else
    await tx.$executeRawUnsafe(
      `INSERT INTO "shop_config"(tenant_id,"CO_CODE","kind","key","value","version") VALUES ($1,$2,$3,$4,$5::jsonb,$6::int)
       ON CONFLICT (tenant_id,"CO_CODE","kind","key") DO UPDATE SET "value"=excluded."value","version"=excluded."version"`,
      tenantId,
      coCode,
      kind,
      key,
      JSON.stringify(value),
      version,
    );
  await tx.$executeRawUnsafe(
    `INSERT INTO "shop_config_log"(tenant_id,"co_code","kind","key","version","before","after","changed_by")
     VALUES ($1,$2,$3,$4,$5::int,$6::jsonb,$7::jsonb,$8)`,
    tenantId,
    coCode,
    kind,
    key,
    version,
    row ? JSON.stringify(row.value) : null,
    value === null ? null : JSON.stringify(value),
    operator.slice(0, 15),
  );
  return version;
}

export interface ShopConfigChange {
  id: string;
  kind: string;
  key: string;
  version: number;
  before: unknown;
  after: unknown;
  changedBy: string;
  changedAt: Date;
}

/** The last changes of a company, the newest first. */
export const shopConfigHistoryTx = (tx: Tx, { tenantId, coCode }: ShopConfigScope, most = 100) =>
  tx.$queryRawUnsafe<ShopConfigChange[]>(
    `SELECT "row_id"::text AS id,"kind","key","version","before","after","changed_by" AS "changedBy","changed_at" AS "changedAt"
       FROM "shop_config_log" WHERE tenant_id=$1 AND "co_code"=$2 ORDER BY "row_id" DESC LIMIT $3::int`,
    tenantId,
    coCode,
    most,
  );

/** Puts back what a change replaced, as a change of its own. Only the last change of a setting can be taken back. */
export async function undoShopConfigTx(
  tx: Tx,
  scope: ShopConfigScope,
  id: string,
  operator: string,
): Promise<number> {
  const [change] = await tx.$queryRawUnsafe<ShopConfigChange[]>(
    `SELECT "kind","key","version","before","after" FROM "shop_config_log"
      WHERE tenant_id=$1 AND "co_code"=$2 AND "row_id"=$3::bigint`,
    scope.tenantId,
    scope.coCode,
    id,
  );
  if (!change) throw new ShopConfigError('This change is not there any more.', 404);
  return saveShopConfigTx(tx, scope, {
    kind: change.kind,
    key: change.key,
    value: change.before,
    expectedVersion: change.after === null ? 0 : change.version,
    operator,
  });
}
