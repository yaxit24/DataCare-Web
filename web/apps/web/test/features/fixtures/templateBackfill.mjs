import { readFileSync } from 'node:fs';

/**
 * B233 / B234: run a template backfill migration's INSERT for the feature tenant only, as `prisma migrate deploy`
 * runs it for every tenant on an upgraded site. The statement is the migration file's own; the one change is a
 * tenant predicate on its company list (CO_MAST), so the run does not reach the other tenants of the shared feature
 * database. Returns the number of rows inserted.
 */
export async function runTemplateBackfill(ctx, migration) {
  const body = readFileSync(
    new URL(
      `../../../../../packages/db/prisma/migrations/${migration}/migration.sql`,
      import.meta.url,
    ),
    'utf8',
  )
    .split('\n')
    .filter((line) => !/^\s*--/.test(line))
    .join('\n');
  const start = body.indexOf('INSERT INTO');
  const statement = body.slice(start, body.indexOf(';', start));
  const scoped = statement.replace(
    'FROM "CO_MAST" WHERE ',
    'FROM "CO_MAST" WHERE tenant_id=$1 AND ',
  );
  if (scoped === statement) throw new Error(`${migration}: company list not found`);
  return Number(await ctx.owner.$executeRawUnsafe(scoped, ctx.tenantId));
}
