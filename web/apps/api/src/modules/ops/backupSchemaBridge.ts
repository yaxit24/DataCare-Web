import type { Tx } from '@datacare/db';
import {
  stableStringify,
  type BackupColumnManifest,
  type BackupSchemaManifest,
  type BackupTableManifest,
} from './backupManifest.js';
import type { RestoreCompanyTarget } from './backupSql.js';
import { EXPECTED_MIGRATIONS } from './migrationManifest.js';

/**
 * S7 (G375 option (d), decided by the Mac, 1 Jan 2027): a file made before a schema change is restored by bridging inside
 * the restore, column by column, with no second database and no migration run.
 *
 * The file is first checked against its own manifest and the ledger as any file is. Its stamp (`BackupEnvelope.migration`)
 * then names the migrations made since it: the entries of `SCHEMA_BRIDGE` after the stamp, up to the live database's
 * last migration. Every difference between the file's manifest and the live one must be one those entries name; any other
 * difference, a stamp this list does not know, or an entry that is `unbridgeable`, and the file is refused with the G375
 * words as before.
 *
 * What each kind means for the restored rows:
 *  - `add-column-with-default`: the column is not in the file; the restore inserts with the file's column list, so the
 *    restored rows take the column's default (or null). A new column that is NOT NULL without a default is refused.
 *  - `add-table`: the table is not in the file; the company's rows in it are deleted (and archived) with the rest, so it
 *    stays empty for the restored company, as it was when the file was made.
 *  - `widen-type`: the value is taken over into the wider type; to prove the rows against the file, they are read back
 *    cast to the file's type (exact for a real widening).
 *  - `index`, `policy`, `constraint-only`: no effect on the rows. A new check or foreign key is still enforced while the
 *    file is staged, before a live row is touched. A `trigger` is allowed only on a table outside the backup (the restore
 *    refuses triggers on company tables, as it does for the file's own).
 *  - `data-only`: the migration changed rows of a table (an UPDATE, INSERT INTO or DELETE FROM in its SQL). Its top-up
 *    runs after the restore, in the same transaction, and puts those rows back for the restored company. It can stand
 *    beside the schema kinds: a migration that adds a column and fills the old rows with another value than the default
 *    needs both. A migration whose SQL changes rows and needs no top-up says why in the entry's `noTopUp` (S7b).
 *  - `no-shop-table-change`: nothing in the shop's manifest (a function, or schema `platform`, which stays out of a shop's
 *    backup and which a restore never touches).
 *  - `unbridgeable`: a file made before it cannot be restored on this version.
 *
 * Adding a migration: give it an entry here, in order, read from its SQL (`backupSchemaBridge.test.ts` fails without it,
 * and fails when its SQL changes rows of a public table that no `data-only` change or `noTopUp` note names).
 */

/** What a `data-only` migration needs after a restore of a file made before it: its rows put back for the company. */
export interface BridgeTopUp {
  name: string;
  run(tx: Tx, target: RestoreCompanyTarget): Promise<unknown>;
}

export type BridgeChange =
  | { kind: 'add-column-with-default'; table: string; column: string }
  | { kind: 'add-table'; table: string }
  | { kind: 'widen-type'; table: string; column: string; from: string; to: string }
  | { kind: 'index'; table: string; name: string }
  | { kind: 'policy'; table: string; name: string }
  | { kind: 'trigger'; table: string; name: string }
  | { kind: 'constraint-only'; table: string; name: string }
  | { kind: 'data-only'; table: string; topUp: BridgeTopUp }
  | { kind: 'no-shop-table-change'; note: string }
  | { kind: 'unbridgeable'; reason: string };

export interface BridgeEntry {
  migration: string;
  changes: readonly BridgeChange[];
  /**
   * S7b: why the rows this migration's SQL changes need no top-up after a restore of an older file (for example, rows of a
   * table outside the shop's backup). Without it, every public table the SQL updates, inserts into or deletes from needs
   * a `data-only` change.
   */
  noTopUp?: string;
}

export interface SchemaBridge {
  /** The earliest stamp a restorable file can carry: the last migration when the stamp was introduced (#749). */
  floor: string;
  /** Every migration after the floor, in order. */
  entries: readonly BridgeEntry[];
}

export const BRIDGE_FLOOR = '20270101063060_return_books_kasar_slot';

/** The tables that `20270102090000_shop_config` gives the column `custom`. */
const WITH_OWN_VALUES = [
  ...['AC_MAST', 'ITEM_MAST', 'BAR_DATA', 'BAR_DETL', 'SL_DATA', 'SL_DETL', 'PR_DATA', 'PR_DETL'],
  ...['SL_ORD_DATA', 'SL_ORD_DETL', 'APR_DATA', 'APR_DETL', 'CONTRA_DATA', 'CASH_DATA'],
  ...[
    'BAR_CAN_DATA',
    'BAR_CAN_DETL',
    'SL_DETL_RTN',
    'RATE_CUT_DATA',
    'RATE_CUT_ISU',
    'RATE_CUT_REC',
  ],
];

export const SCHEMA_BRIDGE: SchemaBridge = {
  floor: BRIDGE_FLOOR,
  entries: [
    {
      migration: '20270101130000_refresh_statistics',
      changes: [
        {
          kind: 'no-shop-table-change',
          note: 'function public.datacare_refresh_statistics() and its grant; no table, column, index or policy',
        },
      ],
    },
    {
      migration: '20270101190000_platform_sign_in',
      changes: [
        {
          kind: 'no-shop-table-change',
          note:
            'schema platform with its tables, functions and triggers; the constraint trigger login_mast_platform_login on ' +
            'LOGIN_MAST calls a platform function, which the backup manifest leaves out',
        },
      ],
    },
    {
      migration: '20270101230000_platform_known_browser',
      changes: [
        {
          kind: 'no-shop-table-change',
          note: 'schema platform: table browser and the three functions that count wrong passwords by browser',
        },
      ],
    },
    {
      migration: '20270102060000_platform_sign_up',
      changes: [
        {
          kind: 'no-shop-table-change',
          note: 'schema platform: tables invite and sign_up_address, and the function that puts a new shop in it',
        },
      ],
    },
    {
      migration: '20270102090000_shop_config',
      changes: [
        { kind: 'add-table', table: 'shop_config' },
        { kind: 'add-table', table: 'shop_config_log' },
        { kind: 'add-table', table: 'print_layout' },
        // The values of a shop's own fields: a file made before has none, and its rows take `{}`.
        ...WITH_OWN_VALUES.map((table) => ({
          kind: 'add-column-with-default' as const,
          table,
          column: 'custom',
        })),
      ],
    },
    {
      migration: '20270102120000_platform_console',
      changes: [
        {
          kind: 'no-shop-table-change',
          note: 'schema platform: three functions of our console',
        },
      ],
      noTopUp:
        'The password reset is a function that the console calls; the migration itself changes no row.',
    },
  ],
};

/** What a bridged restore does beyond an ordinary one. */
export interface BridgePlan {
  from: string;
  to: string;
  migrations: string[];
  /** Live company tables the file does not have: the company's rows in them are deleted and none are inserted. */
  addedTables: string[];
  /** Per table, the columns whose live type is wider than the file's: column name to the file's type. */
  casts: Map<string, Map<string, string>>;
  topUps: BridgeTopUp[];
}

export type BridgeDecision = { ok: true; plan: BridgePlan } | { ok: false; reason: string };

const refuse = (reason: string): BridgeDecision => ({ ok: false, reason });

/** A type the bridge may put into a cast: what `format_type` writes for the types a widening can take. */
const SAFE_TYPE = /^[a-z][a-z0-9 ]*(?:\(\d+(?:,\d+)?\))?(?:\[\])?$/;

const triggerName = (definition: string): string =>
  /^CREATE\s+(?:CONSTRAINT\s+)?TRIGGER\s+("(?:[^"]|"")+"|\S+)/i.exec(definition)?.[1] ?? definition;

const columnWithoutOrdinal = ({ ordinal: _ordinal, ...rest }: BackupColumnManifest) => rest;
const columnWithoutType = ({
  ordinal: _ordinal,
  dataType: _dataType,
  udtName: _udtName,
  formattedType: _formattedType,
  ...rest
}: BackupColumnManifest) => rest;

const same = (left: unknown, right: unknown): boolean =>
  stableStringify(left) === stableStringify(right);

/** The names whose entries differ between two lists keyed by name (present in one only, or different). */
const changedNames = <T>(
  left: readonly T[],
  right: readonly T[],
  key: (item: T) => string,
): string[] => {
  const a = new Map(left.map((item) => [key(item), item]));
  const b = new Map(right.map((item) => [key(item), item]));
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((name) => !a.has(name) || !b.has(name) || !same(a.get(name), b.get(name)))
    .sort();
};

/**
 * Whether a file made at `fileStamp` with `archive` can be restored into the live schema (`live`, at `liveStamp`), and how.
 * Pure: it reads nothing but its arguments.
 */
export function planSchemaBridge(
  archive: BackupSchemaManifest,
  live: BackupSchemaManifest,
  fileStamp: unknown,
  liveStamp: string,
  bridge: SchemaBridge = SCHEMA_BRIDGE,
): BridgeDecision {
  const order = [bridge.floor, ...bridge.entries.map((entry) => entry.migration)];
  const from = typeof fileStamp === 'string' ? order.indexOf(fileStamp) : -1;
  const to = order.indexOf(liveStamp);
  if (from < 0) return refuse(`the file's stamp ${String(fileStamp)} is not in the bridge list`);
  if (to < 0) return refuse(`the live stamp ${liveStamp} is not in the bridge list`);
  if (to <= from) return refuse(`the file's stamp is not earlier than the live one`);
  const entries = bridge.entries.slice(from, to);
  const changes = entries.flatMap((entry) => entry.changes);
  const stop = changes.find((change) => change.kind === 'unbridgeable');
  if (stop) return refuse(`unbridgeable: ${stop.reason}`);

  const named = (kind: BridgeChange['kind'], table: string, name: string): boolean =>
    changes.some(
      (change) =>
        change.kind === kind &&
        'table' in change &&
        change.table === table &&
        (('column' in change && change.column === name) ||
          ('name' in change && change.name === name) ||
          (kind === 'add-table' && name === table)),
    );

  const archived = new Map(archive.tables.map((table) => [table.name, table]));
  const current = new Map(live.tables.map((table) => [table.name, table]));
  const addedTables: string[] = [];
  const casts = new Map<string, Map<string, string>>();

  for (const name of archived.keys())
    if (!current.has(name)) return refuse(`table ${name} is in the file and not in the database`);
  for (const [name, table] of current) {
    if (archived.has(name)) continue;
    if (!named('add-table', name, name)) return refuse(`table ${name} is new and not in the list`);
    if (table.included) addedTables.push(name);
  }

  for (const [name, old] of archived) {
    const now = current.get(name)!;
    const fields = (table: BackupTableManifest) => ({
      scope: table.scope,
      included: table.included,
      exclusionReason: table.exclusionReason,
      primaryKey: table.primaryKey,
      rlsEnabled: table.rlsEnabled,
      rlsForced: table.rlsForced,
    });
    if (!same(fields(old), fields(now)))
      return refuse(`table ${name} changed its key, scope or row security`);

    const oldColumns = new Map(old.columns.map((column) => [column.name, column]));
    for (const column of old.columns)
      if (!now.columns.some((entry) => entry.name === column.name))
        return refuse(`column ${name}.${column.name} is in the file and not in the database`);
    for (const column of now.columns) {
      const before = oldColumns.get(column.name);
      if (!before) {
        if (!named('add-column-with-default', name, column.name))
          return refuse(`column ${name}.${column.name} is new and not in the list`);
        if (
          column.generated ||
          (!column.nullable && column.defaultExpression === null && !column.identity)
        )
          return refuse(`column ${name}.${column.name} has no value for the file's rows`);
        continue;
      }
      if (same(columnWithoutOrdinal(before), columnWithoutOrdinal(column))) continue;
      const widened = changes.some(
        (change) =>
          change.kind === 'widen-type' &&
          change.table === name &&
          change.column === column.name &&
          change.from === before.formattedType &&
          change.to === column.formattedType,
      );
      if (!widened || !same(columnWithoutType(before), columnWithoutType(column)))
        return refuse(`column ${name}.${column.name} changed and the list does not explain it`);
      if (!SAFE_TYPE.test(before.formattedType))
        return refuse(`column ${name}.${column.name} has a type the bridge cannot cast to`);
      const cast = casts.get(name) ?? new Map<string, string>();
      cast.set(column.name, before.formattedType);
      casts.set(name, cast);
    }

    const explained = (
      kind: BridgeChange['kind'],
      names: string[],
      what: string,
    ): string | null => {
      const missing = names.find((entry) => !named(kind, name, entry));
      return missing === undefined
        ? null
        : `${what} ${missing} of ${name} changed and is not in the list`;
    };
    const constraints = changedNames(old.constraints, now.constraints, (entry) => entry.name);
    const problem =
      explained('constraint-only', constraints, 'constraint') ??
      explained(
        'index',
        changedNames(old.indexes, now.indexes, (entry) => entry.name),
        'index',
      ) ??
      explained(
        'policy',
        changedNames(old.policies, now.policies, (entry) => entry.name),
        'policy',
      ) ??
      explained(
        'trigger',
        changedNames(old.triggers, now.triggers, (entry) => triggerName(entry.definition)),
        'trigger',
      );
    if (problem) return refuse(problem);
    if (now.included && now.triggers.length)
      return refuse(`company table ${name} has a trigger, which a restore would fire`);
    const references = new Set(
      [...old.constraints, ...now.constraints]
        .filter((entry) => constraints.includes(entry.name))
        .map((entry) => entry.referencedTable),
    );
    const dependencies = [
      ...old.dependencies.filter((entry) => !now.dependencies.includes(entry)),
      ...now.dependencies.filter((entry) => !old.dependencies.includes(entry)),
    ];
    if (dependencies.some((entry) => !references.has(entry)))
      return refuse(`the foreign keys of ${name} changed and the list does not explain it`);
  }

  return {
    ok: true,
    plan: {
      from: order[from]!,
      to: order[to]!,
      migrations: entries.map((entry) => entry.migration),
      addedTables: addedTables.sort(),
      casts,
      topUps: changes.flatMap((change) => (change.kind === 'data-only' ? [change.topUp] : [])),
    },
  };
}

/**
 * S7b: the public tables whose rows a migration's SQL changes: the target of each `UPDATE`, `INSERT INTO` and
 * `DELETE FROM`, written `"NAME"`, `public.name` or `public."NAME"` as the migrations write public tables. Comments and
 * quoted strings are left out, and so is schema `platform` (never in a shop's backup). A statement inside a function
 * body counts too: reading SQL cannot tell it from a `DO` block that runs at once, so such an entry says why in
 * `noTopUp`.
 */
export const rowChangesOf = (sql: string): string[] => {
  const code = sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");
  const target =
    /\b(?:UPDATE(?:\s+ONLY)?|INSERT\s+INTO|DELETE\s+FROM(?:\s+ONLY)?)\s+(?:public\s*\.\s*(?:"((?:[^"]|"")+)"|([A-Za-z_][A-Za-z0-9_$]*))|"((?:[^"]|"")+)")/gi;
  const tables = new Set<string>();
  for (const match of code.matchAll(target))
    tables.add((match[1] ?? match[2] ?? match[3]!).replace(/""/g, '"'));
  return [...tables].sort();
};

/** S7b: the tables whose rows the entry's SQL changes that no `data-only` change of the entry names, unless it has a note. */
export const unexplainedRowChanges = (entry: BridgeEntry, sql: string): string[] => {
  if (entry.noTopUp?.trim()) return [];
  const toppedUp = new Set(
    entry.changes.flatMap((change) => (change.kind === 'data-only' ? [change.table] : [])),
  );
  return rowChangesOf(sql).filter((table) => !toppedUp.has(table));
};

/** The migrations after the floor in `EXPECTED_MIGRATIONS`: each must have its entry (checked by the test). */
export const migrationsAfterFloor = (floor: string = BRIDGE_FLOOR): string[] => {
  const names = EXPECTED_MIGRATIONS.map((entry) => entry.name);
  const at = names.indexOf(floor);
  return at < 0 ? [] : names.slice(at + 1);
};
