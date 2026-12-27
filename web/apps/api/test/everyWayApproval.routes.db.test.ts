import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';

/**
 * PRACTICAL-TEST.md E5, Approval Report every way: the three prints, every filter alone and two together, the year, one day,
 * an empty month and the new year. What must come out is worked out from LINES, every approval line written down by hand from
 * the vouchers with the year that closed it, not read from the tables.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';

const ITEM = {
  ORG: { type: 'G', product: 'OR', group: 'GO' },
  ORS: { type: 'S', product: 'OR', group: 'SL' },
};
const PARTY = {
  CUST1: { city: 'SURAT', area: 'NORTH' },
  CUST2: { city: 'RAJKOT', area: 'NORTH' },
};
interface Line {
  year: string;
  date: string;
  book: string;
  vch: string;
  ac: keyof typeof PARTY;
  it: keyof typeof ITEM;
  tag: string;
  pcs: number;
  gwt: number;
  nwt: number;
  itm: number;
  lbr: number;
  oth: number;
  /** The year whose Approval Rtn or bill took the piece back; none while it is out. */
  closed?: string;
}
const line = (
  [year, date, vch, ac]: [string, string, string, Line['ac']],
  it: Line['it'],
  tag: string,
  [pcs, gwt, nwt]: number[],
  [itm, lbr, oth]: number[],
  closed?: string,
): Line => ({
  ...{ year, date, book: 'TUR', vch, ac, it, tag },
  ...{ pcs: pcs!, gwt: gwt!, nwt: nwt!, itm: itm!, lbr: lbr!, oth: oth! },
  ...(closed ? { closed } : {}),
});
const V1 = [YEAR, DAY1, '00001', 'CUST2'] as [string, string, string, Line['ac']];
const V2 = [YEAR, DAY2, '00002', 'CUST1'] as typeof V1;
const V3 = [YEAR, DAY2, '00003', 'CUST2'] as typeof V1;
const N1 = [NEXT, DAY3, '00001', 'CUST1'] as typeof V1;
const LINES: Line[] = [
  line(V1, 'ORG', 'DAY2', [1, 6.5, 6], [0, 0, 0], YEAR),
  line(V1, 'ORG', 'DAY3', [1, 7.5, 7], [0, 0, 0], YEAR),
  line(V2, 'ORG', 'EWA', [1, 4.2, 4], [0, 800, 50.5], NEXT),
  line(V2, 'ORS', 'EWB', [1, 20.125, 20.005], [0, 0, 10.25], NEXT),
  line(V2, 'ORG', 'EWC', [1, 3, 3], [0, 0, 0]),
  line(V3, 'ORS', 'EWD', [1, 30, 29.5], [0, 120, 0], YEAR),
  line(V3, 'ORG', 'EWE', [1, 2.001, 1.999], [12000.5, 100.25, 0]),
  line(N1, 'ORG', 'EWF', [1, 5, 4.8], [0, 0, 75]),
];

type Mode = 'issue' | 'inout' | 'pending';
const FILTERS: [param: string, value: string, keep: (l: Line) => boolean][] = [
  ['coBook', 'TUR', () => true],
  ['acCode', 'CUST1', (l) => l.ac === 'CUST1'],
  ['prCode', 'OR', (l) => ITEM[l.it].product === 'OR'],
  ['grCode', 'SL', (l) => ITEM[l.it].group === 'SL'],
  ['city', 'RAJKOT', (l) => PARTY[l.ac].city === 'RAJKOT'],
  ['area', 'NORTH', (l) => PARTY[l.ac].area === 'NORTH'],
  ['itType', 'G', (l) => ITEM[l.it].type === 'G'],
  ['itType', 'S', (l) => ITEM[l.it].type === 'S'],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2010-01-01', DAY2],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, '2010-01-01', DAY3],
  [NEXT, DAY3, DAY3],
];

/** The state a line has in the database of `year`: a later year's return or bill is written there, not here. */
const out = (l: Line, year: string) => !l.closed || l.closed > year;
/** The database of a year holds its own lines and those of earlier years still out when it opened (BtmSchm.cs:3963-3969). */
const inYear = (l: Line, year: string) =>
  l.year === year || (l.year < year && (!l.closed || l.closed >= year));

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const total = (lines: Line[], of: (l: Line) => number) => r3(lines.reduce((n, l) => n + of(l), 0));

(enabled ? describe : describe.skip)('Approval Report, every way', () => {
  let shop: Shop;
  const get = async (query: Record<string, string>) => {
    const r = await shop.call('GET', `/reports/approval-report?${new URLSearchParams(query)}`);
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return JSON.parse(r.body);
  };
  const asks: { ask: Record<string, string>; keep: (l: Line) => boolean }[] = [
    { ask: {}, keep: () => true },
  ];
  FILTERS.forEach(([param, value, keep], i) => {
    asks.push({ ask: { [param]: value }, keep });
    for (const [other, with_, also] of FILTERS.slice(i + 1))
      if (other !== param)
        asks.push({
          ask: { [param]: value, [other]: with_ },
          keep: (l) => keep(l) && also(l),
        });
  });

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-approval');
    for (const [code, p] of Object.entries(PARTY))
      await shop.exec(
        `UPDATE "AC_MAST" SET "AC_CITY"=$3,"AC_AREA"=$4 WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        code,
        p.city,
        p.area,
      );
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    const mine = LINES.filter((l) => l.tag.startsWith('EW'));
    await shop.ok('POST', '/stock/tag-opening', {
      coBook: 'TOP',
      vchDate: DAY2,
      lines: mine.map((l) => ({
        ...{ tagNo: l.tag, itCode: l.it, pcs: 1, grossWt: l.gwt, netWt: l.nwt },
        ...{ lessWt: r3(l.gwt - l.nwt), touch: 92 },
      })),
    });
    const serial = async (tag: string) =>
      (
        await shop.rows<{ id: number }>(
          `SELECT "VCH_SRNO"::int id FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag,
        )
      )[0]!.id;
    const bodyLine = async (l: Line) => ({
      ...{ itCode: l.it, tagNo: l.tag, vchSrno: await serial(l.tag), pcs: l.pcs },
      ...{ grossWt: l.gwt, netWt: l.nwt, lessWt: r3(l.gwt - l.nwt) },
      ...{ touch: 92, fineWt: r3(l.nwt * 0.92) },
      ...{ karigarNetWt: l.nwt, karigarTouch: 92, karigarFine: r3(l.nwt * 0.92) },
      ...{ amount: l.itm, labourAmount: l.lbr, otherAmount: l.oth },
    });
    const issue = async ([, vchDate, vch, partyAc]: typeof V1, lines: Line[]) =>
      shop.ok('POST', '/tour/issue', {
        ...{ coBook: 'TUR', vchDate, partyAc, empCode: '001' },
        lines: await Promise.all(lines.filter((l) => l.vch === vch).map(bodyLine)),
      });
    const giveBack = async (tag: string, vchDate: string) => {
      const l = LINES.find((x) => x.tag === tag)!;
      await shop.ok('POST', '/tour/return', {
        ...{ coBook: 'TRR', origBook: 'TUR', origYear: l.year, origVchNo: l.vch },
        ...{ vchDate, partyAc: l.ac, empCode: '001' },
        lines: [
          {
            origSrNo:
              LINES.filter((x) => x.year === l.year && x.vch === l.vch).findIndex(
                (x) => x.tag === tag,
              ) + 1,
            ...(await bodyLine(l)),
          },
        ],
      });
    };
    const ofYear = (year: string) => LINES.filter((l) => l.year === year);
    await issue(V2, ofYear(YEAR));
    await issue(V3, ofYear(YEAR));
    await giveBack('EWD', DAY2);
    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear(NEXT);
    await issue(N1, ofYear(NEXT));
    await giveBack('EWB', DAY3);
    await shop.ok('POST', '/sales', {
      ...{ coBook: 'SL', acCode: 'CUST1', vchDate: DAY3 },
      ...{ taxRatePct: 3, taxCode: '10', interState: false },
      ...{ issueNo: '00002', issueYear: YEAR, issueBook: 'TUR' },
      lines: [
        {
          ...{ itCode: 'ORG', tagNo: 'EWA', vchSrno: await serial('EWA') },
          ...{ pcs: 1, grossWt: 4.2, netWt: 4, rate: 6700 },
          ...{ isuNo: '00002', isuYrcd: YEAR, isuDbcd: 'TUR', isuSrno: 1 },
        },
      ],
    });
  }, 240_000);
  afterAll(async () => shop?.close());

  const wanted = (mode: Mode, [year, from, to]: (typeof PERIODS)[number]) =>
    LINES.filter(
      (l) =>
        inYear(l, year) && l.date >= from && l.date <= to && (mode !== 'pending' || out(l, year)),
    );

  for (const [open, mode] of [YEAR, NEXT].flatMap((y) =>
    (['issue', 'inout', 'pending'] as const).map((m) => [y, m] as const),
  ))
    it(`${open} ${mode}: the lines of every filter and period, the party totals and the grand total`, async () => {
      if (shop.year !== open) await shop.openYear(open);
      let seen = 0;
      for (const period of PERIODS.filter(([year]) => year === open)) {
        const [, fromDate, toDate] = period;
        for (const { ask, keep } of asks) {
          const what = `${mode} ${fromDate} ${toDate} ${JSON.stringify(ask)}`;
          const want = wanted(mode, period).filter(keep);
          const report = await get({ mode, fromDate, toDate, ...ask });
          const row = (l: Line) => ({
            ...{ coYear: l.year, vchNo: l.vch, vchDate: l.date, acCode: l.ac, tagNo: l.tag },
            ...{ pcs: l.pcs, grossWt: l.gwt, netWt: l.nwt, otherAmount: l.oth },
            ...(mode === 'issue'
              ? {
                  itemAmount: l.itm,
                  labourAmount: l.lbr,
                  // The Net cell rounds to one place (TR_APR_ISU.cs, approval-isu.md).
                  netAmount: Math.round((l.itm + l.lbr + l.oth) * 10) / 10,
                }
              : {}),
            ...(mode === 'inout'
              ? { outPcs: l.pcs, inPcs: out(l, open) ? 0 : l.pcs, pendingPcs: out(l, open) ? 1 : 0 }
              : {}),
            ...(mode === 'pending' ? { pendingPcs: l.pcs } : {}),
          });
          const key = (x: Record<string, unknown>) => `${x.vchDate} ${x.tagNo}`;
          const got: Record<string, unknown>[] = report.rows.map(
            (r: { cells: Record<string, unknown> }) => r.cells,
          );
          expect(got.map(key).sort(), what).toEqual(want.map((l) => `${l.date} ${l.tag}`).sort());
          for (const l of want) {
            const { coYear: _year, ...cells } = row(l);
            expect(
              got.find((x) => key(x) === key(cells)),
              what,
            ).toMatchObject(cells);
          }
          const sums = (lines: Line[]) => ({
            pcs: total(lines, (l) => l.pcs),
            grossWt: total(lines, (l) => l.gwt),
            netWt: total(lines, (l) => l.nwt),
            otherAmount: total(lines, (l) => l.oth),
            ...(mode === 'issue'
              ? {
                  itemAmount: total(lines, (l) => l.itm),
                  labourAmount: total(lines, (l) => l.lbr),
                }
              : { pendingPcs: total(lines, (l) => (out(l, open) ? l.pcs : 0)) }),
          });
          const parties = report.groups.filter((g: { depth: number }) => g.depth === 0);
          expect(parties.map((g: { key: string }) => g.key).sort(), what).toEqual(
            [...new Set(want.map((l) => l.ac))].sort(),
          );
          for (const g of parties)
            expect(g.totals, `${what} ${g.key}`).toMatchObject(
              sums(want.filter((l) => l.ac === g.key)),
            );
          if (want.length) expect(report.totals, what).toMatchObject(sums(want));
          seen += want.length;
        }
      }
      expect(seen).toBeGreaterThan(20);
    }, 120_000);

  it('the file prints the lines of the screen: three places, two places, a zero ItmAmt blank on the line (U353)', async () => {
    if (shop.year !== YEAR) await shop.openYear(YEAR);
    const query = new URLSearchParams({ mode: 'issue', fromDate: '2010-01-01', toDate: DAY2 });
    const csv = await shop.call('GET', `/reports/approval-report/export.csv?${query}`);
    expect(csv.status).toBe(200);
    const rows = csv.body.split(/\r?\n/).map((l: string) => l.split(','));
    const at = (caption: string) => rows[0].indexOf(caption);
    const cells = (tag: string) => {
      const row = rows.find((r: string[]) => r[at('Tag No')] === tag)!;
      return ['Pcs', 'Gr Wt', 'Net Wt', 'ItmAmt', 'Lbr Amt', 'Oth Amt'].map((c) => row[at(c)]);
    };
    expect(cells('EWE')).toEqual(['1', '2.001', '1.999', '12000.50', '100.25', '0.00']);
    expect(cells('EWB')).toEqual(['1', '20.125', '20.005', '', '0.00', '10.25']);
    const totals = rows.filter((r: string[]) => r[0] === 'Party Total :');
    expect(totals.map((r: string[]) => r[at('ItmAmt')])).toEqual(['0.00', '12000.50']);
  });

  it('Tag Stock, Apr Pending of the old year keeps the tags the new year took back (B328)', async () => {
    for (const [year, toDate] of [
      [YEAR, DAY2],
      [NEXT, DAY3],
    ] as const) {
      if (shop.year !== year) await shop.openYear(year);
      const r = await shop.call(
        'GET',
        `/reports/tag-stock?${new URLSearchParams({ tab: 'apr', fromDate: '2010-01-01', toDate })}`,
      );
      expect(r.status, r.body.slice(0, 300)).toBe(200);
      expect(
        JSON.parse(r.body)
          .rows.map((x: { tagNo: string }) => x.tagNo)
          .sort(),
        year,
      ).toEqual(
        LINES.filter((l) => inYear(l, year) && out(l, year))
          .map((l) => l.tag)
          .sort(),
      );
    }
  });
});
