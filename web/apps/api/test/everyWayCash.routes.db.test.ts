import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Cash Bank every way: the cash, the bank and a party's account, every book alone, the year, one
 * day, an empty month and the new year, screen against file and print. What must come out is worked out from ENTRIES, every
 * voucher that touches the three accounts, written down by hand; nothing expected is read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';
const DAY4 = '2026-04-02';

const NAME: Record<string, string> = {
  CASH: 'CASH ON HAND',
  BANK: 'BANK A/C',
  SALES: 'SALES A/C',
  CUST1: 'Retail One',
  CUST2: 'Retail Two',
  SUPP1: 'Supplier One',
  WHOL1: 'Wholesaler',
};
const AREA: Record<string, string> = { CUST1: 'NORTH', SUPP1: 'WEST' };
/** Book: its name and, for the sales books, that the party is the name on the bill. */
const BOOK: Record<string, string> = {
  BKP: 'Bank Payment',
  BKR: 'Bank Received',
  CON: 'Contra',
  ORC: 'Order Cancel',
  PAY: 'Payment',
  PR: 'Purchase',
  RCT: 'Receipt',
  SL: 'Sales',
  SOR: 'Sales Order',
  WHS: 'Wholesale Sale',
};
interface Entry {
  year: string;
  date: string;
  book: string;
  vch: string;
  /** Money into the first account out of the second. */
  to: string;
  from: string;
  amt: number;
  /** The name written on a bill. */
  bill?: string;
}
const entry = (
  [year, date, book, vch]: [string, string, string, string],
  to: string,
  from: string,
  amt: number,
  bill?: string,
): Entry => ({ year, date, book, vch, to, from, amt, bill });
const ENTRIES: Entry[] = [
  entry([YEAR, DAY1, 'PR', '00001'], 'SUPP1', 'CASH', 10000, 'Supplier One'),
  entry([YEAR, DAY1, 'SOR', '00001'], 'CASH', 'CUST1', 20000),
  // Bill 1: 5000 cash, 3000 card, 2000 UPI. The bills of the shared shop are saved without a name.
  entry([YEAR, DAY1, 'SL', '00001'], 'CASH', 'CUST2', 5000, ''),
  entry([YEAR, DAY1, 'SL', '00001'], 'BANK', 'CUST2', 3000, ''),
  entry([YEAR, DAY1, 'SL', '00001'], 'BANK', 'CUST2', 2000, ''),
  // Bill 2: 8 g x 6600 and 3%.
  entry([YEAR, DAY1, 'SL', '00002'], 'CUST1', 'SALES', 54384, ''),
  entry([YEAR, DAY1, 'SL', '00002'], 'CASH', 'CUST1', 30000, ''),
  entry([YEAR, DAY1, 'RCT', '00001'], 'CASH', 'CUST2', 5000),
  entry([YEAR, DAY1, 'BKR', '00001'], 'BANK', 'CUST2', 7000),
  entry([YEAR, DAY1, 'PAY', '00001'], 'SUPP1', 'CASH', 4000),
  entry([YEAR, DAY1, 'BKP', '00001'], 'SUPP1', 'BANK', 50000),
  entry([YEAR, DAY1, 'CON', '00001'], 'BANK', 'CASH', 15000),
  entry([YEAR, DAY1, 'SOR', '00002'], 'CASH', 'CUST2', 3000),
  entry([YEAR, DAY1, 'ORC', '00001'], 'CUST2', 'CASH', 2800),
  entry([YEAR, DAY2, 'WHS', '00001'], 'CASH', 'WHOL1', 2000),
  // The new year: 3 g and 1 g x 6700 with 3%.
  entry([NEXT, DAY3, 'SL', '00001'], 'CUST1', 'SALES', 20703, ''),
  entry([NEXT, DAY3, 'SL', '00002'], 'CUST1', 'SALES', 6901, 'Asha'),
  entry([NEXT, DAY3, 'SL', '00002'], 'CASH', 'CUST1', 6000, 'Asha'),
  entry([NEXT, DAY3, 'SL', '00002'], 'BANK', 'CUST1', 901, 'Asha'),
  entry([NEXT, DAY3, 'RCT', '00001'], 'CASH', 'CUST1', 5000),
  entry([NEXT, DAY4, 'CON', '00001'], 'CASH', 'BANK', 3000),
  entry([NEXT, DAY4, 'PAY', '00001'], 'SUPP1', 'CASH', 1200),
];
/** Party Opening of the first year; money the account has is Dr. */
const OPENING: Record<string, number> = { CASH: 200000, BANK: 500000, CUST1: 25000 };

const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2025-04-01', DAY2],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, DAY3, '2027-03-31'],
  [NEXT, DAY3, DAY3],
  [NEXT, DAY4, DAY4],
  [NEXT, '2026-05-01', '2026-05-31'],
];

const sum = (list: { net: number }[]) => list.reduce((n, x) => n + x.net, 0);
/** The entries of one account as the desktop signs them: Cr up, Dr down. */
const of = (ac: string) =>
  ENTRIES.filter((e) => e.to === ac || e.from === ac).map((e) => ({
    ...e,
    net: e.to === ac ? -e.amt : e.amt,
    other: e.to === ac ? e.from : e.to,
  }));
/**
 * The balance before a day in the year's own database (RP_CASH_BANK.cs:3160): the opening of the year, which is one row of
 * book 000, and the year's vouchers. With a Book only that book's rows of this year count, so the carried balance does not.
 */
const before = (ac: string, year: string, day: string, book = '') => {
  const earlier = of(ac).filter((e) => e.date < day && (!book || e.book === book));
  if (book) return sum(earlier.filter((e) => e.year === year));
  return sum(earlier) - OPENING[ac]!;
};
const within = (ac: string, year: string, from: string, to: string, book = '') =>
  of(ac).filter(
    (e) => e.year === year && e.date >= from && e.date <= to && (!book || e.book === book),
  );
const drCr = (net: number) => [Math.max(-net, 0), Math.max(net, 0)];
const side = (net: number) => (net > 0 ? 'Cr' : net < 0 ? 'Dr' : '');

(enabled ? describe : describe.skip)('Cash Bank, every way', () => {
  let shop: Shop;
  const open = async (year: string) => {
    if (shop.year !== year) await shop.openYear(year);
  };
  const call = async (path: string, query: Record<string, string>) => {
    const r = await shop.call('GET', `/reports/cash-book${path}?${new URLSearchParams(query)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return r.body as string;
  };

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-cash');
    for (const [code, area] of Object.entries(AREA))
      await shop.exec(
        `UPDATE "AC_MAST" SET "AC_AREA"=$3 WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        ...[code, area],
      );
    await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST1', acName: 'Asha', vchDate: DAY3 },
      ...{ taxRatePct: 3, taxCode: '10', interState: false },
      lines: [{ itCode: 'ORG', pcs: 1, grossWt: 1, netWt: 1, rate: 6700 }],
      ...{ cashAmt: 6000, upiAmt: 901, upiRows: [{ acCode: 'BANK', upiId: 'U2', amount: 901 }] },
    });
    await shop.ok('POST', '/receipts', {
      ...{ coBook: 'RCT', partyAc: 'CUST1', amount: 5000, mode: 'cash', vchDate: DAY3 },
    });
    shop.setClock('2026-04-02T06:00:00Z');
    await shop.openYear(NEXT);
    await shop.ok('POST', '/contra', {
      ...{ coBook: 'CON', vchDate: DAY4 },
      lines: [
        { crdr: 'CR', acCode: 'BANK', amount: 3000 },
        { crdr: 'DR', acCode: 'CASH', amount: 3000 },
      ],
    });
    await shop.ok('POST', '/payments', {
      ...{ coBook: 'PAY', partyAc: 'SUPP1', amount: 1200, mode: 'cash', vchDate: DAY4 },
    });
  }, 240_000);
  afterAll(async () => shop?.close());

  for (const [year, ac] of [NEXT, YEAR].flatMap((y) =>
    ['CASH', 'BANK', 'CUST1'].map((a) => [y, a] as const),
  )) {
    it(`${year} ${ac}: opening, lines, running balance and total of every book and period`, async () => {
      await open(year);
      for (const [, fromDate, toDate] of PERIODS.filter(([y]) => y === year))
        for (const book of ['', ...Object.keys(BOOK)]) {
          const what = `${ac} ${fromDate} ${toDate} ${book || 'all books'}`;
          const query = { partyCode: ac, fromDate, toDate, ...(book ? { bookCode: book } : {}) };
          const list = within(ac, year, fromDate, toDate, book);
          const opening = before(ac, year, fromDate, book);
          const got = JSON.parse(await call('', query));
          expect(got.opening.net, what).toBe(opening);
          const lines = got.rows.filter((r: { kind: string }) => r.kind === 'entry');
          const text = (rows: unknown[][]) => rows.map((r) => JSON.stringify(r)).sort();
          expect(
            text(
              lines.map((r: Record<string, unknown>) => [
                ...[r.date, r.book, r.vchNo, r.party, r.area, r.drAmt, r.crAmt],
              ]),
            ),
            what,
          ).toEqual(
            text(
              list.map((e) => [
                ...[e.date, BOOK[e.book], e.vch, e.bill ?? NAME[e.other], AREA[e.other] ?? ''],
                ...drCr(e.net),
              ]),
            ),
          );
          // By date and the name of the book, with the balance after each line.
          const order = lines.map((r: { date: string; book: string }) => `${r.date} ${r.book}`);
          expect(order, what).toEqual([...order].sort());
          let balance = opening;
          for (const r of lines) {
            balance += r.crAmt - r.drAmt;
            expect([r.balAmt, r.side], what).toEqual([Math.abs(balance), side(balance)]);
          }
          const [dr, cr] = [0, 1].map(
            (i) => drCr(opening)[i]! + list.reduce((n, e) => n + drCr(e.net)[i]!, 0),
          );
          expect(got.totals, what).toEqual({
            ...{ drAmt: dr, crAmt: cr, balAmt: Math.abs(cr! - dr!), side: side(cr! - dr!) },
          });
        }
    }, 120_000);

    it(`${year} ${ac}: the print has the same money, its opening without the Book`, async () => {
      await open(year);
      const money = (s: string) => Number(s.replaceAll(',', '') || 0);
      for (const [, fromDate, toDate] of PERIODS.filter(([y]) => y === year))
        for (const book of ['', 'SL', 'CON']) {
          const what = `${ac} ${fromDate} ${toDate} ${book || 'all books'}`;
          const query = { partyCode: ac, fromDate, toDate, ...(book ? { bookCode: book } : {}) };
          const list = within(ac, year, fromDate, toDate, book);
          const opening = before(ac, year, fromDate);
          const html = await call('/print', { ...query, format: 'html' });
          const rows = [...html.matchAll(/<tr(?: class="group")?>(.*?)<\/tr>/g)].map((m) =>
            [...m[1]!.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) => c[1]!),
          );
          const amounts = (label: string) =>
            rows
              .find((r) => r[0] === label)!
              .slice(1, 3)
              .map(money);
          expect(amounts('Opening Balance :'), what).toEqual(drCr(opening));
          const [dr, cr] = [0, 1].map(
            (i) => drCr(opening)[i]! + list.reduce((n, e) => n + drCr(e.net)[i]!, 0),
          );
          expect(amounts('Transaction Total :'), what).toEqual([dr, cr]);
          // The balancing figure: a Dr balance stands under Credit.
          expect(amounts('Closing Balance :'), what).toEqual(drCr(dr! - cr!));
          expect(
            rows
              .filter((r) => r.length === 8 && r[1] !== '')
              .map((r) => [r[1], r[2], r[3], money(r[4]!), money(r[5]!)].join('|'))
              .sort(),
            what,
          ).toEqual(
            list
              .map((e) =>
                [
                  ...[e.vch, e.date.split('-').reverse().join('/'), NAME[e.other]],
                  ...drCr(e.net),
                ].join('|'),
              )
              .sort(),
          );
        }
    }, 120_000);
  }

  it('the file has the lines and the total of the screen', async () => {
    await open(YEAR);
    const csv = await call('/export.csv', { partyCode: 'BANK', fromDate: DAY1, toDate: DAY2 });
    const rows = csv.trim().split(/\r?\n/);
    // The heading, the opening, five lines and the total.
    expect(rows).toHaveLength(8);
    expect(rows[1]).toContain('Op Balance');
    for (const e of within('BANK', YEAR, DAY1, DAY2))
      expect(
        rows.filter((r) => r.includes(BOOK[e.book]!) && r.includes(`,${e.amt},`)),
        `${e.book} ${e.amt}`,
      ).toHaveLength(1);
    expect(rows.at(-1)).toContain('Total :');
    expect(rows.at(-1)).toContain(',477000,Dr');
  });

  it('a payment deleted: the cash follows', async () => {
    await open(NEXT);
    const cash = async () =>
      JSON.parse(await call('', { partyCode: 'CASH', fromDate: DAY3, toDate: DAY4 })).totals.balAmt;
    // 233200 of last year, then 6000 + 5000 + 3000 - 1200.
    expect(await cash()).toBe(246000);
    expect((await shop.remove('/payments/00001', `coBook=PAY&coYear=${NEXT}`)).status).toBe(200);
    expect(await cash()).toBe(247200);
  });
});
