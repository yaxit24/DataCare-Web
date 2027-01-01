import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { as } from './contraEntryShared.mjs';
import { changedPurchaseCases } from './changedPurchase.mjs';
import { changedScreenCases } from './changedScreens.mjs';
import { changedOtherCases } from './changedOther.mjs';
import { changedSaleCases } from './changedSale.mjs';
import { enterFillsToday, oldYearKeepsToday } from './voucherDateEnter.mjs';

/** E9: every voucher screen of Lite, one box changed after the save against the same voucher typed new. */
const caseOf = (feature) => (id, compare) => ({
  id: `${feature}.${id}`,
  group: 'T09',
  kind: 'mutation',
  source:
    'orchestration/PRACTICAL-TEST.md section 6, E9: a changed voucher holds what a fresh one holds',
  applicable: true,
  requiredEvidence: ['browser', 'expected', 'database', 'downstream'],
  run: async (ctx) => {
    const { found, idle, refused, left, asOnDesktop, volatile, tables, boxes } = await compare(
      ctx,
    ).catch((error) => {
      if (process.env.E9_SHOW) console.log(`${id}: ${error.stack}`);
      throw error;
    });
    if (process.env.E9_SHOW)
      console.log(
        JSON.stringify({ id, found, idle, refused, left, asOnDesktop, volatile, tables }),
      );
    assert.deepEqual(found, {}, 'cells a changed voucher kept from its first save');
    assert.ok(idle.length < boxes, 'the changes must move something');
    return {
      observation: `${boxes} boxes changed one at a time in ${id}: each voucher equals the one typed new, in ${tables.join(', ')}`,
      expected: 'no table differs, but for the columns two equal entries do not share either',
      database: { tables, volatile, idle, refused, left, asOnDesktop },
      downstream: { boxes },
    };
  },
});

const MODULES = 'web/apps/web/test/features/modules/';
const moduleOf = (feature, title, files, casesOf) => {
  const C = caseOf(feature);
  return {
    ...{ feature, title, defaultUser: as(USERS.admin.user) },
    inputs: ['changedVoucher', 'changedVoucherShared', 'changedBoxes', ...files].map(
      (name) => `${MODULES}${name}.mjs`,
    ),
    fixtureManifest: FIXTURE_MANIFEST,
    settingsManifest: { settings: 'as seedCompany provisions them' },
    cases: [
      ...casesOf(C),
      ...[
        ['T01', 'Each screen opens in its own module.'],
        ['T02', 'Each box is proved in the module of its screen.'],
        ['T03', 'No arithmetic of its own: two entries are compared.'],
        ['T04', 'No lookup of its own.'],
        ['T05', 'The rows are those of the screens used.'],
        ['T06', 'No mandatory field of its own.'],
        ['T07', 'Each save is proved in the module of its screen.'],
        ['T08', 'Each voucher module opens its own vouchers again.'],
        ['T10', 'Each delete is proved in the module of its screen.'],
        ['T11', 'No downstream report of its own.'],
        ['T12', 'Rights are proved in the module of each screen.'],
        ['T13', 'Two users: webConditions.mjs.'],
        ['T14', 'A refusing database: webConditions.routes.db.test.ts.'],
        ['T15', 'No setting changes this rule.'],
        ['T16', 'No print.'],
        ['T17', 'Shops apart: the tenant isolation tests.'],
        ['T18', 'A journey is these cases themselves.'],
      ].map(([group, reason]) => ({
        ...C(`${group.toLowerCase()}.not-applicable`, async () => ({})),
        group,
        kind: 'read-only',
        requiredEvidence: ['browser', 'expected'],
        applicable: false,
        reason,
      })),
    ],
  };
};

export const changedVoucher = moduleOf(
  'changed-voucher',
  'A changed voucher equals a fresh one (E9): Sales, Purchase, Wh Sales, Cash, Contra',
  ['changedSale', 'changedPurchase', 'changedScreens'],
  (C) => [...changedSaleCases(C), ...changedPurchaseCases(C), ...changedScreenCases(C)],
);

/** A part of its own on CI: together the two run past the time of one job. */
export const changedVoucherOther = moduleOf(
  'changed-voucher-other',
  'A changed voucher equals a fresh one (E9): Fine Jv, orders, returns, approvals, tags, openings',
  ['changedOther', 'changedScreens', 'voucherDateEnter'],
  (C) => [
    ...changedOtherCases(C),
    {
      ...C('date.enter-fills-today'),
      group: 'T02',
      kind: 'read-only',
      source:
        'DC_Main.cs:1561-1600 SetDate case 1, from mVchDate_KeyDown (TR_KR_ISU.cs:5687-5694) (B352)',
      requiredEvidence: ['browser', 'expected'],
      run: enterFillsToday,
    },
    {
      ...C('date.old-year-keeps-today-and-refuses'),
      group: 'T02',
      kind: 'mutation',
      source:
        'U492: in a year that is over a new voucher proposes today (MDI_FORM.cs:11138, TR_SALE.cs:14012) and Save refuses it (TR_SALE.cs:15060), nothing is written; the reports open on the last day of that year (decided by the Mac, 1 Jan 2027)',
      requiredEvidence: ['browser', 'expected', 'database', 'downstream'],
      run: oldYearKeepsToday,
    },
  ],
);
