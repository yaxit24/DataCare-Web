import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GUARDED_COMMANDS, guardedCommandFor } from '@datacare/core';
import { buildApp } from '../src/app.js';
import { routePolicyFor } from '../src/modules/rbac/routePolicy.js';
import {
  canonicalJson,
  idempotencyGuardedRoutes,
  parseIdempotencyKey,
  requestSha256,
} from '../src/modules/shared/idempotency.js';

/**
 * N52 (G29, D18; LITE-MASTER-PLAN WP-04; web-conditions.md): the writes that must carry the Idempotency-Key guard, and
 * the pages that keep a key of their own. Restated here on purpose, independently of GUARDED_COMMANDS: removing a route
 * from that table, renaming its path, or a page dropping its key fails this file. Every other page's guarded write gets
 * its key from lib/api.ts (apps/web/test/saveCommand.test.ts).
 *
 * Every other voucher create route (a POST whose policy is a create right on a non-master, non-utility form) is
 * listed in NOT_YET_GUARDED, the WP-04 follow-up queue. A new voucher create route must be added to one of the two,
 * so it cannot appear unguarded without a decision; guarding a queued route means moving it to GUARDED.
 */
const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '../../web');

const PAGE_KEYS: Record<string, { page: string; sends: RegExp }> = {
  'POST /sales': {
    page: 'components/OrderAdvanceConfirm.tsx',
    sends: /postCommand<[^>]*>\(\s*'\/sales',\s*\{[^}]*\},\s*key\s*\)/,
  },
  'POST /wholesale-sales': {
    page: 'components/WholesaleVoucherForm.tsx',
    sends: /postCommand<[^>]*>\(\s*cfg\.endpoint,\s*body,\s*command\.key\s*\)/,
  },
  'POST /sales-orders': {
    page: 'app/(app)/txn/sales-order/page.tsx',
    sends:
      /postCommand<[^>]*>\(\s*`\/sales-orders\?\$\{scopeQuery\}`,\s*payload,\s*command\.key\s*\)/,
  },
  'POST /tour/issue': {
    page: 'components/ApprovalVoucherForm.tsx',
    sends:
      /postCommand<[^>]*>\(\s*returning \? '\/tour\/return' : '\/tour\/issue',\s*body,\s*command\.key,?\s*\)/,
  },
  'POST /tour/return': {
    page: 'components/ApprovalVoucherForm.tsx',
    sends:
      /postCommand<[^>]*>\(\s*returning \? '\/tour\/return' : '\/tour\/issue',\s*body,\s*command\.key,?\s*\)/,
  },
  'POST /stock/stock-adjust': {
    page: 'components/TagCancelForm.tsx',
    sends: /postCommand<[^>]*>\(\s*cfg\.endpoint,\s*body,\s*command\.key\s*\)/,
  },
  'POST /stock/tag-cancel': {
    page: 'components/TagCancelForm.tsx',
    sends: /postCommand<[^>]*>\(\s*cfg\.endpoint,\s*body,\s*command\.key\s*\)/,
  },
  'POST /receipts': {
    page: 'components/PaymentForm.tsx',
    sends: /postCommand<[^>]*>\(\s*ep,\s*singleBody,\s*command\.key\s*\)/,
  },
  'POST /payments': {
    page: 'components/PaymentForm.tsx',
    sends: /postCommand<[^>]*>\(\s*ep,\s*singleBody,\s*command\.key\s*\)/,
  },
  'POST /receipts/multi': {
    page: 'components/PaymentForm.tsx',
    sends: /postCommand<[^>]*>\(\s*`\$\{ep\}\/multi`,[\s\S]*?command\.key,?\s*\)/,
  },
  'POST /payments/multi': {
    page: 'components/PaymentForm.tsx',
    sends: /postCommand<[^>]*>\(\s*`\$\{ep\}\/multi`,[\s\S]*?command\.key,?\s*\)/,
  },
  'POST /order-cancel': {
    page: 'app/(app)/txn/order-cancel/page.tsx',
    sends: /postCommand<[^>]*>\(\s*'\/order-cancel',\s*body,\s*command\.key\s*\)/,
  },
  'POST /fine-jv': {
    page: 'app/(app)/txn/fine-jv/page.tsx',
    sends: /postCommand<[^>]*>\(\s*'\/fine-jv',\s*body,\s*command\.key\s*\)/,
  },
  'POST /ac-opbl': {
    page: 'app/(app)/txn/ac-opbl/page.tsx',
    sends: /postCommand<[^>]*>\(\s*'\/ac-opbl',[\s\S]*?command\.key,?\s*\)/,
  },
  'POST /stock/tag-opening': {
    page: 'app/(app)/txn/tag-opening/page.tsx',
    sends: /postCommand<[^>]*>\(\s*'\/stock\/tag-opening',\s*body,\s*command\.key\s*\)/,
  },
  'POST /utilities/data-import/lite/apply': {
    page: 'app/(app)/utilities/data-import/page.tsx',
    sends:
      /postCommand<[^>]*>\(\s*'\/utilities\/data-import\/lite\/apply',[\s\S]*?command\.key,?\s*\)/,
  },
};

/** Create, change and delete of every Lite voucher and master, and the two sheets saved as a whole. */
const family = (create: string, one = create, param = 'vchNo') => [
  `POST ${create}`,
  `PUT ${one}/:${param}`,
  `DELETE ${one}/:${param}`,
];
const GUARDED = [
  ...[
    '/sales',
    '/wholesale-sales',
    '/sales-orders',
    '/sales-returns',
    '/purchases',
    '/purchase-returns',
    '/tour/return',
    '/fine-jv',
    '/contra',
    '/receipts',
    '/receipts/multi',
    '/payments',
    '/payments/multi',
    '/order-cancel',
    '/stock/stock-adjust',
    '/stock/tag-cancel',
    '/stock/tag-opening',
  ].flatMap((url) => family(url)),
  ...family('/tour/issue', '/tour'),
  ...['party', 'address', 'item', 'group', 'product', 'tax', 'employee', 'books'].flatMap((name) =>
    family(`/masters/${name}-master`, undefined, 'code'),
  ),
  'PUT /stock/item-opening/type/:type',
  'DELETE /stock/item-opening/type/:type',
  'POST /ac-opbl',
  'DELETE /ac-opbl/:acCode',
  'POST /daily-rate',
  'DELETE /daily-rate',
  'POST /utilities/data-import/lite/apply',
  ...['party', 'address', 'item'].map((name) => `POST /masters/${name}-master/excel-import`),
];

/** WP-04 follow-ups, in the plan's order first (Contra, Sales, Sales Order, ... Tag Cancel), then the rest. */
const NOT_YET_GUARDED = [
  // Naturally idempotent: it inserts a balance group's pair once and updates it on every later run (OpStk_Val).
  'POST /ac-opbl/contra-opening',
  'POST /bill-to-bill/settle',
  'POST /bullion-sales',
  'POST /bullion/booking',
  'POST /card-receipts',
  'POST /consignment-purchases',
  'POST /dhrn/interest',
  'POST /dhrn/issue',
  'POST /dhrn/receipt',
  'POST /e-credit-notes',
  'POST /e-invoices',
  'POST /employee-jv',
  'POST /estimate',
  'POST /finance/gold-book',
  'POST /finance/location-amount',
  'POST /finance/vp-adjustment',
  'POST /fine-sale',
  'POST /inout/fine',
  'POST /journal',
  'POST /karigar/issue',
  'POST /karigar/receive',
  'POST /labour-invoice',
  'POST /ledger-adjust',
  'POST /loan/issue',
  'POST /loan/received',
  'POST /melting',
  'POST /members',
  'POST /members/points',
  'POST /mfg/issue',
  'POST /mfg/jobwork-issue',
  'POST /mfg/jobwork-receive',
  'POST /mfg/order-issue',
  'POST /mfg/receive',
  'POST /old-item-sales',
  'POST /other-commission',
  'POST /other-income',
  'POST /other-purchase',
  'POST /purchase-quotations',
  'POST /rate-cut',
  'POST /receipts/batch',
  'POST /repair-customer-issues',
  'POST /repair-karigar-issues',
  'POST /repair-karigar-receipts',
  'POST /repair-receipts',
  'POST /sales-quotations',
  'POST /sales/vp-parcel',
  'POST /sales/wholesale-sale-return',
  'POST /scheme/enroll',
  'POST /scheme/gold-adjust',
  'POST /scheme/installment',
  'POST /scheme/maturity',
  'POST /scheme/opening',
  'POST /stock/counter-transfer',
  'POST /stock/in',
  'POST /stock/item-lot',
  'POST /stock/item-opening',
  'POST /stock/out',
  'POST /stock/physical-stock',
  'POST /stock/stone-dm-cf',
  'POST /stock/tag-adjust',
  'POST /stock/tag-split',
  'POST /stock/tag-transfer',
  'POST /stock/tag-weight-diff',
  'POST /stock/tags',
  'POST /tour-orders',
  'POST /tour-sales',
  // Approval bill = Sales Invoice import + save in one createSale transaction; queued with POST /sales.
  'POST /tour/:vchNo/bill',
  'POST /wholesale-quotations',
];

const routePattern = /\b(?:app|server)\.(post)\(\s*(['"`])([^'"`]+)\2/g;

/** POST routes whose policy is a create right on a voucher form (not a master, `@master` or a utility). */
/**
 * Creates that are not vouchers and are replay-safe by their own rule: a Balance TrFr run deletes and rewrites its
 * dataset in the Transfer Year (BtmSchm.cs:2764, :2932), so a replayed request leaves the same rows (WP-23, cases.md
 * retry.duplicate-request). The refused datasets write nothing.
 */
const REPLAY_SAFE = new Set([
  'POST /balance-transfer/ac-balance',
  'POST /balance-transfer/item-stock',
  'POST /balance-transfer/tag-stock',
  'POST /balance-transfer/sales-order',
  'POST /balance-transfer/approval',
  // Bill Os Trfr, Bill Orna Isu and Item Lot Trfr (G207-G209) count and write nothing, like Tag Stock, Sales Order and
  // Approval.
  'POST /balance-transfer/bill-os',
  'POST /balance-transfer/bill-orna-isu',
  'POST /balance-transfer/item-lot',
  // Wh Sales F1 touch master (TR_WH_SALE.cs:10345-10382): an upsert of one TOUCH_MAST cell; a replay writes the same row.
  'POST /wholesale-sales/touch',
  // Purchase's F1 on Touch, West % and LRate (TR_PURC.cs:6481-6518): the same upsert.
  'POST /purchases/touch',
  // Sales' PAN box (SAL-451, TR_SALE.cs:20367-20378): fills a blank AC_PANNO only, so a replay writes nothing.
  'POST /sales/party-pan',
  // Tag Print's Save (TPR-030, UT_TAG_PRINT.cs:5051-5074): sets the typed values on tags that exist and adds no row;
  // a replay writes the same values.
  'POST /stock/tag-print-screen/hm-update',
]);

function voucherCreateRoutes(): string[] {
  const routeDir = resolve(here, '../src/routes');
  const found = new Set<string>();
  for (const file of [
    resolve(here, '../src/app.ts'),
    ...readdirSync(routeDir)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => resolve(routeDir, name)),
  ]) {
    for (const match of readFileSync(file, 'utf8').matchAll(routePattern)) {
      const policy = routePolicyFor('POST', match[3]!);
      if (
        policy?.kind === 'form' &&
        policy.action === 'create' &&
        // A utility that writes business data in one command (Data Import) is listed in GUARDED by name.
        (!/^(Masters\/|Utilities\/|@master$)/.test(String(policy.form)) ||
          GUARDED.includes(`POST ${match[3]}`)) &&
        !REPLAY_SAFE.has(`POST ${match[3]}`)
      )
        found.add(`POST ${match[3]}`);
    }
  }
  return [...found].sort();
}

describe('N52 Idempotency-Key route policy', () => {
  it('guards exactly the listed writes, and every other voucher create is queued', () => {
    const declared = GUARDED_COMMANDS.map((route) => `${route.method} ${route.url}`).sort();
    expect(declared).toEqual([...GUARDED].sort());
    const creates = voucherCreateRoutes();
    for (const route of GUARDED.filter((entry) => entry.startsWith('POST ')))
      expect(creates).toContain(route);
    expect(NOT_YET_GUARDED.filter((route) => GUARDED.includes(route))).toEqual([]);
    expect(creates.filter((route) => !GUARDED.includes(route)).sort()).toEqual(
      [...NOT_YET_GUARDED].sort(),
    );
  });

  it('knows a request by its address: a literal path before a parameter, any query, no other route', () => {
    const urlOf = (method: string, path: string) => guardedCommandFor(method, path)?.url;
    expect(urlOf('PUT', '/tour/return/00001?coBook=TRR')).toBe('/tour/return/:vchNo');
    expect(urlOf('PUT', '/tour/00001')).toBe('/tour/:vchNo');
    expect(urlOf('delete', '/receipts/multi/00001')).toBe('/receipts/multi/:vchNo');
    expect(urlOf('POST', '/sales-orders?coBook=SOR')).toBe('/sales-orders');
    for (const [method, path] of [
      ['GET', '/sales/00001'],
      ['POST', '/sales/print-files/default'],
      ['PUT', '/sales/'],
      ['POST', '/tour/00001/bill'],
      ['POST', '/masters/party-master/P1/photo'],
    ] as const)
      expect(urlOf(method, path), `${method} ${path}`).toBeUndefined();
  });

  it('wraps every guarded route as the app registers it', async () => {
    const app = await buildApp({ prisma: {} as never, secret: 'idempotency-policy-test-secret' });
    try {
      await app.ready();
      expect([...idempotencyGuardedRoutes(app)].sort()).toEqual([...GUARDED].sort());
    } finally {
      await app.close();
    }
  });

  it.each(Object.entries(PAGE_KEYS))('the page behind %s sends the draft key', (_route, sender) => {
    const source = readFileSync(resolve(web, sender.page), 'utf8');
    expect(source).toMatch(/useIdempotencyKey\(\)/);
    expect(source).toMatch(sender.sends);
    expect(source).toMatch(/command\.renew\(\)/);
  });

  it('accepts only 1-128 visible ASCII characters as a key', () => {
    expect(parseIdempotencyKey('0b8e3b9e-2f5c-4a43-9f43-6d1c2f0a9b11')).toBe(
      '0b8e3b9e-2f5c-4a43-9f43-6d1c2f0a9b11',
    );
    expect(parseIdempotencyKey('k'.repeat(128))).toBe('k'.repeat(128));
    for (const bad of ['', 'k'.repeat(129), 'with space', 'tab\t', 'é', undefined, ['a', 'b']])
      expect(parseIdempotencyKey(bad as never)).toBeNull();
  });

  it('hashes the request independently of key order, and binds user, scope, route and body', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }], z: undefined })).toBe(
      '{"a":[{"c":null,"d":2}],"b":1}',
    );
    const base = {
      method: 'POST',
      route: '/receipts',
      actor: 'clerk',
      coCode: '01',
      lcCode: '01',
      coYear: '2026-2027',
      body: { amount: 10, partyAc: 'C1' },
    };
    const hash = requestSha256(base);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(requestSha256({ ...base, body: { partyAc: 'C1', amount: 10 } })).toBe(hash);
    for (const changed of [
      { actor: 'other' },
      { coCode: '02' },
      { lcCode: '02' },
      { coYear: '2025-2026' },
      { route: '/payments' },
      { body: { amount: 11, partyAc: 'C1' } },
      { params: { vchNo: '00001' } },
      { query: { coBook: 'RCT' } },
    ])
      expect(requestSha256({ ...base, ...changed })).not.toBe(hash);
  });
});
