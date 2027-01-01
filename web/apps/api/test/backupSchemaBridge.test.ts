import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  schemaFingerprint,
  type BackupColumnManifest,
  type BackupSchemaManifest,
  type BackupTableManifest,
} from '../src/modules/ops/backupManifest.js';
import {
  BRIDGE_FLOOR,
  SCHEMA_BRIDGE,
  migrationsAfterFloor,
  planSchemaBridge,
  rowChangesOf,
  unexplainedRowChanges,
  type BridgeChange,
  type SchemaBridge,
} from '../src/modules/ops/backupSchemaBridge.js';
import { losslessColumnExpression } from '../src/modules/ops/backupSql.js';
import { EXPECTED_MIGRATIONS } from '../src/modules/ops/migrationManifest.js';

/**
 * S7 (G375 option (d), decided by the Mac, 1 Jan 2027): the bridge list and the check of a file's manifest against the
 * live one. Expected values come from the decision's words in docs/handbook/web/data-backup.md and from the SQL of each
 * migration; nothing is read back from the code under test to decide what is right.
 */
describe('S7: the bridge list covers every migration after the stamp floor', () => {
  it('the floor is the last migration when the stamp was introduced (#749)', () => {
    expect(BRIDGE_FLOOR).toBe('20270101063060_return_books_kasar_slot');
    expect(EXPECTED_MIGRATIONS.some((entry) => entry.name === BRIDGE_FLOOR)).toBe(true);
  });

  it('every migration after the floor has exactly one entry, in order (a new one without a classification fails)', () => {
    expect(SCHEMA_BRIDGE.entries.map((entry) => entry.migration)).toEqual(migrationsAfterFloor());
    expect(migrationsAfterFloor().length).toBeGreaterThanOrEqual(2);
    for (const entry of SCHEMA_BRIDGE.entries) expect(entry.changes.length).toBeGreaterThan(0);
  });

  it('an entry that says the shop tables did not change has no DDL on a public table in its SQL', () => {
    const directory = new URL('../../../packages/db/prisma/migrations/', import.meta.url);
    // A public table is written "NAME" or public.x; schema platform is always written platform.x.
    const publicDdl =
      /\b(?:ALTER|CREATE|DROP)\s+TABLE\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:public\.|")|\bCREATE\s+(?:UNIQUE\s+)?INDEX\b[^;]*\bON\s+(?:ONLY\s+)?(?:public\.|")|\b(?:CREATE|ALTER|DROP)\s+POLICY\b[^;]*\bON\s+(?:public\.|")|\bCREATE\s+TRIGGER\b[^;]*\bON\s+(?:public\.|")[^;]*EXECUTE\s+FUNCTION\s+(?!platform\.)/i;
    for (const entry of SCHEMA_BRIDGE.entries) {
      if (
        !entry.changes.every(
          (change) => change.kind === 'no-shop-table-change' || change.kind === 'data-only',
        )
      )
        continue;
      const sql = readFileSync(new URL(`${entry.migration}/migration.sql`, directory), 'utf8');
      expect(publicDdl.exec(sql)?.[0], entry.migration).toBeUndefined();
    }
  });

  it('S7b: an entry whose SQL changes rows of a public table names a data-only top-up for it, or says why none is needed', () => {
    const directory = new URL('../../../packages/db/prisma/migrations/', import.meta.url);
    for (const entry of SCHEMA_BRIDGE.entries) {
      const sql = readFileSync(new URL(`${entry.migration}/migration.sql`, directory), 'utf8');
      expect(unexplainedRowChanges(entry, sql), entry.migration).toEqual([]);
    }
  });
});

/**
 * S7b (the Mac, 2 Jan 2027): rows changed by a migration. The test above catches DDL under a wrong kind, not DML: a
 * migration whose SQL updates, inserts into or deletes from a public table must name a `data-only` change for that table
 * (a top-up that puts those rows back for a restored company) or carry a written `noTopUp` note; otherwise an older file
 * comes back quietly without those rows.
 */
describe('S7b: rows changed by a migration', () => {
  const SQL = `
    -- A comment: UPDATE "IN_A_COMMENT" SET x = 1; DELETE FROM "IN_A_COMMENT";
    /* A block comment: INSERT INTO "IN_A_BLOCK" VALUES (1); */
    ALTER TABLE "SHOP_SET" ADD COLUMN "ROUND_OFF" varchar(1) NOT NULL DEFAULT 'N';
    UPDATE "SHOP_SET" SET "ROUND_OFF" = 'Y' WHERE "CO_CODE" IS NOT NULL;
    INSERT INTO public."SHOP_NOTE" (tenant_id, "CO_CODE", "NOTE") SELECT tenant_id, "CO_CODE", 'x' FROM "CO_MAST";
    DELETE FROM public.old_setting WHERE true;
    UPDATE ONLY "ITEM" SET "KIND" = 'A';
    INSERT INTO platform.login (login) VALUES ('UPDATE "IN_A_STRING" SET x = 1');
    UPDATE platform.turn SET at = now();
    LOCK TABLE "SHOP_SET" IN SHARE UPDATE EXCLUSIVE MODE;
    CREATE TRIGGER t AFTER INSERT OR DELETE OR UPDATE OF "CO_CODE" ON public."LOGIN_MAST" FOR EACH ROW EXECUTE FUNCTION platform.f();
    INSERT INTO platform.turn AS t (name) VALUES ('n') ON CONFLICT (name) DO UPDATE SET at = excluded.at;
    SELECT 1 FROM platform.login FOR UPDATE;
  `;
  const topUp = (name: string) => ({ name, run: async () => 0 });

  it('finds the public tables whose rows the SQL changes, and none in comments, strings, schema platform or other statements', () => {
    expect(rowChangesOf(SQL)).toEqual(['ITEM', 'SHOP_NOTE', 'SHOP_SET', 'old_setting']);
  });

  it('asks for a data-only change per table, also beside add-column-with-default, or a written note', () => {
    const entry = (changes: BridgeChange[], noTopUp?: string) => ({
      migration: NEW,
      changes,
      ...(noTopUp === undefined ? {} : { noTopUp }),
    });
    const filled: BridgeChange[] = [
      { kind: 'add-column-with-default', table: 'SHOP_SET', column: 'ROUND_OFF' },
    ];
    expect(unexplainedRowChanges(entry(filled), SQL)).toEqual([
      'ITEM',
      'SHOP_NOTE',
      'SHOP_SET',
      'old_setting',
    ]);
    expect(
      unexplainedRowChanges(
        entry([
          ...filled,
          { kind: 'data-only', table: 'SHOP_SET', topUp: topUp('round-off') },
          { kind: 'data-only', table: 'SHOP_NOTE', topUp: topUp('notes') },
        ]),
        SQL,
      ),
    ).toEqual(['ITEM', 'old_setting']);
    expect(
      unexplainedRowChanges(entry(filled, 'the old rows are removed by the same release'), SQL),
    ).toEqual([]);
    // An empty note is no note.
    expect(unexplainedRowChanges(entry(filled, '  '), SQL)).toHaveLength(4);
    // SQL with no row change needs nothing.
    expect(unexplainedRowChanges(entry([]), 'CREATE INDEX "X_idx" ON public."X" ("A");')).toEqual(
      [],
    );
  });
});

const column = (
  name: string,
  ordinal: number,
  extra: Partial<BackupColumnManifest> = {},
): BackupColumnManifest => ({
  name,
  ordinal,
  dataType: 'character varying',
  udtName: 'varchar',
  formattedType: 'character varying(20)',
  collation: null,
  nullable: true,
  defaultExpression: null,
  generated: false,
  identity: false,
  sequence: null,
  ...extra,
});

const companyTable = (name: string, columns: BackupColumnManifest[]): BackupTableManifest => ({
  name,
  scope: 'company',
  included: true,
  exclusionReason: null,
  primaryKey: ['row_id'],
  dependencies: [],
  rlsEnabled: true,
  rlsForced: true,
  constraints: [],
  indexes: [
    { name: `${name}_pkey`, definition: `CREATE UNIQUE INDEX ... ON public."${name}" (row_id)` },
  ],
  policies: [],
  triggers: [],
  columns: [
    column('row_id', 1, { dataType: 'bigint', udtName: 'int8', formattedType: 'bigint' }),
    column('tenant_id', 2),
    column('CO_CODE', 3),
    ...columns,
  ],
});

const manifest = (tables: BackupTableManifest[]): BackupSchemaManifest => ({
  kind: 'datacare.company-backup-schema',
  fingerprint: schemaFingerprint(tables),
  tables,
});

const OLD = 'm1_floor';
const NEW = 'm2_later';
const list = (...changes: BridgeChange[]): SchemaBridge => ({
  floor: OLD,
  entries: [{ migration: NEW, changes }],
});

/** The file: one table with a name column of 20 characters. */
const before = () => manifest([companyTable('ITEM', [column('NAME', 4)])]);

/** The live schema after a migration: a new column with a default, a wider name, a new index and a new table. */
const after = () => {
  const item = companyTable('ITEM', [
    column('NAME', 4, { formattedType: 'character varying(40)' }),
    column('KIND', 5, { nullable: false, defaultExpression: "'A'::character varying" }),
  ]);
  item.indexes.push({
    name: 'ITEM_kind_idx',
    definition: 'CREATE INDEX "ITEM_kind_idx" ON public."ITEM" ("KIND")',
  });
  return manifest([item, companyTable('ITEM_NOTE', [column('NOTE', 4)])]);
};

const everything: BridgeChange[] = [
  { kind: 'add-column-with-default', table: 'ITEM', column: 'KIND' },
  {
    kind: 'widen-type',
    table: 'ITEM',
    column: 'NAME',
    from: 'character varying(20)',
    to: 'character varying(40)',
  },
  { kind: 'index', table: 'ITEM', name: 'ITEM_kind_idx' },
  { kind: 'add-table', table: 'ITEM_NOTE' },
];

describe('S7: planSchemaBridge', () => {
  it('explains every difference with the entries between the stamps: the plan empties the new table and casts the wider column', () => {
    const topUp = { name: 'item-kinds', run: async () => 0 };
    const decision = planSchemaBridge(
      before(),
      after(),
      OLD,
      NEW,
      list(...everything, { kind: 'data-only', table: 'ITEM', topUp }),
    );
    expect(decision.ok).toBe(true);
    if (!decision.ok) return;
    expect(decision.plan.from).toBe(OLD);
    expect(decision.plan.to).toBe(NEW);
    expect(decision.plan.migrations).toEqual([NEW]);
    expect(decision.plan.addedTables).toEqual(['ITEM_NOTE']);
    expect([...decision.plan.casts.get('ITEM')!]).toEqual([['NAME', 'character varying(20)']]);
    expect(decision.plan.topUps.map((entry) => entry.name)).toEqual(['item-kinds']);
  });

  it('refuses every difference one entry does not name', () => {
    for (const left of everything) {
      const decision = planSchemaBridge(
        before(),
        after(),
        OLD,
        NEW,
        list(...everything.filter((entry) => entry !== left)),
      );
      expect(decision.ok, left.kind).toBe(false);
    }
  });

  it('refuses a widening to another type than the entry says, and a narrowing', () => {
    const wrong = everything.map((entry) =>
      entry.kind === 'widen-type' ? { ...entry, to: 'character varying(30)' } : entry,
    );
    expect(planSchemaBridge(before(), after(), OLD, NEW, list(...wrong)).ok).toBe(false);
    const narrowed = after();
    narrowed.tables[0]!.columns[3]!.formattedType = 'character varying(10)';
    expect(planSchemaBridge(before(), narrowed, OLD, NEW, list(...everything)).ok).toBe(false);
  });

  it('refuses an unstamped file, a stamp the list does not know, a file not earlier than the live schema', () => {
    const bridge = list(...everything);
    expect(planSchemaBridge(before(), after(), undefined, NEW, bridge).ok).toBe(false);
    expect(planSchemaBridge(before(), after(), '29991231000000_later', NEW, bridge).ok).toBe(false);
    expect(planSchemaBridge(before(), after(), NEW, NEW, bridge).ok).toBe(false);
    expect(planSchemaBridge(before(), after(), OLD, 'unknown_live', bridge).ok).toBe(false);
  });

  it('refuses an unbridgeable migration, whatever else it lists', () => {
    const decision = planSchemaBridge(
      before(),
      after(),
      OLD,
      NEW,
      list(...everything, { kind: 'unbridgeable', reason: 'a column was split in two' }),
    );
    expect(decision).toEqual({ ok: false, reason: 'unbridgeable: a column was split in two' });
  });

  it('refuses a new NOT NULL column without a default, a dropped column, a dropped table and a trigger on a company table', () => {
    const noDefault = after();
    noDefault.tables[0]!.columns[4]!.defaultExpression = null;
    expect(planSchemaBridge(before(), noDefault, OLD, NEW, list(...everything)).ok).toBe(false);

    const dropped = manifest([companyTable('ITEM', [])]);
    expect(planSchemaBridge(before(), dropped, OLD, NEW, list(...everything)).ok).toBe(false);

    const gone = before();
    gone.tables.push(companyTable('OLD_TABLE', []));
    expect(planSchemaBridge(gone, after(), OLD, NEW, list(...everything)).ok).toBe(false);

    const triggered = after();
    triggered.tables[0]!.triggers.push({
      enabled: 'O',
      definition: 'CREATE TRIGGER item_touch BEFORE INSERT ON "ITEM" ...',
    });
    expect(
      planSchemaBridge(
        before(),
        triggered,
        OLD,
        NEW,
        list(...everything, { kind: 'trigger', table: 'ITEM', name: 'item_touch' }),
      ).ok,
    ).toBe(false);
  });

  it('applies only the entries after the file stamp: a later stamp does not get an earlier entry', () => {
    const bridge: SchemaBridge = {
      floor: 'm0',
      entries: [
        { migration: OLD, changes: everything },
        { migration: NEW, changes: [{ kind: 'no-shop-table-change', note: 'a function' }] },
      ],
    };
    expect(planSchemaBridge(before(), after(), 'm0', NEW, bridge).ok).toBe(true);
    expect(planSchemaBridge(before(), after(), OLD, NEW, bridge).ok).toBe(false);
  });

  it('the real list bridges nothing of a table: a file of the floor with one more column is refused', () => {
    const live = after();
    const [floor, ...rest] = [
      SCHEMA_BRIDGE.floor,
      ...SCHEMA_BRIDGE.entries.map((entry) => entry.migration),
    ];
    expect(planSchemaBridge(before(), live, floor, rest.at(-1)!, SCHEMA_BRIDGE).ok).toBe(false);
    // The same schema on both sides, stamps in order: nothing to bridge and no top-up, accepted.
    const same = planSchemaBridge(before(), before(), floor, rest.at(-1)!, SCHEMA_BRIDGE);
    expect(same.ok && same.plan.topUps).toEqual([]);
  });

  it('reads a widened column back as the file type', () => {
    const name = column('NAME', 4);
    expect(losslessColumnExpression(name, 'ITEM', 'character varying(20)')).toBe(
      '("NAME"::character varying(20)) AS "NAME"',
    );
    const amount = column('AMOUNT', 5, {
      dataType: 'numeric',
      udtName: 'numeric',
      formattedType: 'numeric(12,3)',
    });
    expect(losslessColumnExpression(amount, 'ITEM', 'numeric(10,3)')).toBe(
      '("AMOUNT"::numeric(10,3))::text AS "AMOUNT"',
    );
  });
});
