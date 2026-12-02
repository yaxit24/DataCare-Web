/**
 * The files the Fine Jv module's cases stand on, hashed into its run record (harness.mjs `inputsHash`). The list lives
 * beside the case files, not in the module, so the module does not grow with every file the screen gains.
 */
export const FINE_JV_INPUTS = [
  'web/apps/web/test/features/faults.mjs',
  'web/apps/api/src/modules/vouchers/version.ts',
  'web/apps/web/app/(app)/txn/fine-jv/page.tsx',
  'web/apps/api/src/modules/finance/fineJv.ts',
  'web/apps/api/src/modules/finance/contraVoucher.ts',
  'web/apps/api/src/modules/finance/journal.ts',
  'web/apps/api/src/routes/fineJv.ts',
  'web/apps/api/src/routes/txn.ts',
  'web/apps/api/src/modules/finance/acBalance.ts',
  'web/apps/api/src/modules/finance/fineJvList.ts',
  'web/apps/api/src/modules/vouchers/list.ts',
  'web/apps/web/components/AcBalanceLabel.tsx',
  'web/apps/web/components/FineJvF1List.tsx',
  'web/apps/web/lib/acBalance.ts',
  'web/apps/web/lib/contraKeys.ts',
  'web/apps/web/test/features/fixtures/catalogue.mjs',
  'web/apps/web/test/features/modules/fineJv.mjs',
  'web/apps/web/lib/fineJvList.ts',
  'web/apps/web/test/features/fixtures/legacyVouchers.mjs',
  'web/apps/web/test/features/modules/fineJvScreen.mjs',
  'web/apps/web/test/features/modules/fineJvShared.mjs',
  'web/apps/web/test/features/modules/fineJvHeader.mjs',
  'web/apps/web/test/features/modules/contraClockChecks.mjs',
  'web/apps/api/src/modules/finance/contraEntryClock.ts',
  'web/apps/web/components/ContraClock.tsx',
  'web/apps/web/components/ContraStepButtons.tsx',
];
