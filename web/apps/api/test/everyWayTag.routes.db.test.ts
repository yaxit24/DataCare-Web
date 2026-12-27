import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Tag Stock every way: the six lists, Tag Summ and Product Stk, every filter alone and two together, the
 * year, one day, an empty month and the new year. What must come out is worked out from MOVES, every movement of every tag
 * written down by hand from the vouchers, not read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';

const TAGS: Record<
  string,
  { it: 'ORG' | 'ORS'; gwt: number; nwt: number; size?: string; mrp?: number }
> = {
  ORG100001: { it: 'ORG', gwt: 10.5, nwt: 10 },
  ORG100002: { it: 'ORG', gwt: 10, nwt: 10 },
  DAY1: { it: 'ORG', gwt: 5.5, nwt: 5 },
  DAY2: { it: 'ORG', gwt: 6.5, nwt: 6 },
  DAY3: { it: 'ORG', gwt: 7.5, nwt: 7 },
  DAY4: { it: 'ORG', gwt: 8.5, nwt: 8 },
  GEN1: { it: 'ORG', gwt: 5, nwt: 5 },
  // The tags this test adds on the last day of the year.
  EWA: { it: 'ORG', gwt: 4.2, nwt: 4, size: '18', mrp: 40000 },
  EWB: { it: 'ORS', gwt: 20, nwt: 20, size: '7' },
  EWC: { it: 'ORG', gwt: 3, nwt: 3, size: '18', mrp: 30000 },
};
const ITEM = {
  ORG: { type: 'G', product: 'OR', group: 'GO' },
  ORS: { type: 'S', product: 'OR', group: 'SL' },
};
interface Move {
  year: string;
  date: string;
  book: string;
  vch: string;
  tag: string;
  sign: '+' | '-';
  /** The voucher makes the tag (a BAR_DETL row), so In Tag lists it. */
  makes: boolean;
  /** A tag that comes back on a Sales Return is a new tag of the same number: its own movements count for it. */
  again: boolean;
}
const move = (
  date: string,
  book: string,
  vch: string,
  tag: string,
  sign: '+' | '-',
  what = '',
): Move => ({
  year: date === DAY3 ? NEXT : YEAR,
  date,
  book,
  vch,
  tag,
  sign,
  makes: what !== '',
  again: what === 'again',
});
const MOVES: Move[] = [
  move(DAY1, 'PR', '00001', 'ORG100001', '+', 'new'),
  move(DAY1, 'PR', '00001', 'ORG100002', '+', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY1', '+', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY2', '+', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY3', '+', 'new'),
  move(DAY1, 'TOP', '00001', 'DAY4', '+', 'new'),
  move(DAY1, 'SL', '00001', 'DAY1', '-'),
  move(DAY1, 'TUR', '00001', 'DAY2', '-'),
  move(DAY1, 'TUR', '00001', 'DAY3', '-'),
  move(DAY1, 'TRR', '00001', 'DAY2', '+'),
  // A sale of a tag that is out on approval takes it back first.
  move(DAY1, 'SL', '00003', 'DAY3', '+'),
  move(DAY1, 'SL', '00003', 'DAY3', '-'),
  move(DAY1, '346', '00001', 'DAY1', '+', 'again'),
  move(DAY1, 'PRT', '00001', 'ORG100002', '-'),
  move(DAY1, 'TGC', '00001', 'DAY4', '-'),
  move(DAY2, 'WHS', '00001', 'DAY2', '-'),
  move(DAY2, 'TGN', '00001', 'GEN1', '+', 'new'),
  move(DAY2, 'TOP', '00002', 'EWA', '+', 'new'),
  move(DAY2, 'TOP', '00002', 'EWB', '+', 'new'),
  move(DAY2, 'TOP', '00002', 'EWC', '+', 'new'),
  move(DAY2, 'TUR', '00002', 'EWC', '-'),
  move(DAY3, 'SL', '00002', 'EWA', '-'),
];
const tagKey = (m: Move) => (m.again ? `${m.tag}/again` : m.tag);
const PENDING = MOVES.filter((m) => m.book === 'TUR' && m.tag === 'EWC');

interface Ask {
  size?: string;
  bookCode?: string;
  tagNo?: string;
}
const FILTERS: [param: string, value: string, keep: (tag: string) => boolean][] = [
  ['size', '18', (t) => TAGS[t]!.size === '18'],
  ['itCode', 'ORS', (t) => TAGS[t]!.it === 'ORS'],
  ['prCode', 'OR', (t) => ITEM[TAGS[t]!.it].product === 'OR'],
  ['grCode', 'GO', (t) => ITEM[TAGS[t]!.it].group === 'GO'],
  ['itType', 'S', (t) => ITEM[TAGS[t]!.it].type === 'S'],
  ['tagNo', 'DAY1', (t) => t === 'DAY1'],
  ['search', 'ew', (t) => t.includes('EW')],
  ['bookCode', 'TOP', () => true],
  ['bookCode', 'SL', () => true],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2025-04-01', DAY2],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, DAY3, DAY3],
];
type Line = { tag: string; vch: string; book: string; date: string; sign: string };

/** Pairs of filters are asked for the longest period of each year; the others take each filter alone. */
const whole = ([, from]: (typeof PERIODS)[number]) => from === '2025-04-01' || from === DAY3;

/** The six lists of RP_TAG.cs:3957-4274, over MOVES. */
function expected(
  tab: string,
  [year, from, to]: (typeof PERIODS)[number],
  ask: Ask,
  keep: (tag: string) => boolean,
  summ = false,
): Line[] {
  const line = (m: Move, sign = ''): Line => ({
    tag: m.tag,
    vch: m.vch,
    book: m.book,
    date: m.date,
    sign,
  });
  const ofBook = (m: Move) => !ask.bookCode || m.book === ask.bookCode;
  const mine = MOVES.filter((m) => keep(m.tag));
  const period = (m: Move) => m.year === year && m.date >= from && m.date <= to;
  if (tab === 'in')
    return mine.filter((m) => m.makes && period(m) && ofBook(m)).map((m) => line(m));
  if (tab === 'out')
    return mine.filter((m) => m.sign === '-' && period(m) && ofBook(m)).map((m) => line(m));
  // With a tag number the dates are not read (:4240).
  if (tab === 'all')
    return mine
      .filter((m) => (ask.tagNo ? m.year === year : period(m)) && ofBook(m))
      .map((m) => line(m, m.sign));
  if (tab === 'apr')
    return PENDING.filter((m) => keep(m.tag) && m.date <= to && ofBook(m)).map((m) => line(m));
  // Stock and Mrp: the movements up to To leave the tag in; a tag of last year is still there.
  const left = (made: Move, until: string, count: (m: Move) => boolean) =>
    MOVES.filter(
      (m) => tagKey(m) === tagKey(made) && m.year <= year && m.date <= until && count(m),
    ).reduce((n, m) => n + (m.sign === '+' ? 1 : -1), 0) > 0;
  return mine
    .filter((m) => m.makes && (tab !== 'mrp' || (TAGS[m.tag]!.mrp ?? 0) !== 0))
    .filter((m) =>
      summ
        ? // Tag Summ, Stock: in stock on To and today too; the book is the tag's own (:7949-8050).
          ofBook(m) && left(m, to, () => true) && left(m, '9999', () => true)
        : left(m, to, ofBook),
    )
    .map((m) => line(m));
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const sorted = <T>(rows: T[]) => rows.map((x) => JSON.stringify(x)).sort();

(enabled ? describe : describe.skip)('Tag Stock, every way', () => {
  let shop: Shop;
  const get = async (query: Record<string, string>) => {
    const r = await shop.call('GET', `/reports/tag-stock?${new URLSearchParams(query)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return JSON.parse(r.body);
  };
  /** Each filter alone, every two together (not two books), and none. */
  const asks = (pairs: boolean) => {
    const out: { ask: Record<string, string>; of: number[] }[] = [{ ask: {}, of: [] }];
    FILTERS.forEach(([param, value], i) => {
      out.push({ ask: { [param]: value }, of: [i] });
      if (pairs)
        FILTERS.slice(i + 1).forEach(([other, with_], j) => {
          if (other !== param)
            out.push({ ask: { [param]: value, [other]: with_ }, of: [i, i + 1 + j] });
        });
    });
    return out;
  };
  const keeps = (of: number[], less?: string) => (tag: string) =>
    of.every((i) => FILTERS[i]![0] === less || FILTERS[i]![2](tag));

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-tag');
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    const line = (tagNo: string) => {
      const t = TAGS[tagNo]!;
      return {
        tagNo,
        itCode: t.it,
        pcs: 1,
        grossWt: t.gwt,
        netWt: t.nwt,
        lessWt: r3(t.gwt - t.nwt),
      };
    };
    await shop.ok('POST', '/stock/tag-opening', {
      coBook: 'TOP',
      vchDate: DAY2,
      lines: ['EWA', 'EWB', 'EWC'].map((tag) => ({
        ...line(tag),
        touch: 92,
        itmSize: TAGS[tag]!.size,
        mrp: TAGS[tag]!.mrp ?? 0,
      })),
    });
    const [made] = await shop.rows<{ id: number }>(
      `SELECT "VCH_SRNO"::int id FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='EWC'`,
    );
    await shop.ok('POST', '/tour/issue', {
      coBook: 'TUR',
      vchDate: DAY2,
      partyAc: 'CUST1',
      empCode: '001',
      lines: [
        {
          itCode: 'ORG',
          tagNo: 'EWC',
          vchSrno: made!.id,
          pcs: 1,
          grossWt: 3,
          netWt: 3,
          touch: 92,
          fineWt: 2.76,
          karigarNetWt: 3,
          karigarTouch: 92,
          karigarFine: 2.76,
          // The tag pick fills it (TR_APR_ISU.cs:4840-4862).
          itmSize: '18',
        },
      ],
    });
    const [sold] = await shop.rows<{ id: number }>(
      `SELECT "VCH_SRNO"::int id FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='EWA'`,
    );
    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear(NEXT);
    await shop.ok('POST', '/sales', {
      coBook: 'SL',
      acCode: 'CUST1',
      vchDate: DAY3,
      taxRatePct: 3,
      taxCode: '10',
      interState: false,
      lines: [
        {
          itCode: 'ORG',
          tagNo: 'EWA',
          vchSrno: sold!.id,
          pcs: 1,
          grossWt: 4.2,
          netWt: 4,
          itmSize: '18',
          rate: 6700,
        },
      ],
    });
  }, 240_000);
  afterAll(async () => shop?.close());

  const YEARS = [YEAR, NEXT];
  for (const [open, tab] of YEARS.flatMap((y) =>
    ['in', 'out', 'stock', 'mrp', 'apr', 'all'].map((t) => [y, t] as const),
  ))
    it(`${open} ${tab}: the tags of every filter and period, their totals and the file`, async () => {
      let seen = 0;
      for (const period of PERIODS.filter(([year]) => year === open)) {
        const [year, fromDate, toDate] = period;
        if (shop.year !== year) await shop.openYear(year);
        for (const { ask, of } of asks(whole(period))) {
          const what = `${tab} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
          const want = expected(tab, period, ask, keeps(of));
          const report = await get({ tab, fromDate, toDate, ...ask });
          const got: Line[] = report.rows.map((x: Record<string, string>) => ({
            tag: x.tagNo,
            vch: x.vchNo,
            book: x.book,
            date: x.vchDate,
            sign: x.sign ?? '',
          }));
          expect(sorted(got), what).toEqual(sorted(want));
          for (const x of report.rows) {
            const t = TAGS[x.tagNo]!;
            expect([x.itCode, x.pcs, x.grossWt, x.netWt, x.size ?? ''], what).toEqual([
              t.it,
              1,
              t.gwt,
              t.nwt,
              t.size ?? '',
            ]);
          }
          const sum = (of_: (tag: string) => number) =>
            r3(want.reduce((n, l) => n + of_(l.tag), 0));
          expect(report.totals, what).toMatchObject({
            count: want.length,
            pcs: want.length,
            grossWt: sum((t) => TAGS[t]!.gwt),
            netWt: sum((t) => TAGS[t]!.nwt),
            ...(tab === 'stock' || tab === 'mrp' ? { mrp: sum((t) => TAGS[t]!.mrp ?? 0) } : {}),
          });
          seen += want.length;
        }
        const csv = await shop.call(
          'GET',
          `/reports/tag-stock.csv?${new URLSearchParams({ tab, fromDate, toDate })}`,
        );
        expect(csv.status).toBe(200);
        for (const l of expected(tab, period, {}, () => true)) expect(csv.body).toContain(l.tag);
      }
      if (open === YEAR) expect(seen).toBeGreaterThan(10);
    }, 120_000);

  it('Tag Summ and Product Stk: one line for each item or product', async () => {
    let seen = 0;
    for (const period of PERIODS) {
      const [year, fromDate, toDate] = period;
      if (shop.year !== year) await shop.openYear(year);
      for (const view of ['item', 'product'])
        for (const tab of view === 'item' ? ['in', 'out', 'stock', 'mrp', 'apr'] : ['stock'])
          for (const { ask, of } of asks(whole(period))) {
            const what = `${view} ${tab} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
            const summ = view === 'item' && tab === 'stock';
            // Tag Summ, Stock does not read Size (:7949-8050).
            const want = expected(tab, period, ask, keeps(of, summ ? 'size' : undefined), summ);
            const lines = new Map<string, [string, number, number, number]>();
            for (const { tag } of want) {
              const t = TAGS[tag]!;
              const key = view === 'item' ? t.it : ITEM[t.it].product;
              const at = lines.get(key) ?? [key, 0, 0, 0];
              lines.set(key, [key, at[1] + 1, r3(at[2] + t.gwt), r3(at[3] + t.nwt)]);
            }
            const report = await get({ tab, view, fromDate, toDate, ...ask });
            expect(
              sorted(
                report.rows.map((x: Record<string, unknown>) => [x.key, x.qty, x.grossWt, x.netWt]),
              ),
              what,
            ).toEqual(sorted([...lines.values()]));
            seen += lines.size;
          }
    }
    expect(seen).toBeGreaterThan(50);
  }, 120_000);
});
