import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { as } from './contraEntryShared.mjs';
import { changedPurchaseCases } from './changedPurchase.mjs';
import { changedScreenCases } from './changedScreens.mjs';
import { changedStockCases } from './changedStock.mjs';
import { changedSaleCases } from './changedSale.mjs';

/** E9: every voucher screen of Lite, one box changed after the save against the same voucher typed new. */
const C = (id, compare) => ({
  id: `changed-voucher.${id}`,
  group: 'T09',
  kind: 'mutation',
  source:
    'orchestration/PRACTICAL-TEST.md section 6, E9: a changed voucher holds what a fresh one holds',
  applicable: true,
  requiredEvidence: ['browser', 'expected', 'database', 'downstream'],
  run: async (ctx) => {
    const { found, idle, refused, left, asOnDesktop, volatile, tables, boxes } = await compare(ctx);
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

export const changedVoucher = {
  feature: 'changed-voucher',
  title: 'A changed voucher equals a fresh one (E9)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/test/features/modules/changedVoucher.mjs',
    'web/apps/web/test/features/modules/changedVoucherShared.mjs',
    'web/apps/web/test/features/modules/changedSale.mjs',
    'web/apps/web/test/features/modules/changedPurchase.mjs',
    'web/apps/web/test/features/modules/changedBoxes.mjs',
    'web/apps/web/test/features/modules/changedScreens.mjs',
    'web/apps/web/test/features/modules/changedStock.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { settings: 'as seedCompany provisions them' },
  cases: [
    ...changedSaleCases(C),
    ...changedPurchaseCases(C),
    ...changedScreenCases(C),
    ...changedStockCases(C),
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
