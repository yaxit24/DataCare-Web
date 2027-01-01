import type { ShopConfigKind } from '@datacare/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saveShopConfigTx } from '../src/modules/shopConfig/shopConfig.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';
import { openShop, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  bill1,
  PERIOD1,
  retailDay,
  YEAR,
  type Step,
} from './support/wholeDayRetail.js';

/**
 * S9a: the values of a shop's own fields go with every document. One shop, one day over the real routes; each case ends with
 * the values read back through the route the screen uses.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const HEAD = { finish: 'Matt', promised: '2026-04-02' };
const LINE = { stamp: 'K-17', turns: 3 };

(enabled ? describe : describe.skip)('S9a: own values go with every document', () => {
  let shop: Shop;
  let steps: Step[] = [];

  const config = (kind: ShopConfigKind, key: string, value: unknown, expectedVersion = 0) =>
    withTxBudget(shop.owner as never, shop.tenantId, 'voucher', ((tx: never) =>
      saveShopConfigTx(
        tx,
        { tenantId: shop.tenantId, coCode: '01' },
        { kind, key, value, expectedVersion, operator: 'OWNER' },
      )) as never);
  const field = (label: string, type: string, more = {}) => ({
    label,
    type,
    order: 1,
    show: ['screen'],
    ...more,
  });
  /** What stands in the column, for what no route shows. */
  const stored = (table: string, where: string) =>
    shop.rows<Json>(`SELECT "custom" FROM "${table}" WHERE tenant_id=$1 AND ${where}`);
  const upTo = async (name: string) => {
    while (steps.length) {
      const step = steps.shift()!;
      await step.run();
      if (step.name === name) return;
    }
    throw new Error(`no step ${name}`);
  };

  beforeAll(async () => {
    shop = await openShop('own-values', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    steps = retailDay(shop, new DayBooks(shop, PERIOD1));
    await config(
      'own-field',
      'voucher/finish',
      field('Finish', 'list', { choices: ['Matt', 'Shiny'] }),
    );
    await config('own-field', 'voucher/promised', field('Promised on', 'date'));
    await config('own-field', 'line/stamp', field('Stamp', 'text'));
    await config('own-field', 'line/turns', field('Turns', 'number'));
  }, 120_000);
  afterAll(async () => shop?.close());

  it('a sale: save, open, edit with and without a word about them, take one away, refuse a wrong one', async () => {
    await upTo('Sales Order of 8 g with an advance of 20000 in cash');
    const body = bill1.body() as Json;
    const url = '/sales/00001';
    const read = () => shop.ok('GET', `${url}?coBook=SL`);
    await shop.ok('POST', '/sales', {
      ...body,
      own: HEAD,
      lines: body.lines.map((line: Json) => ({ ...line, own: LINE })),
    });
    const first = await read();
    expect(first.own).toEqual(HEAD);
    expect(first.lines.map((line: Json) => line.own)).toEqual(body.lines.map(() => LINE));

    // A caller that knows nothing of them leaves them as they are.
    await shop.ok('PUT', url, { ...body, expectedVersion: first.version });
    const second = await read();
    expect([second.own, second.lines[0].own]).toEqual([HEAD, LINE]);

    await shop.ok('PUT', url, {
      ...body,
      expectedVersion: second.version,
      own: { finish: 'Shiny', promised: '' },
      lines: body.lines.map((line: Json) => ({ ...line, own: {} })),
    });
    const third = await read();
    expect(third.own).toEqual({ finish: 'Shiny' });
    expect(third.lines[0]).not.toHaveProperty('own');

    for (const own of [{ finish: 'Blue' }, { promised: '31/03/2026' }, { colour: 'x' }, ['x']]) {
      const refused = await shop.call('PUT', url, { ...body, expectedVersion: third.version, own });
      expect(refused.status, refused.body).toBe(400);
    }
    expect((await read()).version).toBe(third.version);
  }, 120_000);

  it('a field the shop takes away keeps its values on the bills that have them', async () => {
    await config('own-field', 'voucher/finish', null, 1);
    const url = '/sales/00001';
    const { version, own } = await shop.ok('GET', `${url}?coBook=SL`);
    expect(own).toEqual({ finish: 'Shiny' });
    await shop.ok('PUT', url, {
      ...bill1.body(),
      expectedVersion: version,
      own: { ...own, promised: '2026-04-05' },
    });
    expect((await shop.ok('GET', `${url}?coBook=SL`)).own).toEqual({
      finish: 'Shiny',
      promised: '2026-04-05',
    });
    expect(await stored('SL_DATA', `"VCH_NO"='00001' AND "CO_BOOK"='SL'`)).toEqual([
      { custom: { finish: 'Shiny', promised: '2026-04-05' } },
    ]);
  }, 60_000);
});
