/**
 * Data Refresh Account check over the owner's real desktop year, loaded AS STORED (aggregate output only).
 *
 * The replay oracle loads every desktop row that is not under replay as it was stored, so replaying an unrelated
 * book (CONTRA) leaves the families to check (purchase, sales, cash-bank, ...) exactly as the desktop saved them:
 *
 *   ORACLE_OUT_DIR=<outside repo> ORACLE_MSSQL_PASSWORD_FILE=<pw file> OUT=<outside repo> API_ROOT=$PWD/apps/api \
 *   PARITY_TEST_PORT=55497 PARITY_TEST_PROJECT=pscheck node scripts/parity-test-env.mjs -- bash -c \
 *     "node apps/api/integration/replay-desktop.mjs --book CONTRA && node apps/api/integration/replay-check/account-check.mjs purchase sales"
 *
 * Needs a built API (dist) and the desktop database on 127.0.0.1:14339 (replay-desktop.mjs). Standard output carries
 * counts, column names and refusal reasons only; per-voucher detail goes to OUT, which must be outside the repository.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const API = process.env.API_ROOT;
const require = createRequire(API + '/package.json');
const { PrismaClient } = require('@datacare/db');
const { accountCheck } = await import(
  pathToFileURL(API + '/dist/modules/utilities/accountRefresh.js').href
);
const prisma = new PrismaClient();
const scope = {
  tenantId: process.env.ORACLE_TENANT || 'replay-oracle',
  coCode: '01',
  lcCode: '00',
  coYear: '2024-2025',
};
const out = {};
for (const fam of process.argv.slice(2)) {
  const all = [];
  for (let offset = 0; ; offset += 100) {
    const page = await accountCheck(prisma, fam, scope, { offset, limit: 100 });
    all.push(...page.vouchers);
    if (offset === 0) out[fam] = { summary: page.summary };
    if (page.vouchers.length < 100) break;
  }
  const cols = {},
    reasons = {},
    keys = {};
  for (const v of all) {
    if (v.reason) {
      const r = v.reason.replace(/^voucher \S+: /, '');
      reasons[r] = (reasons[r] ?? 0) + 1;
    }
    for (const t of v.tables ?? []) {
      for (const c of t.changed) {
        const k = `${t.table}.${c.col}`;
        cols[k] = (cols[k] ?? 0) + 1;
      }
      for (const k of t.onlyStored) {
        const s = `${t.table} onlyStored tail ${String(k).trimEnd().slice(-2)}`;
        keys[s] = (keys[s] ?? 0) + 1;
      }
      for (const k of t.onlyExpected) {
        const s = `${t.table} onlyExpected tail ${String(k).trimEnd().slice(-2)}`;
        keys[s] = (keys[s] ?? 0) + 1;
      }
    }
  }
  Object.assign(out[fam], { changedColumns: cols, unverifiedReasons: reasons, keyShapes: keys });
  writeFileSync(`${process.env.OUT}/${fam}-detail.json`, JSON.stringify(all, null, 1));
}
console.log('FAMCHECK ' + JSON.stringify(out));
await prisma.$disconnect();
