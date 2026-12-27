import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';
import { openShop, PASSWORD, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  bill2,
  orderBody,
  purchase1,
  retailDay,
  YEAR,
} from './support/wholeDayRetail.js';
import {
  DAY2,
  fineJvBody,
  stockAdjustBody,
  tagEntryBody,
  wholesaleGoldBody,
} from './support/wholeDayWholesale.js';

/**
 * What the web has and the desktop never had (docs/handbook/web/web-conditions.md): the same Save arriving twice, an
 * answer that is lost, two users on one voucher, one tag or one advance, and a database that refuses half way. Every
 * Lite menu that writes a voucher goes through the same cases, over its own route.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const KEY = 'idempotency-key';
const no5 = (r: Json) => String(r.vchNo ?? r.voucherNo).padStart(5, '0');

interface Menu {
  menu: string;
  url: string;
  /** Where a saved voucher is read, changed and deleted; the create address when it is the same. */
  one?: string;
  query: string;
  /** What has to be in the books before this voucher can be entered; its result goes to `body`. */
  prepare?: () => Promise<Json>;
  body: (prepared: Json) => Json;
  /** The body of an edit made from the voucher as it was read, when it is not the entered one with a new narration. */
  edit?: (view: Json, body: Json) => Json;
}

(enabled ? describe : describe.skip)('web conditions on every voucher menu', () => {
  let shop: Shop;
  let second = '';
  const tags: { tagNo: string; vchSrno: number }[] = [];
  /** A tag of 5 g no voucher has used yet. */
  const tag = () => ({ itCode: 'ORG', ...tags.shift()!, pcs: 1, grossWt: 5.5, netWt: 5 });

  beforeAll(async () => {
    shop = await openShop('web-conditions', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    const books = new DayBooks(shop, { from: '2025-04-01', to: DAY2 });
    for (const step of retailDay(shop, books).slice(0, 5)) await step.run();
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    await shop.ok('POST', '/stock/tag-opening', {
      coBook: 'TOP',
      vchDate: DAY2,
      lines: Array.from({ length: 60 }, (_, i) => ({
        tagNo: `W${i + 1}`,
        itCode: 'ORG',
        pcs: 1,
        grossWt: 5.5,
        netWt: 5,
        lessWt: 0.5,
        touch: 92,
      })),
    });
    tags.push(
      ...(await shop.rows<{ tagNo: string; vchSrno: number }>(
        `SELECT "TAG_NO" AS "tagNo","VCH_SRNO"::int AS "vchSrno" FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "TAG_NO" LIKE 'W%' ORDER BY "VCH_SRNO"`,
      )),
    );
    await shop.exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       SELECT tenant_id,"CO_CODE",'second',"LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED"
         FROM "LOGIN_MAST" WHERE tenant_id=$1`,
    );
    second = await shop.signIn('second');
  }, 90_000);
  afterAll(async () => {
    // Backup records may only be removed by a test's own clean-up.
    await shop?.owner.$transaction([
      shop.owner.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`),
      shop.owner.$executeRawUnsafe(
        `DELETE FROM "company_backup_run" WHERE tenant_id=$1`,
        shop.tenantId,
      ),
      shop.owner.$executeRawUnsafe(
        `DELETE FROM "data_repair_run" WHERE tenant_id=$1`,
        shop.tenantId,
      ),
    ]);
    await shop?.close();
  });

  const TAX = { taxRatePct: 3, taxCode: '10', interState: false };
  const cash = (coBook: string, partyAc: string, mode: string) => () => ({
    coBook,
    partyAc,
    amount: 100,
    mode,
    ...(mode === 'bank' ? { bankAc: 'BANK', chqNo: '9' } : {}),
    vchDate: DAY2,
  });
  const cancelled = () => {
    const { tagNo, vchSrno } = tag();
    return { tagNo, vchSrno };
  };
  const MENUS: Menu[] = [
    {
      menu: 'Sales',
      url: '/sales',
      query: `coBook=SL&coYear=${YEAR}&lcCode=01`,
      body: () =>
        bill2.body({ orders: [], vchDate: DAY2, lines: [{ ...tag(), rate: 6600 }], cashAmt: 100 }),
    },
    {
      menu: 'Sales Order',
      url: '/sales-orders?coBook=SOR',
      query: 'coBook=SOR',
      body: () => ({ ...orderBody('CUST1', 'Retail One', 3, 500), vchDate: DAY2 }),
    },
    {
      menu: 'Sales Return',
      url: '/sales-returns',
      query: `coBook=346&coYear=${YEAR}`,
      body: () => ({
        coBook: '346',
        coYear: YEAR,
        acCode: 'CUST1',
        vchDate: DAY2,
        ...TAX,
        lines: [
          {
            itCode: 'ORG',
            tagNo: 'N',
            pcs: 1,
            grossWt: 1,
            netWt: 1,
            touch: 92,
            fineWt: 0.92,
            rate: 6600,
          },
        ],
      }),
    },
    {
      menu: 'Purchase',
      url: '/purchases',
      query: 'coBook=PR',
      body: () => purchase1.body({ vchDate: DAY2, lines: [purchase1.body().lines[1]] }),
    },
    {
      menu: 'Purchase Rtn',
      url: '/purchase-returns',
      query: `coBook=PRT&coYear=${YEAR}&lcCode=01`,
      body: () => ({
        coBook: 'PRT',
        coYear: YEAR,
        acCode: 'SUPP1',
        vchDate: DAY2,
        taxRatePct: 0,
        interState: false,
        lines: [{ ...tag(), touch: 92, rate: 6000 }],
      }),
    },
    {
      menu: 'Wh Sales',
      url: '/wholesale-sales',
      query: 'coBook=WHS',
      body: () => wholesaleGoldBody({ lines: [{ tagNo: tag().tagNo }] }),
    },
    {
      menu: 'Approval Isu',
      url: '/tour/issue',
      one: '/tour',
      query: 'coBook=TUR',
      body: () => ({
        coBook: 'TUR',
        vchDate: DAY2,
        partyAc: 'CUST1',
        empCode: '001',
        lines: [{ ...tag(), touch: 92 }],
      }),
    },
    {
      menu: 'Approval Rtn',
      url: '/tour/return',
      query: 'coBook=TRR',
      prepare: async () => {
        const t = tag();
        const isu = await shop.ok('POST', '/tour/issue', {
          coBook: 'TUR',
          vchDate: DAY2,
          partyAc: 'CUST1',
          empCode: '001',
          lines: [{ ...t, touch: 92 }],
        });
        return { ...t, origVchNo: no5(isu) };
      },
      // A change that changes nothing writes nothing here, so each one has a text of its own.
      edit: (_view, body) => ({ ...body, vchDesc: randomUUID() }),
      body: ({ origVchNo, ...t }) => ({
        coBook: 'TRR',
        origBook: 'TUR',
        origYear: YEAR,
        origVchNo,
        vchDate: DAY2,
        partyAc: 'CUST1',
        empCode: '001',
        lines: [{ origSrNo: 1, ...t, touch: 92 }],
      }),
    },
    {
      menu: 'Order Cancel',
      url: '/order-cancel',
      query: 'coBook=ORC',
      prepare: async () =>
        shop.ok('POST', '/sales-orders?coBook=SOR', {
          ...orderBody('CUST1', 'Retail One', 3, 500),
          vchDate: DAY2,
        }),
      body: (order) => ({
        coBook: 'ORC',
        vchDate: DAY2,
        rows: [
          {
            ordNo: no5(order),
            ordBook: 'SOR',
            ordYear: YEAR,
            adjAmt: 500,
            kasarAmt: 0,
            paidAmt: 500,
            paidAc: 'CASH',
          },
        ],
      }),
    },
    {
      menu: 'Fine Jv Entry',
      url: '/fine-jv',
      query: 'coBook=FJV',
      body: () => fineJvBody(),
    },
    {
      menu: 'Cash Received',
      url: '/receipts',
      query: 'coBook=RCT',
      body: cash('RCT', 'CUST1', 'cash'),
    },
    {
      menu: 'Bank Received',
      url: '/receipts',
      query: 'coBook=BKR',
      body: cash('BKR', 'CUST1', 'bank'),
    },
    {
      menu: 'Cash Payment',
      url: '/payments',
      query: 'coBook=PAY',
      body: cash('PAY', 'SUPP1', 'cash'),
    },
    {
      menu: 'Bank Payment',
      url: '/payments',
      query: 'coBook=BKP',
      body: cash('BKP', 'SUPP1', 'bank'),
    },
    {
      menu: 'Contra Entry',
      url: '/contra',
      query: 'coBook=CON',
      body: () => ({
        coBook: 'CON',
        vchDate: DAY2,
        lines: [
          { crdr: 'CR', acCode: 'CASH', amount: 100 },
          { crdr: 'DR', acCode: 'BANK', amount: 100 },
        ],
      }),
    },
    {
      menu: 'Tag Opening',
      url: '/stock/tag-opening',
      query: 'coBook=TOP',
      body: () => ({
        coBook: 'TOP',
        vchDate: DAY2,
        lines: [
          {
            tagNo: `N${randomUUID().slice(0, 6)}`,
            itCode: 'ORG',
            pcs: 1,
            grossWt: 2,
            netWt: 2,
            touch: 92,
          },
        ],
      }),
    },
    {
      menu: 'Only Tag Entry',
      url: '/stock/tag-opening',
      query: 'coBook=TGN',
      body: () => tagEntryBody(`G${randomUUID().slice(0, 6)}`),
    },
    {
      menu: 'Tag Cancel',
      url: '/stock/tag-cancel',
      query: 'coBook=TGC',
      body: () => ({ coBook: 'TGC', vchDate: DAY2, lines: [cancelled()] }),
    },
    {
      menu: 'Stock Adjust',
      url: '/stock/stock-adjust',
      query: 'coBook=SAJ',
      body: stockAdjustBody,
    },
  ];

  const state = async () => {
    const all = await snapshotTenant(shop.owner, shop.tenantId);
    all.delete('audit_log');
    return all;
  };
  const bodyOf = async (m: Menu) => m.body((await m.prepare?.()) ?? {});
  const oneOf = (m: Menu) => m.one ?? m.url.split('?')[0]!;
  const open = async (m: Menu, vchNo: string) => shop.ok('GET', `${oneOf(m)}/${vchNo}?${m.query}`);
  const editOf = (m: Menu, view: Json, body: Json): Json => ({
    ...(m.edit ? m.edit(view, body) : body),
    expectedVersion: view.version,
  });
  /** The numbers the menu's own book gained since `before`. */
  const vouchers = async (m: Menu, before: Awaited<ReturnType<typeof state>>) => {
    const coBook = new URLSearchParams(m.query).get('coBook');
    const { added } = diffTenant(before, await state());
    return new Set(
      Object.values(added)
        .flat()
        .filter((r) => r.VCH_NO && r.CO_BOOK === coBook)
        .map((r) => r.VCH_NO),
    );
  };
  const both = <T>(a: Promise<T>, b: Promise<T>) => Promise.all([a, b]);
  const statuses = (...rs: Json[]) => rs.map((r) => r.status).sort();
  const why = (...rs: Json[]) => rs.map((r) => `${r.status} ${r.body}`).join('\n');

  /** Every number of a body, as a path. */
  const numbers = (value: unknown, path: string[] = []): string[][] =>
    typeof value === 'number'
      ? [path]
      : value && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, part]) => numbers(part, [...path, key]))
        : [];
  it.each(MENUS.map((m) => [m.menu, m] as const))(
    '%s: words in a number box are refused with a reason, field by field, and nothing is written',
    async (_name, m) => {
      const body = await bodyOf(m);
      const before = await state();
      const wrong: string[] = [];
      for (const path of numbers(body)) {
        const sent = structuredClone(body);
        const at = path.slice(0, -1).reduce((part: any, key) => part[key], sent);
        at[path.at(-1)!] = 'abc';
        const r = await shop.call('POST', m.url, sent);
        if (r.status !== 400) wrong.push(`${path.join('.')}: ${r.status} ${r.body.slice(0, 90)}`);
      }
      expect.soft(wrong, m.menu).toEqual([]);
      expect(await state()).toEqual(before);
    },
  );

  it.each(MENUS.map((m) => [m.menu, m] as const))(
    '%s: Save twice at once, and once more after a lost answer, is one voucher',
    async (_name, m) => {
      const body = await bodyOf(m);
      const before = await state();
      const headers = { [KEY]: randomUUID() };
      const save = () => shop.call('POST', m.url, body, headers);
      const [a, b] = await both(save(), save());
      const c = await save();
      expect(statuses(a, b, c), why(a, b, c)).toEqual([a.status, a.status, a.status]);
      expect([b.body, c.body]).toEqual([a.body, a.body]);
      expect((await vouchers(m, before)).size).toBe(1);
    },
  );

  it.each(MENUS.map((m) => [m.menu, m] as const))(
    '%s: a change and a delete whose answers were lost can be sent again',
    async (_name, m) => {
      const body = await bodyOf(m);
      const vchNo = no5(await shop.ok('POST', m.url, body));
      const change = editOf(m, await open(m, vchNo), body);
      const headers = { [KEY]: randomUUID() };
      const put = () => shop.call('PUT', `${oneOf(m)}/${vchNo}?${m.query}`, change, headers);
      const first = await put();
      expect(first.status, why(first)).toBe(200);
      const saved = await state();
      const again = await put();
      expect([again.status, again.body]).toEqual([200, first.body]);
      expect(await state()).toEqual(saved);

      const { version } = await open(m, vchNo);
      const gone = { [KEY]: randomUUID() };
      const del = () =>
        shop.call(
          'DELETE',
          `${oneOf(m)}/${vchNo}?${m.query}&expectedVersion=${version ?? ''}`,
          { expectedVersion: version },
          gone,
        );
      const d1 = await del();
      expect(d1.status, why(d1)).toBe(200);
      const deleted = await state();
      const d2 = await del();
      expect([d2.status, d2.body]).toEqual([200, d1.body]);
      expect(await state()).toEqual(deleted);
    },
  );

  it.each(MENUS.map((m) => [m.menu, m] as const))(
    '%s: two users change one voucher, or one deletes what the other changes: one wins, the other is told',
    async (_name, m) => {
      const body = await bodyOf(m);
      const vchNo = no5(await shop.ok('POST', m.url, body));
      const change = editOf(m, await open(m, vchNo), body);
      const url = `${oneOf(m)}/${vchNo}?${m.query}`;
      const other = { cookie: second };
      // Both opened it; the second saves after the first.
      const first = await shop.call('PUT', url, change);
      expect(first.status, why(first)).toBe(200);
      const saved = await state();
      const late = await shop.call('PUT', url, change, other);
      expect.soft(late.status, `late change: ${why(late)}`).toBe(409);
      expect.soft(JSON.parse(late.body).message).toMatch(/changed (by someone else after|since)/);
      const lateDelete = await shop.call(
        'DELETE',
        `${url}&expectedVersion=${change.expectedVersion ?? ''}`,
        { expectedVersion: change.expectedVersion },
        other,
      );
      expect.soft(lateDelete.status, `late delete: ${why(lateDelete)}`).toBe(409);
      expect.soft(await state()).toEqual(saved);
      if (lateDelete.status === 200) return;

      // Both at the same moment.
      const now = editOf(m, await open(m, vchNo), body);
      const key = () => ({ [KEY]: randomUUID() });
      const [x, y] = await both(
        shop.call('PUT', url, now, key()),
        shop.call('PUT', url, now, { ...other, ...key() }),
      );
      expect.soft(statuses(x, y), `two changes: ${why(x, y)}`).toEqual([200, 409]);
      const last = editOf(m, await open(m, vchNo), body);
      const [p, d] = await both(
        shop.call('PUT', url, last, key()),
        shop.call(
          'DELETE',
          `${url}&expectedVersion=${last.expectedVersion ?? ''}`,
          { expectedVersion: last.expectedVersion },
          { ...other, ...key() },
        ),
      );
      expect
        .soft(
          [p.status, d.status].filter((s) => s === 200),
          why(p, d),
        )
        .toHaveLength(1);
      const left = await shop.call('GET', url);
      expect.soft(left.status === 200, `after ${why(p, d)}`).toBe(p.status === 200);
    },
  );

  it.each(MENUS.map((m) => [m.menu, m] as const))(
    '%s: two users save at once and get two numbers',
    async (_name, m) => {
      const [one, two] = [await bodyOf(m), await bodyOf(m)];
      const before = await state();
      const [a, b] = await both(
        shop.call('POST', m.url, one),
        shop.call('POST', m.url, two, { cookie: second }),
      );
      expect([a.status, b.status], why(a, b)).toEqual([a.status, a.status]);
      expect(a.status).toBeLessThan(300);
      const numbers = [no5(JSON.parse(a.body)), no5(JSON.parse(b.body))]
        .map(Number)
        .sort((x, y) => x - y);
      expect(numbers[1]).toBe(numbers[0]! + 1);
      expect((await vouchers(m, before)).size).toBe(2);
    },
  );

  it.each(MENUS.map((m) => [m.menu, m] as const))(
    '%s: the database refusing any one table leaves nothing, and the same Save then works',
    async (_name, m) => {
      const probe = await bodyOf(m);
      const before = await state();
      const vchNo = no5(await shop.ok('POST', m.url, probe));
      const { added } = diffTenant(before, await state());
      const { version } = await open(m, vchNo);
      await shop.ok('DELETE', `${oneOf(m)}/${vchNo}?${m.query}&expectedVersion=${version ?? ''}`, {
        expectedVersion: version,
      });
      const body = await bodyOf(m);
      const clean = await state();
      const headers = { [KEY]: randomUUID() };
      for (const table of Object.keys(added)) {
        await shop.owner.$executeRawUnsafe(
          `CREATE OR REPLACE FUNCTION webcond_refuse() RETURNS trigger LANGUAGE plpgsql AS $f$
           BEGIN IF NEW.tenant_id='${shop.tenantId}' THEN RAISE EXCEPTION 'refused'; END IF; RETURN NEW; END $f$`,
        );
        await shop.owner.$executeRawUnsafe(
          `CREATE CONSTRAINT TRIGGER webcond_refuse AFTER INSERT OR UPDATE ON "${table}" DEFERRABLE INITIALLY DEFERRED
             FOR EACH ROW EXECUTE FUNCTION webcond_refuse()`,
        );
        try {
          const r = await shop.call('POST', m.url, body, headers);
          expect(r.status, `${table}: ${why(r)}`).toBeGreaterThanOrEqual(400);
        } finally {
          await shop.owner.$executeRawUnsafe(`DROP TRIGGER webcond_refuse ON "${table}"`);
        }
        expect(await state(), table).toEqual(clean);
      }
      const r = await shop.call('POST', m.url, body, headers);
      expect(r.status, why(r)).toBeLessThan(300);
    },
  );

  describe('two users on one tag, one advance and one number', () => {
    const at = (url: string) => (body: Json, headers: Record<string, string>) =>
      shop.call('POST', url, body, { [KEY]: randomUUID(), ...headers });
    const line = (t: ReturnType<typeof tag>) => [{ ...t, rate: 6600 }];
    const sale = (t: ReturnType<typeof tag>, headers = {}) =>
      at('/sales')(
        bill2.body({ orders: [], vchDate: DAY2, lines: line(t), cashAmt: 100 }),
        headers,
      );
    const takers: [string, (t: ReturnType<typeof tag>) => Promise<Json>][] = [
      ['another Sales bill', (t) => sale(t, { cookie: second })],
      [
        'Wh Sales',
        (t) =>
          at('/wholesale-sales')(wholesaleGoldBody({ lines: [{ tagNo: t.tagNo }] }), {
            cookie: second,
          }),
      ],
      [
        'Approval Isu',
        (t) =>
          at('/tour/issue')(
            {
              ...MENUS.find((m) => m.menu === 'Approval Isu')!.body({}),
              lines: [{ ...t, touch: 92 }],
            },
            { cookie: second },
          ),
      ],
      [
        'Purchase Rtn',
        (t) =>
          at('/purchase-returns')(
            {
              ...MENUS.find((m) => m.menu === 'Purchase Rtn')!.body({}),
              lines: [{ ...t, touch: 92, rate: 6000 }],
            },
            { cookie: second },
          ),
      ],
      [
        'Tag Cancel',
        (t) =>
          at('/stock/tag-cancel')(
            {
              coBook: 'TGC',
              vchDate: DAY2,
              lines: [{ tagNo: t.tagNo, vchSrno: t.vchSrno }],
            },
            { cookie: second },
          ),
      ],
    ];
    it.each(takers)('a tag sold while %s takes it goes out once', async (_name, take) => {
      const t = tag();
      const before = await state();
      const [a, b] = await both(sale(t), take(t));
      const won = [a, b].filter((r) => r.status === 201);
      expect(won, why(a, b)).toHaveLength(1);
      const lost = [a, b].find((r) => r.status !== 201)!;
      expect(lost.status, why(lost)).toBeLessThan(500);
      expect(String(JSON.parse(lost.body).message ?? ''), why(lost)).not.toBe('');
      const vouchersOf = (side: Record<string, Json[]>) =>
        Object.values(side)
          .flat()
          .filter((r) => r.TAG_NO === t.tagNo && r.VCH_NO)
          .map((r) => `${r.CO_BOOK}/${r.VCH_NO}`);
      const { added, removed } = diffTenant(before, await state());
      // The opening the tag came from is marked by its taker: a changed row, no new voucher.
      const old = new Set(vouchersOf(removed));
      const holders = new Set(vouchersOf(added).filter((v) => !old.has(v)));
      expect(holders.size, [...holders].join()).toBe(1);
    });

    it('one order advance is used by one bill', async () => {
      const no = no5(
        await shop.ok('POST', '/sales-orders?coBook=SOR', {
          ...orderBody('CUST1', 'Retail One', 3, 500),
          vchDate: DAY2,
        }),
      );
      const bill = (headers = {}) =>
        at('/sales')(
          bill2.body({
            vchDate: DAY2,
            lines: line(tag()),
            cashAmt: 100,
            orders: [{ ordNo: no, ordBook: 'SOR', amount: 500 }],
          }),
          headers,
        );
      const [a, b] = await both(bill(), bill({ cookie: second }));
      expect(
        [a, b].filter((r) => r.status === 201),
        why(a, b),
      ).toHaveLength(1);
    });
  });

  it('an order advance is paid back once by two cancels, and is not also used by a bill', async () => {
    const m = MENUS.find((x) => x.menu === 'Order Cancel')!;
    const cancel = (body: Json, headers = {}) =>
      shop.call('POST', m.url, body, { [KEY]: randomUUID(), ...headers });
    const body = await bodyOf(m);
    const [a, b] = await both(cancel(body), cancel(body, { cookie: second }));
    expect(
      [a, b].filter((r) => r.status === 201),
      why(a, b),
    ).toHaveLength(1);
    const next = await bodyOf(m);
    const [c, bill] = await both(
      cancel(next),
      shop.call(
        'POST',
        '/sales',
        bill2.body({
          vchDate: DAY2,
          lines: [{ ...tag(), rate: 6600 }],
          cashAmt: 100,
          orders: [{ ordNo: next.rows[0].ordNo, ordBook: 'SOR', amount: 500 }],
        }),
        { [KEY]: randomUUID(), cookie: second },
      ),
    );
    expect(
      [c, bill].filter((r) => r.status === 201),
      why(c, bill),
    ).toHaveLength(1);
  });

  it('an account refresh beside a save leaves the postings of the voucher as it was saved', async () => {
    const m = MENUS.find((x) => x.menu === 'Contra Entry')!;
    const body = m.body({});
    const no = no5(await shop.ok('POST', m.url, body));
    const legs = () =>
      shop.rows<{ ac: string; amt: number }>(
        `SELECT "AC_CODE" ac,(coalesce("DR_AMT",0)-coalesce("CR_AMT",0))::float amt FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "VCH_NO"='${no}' ORDER BY 1`,
      );
    const URL = '/utilities/data-refresh/data-refresh-account-contra';
    const backup = randomUUID().replaceAll('-', '').repeat(2);
    await shop.exec(
      `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,'01','${backup}',1,now(),1,0,'web conditions')`,
    );
    for (const amount of [111, 222, 333]) {
      await shop.exec(
        `UPDATE "AC_DATA" SET "DR_AMT"=7 WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "VCH_NO"='${no}' AND "AC_CODE"='BANK'`,
      );
      const preview = await shop.ok('POST', `${URL}/preview`, {});
      const change = editOf(m, await open(m, no), {
        ...body,
        lines: body.lines.map((l: Json) => ({ ...l, amount })),
      });
      const [refresh, saved] = await both(
        shop.call('POST', `${URL}/apply`, {
          previewHash: preview.previewHash,
          confirmation: preview.authority?.confirmation,
          reason: 'web conditions test',
          operatorPassword: PASSWORD,
          backupReference: backup,
        }),
        shop.call('PUT', `${m.url}/${no}?${m.query}`, change, { cookie: second }),
      );
      // Either the refresh came first, or it saw the save and asks to review again.
      if (refresh.status !== 200)
        expect(JSON.parse(refresh.body), why(refresh)).toMatchObject({ code: 'stale-preview' });
      expect(saved.status, why(saved)).toBe(200);
      expect(await legs()).toEqual([
        { ac: 'BANK', amt: amount },
        { ac: 'CASH', amt: -amount },
      ]);
    }
  });

  describe('an answer that is not the one the key belongs to', () => {
    const receipt = (amount: number) => ({ ...cash('RCT', 'CUST1', 'cash')(), amount });
    it('names the saved voucher to its own user, and nothing to another', async () => {
      const headers = { [KEY]: randomUUID() };
      const no = no5(JSON.parse((await shop.call('POST', '/receipts', receipt(11), headers)).body));
      const before = await state();
      const own = await shop.call('POST', '/receipts', receipt(12), headers);
      expect(own.status).toBe(409);
      expect(JSON.parse(own.body)).toMatchObject({
        error: 'idempotency-key-reused',
        saved: { vchNo: no },
      });
      expect(JSON.parse(own.body).message).toContain(`it is voucher ${no}`);
      const others = await shop.call('POST', '/receipts', receipt(11), {
        ...headers,
        cookie: second,
      });
      expect(others.status).toBe(409);
      expect(others.body).not.toContain(no);
      expect(await state()).toEqual(before);
    });

    it('a change of one voucher is no answer for another voucher', async () => {
      const m = MENUS.find((x) => x.menu === 'Cash Received')!;
      const [one, two] = [
        no5(await shop.ok('POST', m.url, receipt(21))),
        no5(await shop.ok('POST', m.url, receipt(22))),
      ];
      const headers = { [KEY]: randomUUID() };
      const put = (no: string) =>
        shop.call('PUT', `/receipts/${no}?coBook=RCT`, receipt(23), headers);
      expect((await put(one)).status).toBe(200);
      expect((await put(two)).status).toBe(409);
      expect((await open(m, two)).amount).toBe(22);
    });
  });

  describe('masters, openings and rates', () => {
    it('Item Opening: the sheet of one metal is saved once, and the second user is told', async () => {
      const read = '/stock/item-opening/type/S';
      const { version } = await shop.ok('GET', read);
      const row = { itCode: 'ORS', pcs: 1, grossWt: 11, netWt: 11, touch: 92, fineWt: 10.12 };
      const headers = { [KEY]: randomUUID() };
      const save = (h: Record<string, string>) =>
        shop.call('PUT', read, { expectedVersion: version, rows: [row] }, h);
      const [a, b] = await both(save(headers), save(headers));
      expect([a.status, b.status], why(a, b)).toEqual([200, 200]);
      expect(b.body).toBe(a.body);
      const saved = await state();
      const late = await save({ [KEY]: randomUUID(), cookie: second });
      expect(late.status, why(late)).toBe(409);
      const lateDelete = await shop.call(
        'DELETE',
        `${read}?expectedVersion=${version}`,
        undefined,
        { [KEY]: randomUUID(), cookie: second },
      );
      expect(lateDelete.status, why(lateDelete)).toBe(409);
      expect(await state()).toEqual(saved);
    });

    const DAY = '2026-03-31';
    const cases: [string, () => Promise<{ save: (h: Json) => Promise<Json>; read: string }>][] = [
      [
        'Party Opening',
        async () => {
          const read = '/ac-opbl/CUST1';
          const { version } = await shop.ok('GET', read);
          return {
            read,
            save: (h) =>
              shop.call(
                'POST',
                '/ac-opbl',
                {
                  acCode: 'CUST1',
                  amount: 10 + Math.random(),
                  sign: 'D',
                  expectedVersion: version,
                },
                h,
              ),
          };
        },
      ],
      [
        'Daily Rate',
        async () => {
          const read = `/daily-rate?date=${DAY}`;
          const day = await shop.ok('GET', read);
          return {
            read,
            save: (h) =>
              shop.call(
                'POST',
                '/daily-rate',
                {
                  date: DAY,
                  goldRate: 70000 + Math.floor(Math.random() * 1000),
                  silverRate: 800,
                  expectedVersion: day.version,
                  rows: day.groups.map((g: Json) => ({
                    grCode: g.grCode,
                    touch: g.touch,
                    rate: 5,
                  })),
                },
                h,
              ),
          };
        },
      ],
    ];
    it.each(cases)(
      '%s: the second of two users is told, and nothing is overwritten',
      async (_n, make) => {
        const { save, read } = await make();
        const [a, b] = await both(
          save({ [KEY]: randomUUID() }),
          save({ [KEY]: randomUUID(), cookie: second }),
        );
        expect(
          [a.status, b.status].filter((s) => s === 409),
          why(a, b),
        ).toHaveLength(1);
        expect(
          [a.status, b.status].filter((s) => s < 300),
          why(a, b),
        ).toHaveLength(1);
        expect(JSON.parse([a, b].find((r) => r.status === 409)!.body).message).toMatch(
          /changed by someone else/,
        );
        const saved = await shop.ok('GET', read);
        const late = await save({ [KEY]: randomUUID() });
        expect(late.status).toBe(409);
        expect(await shop.ok('GET', read)).toEqual(saved);
      },
    );

    const MASTERS: [string, string, Json][] = [
      ['Product', '/masters/product-master', { code: 'W1', name: 'Product W1' }],
      ['Party', '/masters/party-master', { code: 'W1', name: 'Party W1', group: '20' }],
      [
        'Address',
        '/masters/address-master',
        { code: '010001', name: 'WEB ONE', group: 'customer' },
      ],
      [
        'Group',
        '/masters/group-master',
        {
          code: 'W1',
          name: 'Group W1',
          itemType: 'G',
          tradeType: 'GO',
          rateTouch: '91.60',
          saleAc: '00025',
          purcAc: '00030',
        },
      ],
      [
        'Item',
        '/masters/item-master',
        {
          code: 'W1',
          productCode: 'W1',
          groupCode: 'W1',
          name: 'ITEM W1',
          itType: 'G',
          tagType: 'G',
          tradeType: 'GO',
        },
      ],
      [
        'Tax',
        '/masters/tax-master',
        {
          code: 'W1',
          name: 'Tax W1',
          pct: '3',
          addPct: '',
          account: '00085',
          components: [{ taxType: 'igst', name: 'igst 3%', account: '00087', pct: '3' }],
        },
      ],
      [
        'Employee',
        '/masters/employee-master',
        { code: 'W1', name: 'Employee W1', account: 'CAPTL', amount: '1', dayHours: '8', user: '' },
      ],
      [
        'Books',
        '/masters/books-master',
        {
          code: 'Z01',
          name: 'Web Sales',
          short: 'ZS',
          curUse: 'Y',
          family: 'SALES',
          itemType: 'G',
          inout: 'O',
          bookType: 'T',
          vchSeries: 'ZS',
          resetBook: 'R1',
          trfrBook: 'T1',
          mobileEntry: 'Y',
          slots: [{ srNo: 2, acCode: 'CASH' }],
        },
      ],
    ];
    it.each(MASTERS)(
      '%s: Save sent twice makes one, and the lost change is answered again',
      async (_n, url, body) => {
        const headers = { [KEY]: randomUUID() };
        const save = () => shop.call('POST', url, body, headers);
        const [a, b] = await both(save(), save());
        expect([a.status, b.status], why(a, b)).toEqual([201, 201]);
        expect(b.body).toBe(a.body);
        const { version } = await shop.ok('GET', `${url}/${body.code}`);
        const change = { [KEY]: randomUUID() };
        const put = () =>
          shop.call(
            'PUT',
            `${url}/${body.code}`,
            { ...body, name: 'Changed', expectedVersion: version },
            change,
          );
        const first = await put();
        expect(first.status, why(first)).toBe(200);
        const after = await state();
        const again = await put();
        expect(again.status, why(again)).toBe(200);
        expect(await state()).toEqual(after);
        const late = await shop.call(
          'PUT',
          `${url}/${body.code}`,
          { ...body, name: 'Late', expectedVersion: version },
          { cookie: second },
        );
        expect(late.status, why(late)).toBe(409);
        expect(await state()).toEqual(after);
      },
    );
  });
});
