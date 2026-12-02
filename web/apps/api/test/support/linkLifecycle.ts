import { diffTenant, type TenantDiff, type TenantSnapshot } from './tenantSnapshot.js';

/**
 * Helpers of the WP-T4F source-reference write-set tests (Tour Sale and Rate Cut): what a rewrite legitimately renews
 * is the surrogate `row_id`, so snapshots are compared without it, and a diff is read as the set of tables it touched.
 */

interface RawClient {
  $queryRawUnsafe: (sql: string, ...params: unknown[]) => Promise<unknown>;
  $executeRawUnsafe: (sql: string, ...params: unknown[]) => Promise<unknown>;
}

const dropRowId = (key: string, value: unknown): unknown => (key === 'row_id' ? undefined : value);

/** A snapshot without the surrogate row ids, rows sorted, so a rewrite of equal rows compares equal. */
export function withoutRowIds(snapshot: TenantSnapshot): TenantSnapshot {
  const out: TenantSnapshot = new Map();
  for (const [table, rows] of snapshot)
    out.set(table, rows.map((row) => JSON.stringify(JSON.parse(row), dropRowId)).sort());
  return out;
}

/** What changed between two snapshots (row ids aside): the diff and the tables it touched, sorted. */
export function changes(
  before: TenantSnapshot,
  after: TenantSnapshot,
): { diff: TenantDiff; tables: string[] } {
  const diff = diffTenant(withoutRowIds(before), withoutRowIds(after));
  return {
    diff,
    tables: [...new Set([...Object.keys(diff.added), ...Object.keys(diff.removed)])].sort(),
  };
}

/** The columns whose value differs between the two images of one row (the rewrite of a row, not an insert). */
export const changedColumns = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] =>
  Object.keys({ ...before, ...after })
    .filter((column) => JSON.stringify(before[column]) !== JSON.stringify(after[column]))
    .sort();

/** The columns of a table other than the surrogate row id. */
async function columnsOf(client: RawClient, table: string): Promise<string[]> {
  const rows = (await client.$queryRawUnsafe(
    `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id'
      ORDER BY ordinal_position`,
    table,
  )) as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

/**
 * Copy the rows of `table` matching `where` with some columns replaced: a same-number sentinel in another company,
 * location, year or tenant. `where` binds from $1 (the tenant) on; `override` values bind after it.
 */
export async function cloneRows(
  owner: RawClient,
  table: string,
  where: string,
  params: unknown[],
  override: Record<string, unknown>,
): Promise<void> {
  const columns = await columnsOf(owner, table);
  const names = Object.keys(override);
  const select = columns
    .map((column) => {
      const at = names.indexOf(column);
      return at < 0 ? `"${column}"` : `$${params.length + at + 1}`;
    })
    .join(',');
  await owner.$executeRawUnsafe(
    `INSERT INTO "${table}"(${columns.map((c) => `"${c}"`).join(',')})
     SELECT ${select} FROM "${table}" WHERE ${where}`,
    ...params,
    ...names.map((name) => override[name]),
  );
}
