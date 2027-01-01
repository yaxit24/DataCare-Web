/**
 * The reports of one year compared with each other: they are read through the app's own routes as a user reads them, and
 * their printed rows are added here. No report's own total is trusted and no table is read.
 *
 *   Sales Report    = the sales in the Account Ledger = the Gst Report (outward)
 *   Purchase Report = the purchases in the Account Ledger = the Gst Report (inward)
 *   Cash Bank       = the Account Ledger of every cash and bank account, entry by entry
 *   Stock Report    = Tag Stock + loose goods, and the loose goods = the untagged lines of the other reports
 *   Order Report    = the advances in the Account Ledger, less those used in a bill or cancelled
 *   the parties' balances = the openings of the next year
 *
 * Every month is compared by itself and the year as one question; the months must add up to the year. Money is whole
 * paisa and weight whole milligrams. Where two reports cover different things on purpose, the difference is a named
 * line, worked out from a source of its own (`named`); nothing is let through as a tolerance. Every mismatch is
 * reported, not the first only. full-year-vouchers.mjs makes the vouchers that exercise the named lines.
 */

import { MIX } from './full-year-vouchers.mjs';

// ---- Exact figures -----------------------------------------------------------------------------------------------------

/** A printed figure as a whole number of its last place: paisa with 2 places, milligrams with 3. Never a float. */
export function exact(value, places) {
  const text = String(value ?? '')
    .replaceAll(',', '')
    .trim();
  if (text === '' || text === '-') return 0;
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) throw new Error(`${text} is not a printed figure`);
  const fraction = (m[3] ?? '').replace(/0+$/, '');
  if (fraction.length > places) throw new Error(`${text} has more than ${places} decimals`);
  const whole = Number(`${m[2]}${fraction.padEnd(places, '0')}`);
  if (!Number.isSafeInteger(whole)) throw new Error(`${text} is too large to add exactly`);
  return m[1] && whole ? -whole : whole;
}
export const paisa = (value) => exact(value, 2);
export const milligrams = (value) => exact(value, 3);

/** A whole number of paisa or milligrams as it is printed. */
export function shown(units, places = 2) {
  const digits = String(Math.abs(units)).padStart(places + 1, '0');
  const sign = units < 0 ? '-' : '';
  return places ? `${sign}${digits.slice(0, -places)}.${digits.slice(-places)}` : sign + digits;
}

export const sum = (rows, of) => rows.reduce((total, row) => total + of(row), 0);

/** Half away from zero to whole rupees, as `Strings.Format(x, "0")` prints an amount in paisa. */
export const wholeRupees = (units) =>
  Math.sign(units) * Math.floor((Math.abs(units) + 50) / 100) * 100 || 0;

/** The months of a shop's year so far: `{ name: '2026-04', from, to }`, the last one ending on `today`. */
export function monthsOf(start, today) {
  const months = [];
  let [year, month] = start.split('-').map(Number);
  for (;;) {
    const name = `${year}-${String(month).padStart(2, '0')}`;
    if (name > today.slice(0, 7)) return months;
    const last = `${name}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
    months.push({ name, from: `${name}-01`, to: last > today ? today : last });
    month += 1;
    if (month > 12) [year, month] = [year + 1, 1];
  }
}

// ---- The comparison ----------------------------------------------------------------------------------------------------

/**
 * Collects the comparisons. `periods` are the months' names and then the year's. A comparison gives its two figures for
 * each period: `{ [period]: { left, right, named: { 'why they differ': units } } }`, and left = right + the named lines.
 */
export class Agreement {
  constructor(periods) {
    this.periods = periods;
    this.results = [];
    this.mismatches = [];
  }

  /**
   * `periods` are others than all of them, for a report that answers only for the year, and `adds: false` is for a
   * balance, which the months do not add up to. `mayBeEmpty` is for a subject that a month may lack; otherwise a period
   * in which both reports print nothing is a mismatch: two empty reports agree and prove nothing.
   */
  compare(name, left, right, figures, options = {}) {
    const { places = 2, unit = '', adds = true, mayBeEmpty, periods = this.periods } = options;
    const fail = (period, text) => this.mismatches.push(`${name}, ${period}: ${text}`);
    const say = (units) => `${shown(units, places)}${unit && ` ${unit}`}`;
    const named = {};
    for (const period of periods) {
      const f = figures[period];
      if (!f || !Number.isInteger(f.left) || !Number.isInteger(f.right)) {
        fail(period, `no figure of ${!f || !Number.isInteger(f.left) ? left : right}`);
        continue;
      }
      const lines = Object.entries(f.named ?? {});
      for (const [why, units] of lines) {
        if (!Number.isInteger(units)) fail(period, `no figure for "${why}"`);
        named[why] = units;
      }
      const expected = f.right + sum(lines, ([, units]) => units);
      if (f.left !== expected)
        fail(
          period,
          `${left} ${say(f.left)}, ${right} ${say(f.right)}` +
            lines.map(([why, units]) => `, ${why} ${say(units)}`).join('') +
            `: they differ by ${say(f.left - expected)}`,
        );
      else if (!mayBeEmpty && f.left === 0 && f.right === 0) fail(period, 'both reports are empty');
    }
    if (adds && periods === this.periods)
      this.#monthsMakeTheYear(name, left, right, figures, say, fail);
    const year = figures[periods.at(-1)];
    this.results.push({
      ...{ name, left, right, named, places, unit },
      ...{ year: year?.left, yearRight: year?.right },
      // Also false when an entry of its lists was missing (sameEntries).
      ok: !this.mismatches.some((text) => text.startsWith(`${name}, `)),
    });
  }

  /**
   * A month that one report leaves out, or that counts twice, shows here even when both reports agree on it. A figure's
   * `once` is what its left side rounds on the whole period, so that it is not the sum of the months' (GSTR-3B).
   */
  #monthsMakeTheYear(name, left, right, figures, say, fail) {
    const year = this.periods.at(-1);
    const months = this.periods.slice(0, -1);
    if (this.periods.some((p) => !figures[p])) return;
    for (const [side, label] of [
      ['left', left],
      ['right', right],
    ]) {
      const of = (m) => figures[m][side] - (side === 'left' ? (figures[m].once ?? 0) : 0);
      const total = sum(months, of);
      if (total !== of(year))
        fail(year, `${label} ${say(of(year))}, but its months add up to ${say(total)}`);
    }
  }

  /** Two lists that must hold the same entries: what one has and the other lacks is named, for the first few. */
  sameEntries(name, left, right, period, leftRows, rightRows) {
    const count = new Map();
    for (const row of leftRows) count.set(row, (count.get(row) ?? 0) + 1);
    for (const row of rightRows) count.set(row, (count.get(row) ?? 0) - 1);
    const odd = [...count].filter(([, n]) => n !== 0);
    for (const [row, n] of odd.slice(0, 5))
      this.mismatches.push(`${name}, ${period}: ${row} only in ${n > 0 ? left : right}`);
    if (odd.length > 5) this.mismatches.push(`${name}, ${period}: and ${odd.length - 5} more`);
  }

  report(log) {
    for (const r of this.results) {
      const say = (units) => `${shown(units ?? 0, r.places)}${r.unit && ` ${r.unit}`}`;
      log(
        `${r.ok ? 'agree' : 'DIFFER'}  ${r.name}: ${r.left} ${say(r.year)} = ${r.right} ${say(r.yearRight)}` +
          Object.entries(r.named)
            .map(([why, units]) => ` ${units < 0 ? '-' : '+'} ${why} ${say(Math.abs(units))}`)
            .join(''),
      );
    }
    for (const text of this.mismatches) log(`  MISMATCH ${text}`);
  }
}

// ---- Reading the reports ---------------------------------------------------------------------------------------------

/** The accounts the shop sells on, buys on and keeps its money in: the groups' and the books' (seedCompany.ts). */
const SALES_ACCOUNTS = ['00003', 'SALES', 'SLVSALE'];
const PURCHASE_ACCOUNTS = ['00008', 'PURCHASE', 'SLVPURC', 'OLDGOLD'];
const OUTPUT_TAX = 'GST';
const INPUT_TAX = 'GSTINPUT';
const DISCOUNT = 'DISCOUNT';
const MONEY_ACCOUNTS = ['CASH', 'BANK', 'CARD', 'E2EBANK'];
/** The ledgers that are read month by month: with them every leg of a bill of full-year-vouchers.mjs is seen. */
const LEDGERS = [
  ...[...SALES_ACCOUNTS, ...PURCHASE_ACCOUNTS, ...MONEY_ACCOUNTS],
  ...[OUTPUT_TAX, INPUT_TAX, DISCOUNT, 'KASAR', 'ROUNDOFF', ...Object.values(MIX)],
];

/** Books by what their vouchers are. */
const ESTIMATES = new Set(['032']);
const URD = new Set(['043', '044']);
/** The Sales Return book is no tax book, the Credit Note is (seedCompany.ts; Sales_Rtn_GST, Ac_Tax.cs:191-195). */
const CREDIT_NOTES = new Set(['346']);
const PURCHASE_RETURNS = new Set(['PRT', '348']);

const where = (row) => `${row.book}/${row.vchNo}`;

/** Asks the app as a signed-in user does, and refuses any answer but a whole one. */
function reader(request, origin) {
  let questions = 0;
  const ask = async (path, query = {}) => {
    questions += 1;
    const url = `${origin}/api${path}?${new URLSearchParams(query)}`;
    const answer = await request.get(url, { timeout: 180_000 });
    if (!answer.ok())
      throw new Error(`${url}: ${answer.status()} ${(await answer.text()).slice(0, 300)}`);
    return answer;
  };
  return {
    json: async (path, query) => (await ask(path, query)).json(),
    text: async (path, query) => (await ask(path, query)).text(),
    asked: () => questions,
  };
}

/** Every row of a report of the RP_ALL engine: its level, its book and number, and its printed cells. */
async function rowsOf(read, path, query) {
  const { rows } = await read.json(path, query);
  return rows.map((row) => {
    // Location, year (on some layouts), book and number. Wh Summ has a serial after them: its rows are only added.
    const [book, vchNo] = row.voucherKey.split('|').slice(-2);
    return { ...{ level: row.level, book, vchNo }, ...row.cells };
  });
}

/** The Purchase Report sends its printed lines: a book's caption stands over its vouchers, a voucher over its lines. */
async function purchaseRows(read, query) {
  const { table } = await read.json('/reports/purchase-report', { mode: 'report', ...query });
  let [book, vchNo] = ['', ''];
  const rows = [];
  for (const { _kind: level, _band: band, ...cells } of table.lines) {
    if (level === 'group') [book] = band.split(' ');
    if (level === 'voucher') ({ vchNo } = cells);
    if (level === 'voucher' || level === 'line') rows.push({ ...cells, level, book, vchNo });
  }
  return rows;
}
const ofLevel = (rows, level) => rows.filter((row) => row.level === level);

/** The bills of a statutory Gst print: one printed line each (gstPrintHtml.ts). */
export function printedBills(html) {
  const body = /<tbody>(.*?)<\/tbody>/s.exec(html)?.[1];
  if (body === undefined) throw new Error('the Gst print has no list of bills');
  return [...body.matchAll(/<tr>(.*?)<\/tr>/gs)].map(([, tr]) => {
    const cells = [...tr.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(([, cell]) => cell);
    if (cells.length !== 13) throw new Error(`a Gst print line has ${cells.length} cells`);
    const [no, , , , goods, , igst, , cgst, , sgst, total] = cells;
    return {
      no,
      ...{ goods: paisa(goods), total: paisa(total) },
      ...{ igst: paisa(igst), cgst: paisa(cgst), sgst: paisa(sgst) },
    };
  });
}

/** One period's answers, each asked once: the reports of sales, purchases and orders, the Gst Report and the ledgers. */
async function answersOf(read, { from, to }) {
  const dates = { fromDate: from, toDate: to };
  const rp = (report, query) => rowsOf(read, `/reports/${report}-report`, { ...query, ...dates });
  const gst = async (view, section) =>
    (await read.json('/reports/gst-report', { view, ...(section && { section }), ...dates })).rows;
  const sections = async (view, names) =>
    Object.fromEntries(
      await Promise.all(names.map(async (section) => [section, await gst(view, section)])),
    );
  const print = async (doc) =>
    printedBills(await read.text('/reports/gst-report/print', { doc, format: 'html', ...dates }));
  const ledger = {};
  for (const acCode of LEDGERS)
    ledger[acCode] = (
      await read.json('/reports/account-ledger', { view: 'detail', acCode, ...dates })
    ).rows.filter((row) => !row.isOpening);
  const cash = {};
  for (const partyCode of MONEY_ACCOUNTS)
    cash[partyCode] = (await read.json('/reports/cash-book', { partyCode, ...dates })).rows.filter(
      (row) => row.kind === 'entry',
    );
  const sales = await rp('sales', { mode: 'report' });
  const returns = await rp('sales', { mode: 'report', returns: 'yes' });
  const purchases = await purchaseRows(read, dates);
  const wholesale = await rp('sales', { mode: 'wh-summ', billPrint: 'yes' });
  return {
    sales: ofLevel(sales, 'voucher'),
    saleLines: ofLevel(sales, 'line'),
    register: ofLevel(await rp('sales', { mode: 'register' }), 'voucher'),
    returns: ofLevel(returns, 'voucher'),
    returnLines: ofLevel(returns, 'line'),
    wholesale,
    wholesaleLines: (await read.json('/reports/sales-report', { mode: 'wh-sales', ...dates })).rows,
    purchases: ofLevel(purchases, 'voucher'),
    purchaseLines: ofLevel(purchases, 'line'),
    advances: ofLevel(await rp('order', { mode: 'advance' }), 'voucher'),
    used: ofLevel(await rp('order', { mode: 'with-bill' }), 'line'),
    outward: {
      print: await print('gstr1'),
      ...(await sections('gstr1', ['B2B', 'B2CL', 'B2CS', 'CDNR', 'CDNUR', 'HSN'])),
    },
    inward: { print: await print('gstr2'), ...(await sections('gstr2', ['B2B', 'B2CL', 'B2CS'])) },
    gstr3b: await gst('gstr3b'),
    ledger,
    cash,
  };
}

// ---- What the figures of one period are --------------------------------------------------------------------------------

const figure = (key) => (row) => paisa(row[key]);
const inBooks = (books) => (row) => books.has(row.book);
const outsideBooks = (books) => (row) => !books.has(row.book);
/** What a ledger adds to one side: credits less debits of the given books' entries (every book without them). */
const credits = (ledger, accounts, wanted = () => true) =>
  sum(accounts, (ac) =>
    sum(ledger[ac].filter(wanted), (row) => paisa(row.crAmt) - paisa(row.drAmt)),
  );
const debits = (...of) => -credits(...of) || 0;

/** The GST halves: a tax of an odd paisa prints half a paisa up in CGST and in SGST, so the two make one paisa more. */
const halfUp = (bills) => sum(bills, (bill) => (paisa(bill.taxAmt) % 2 ? 1 : 0));

/** The bills with no tax code: Sales_GST and Purc_GST have no component row to join, so they write none (Ac_Tax.cs:92-96). */
const noTaxCode = (bills) => bills.filter((bill) => paisa(bill.taxAmt) === 0);
const NO_TAX_CODE = 'bills with no tax code, in no GST row (Ac_Tax.cs:92-96, :122-126)';

/**
 * 1B, the paise of a bill that no ledger holds. The desktop rounds a bill's total to the company's setting
 * (TR_SALE.cs:19047, TR_PURC.cs:15085) but posts a round-off leg only for a round-off that was typed (ROF_AMT <> 0,
 * Ac_Ledr.cs:159 leg 35, :460 leg 26), so the legs of such a voucher do not balance. Taken from the ledger, not from the
 * report: the debits less the credits of every leg of the vouchers of the MIX parties, whose ledgers are all read.
 */
function unposted(ledger, ours) {
  const byVoucher = new Map();
  for (const rows of Object.values(ledger))
    for (const row of rows)
      if (ours.has(where(row)))
        byVoucher.set(
          where(row),
          (byVoucher.get(where(row)) ?? 0) + paisa(row.drAmt) - paisa(row.crAmt),
        );
  return byVoucher;
}

/** What the reports print of the parties: theirs begin so, and so end the names of the parties of other states. */
const MIX_NAMES = /^MIX /;
const INTER_STATE = / INTERSTATE$/;
const ROUNDING = '1B rounding, in no ledger (TR_SALE.cs:19047, TR_PURC.cs:15085)';

/** Sales Report = sales in the ledger = Gst Report. */
export function salesFigures(a) {
  const estimates = a.sales.filter(inBooks(ESTIMATES));
  const taxable = (row) => paisa(row.itmAmt) - paisa(row.discAmt);
  const book = new Set(a.sales.map((row) => row.book));
  const ours = new Set(a.register.filter((row) => MIX_NAMES.test(row.partyName)).map(where));
  const registered = new Set(a.register.filter((row) => row.gstNo).map(where));
  const taxBills = a.sales.filter(outsideBooks(ESTIMATES));
  const b2b = taxBills.filter((row) => registered.has(where(row)));
  const large = (row) => paisa(row.vchAmt) >= 25000000;
  const b2c = taxBills.filter((row) => !registered.has(where(row)));
  const returned = sum(a.returns, figure('itmAmt'));
  const returnedTax = sum(a.returns, figure('taxAmt'));
  const credited = a.returns.filter(inBooks(CREDIT_NOTES));
  const noted = sum(credited, figure('itmAmt'));
  const returnBooks = new Set(a.returns.map((row) => row.book));
  const notes = (section) => a.outward[section].filter((row) => row.noteType === 'C');
  const printed = (key) => sum(a.outward.print, (row) => row[key]);
  const printedTax = printed('igst') + printed('cgst') + printed('sgst');
  const interState = new Set(
    a.register.filter((row) => INTER_STATE.test(row.partyName)).map(where),
  );
  const localHalves = (bills) => halfUp(bills.filter((row) => !interState.has(where(row))));
  const discount = debits(a.ledger, [DISCOUNT], (row) => book.has(row.book));
  const posted = (accounts) => credits(a.ledger, accounts, (row) => book.has(row.book));
  return {
    'Sales Report = ledger, net amount': {
      left: sum(a.sales, figure('itmAmt')),
      right: credits(a.ledger, SALES_ACCOUNTS),
      named: {
        // SaleReturn_Ledr debits the same sales accounts (Ac_Ledr.cs:1322-1330); the report lists returns apart.
        'goods returned (Sales Return Report)': returned,
        // Wh_Sales_Ledr 02 credits them with the fine that was cut into money (Ac_Ledr.cs:617); Wh Sales is a report of its own.
        'wholesale (Wh Summ)': -sum(a.wholesale, figure('amount')),
      },
    },
    'Sales Report = ledger, GST': {
      left: sum(a.sales, figure('taxAmt')),
      right: credits(a.ledger, [OUTPUT_TAX]),
      named: { 'GST of goods returned (Sales Return Report)': returnedTax },
    },
    'Sales Report = ledger, discount': {
      left: sum(a.sales, figure('discAmt')),
      right: discount,
      // Leg 35 is on the account of the discount pair, book slot 5 (Ac_Ledr.cs:155-159).
      named: { 'round-off typed on the bill (Rof Amt)': sum(a.sales, figure('rofAmt')) },
    },
    'Sales Report = ledger, bill totals': {
      left: sum(a.sales, figure('vchAmt')),
      right: posted([...SALES_ACCOUNTS, OUTPUT_TAX]) - discount,
      named: { [ROUNDING]: sum([...unposted(a.ledger, ours).values()], (units) => units) },
    },
    'Sales Report = Gst Report, taxable value (Gstr 1 print)': {
      left: sum(a.sales, taxable),
      right: printed('goods'),
      named: {
        // Sales_GST writes only the bills of a tax book, BOOK_TYPE 'T' (Ac_Tax.cs:92).
        'estimates, outside GST': sum(estimates, taxable),
        'credit notes, less in the Gst Report': noted,
        [NO_TAX_CODE]: sum(noTaxCode(taxBills), taxable),
      },
    },
    'Sales Report = Gst Report, GST (Gstr 1 print)': {
      left: sum(a.sales, figure('taxAmt')),
      right: printedTax,
      named: {
        'GST of estimates': sum(estimates, figure('taxAmt')),
        'GST of credit notes': sum(credited, figure('taxAmt')),
        'half paisa printed up in both CGST and SGST':
          localHalves(credited) - localHalves(taxBills) || 0,
      },
    },
    'Sales Report = Gst Report, B2B': {
      left: sum(b2b, taxable),
      right: sum(a.outward.B2B, figure('taxableValue')),
      // The grid shows a bill's taxable value in whole rupees (RP_GST.cs, `whole` in gstReportSections.ts).
      named: {
        'taxable value shown in whole rupees': sum(
          b2b,
          (row) => taxable(row) - wholeRupees(taxable(row)),
        ),
      },
    },
    'Sales Report = Gst Report, B2CL': {
      left: sum(b2c.filter(large), taxable),
      right: sum(a.outward.B2CL, figure('taxableValue')),
      // B2CL shows NET_AMT, before the discount; B2CS shows it after (RP_GST.cs:2679-2683).
      named: { 'discount, not taken off in B2CL': -sum(b2c.filter(large), figure('discAmt')) },
    },
    'Sales Report = Gst Report, B2CS': {
      left: sum(
        b2c.filter((row) => !large(row)),
        taxable,
      ),
      right: sum(a.outward.B2CS, figure('taxableValue')),
      named: {
        [NO_TAX_CODE]: sum(noTaxCode(b2c.filter((row) => !large(row))), taxable),
      },
    },
    'Sales Return Report = Gst Report, credit notes': {
      left: returned,
      right: sum([...notes('CDNR'), ...notes('CDNUR')], figure('taxableValue')),
      named: { 'returns in the Sales Return book, outside GST': returned - noted },
    },
    'Sales Return Report = ledger, return totals': {
      left: sum(a.returns, figure('vchAmt')),
      right: debits(a.ledger, [...SALES_ACCOUNTS, OUTPUT_TAX], (row) => returnBooks.has(row.book)),
      // Every leg of SaleReturn_Ledr is a pair, so these vouchers do balance (Ac_Ledr.cs:1322-1383); only the total that
      // is printed is a whole rupee (salesReturn.ts, 1B). So it is worked out from each return's net amount and GST.
      named: {
        'total printed in whole rupees (1B)': sum(a.returns, (row) => {
          const units = paisa(row.itmAmt) + paisa(row.taxAmt);
          return wholeRupees(units) - units;
        }),
      },
    },
    'Sales Report = Gst Report, HSN summary': {
      left: sum(a.sales, taxable),
      right: sum(a.outward.HSN, figure('taxableValue')),
      named: {
        'estimates, outside GST': sum(estimates, taxable),
        'credit notes, less in HSN': noted,
      },
    },
    'Sales Report = Gst Report, GST in the HSN summary': {
      left: sum(a.sales, figure('taxAmt')),
      // Total Value is the taxable value with its GST; the CGST and SGST columns are halves of a whole group.
      right: sum(a.outward.HSN, (row) => paisa(row.totalValue) - paisa(row.taxableValue)),
      // B433 (decided by the Mac, 1 Jan 2027): a credit note's GST comes off with its goods. The desktop reads
      // RTN_IT_TAX_AMT (RP_GST.cs:2664), which its Sales Return never writes, and leaves that GST in.
      named: {
        'GST of estimates': sum(estimates, figure('taxAmt')),
        'GST of credit notes': sum(credited, figure('taxAmt')),
      },
    },
  };
}

/** Purchase Report = purchases in the ledger = Gst Report. A return prints positive in this report (PurcReport.rpt). */
export function purchaseFigures(a) {
  const taxable = (row) => paisa(row.itmAmt) - paisa(row.discAmt);
  const bills = a.purchases.filter(outsideBooks(PURCHASE_RETURNS));
  const returns = a.purchases.filter(inBooks(PURCHASE_RETURNS));
  const urd = bills.filter(inBooks(URD));
  const taxBills = bills.filter(outsideBooks(URD));
  const estimates = a.register.filter(inBooks(ESTIMATES));
  const book = new Set(bills.map((row) => row.book));
  const billed = (row) => book.has(row.book);
  const ours = new Set(a.purchases.filter((row) => MIX_NAMES.test(row.acName)).map(where));
  const lost = unposted(a.ledger, ours);
  const lostIn = (rows) => sum(rows, (row) => lost.get(where(row)) ?? 0);
  const printed = (key) => sum(a.inward.print, (row) => row[key]);
  const localHalves = (rows) => halfUp(rows.filter((row) => !INTER_STATE.test(row.acName)));
  const section = (name) => sum(a.inward[name], figure('taxableValue'));
  const notes = [...a.outward.CDNR, ...a.outward.CDNUR].filter((row) => row.noteType === 'D');
  const discount = credits(a.ledger, [DISCOUNT], billed);
  return {
    'Purchase Report = ledger, net amount': {
      left: sum(a.purchases, figure('itmAmt')),
      right: debits(a.ledger, PURCHASE_ACCOUNTS),
      named: {
        // Purc_Rtn_Ledr credits the same accounts (Ac_Ledr.cs:518-522) while the report prints a return positive.
        'returns, printed positive, less in the ledger': 2 * sum(returns, figure('itmAmt')),
        // The old gold of an estimate is a leg of the bill itself (Ac_Ledr.cs:135-137), no purchase voucher.
        'old gold taken on an estimate (Sales Reg)': -sum(estimates, figure('oldGlAmt')),
      },
    },
    'Purchase Report = ledger, GST': {
      left: sum(a.purchases, figure('taxAmt')),
      right: debits(a.ledger, [INPUT_TAX]),
      named: { 'GST of returns, printed positive': 2 * sum(returns, figure('taxAmt')) },
    },
    'Purchase Report = ledger, discount': {
      left: sum(bills, figure('discAmt')),
      right: discount,
    },
    'Purchase Report = ledger, bill totals': {
      left: sum(bills, figure('vchAmt')),
      right: debits(a.ledger, [...PURCHASE_ACCOUNTS, INPUT_TAX], billed) - discount,
      // The supplier is credited the rounded total, so the paise are on the credit side here.
      named: { [ROUNDING]: -lostIn(bills) || 0 },
    },
    'Purchase Report = ledger, return totals': {
      left: sum(returns, figure('vchAmt')),
      right: credits(a.ledger, [...PURCHASE_ACCOUNTS, INPUT_TAX], (row) =>
        PURCHASE_RETURNS.has(row.book),
      ),
      named: { [ROUNDING]: lostIn(returns) },
    },
    'Purchase Report = Gst Report, taxable value (Gstr 2 print)': {
      left: sum(a.purchases, taxable),
      right: printed('goods'),
      named: {
        // No tax code, so no component row for Purc_GST to join (Ac_Tax.cs:122-126).
        'old gold from unregistered sellers, outside GST': sum(urd, taxable),
        'returns, less in the Gst Report': 2 * sum(returns, taxable),
        // Value Of Goods is NET_AMT, before the discount (gstPrintFigures.ts, B224).
        'discount, not taken off in Gstr 2': -sum(taxBills, figure('discAmt')),
        [NO_TAX_CODE]: sum(noTaxCode(taxBills), figure('itmAmt')),
      },
    },
    'Purchase Report = Gst Report, GST (Gstr 2 print)': {
      left: sum(a.purchases, figure('taxAmt')),
      right: printed('igst') + printed('cgst') + printed('sgst'),
      named: {
        'GST of returns, less in the Gst Report': 2 * sum(returns, figure('taxAmt')),
        'half paisa printed up in both CGST and SGST': localHalves(returns) - localHalves(taxBills),
      },
    },
    'Purchase Report = Gst Report, B2B + B2CL + B2CS (Gstr 2)': {
      left: sum(taxBills, taxable),
      right: section('B2B') + section('B2CL') + section('B2CS'),
      named: {
        'discount, not taken off in Gstr 2': -sum(taxBills, figure('discAmt')),
        [NO_TAX_CODE]: sum(noTaxCode(taxBills), figure('itmAmt')),
      },
    },
    'Purchase returns = Gst Report, debit notes': {
      left: sum(returns, figure('itmAmt')),
      right: sum(notes, figure('taxableValue')),
    },
  };
}

/** GSTR-3B against both reports: every '+' row is an outward supply, a purchase return too (RP_GST.cs:3541). */
export function returnFigures(a) {
  const row = (table, code) => a.gstr3b.find((r) => r.table === table && r.code === code) ?? {};
  const tax = (r) => paisa(r.igstAmount) + paisa(r.cgstAmount) + paisa(r.sgstAmount);
  const taxBills = a.sales.filter(outsideBooks(ESTIMATES));
  const returns = a.purchases.filter(inBooks(PURCHASE_RETURNS));
  const bought = a.purchases.filter((r) => !PURCHASE_RETURNS.has(r.book) && !URD.has(r.book));
  // CGST and SGST are each half of the whole period's tax, rounded: an odd paisa prints half a paisa up in both.
  const away = new Set(a.register.filter((r) => INTER_STATE.test(r.partyName)).map(where));
  const local = (r) => !away.has(where(r)) && !INTER_STATE.test(r.acName ?? '');
  const odd = (bills) => Math.abs(sum(bills.filter(local), figure('taxAmt')) % 2);
  const HALF = 'half paisa of the whole printed up in both CGST and SGST';
  return {
    'Gstr 3B outward = Sales Report, taxable value': {
      left: paisa(row('3.1', '(a)').taxableValue),
      right: sum(taxBills, figure('itmAmt')),
      named: {
        'purchase returns, an outward supply': sum(returns, figure('itmAmt')),
        [NO_TAX_CODE]: -sum(noTaxCode(taxBills), figure('itmAmt')),
      },
    },
    'Gstr 3B outward = Sales Report, GST': {
      left: tax(row('3.1', '(a)')),
      right: sum(taxBills, figure('taxAmt')),
      named: {
        'GST of purchase returns': sum(returns, figure('taxAmt')),
        [HALF]: odd([...taxBills, ...returns]),
      },
      once: odd([...taxBills, ...returns]),
    },
    'Gstr 3B input credit = Purchase Report, GST': {
      left: tax(row('4(A)', '(5)')),
      right: sum(bought, figure('taxAmt')),
      named: { [HALF]: odd(bought) },
      once: odd(bought),
    },
  };
}

/** Order Report = advances in the ledger, and what became of them. */
export function orderFigures(a) {
  const of = (book) => (row) => row.book === book;
  const used = (book) =>
    sum(
      a.used.filter((row) => row.adjBook === book),
      figure('adjAmt'),
    );
  return {
    // Order_Ledr puts an advance on the party and on the account it came in by (Ac_Ledr.cs:28-35).
    'Order Report = ledger, advances': {
      left: sum(a.advances, figure('advAmt')),
      right: debits(a.ledger, MONEY_ACCOUNTS, of('SOR')),
    },
    'Order Report = Sales Report, advances used in bills': {
      left: used('SL'),
      right: sum(a.register, figure('advAmt')),
    },
    // Order_Adj_Ledr 01-04: the money paid back and what was kept (Ac_Ledr.cs:928-936).
    'Order Report = ledger, advances of cancelled orders': {
      left: used('ORC'),
      right: credits(a.ledger, [...MONEY_ACCOUNTS, 'KASAR'], of('ORC')),
    },
  };
}

// ---- Stock ---------------------------------------------------------------------------------------------------------------

const STOCK_COLUMNS = {
  pieces: { unit: 'pcs', places: 0, cell: 'pcs', tag: 'pcs', figure: 'clPcs', weight: 'net' },
  'net weight': { unit: 'g', places: 3, cell: 'nwt', tag: 'netWt', figure: 'clWt', weight: 'net' },
  'gross weight': {
    ...{ unit: 'g', places: 3, cell: 'gwt', tag: 'grossWt', figure: 'clWt', weight: 'gross' },
  },
};

/** The stock reports as of the last day of a period: they are balances from the year's first day. */
async function stockOf(read, start, to) {
  const dates = { fromDate: start, toDate: to };
  const stock = async (stockType, weight) =>
    (await read.json('/reports/stock-report', { dimension: 'item', stockType, weight, ...dates }))
      .rows;
  const both = async (type) => ({
    net: await stock(type, 'net'),
    gross: await stock(type, 'gross'),
  });
  const all = await both('all');
  // The old gold of an estimate stands in no list but the zoom of the Stock Report's Purchase column (Ac_Stock.cs:110).
  const old = [];
  for (const { code, itType } of all.net)
    for (const row of (
      await read.json('/reports/stock-report/movements', {
        ...{ dimension: 'item', key: code, rowType: itType, column: 'purchase' },
        ...{ stockType: 'item', weight: 'net', ...dates },
      })
    ).rows)
      if (ESTIMATES.has(row.coBook)) old.push(row);
  return {
    ...{ all, old, loose: await both('item') },
    tags: (await read.json('/reports/tag-stock', { tab: 'stock', view: 'tag', ...dates })).rows,
  };
}

/** What a period's reports say went in and out of the loose stock of an item (a line with no tag), signed. */
export function looseMovement(a, name, { cell, places }) {
  const add = (lines, sign) =>
    sign *
    sum(
      lines.filter((line) => !line.tagNo && (line.itName ?? line.itemName) === name),
      (line) => exact(line[cell], places),
    );
  const wholesale = (entry) =>
    a.wholesaleLines.filter((row) => row.groupPath[0] === entry).map((row) => row.cells);
  return (
    add(a.purchaseLines.filter(outsideBooks(PURCHASE_RETURNS)), 1) +
    add(a.purchaseLines.filter(inBooks(PURCHASE_RETURNS)), -1) +
    add(a.saleLines, -1) +
    add(a.returnLines, 1) +
    add(wholesale('I'), -1) +
    add(wholesale('R'), 1)
  );
}

/** Stock Report = Tag Stock + the loose goods of the other reports, for each item and column, at the end of a period. */
function stockFigures(stock, moved, { code, name }, column) {
  const { cell, places, tag, figure: key, weight } = column;
  const at = (rows) => exact(rows[weight].find((row) => row.code === code)?.[key], places);
  const old = sum(
    stock.old.filter((row) => row.itCode === code),
    (row) => exact(row[cell], places),
  );
  const loose = sum(moved, (a) => looseMovement(a, name, column));
  const tags = sum(
    stock.tags.filter((row) => row.itCode === code),
    (row) => exact(row[tag], places),
  );
  const named = { 'old gold taken on estimates (zoom of the Purchase column)': old };
  return {
    whole: { left: at(stock.all), right: tags + loose, named },
    loose: { left: at(stock.loose), right: loose, named },
  };
}

// ---- The year's end ------------------------------------------------------------------------------------------------------

const BALANCES = {
  amount: { dr: 'drAmt', cr: 'crAmt', places: 2, unit: '' },
  gold: { dr: 'drGold', cr: 'crGold', places: 3, unit: 'g fine' },
  silver: { dr: 'drSilver', cr: 'crSilver', places: 3, unit: 'g fine' },
};

/**
 * Opens the next year, carries the balances into it (Year Create, Balance TrFr: Ac Balance) and compares each party's
 * balance in this year's Account Ledger with its opening in Party Opening of the next.
 */
async function yearEnd(agreement, { read, send, openYear, start, reported }) {
  const first = Number(start.slice(0, 4)) + 1;
  const toYear = `${first}-${first + 1}`;
  const summary = (query) => read.json('/reports/account-ledger', { view: 'summary', ...query });
  const { rows } = await summary({});
  // Income and expenses are not carried: only the accounts of the main groups 1 and 2 are (BtmSchm.cs:2768-2786).
  const stays = new Set();
  for (const group of await read.json('/lookup/ac-groups', { help: 'Y' }))
    if (!(group.AC_MAIN_GR < '3'))
      for (const row of (await summary({ accountGroup: group.code })).rows) stays.add(row.acCode);
  await send('/years', {
    ...{ coYear: toYear, yearMonth: '04' },
    ...{ opDate: `${first}-04-01`, clDate: `${first + 1}-03-31` },
  });
  await send('/balance-transfer/ac-balance', { toYear });
  const next = await openYear(toYear);
  const year = agreement.periods.at(-1);
  for (const [balanceType, { dr, cr, places, unit }] of Object.entries(BALANCES)) {
    const openings = (await next.json('/ac-opbl', { balanceType })).rows;
    const closing = (row) => exact(row[dr], places) - exact(row[cr], places);
    const opening = (row) => exact(row.dr, places) - exact(row.cr, places);
    const name = `Party balances = openings of ${toYear}, ${balanceType}`;
    const line = (code, units) => `${code} ${shown(units, places)}`;
    agreement.sameEntries(
      ...[name, 'Account Ledger', 'Party Opening', year],
      rows
        .filter((row) => !stays.has(row.acCode) && closing(row))
        .map((row) => line(row.acCode, closing(row))),
      openings.map((row) => line(row.acCode, opening(row))),
    );
    agreement.compare(
      ...[name, 'Account Ledger', 'Party Opening'],
      {
        [year]: {
          left: sum(rows, closing),
          right: sum(openings, opening),
          named: {
            'income and expense accounts, not carried': sum(
              rows.filter((row) => stays.has(row.acCode)),
              closing,
            ),
          },
        },
      },
      { places, unit, periods: [year] },
    );
  }
  // All of the ledger, every party with it: what does not balance is 1B's paise and nothing else.
  agreement.compare(
    ...['Account Ledger, debits less credits of all accounts = 1B', 'Account Ledger'],
    'the bill totals of the Sales and Purchase Reports less their parts',
    {
      [year]: {
        left: sum(rows, (row) => paisa(row.drAmt) - paisa(row.crAmt)),
        right: reported,
      },
    },
    { periods: [year] },
  );
}

/** The paise of 1B as the two reports print them: a bill's total less its net amount, discount, GST and typed round-off. */
export function printedRounding(a) {
  const left = (row) =>
    paisa(row.vchAmt) -
    paisa(row.itmAmt) +
    paisa(row.discAmt) -
    paisa(row.taxAmt) -
    paisa(row.rofAmt);
  const back = inBooks(PURCHASE_RETURNS);
  return sum(a.sales, left) - sum(a.purchases, (row) => (back(row) ? -left(row) : left(row)));
}

// ---- All of it -----------------------------------------------------------------------------------------------------------

/**
 * Compares the reports of the year from `start` to `today` and throws when any two differ. `request` is a signed-in
 * user's (Playwright's APIRequestContext), and `openYear(name)` gives one that has opened another financial year.
 */
export async function reportsAgree({ request, origin, send, openYear, start, today, log }) {
  const read = reader(request, origin);
  const months = monthsOf(start, today);
  const periods = [...months, { name: 'year', from: start, to: today }];
  const agreement = new Agreement(periods.map((p) => p.name));
  const answers = {};
  const figures = {};
  const keep = (name, period, value) => ((figures[name] ??= {})[period] = value);
  for (const period of periods) {
    const a = await answersOf(read, period);
    answers[period.name] = a;
    for (const of of [salesFigures, purchaseFigures, returnFigures, orderFigures])
      for (const [name, value] of Object.entries(of(a))) keep(name, period.name, value);
    for (const ac of MONEY_ACCOUNTS) {
      const entry = (book, row) =>
        `${book}/${row.vchNo} Dr ${shown(paisa(row.drAmt))} Cr ${shown(paisa(row.crAmt))}`;
      const net = (rows) => sum(rows, (row) => paisa(row.drAmt) - paisa(row.crAmt));
      const name = `Cash Bank = ledger, ${ac}`;
      agreement.sameEntries(
        ...[name, 'Cash Bank', 'the ledger', period.name],
        a.cash[ac].map((row) => entry(row.coBook, row)),
        a.ledger[ac].map((row) => entry(row.book, row)),
      );
      keep(name, period.name, { left: net(a.cash[ac]), right: net(a.ledger[ac]) });
    }
  }
  for (const [name, byPeriod] of Object.entries(figures)) {
    const [left, right] = name.split(',')[0].split(' = ');
    agreement.compare(name, left, right, byPeriod);
  }
  await stockAgrees(agreement, { read, start, periods, answers });
  await yearEnd(agreement, {
    ...{ read, send, start, reported: printedRounding(answers.year) },
    openYear: async (year) => reader(await openYear(year), origin),
  });
  agreement.report(log);
  log(
    `${agreement.results.length} comparisons over ${periods.length} periods, ${read.asked()} reports read`,
  );
  if (agreement.mismatches.length)
    throw new Error(
      `the reports differ in ${agreement.mismatches.length} places, listed above as MISMATCH`,
    );
  return agreement;
}

async function stockAgrees(agreement, { read, start, periods, answers }) {
  const figures = {};
  const before = [];
  for (const period of periods) {
    // A month end holds the movements of the months up to it; the year's own answers hold all of them.
    const whole = period === periods.at(-1);
    if (!whole) before.push(answers[period.name]);
    const stock = await stockOf(read, start, period.to);
    for (const item of stock.all.net)
      for (const [title, column] of Object.entries(STOCK_COLUMNS)) {
        const f = stockFigures(stock, whole ? [answers[period.name]] : before, item, column);
        for (const part of ['whole', 'loose'])
          ((figures[`${item.code} ${title}|${part}`] ??= { column }).of ??= {})[period.name] =
            f[part];
      }
  }
  for (const [key, { column, of }] of Object.entries(figures)) {
    const [title, part] = key.split('|');
    const tags = part === 'whole';
    agreement.compare(
      `Stock Report${tags ? ' = Tag Stock + loose goods' : ', loose goods = the other reports'}, ${title}`,
      tags ? 'Stock Report' : 'Stock Report (Item Stock)',
      tags ? 'Tag Stock and the untagged lines of the other reports' : 'their untagged lines',
      of,
      { places: column.places, unit: column.unit, adds: false },
    );
  }
}
