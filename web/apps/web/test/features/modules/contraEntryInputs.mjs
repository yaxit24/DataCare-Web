/**
 * The files the Contra module's cases stand on, hashed into its run record (harness.mjs `inputsHash`). The list lives
 * beside the case files, not in the module, so the module does not grow with every file the screen gains.
 */
export const CONTRA_ENTRY_INPUTS = [
  'web/apps/web/app/(app)/txn/contra/page.tsx',
  'web/apps/api/src/modules/finance/contra.ts',
  'web/apps/api/src/modules/finance/contraClearing.ts',
  'web/apps/api/src/modules/finance/contraList.ts',
  'web/apps/api/src/modules/finance/contraVoucher.ts',
  'web/apps/api/src/routes/contra.ts',
  'web/apps/api/src/modules/finance/acBalance.ts',
  'web/apps/web/components/AcBalanceLabel.tsx',
  'web/apps/web/lib/acBalance.ts',
  'web/apps/web/lib/contraKeys.ts',
  'web/apps/api/src/modules/vouchers/list.ts',
  'web/apps/web/test/features/modules/contraEntry.mjs',
  'web/apps/api/src/modules/finance/contraLedger.ts',
  'web/apps/web/test/features/modules/contraEntryDirection.mjs',
  'web/apps/web/test/features/modules/contraEntryShared.mjs',
  'web/apps/web/test/features/modules/contraEntryKeys.mjs',
  'web/apps/web/test/features/modules/contraClockChecks.mjs',
  'web/apps/api/src/modules/finance/contraEntryClock.ts',
  'web/apps/web/components/ContraClock.tsx',
  'web/apps/web/components/ContraStepButtons.tsx',
  'web/apps/web/test/features/modules/contraEntryZoom.mjs',
  'web/apps/web/components/VoucherNumberKeys.tsx',
  'web/apps/web/lib/voucherZoom.ts',
];
