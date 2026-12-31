import { SHOP_GRIDS, SHOP_SETTINGS } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { getSettings, saveSettings, SettingsError } from './settings.js';
import { SETTING_CATALOG_BY_ID } from './settingsCatalog.js';

/** The Settings page of a Lite shop (O1): the ten settings and the grid columns of @datacare/core's shopSettings. */
type Scope = { tenantId: string; coCode: string };

const SETTING_IDS: ReadonlySet<string> = new Set(SHOP_SETTINGS.map((setting) => setting.id));
const nameKey = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toUpperCase();

interface ColumnRow {
  book: string;
  name: string;
  caption: string | null;
  shown: string | null;
}

export async function getShopSettings(prisma: any, scope: Scope) {
  const values = await getSettings(prisma, scope);
  const rows: ColumnRow[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT upper(btrim("BOOK_NAME")) AS book,upper(btrim("COL_NAME")) AS name,"COL_NEW_NAME" AS caption,"YES_NO" AS shown
         FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id`,
      scope.tenantId,
      scope.coCode,
    ),
  );
  return {
    settings: SHOP_SETTINGS.map(({ id, group, label }) => {
      const { type, options, editable } = SETTING_CATALOG_BY_ID[id]!;
      return { id, group, label, type, options, editable, value: values[id] ?? null };
    }),
    grids: SHOP_GRIDS.map(({ book, title, columns, hiddenWithoutRow }) => ({
      book,
      title,
      columns: columns.map((name) => {
        const saved = rows.filter((row) => row.book === book && row.name === nameKey(name));
        return {
          name,
          caption: saved[0]?.caption?.trim() || name,
          shown: saved.length
            ? saved.every((row) => row.shown?.trim().toUpperCase() !== 'N')
            : !hiddenWithoutRow?.includes(name),
        };
      }),
    })),
  };
}

export async function saveShopSettings(prisma: any, scope: Scope, patch: Record<string, unknown>) {
  const refused = Object.keys(patch ?? {}).filter((id) => !SETTING_IDS.has(id));
  if (refused.length)
    throw new SettingsError(
      'invalid settings',
      Object.fromEntries(refused.map((id) => [id, 'cannot be changed on this page'])),
    );
  return saveSettings(prisma, scope, patch);
}

/** Changes only COL_MAST.YES_NO. A column without a row gets one, with its own name and no repeat. */
export async function saveShopColumns(prisma: any, scope: Scope, source: unknown) {
  const changes = (Array.isArray(source) ? source : []).map((entry) => {
    const { book, name, shown } = (entry ?? {}) as Record<string, unknown>;
    const grid = SHOP_GRIDS.find((candidate) => candidate.book === book);
    if (!grid || typeof name !== 'string' || !grid.columns.includes(name))
      throw new SettingsError('This column cannot be shown or hidden.');
    if (typeof shown !== 'boolean') throw new SettingsError('Say whether the column is shown.');
    return { book: grid.book, name, flag: shown ? 'Y' : 'N' };
  });
  if (!changes.length) throw new SettingsError('no columns supplied');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    // Two saves at once would both miss an absent row and add it twice; COL_MAST has no unique key.
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      JSON.stringify(['shop-columns', scope.tenantId, scope.coCode]),
    );
    for (const { book, name, flag } of changes) {
      const updated: number = await tx.$executeRawUnsafe(
        `UPDATE "COL_MAST" SET "YES_NO"=$5 WHERE tenant_id=$1 AND "CO_CODE"=$2
           AND upper(btrim("BOOK_NAME"))=$3 AND upper(btrim("COL_NAME"))=$4`,
        scope.tenantId,
        scope.coCode,
        book,
        nameKey(name),
        flag,
      );
      if (!updated)
        await tx.$executeRawUnsafe(
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
           VALUES ($1,$2,$3,$4,'N',$5,$6)`,
          scope.tenantId,
          scope.coCode,
          book,
          name,
          name,
          flag,
        );
    }
    return { saved: true as const, changed: changes.length };
  });
}
