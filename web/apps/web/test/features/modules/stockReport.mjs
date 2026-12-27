import { USERS } from '../fixtures/catalogue.mjs';
import { OWN_COMPANY_RIGHTS, ownCompanyRights } from './companyRights.mjs';
import * as data from './stockReportData.mjs';
import { dataCases } from './stockReportCases.mjs';
import { moreCases } from './stockReportMoreCases.mjs';
import { focusCases } from './stockReportFocusCases.mjs';
import { printCases } from './stockReportPrintCases.mjs';
import { notRunCases } from './stockReportNotRun.mjs';
import { stockReportNewYearCases } from './stockReportNewYear.mjs';

/**
 * Feature: Report -> Stock Report (desktop RP_STOCK, web /reports/stock-report).
 *
 * RP_STOCK is a READ-ONLY report (MDI_FORM.cs:8881-8890). Every figure is the sum of signed MAIN_STOCK movements
 * (RP_STOCK.cs:4284: Opening = VCH_DATE < FROM, Closing = every signed movement to TO), so the cases read the
 * movements the real screens write. stockReportData.mjs saves the movement table of
 * orchestration/work/WP-16/cases.md section 1 through the real Item Opening, Tag Opening, Purchase, Sales, Sales
 * Return, Purchase Return, Stock Adjust, Tag Cancel and Approval Issue screens, in a location of its own so the
 * worked totals hold exactly; the counter transfer (Tag Transfer is not a Lite menu) is the one fixture insert.
 * The API layer (every dimension, filter, drill-down, rights, tenant and year scope) is proven by
 * apps/api/test/stockReport.db.test.ts, which computes its figures from the same rows.
 *
 * The open-time behaviour is covered too (stockReportEntryCases.mjs): the company metal type, the future-dated warning
 * and the View right; since WP-R1 (U129) stockReportFocusCases.mjs covers the cursor opening in From (RP_STOCK.cs:3717, :4262). The InOut item picker's All button (U235, WP-R1G; RP_STOCK.cs:2177,
 * :6061-6071) is covered by entry.item-picker-all-button in stockReportZoomCases.mjs. The print content of each dimension (WP-R1H, G112:
 * GroupStkRpt, ProdStkRpt, ItemStkRpt, TableStkGwtRpt, SafeStkSumm) is read back in output.group-print there.
 *
 * The data set is built by the first case that needs it and removed after the last case that runs.
 */

const rightsCase = {
  id: 'stock-report.rights.own-company-rows',
  group: 'T11',
  kind: 'refusal',
  source: OWN_COMPANY_RIGHTS,
  applicable: true,
  requiredEvidence: ['browser', 'expected', 'database'],
  run: (ctx) =>
    ownCompanyRights(ctx, {
      login: data.at(USERS.printViewer.user),
      lc: data.LC,
      main: 'Report',
      sub: 'Stock Report',
      href: '/reports/stock-report',
      probe: '/api/reports/stock-report/defaults',
    }),
};
const cases = [...dataCases, ...moreCases, ...focusCases, ...printCases, rightsCase];
// Every case signs in at the stock-report location, which must exist before the first sign-in.
for (const c of cases) {
  const body = c.run;
  c.run = async (ctx) => {
    await data.ensureProvisioned(ctx);
    return body(ctx);
  };
}

// The location, its vouchers and masters are removed after the last case that runs (all of them, or the
// FEATURE_E2E_CASES subset), and the tenant is proven to be back to the row counts it had.
const selected = process.env.FEATURE_E2E_CASES
  ? new Set(process.env.FEATURE_E2E_CASES.split(',').map((id) => id.trim()))
  : null;
const last = cases.filter((c) => !c.blocked && (!selected || selected.has(c.id))).at(-1);
if (last) {
  const body = last.run;
  last.run = async (ctx) => {
    try {
      return await body(ctx);
    } finally {
      const { leaked } = await data.teardown(ctx);
      if (leaked?.length)
        throw new Error(`the stock-report data set left rows behind: ${leaked.join('; ')}`);
    }
  };
}

export const stockReport = {
  feature: 'stock-report',
  title: 'Reports -> Stock Report (RP_STOCK)',
  defaultUser: data.at(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/reports/stock-report/page.tsx',
    'web/apps/web/app/(app)/reports/stock-report/useStockReport.ts',
    'web/apps/web/app/(app)/reports/stock-report/StockGrids.tsx',
    'web/apps/web/app/(app)/reports/stock-report/types.ts',
    'web/apps/api/src/modules/reports/stockReport/index.ts',
    'web/apps/api/src/modules/reports/stockReport/excel.ts',
    'web/apps/api/src/modules/reports/stockReport/parse.ts',
    'web/apps/api/src/modules/reports/stockReport/sql.ts',
    // G120: the InOut print's ItemLedger page (output.item-ledger-print reads its sections back).
    'web/apps/api/src/modules/reports/stockReport/itemLedgerPrint.ts',
    'web/apps/api/src/modules/shared/carriedStock.ts',
    // The new-year case changes the carried opening on Item Opening and reads the report again (IOP-032).
    'web/apps/api/src/modules/stock/itemOpening.ts',
    'web/apps/web/test/features/modules/stockReportNewYear.mjs',
    'web/apps/api/src/routes/stockReport.ts',
    'web/apps/web/test/features/modules/stockReport.mjs',
    'web/apps/web/test/features/modules/companyRights.mjs',
    'web/apps/web/test/features/modules/stockReportData.mjs',
    'web/apps/web/test/features/modules/stockReportScreen.mjs',
    'web/apps/web/test/features/modules/stockReportCases.mjs',
    'web/apps/web/test/features/modules/stockReportMoreCases.mjs',
    'web/apps/web/test/features/modules/stockReportFlows.mjs',
    'web/apps/web/test/features/modules/stockReportEntryCases.mjs',
    'web/apps/web/test/features/modules/stockReportFocusCases.mjs',
    'web/apps/web/test/features/modules/stockReportZoomCases.mjs',
    'web/apps/web/app/(app)/reports/stock-report/ItemPicker.tsx',
    'web/apps/web/app/(app)/reports/stock-report/CodeBox.tsx',
    // U149: the Design box's help over MAIN_STOCK (lookup entity stock-designs).
    'web/apps/api/src/modules/reports/stockHelp.ts',
    'web/apps/web/test/features/modules/stockReportNotRun.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: {
    base: `seedCompany provisions location ${data.LC}; masters (items ZRNG, ZCHN, ZBWL, groups, products, counters, parties) by insert; vouchers M1..M19 through the real screens, counter transfer by insert`,
  },
  settingsManifest: {
    companySettings:
      'catalogue defaults (STK_RPT_TYPE blank = net); no setting is changed unless a case says so',
  },
  // The new-year case builds its own Transfer Year on company 01's base location, not the data set above.
  cases: [...cases, ...notRunCases(cases.map((c) => c.id)), ...stockReportNewYearCases],
};
