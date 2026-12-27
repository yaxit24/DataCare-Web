import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openShop, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import { addParties, retailDay, YEAR } from './support/wholeDayRetail.js';
import { DAY2, wholesaleDay } from './support/wholeDayWholesale.js';

/**
 * PRACTICAL-TEST.md E5, Ledger Report every way: a shop with vouchers of every kind in two years, every filter alone and
 * two together, every view, one day, the year and an empty period, screen against file and print. What must come out is
 * worked out here from the plain posted rows of ONE year, carried openings included, as RP_LEDR reads its year's own
 * database; the web gets there another way (the history of every year, accountLedgerShared.ts acDataScope).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const NEXT = '2026-2027';
const DAY3 = '2026-04-01';

type Row = {
  ac: string;
  year: string;
  book: string;
  vch: string;
  date: string;
  time: string;
  key: string;
  dr: number;
  cr: number;
  metal: string;
  sign: string;
  fine: number;
};
const r = (v: number, dp: number) => {
  const x = Math.round((v + Math.sign(v) * 1e-9) * 10 ** dp) / 10 ** dp;
  return x === 0 ? 0 : x;
};
/** Money, gold and silver of rows, credit and '+' up. */
const worth = (rows: Row[]) => {
  const fine = (metal: string) =>
    rows.reduce((t, x) => t + (x.metal === metal ? (x.sign === '+' ? x.fine : -x.fine) : 0), 0);
  return [
    r(
      rows.reduce((t, x) => t + x.cr - x.dr, 0),
      2,
    ),
    r(fine('G'), 3),
    r(fine('S'), 3),
  ];
};
const shown = (x: Json) => [
  r(x.crAmt - x.drAmt, 2),
  r(x.crGold - x.drGold, 3),
  r(x.crSilver - x.drSilver, 3),
];
const by = <T extends unknown[]>(rows: T[]) =>
  rows.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));

(enabled ? describe : describe.skip)('Ledger Report, every way', () => {
  let shop: Shop;
  let posted: Row[] = [];
  let masters: Json[] = [];

  const FILTERS: [param: string, column: string, value: string][] = [
    ['accountType', 'AC_TYPE', 'B'],
    ['accountGroup', 'AC_GR', '20'],
    ['khataNo', 'AC_KHATA_NO', 'K1'],
    ['refAccount', 'AC_REF_CODE', 'SUPP1'],
    ['city', 'AC_CITY', 'SURAT'],
    ['area', 'AC_AREA', 'ADAJAN'],
    ['state', 'AC_STATE', '24'],
  ];

  beforeAll(async () => {
    shop = await openShop('every-way-ledger', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    const books = new DayBooks(shop, { from: '2025-04-01', to: DAY2 });
    for (const step of retailDay(shop, books)) await step.run();
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    for (const step of wholesaleDay(shop, books)) await step.run();
    await shop.ok('POST', '/years', {
      coYear: NEXT,
      opDate: DAY3,
      clDate: '2027-03-31',
      yearMonth: '04',
    });
    for (const button of ['ac-balance', 'item-stock', 'tag-stock'])
      await shop.ok('POST', `/balance-transfer/${button}`, { toYear: NEXT });
    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear(NEXT);
    await shop.ok('POST', '/sales', {
      coBook: 'SL',
      acCode: 'CUST1',
      vchDate: DAY3,
      taxRatePct: 3,
      taxCode: '10',
      interState: false,
      lines: [{ itCode: 'ORG', pcs: 1, grossWt: 3, netWt: 3, rate: 6700 }],
    });
    // Two parties share each value, and no two filters choose the same parties.
    for (const [ac, type, khata, ref, city, area, state] of [
      ['CUST1', 'B', 'K1', 'SUPP1', 'SURAT', 'ADAJAN', '24'],
      ['CUST2', 'A', 'K1', '', 'SURAT', 'VARACHHA', '24'],
      ['SUPP1', 'B', '', 'SUPP1', 'RAJKOT', 'ADAJAN', '24'],
      ['WHOL1', 'B', 'K2', 'CUST1', 'SURAT', 'ADAJAN', '27'],
    ])
      await shop.exec(
        `UPDATE "AC_MAST" SET "AC_TYPE"=$3,"AC_KHATA_NO"=$4,"AC_REF_CODE"=$5,"AC_CITY"=$6,"AC_AREA"=$7,"AC_STATE"=$8,
                "AC_MOBILE"='98' || right($2::text,1) || '0011' WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        ac,
        type,
        khata,
        ref,
        city,
        area,
        state,
      );
    masters = await shop.rows(`SELECT * FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`);
    posted = await shop.rows<Row>(
      `SELECT "AC_CODE" ac,"CO_YEAR" "year","CO_BOOK" book,"VCH_NO" vch,"VCH_DATE"::date::text date,
              "ENTRY_TIME"::text time,"LEDR_KEY" "key",coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr,
              "IT_TYPE" metal,"SIGN" sign,coalesce("FINE_WT",0)::float fine
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    );
  }, 120_000);
  afterAll(async () => shop?.close());

  /** The year's own database, as the desktop has it. */
  const own = (year: string) => posted.filter((x) => x.year === year);
  const master = (ac: string) => masters.find((m) => m.AC_CODE === ac) ?? {};
  const summary = (year: string, q: Record<string, string>) => {
    const before = q.openingOnly ? (year === YEAR ? '2025-04-01' : DAY3) : '9999';
    const rows = own(year).filter((x) => x.date < before);
    const mine = [...new Set(rows.map((x) => x.ac))].filter((ac) =>
      FILTERS.every(([param, column]) => !q[param] || master(ac)[column] === q[param]),
    );
    return by(
      mine
        .map((ac): [string, ...number[]] => [ac, ...worth(rows.filter((x) => x.ac === ac))])
        .filter(([, a, g, s]) => q.openingOnly || q.withZero || a || g || r(s!, 2)),
    );
  };
  const ask = (q: Record<string, string>, path = '') =>
    shop.ok('GET', `/reports/account-ledger${path}?${new URLSearchParams(q)}`);

  it('has vouchers of every kind in the old year and a carried new one', () => {
    const kinds = new Set(own(YEAR).map((x) => x.book));
    expect(kinds.size).toBeGreaterThan(9);
  });

  it.each([YEAR, NEXT])('%s: every filter alone and two together, with each tick', async (year) => {
    await shop.openYear(year);
    const ticks: Record<string, string>[] = [{}, { withZero: 'true' }, { openingOnly: 'true' }];
    const wrong: string[] = [];
    let filled = 0;
    for (const tick of ticks)
      for (let i = -1; i < FILTERS.length; i++)
        for (let j = i; j < FILTERS.length; j++) {
          if (i < 0 && j >= 0) continue;
          const q: Record<string, string> = { view: 'summary', ...tick };
          for (const k of [i, j]) if (k >= 0) q[FILTERS[k]![0]] = FILTERS[k]![2];
          const got = await ask(q);
          const rows = by((got.rows as Json[]).map((x) => [x.acCode, ...shown(x)]));
          const want = summary(year, q);
          if (want.length) filled += 1;
          if (JSON.stringify(rows) !== JSON.stringify(want))
            wrong.push(
              `${JSON.stringify(q)}\n got ${JSON.stringify(rows)}\nwant ${JSON.stringify(want)}`,
            );
          const total = [1, 2, 3].map((c) => want.reduce((t, w) => t + (w[c] as number), 0));
          expect(shown(got.totals), JSON.stringify(q)).toEqual([
            r(total[0]!, 2),
            r(total[1]!, 3),
            r(total[2]!, 3),
          ]);
        }
    expect(wrong.slice(0, 5)).toEqual([]);
    // One party has every value, so no combination is empty and none proves itself with nothing.
    expect(filled).toBe(3 * (1 + FILTERS.length + (FILTERS.length * (FILTERS.length - 1)) / 2));
  });

  it.each([YEAR, NEXT])(
    '%s: every account in both voucher views, for the year, a day and an empty month',
    async (year) => {
      await shop.openYear(year);
      const periods =
        year === YEAR
          ? [
              ['2025-04-01', DAY2],
              ['2026-03-30', '2026-03-30'],
              [DAY2, DAY2],
              ['2025-06-01', '2025-06-30'],
            ]
          : [
              [DAY3, '2027-03-31'],
              [DAY3, DAY3],
              ['2026-06-01', '2026-06-30'],
            ];
      const wrong: string[] = [];
      for (const [ac] of summary(year, { withZero: 'true' }))
        for (const [from, to] of periods)
          for (const view of ['detail', 'voucher-summary']) {
            const mine = own(year).filter((x) => x.ac === ac);
            // A carried opening stands before the first day of the new year.
            const early = (x: Row) => x.date < from! || (year === NEXT && x.vch.trim() === '00000');
            const inside = mine.filter((x) => !early(x) && x.date <= to!);
            const lines = new Map<string, Row[]>();
            for (const x of inside) {
              const key = view === 'detail' ? x.key : `${x.book}/${x.vch}/${x.time}`;
              lines.set(key, [...(lines.get(key) ?? []), x]);
            }
            const got = await ask({ view, acCode: ac, fromDate: from!, toDate: to! });
            const period = (got.rows as Json[]).filter((x) => !x.isOpening);
            const a = {
              opening: [got.opening.amount, got.opening.goldFine, got.opening.silverFine].map(
                Number,
              ),
              rows: by(period.map((x) => [x.book, x.vchNo, ...shown(x)])),
              closing: [got.closing.amount, got.closing.goldFine, got.closing.silverFine].map(
                Number,
              ),
              last: got.rows.length ? Math.abs(got.rows.at(-1).balAmt) : 0,
            };
            const closing = worth(mine.filter((x) => early(x) || x.date <= to!));
            const b = {
              opening: worth(mine.filter(early)),
              rows: by([...lines.values()].map((l) => [l[0]!.book, l[0]!.vch, ...worth(l)])),
              closing,
              last: Math.abs(closing[0]!),
            };
            if (JSON.stringify(a) !== JSON.stringify(b))
              wrong.push(
                `${ac} ${view} ${from}..${to}\n got ${JSON.stringify(a)}\nwant ${JSON.stringify(b)}`,
              );
          }
      expect(wrong.length, wrong.slice(0, 4).join('\n')).toBe(0);
    },
  );

  /** The texts of a print, one after the other. */
  const texts = (html: string) =>
    html
      .replace(/<style>[\s\S]*?<\/style>/g, '')
      .split(/<[^>]+>/)
      .map((t) => t.trim())
      .filter(Boolean);
  const file = async (path: string, q: Record<string, string>) => {
    const res = await shop.call('GET', `/reports/account-ledger${path}?${new URLSearchParams(q)}`);
    expect(res.status, res.body).toBe(200);
    return res.body as string;
  };

  it('the printed and the written list hold the accounts and totals of the screen, for every filter and search', async () => {
    await shop.openYear(YEAR);
    const asked: Record<string, string>[] = [
      {},
      ...FILTERS.map(([param, , value]) => ({ [param]: value })),
      { city: 'SURAT', area: 'ADAJAN' },
      { withZero: 'true' },
      { openingOnly: 'true' },
      { search: 'retail', searchIn: 'name' },
      { search: '9810011', searchIn: 'any' },
      { city: 'SURAT', search: 'one', searchIn: 'any' },
    ];
    for (const more of asked) {
      const q = { view: 'summary', ...more };
      const screen = await ask(q);
      const want = by(
        (screen.rows as Json[]).map((x): unknown[] => [
          x.acName,
          ...[x.drAmt, x.crAmt, x.drGold, x.crGold, x.drSilver, x.crSilver].map(Number),
        ]),
      );
      expect(want.length, JSON.stringify(q)).toBeGreaterThan(0);
      const print = texts(await file('/ac-summ-ldr/export.pdf', { ...q, format: 'html' }));
      const at = (label: string, from = 0) => print.indexOf(label, from);
      // AcSummLdr prints a zero of an account as `-` (W1, U389), never as a figure; in the Grand Total as 0.00.
      const six = (i: number, line = true) =>
        print.slice(i + 1, i + 7).map((x) => {
          if (line && x !== '-') expect(Number(x), `${JSON.stringify(q)} ${x}`).not.toBe(0);
          return x === '-' ? 0 : Number(x);
        });
      const names = new Set(want.map(([name]) => name as string));
      const printed = by(
        print
          .map((t, i): [string, number] => [t, i])
          .filter(([t, i]) => names.has(t) && /^(-|-?[\d.]+)$/.test(print[i + 1] ?? ''))
          .map(([t, i]): unknown[] => [t, ...six(i)]),
      );
      expect(printed, JSON.stringify(q)).toEqual(want);
      const t = screen.totals as Json;
      const totals = [t.drAmt, t.crAmt, t.drGold, t.crGold, t.drSilver, t.crSilver].map(Number);
      expect(six(at('Grand Total :'), false), JSON.stringify(q)).toEqual(totals);
      const csv = (await file('/export.csv', q)).trim().split(/\r?\n/).slice(1);
      expect(csv.length - 1, JSON.stringify(q)).toBe(want.length);
      expect(csv.at(-1)!.split(',').slice(5, 11).map(Number), JSON.stringify(q)).toEqual(totals);
    }
  });

  it('the printed ledger of each account opens and closes as the posted rows say', async () => {
    await shop.openYear(YEAR);
    for (const [ac] of summary(YEAR, {}))
      for (const [from, to] of [
        ['2025-04-01', DAY2],
        [DAY2, DAY2],
      ]) {
        const q = { view: 'detail', acCode: ac, fromDate: from!, toDate: to!, format: 'html' };
        const print = texts(await file('/ac-ledger/export.pdf', q));
        const i = print.indexOf('Closing Balance :');
        const mine = own(YEAR).filter((x) => x.ac === ac && x.date <= to!);
        const money = worth(mine)[0]!;
        const name = `${ac} ${from}: ${print.join('|')}`;
        if (!mine.length) continue;
        expect(
          Number(
            print
              .slice(i + 1)
              .filter((t) => /^[\d.]+$/.test(t))
              .at(-1) ?? 0,
          ),
          name,
        ).toBe(Math.abs(money));
        if (money) expect(print.at(-1), name).toBe(money < 0 ? 'Dr' : 'Cr');
      }
  });

  it('Gold, Silver, JmaUdr and In Out of every account open and close with the posted rows, for the year and one day', async () => {
    await shop.openYear(YEAR);
    const wrong: string[] = [];
    const lines: Record<string, number> = {};
    for (const [ac] of summary(YEAR, { withZero: 'true' }))
      for (const [from, to] of [
        ['2025-04-01', DAY2],
        ['2026-03-30', '2026-03-30'],
        [DAY2, DAY2],
      ])
        for (const [kind, metal] of [
          ['gold-fine', 1],
          ['silver-fine', 2],
          ['jama-udhar', 0],
          ['in-out', 1],
        ] as const) {
          const mine = own(YEAR).filter((x) => x.ac === ac);
          const before = worth(mine.filter((x) => x.date < from!));
          const until = worth(mine.filter((x) => x.date <= to!));
          const got = await ask({ acCode: ac, fromDate: from!, toDate: to! }, `/${kind}`);
          lines[kind] = (lines[kind] ?? 0) + got.rows.length;
          const pair = (b: Json) => [Number(b.amount), metal ? Number(b.fine) : 0];
          const a = [pair(got.opening), pair(got.closing)];
          const b = [before, until].map((w) => [
            w[0]!,
            metal ? r(w[metal]!, metal === 2 || kind === 'in-out' ? 2 : 3) : 0,
          ]);
          if (JSON.stringify(a) !== JSON.stringify(b))
            wrong.push(
              `${ac} ${kind} ${from}..${to} got ${JSON.stringify(a)} want ${JSON.stringify(b)}`,
            );
          // In Out leaves the sales and purchase accounts out and prints the stock rows with their own amount, 0 on a
          // purchased tag (RP_LEDR.cs:9151-9161, Ac_Stock.cs:133), so only the other three add up to the movement.
          if (kind === 'in-out') continue;
          const added = (of: (x: Json) => number, dp: number) =>
            r(
              (got.rows as Json[]).reduce((t, x) => t + of(x), 0),
              dp,
            );
          const moved = [
            added((x) => x.crAmt - x.drAmt, 2),
            metal ? added((x) => (x.sign === '+' ? x.fine : -x.fine), 3) : 0,
          ];
          const want = [0, 1].map((c) => r(b[1]![c]! - b[0]![c]!, c ? 3 : 2));
          if (JSON.stringify(moved) !== JSON.stringify(want))
            wrong.push(`${ac} ${kind} ${from}..${to} rows ${moved.join()} balance ${want.join()}`);
        }
    expect(wrong.slice(0, 6)).toEqual([]);
    for (const kind of ['gold-fine', 'silver-fine', 'jama-udhar', 'in-out'])
      expect(lines[kind], kind).toBeGreaterThan(100);
  });

  it('an account left with less silver than the list shows is not in it (RP_LEDR.cs:6422)', async () => {
    await shop.openYear(YEAR);
    const add = (ac: string, metal: string, fine: number) =>
      shop.exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","ENTRY_TIME","AC_CODE","LD_CODE",
                "IT_TYPE","SIGN","FINE_WT","DR_AMT","CR_AMT","DATA_TYPE","LEDR_KEY")
         VALUES ($1,'01','01',$2,'FJV','09999','2026-03-31','2026-03-31',$3,'CASH',$4,'+',$5,0,0,'A',$6)`,
        YEAR,
        ac,
        metal,
        fine,
        `E5${ac}`,
      );
    await shop.exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','SLV4','Silver Four','20'),($1,'01','01','SLV5','Silver Five','20'),
              ($1,'01','01','GLD1','Gold One','20')`,
    );
    await add('SLV4', 'S', 0.004);
    await add('SLV5', 'S', 0.005);
    await add('GLD1', 'G', 0.001);
    const listed = async (q: Record<string, string>) =>
      ((await ask({ view: 'summary', ...q })).rows as Json[])
        .map((x) => x.acCode)
        .filter((ac) => /^(SLV|GLD)/.test(ac))
        .sort();
    expect(await listed({ withZero: 'true' })).toEqual(['GLD1', 'SLV4', 'SLV5']);
    expect(await listed({})).toEqual(['GLD1', 'SLV5']);
  });
});
