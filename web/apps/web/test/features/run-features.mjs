import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SECOND_TENANT,
  TENANT,
  compareBaseline,
  resetSavedLogins,
  runModule,
  startStack,
  stopStack,
  validateBundle,
  webRoot,
  wipeTenants,
} from './harness.mjs';
import { seedCatalogue } from './fixtures/catalogue.mjs';
import { purchaseInvoice } from './modules/purchaseInvoice.mjs';
import { purchaseReport } from './modules/purchaseReport.mjs';
import { salesReport } from './modules/salesReport.mjs';
import { stockReport } from './modules/stockReport.mjs';
import { orderReportRp } from './modules/orderReportRp.mjs';
import { purchaseReturn } from './modules/purchaseReturn.mjs';
import { salesOrder } from './modules/salesOrder.mjs';
import { salesInvoice } from './modules/salesInvoice.mjs';
import { salesReturn } from './modules/salesReturn.mjs';
import { settingsEffects } from './modules/settingsEffects.mjs';
import { usersRights } from './modules/usersRights.mjs';
import { companyOpen } from './modules/companyOpen.mjs';
import { yearCreate } from './modules/yearCreate.mjs';
import { companyMaster } from './modules/companyMaster.mjs';
import { cashBank } from './modules/cashBank.mjs';
import { cashBankReport } from './modules/cashBankReport.mjs';
import { contraEntry } from './modules/contraEntry.mjs';
import { fineJv } from './modules/fineJv.mjs';
import { orderCancel } from './modules/orderCancel.mjs';
import { balanceTransfer } from './modules/balanceTransfer.mjs';
import { partyOpening } from './modules/partyOpening.mjs';
import { tagOpening } from './modules/tagOpening.mjs';
import { tagStock } from './modules/tagStock.mjs';
import { dailyRate } from './modules/dailyRate.mjs';
import { itemOpening } from './modules/itemOpening.mjs';
import { tagCancel } from './modules/tagCancel.mjs';
import { stockAdjust } from './modules/stockAdjust.mjs';
import { employeeMaster } from './modules/employeeMaster.mjs';
import { taxMaster } from './modules/taxMaster.mjs';
import { autoItem } from './modules/autoItem.mjs';
import { groupMaster } from './modules/groupMaster.mjs';
import { books } from './modules/books.mjs';
import { voucherShell } from './modules/voucherShell.mjs';
import { productMaster } from './modules/productMaster.mjs';
import { addressMaster } from './modules/addressMaster.mjs';
import { partyMaster } from './modules/partyMaster.mjs';
import { tagPrint } from './modules/tagPrint.mjs';
import { itemMaster } from './modules/itemMaster.mjs';
import { wholesaleSale } from './modules/wholesaleSale.mjs';
import { dataRefresh } from './modules/dataRefresh.mjs';
import { accountLedger } from './modules/accountLedger.mjs';
import { huidReport } from './modules/huidReport.mjs';
import { dataBackup } from './modules/dataBackup.mjs';
import { gstReport } from './modules/gstReport.mjs';
import { approvalIssue } from './modules/approvalIssue.mjs';
import { approvalReturn } from './modules/approvalReturn.mjs';
import { approvalReportRp } from './modules/approvalReportRp.mjs';
import { dataImport } from './modules/dataImport.mjs';
import { sharedLookup } from './modules/sharedLookup.mjs';
import { lookupFocus } from './modules/lookupFocus.mjs';
import { hallmarkSale } from './modules/hallmarkSale.mjs';
import { webConditions } from './modules/webConditions.mjs';
import { changedVoucher, changedVoucherOther } from './modules/changedVoucher.mjs';
import { oldItemSales } from './modules/oldItemSales.mjs';
import { walkRepl } from './modules/walkRepl.mjs';
import { runSurface } from './surface/runner.mjs';

/**
 * Feature E2E runner (docs/handbook/web/testing.md §4a).
 *
 *   node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
 *
 * Env:
 *   FEATURE_E2E_MODULES   comma list of module ids (default: all)
 *   FEATURE_E2E_CASES     comma list of case ids to run (others are recorded "untested")
 *   FEATURE_E2E_EDITION   the edition the shop runs: L (default), a higher one, or ALL for no edition gate
 *   FEATURE_E2E_SHARD     one group of shards.json, or beyond-lite
 *   PARITY_API_PORT / PARITY_WEB_PORT / PARITY_TEST_PORT as for the other real-stack suites
 *
 * A shop runs Lite, so the suites do too. beyond-lite.json names the modules and cases about a screen Lite does not
 * have, and which screen; as Lite they are left out, and the group beyond-lite runs exactly those, without an edition
 * gate. Every case therefore runs in one of the two.
 *
 * Gate: every applicable case must pass, except cases listed in baseline.json (known defects, each with a gap
 * id). A new failure fails the run; a baseline case that now passes also fails the run until it is removed.
 */
const MODULES = [
  walkRepl,
  salesInvoice,
  purchaseInvoice,
  purchaseReport,
  salesReport,
  stockReport,
  orderReportRp,
  settingsEffects,
  usersRights,
  salesReturn,
  companyOpen,
  companyMaster,
  yearCreate,
  purchaseReturn,
  cashBank,
  cashBankReport,
  contraEntry,
  fineJv,
  salesOrder,
  orderCancel,
  balanceTransfer,
  partyOpening,
  tagOpening,
  tagStock,
  dailyRate,
  itemOpening,
  tagCancel,
  stockAdjust,
  employeeMaster,
  taxMaster,
  autoItem,
  groupMaster,
  books,
  voucherShell,
  productMaster,
  addressMaster,
  partyMaster,
  tagPrint,
  itemMaster,
  wholesaleSale,
  dataRefresh,
  accountLedger,
  huidReport,
  dataBackup,
  gstReport,
  approvalIssue,
  approvalReturn,
  approvalReportRp,
  dataImport,
  sharedLookup,
  lookupFocus,
  hallmarkSale,
  oldItemSales,
  webConditions,
  changedVoucher,
  changedVoucherOther,
];

const artifacts = resolve(webRoot, 'test-results/feature-e2e');
const baselinePath = resolve(webRoot, 'apps/web/test/features/baseline.json');
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
/**
 * FEATURE_E2E_SHARD=<name> runs one group of shards.json (parallel CI jobs, scripts/ci-local.mjs). Before anything
 * starts, every module must belong to exactly one shard, so a module added to MODULES but not to a shard fails every
 * shard job instead of silently never running.
 */
const BEYOND_LITE = 'beyond-lite';
function shardModules(name) {
  const { shards } = JSON.parse(
    readFileSync(resolve(webRoot, 'apps/web/test/features/shards.json'), 'utf8'),
  );
  const all = MODULES.map((m) => m.feature);
  const listed = Object.values(shards).flat();
  const missing = all.filter((f) => !listed.includes(f));
  const unknown = listed.filter((f) => !all.includes(f));
  const twice = listed.filter((f, i) => listed.indexOf(f) !== i);
  assert(
    !missing.length && !unknown.length && !twice.length,
    `shards.json must list every feature module exactly once: missing [${missing}], unknown [${unknown}], twice [${twice}]`,
  );
  if (name === BEYOND_LITE) return all;
  assert(shards[name], `unknown FEATURE_E2E_SHARD ${name}; shards: ${Object.keys(shards)}`);
  return shards[name];
}
const selected = new Set(
  process.env.FEATURE_E2E_SHARD
    ? shardModules(process.env.FEATURE_E2E_SHARD)
    : (process.env.FEATURE_E2E_MODULES ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
);
const onlyCases = process.env.FEATURE_E2E_CASES
  ? new Set(process.env.FEATURE_E2E_CASES.split(',').map((s) => s.trim()))
  : undefined;
const beyondLite = process.env.FEATURE_E2E_SHARD === BEYOND_LITE;
const edition = beyondLite ? 'ALL' : process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() || 'L';
// The harness and a few cases read the edition; empty means no edition gate.
process.env.FEATURE_E2E_EDITION = edition === 'ALL' ? '' : edition;
const beyond = JSON.parse(
  readFileSync(resolve(webRoot, 'apps/web/test/features/beyond-lite.json'), 'utf8'),
);
const isBeyond = (module, testCase) =>
  module.feature in beyond.modules || testCase.id in beyond.cases;
const caseIds = new Set(MODULES.flatMap((m) => m.cases.map((c) => c.id)));
const unknownBeyond = [
  ...Object.keys(beyond.modules).filter((f) => !MODULES.some((m) => m.feature === f)),
  ...Object.keys(beyond.cases).filter((id) => !caseIds.has(id)),
];
assert.deepEqual(unknownBeyond, [], 'beyond-lite.json names modules or cases that do not exist');
// A module split between Lite and beyond-lite has every T01-T18 group in the two together, not in each part.
const GROUPS = Array.from({ length: 18 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`);
const NOT_EVERY_GROUP = 'matrix must disposition every T01-T18 group';
const wholeModule = new Map(
  MODULES.map((m) => {
    const groups = new Set(m.cases.map((c) => c.group));
    return [m.feature, { size: m.cases.length, missing: GROUPS.filter((g) => !groups.has(g)) }];
  }),
);
const modules = MODULES.filter((m) => selected.size === 0 || selected.has(m.feature))
  .map((m) => ({
    ...m,
    cases: m.cases.filter((c) =>
      beyondLite ? isBeyond(m, c) : edition !== 'L' || !isBeyond(m, c),
    ),
  }))
  .filter((m) => m.cases.length);
assert(modules.length, 'no feature module selected');

const password = `E2e-${randomBytes(12).toString('hex')}!`;
process.env.FEATURE_E2E_PASSWORD = password;

let stack;
// A rejection outside a case (for example a page event handler that throws) would end the process before the
// finally block below runs, leaving the Next server and the database container behind. Stop them first.
process.on('unhandledRejection', async (reason) => {
  console.error('\nunhandled rejection:', reason);
  await stopStack(stack).catch(() => {});
  process.exit(1);
});
const report = { startedAt: new Date().toISOString(), modules: [] };
let gateProblems = [];
try {
  stack = await startStack({ artifacts });
  // One company for the whole run: every module adds its vouchers to it, as a shop's day would, so later modules
  // and the closing surface crawl see real business data rather than an empty company.
  await wipeTenants(stack.owner, [TENANT, SECOND_TENANT]);
  await seedCatalogue(stack, { password });
  resetSavedLogins();
  for (const module of modules) {
    console.log(`\n=== ${module.feature}: ${module.title} (${module.cases.length} cases) ===`);
    const { run, moduleDir, weak, finishProblem } = await runModule(stack, module, { onlyCases });
    const { summary } = validateBundle(moduleDir);
    const gate = compareBaseline(module.feature, run, beyondLite ? {} : baseline);
    report.modules.push({ feature: module.feature, summary, gate });
    console.log(
      `  -> applicable ${summary.applicableCases}, passed ${summary.counts?.passed}, failed ${summary.counts?.failed}, blocked ${summary.counts?.blocked}, untested ${summary.counts?.untested}; browser pass ${summary.browserBusinessPassPct}%`,
    );
    if (finishProblem) gateProblems.push(`${module.feature}: ${finishProblem}`);
    // A case that compares nothing proves nothing (caseChecks.mjs).
    gateProblems.push(...weak.map((line) => `${module.feature}: WEAK ${line}`));
    const whole = wholeModule.get(module.feature);
    const isPart = module.cases.length < whole.size;
    const errors = (summary.errors ?? []).filter((e) => !(isPart && e === NOT_EVERY_GROUP));
    if (isPart && whole.missing.length) errors.push(`${NOT_EVERY_GROUP}: ${whole.missing}`);
    gateProblems.push(...errors.map((e) => `${module.feature}: bundle: ${e}`));
    gateProblems.push(...gate.newFailures.map((id) => `${module.feature}: NEW failure ${id}`));
    gateProblems.push(
      ...gate.fixed.map(
        (id) => `${module.feature}: ${id} now passes — remove it from baseline.json`,
      ),
    );
    gateProblems.push(
      ...gate.missing.map((id) => `${module.feature}: baseline names unknown case ${id}`),
    );
  }
  // FEATURE_E2E_THEN_SURFACE=1: crawl every page on the data the modules just created (report-only).
  if (process.env.FEATURE_E2E_THEN_SURFACE === '1') {
    const { map } = await runSurface(stack, {
      out: resolve(webRoot, 'test-results/ui-surface-with-data'),
      sweep: process.env.SURFACE_SWEEP === '1',
      workers: Math.max(1, Number(process.env.SURFACE_WORKERS || 4)),
      label: 'with-data',
    });
    report.surfaceWithData = map.summary;
  }
} finally {
  report.finishedAt = new Date().toISOString();
  report.problems = gateProblems;
  writeFileSync(resolve(artifacts, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (stack) await wipeTenants(stack.owner, [TENANT, SECOND_TENANT]).catch(() => {});
  await stopStack(stack);
}
if (gateProblems.length) {
  console.error(`\nFEATURE_E2E_FAILED:\n- ${gateProblems.join('\n- ')}`);
  process.exit(1);
}
console.log('\nFEATURE_E2E_PASSED');
