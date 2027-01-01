import { APP_NAME } from '@datacare/core';
import { businessToday, businessWallClock } from '../shared/businessClock.js';
import {
  loadBackupSchemaManifest,
  stableStringify,
  type BackupEnvelope,
  type BackupSchemaManifest,
} from './backupManifest.js';
import {
  planSchemaBridge,
  SCHEMA_BRIDGE,
  type BridgePlan,
  type SchemaBridge,
} from './backupSchemaBridge.js';
import { BackupRestoreError } from './backupRestoreError.js';
import { EXPECTED_MIGRATIONS } from './migrationManifest.js';

type Queryable = {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
};

/**
 * G375 (decided by the Mac, 1 Jan 2027): the name of the last migration applied to the database a backup was made on,
 * written into the header of every new file (`BackupEnvelope.migration`). It is read from `_prisma_migrations` when the
 * role may read it (the runtime role may: `setup_roles.sql` grants it every table of the schema); otherwise it is the
 * last name of `EXPECTED_MIGRATIONS`, which the readiness gate holds the database to.
 *
 * The stamp chooses the words of a refusal and, since S7, which entries of the bridge list apply to a file of an earlier
 * schema (`backupSchemaBridge.ts`). The header is part of the file's checksum, so a file whose stamp was edited is not in
 * the ledger and is refused; a stamp makes no difference restorable that the list does not name. A file without one
 * (every file made before G375) restores only onto exactly its own schema, as it did.
 */
export async function readMigrationStamp(tx: Queryable): Promise<string> {
  const fallback = EXPECTED_MIGRATIONS[EXPECTED_MIGRATIONS.length - 1]!.name;
  const [access] = await tx.$queryRawUnsafe<Array<{ ok: boolean }>>(
    `SELECT CASE WHEN to_regclass('public._prisma_migrations') IS NULL THEN false
                 ELSE has_table_privilege(current_user, to_regclass('public._prisma_migrations'), 'SELECT') END AS ok`,
  );
  if (!access?.ok) return fallback;
  const [last] = await tx.$queryRawUnsafe<Array<{ name: string }>>(
    `SELECT migration_name AS name FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
      ORDER BY migration_name DESC LIMIT 1`,
  );
  return last?.name ?? fallback;
}

const position = (name: unknown): number =>
  typeof name === 'string' ? EXPECTED_MIGRATIONS.findIndex((entry) => entry.name === name) : -1;

const shopDate = (instant: string): string => {
  const [year, month, day] = businessToday(new Date(instant)).split('-');
  return `${day}/${month}/${year}`;
};

/** When a backup was taken by the shop's clock, "01/01/2027 22:05", as the restore shows it (B454). */
export const shopMoment = (instant: string): string =>
  `${shopDate(instant)} ${businessWallClock(new Date(instant)).seconds.slice(0, 5)}`;

/**
 * The refusal of a file made on another schema (`409 backup-schema-mismatch`). "Before" only when it is certain: the
 * file's stamp and the live database's are both names this build knows and the file's comes earlier. An unstamped
 * file, or a stamp this build does not know (a later version, or an edited one), gets the words that say neither.
 */
export function schemaMismatchError(envelope: BackupEnvelope, live: string): BackupRestoreError {
  const made = position(envelope.migration);
  const before = made >= 0 && position(live) > made;
  return new BackupRestoreError(
    'backup-schema-mismatch',
    `This backup was made on ${shopDate(envelope.generatedAt)}, ${before ? 'before' : 'before or after'} a change to ${APP_NAME}'s database, so it cannot be restored here. Nothing was changed. Keep the file and ask support.`,
    409,
  );
}

/** What the live schema check found: the live manifest, and how a file of an earlier schema is bridged into it. */
export interface LiveSchema {
  fingerprint: string;
  manifest: BackupSchemaManifest;
  /** Null when the file's schema is exactly the live one. */
  bridge: BridgePlan | null;
}

/**
 * The live schema must be exactly the archive's (manifest fingerprint and table list), or, since S7, differ from it only
 * by what the bridge list (`backupSchemaBridge.ts`) names between the file's stamp and the live one. Checked at the
 * preview, and in the engine before staging and after the table locks. Otherwise refused with the G375 words.
 *
 * A file of exactly the live schema restores as before; when its stamp is a known earlier one, the data-only top-ups
 * of the migrations since then still run (`bridge` is then a plan with no schema difference).
 */
export async function assertLiveSchema(
  tx: Queryable,
  envelope: BackupEnvelope,
  bridge: SchemaBridge = SCHEMA_BRIDGE,
): Promise<LiveSchema> {
  const live = await loadBackupSchemaManifest(tx);
  const exact =
    live.fingerprint === envelope.manifest.fingerprint &&
    stableStringify(live.tables) === stableStringify(envelope.manifest.tables);
  if (exact && typeof envelope.migration !== 'string')
    return { fingerprint: live.fingerprint, manifest: live, bridge: null };
  const stamp = await readMigrationStamp(tx);
  if (exact && envelope.migration === stamp)
    return { fingerprint: live.fingerprint, manifest: live, bridge: null };
  const decision = planSchemaBridge(envelope.manifest, live, envelope.migration, stamp, bridge);
  if (decision.ok) return { fingerprint: live.fingerprint, manifest: live, bridge: decision.plan };
  if (exact) return { fingerprint: live.fingerprint, manifest: live, bridge: null };
  throw schemaMismatchError(envelope, stamp);
}
