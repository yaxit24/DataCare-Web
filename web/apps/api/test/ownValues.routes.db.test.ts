import type { ShopConfigKind } from '@datacare/core';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backupCompany, restoreCompany } from '../src/modules/ops/backup.js';
import { saveShopConfigTx } from '../src/modules/shop/shopConfig.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';
import { no5, openShop, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  bill1,
  orderBody,
  PERIOD1,
  purchase1,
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

const configure = (
  shop: Shop,
  kind: ShopConfigKind,
  key: string,
  value: unknown,
  expectedVersion = 0,
) =>
  withTxBudget(shop.owner as never, shop.tenantId, 'voucher', ((tx: never) =>
    saveShopConfigTx(
      tx,
      { tenantId: shop.tenantId, coCode: '01' },
      { kind, key, value, expectedVersion, operator: 'OWNER' },
    )) as never);

(enabled ? describe : describe.skip)('S9a: own values go with every document', () => {
  let shop: Shop;
  let steps: Step[] = [];

  const config = (kind: ShopConfigKind, key: string, value: unknown, expectedVersion = 0) =>
    configure(shop, kind, key, value, expectedVersion);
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

/** The values of line `i` in the round `n`, so that two lines or two rounds never have the same. */
const lineOwn = (n: string) => (i: number) => ({ stamp: `${n}-${i}`, turns: i + 1 });
const tagOwn = (n: string) => (i: number) => ({ tray: `${n}-${i}` });
/** How a document is sent and shown: what the screen sends as `own`, and where it stands in what the screen gets. */
interface Form {
  fill: (body: Json, head: Json | undefined, line: (i: number) => Json | undefined) => Json;
  lines: (view: Json) => Json[];
  /** What an edit sends besides: the rows with the numbers they got. */
  again?: (body: Json, view: Json) => Json;
  values?: (n: string) => (i: number) => Json;
}
const own = (values: Json | undefined) => (values ? { own: values } : {});
const GRID: Form = {
  fill: (body, head, line) => ({
    ...body,
    ...own(head),
    lines: body.lines.map((l: Json, i: number) => ({ ...l, ...own(line(i)) })),
  }),
  lines: (view) => view.lines,
};
/** A document with two lists of lines: the lines count through, the first list before the second. */
const TWO_LISTS: Form = {
  fill: (body, head, line) => {
    let at = 0;
    const filled = (list: Json[]) => list.map((l) => ({ ...l, ...own(line(at++)) }));
    const [first, second] = body.issuedLines ? RETURN_LISTS : WHOLESALE_LISTS;
    return {
      ...body,
      ...own(head),
      [first]: filled(body[first] ?? []),
      ...(body[second] && { [second]: filled(body[second]) }),
    };
  },
  lines: (view) => [
    ...view.lines,
    ...(view[view.issuedLines ? RETURN_LISTS[1] : WHOLESALE_LISTS[1]] ?? []),
  ],
};
const RETURN_LISTS = ['lines', 'issuedLines'] as const;
const WHOLESALE_LISTS = ['lines', 'receivedLines'] as const;
/** The single form of cash and bank has one line and no list. */
const SINGLE: Form = {
  fill: (body, head, line) => ({ ...body, ...own(head), ...(line(0) && { lineOwn: line(0) }) }),
  lines: (view) => view.lines,
};
/** Saved by number, the route it is opened and saved again under. */
const FORMS: Record<string, { at: string; edit?: string; form: Form }> = {
  '/purchases': {
    at: '/purchases',
    form: {
      ...GRID,
      again: (body, view) => {
        const tags = [...view.tags];
        return {
          ...body,
          lines: body.lines.map((line: Json) => ({
            ...line,
            ...(line.tags && {
              tags: line.tags.map((tag: Json) => {
                const { tagNo, vchSrno } = tags.shift();
                return { ...tag, tagNo, vchSrno };
              }),
            }),
          })),
        };
      },
    },
  },
  '/stock/tag-opening': { at: '/stock/tag-opening', form: { ...GRID, values: tagOwn } },
  '/sales-orders': { at: '/sales-orders', form: GRID },
  '/sales': { at: '/sales', form: GRID },
  '/tour/issue': { at: '/tour', form: GRID },
  '/tour/return': { at: '/tour/return', form: GRID },
  '/purchase-returns': { at: '/purchase-returns', form: GRID },
  '/receipts': { at: '/receipts', form: SINGLE },
  '/payments': { at: '/payments', form: SINGLE },
  '/receipts/multi': { at: '/receipts', edit: '/receipts/multi', form: GRID },
  '/payments/multi': { at: '/payments', edit: '/payments/multi', form: GRID },
  '/receipts/batch': { at: '/receipts/batch', form: GRID },
  '/contra': { at: '/contra', form: GRID },
  '/fine-jv': { at: '/fine-jv', form: GRID },
  '/journal': { at: '/journal', form: GRID },
  '/stock/tag-cancel': {
    at: '/stock/tag-cancel',
    form: {
      ...GRID,
      again: (body, { lines }) => ({
        ...body,
        lines: body.lines.map((l: Json, i: number) => ({ ...l, vchSrno: lines[i].vchSrno })),
      }),
    },
  },
  '/sales-returns': { at: '/sales-returns', form: TWO_LISTS },
  '/wholesale-sales': { at: '/wholesale-sales', form: TWO_LISTS },
  '/rate-cut': { at: '/rate-cut', form: TWO_LISTS },
  '/tour-sales': { at: '/tour-sales', form: TWO_LISTS },
  '/wholesale-quotations': { at: '/wholesale-quotations', form: TWO_LISTS },
  '/sales/wholesale-sale-return': { at: '/sales/wholesale-sale-return', form: GRID },
};

(enabled ? describe : describe.skip)('S9a: one walk over every document of the day', () => {
  let shop: Shop;
  let steps: Step[] = [];
  /** What the chain gave for the document that is saved next: the values its first save sends, or none of it. */
  let next: { head?: Json; line?: (i: number) => Json | undefined; expected?: Json[] } | undefined;
  /** What each document shows at its end, by its address. */
  const last = new Map<string, { own: unknown; lines: unknown[] }>();

  const seen = (form: Form, view: Json) => ({
    own: view.own,
    lines: form.lines(view).map((line) => line.own),
  });
  /**
   * Saves a document with values, opens it, saves it again without a word about them, and then with others. Every line counts
   * in its own place.
   */
  const walk = async (post: string, body: Json): Promise<Json> => {
    const [path, query] = post.split('?') as [string, string | undefined];
    const { at, edit: editAt = at, form } = FORMS[path]!;
    const book = body.coBook ?? new URLSearchParams(query).get('coBook');
    const values = form.values ?? lineOwn;
    const chain = next;
    next = undefined;
    const head = (n: string) => ({ finish: 'Matt', note: `${book} ${n}` });
    const sent = form.fill(body, chain?.head ?? head('first'), chain?.line ?? values('A'));
    const saved = await shop.ok('POST', post, sent);
    const url = `${at}/${no5(saved.vchNo ?? saved.voucherNo)}?coBook=${book}`;
    const read = () => shop.ok('GET', url);
    const put = async (send: (view: Json) => Json) => {
      const view = await read();
      const edit = form.again ? form.again(body, view) : body;
      await shop.ok('PUT', url.replace(at, editAt), {
        ...form.fill(edit, undefined, () => undefined),
        ...send(edit),
        expectedVersion: view.version,
      });
      return read();
    };

    const first = await read();
    const lines = form.lines(first);
    const expected = {
      own: chain?.head ?? head('first'),
      lines: chain?.expected ?? lines.map((_, i) => values('A')(i)),
    };
    expect(seen(form, first), `${url} saved`).toEqual(expected);
    expect(seen(form, await put(() => ({}))), `${url} kept`).toEqual(expected);
    const changed = await put((edit) => form.fill(edit, head('second'), values('B')));
    const end = { own: head('second'), lines: lines.map((_, i) => values('B')(i)) };
    expect(seen(form, changed), `${url} changed`).toEqual(end);
    last.set(url, end);
    return saved;
  };
  const upTo = async (name: string) => {
    while (steps.length) {
      const step = steps.shift()!;
      await step.run();
      if (step.name === name) return;
    }
    throw new Error(`no step ${name}`);
  };
  const stored = (table: string, where: string) =>
    shop.rows<Json>(
      `SELECT "custom" FROM "${table}" WHERE tenant_id=$1 AND ${where} ORDER BY "SR_NO"`,
    );
  const DATE = '2026-03-30';
  /** Tags of 5 g, each with a value of its own: `tray` is its number. */
  const openTags = (...tags: string[]) =>
    shop.ok('POST', '/stock/tag-opening', {
      ...{ coBook: 'TOP', vchDate: DATE },
      lines: tags.map((tagNo) => ({
        ...{ tagNo, itCode: 'ORG', pcs: 1, grossWt: 5, netWt: 5, touch: 92, own: { tray: tagNo } },
      })),
    });
  const wholesale = (lines: Json[], extra: Json = {}) => ({
    ...{ coBook: 'WHS', vchDate: DATE, acCode: 'WHOL1', itType: 'G', lines, ...extra },
  });
  const LOOSE = { itCode: 'ORG', pcs: 1, grossWt: 1, netWt: 1, touch: 92 };
  const FINE = [3, 2].map((w) => ({ itCode: '999', grossWt: w, netWt: w, touch: 100 }));
  const TABLES = `SELECT table_name AS name FROM information_schema.columns
    WHERE table_schema='public' AND column_name='custom' AND $1<>'' ORDER BY 1`;
  /** A backup, the values wiped, the backup restored over it. */
  const backupAndBack = async (filled: string[]) => {
    const names = (await shop.rows<{ name: string }>(TABLES)).map(({ name }) => name);
    const before = await snapshotTenant(shop.owner as never, shop.tenantId, names);
    // Each of them has values by now, so none is equal only because it is empty.
    for (const name of filled.length ? filled : names)
      expect(
        before.get(name)!.some((row) => !row.includes('"custom":{}')),
        name,
      ).toBe(true);
    const runtime = new PrismaClient();
    try {
      const document = await backupCompany(runtime, shop.tenantId, '01');
      for (const name of names)
        await shop.exec(`UPDATE "${name}" SET "custom"='{}' WHERE tenant_id=$1`);
      await restoreCompany(runtime, { tenantId: shop.tenantId, companyCode: '01' }, document, {
        mode: 'replace',
      });
    } finally {
      await runtime.$disconnect();
    }
    const after = await snapshotTenant(shop.owner as never, shop.tenantId, names);
    expect(diffTenant(before, after)).toEqual({ added: {}, removed: {} });
    await shop.openYear(YEAR);
    await allStand();
  };
  const allStand = async () => {
    for (const [url, end] of last) {
      const { form } = Object.values(FORMS)
        .filter(({ at }) => url.startsWith(`${at}/0`))
        .at(-1)!;
      expect(seen(form, await shop.ok('GET', url)), url).toEqual(end);
    }
  };

  const open = async (tenant: string, edition: 'L' | 'E') => {
    shop = await openShop(tenant, '2026-03-30T06:00:00Z', edition);
    await shop.openYear(YEAR);
    await addParties(shop);
    const field = (label: string, type: string) => ({ label, type, order: 1, show: ['screen'] });
    for (const [key, type] of [
      ['voucher/finish', 'text'],
      ['voucher/note', 'text'],
      ['line/stamp', 'text'],
      ['line/turns', 'number'],
      ['tag/tray', 'text'],
      ['party/spouse', 'text'],
      ['item/drawer', 'text'],
    ] as const)
      await configure(shop, 'own-field', key, field(key, type));
  };

  beforeAll(async () => {
    await open('own-values-walk', 'L');
    const walker: Shop = {
      ...shop,
      ok: (method, url, body) =>
        method === 'POST' && FORMS[url.split('?')[0]!]
          ? walk(url, body as Json)
          : shop.ok(method, url, body),
    };
    steps = retailDay(walker, new DayBooks(shop, PERIOD1));
  }, 120_000);
  afterAll(async () => shop?.close());

  it('purchase: the lines and the tags they are made into', async () => {
    await upTo('Purchase with GST, part cash: one line as two tags, one loose');
    const url = '/purchases/00001?coBook=PR';
    const view = await shop.ok('GET', url);
    const edit = FORMS['/purchases']!.form.again!(purchase1.body(), view);
    const tags = edit.lines[0].tags.map((tag: Json, i: number) => ({
      ...tag,
      own: tagOwn('PR')(i),
    }));
    // The voucher and the lines are not told: theirs stay, and the tags get theirs.
    await shop.ok('PUT', url, {
      ...edit,
      lines: [{ ...edit.lines[0], tags }, edit.lines[1]],
      expectedVersion: view.version,
    });
    const told = await shop.ok('GET', url);
    expect(told.tags.map((tag: Json) => tag.own)).toEqual([tagOwn('PR')(0), tagOwn('PR')(1)]);
    await shop.ok('PUT', url, { ...edit, expectedVersion: told.version });
    const kept = await shop.ok('GET', url);
    expect(kept.tags.map((tag: Json) => tag.own)).toEqual([tagOwn('PR')(0), tagOwn('PR')(1)]);
    await allStand();
  }, 60_000);

  it('tag opening and sales order; the order goes to the bill', async () => {
    await upTo('Sale of a tag with old gold, cash, card, UPI and the rest on credit');
    // The URD purchase of bill 1 is a document of its own, with the values the bill sends for it.
    const url = '/sales/00001?coBook=SL';
    const bill = await shop.ok('GET', url);
    const gold = bill1.body().linkedOldPurchase.gold;
    const send = {
      ...bill1.body(),
      linkedOldPurchase: {
        gold: {
          ...gold,
          vchNo: bill.linkedOldPurchases[0].vchNo,
          own: { note: 'old gold' },
          lines: [{ ...gold.lines[0], own: { stamp: 'OG' } }],
        },
      },
    };
    const linked = async () => (await shop.ok('GET', url)).linkedOldPurchases[0].purchase;
    await shop.ok('PUT', url, { ...send, expectedVersion: bill.version });
    expect([(await linked()).own, (await linked()).lines[0].own]).toEqual([
      { note: 'old gold' },
      { stamp: 'OG' },
    ]);
    await shop.ok('PUT', url, {
      ...bill1.body(),
      expectedVersion: (await shop.ok('GET', url)).version,
    });
    expect([(await linked()).own, (await linked()).lines[0].own]).toEqual([
      { note: 'old gold' },
      { stamp: 'OG' },
    ]);

    const order = await shop.ok('GET', '/sales/order-rates?acCode=CUST1');
    expect(order.map((line: Json) => line.own)).toEqual([lineOwn('B')(0)]);
    next = { line: (i) => order[i].own, expected: [lineOwn('B')(0)] };
    await upTo('Sale of loose goods against the order');
    await allStand();
  }, 120_000);

  it('approval issue to its return and to the sale', async () => {
    await upTo('Approval Isu of two tags');
    // A return that does not tell them has the values of the issue.
    next = { line: () => undefined, expected: [lineOwn('B')(0)] };
    await upTo('Approval Rtn of one of them');
    const open = await shop.ok(
      'GET',
      `/sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=00001&vchDate=2026-03-30`,
    );
    expect(open.lines.map((line: Json) => line.own)).toEqual([lineOwn('B')(1)]);
    next = { line: (i) => open.lines[i].own, expected: [lineOwn('B')(1)] };
    await upTo('Sale of the tag still out on approval');
    await allStand();
  }, 120_000);

  it('a bill to its return: the lines are offered, the tag keeps its own values', async () => {
    const offer = await shop.ok(
      'GET',
      `/sales-returns/import?coBook=SL&vchNo=00001&billYear=${YEAR}`,
    );
    expect(offer.lines.map((line: Json) => line.own)).toEqual([lineOwn('B')(0)]);
    next = { line: (i) => offer.lines[i].own, expected: [lineOwn('B')(0)] };
    await upTo('Sales Return of bill 1 as a Credit Note');
    expect(await stored('BAR_DETL', `"CO_BOOK"='346' AND "TAG_NO"='DAY1'`)).toEqual([
      { custom: tagOwn('B')(0) },
    ]);
    // The goods taken back and the goods given: two lists, each with values of its own.
    const body = {
      ...{ coBook: '346', acCode: 'CUST1', vchDate: '2026-03-30' },
      ...{ taxRatePct: 3, taxCode: '10', interState: false },
      lines: [
        ...[{ itCode: 'ORG', tagNo: 'N', pcs: 1, grossWt: 1, netWt: 1 }].map((line) => ({
          ...line,
          ...{ touch: 92, fineWt: 0.92, rate: 6600 },
        })),
      ],
      issuedLines: [
        { itCode: 'ORG', pcs: 1, grossWt: 1, netWt: 1, rate: 6600 },
        { itCode: 'ORG', pcs: 1, grossWt: 0.5, netWt: 0.5, rate: 6600 },
      ],
    };
    const both = await walk('/sales-returns', body);
    // An edit that tells one list leaves the other one as it is.
    const url = `/sales-returns/${no5(both.vchNo)}?coBook=346`;
    const { version } = await shop.ok('GET', url);
    const lines = [{ ...body.lines[0], own: { stamp: 'back' } }];
    await shop.ok('PUT', url, { ...body, lines, expectedVersion: version });
    const end = { ...last.get(url)!, lines: [{ stamp: 'back' }, ...last.get(url)!.lines.slice(1)] };
    expect(seen(TWO_LISTS, await shop.ok('GET', url))).toEqual(end);
    last.set(url, end);
    await allStand();
  }, 120_000);

  it('a purchase to its return', async () => {
    const bought = await shop.ok('GET', '/purchases/00001?coBook=PR');
    next = {
      line: () => bought.lines[0].own,
      expected: [lineOwn('B')(0)],
    };
    await upTo('Purchase Return of a purchased tag');
    await upTo('Purchase Return with GST as a Debit Note, its book put in use first');
    await allStand();
  }, 120_000);

  it('cash, bank and contra, single and in the grid', async () => {
    await upTo('Contra: 15000 cash to the bank');
    const date = '2026-03-30';
    const rows = [
      { partyAc: 'CUST1', amount: 100 },
      { partyAc: 'CUST2', amount: 200 },
    ];
    for (const [kind, coBook] of [
      ['receipts', 'RCT'],
      ['payments', 'PAY'],
    ])
      await walk(`/${kind}/multi`, { coBook, mode: 'cash', vchDate: date, lines: rows });
    await walk('/receipts/batch', {
      coBook: 'RCT',
      vchDate: date,
      lines: rows.map((row) => ({ ...row, mode: 'cash' })),
    });
    // Two pairs: the rows of the table stand crossed, and each typed line keeps its own.
    await walk('/contra', {
      coBook: 'CON',
      vchDate: date,
      lines: [
        { crdr: 'CR', acCode: 'CASH', amount: 30 },
        { crdr: 'DR', acCode: 'BANK', amount: 10 },
        { crdr: 'DR', acCode: 'CUST1', amount: 20 },
      ],
    });
    await allStand();
  }, 120_000);

  it('fine jv and journal', async () => {
    await walk('/fine-jv', {
      ...{ coBook: 'FJV', vchDate: '2026-03-30', metal: 'G' },
      lines: [
        { crdr: 'CR', acCode: 'WHOL1', fine: 0.75 },
        { crdr: 'DR', acCode: 'SUPP1', fine: 0.25 },
        { crdr: 'DR', acCode: 'CUST1', fine: 0.5 },
      ],
    });
    await walk('/journal', {
      ...{ coBook: 'JV', vchDate: '2026-03-30', narration: 'own values' },
      lines: [
        { acCode: 'CUST1', drAmt: 30, crAmt: 0 },
        { acCode: 'CUST2', drAmt: 0, crAmt: 10 },
        { acCode: 'SUPP1', drAmt: 0, crAmt: 20 },
      ],
    });
    await allStand();
  }, 120_000);

  it('tag cancel', async () => {
    await upTo('Tag Cancel of a tag in stock');
    expect(steps).toEqual([]);
    await allStand();
  }, 120_000);

  it('the lines of an edit in another number: each keeps its own values', async () => {
    const date = '2026-03-30';
    const order = orderBody('CUST2', 'Retail Two', 4, 500);
    const two = { ...order, lines: [order.lines[0], { ...order.lines[0], itCode: 'ORS' }] };
    const saved = await walk('/sales-orders?coBook=SOR', two);
    const url = `/sales-orders/${no5(saved.vchNo ?? saved.voucherNo)}?coBook=SOR`;
    const { version } = await shop.ok('GET', url);
    // The first line goes: the silver one moves up and takes its own values along.
    await shop.ok('PUT', url, { ...two, lines: [two.lines[1]], expectedVersion: version });
    const end = { ...last.get(url)!, lines: [lineOwn('B')(1)] };
    expect(seen(GRID, await shop.ok('GET', url))).toEqual(end);
    last.set(url, end);

    // Two lines of a purchase made into tags: the tags of the second follow those of the first in BAR_DETL.
    const [line] = purchase1.body().lines;
    const tags = (from: number) =>
      [0, 1].map((i) => ({ pcs: 1, grossWt: 10, netWt: 10, own: tagOwn('GRID')(from + i) }));
    const tagged = (from: number) => ({ ...line, grossWt: 20, netWt: 20, tags: tags(from) });
    const body = { ...purchase1.body(), vchDate: date, lines: [tagged(0), tagged(2)], cashAmt: 0 };
    const bought = await walk('/purchases', { ...body, billNo: 'B-7' });
    const view = await shop.ok('GET', `/purchases/${no5(bought.vchNo)}?coBook=PR`);
    expect(view.tags.map((tag: Json) => tag.own)).toEqual([0, 1, 2, 3].map(tagOwn('GRID')));
    await allStand();
  }, 120_000);

  it('a tag that an order held comes back to stock with its values', async () => {
    const ordered = await shop.ok(
      'POST',
      '/sales-orders?coBook=SOR',
      orderBody('CUST1', 'Retail One', 10, 0),
    );
    const ordNo = no5(ordered.vchNo ?? ordered.voucherNo);
    await shop.exec(
      `UPDATE "BAR_DETL" SET "ORD_NO"=$2,"ORD_YRCD"=$3,"ORD_DBCD"='SOR',"ORD_SRNO"=1,"ORD_AC"='CUST1'
        WHERE tenant_id=$1 AND "TAG_NO"='ORG100001'`,
      ordNo,
      YEAR,
    );
    await shop.exec(
      `UPDATE "SL_ORD_DETL" SET "TAG_NO"='ORG100001',"VCH_SRNO"=1,"TAG_STK_LESS"='Y',"TAG_SALE"='N'
        WHERE tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"=$2`,
      ordNo,
    );
    await shop.ok('POST', '/order-cancel', {
      coBook: 'ORC',
      vchDate: '2026-03-30',
      rows: [],
      tags: [{ ordYear: YEAR, ordBook: 'SOR', ordNo, ordSrNo: 1, tagNo: 'ORG100001' }],
    });
    expect(await stored('BAR_DETL', `"CO_BOOK"='ORC' AND "TAG_NO"='ORG100001'`)).toEqual([
      { custom: tagOwn('PR')(0) },
    ]);
  }, 60_000);

  it('item and party: save, edit with and without a word, copy under another code', async () => {
    const party = await shop.ok('GET', '/masters/party-master/CUST2');
    await shop.ok('POST', '/masters/party-master', {
      ...{ ...party.values, name: 'Retail New', code: 'PARTY1' },
      own: { spouse: 'Mira' },
    });
    for (const { at, code, copy, place, from } of [
      {
        at: '/masters/item-master',
        code: 'ORG',
        copy: 'ORGX',
        place: { drawer: 'D1' },
        from: undefined,
      },
      {
        at: '/masters/party-master',
        code: 'PARTY1',
        copy: 'PARTY2',
        place: { spouse: 'Asha' },
        from: { spouse: 'Mira' },
      },
    ]) {
      const open = async (which: string) => {
        const { version, values, ...view } = await shop.ok('GET', `${at}/${which}`);
        return { ...view, ...values, name: values?.name ?? view.name, expectedVersion: version };
      };
      const { own: none, ...plain } = await open(code);
      expect(none).toEqual(from);
      await shop.ok('PUT', `${at}/${code}`, { ...plain, own: place });
      const { own: given, ...known } = await open(code);
      expect(given).toEqual(place);
      await shop.ok('PUT', `${at}/${code}`, known);
      const kept = await open(code);
      expect(kept.own).toEqual(place);
      const stale = await shop.call('PUT', `${at}/${code}`, { ...kept, own: { colour: 'x' } });
      expect(stale.status, stale.body).toBe(400);
      // The screen sends the copy with all it read.
      const copied = { ...kept, code: copy, name: `${kept.name} X`, mobile: '' };
      if (code === 'ORG')
        await shop.ok('POST', at, {
          ...copied,
          copyOf: { code, expectedVersion: kept.expectedVersion },
        });
      else await shop.ok('PUT', `${at}/${copy}`, { ...copied, copyOf: code });
      expect((await open(copy)).own).toEqual(place);
      await shop.ok('PUT', `${at}/${copy}`, { ...(await open(copy)), own: {} });
      expect(await open(copy)).not.toHaveProperty('own');
      expect((await open(code)).own).toEqual(place);
    }
  }, 60_000);

  it('wholesale sale: the goods given and the fine taken; a line taken away', async () => {
    await openTags('WT1');
    const body = wholesale([{ tagNo: 'WT1' }, LOOSE], { receivedLines: FINE });
    const saved = await walk('/wholesale-sales', body);
    const url = `/wholesale-sales/${no5(saved.vchNo)}?coBook=WHS`;
    const view = await shop.ok('GET', url);
    const bare = ({ own: _own, ...line }: Json) => line;
    // The first of each list goes; the others keep their number and, without a word, their values.
    await shop.ok('PUT', url, {
      ...body,
      lines: [bare(view.lines[1])],
      receivedLines: [bare(view.receivedLines[1])],
      expectedVersion: view.version,
    });
    const kept = await shop.ok('GET', url);
    expect(kept.lines.map((line: Json) => line.srNo)).toEqual([2]);
    const end = { ...last.get(url)! };
    end.lines = [lineOwn('B')(1), lineOwn('B')(3)];
    expect(seen(TWO_LISTS, kept)).toEqual(end);
    // Values for the received lines only: those of the goods given stay.
    await shop.ok('PUT', url, {
      ...body,
      lines: [bare(kept.lines[0])],
      receivedLines: [{ ...kept.receivedLines[0], own: { stamp: 'fine' } }],
      expectedVersion: kept.version,
    });
    end.lines = [lineOwn('B')(1), { stamp: 'fine' }];
    expect(seen(TWO_LISTS, await shop.ok('GET', url))).toEqual(end);
    last.set(url, end);
    const where = `"CO_BOOK"='WHS' AND "VCH_NO"='${no5(saved.vchNo)}'`;
    expect(await stored('RATE_CUT_ISU', where)).toEqual([{ custom: lineOwn('B')(1) }]);
    expect(await stored('RATE_CUT_REC', where)).toEqual([{ custom: { stamp: 'fine' } }]);

    const wrong = wholesale([LOOSE], { receivedLines: [{ ...FINE[0], own: { colour: 'x' } }] });
    expect((await shop.call('POST', '/wholesale-sales', wrong)).status).toBe(400);
    await allStand();
  }, 120_000);

  it('approval and order to the wholesale sale', async () => {
    await openTags('WA1', 'WA2', 'WO1');
    const serials = await shop.rows<{ tagNo: string; vchSrno: number }>(
      `SELECT "TAG_NO" AS "tagNo","VCH_SRNO"::int AS "vchSrno" FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO" LIKE 'W%'`,
    );
    const tag = (tagNo: string) => serials.find((row) => row.tagNo === tagNo)!;
    const issued = await walk('/tour/issue', {
      ...{ coBook: 'TUR', vchDate: DATE, partyAc: 'WHOL1', empCode: '001' },
      lines: ['WA1', 'WA2'].map((no) => ({
        ...{ itCode: 'ORG', ...tag(no), pcs: 1, grossWt: 5, netWt: 5, touch: 92 },
      })),
    });
    const aprNo = no5(issued.vchNo ?? issued.voucherNo);
    const offer = await shop.ok(
      'GET',
      `/wholesale-sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=${aprNo}&coBook=WHS`,
    );
    expect(offer.lines.map((line: Json) => line.own)).toEqual([lineOwn('B')(0), lineOwn('B')(1)]);
    next = {
      line: (i) => offer.lines[i].own,
      expected: [lineOwn('B')(0), lineOwn('B')(1)],
    };
    await walk(
      '/wholesale-sales',
      wholesale(
        offer.lines.map((line: Json) => ({
          ...{ tagNo: line.TAG_NO, vchSrno: line.VCH_SRNO },
          isuRef: { yrcd: line.isuYear, dbcd: line.isuBook, no: line.isuNo, srno: line.isuSrNo },
        })),
      ),
    );

    const ordered = await walk('/sales-orders?coBook=SOR', orderBody('WHOL1', 'Wholesaler', 5, 0));
    const ordNo = no5(ordered.vchNo ?? ordered.voucherNo);
    await shop.exec(
      `UPDATE "BAR_DETL" SET "ORD_NO"=$2,"ORD_YRCD"=$3,"ORD_DBCD"='SOR',"ORD_SRNO"=1,"ORD_AC"='WHOL1'
        WHERE tenant_id=$1 AND "TAG_NO"='WO1'`,
      ordNo,
      YEAR,
    );
    const tags = await shop.ok('GET', '/wholesale-sales/help/order-tags?acCode=WHOL1&coBook=WHS');
    expect(tags.map((line: Json) => [line.tagNo, line.own])).toEqual([['WO1', lineOwn('B')(0)]]);
    next = { line: (i) => tags[i].own, expected: [lineOwn('B')(0)] };
    await walk(
      '/wholesale-sales',
      wholesale(
        tags.map(({ tagNo, vchSrno, ordYear, ordBook, ordNo: no, ordSrNo }: Json) => ({
          ...{ tagNo, vchSrno, isuRef: { yrcd: ordYear, dbcd: ordBook, no, srno: ordSrNo } },
        })),
      ),
    );
    await allStand();
  }, 120_000);

  it('a field the shop took away does not stop the next document; a name it never had does', async () => {
    const saved = await shop.ok('POST', '/sales-orders?coBook=SOR', {
      ...orderBody('CUST2', 'Retail Two', 2, 0),
      lines: orderBody('CUST2', 'Retail Two', 2, 0).lines.map((l) => ({
        ...l,
        own: lineOwn('O')(0),
      })),
    });
    expect(saved).toBeTruthy();
    await configure(shop, 'own-field', 'line/stamp', null, 1);
    const offered = (await shop.ok('GET', '/sales/order-rates?acCode=CUST2')).find(
      (line: Json) => line.own?.stamp === 'O-0',
    );
    expect(offered.own).toEqual(lineOwn('O')(0));
    const bill = {
      ...{ coBook: 'SL', acCode: 'CUST2', vchDate: '2026-03-30', taxRatePct: 3, taxCode: '10' },
      interState: false,
      lines: [{ itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, rate: 6600, own: offered.own }],
    };
    const { vchNo } = await shop.ok('POST', '/sales', bill);
    expect((await shop.ok('GET', `/sales/${no5(vchNo)}?coBook=SL`)).lines[0].own).toEqual({
      turns: 1,
    });
    const wrong = { ...bill, lines: [{ ...bill.lines[0], own: { colour: 'x' } }] };
    expect((await shop.call('POST', '/sales', wrong)).status).toBe(400);
    await allStand();
    await configure(shop, 'own-field', 'line/stamp', {
      label: 'Stamp',
      type: 'text',
      order: 1,
      show: ['screen'],
    });
  }, 60_000);

  it('the year changes: the old year keeps all, and the new one takes the open approval over', async () => {
    const [tag] = await shop.rows<Json>(
      `SELECT "VCH_SRNO"::int AS "vchSrno" FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='ORC'`,
    );
    const issued = await walk('/tour/issue', {
      ...{ coBook: 'TUR', vchDate: '2026-03-30', partyAc: 'CUST1', empCode: '001' },
      lines: [
        { itCode: 'ORG', tagNo: 'ORG100001', ...tag, pcs: 1, grossWt: 10.5, netWt: 10, touch: 92 },
      ],
    });
    const before = await shop.rows(
      'SELECT "custom" FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY row_id',
    );
    await shop.ok('POST', '/years', {
      ...{ coYear: '2026-2027', opDate: '2026-04-01', clDate: '2027-03-31', yearMonth: '04' },
    });
    for (const button of [
      ...['ac-balance', 'item-stock', 'tag-stock', 'sales-order'],
      ...['approval', 'bill-os', 'bill-orna-isu', 'item-lot'],
    ])
      await shop.ok('POST', `/balance-transfer/${button}`, { toYear: '2026-2027' });
    await allStand();
    expect(
      await shop.rows('SELECT "custom" FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY row_id'),
    ).toEqual(before);

    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear('2026-2027');
    const aprNo = no5(issued.vchNo ?? issued.voucherNo);
    const open = await shop.ok(
      'GET',
      `/sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=${aprNo}&vchDate=2026-04-01`,
    );
    expect(open.lines.map((line: Json) => line.own)).toEqual([lineOwn('B')(0)]);
    const { vchNo } = await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST1', vchDate: '2026-04-01', taxRatePct: 3, taxCode: '10' },
      ...{ interState: false, issueNo: aprNo, issueYear: YEAR, issueBook: 'TUR' },
      lines: open.lines.map((line: Json) => ({ ...line, rate: 6700 })),
    });
    const sold = await shop.ok('GET', `/sales/${no5(vchNo)}?coBook=SL`);
    expect(sold.lines.map((line: Json) => line.own)).toEqual([lineOwn('B')(0)]);
    await shop.openYear(YEAR);
    await allStand();
  }, 120_000);

  it('a backup brings every value back', () => backupAndBack([]), 120_000);

  /** Wh Quotation and Wh Return are menus of the higher editions. */
  describe('the wholesale menus of the higher editions', () => {
    beforeAll(async () => {
      await shop.close();
      last.clear();
      await open('own-values-wholesale', 'E');
      await shop.exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT",
           "CUR_USE","BOOK_TBL_NAME","DATA_TYPE") VALUES ($1,'01','01','WRT','Wh Return','WRT','WH RTN','I','Y','RATE_CUT_DATA','A')`,
      );
      await shop.exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT","DATA_TYPE")
         SELECT $1,'01','01','WRT',s,ac,'WH RTN','I','A' FROM (VALUES (1,'SALES'),(2,'CASH'),(3,'ROUNDOFF')) v(s,ac)`,
      );
    }, 120_000);

    it('quotation to sale to return: the tag comes back with its own values', async () => {
      await openTags('WR1', 'WR2');
      const quote = await walk(
        '/wholesale-quotations',
        wholesale([{ tagNo: 'WR1' }, { tagNo: 'WR2' }], { coBook: 'WHQ', receivedLines: FINE }),
      );
      const qtNo = no5(quote.vchNo);
      const offer = await shop.ok(
        'GET',
        `/wholesale-sales/quotation-import?qtBook=WHQ&qtNo=${qtNo}&coBook=WHS`,
      );
      const offered = TWO_LISTS.lines(offer).map((line) => line.own);
      expect(offered).toEqual([0, 1, 2, 3].map(lineOwn('B')));
      next = { head: offer.own, line: (i) => offered[i], expected: offered };
      const sale = await walk(
        '/wholesale-sales',
        wholesale([{ tagNo: 'WR1' }, { tagNo: 'WR2' }], { receivedLines: FINE }),
      );

      // No screen offers the sold lines, so the return takes the values of each tag's sold line by itself.
      const back = (tagNo: string) => ({
        ...{ tagNo, sourceYear: YEAR, sourceBook: 'WHS', sourceVoucherNo: no5(sale.vchNo) },
      });
      next = { line: () => undefined, expected: [lineOwn('B')(0), undefined as never] };
      await walk('/sales/wholesale-sale-return', {
        ...{ coBook: 'WRT', vchDate: DATE, partyCode: 'WHOL1' },
        lines: [back('WR1'), { ...LOOSE, itemCode: 'ORG' }],
      });
      expect(await stored('BAR_DETL', `"CO_BOOK"='WRT'`)).toEqual([{ custom: { tray: 'WR1' } }]);
      // What the screen tells of a line goes before the sold line's; of the other one it has not spoken.
      const two = await shop.ok('POST', '/sales/wholesale-sale-return', {
        ...{ coBook: 'WRT', vchDate: DATE, partyCode: 'WHOL1' },
        lines: [back('WR2'), { ...LOOSE, itemCode: 'ORG', own: { stamp: 'new' } }],
      });
      const view = await shop.ok('GET', `/sales/wholesale-sale-return/${two.voucherNo}?coBook=WRT`);
      expect(seen(GRID, view)).toEqual({
        own: undefined,
        lines: [lineOwn('B')(1), { stamp: 'new' }],
      });
      await allStand();
    }, 120_000);

    it('rate cut and tour sale, saved by the same writer', async () => {
      await walk('/rate-cut', wholesale([LOOSE, LOOSE], { coBook: 'RTC', receivedLines: FINE }));
      await walk('/tour-sales', wholesale([LOOSE, LOOSE], { coBook: 'TSL', receivedLines: FINE }));
      await allStand();
    }, 120_000);

    it(
      'a backup brings them back',
      () => backupAndBack(['RATE_CUT_DATA', 'RATE_CUT_ISU', 'RATE_CUT_REC', 'BAR_DETL']),
      120_000,
    );
  });
});
