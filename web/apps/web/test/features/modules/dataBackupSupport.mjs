import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';

/**
 * Helpers shared by the Data Backup browser cases (dataBackup.mjs) and its restore cases (dataBackupRestore.mjs):
 * the case constructors, the page steps, and what the test needs to read a downloaded archive (lines of JSON, packed; its
 * checksums are plain SHA-256, recomputed here from docs/handbook/web/data-backup.md, not with the server's code).
 */
export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `data-backup.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});
export const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

export const countRequests = (requests, method, path) =>
  requests.filter((request) => request.method === method && request.path === path).length;
export const backupRuns = (ctx) =>
  ctx.rows(
    `SELECT checksum,operator,table_count,row_count::text rows
       FROM "company_backup_run" WHERE tenant_id=$1 AND co_code='01' ORDER BY row_id`,
  );
export const hashText = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
export const RECOVERY_WARNING =
  "Please note: This file is a copy of your company's data for safe-keeping. It does not replace the regular backup of the whole system, and it holds no passwords. An administrator can restore it with Restore Data below.";
export const DESKTOP_SCREEN = { width: 1366, height: 768 };
export const restoreRuns = (ctx) =>
  ctx.rows(
    `SELECT row_id::text id,operator,reason,state,co_code
       FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id='company-restore' ORDER BY row_id`,
  );
export const archivedRows = async (ctx) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM "company_reset_archive" WHERE tenant_id=$1 AND co_code='01'`,
    )
  )[0].n;
export const companyName = async (ctx) =>
  (await ctx.rows(`SELECT "CO_NAME" name FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`))[0]
    .name;
export const backupFile = (name, value) => ({
  name,
  mimeType: 'application/gzip',
  buffer: Buffer.isBuffer(value) ? value : gzipSync(archiveText(value)),
});
/** The lines of a read archive before its last one, as the file has them. */
const archiveLines = ({ tables, totals: _totals, checksum: _checksum, ...header }) => [
  JSON.stringify(header),
  ...Object.entries(tables).flatMap(([table, { rows }]) =>
    rows.map((row) => `{"table":${JSON.stringify(table)},"row":${JSON.stringify(row)}}`),
  ),
];
const sealsOf = (tables) =>
  Object.fromEntries(
    Object.entries(tables).map(([name, { rowCount, checksum }]) => [name, { rowCount, checksum }]),
  );
export const archiveText = (document) =>
  [
    ...archiveLines(document),
    JSON.stringify({
      end: true,
      totals: document.totals,
      tables: sealsOf(document.tables),
      checksum: document.checksum,
    }),
    '',
  ].join('\n');
/** Reads a downloaded file: its header, and under `tables` the rows with what the last line says of them. */
export function readArchive(bytes) {
  const lines = gunzipSync(bytes).toString('utf8').split('\n');
  assert.equal(lines.pop(), '', 'the file ends with a whole line');
  const header = JSON.parse(lines[0]);
  const { end, totals, tables, checksum } = JSON.parse(lines.at(-1));
  assert.equal(end, true, 'the file has its last line');
  const read = Object.fromEntries(
    Object.entries(tables).map(([name, seal]) => [name, { ...seal, rows: [] }]),
  );
  for (const line of lines.slice(1, -1)) {
    const { table, row } = JSON.parse(line);
    read[table].rows.push(row);
  }
  return { ...header, tables: read, totals, checksum };
}
const tableChecksum = (rows) => hashText(rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
const fileChecksum = (document) =>
  hashText(
    `${archiveLines(document).join('\n')}\n${stable({ totals: document.totals, tables: sealsOf(document.tables) })}`,
  );
/** Chooses the file on the Restore Data panel and presses Check File. */
export async function checkFile(page, file) {
  await page.getByLabel('Backup File', { exact: true }).setInputFiles(file);
  await page.getByRole('button', { name: 'Check File', exact: true }).click();
}
/** Opens the confirmation and fills it; the Restore button stays disabled until all three answers are right. */
export async function confirmRestore(page, answers) {
  await page.getByRole('button', { name: 'Restore…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm restore' });
  await dialog.waitFor();
  await dialog.getByLabel('Company code (01)', { exact: true }).fill(answers.code);
  await dialog.getByLabel('Your password', { exact: true }).fill(answers.password);
  await dialog.getByLabel(/^Reason/).fill(answers.reason);
  return dialog;
}
export const overflowsAcross = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
export const stable = (value) => {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  )
    return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
    .join(',')}}`;
};
export const verifyArchive = (document) => {
  for (const table of Object.values(document.tables)) {
    assert.equal(table.rowCount, table.rows.length, 'table row count');
    assert.equal(table.checksum, tableChecksum(table.rows), 'table checksum');
  }
  const schemaTables = [...document.manifest.tables]
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((table) => ({
      name: table.name,
      scope: table.scope,
      included: table.included,
      exclusionReason: table.exclusionReason,
      primaryKey: table.primaryKey,
      dependencies: table.dependencies,
      rlsEnabled: table.rlsEnabled,
      rlsForced: table.rlsForced,
      constraints: table.constraints,
      indexes: table.indexes,
      policies: table.policies,
      triggers: table.triggers,
      columns: table.columns,
    }));
  assert.equal(document.manifest.fingerprint, hashText(stable(schemaTables)), 'schema fingerprint');
  assert.equal(document.checksum, fileChecksum(document), 'file checksum');
  return { checksum: document.checksum, schemaFingerprint: document.manifest.fingerprint };
};
/** A company as a downloaded file or as `backupCompany` reads it: the same rows give the same result, in any order. */
export const normalize = (document) => ({
  schema: document.manifest.fingerprint,
  tables: Object.fromEntries(
    Object.entries(document.tables)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, table]) => [
        name,
        { rows: table.rows.length, checksum: hashText(table.rows.map(stable).sort().join('\n')) },
      ]),
  ),
});
export async function bytesOf(download) {
  const path = await download.path();
  assert(path, 'browser download has no local artifact path');
  return readFile(path);
}
export async function open(page, throughMenu = false) {
  if (throughMenu) {
    await page.goto('/dashboard');
    const companyGroup = page.locator('nav.sidebar > div', {
      has: page.locator('.group', { hasText: /^Company$/ }),
    });
    await companyGroup.getByRole('link', { name: 'Data Backup', exact: true }).click();
  } else await page.goto('/backup');
  await page.getByRole('heading', { name: 'Backup Data', exact: true }).waitFor();
}
export async function assertRecoveryBoundary(page) {
  const warning = await page.getByLabel('Backup recovery limitation').innerText();
  assert.equal(warning.replace(/\s+/g, ' ').trim(), RECOVERY_WARNING);
  // The desktop's Dattach stays hidden; Restore appears only after a file was checked (journey.restore-panel-states).
  assert.equal(await page.getByRole('button', { name: /^(Restore…?|Dattach)$/i }).count(), 0);
  assert.doesNotMatch(
    await page.locator('main').innerText(),
    /disaster-recovery ready|certified|Dattach/i,
  );
}
export async function select(page) {
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  assert.equal(
    await page.getByLabel('Backup Path', { exact: true }).inputValue(),
    'Browser Save dialog',
  );
}
export async function download(page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  const artifact = await pending;
  const bytes = await bytesOf(artifact);
  await page.getByText('Backup Process Complete.', { exact: true }).waitFor();
  const document = readArchive(bytes);
  // Data Refresh asks for this checksum; the operator cannot read it in a packed file.
  await page.getByText(document.checksum, { exact: true }).waitFor();
  return { artifact, bytes, document };
}
export async function seedScopeSentinels(ctx) {
  await ctx.owner.$executeRawUnsafe(
    `UPDATE "CO_MAST" SET "CO_TYPE"='R' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ctx.tenantId,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME")
     SELECT $1::text,'01','02','BACKUP BRANCH SENTINEL'
      WHERE NOT EXISTS (SELECT 1 FROM "LOCT_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "LC_CODE"='02')`,
    ctx.tenantId,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE")
     VALUES ($1,'02','OTHER COMPANY BACKUP SENTINEL','01','S') ON CONFLICT DO NOTHING`,
    ctx.tenantId,
  );
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME")
     SELECT $1::text,'02','01','BKSENT','OTHER COMPANY ROW SENTINEL'
      WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='02' AND "AC_CODE"='BKSENT')`,
    ctx.tenantId,
  );
}

/**
 * What anyone who holds the file can do: change a row, then recompute the checksums the file carries. They are plain
 * SHA-256, not a signature, so the changed file is internally consistent (`verifyArchive` accepts it). Only the
 * server's own record of the files it handed out tells it apart (B12 review).
 */
export const resealed = (document, change) => {
  const copy = structuredClone(document);
  change(copy);
  for (const table of Object.values(copy.tables)) table.checksum = tableChecksum(table.rows);
  copy.checksum = fileChecksum(copy);
  return copy;
};
