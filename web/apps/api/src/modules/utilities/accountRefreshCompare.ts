import { createHash } from 'node:crypto';
import type { RepairTableDiff } from './dataRepair.js';

/**
 * The comparison shared by the Data Refresh > Account checks (accountRefresh.ts and the per-party Party Opening check,
 * partyOpeningRefresh.ts): expected rows are normalised through the database's own casts and compared column by
 * column with the stored rows, keyed by the table's row key. Writes nothing.
 */

/**
 * Columns never compared. Row identity and timestamps cannot agree by construction; CLR_DATE is the bank clearing
 * mark the refresh carries over (MS_UPDATE.cs:2379-2396); the rest are audit columns a later utility owns. On replace
 * every one of them that a replaced row carried is copied onto the new row with the same key.
 */
export const IGNORED = new Set([
  'row_id',
  'tenant_id',
  'created_at',
  'updated_at',
  'CLR_DATE',
  'ADD_USER',
  'USER_UPDATE',
  'USER_DELETE',
  'OLD_VCH_NO',
  'NEW_VCH_NO',
]);

export type VoucherStatus = 'match' | 'differs' | 'missing' | 'orphan' | 'locked' | 'unverified';

export interface TableCheck {
  table: string;
  onlyStored: string[];
  onlyExpected: string[];
  changed: Array<{ key: string; col: string; stored: unknown; expected: unknown }>;
}

export interface VoucherCheck {
  coBook: string;
  vchNo: string;
  vchDate: string | null;
  status: VoucherStatus;
  reason?: string;
  tables: TableCheck[];
  /** Orphan postings: rows per table. */
  orphanRows?: Record<string, number>;
  /** What a repair would lose, e.g. a bank clearing mark on a leg the voucher no longer posts. */
  warnings?: string[];
  storedHash: string;
  expectedHash: string;
  version: string;
}

export interface AccountCheck {
  family: string;
  summary: Record<VoucherStatus, number> & { total: number };
  vouchers: VoucherCheck[];
  diffs: RepairTableDiff[];
  fingerprint: string;
}

export const sha = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const q = (id: string): string => '"' + id.replace(/[^A-Za-z0-9_]/g, '') + '"';

/** `format_type` per column, so expected values are cast exactly as an INSERT would store them. */
const columnTypes = new Map<string, Map<string, string>>();
export async function columnTypesTx(tx: any, table: string): Promise<Map<string, string>> {
  const cached = columnTypes.get(table);
  if (cached) return cached;
  const rows: Array<{ name: string; type: string }> = await tx.$queryRawUnsafe(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type
       FROM pg_attribute a WHERE a.attrelid=$1::regclass AND a.attnum>0 AND NOT a.attisdropped`,
    q(table),
  );
  const types = new Map(rows.map((row) => [row.name, row.type]));
  columnTypes.set(table, types);
  return types;
}

/**
 * Expected rows in the form the database would store them: every value goes through the same parameter path as the
 * writer's INSERT and is cast to its column type, then read back as jsonb. Writes nothing.
 */
export async function normalisedTx(
  tx: any,
  table: string,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  if (!rows.length) return [];
  const types = await columnTypesTx(tx, table);
  const params: unknown[] = [];
  const selects = rows.map((row) => {
    const cols = Object.keys(row).filter((col) => types.has(col));
    // jsonb_build_object takes at most 100 arguments, so a wide row is built in chunks.
    const chunks: string[] = [];
    for (let i = 0; i < cols.length; i += 40) {
      const parts = cols.slice(i, i + 40).map((col) => {
        params.push(row[col] ?? null);
        return `'${col}', $${params.length}::${types.get(col)}`;
      });
      chunks.push(`jsonb_build_object(${parts.join(',')})`);
    }
    return `SELECT ${chunks.length ? chunks.join(' || ') : `'{}'::jsonb`} AS r`;
  });
  const out: Array<{ r: Record<string, unknown> }> = await tx.$queryRawUnsafe(
    selects.join(' UNION ALL '),
    ...params,
  );
  return out.map((row) => row.r);
}

/** Rows keyed by their table key; a repeated key gets `#2`, `#3`, ... so no row hides behind another. */
function keyed(
  rows: Record<string, unknown>[],
  keyCol: string,
): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const base = String(row[keyCol] ?? '');
    let key = base;
    for (let n = 2; out.has(key); n++) key = `${base}#${n}`;
    out.set(key, row);
  }
  return out;
}

/**
 * Desktop text keeps the spaces typed around it (a narration or party name padded by the old CHAR columns) while the
 * web trims what it writes; a value that differs only in leading or trailing spaces is not a posting fault, so it is
 * no reason to rewrite the voucher (real desktop Cash/Bank replay, 28 Nov 2026).
 */
function sameValue(have: unknown, want: unknown): boolean {
  if (typeof have === 'string' && typeof want === 'string') return have.trim() === want.trim();
  return JSON.stringify(have) === JSON.stringify(want);
}

export function compareTable(
  table: string,
  keyCol: string,
  stored: Record<string, unknown>[],
  expected: Record<string, unknown>[],
): TableCheck {
  const s = keyed(stored, keyCol);
  const e = keyed(expected, keyCol);
  const check: TableCheck = { table, onlyStored: [], onlyExpected: [], changed: [] };
  for (const key of s.keys()) if (!e.has(key)) check.onlyStored.push(key);
  for (const [key, want] of e) {
    const have = s.get(key);
    if (!have) {
      check.onlyExpected.push(key);
      continue;
    }
    // Only the columns the writer sets are compared; the rest are the database's own defaults.
    for (const col of Object.keys(want)) {
      if (IGNORED.has(col)) continue;
      if (!sameValue(have[col] ?? null, want[col] ?? null))
        check.changed.push({ key, col, stored: have[col] ?? null, expected: want[col] ?? null });
    }
  }
  return check;
}

export const differs = (t: TableCheck) =>
  t.onlyStored.length + t.onlyExpected.length + t.changed.length > 0;
