import { desktopColumns, parseDesktopDefault } from './desktopSchemaCapture.js';
import { diffTenant, snapshotTenant, type TenantDiff } from './tenantSnapshot.js';

/**
 * Complete write-set comparison for the master writers (testing.md section 3).
 *
 * `footprintOf` answers which voucher tables received rows and cannot see a master, which has no VCH_NO. A master writer
 * is compared with the whole-tenant snapshot instead: the rows an action adds and removes in every table of the tenant,
 * compared with the COMPLETE rows the desktop would leave. A row is complete when every column of the desktop table is
 * accounted for: the columns the form's DataRow names with the value the desktop source gives them, and every other column
 * with the table's default constraint from the real-database capture, or NULL when it has none. A column the web has and
 * the desktop table does not (`tenant_id`, `row_id`, an edition-specific column) must be named by the test.
 */
export type Row = Record<string, unknown>;

interface RawClient {
  $queryRawUnsafe: (sql: string, ...params: unknown[]) => Promise<unknown>;
}

/** The web's own columns on every table: `tenant_id` is checked, `row_id` is compared only when the wanted row names it. */
const WEB_COLUMNS = new Set(['tenant_id', 'row_id']);

/** A column whose value a test cannot know (a generated id, a timestamp): it must be there and not NULL. */
export const ANY = Symbol('any value');

/**
 * The `audit_log` row every mutating request of a signed-in user leaves, refused ones too (app.ts onResponse): the login,
 * the company, the method, the route pattern and the status.
 */
export const auditRow = (
  login: string,
  action: 'POST' | 'PUT' | 'DELETE',
  route: string,
  status: number,
  coCode = '01',
): Row => ({
  login_name: login,
  co_code: coCode,
  action,
  path: route,
  status,
  id: ANY,
  ts: ANY,
});

/** Every row of one table in the tenant, as the snapshot reads it (so it compares with a write-set diff). */
export async function rowsOf(owner: RawClient, tenantId: string, table: string): Promise<Row[]> {
  const snapshot = await snapshotTenant(owner, tenantId, [table]);
  return (snapshot.get(table) ?? []).map((row) => JSON.parse(row) as Row);
}

/** The rows `act` adds and removes in the tenant, per table. A changed row is one removed and one added. */
export async function writtenBy(
  owner: RawClient,
  tenantId: string,
  act: () => Promise<unknown>,
): Promise<TenantDiff> {
  const before = await snapshotTenant(owner, tenantId);
  await act();
  return diffTenant(before, await snapshotTenant(owner, tenantId));
}

/**
 * The complete row the desktop leaves in `table` when its form names `named`: those columns with those values, every other
 * column of the desktop table at its default or NULL. A column that is NOT NULL without a default must be named (the
 * desktop's insert would fail otherwise).
 */
export function desktopRow(table: string, named: Row): Row {
  const row: Row = { ...named };
  for (const column of desktopColumns(table)) {
    if (column.col in named) continue;
    const value = parseDesktopDefault(column.default);
    if (value !== undefined) row[column.col] = value;
    else if (column.nullable) row[column.col] = null;
    else
      throw new Error(
        `${table}.${column.col} is NOT NULL without a default, so the form must name it`,
      );
  }
  return row;
}

const same = (actual: unknown, wanted: unknown): boolean => {
  if (wanted === ANY) return actual !== undefined && actual !== null;
  if (wanted === null) return actual === null;
  // numeric columns come back as numbers or as decimal strings
  if (typeof wanted === 'number')
    return actual !== null && actual !== '' && Number(actual) === wanted;
  return actual === wanted;
};

/** What differs between a row the database holds and the row it should hold; empty when they match. */
export function rowMismatches(actual: Row, wanted: Row, tenantId: string): string[] {
  const problems: string[] = [];
  if (actual.tenant_id !== tenantId) problems.push(`tenant_id is ${String(actual.tenant_id)}`);
  for (const [column, value] of Object.entries(wanted)) {
    if (column !== 'custom' && !same(actual[column], value))
      problems.push(
        `${column} is ${JSON.stringify(actual[column])}, expected ${value === ANY ? 'a value' : JSON.stringify(value)}`,
      );
  }
  // S9a: the shop's own fields, none of which these masters fill.
  if ('custom' in actual && JSON.stringify(actual.custom) !== '{}')
    problems.push(`custom is ${JSON.stringify(actual.custom)}, expected {}`);
  for (const column of Object.keys(actual))
    if (!(column in wanted) && column !== 'custom' && !WEB_COLUMNS.has(column))
      problems.push(
        `${column} is ${JSON.stringify(actual[column])}, which no desktop column accounts for`,
      );
  return problems;
}

const sideOf = (
  label: 'added' | 'removed',
  tenantId: string,
  actual: Record<string, Row[]>,
  wanted: Record<string, Row[]>,
): string[] => {
  const problems: string[] = [];
  const tables = new Set([...Object.keys(actual), ...Object.keys(wanted)]);
  for (const table of [...tables].sort()) {
    const have = [...(actual[table] ?? [])];
    const need = wanted[table] ?? [];
    if (!(table in wanted)) {
      problems.push(
        `${label} ${have.length} row(s) in ${table}, which the write set does not name`,
      );
      continue;
    }
    if (have.length !== need.length) {
      problems.push(`${label} ${have.length} row(s) in ${table}, expected ${need.length}`);
      continue;
    }
    for (const row of need) {
      let best: string[] | null = null;
      let hit = -1;
      have.forEach((candidate, index) => {
        if (hit >= 0) return;
        const found = rowMismatches(candidate, row, tenantId);
        if (found.length === 0) hit = index;
        else if (!best || found.length < best.length) best = found;
      });
      if (hit >= 0) have.splice(hit, 1);
      else
        problems.push(`${label} ${table} row does not match: ${(best ?? ['no row']).join('; ')}`);
    }
  }
  return problems;
};

/**
 * Throws, listing every difference, unless the diff is exactly the wanted write set: the same tables on each side, the same
 * number of rows in each, every row complete and equal.
 */
export function expectWriteSet(
  diff: TenantDiff,
  tenantId: string,
  wanted: { added?: Record<string, Row[]>; removed?: Record<string, Row[]> },
): void {
  const problems = [
    ...sideOf('added', tenantId, diff.added as Record<string, Row[]>, wanted.added ?? {}),
    ...sideOf('removed', tenantId, diff.removed as Record<string, Row[]>, wanted.removed ?? {}),
  ];
  if (problems.length) throw new Error(`write set differs:\n  ${problems.join('\n  ')}`);
}

/**
 * The row as a writer that deletes and inserts leaves it (the desktop's save, MS_EMP.cs:1493-1511 and MS_ADD_MAST.cs): the
 * same columns, `changes` applied, and a new surrogate `row_id`, which no desktop column corresponds to and is left out.
 */
export function rewritten(row: Row, changes: Row = {}): Row {
  const { row_id: _rowId, ...columns } = row;
  void _rowId;
  return { ...columns, ...changes };
}

/** The columns in which two rows of one record differ, `row_id` and `tenant_id` aside. */
export function changedColumns(before: Row, after: Row): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((column) => !WEB_COLUMNS.has(column) && !same(after[column], before[column]))
    .sort();
}
