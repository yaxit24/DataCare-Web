import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json, Shop } from './support/wholeDay.js';
import { DAY3, NEXT, openEveryWayShop, YEAR } from './support/everyWayShop.js';
import { printRowsOf } from './printRows.js';

/**
 * PRACTICAL-TEST.md E5, Gst Report every way: Gstr 1, 2 and 3 as Lite prints them (RP_GST.cs:1649-1656), every section, every
 * filter alone and two together, the year, one day, an empty period and the new year. What must come out is worked out from
 * the bills as they were entered (ENTERED, by hand), not read from the tables; the tax of every bill is also held against
 * the ledger's tax accounts.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY1 = '2026-03-30';
const DAY2 = '2026-03-31';

interface Bill {
  year: string;
  book: string;
  main: string;
  vch: string;
  /** The supplier's bill number as typed. Purc_GST does not write it to the tax row (Ac_Tax.cs:122-126): not printed. */
  billNo?: string;
  date: string;
  party: string;
  /** S sale side, P purchase side, and whether the goods came back. */
  side: 'S' | 'P';
  back?: true;
  goods: number;
  /** Per cent of each half (CGST and SGST), or of IGST between states. */
  rate: number;
  between?: true;
  total: number;
}
const bill = (
  [year, book, main, vch, date, party, side]: [
    string,
    string,
    string,
    string,
    string,
    string,
    'S' | 'P',
  ],
  goods: number,
  total: number,
  more: Partial<Bill> = {},
): Bill => ({ year, book, main, vch, date, party, side, goods, total, rate: 1.5, ...more });

/** 3 % on every bill; the totals are goods + tax. */
const ENTERED: Bill[] = [
  bill([YEAR, 'SL', 'SALES', '00001', DAY1, 'CUST2', 'S'], 35500, 36565),
  bill([YEAR, 'SL', 'SALES', '00002', DAY1, 'CUST1', 'S'], 52800, 54384),
  bill([YEAR, 'SL', 'SALES', '00003', DAY1, 'CUST2', 'S'], 46200, 47586),
  bill([YEAR, '346', 'SALES RETURNE', '00001', DAY1, 'CUST2', 'S'], 35500, 36565, { back: true }),
  bill([YEAR, 'PR', 'PURCHASE', '00001', DAY1, 'SUPP1', 'P'], 388400, 400052),
  bill([YEAR, '348', 'PURC RETURN', '00001', DAY1, 'SUPP1', 'P'], 55200, 56856, { back: true }),
  // The bills this test adds on the last day of the year.
  bill([YEAR, 'SL', 'SALES', '00004', DAY2, 'REGIN', 'S'], 100000, 103000),
  bill([YEAR, 'SL', 'SALES', '00005', DAY2, 'REGBS', 'S'], 60000, 61800, {
    between: true,
    rate: 3,
  }),
  bill([YEAR, 'SL', 'SALES', '00006', DAY2, 'CUST1', 'S'], 300000, 309000),
  bill([YEAR, 'SL', 'SALES', '00007', DAY2, 'CONBS', 'S'], 20000, 20600, {
    between: true,
    rate: 3,
  }),
  bill([YEAR, 'PR', 'PURCHASE', '00002', DAY2, 'REGBS', 'P'], 70000, 72100, {
    between: true,
    rate: 3,
    billNo: 'INV-77',
  }),
  bill([YEAR, 'PR', 'PURCHASE', '00003', DAY2, 'REGIN', 'P'], 40000, 41200),
  bill([NEXT, 'SL', 'SALES', '00001', DAY3, 'CUST1', 'S'], 20100, 20703),
];
const PARTY: Record<string, { name: string; gst: string; state: string; type: 'L' | 'I' }> = {
  CUST1: { name: 'Retail One', gst: '', state: '', type: 'L' },
  CUST2: { name: 'Retail Two', gst: '', state: '', type: 'L' },
  SUPP1: { name: 'Supplier One', gst: '', state: '', type: 'L' },
  REGIN: { name: 'Registered Inside', gst: '24AAAAA0000A1Z5', state: 'Gujarat', type: 'L' },
  REGBS: { name: 'Registered Outside', gst: '27BBBBB0000B1Z5', state: 'Maharashtra', type: 'I' },
  CONBS: { name: 'Consumer Outside', gst: '', state: 'Maharashtra', type: 'I' },
};

const cents = (v: number) => Math.round(v * 100) / 100;
const half = (b: Bill) => (b.between ? 0 : cents((b.goods * b.rate) / 100));
const igst = (b: Bill) => (b.between ? cents((b.goods * b.rate) / 100) : 0);
/** Gstr_1 / Gstr_2 figures: two decimals, no thousand separator (rpt_formats.json, G502); a zero cell is `-`. */
const money = (v: number) => (v === 0 ? '-' : v.toFixed(2));
const sum = (bills: Bill[], of: (b: Bill) => number) =>
  cents(bills.reduce((total, b) => total + of(b), 0));
const dmy = (iso: string) => iso.split('-').reverse().join('/');

/** RP_GST.cs:1975-2067: what each section keeps, and its heading. */
const OUTWARD = (b: Bill) => b.main === 'SALES';
const NOTE = (b: Bill) => b.main === 'SALES RETURNE' || b.main === 'PURC RETURN';
const registered = (b: Bill) => PARTY[b.party]!.gst !== '';
const SECTIONS: Record<string, [heading: string, keep: (b: Bill) => boolean]> = {
  '': ['Gstr 1 Total Entry', () => true],
  B2B: ['Summary For B2B(4)', (b) => registered(b) && OUTWARD(b)],
  B2CL: ['Summary For B2CL(5)', (b) => !registered(b) && OUTWARD(b) && b.total >= 250000],
  B2CS: ['Summary For B2CS(7)', (b) => !registered(b) && OUTWARD(b) && b.total < 250000],
  CDNR: ['Summary For CDNR(9B)', (b) => registered(b) && NOTE(b)],
  CDNUR: ['Summary For CDNR(9B)', (b) => !registered(b) && NOTE(b)],
  EXP: ['Summary For EXP(6)', () => false],
  AT: ['Summary For Advance Adjust(11B)', () => false],
  ATADJ: ['Gstr 1 Total Entry', () => true],
  EXEMP: ['Gstr 1 Total Entry', () => true],
  HSN: ['Gstr 1 Total Entry', () => true],
  DOCS: ['Gstr 1 Total Entry', () => true],
};
const FILTERS: [name: string, query: Record<string, string>, keep: (b: Bill) => boolean][] = [
  ['nothing', {}, () => true],
  ['sales book', { bookCode: 'SL' }, (b) => b.book === 'SL'],
  ['purchase book', { bookCode: 'PR' }, (b) => b.book === 'PR'],
  ['return book', { bookCode: '346' }, (b) => b.book === '346'],
  ['party without a number', { partyCode: 'CUST1' }, (b) => b.party === 'CUST1'],
  ['party with a number', { partyCode: 'REGBS' }, (b) => b.party === 'REGBS'],
  [
    'book and party',
    { bookCode: 'SL', partyCode: 'CUST2' },
    (b) => b.book === 'SL' && b.party === 'CUST2',
  ],
  ['a pair that has nothing', { bookCode: 'PR', partyCode: 'CUST2' }, () => false],
];
const PERIODS: [year: string, from: string, to: string][] = [
  [YEAR, '2025-04-01', '2026-03-31'],
  [YEAR, DAY1, DAY1],
  [YEAR, DAY2, DAY2],
  [YEAR, '2025-05-01', '2025-05-31'],
  [NEXT, DAY3, '2027-03-31'],
];

(enabled ? describe : describe.skip)('Gst Report, every way', () => {
  let shop: Shop;
  let prefix: Record<string, string>;
  let states: Record<string, { short: string; code: string }>;

  const print = async (doc: string, query: Record<string, string>) => {
    const r = await shop.call(
      'GET',
      `/reports/gst-report/print?${new URLSearchParams({ doc, format: 'html', ...query })}`,
    );
    expect(r.status, r.body.slice(0, 300)).toBe(200);
    return r.body;
  };
  const cellsOf = (row: string) =>
    [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((m) => m[1]!.replace(/<[^>]+>/g, '').trim());
  const rowsIn = (html: string, part: '<tbody>' | '<tbody class="grand">') =>
    [...html.matchAll(new RegExp(`${part}(.*?)</tbody>`, 'gs'))].map((m) =>
      [...m[1]!.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((row) => cellsOf(row[1]!)),
    );
  /** The table under the headings Invoice, Date, Party Name; the Grand Total once, in its own body after the bills. */
  const billsOf = (html: string) => {
    const table = html.slice(html.indexOf('Invoice</th>'));
    const grand = rowsIn(table, '<tbody class="grand">');
    expect(grand).toHaveLength(1);
    return { lines: rowsIn(table, '<tbody>')[0]!, total: grand[0]![0]! };
  };
  /** One line of the print, from the bill as it was entered: what came back is negative (Gstr_1.xml, Gstr_2.xml). */
  const lineOf = (b: Bill): string[] => {
    const s = b.back ? -1 : 1;
    const party = PARTY[b.party]!;
    const state = states[party.state] ?? { short: '', code: '' };
    return [
      `${prefix[b.book]}-${b.vch}`,
      dmy(b.date),
      party.name,
      party.gst,
      money(s * b.goods),
      money(b.between ? b.rate : 0),
      money(s * igst(b)),
      money(b.between ? 0 : b.rate),
      money(s * half(b)),
      money(b.between ? 0 : b.rate),
      money(s * half(b)),
      money(s * b.total),
      b.side === 'S' ? state.short : state.code,
    ];
  };
  const totalOf = (bills: Bill[]) => {
    const signed = (of: (b: Bill) => number) => sum(bills, (b) => (b.back ? -1 : 1) * of(b));
    // A zero total prints 0.00, but for the CGST total, which is left blank (Field29 suppressIfZero).
    return [
      signed((b) => b.goods),
      signed(igst),
      signed(half),
      signed(half),
      signed((b) => b.total),
    ]
      .map((v, i) => (v !== 0 ? money(v) : i === 2 ? '' : '0.00'))
      .filter(Boolean);
  };
  const sorted = (rows: string[][]) => rows.map((row) => row.join(' | ')).sort();
  const within = ([year, from, to]: (typeof PERIODS)[number]) =>
    ENTERED.filter((b) => b.year === year && b.date >= from && b.date <= to);

  beforeAll(async () => {
    shop = await openEveryWayShop('every-way-gst');
    for (const [code, p] of Object.entries(PARTY).filter(([, p]) => p.state))
      await shop.exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GSTNO","AC_STATE","AC_GR")
         VALUES ($1,'01','01',$2,$3,$4,nullif($5,''),$6,'20')`,
        code,
        p.name,
        p.type,
        p.gst,
        p.state,
      );
    // A bill above 200000 asks for the party's PAN.
    await shop.exec(`UPDATE "AC_MAST" SET "AC_PANNO"='AAAAA0000A' WHERE tenant_id=$1`);
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    for (const b of ENTERED.filter((x) => x.date === DAY2)) {
      const saved: Json = await shop.ok('POST', b.side === 'S' ? '/sales' : '/purchases', {
        coBook: b.book,
        acCode: b.party,
        vchDate: b.date,
        ...(b.billNo ? { billNo: b.billNo } : {}),
        taxRatePct: 3,
        taxCode: b.between ? undefined : '10',
        interState: b.between === true,
        lines: [{ itCode: 'ORG', pcs: 1, grossWt: 10, netWt: 10, touch: 100, rate: b.goods / 10 }],
      });
      expect(String(saved.vchNo).padStart(5, '0')).toBe(b.vch);
    }
    await shop.exec(
      `UPDATE "BOOK_DATA" SET "BOOK_SR_NAME"=btrim("CO_BOOK")||'/' WHERE tenant_id=$1 AND btrim("CO_BOOK") IN ('SL','PR')`,
    );
    prefix = Object.fromEntries(
      (
        await shop.rows<{ b: string; p: string }>(
          `SELECT btrim("CO_BOOK") b, coalesce("BOOK_SR_NAME",'') p FROM "BOOK_DATA" WHERE tenant_id=$1`,
        )
      ).map((r) => [r.b, r.p]),
    );
    states = Object.fromEntries(
      (
        await shop.rows<{ n: string; s: string; c: string }>(
          `SELECT btrim("STATE_NAME") n, coalesce("STATE_SHORT",'') s, coalesce("STATE_CODE",'') c FROM "STATE_MAST" WHERE tenant_id=$1`,
        )
      ).map((r) => [r.n, { short: r.s, code: r.c }]),
    );
  }, 240_000);
  afterAll(async () => shop?.close());

  it('the tax accounts of the ledger hold the tax of every bill as entered', async () => {
    const ledger = await shop.rows<Json>(
      `SELECT d."CO_YEAR" y, btrim(d."CO_BOOK") b, d."VCH_NO" v,
              sum(coalesce(d."DR_AMT",0)-coalesce(d."CR_AMT",0))::float t
         FROM "AC_DATA" d WHERE d.tenant_id=$1
          AND d."AC_CODE" IN ('GST','GSTINPUT')
        GROUP BY 1,2,3 HAVING sum(coalesce(d."DR_AMT",0)-coalesce(d."CR_AMT",0))<>0 ORDER BY 1,2,3`,
    );
    // Tax on a purchase is received (debit), on a sale owed (credit); a return the other way round.
    const want = ENTERED.map((b) => {
      const tax = cents(igst(b) + 2 * half(b));
      const debit = (b.side === 'P') !== Boolean(b.back);
      return [b.year, b.book, b.vch, debit ? tax : -tax].join(' ');
    });
    // Balance TrFr ran before the bills of the last day: the new year opens with the tax of the six bills before them.
    want.push(`${NEXT} 000 00000 ${1065 - 1656 + 11652 - 1065 - 1584 - 1386}`);
    const got = new Map<string, number>();
    for (const r of ledger) got.set([r.y, r.b, r.v].join(' '), cents(Number(r.t)));
    expect([...got].map(([k, v]) => `${k} ${v}`).sort()).toEqual(want.sort());
  });

  for (const doc of ['gstr1', 'gstr2'] as const)
    it(`${doc}: every section, filter and period gives the bills as entered`, async () => {
      let seen = 0;
      for (const period of PERIODS) {
        const [year, fromDate, toDate] = period;
        if (shop.year !== year) await shop.openYear(year);
        for (const [name, query, keep] of FILTERS)
          for (const [section, [heading, inSection]] of Object.entries(
            doc === 'gstr1' ? SECTIONS : { '': SECTIONS['']! },
          )) {
            const html = await print(doc, {
              fromDate,
              toDate,
              ...query,
              ...(section ? { section } : {}),
            });
            const want = within(period).filter(
              (b) => b.side === (doc === 'gstr1' ? 'S' : 'P') && keep(b) && inSection(b),
            );
            const { lines, total } = billsOf(html);
            const what = `${doc} ${section} ${name} ${fromDate} ${toDate}`;
            expect(sorted(lines), what).toEqual(sorted(want.map(lineOf)));
            expect(
              total.filter((cell) => /\d/.test(cell)),
              what,
            ).toEqual(totalOf(want));
            if (doc === 'gstr1') expect(html, what).toContain(heading);
            expect(html, what).toContain(
              `YEAR : ${Number(fromDate.slice(0, 4))} / MONTH : ${Number(toDate.slice(5, 7))}`,
            );
            // By date (Gstr_1.xml, Gstr_2.xml).
            const dates = lines.map((line) => line[1]!.split('/').reverse().join('-'));
            expect(dates, what).toEqual([...dates].sort());
            seen += lines.length;
          }
      }
      expect(seen).toBeGreaterThan(doc === 'gstr1' ? 100 : 15);
    }, 120_000);

  it('two locations with one number, party and amount give two lines (B425)', async () => {
    const copy = (table: string, where: string) =>
      shop.rows(
        `INSERT INTO "${table}" SELECT (jsonb_populate_record(t, '{"LC_CODE":"02"}'::jsonb
                || jsonb_build_object('row_id', (SELECT max(row_id) FROM "${table}") + row_number() OVER ()))).*
           FROM "${table}" t WHERE t.tenant_id=$1 AND btrim(t."LC_CODE")='01' AND ${where}`,
      );
    await shop.openYear(YEAR);
    const day = { fromDate: DAY2, toDate: DAY2 };
    const before = billsOf(await print('gstr1', day));
    await copy('BOOK_DATA', `btrim(t."CO_BOOK")='SL'`);
    await copy(
      'TAX_DATA',
      `t."CO_YEAR"='${YEAR}' AND btrim(t."CO_BOOK")='SL' AND t."VCH_NO"='00006'`,
    );
    try {
      const after = billsOf(await print('gstr1', day));
      const bill = ENTERED.find((b) => b.year === YEAR && b.book === 'SL' && b.vch === '00006')!;
      expect(sorted(after.lines)).toEqual(sorted([...before.lines, lineOf(bill)]));
      expect(after.total.filter((cell) => /\d/.test(cell))).toEqual(
        totalOf([...ENTERED.filter((b) => b.side === 'S' && b.date === DAY2), bill]),
      );
    } finally {
      for (const table of ['TAX_DATA', 'BOOK_DATA'])
        await shop.rows(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "LC_CODE"='02'`);
    }
  });

  it('gstr3: outward and inward by party class, the tax to pay and the balance', async () => {
    const classOf = (b: Bill) =>
      `${PARTY[b.party]!.type === 'I' ? 'Inter' : 'Intra'} State ${registered(b) ? 'Registered Taxpayer' : 'Consumers'}`;
    // What leaves the shop is outward: a sale and goods sent back to a supplier (RGS-040).
    const outward = (b: Bill) => (b.side === 'S') !== Boolean(b.back);
    const figures = (bills: Bill[]) => [
      sum(bills, (b) => b.goods),
      sum(bills, igst),
      sum(bills, half),
      sum(bills, half),
    ];
    let seen = 0;
    for (const period of PERIODS) {
      const [year, fromDate, toDate] = period;
      if (shop.year !== year) await shop.openYear(year);
      for (const [name, query, keep] of FILTERS) {
        const what = `gstr3 ${name} ${fromDate} ${toDate}`;
        const html = await print('gstr3', { fromDate, toDate, ...query });
        const bills = within(period).filter(keep);
        const sets = [bills.filter(outward), bills.filter((b) => !outward(b))].filter(
          (set) => set.length,
        );
        // GSTR_3.RPT groups by three: the taxable value of a line and every total; a zero is `-`.
        const by3 = (v: number) =>
          v === 0 ? '-' : v.toLocaleString('en-US', { minimumFractionDigits: 2 });
        const plain = (v: number) => (v === 0 ? '-' : v.toFixed(2));
        const lines = printRowsOf(html, 'line');
        const feet = printRowsOf(html, 'set-total');
        expect(feet.length, what).toBe(sets.length);
        let serial = 0;
        sets.forEach((set, at) => {
          const classes = [...new Set(set.map(classOf))].sort().reverse();
          expect(lines.splice(0, classes.length), what).toEqual(
            classes.map((cls) => [
              String((serial += 1)),
              cls,
              ...figures(set.filter((b) => classOf(b) === cls)).map((v, i) => (i ? plain : by3)(v)),
            ]),
          );
          expect(feet[at], what).toEqual(figures(set).map(by3));
          seen += set.length;
        });
        const out = figures(bills.filter(outward));
        const back = figures(bills.filter((b) => !outward(b)));
        const net = out.map((v, i) => cents(v - back[i]!));
        expect(lines, what).toEqual([]);
        const foot = (kind: string) => printRowsOf(html, kind)[0]!.slice(1);
        expect(foot('payable'), what).toEqual(net.map((v) => (v >= 0 ? by3(v) : '')));
        expect(foot('balance'), what).toEqual(net.map((v) => (v <= 0 ? by3(Math.abs(v)) : '')));
      }
    }
    expect(seen).toBeGreaterThan(20);
  }, 120_000);
});
