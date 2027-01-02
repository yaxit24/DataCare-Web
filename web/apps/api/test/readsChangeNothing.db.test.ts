import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkDataRefresh } from '../src/modules/utilities/dataRefreshCommand.js';
import { allRoutes } from './support/allRoutes.js';
import { NEXT, YEAR, openEveryWayShop } from './support/everyWayShop.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';
import type { Shop } from './support/wholeDay.js';

/**
 * S1: a shop that can only be read keeps every GET (modules/platform/shopState.ts), so no GET may save. Every read a
 * Lite shop has is asked on a shop with vouchers of every kind, with the parameters reads take, and afterwards
 * every table of the shop is as it was.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
/** A new sign-in, and scratch rows of a label or stock print. */
const MAY_CHANGE = new Set(['TAG_PRINT_DATA', 'TAG_STOCK_PRINT', 'auth_session']);

/**
 * Reads this walk does not reach: each wants more than a book, a voucher, a party, an item and a period (a picture, a
 * pending line, an upload, a question of its own), or the right of a higher edition. A search of their source on
 * 1 January 2027 found no write.
 */
const NOT_REACHED = new Set([
  '/signup', // its years and states are constants; 404 where there is one shop
  '/reports/gst-report',
  '/reports/gst-report/export.csv',
  '/reports/gst-report/export.xlsx',
  '/reports/gst-report/export.pdf',
  '/reports/gst-report/print',
  '/reports/account-ledger/main-ac-summ/export.pdf',
  '/reports/huid',
  '/reports/huid/export.csv',
  '/reports/huid/export.xlsx',
  '/reports/huid/export.pdf',
  '/reports/stock-report/movements',
  '/reports/stock-report/item-ledger',
  '/reports/stock-report/item-ledger.pdf',
  '/reports/stock-report/item-ledger.xlsx',
  '/reports/tag-stock/checks',
  '/reports/:report/filters',
  '/admin/users/:loginName/form-rights',
  '/admin/form-catalog',
  '/masters/address-master/:code',
  '/masters/party-master/help/:kind',
  '/masters/party-master/copy/:kind',
  '/backup/restore/uploads/:id',
  '/purchases/invoice',
  '/stock/tag-print-screen/lookups/:kind',
  '/stock/tag-image',
  '/sales/settlement-accounts',
  '/sales/approval-import',
  '/sales-orders/settlement-accounts',
  '/sales-orders/designs',
  '/sales-orders/design-image',
  '/sales-orders/:vchNo/image',
  '/sales-returns/import',
  '/sales-returns/source-items',
  '/sales-returns/tag-stones',
  '/sales-returns/:vchNo/incoming-labour-replay-state',
  '/vouchers/neighbour',
  '/wholesale-sales/approval-import',
  '/wholesale-sales/quotation-import',
  '/tour-sales/:vchNo',
  '/tour/image',
  '/tour/return/design-help',
  '/tour/return/pending-tags',
  '/tour/return/source',
  '/tour/return/image',
  '/tour/design-help',
  '/tour/tag-rate',
]);

(enabled ? describe : describe.skip)('a read changes nothing', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await openEveryWayShop('reads-change-nothing');
  }, 300_000);
  afterAll(() => shop?.close());

  it('every GET of a Lite shop leaves every table as it was', async () => {
    const vouchers = await shop.rows<{ b: string; y: string; v: string }>(
      `SELECT "CO_BOOK" b,"CO_YEAR" y,min("VCH_NO") v FROM "AC_DATA" WHERE tenant_id=$1 GROUP BY 1,2`,
    );
    const tags = await shop.rows<{ t: string; i: string }>(
      `SELECT DISTINCT "TAG_NO" t,"IT_CODE" i FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY 1,2`,
    );
    const [tag] = tags;
    const of: Record<string, string> = {
      acCode: 'CUST1',
      itCode: tag?.i ?? 'ORG',
      tagNo: tag?.t ?? '1',
      coCode: '01',
      entity: 'items',
      name: 'items',
      report: 'sales-register',
      loginName: 'dayshop',
      vchNo: '00001',
      code: '01',
      type: 'A',
    };
    const period = 'from=2025-04-01&to=2026-03-31';
    const first = async (table: string, column: string) =>
      (
        await shop.rows<{ c: string }>(
          `SELECT max("${column}") c FROM "${table}" WHERE tenant_id=$1 AND "${column}" <> ''`,
        )
      )[0]?.c ?? '1';
    const codes: Record<string, string> = {
      employee: await first('EMP_MAST', 'EMP_CODE'),
      tax: await first('TAX_MAST', 'TAX_CODE'),
      address: await first('ADD_MAST', 'AC_CODE'),
      group: await first('GROUP_MAST', 'GR_CODE'),
      product: await first('PRODUCT_MAST', 'PR_CODE'),
      party: 'CUST1',
      books: 'SL',
      item: 'ORG',
    };
    const books = await shop.rows<{ b: string }>(
      `SELECT min("CO_BOOK") b FROM "BOOK_DATA" WHERE tenant_id=$1 GROUP BY "MAIN_BOOK"`,
    );
    /** What single reads ask for by name. */
    const own: Record<string, string> = {
      '/purchases/item-info': 'itCode=ORG&date=2026-03-30',
      '/stock/stock-adjust/lots': 'kind=tag',
    };
    const kinds: Record<string, string> = {
      '/masters/party-master/taken/:kind': 'mobile',
      '/stock/item-opening/type/:type': 'G',
    };
    const fill = (path: string, more: Record<string, string> = {}) =>
      path.replace(/:([A-Za-z]+)/g, (_all, key: string) =>
        encodeURIComponent(more[key] ?? of[key] ?? '1'),
      );
    const routes = (await allRoutes()).filter(
      (route) =>
        route.method === 'GET' &&
        route.lite &&
        route.path !== '/backup' &&
        !route.path.endsWith('/checks/:id') &&
        !NOT_REACHED.has(route.path),
    );
    const before = await snapshotTenant(shop.owner, shop.tenantId);
    const answered = new Set<string>();
    const broken: string[] = [];
    await shop.openYear(YEAR);
    const ask = async (path: string, url: string) => {
      const { status, body } = await shop.call('GET', url);
      if (status === 200) answered.add(path);
      if (status >= 500) broken.push(`${url}: ${status} ${String(body).slice(0, 120)}`);
    };
    for (const { path } of routes) {
      const master = /^\/masters\/(\w+)-master\/:code$/.exec(path)?.[1];
      const url = fill(path, {
        ...(master ? { code: codes[master] ?? '1' } : {}),
        ...(kinds[path] ? { kind: kinds[path], type: kinds[path] } : {}),
      });
      await ask(path, own[path] ? `${url}?${own[path]}` : url);
      if (path.includes(':vchNo'))
        for (const { b, y, v } of vouchers)
          if (!answered.has(path))
            await ask(path, `${fill(path, { vchNo: v })}?coBook=${b}&coYear=${y}`);
      const queries = [
        period,
        'fromDate=2025-04-01&toDate=2026-03-31',
        'fromDate=2025-04-01&toDate=2026-03-31&acCode=CUST1',
        'date=2026-03-30',
        `coBook=SL&coYear=${YEAR}&vchNo=00001`,
        // Every tag: some reads answer only for one that is still in stock.
        ...tags.map(
          ({ t, i }) => `coYear=${YEAR}&acCode=CUST1&itCode=${i}&tagNo=${t}&vchDate=2026-03-30`,
        ),
        ...books.flatMap(({ b }) => [
          `coBook=${b}&coYear=${YEAR}`,
          `coBook=${b}`,
          `coBook=${b}&coYear=${YEAR}&vchNo=00001`,
          `coCode=01&lcCode=01&coYear=${YEAR}&coBook=${b}`,
          `bookCode=${b}&coYear=${YEAR}&vchNo=00001`,
        ]),
      ];
      for (const query of queries) if (!answered.has(path)) await ask(path, `${url}?${query}`);
    }
    // The two checks of Data Refresh that keep no record of a run, now the server command's (owner decision, 2 Jan 2027).
    const runtime = new PrismaClient();
    try {
      for (const id of ['data-refresh-stock', 'data-refresh-old-field'])
        expect(
          await checkDataRefresh(
            runtime,
            { tenantId: shop.tenantId, coCode: '01', lcCode: '01', coYear: YEAR },
            id,
          ),
        ).toMatchObject([{ id }]);
    } finally {
      await runtime.$disconnect();
    }
    const { added, removed } = diffTenant(before, await snapshotTenant(shop.owner, shop.tenantId));
    const changed = new Set([...Object.keys(added), ...Object.keys(removed)]);
    expect([...changed].filter((table) => !MAY_CHANGE.has(table))).toEqual([]);
    expect(broken).toEqual([]);
    // A new read either answers here or is added to the list above, by somebody who looked at it.
    expect(routes.filter((route) => !answered.has(route.path)).map((r) => r.path)).toEqual([]);
  }, 300_000);
});
