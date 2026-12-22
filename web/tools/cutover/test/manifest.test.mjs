import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { parityContainmentOperations } from '../../../packages/core/containment.mjs';
import { renderDesktopUpdates } from '../extract-desktop-updates.mjs';
import { manifestProblems } from '../manifest.mjs';
import {
  loadBaseline,
  loadDesktopUpdates,
  loadManifest,
  loadWebSchema,
  manifestDirectory,
  parsePrismaSchema,
  webRoot,
} from '../schemas.mjs';

const schemas = { baseline: loadBaseline(), updates: loadDesktopUpdates(), web: loadWebSchema() };
const problemsAfter = (change) => {
  const manifest = loadManifest();
  change(manifest, (name) => manifest.tables.find((entry) => entry.table === name));
  return manifestProblems(manifest, schemas);
};

test('the manifest covers every desktop table exactly once and agrees with the schemas', () => {
  assert.deepEqual(
    problemsAfter(() => {}),
    [],
  );
  const names = loadManifest().tables.map((entry) => entry.table);
  const real = Object.keys(schemas.baseline).filter((name) => schemas.baseline[name].inReal145);
  assert.equal(real.length, 145);
  assert.deepEqual(
    real.filter((name) => !names.includes(name)),
    [],
  );
});

test('a missing, repeated or invented table fails', () => {
  assert.deepEqual(
    problemsAfter((m) =>
      m.tables.splice(
        m.tables.findIndex((e) => e.table === 'SL_DATA'),
        1,
      ),
    ),
    ['SL_DATA: not in the manifest'],
  );
  assert.ok(
    problemsAfter((m, entry) => m.tables.push(entry('SL_DATA'))).includes(
      'SL_DATA: listed more than once',
    ),
  );
  assert.ok(
    problemsAfter((m, entry) =>
      m.tables.push({ ...entry('SL_DATA'), table: 'NOT_A_TABLE' }),
    ).includes('NOT_A_TABLE: not a desktop table'),
  );
});

test('a changed column, credential or disposition fails', () => {
  const one = (change) => problemsAfter((_, entry) => change(entry)).join('\n');
  assert.match(
    one((e) => delete e('SL_DATA').noWebHome),
    /SL_DATA: noWebHome is stale/,
  );
  assert.match(
    one((e) => delete e('SL_DETL').typeChanges.SR_NO),
    /SL_DETL: typeChanges is stale/,
  );
  assert.match(
    one((e) => delete e('SL_DETL_RTN').narrower),
    /SL_DETL_RTN: narrower is stale/,
  );
  assert.match(
    one((e) => delete e('RATE_MAST').webUnique),
    /RATE_MAST: webUnique is stale/,
  );
  assert.match(
    one((e) => (e('LOGIN_MAST').secretColumns = [])),
    /LOGIN_PWD looks like a credential/,
  );
  assert.match(
    one((e) => (e('KR_DATA').validators = [])),
    /KR_DATA: must-be-empty needs/,
  );
  assert.match(
    one((e) => (e('SL_DATA').disposition = 'maybe')),
    /SL_DATA: unknown disposition/,
  );
  assert.match(
    one((e) => delete e('USER_SET').nextMainSchema),
    /USER_SET: NextMain columns must be marked/,
  );
});

test('credentials named by the design and by the web backup policy are never read', () => {
  const secrets = loadManifest().tables.flatMap((e) =>
    (e.secretColumns ?? []).map((c) => `${e.table}.${c}`),
  );
  const policy = readFileSync(
    resolve(webRoot, 'apps/api/src/modules/ops/backupTenantConfigPolicy.ts'),
    'utf8',
  );
  const excluded = policy
    .slice(policy.indexOf('BACKUP_EXCLUDED_SECRETS: readonly'))
    .matchAll(/table: '(\w+)',\s*column: '(\w+)'/g);
  const required = [...excluded].map(([, table, column]) => `${table}.${column}`);
  assert.ok(required.length >= 7);
  for (const name of [...required, 'CO_MAST.URL_ID']) assert.ok(secrets.includes(name), name);
});

test('no table the installer fills in every new company is must-be-empty', () => {
  const entries = new Map(loadManifest().tables.map((entry) => [entry.table, entry]));
  const seeded = readdirSync(resolve(webRoot, 'apps/api/test/fixtures/desktop-template'));
  assert.ok(seeded.length > 20);
  for (const file of seeded)
    assert.match(entries.get(file.replace('.json', '')).disposition, /^carry/, file);
});

test('desktop-updates.json is what the desktop source says', async () => {
  const committed = readFileSync(resolve(manifestDirectory, 'desktop-updates.json'), 'utf8');
  assert.equal(committed.replace(/\r\n/g, '\n'), await renderDesktopUpdates());
});

test('the Prisma reader handles mapped names, widths, scales and keys', () => {
  const { T_X } = parsePrismaSchema(`model Thing {
  rowId    BigInt  @id @default(autoincrement()) @map("row_id")
  tenantId String  @map("tenant_id") @db.VarChar(24)
  code     String? @map("CODE") @db.VarChar(8) // note
  AMT      Decimal? @db.Decimal(18, 2)
  others   Other[]

  @@unique([tenantId, code(sort: Desc)])
  @@map("T_X")
}`);
  assert.deepEqual(Object.keys(T_X.columns), ['row_id', 'tenant_id', 'CODE', 'AMT']);
  assert.equal(T_X.columns.CODE.width, 8);
  assert.equal(T_X.columns.AMT.scale, 2);
  assert.deepEqual(T_X.uniques, [['CODE']]);
});

test('the production load stays contained', () => {
  assert.ok(parityContainmentOperations.includes('production-cutover-load'));
});
