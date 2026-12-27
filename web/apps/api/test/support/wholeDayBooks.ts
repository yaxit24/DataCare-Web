import { expect } from 'vitest';
import type { Json, Shop } from './wholeDay.js';

/**
 * The books of the whole-day shop as they must be: every step writes down, by hand from the desktop's posting rules, the
 * ledger legs, stock movements and register figures of its voucher; `check` then compares the database and every report
 * with the sum of all of them. Nothing here is read back from the program under test except numbers it hands out.
 */

/** Account, contra account, money (debit +, credit -). */
export type Leg = [ac: string, contra: string, amount: number];
/** Account, contra account, metal, fine as the desktop signs it ('+' owed to the party, '-' owed by it). */
export type FineLeg = [ac: string, contra: string, metal: 'G' | 'S', fine: number];
/** Item, tag ('N' loose), serial, sign, pieces, gross, net, fine, type (Ac_Stock.cs TR_TYPE). */
export type Move = [
  item: string,
  tag: string,
  serial: number,
  sign: '+' | '-',
  pcs: number,
  gross: number,
  net: number,
  fine: number,
  type: 'P' | 'I' | 'O' | 'S',
];
export interface Bill {
  net: number;
  tax: number;
  total: number;
}
export interface Entry {
  legs?: Leg[];
  /**
   * What the legs of the voucher are out by: the paise the whole-rupee total leaves (CO_SET_NEW.TOT_AMT_ROF 0). The
   * desktop posts a round-off leg only for a typed round-off (ROF_AMT, Ac_Ledr.cs:159, :460), and so does the web by the
   * owner's decision of 27 November 2026.
   */
  paise?: number;
  fine?: FineLeg[];
  /** Money rows of the day book (ROJ_MEL_DATA), for the vouchers that name them: account, contra, debit less credit. */
  dayBook?: Leg[];
  stock?: Move[];
  /** Stock the new year opens with. The web keeps it as the old year's rows, not as copies (Balance TrFr). */
  carried?: Move[];
  sale?: Bill;
  saleReturn?: Bill;
  purchase?: Bill;
  /** GST register: S(ale) or P(urchase), sign of Ac_Tax.cs, net before the bill's discount, tax, discount. */
  gst?: [type: 'S' | 'P', sign: '+' | '-', net: number, tax: number, discount?: number];
  order?: { advance: number };
  /** Change of an order's open advance: order key and amount. */
  advance?: [order: string, amount: number][];
  approvalOut?: string[];
  approvalBack?: string[];
}

export const round = (value: number, places = 3): number => {
  const rounded = Number(value.toFixed(places));
  return rounded === 0 ? 0 : rounded;
};
const add = (map: Map<string, number>, key: string, value: number) =>
  map.set(key, round((map.get(key) ?? 0) + value));
const plain = (map: Map<string, number>) =>
  Object.fromEntries([...map].filter(([, v]) => v !== 0).sort(([a], [b]) => (a < b ? -1 : 1)));
const sorted = <T>(rows: T[]) => rows.map((r) => JSON.stringify(r)).sort();
const sum = <T>(rows: T[], of: (row: T) => number) => round(rows.reduce((t, r) => t + of(r), 0));
const n = (value: unknown) => round(Number(value ?? 0));

const STOCK_COLUMN = { '+P': 'pr', '+I': 'in', '-O': 'out', '-S': 'sl' } as Record<string, string>;
const ITEM_METAL: Record<string, string> = { ORS: 'S', FSL: 'S', OS: 'S' };
/** Books whose fine is posted to the party alone on the desktop (Ac_Ledr.cs:617-703, MsTradFine 'N'). */
const ONE_SIDED_FINE = new Set(['000', 'WHS']);

export class DayBooks {
  readonly entries = new Map<string, Entry>();
  from: string;
  to: string;

  constructor(
    readonly shop: Shop,
    period: { from: string; to: string },
  ) {
    this.from = period.from;
    this.to = period.to;
  }

  /** `book/number` of the open year, e.g. SL/00001. */
  set(voucher: string, entry: Entry) {
    this.entries.set(`${this.shop.year} ${voucher}`, entry);
  }
  get(voucher: string): Entry {
    return this.entries.get(`${this.shop.year} ${voucher}`)!;
  }
  drop(voucher: string) {
    expect(this.entries.delete(`${this.shop.year} ${voucher}`), voucher).toBe(true);
  }

  private open(): [string, Entry][] {
    return [...this.entries].filter(([key]) => key.startsWith(this.shop.year));
  }
  /** Balance of every account in the open year: money, gold and silver. */
  balances() {
    const money = new Map<string, number>();
    const gold = new Map<string, number>();
    const silver = new Map<string, number>();
    for (const [, e] of this.open()) {
      for (const [ac, , amount] of e.legs ?? []) add(money, ac, amount);
      for (const [ac, , metal, fine] of e.fine ?? []) add(metal === 'G' ? gold : silver, ac, fine);
    }
    return { money, gold, silver };
  }
  /** The accounts and stock the next year must open with, from the rows of the open year. */
  carry(balanceSheet: (ac: string) => boolean): Entry {
    const { money, gold, silver } = this.balances();
    const loose = new Map<string, number[]>();
    for (const [, e] of this.open())
      for (const [it, tag, , sign, pcs, gross, net, fine] of e.stock ?? []) {
        if (tag !== 'N') continue;
        const s = sign === '+' ? 1 : -1;
        const at = loose.get(it) ?? [0, 0, 0, 0];
        loose.set(
          it,
          [pcs, gross, net, fine].map((v, i) => round(at[i]! + s * v)),
        );
      }
    const fines = (map: Map<string, number>, metal: 'G' | 'S'): FineLeg[] =>
      [...map].filter(([ac, v]) => v && balanceSheet(ac)).map(([ac, v]) => [ac, '00000', metal, v]);
    return {
      legs: [...money]
        .filter(([ac, v]) => v && balanceSheet(ac))
        .map(([ac, v]) => [ac, '00000', v]),
      fine: [...fines(gold, 'G'), ...fines(silver, 'S')],
      carried: [
        ...[...loose].map(([it, [pcs, gross, net, fine]]): Move => [
          it,
          'N',
          0,
          '+',
          pcs!,
          gross!,
          net!,
          fine!,
          'P',
        ]),
        ...[...this.tagsInStock()].map(([key, t]): Move => {
          const [tag, serial] = key.split('/');
          return [t.item, tag!, Number(serial), '+', 1, t.gross, t.net, t.fine, 'P'];
        }),
      ],
    };
  }
  /** Every tag and what is left of it: the serial tells one taking-in of a number from the next. */
  tags() {
    const tags = new Map<
      string,
      { left: number; gross: number; net: number; fine: number; item: string }
    >();
    for (const [, e] of this.open())
      for (const [item, tag, serial, sign, , gross, net, fine] of [
        ...(e.carried ?? []),
        ...(e.stock ?? []),
      ]) {
        if (tag === 'N') continue;
        const key = `${tag}/${serial}`;
        const at = tags.get(key) ?? { left: 0, gross, net, fine, item };
        at.left += sign === '+' ? 1 : -1;
        tags.set(key, at);
      }
    return tags;
  }
  tagsInStock() {
    return new Map([...this.tags()].filter(([, t]) => t.left > 0));
  }

  /** The whole state after a step. One comparison, so a failure shows every figure that is out at once. */
  async check(step: string) {
    const expected: Json = {};
    const actual: Json = {};
    await this.checkLedgerRows(expected, actual);
    await this.checkLedgerReports(expected, actual);
    await this.checkDayBook(expected, actual);
    await this.checkStockRows(expected, actual);
    await this.checkStockReports(expected, actual);
    await this.checkTagReports(expected, actual);
    await this.checkRegisters(expected, actual);
    expect(actual, step).toEqual(expected);
  }

  private async checkLedgerRows(expected: Json, actual: Json) {
    const rows = await this.shop.rows(
      `SELECT "CO_YEAR"||' '||"CO_BOOK"||'/'||"VCH_NO" AS key,"CO_BOOK" AS book,"AC_CODE" AS ac,"LD_CODE" AS contra,
              "DR_AMT"::float8 AS dr,"CR_AMT"::float8 AS cr,"IT_TYPE" AS metal,"SIGN" AS sign,"FINE_WT"::float8 AS fine
         FROM "AC_DATA" WHERE tenant_id=$1`,
    );
    const signedFine = (r: Json) => (r.sign === '-' ? -n(r.fine) : n(r.fine));
    // A row may carry money and fine together (Wh_Sales_Ledr 01): it counts as one leg of each kind here.
    actual.ledger = sorted([
      ...rows.filter((r) => r.dr || r.cr).map((r) => [r.key, r.ac, r.contra, n(r.dr - r.cr)]),
      ...rows.filter((r) => r.fine).map((r) => [r.key, r.ac, r.contra, r.metal, signedFine(r)]),
    ]);
    expected.ledger = sorted(
      [...this.entries].flatMap(([key, e]) => [
        ...(e.legs ?? []).map((leg) => [key, ...leg]),
        ...(e.fine ?? []).map((leg) => [key, ...leg]),
      ]),
    );
    // Debit = credit in every voucher, and in fine wherever the desktop posts both sides.
    const off = new Map<string, number>();
    for (const r of rows) {
      if (r.book !== '000') add(off, `${r.key} money`, r.dr - r.cr);
      if (!ONE_SIDED_FINE.has(r.book)) add(off, `${r.key} ${r.metal}`, signedFine(r));
    }
    actual.vouchersOutOfBalance = plain(off);
    expected.vouchersOutOfBalance = Object.fromEntries(
      [...this.entries].filter(([, e]) => e.paise).map(([key, e]) => [`${key} money`, e.paise]),
    );
  }

  /** Day-book rows of the vouchers that name theirs, and of vouchers that are gone (none may stay). */
  private async checkDayBook(expected: Json, actual: Json) {
    const rows = await this.shop.rows(
      `SELECT "CO_YEAR"||' '||"CO_BOOK"||'/'||"VCH_NO" AS key,"AC_CODE" AS ac,"LD_CODE" AS contra,
              ("DR_AMT"-"CR_AMT")::float8 AS amount
         FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "DR_AMT"<>"CR_AMT"`,
    );
    const unnamed = (key: string) => {
      const entry = this.entries.get(key);
      return entry && !entry.dayBook;
    };
    actual.dayBook = sorted(
      rows.filter((r) => !unnamed(r.key)).map((r) => [r.key, r.ac, r.contra, n(r.amount)]),
    );
    expected.dayBook = sorted(
      [...this.entries].flatMap(([key, e]) => (e.dayBook ?? []).map((row) => [key, ...row])),
    );
  }

  /** The trial balance alone. */
  async trialBalance(): Promise<{ actual: Json; expected: Json }> {
    const actual: Json = {};
    const expected: Json = {};
    await this.checkLedgerReports(expected, actual);
    const only = (all: Json) => ({ rows: all.trialBalance, total: all.trialBalanceTotal });
    return { actual: only(actual), expected: only(expected) };
  }

  private async checkLedgerReports(expected: Json, actual: Json) {
    const { shop } = this;
    const { money, gold, silver } = this.balances();
    const accounts = [...new Set([...money.keys(), ...gold.keys(), ...silver.keys()])].sort();
    const range = `fromDate=${this.from}&toDate=${this.to}&coYear=${shop.year}`;
    const summary = await shop.ok('GET', `/reports/account-ledger?${range}`);
    actual.trialBalance = Object.fromEntries(
      (summary.rows as Json[])
        .map((r) => [
          r.acCode,
          [n(r.drAmt - r.crAmt), n(r.crGold - r.drGold), n(r.crSilver - r.drSilver)],
        ])
        .sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
    );
    const three = (ac: string) => [money.get(ac) ?? 0, gold.get(ac) ?? 0, silver.get(ac) ?? 0];
    expected.trialBalance = Object.fromEntries(
      accounts.filter((ac) => three(ac).some((v) => v !== 0)).map((ac) => [ac, three(ac)]),
    );
    // The trial balance itself: money debit = credit over all accounts.
    actual.trialBalanceTotal = n(summary.totals.drAmt - summary.totals.crAmt);
    expected.trialBalanceTotal = sum(accounts, (ac) => money.get(ac) ?? 0);

    actual.accounts = {};
    expected.accounts = {};
    for (const ac of accounts) {
      const report = await shop.ok(
        'GET',
        `/reports/account-ledger?view=detail&acCode=${ac}&${range}`,
      );
      // The report prints the opening as its first row, too.
      const rows = (report.rows as Json[]).filter((r) => r.vchNo && r.vchNo !== '00000');
      // Opening + movements = closing; amounts are credit-positive in this report.
      const closing = -n(report.closing.amount);
      actual.accounts[ac] = {
        closing: closing === 0 ? 0 : closing,
        openingAndRows: n(-n(report.opening.amount) + sum(rows, (r) => n(r.drAmt) - n(r.crAmt))),
        opening: n(-n(report.opening.amount)),
        fine: [n(report.closing.goldFine), n(report.closing.silverFine)],
        openingAndRowsFine: [
          n(n(report.opening.goldFine) + sum(rows, (r) => n(r.crGold) - n(r.drGold))),
          n(n(report.opening.silverFine) + sum(rows, (r) => n(r.crSilver) - n(r.drSilver))),
        ],
        rows: rows.filter((r) => n(r.drAmt) || n(r.crAmt)).length,
      };
      const own = this.open().flatMap(([key, e]) =>
        (e.legs ?? []).filter((leg) => leg[0] === ac).map((leg) => ({ key, amount: leg[2] })),
      );
      const isOpening = (key: string) => key.includes(' 000/');
      expected.accounts[ac] = {
        closing: money.get(ac) ?? 0,
        openingAndRows: money.get(ac) ?? 0,
        opening: sum(
          own.filter((l) => isOpening(l.key)),
          (l) => l.amount,
        ),
        fine: [gold.get(ac) ?? 0, silver.get(ac) ?? 0],
        openingAndRowsFine: [gold.get(ac) ?? 0, silver.get(ac) ?? 0],
        rows: own.filter((l) => !isOpening(l.key)).length,
      };
    }
    actual.cashBank = {};
    expected.cashBank = {};
    for (const ac of ['CASH', 'BANK']) {
      const book = await shop.ok(
        'GET',
        `/reports/cash-book?fromDate=${this.from}&toDate=${this.to}&partyCode=${ac}`,
      );
      const rows = (book.rows as Json[]).filter((r) => r.kind === 'entry');
      actual.cashBank[ac] = {
        entries: rows.length,
        closing: n(book.totals.balAmt) * (book.totals.side === 'Cr' ? -1 : 1),
        openingAndRows: n(n(-book.opening.net) + sum(rows, (r) => n(r.drAmt) - n(r.crAmt))),
      };
      expected.cashBank[ac] = {
        entries: expected.accounts[ac].rows,
        closing: money.get(ac) ?? 0,
        openingAndRows: money.get(ac) ?? 0,
      };
    }
  }

  private async checkStockRows(expected: Json, actual: Json) {
    const rows = await this.shop.rows(
      `SELECT "CO_YEAR"||' '||"CO_BOOK"||'/'||"VCH_NO" AS key,"IT_CODE" AS it,"TAG_NO" AS tag,"VCH_SRNO"::int AS serial,
              "ITM_SIGN" AS sign,"ITM_PCS"::float8 AS pcs,"ITM_GWT"::float8 AS gross,"ITM_NWT"::float8 AS net,
              "ITM_FINE"::float8 AS fine,"TR_TYPE" AS type
         FROM "MAIN_STOCK" WHERE tenant_id=$1`,
    );
    actual.stock = sorted(
      rows.map((r) => [
        r.key,
        r.it,
        r.tag,
        r.serial,
        r.sign,
        n(r.pcs),
        n(r.gross),
        n(r.net),
        n(r.fine),
        r.type,
      ]),
    );
    expected.stock = sorted(
      [...this.entries].flatMap(([key, e]) => (e.stock ?? []).map((move) => [key, ...move])),
    );
    // No tag twice in stock, none below zero, no number in stock under two serials.
    const left = new Map<string, number>();
    for (const [, e] of this.open())
      for (const move of e.carried ?? [])
        if (move[1] !== 'N') add(left, `${move[1]}/${move[2]}`, 1);
    for (const r of rows)
      if (r.tag !== 'N' && String(r.key).startsWith(this.shop.year))
        add(left, `${r.tag}/${r.serial}`, r.sign === '+' ? 1 : -1);
    actual.tagsNotOnceOrGone = [...left].filter(([, v]) => v !== 0 && v !== 1);
    expected.tagsNotOnceOrGone = [];
    const numbers = [...left].filter(([, v]) => v > 0).map(([key]) => key.split('/')[0]);
    actual.numbersInStockTwice = numbers.filter((tag, i) => numbers.indexOf(tag) !== i);
    expected.numbersInStockTwice = [];
  }

  private async checkStockReports(expected: Json, actual: Json) {
    const range = `fromDate=${this.from}&toDate=${this.to}`;
    const gross = await this.shop.ok('GET', `/reports/stock-report?${range}&weight=gross`);
    const net = await this.shop.ok('GET', `/reports/stock-report?${range}`);
    const model = new Map<string, Map<string, number>>();
    const fine = new Map<string, number>();
    for (const [key, e] of this.open())
      for (const [it, , , sign, pcs, gwt, nwt, f, type] of [
        ...(e.carried ?? []),
        ...(e.stock ?? []),
      ]) {
        const at = model.get(it) ?? new Map<string, number>();
        const s = sign === '+' ? 1 : -1;
        const column = key.includes(' 000/') ? 'op' : STOCK_COLUMN[sign + type]!;
        const cs = column === 'op' ? s : 1;
        add(at, `${column}Pcs`, cs * pcs);
        add(at, `${column}Gross`, cs * gwt);
        add(at, `${column}Net`, cs * nwt);
        add(at, 'clPcs', s * pcs);
        add(at, 'clGross', s * gwt);
        add(at, 'clNet', s * nwt);
        add(fine, it, s * f);
        model.set(it, at);
      }
    expected.stockReport = Object.fromEntries([...model].map(([it, at]) => [it, plain(at)]));
    actual.stockReport = {};
    for (const r of gross.rows as Json[]) {
      const other = (net.rows as Json[]).find((x) => x.code === r.code) ?? {};
      const at = new Map<string, number>();
      for (const column of ['op', 'pr', 'in', 'out', 'sl', 'cl']) {
        add(at, `${column}Pcs`, n(r[`${column}Pcs`]));
        add(at, `${column}Gross`, n(r[`${column}Wt`]));
        add(at, `${column}Net`, n(other[`${column}Wt`]));
      }
      actual.stockReport[r.code] = plain(at);
    }
    // The rows behind the closing figure add up to it.
    expected.movements = {};
    actual.movements = {};
    for (const [it, at] of model) {
      const report = await this.shop.ok(
        'GET',
        `/reports/stock-report/movements?${range}&column=closing&key=${it}&rowType=${ITEM_METAL[it] ?? 'G'}`,
      );
      const signed = (field: string) =>
        sum(report.rows as Json[], (r) => (r.sign === '+' ? 1 : -1) * n(r[field]));
      actual.movements[it] = [signed('pcs'), signed('gwt'), signed('nwt')];
      expected.movements[it] = ['clPcs', 'clGross', 'clNet'].map((c) => at.get(c) ?? 0);
    }
  }

  private async checkTagReports(expected: Json, actual: Json) {
    const inStock = this.tagsInStock();
    const list = [...inStock]
      .filter(([, t]) => (ITEM_METAL[t.item] ?? 'G') === 'G')
      .map(([key, t]) => [key, t.item, t.gross, t.net] as const);
    const report = await this.shop.ok('GET', '/reports/tag-stock?tab=stock&itType=G');
    const huid = await this.shop.ok('GET', `/reports/huid?view=stock&to=${this.to}`);
    actual.tagStock = sorted(
      (report.rows as Json[]).map((r) => [
        `${r.tagNo}/${r.tagId}`,
        r.itCode,
        n(r.grossWt),
        n(r.netWt),
      ]),
    );
    expected.tagStock = sorted([...list]);
    actual.tagFine = n(report.totals.fine);
    expected.tagFine = sum([...inStock.values()], (t) => t.fine);
    actual.huid = sorted(
      (huid.rows as Json[]).map((r) => [
        `${r.tagNo}/${Number(r.tagId)}`,
        r.itCode,
        n(r.grwt),
        n(r.netWt),
      ]),
    );
    expected.huid = sorted([...list]);
  }

  private async checkRegisters(expected: Json, actual: Json) {
    const { shop } = this;
    const range = `fromDate=${this.from}&toDate=${this.to}`;
    const bills = (kind: 'sale' | 'saleReturn' | 'purchase') =>
      this.open().flatMap(([, e]) => (e[kind] ? [e[kind]!] : []));
    const totals = (list: Bill[]) => ({
      count: list.length,
      net: sum(list, (b) => b.net),
      tax: sum(list, (b) => b.tax),
      total: sum(list, (b) => b.total),
    });
    const printed = (r: Json) => ({
      count: Number(r.voucherCount ?? 0),
      net: n(r.totals?.itmAmt),
      tax: n(r.totals?.taxAmt),
      total: n(r.totals?.vchAmt),
    });
    actual.salesReport = printed(await shop.ok('GET', `/reports/sales-report?${range}`));
    expected.salesReport = totals(bills('sale'));
    // The same report answering Yes to "Sales Return (Creditnote) Report" (RP_ALL.cs:7508-7520).
    actual.returnReport = printed(await shop.ok('GET', `/reports/sales-report?${range}&returns=1`));
    expected.returnReport = totals(bills('saleReturn'));
    // Purc Report reads all of PR_DATA, purchase returns with it (RP_ALL.cs:7946-7999: no test on the book).
    actual.purchaseReport = printed(await shop.ok('GET', `/reports/purchase-report?${range}`));
    expected.purchaseReport = totals(bills('purchase'));

    // Orders of the open year, and those of earlier years whose advance was open when it began (BtmSchm.cs:2944).
    const before = new Map<string, number>();
    for (const [key, e] of this.entries)
      if (key < shop.year)
        for (const [order, amount] of e.advance ?? []) add(before, order, amount);
    const orders = [...this.entries].filter(
      ([key, e]) => e.order && (key.startsWith(shop.year) || (before.get(key) ?? 0) > 0),
    );
    // Carried rows keep their old date, and both reports read by date: they are asked from the first day of the shop.
    const since = `fromDate=2025-04-01&toDate=${this.to}`;
    const orderReport = await shop.ok('GET', `/reports/order-report?${since}`);
    actual.orderReport = sorted(
      ((orderReport.rows ?? []) as Json[])
        .filter((r) => r.level === 'voucher')
        .map((r) => [String(r.voucherKey).split('|').slice(1).join('/'), n(r.cells.advAmt)]),
    );
    expected.orderReport = sorted(
      orders.map(([key, e]) => [key.replace(' ', '/'), e.order!.advance]),
    );

    const open = new Map<string, number>();
    for (const [, e] of this.entries)
      for (const [order, amount] of e.advance ?? []) add(open, order, amount);
    const pending = await shop.ok('GET', '/order-cancel/pending-orders?coBook=ORC');
    actual.openAdvances = Object.fromEntries(
      (pending as unknown as Json[]).map((o) => [
        `${o.ordYear} ${o.ordBook}/${o.ordNo}`,
        n(o.openAmt),
      ]),
    );
    expected.openAdvances = plain(open);
    // The list above leaves settled orders out, so the stored rows are compared as well.
    const stored = await shop.rows(
      `SELECT btrim("ORD_YRCD") || ' ' || btrim("ORD_DBCD") || '/' || btrim("ORD_NO") AS key,
              sum(CASE WHEN "ORD_SIGN"='-' THEN -"ORD_AMT" ELSE "ORD_AMT" END)::float8 AS amt
         FROM "SL_ORD_ADJ" WHERE tenant_id=$1 GROUP BY 1`,
    );
    actual.advanceRows = plain(new Map(stored.map((r) => [String(r.key), n(r.amt)])));
    expected.advanceRows = plain(open);

    // A closed year keeps the pieces that were out at its end: what the next year took back is written there only (B328).
    const known = [...this.entries].filter(([key]) => key.slice(0, 9) <= shop.year);
    const out = new Set<string>();
    for (const [, e] of known) for (const tag of e.approvalOut ?? []) out.add(tag);
    for (const [, e] of known) for (const tag of e.approvalBack ?? []) out.delete(tag);
    const approvals = await shop.ok('GET', `/reports/approval-report?mode=pending&${since}`);
    actual.openApprovals = ((approvals.rows ?? []) as Json[]).map((r) => r.cells.tagNo).sort();
    expected.openApprovals = [...out].sort();

    const gst = this.open().flatMap(([, e]) => (e.gst ? [e.gst] : []));
    const of = (sign: string, type?: string) =>
      gst.filter((g) => g[1] === sign && (type === undefined || g[0] === type));
    const threeB = await shop.ok('GET', `/reports/gst-report?view=gstr3b&${range}`);
    const row = (table: string, code: RegExp) =>
      (threeB.rows as Json[]).find((r) => r.table === table && code.test(String(r.code))) ?? {};
    const outward = row('3.1', /^\(a\)/);
    const taxOf = (r: Json) => n(n(r.igstAmount) + n(r.cgstAmount) + n(r.sgstAmount));
    actual.gstOutward = [n(outward.taxableValue), taxOf(outward)];
    // RP_GST.cs:3479-3541: NET_AMT and the taxes of every '+' row of the register.
    expected.gstOutward = [sum(of('+'), (g) => g[2]), sum(of('+'), (g) => g[3])];
    const input = (threeB.rows as Json[]).filter(
      (r) => String(r.table).startsWith('4') && taxOf(r),
    );
    actual.gstInput = sum(input.slice(0, 1), taxOf);
    expected.gstInput = sum(of('-', 'P'), (g) => g[3]);
    // GSTR-1 7 (B2CS): net less discount (RP_GST.cs:2624) of the sales to parties without a GSTIN; returns are in 9B.
    const b2cs = await shop.ok('GET', `/reports/gst-report?view=gstr1&section=B2CS&${range}`);
    actual.gstB2cs = n(b2cs.totals.taxableValue);
    expected.gstB2cs = sum(of('+', 'S'), (g) => g[2] - (g[4] ?? 0));
    const notes = await shop.ok('GET', `/reports/gst-report?view=gstr1&section=CDNUR&${range}`);
    actual.gstNotes = n(notes.totals.taxableValue);
    // Sales returns and purchase returns alike: BOOK_NAME IN ['SALES RETURNE','PURC RETURN'] (RP_GST.cs:2040).
    expected.gstNotes = sum([...of('-', 'S'), ...of('+', 'P')], (g) => g[2]);
  }
}
