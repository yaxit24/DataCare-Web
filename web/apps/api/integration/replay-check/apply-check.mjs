/**
 * Data Refresh Account APPLY over a copy of the owner's real desktop year (aggregate output only): preview, apply,
 * re-check, for the families given on the command line. Run it after replay-desktop.mjs has loaded the year into the
 * isolated replay tenant (see account-check.mjs); the tenant lives in the throw-away parity database, so the apply
 * changes only that copy.
 *
 *   API_ROOT=$PWD/apps/api node apps/api/integration/replay-check/apply-check.mjs purchase sales
 *
 * Prints per family: the check summary before and after, the applied table counts, the total debit and credit of the
 * family's ledger before and after, and the bank clearing marks and BANK_RECONCILE rows before and after (with those
 * left on a key no AC_DATA row has). No row value is printed.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const API = process.env.API_ROOT;
const require = createRequire(API + '/package.json');
const { PrismaClient, withTenant } = require('@datacare/db');
const load = (p) => import(pathToFileURL(API + p).href);
const { accountCheck } = await load('/dist/modules/utilities/accountRefresh.js');
const { applyRepair, previewRepair } = await load('/dist/modules/utilities/dataRepair.js');
const { hashPassword } = await load('/dist/modules/auth/password.js');
const runtime = new PrismaClient();
const owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
const scope = {
  tenantId: process.env.ORACLE_TENANT || 'replay-oracle',
  coCode: '01',
  lcCode: '00',
  coYear: '2024-2025',
};
const MAIN = { purchase: ['PURCHASE', 'TAG PURCHASE', 'CON PUR'], sales: ['SALES'] };
const operator = 'refresh-apply-check';
const password = `Ra-${randomBytes(18).toString('hex')}!`;

const summaryOf = async (family) => {
  const all = { match: 0, differs: 0, missing: 0, orphan: 0, locked: 0, unverified: 0, total: 0 };
  const page = await accountCheck(runtime, family, scope, { limit: 1 });
  return { ...all, ...page.summary };
};
const aggregates = (family) =>
  withTenant(owner, scope.tenantId, async (tx) => {
    const books = `SELECT "CO_BOOK" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
      AND upper(btrim(coalesce("MAIN_BOOK",''))) = ANY($5::text[])`;
    const args = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, MAIN[family]];
    const [money] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int legs, round(sum(coalesce("DR_AMT",0))::numeric,2)::text dr,
              round(sum(coalesce("CR_AMT",0))::numeric,2)::text cr,
              count(*) FILTER (WHERE "CLR_DATE" IS NOT NULL)::int cleared
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK" IN (${books})`,
      ...args,
    );
    const [rec] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int rows,
              count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM "AC_DATA" a
                WHERE a.tenant_id=r.tenant_id AND a."LEDR_KEY"=r."LEDR_KEY"))::int dangling
         FROM "BANK_RECONCILE" r WHERE r.tenant_id=$1 AND r."CO_CODE"=$2`,
      scope.tenantId,
      scope.coCode,
    );
    return { ...money, reconcileRows: rec.rows, reconcileDangling: rec.dangling };
  });

await withTenant(owner, scope.tenantId, async (tx) => {
  await tx.$executeRawUnsafe(
    `DELETE FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
    scope.tenantId,
    operator,
  );
  await tx.$executeRawUnsafe(
    `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG") VALUES ($1,$2,$3,$4,'ADMIN')`,
    scope.tenantId,
    scope.coCode,
    operator,
    await hashPassword(password),
  );
});
const out = {};
for (const family of process.argv.slice(2)) {
  const op = `data-refresh-account-${family}`;
  const before = { summary: await summaryOf(family), ...(await aggregates(family)) };
  const preview = await previewRepair(runtime, op, scope, operator);
  const checksum = createHash('sha256')
    .update(`${op}:${Date.now()}:${Math.random()}`)
    .digest('hex');
  await withTenant(owner, scope.tenantId, (tx) =>
    tx.$executeRawUnsafe(
      `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,$2,$3,1,now(),1,0,$4)`,
      scope.tenantId,
      scope.coCode,
      checksum,
      operator,
    ),
  );
  const applied = await applyRepair(runtime, op, scope, {
    previewHash: preview.previewHash,
    operator,
    confirmation: `${op} ${scope.coCode}`,
    reason: 'apply check over a copy of the real desktop year',
    operatorPassword: password,
    backupReference: checksum,
  });
  const after = { summary: await summaryOf(family), ...(await aggregates(family)) };
  out[family] = { before, previewDiffs: preview.diffs, applied: applied.applied ?? null, after };
}
console.log('APPLYCHECK ' + JSON.stringify(out));
await runtime.$disconnect();
await owner.$disconnect();
