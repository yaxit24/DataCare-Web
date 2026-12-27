/**
 * WP-53 S8: a shop moved over from the desktop goes on working. The shop is the desktop's own template company, brought in
 * with the move's tools, so every account and book has its desktop number: a voucher must post to the accounts of the book's
 * own slots (test/fixtures/desktop-template/BOOK_DETL.json), never to the names a web-made company has.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openMovedShop, type MovedShop } from './support/movedShop.js';

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const DAY = '2026-06-15';
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };
const party = (AC_CODE: string, AC_NAME: string, AC_GR: string) => ({
  ...{ CO_CODE: '01', LC_CODE: '00', AC_CODE, AC_NAME, AC_GR, AC_GST_TYPE: 'L' },
});
const ornament = (weight: number) => ({
  ...{ itCode: 'ORG', pcs: 1, grossWt: weight, netWt: weight, rate: 6600 },
});
const oldGold = {
  gold: {
    taxRatePct: 0,
    lines: [{ itCode: 'OG', grossWt: 2, netWt: 2, touch: 80, rate: 6000 }],
  },
};

(enabled ? describe : describe.skip)('a shop moved over from the desktop goes on working', () => {
  let shop: MovedShop;
  beforeAll(async () => {
    shop = await openMovedShop('moved-shop', DAY, {
      AC_MAST: [party('C001', 'TEST CUSTOMER', '20'), party('S001', 'TEST SUPPLIER', '05')],
    });
  }, 120_000);
  afterAll(async () => shop?.close());

  /** Account, account against it, and debit minus credit of every leg of one voucher. */
  const legs = async (book: string, vchNo: unknown) =>
    (
      await shop.rows(
        `SELECT "AC_CODE" ac,"LD_CODE" ld,("DR_AMT"-"CR_AMT")::float8 amount FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
        ...[book, String(vchNo).padStart(5, '0')],
      )
    ).map((row) => [row.ac, row.ld, row.amount]);

  it('a purchase posts to 00008 PURCHASE GOLD and 00085 GST', async () => {
    const saved = await shop.ok('POST', '/purchases', {
      ...{ coBook: '035', acCode: 'S001', vchDate: DAY, ...TAX },
      lines: [{ itCode: 'ORG', pcs: 5, grossWt: 50, netWt: 50, touch: 100, rate: 7000 }],
    });
    // 50 g x 7000 = 350000, 3% = 10500.
    expect(sorted(await legs('035', saved.vchNo))).toEqual(
      sorted([
        ['S001', '00008', -360500],
        ['00008', 'S001', 350000],
        ['00085', 'S001', 10500],
      ]),
    );
  });

  it('a sale with cash and card posts to 00003 SALES GOLD, 00085 GST, 00001 CASH and the picked bank', async () => {
    const saved = await shop.ok('POST', '/sales', {
      ...{ coBook: '026', acCode: 'C001', vchDate: DAY, ...TAX, lines: [ornament(10)] },
      ...{ cashAmt: 5000, cardAmt: 3000, cardAc: '00075' },
    });
    expect(sorted(await legs('026', saved.vchNo))).toEqual(
      sorted([
        ['C001', '00003', 67980],
        ['00003', 'C001', -66000],
        ['00085', 'C001', -1980],
        ['C001', '00075', -3000],
        ['00075', 'C001', 3000],
        ['C001', '00001', -5000],
        ['00001', 'C001', 5000],
      ]),
    );
  });

  it('old gold of a named party is bought in book 043 on 00010 PURCHASE OLD GOLD', async () => {
    const saved = await shop.ok('POST', '/sales', {
      ...{ coBook: '026', acCode: 'C001', vchDate: DAY, ...TAX, lines: [ornament(5)] },
      linkedOldPurchase: oldGold,
    });
    // 2 g at 80 = 1.6 g fine x 6000.
    expect(sorted(await legs('043', saved.linkedOldPurchases[0].vchNo))).toEqual(
      sorted([
        ['C001', '00010', -9600],
        ['00010', 'C001', 9600],
      ]),
    );
  });

  it('receipts and payments use 00001 CASH and the book’s bank, and number on their own', async () => {
    const enter = (url: string, coBook: string, partyAc: string, amount: number, mode: string) =>
      shop.ok('POST', url, { coBook, partyAc, amount, mode, vchDate: DAY });
    const cash = await enter('/receipts', '001', 'C001', 2000, 'cash');
    const paid = await enter('/payments', '002', 'S001', 1500, 'cash');
    expect(sorted(await legs('001', cash.vchNo))).toEqual(
      sorted([
        ['00001', 'C001', 2000],
        ['C001', '00001', -2000],
      ]),
    );
    expect(sorted(await legs('002', paid.vchNo))).toEqual(
      sorted([
        ['00001', 'S001', -1500],
        ['S001', '00001', 1500],
      ]),
    );
    const bank = await enter('/receipts', '005', 'C001', 700, 'bank');
    expect(sorted(await legs('005', bank.vchNo))).toEqual(
      sorted([
        ['00075', 'C001', 700],
        ['C001', '00075', -700],
      ]),
    );
  });

  // Order_Ledr 01/02 and Sales_Ledr 21/22 (Ac_Ledr.cs:28-32, :131-133): the advance stands on the order's party. The
  // desktop's order screen opens on 00020 ORDER ADVANCE (TR_SALE_ORD.cs:8447); a bill moves that advance to its party.
  it.each([
    ['a named party', 'C001', []],
    [
      '00020 ORDER ADVANCE',
      '00020',
      [
        ['C001', '00020', -1000],
        ['00020', 'C001', 1000],
      ],
    ],
  ])('an order of %s takes its advance there and the bill uses it', async (_, holder, moved) => {
    const order = await shop.ok('POST', '/sales-orders?coBook=020', {
      ...{ acCode: holder, acName: 'WALK IN', vchDate: DAY, advanceAmount: 1000 },
      lines: [{ ...ornament(5), components: [] }],
    });
    expect(sorted(await legs('020', order.vchNo))).toEqual(
      sorted([
        ['00001', holder, 1000],
        [holder, '00001', -1000],
      ]),
    );
    const bill = await shop.ok('POST', '/sales', {
      ...{ coBook: '026', acCode: 'C001', vchDate: DAY, ...TAX, lines: [ornament(5)] },
      orders: [{ ordNo: String(order.vchNo).padStart(5, '0'), ordBook: '020', amount: 1000 }],
    });
    expect(sorted(await legs('026', bill.vchNo))).toEqual(
      sorted([
        ['C001', '00003', 33990],
        ['00003', 'C001', -33000],
        ['00085', 'C001', -990],
        ...moved,
      ]),
    );
  });

  it('a cash sale on 00045 buys the old gold in the name of 00050 CASH PURCHASE and pays it from cash', async () => {
    const saved = await shop.ok('POST', '/sales', {
      ...{ coBook: '026', acCode: '00045', vchDate: DAY, ...TAX, lines: [ornament(5)] },
      ...{ cashAmt: 33990 - 9600, linkedOldPurchase: oldGold },
    });
    expect(sorted(await legs('026', saved.vchNo))).toEqual(
      sorted([
        ['00045', '00003', 33990],
        ['00003', '00045', -33000],
        ['00085', '00045', -990],
        ['00045', '00001', -33990],
        ['00001', '00045', 33990],
      ]),
    );
    expect(sorted(await legs('043', saved.linkedOldPurchases[0].vchNo))).toEqual(
      sorted([
        ['00050', '00010', -9600],
        ['00010', '00050', 9600],
        ['00050', '00001', 9600],
        ['00001', '00050', -9600],
      ]),
    );
  });

  it('the books balance and only accounts of the shop are used', async () => {
    const wrong = await shop.rows(
      `SELECT a."CO_BOOK" book,a."AC_CODE" ac FROM "AC_DATA" a WHERE a.tenant_id=$1 AND NOT EXISTS
        (SELECT 1 FROM "AC_MAST" m WHERE m.tenant_id=a.tenant_id AND m."AC_CODE"=a."AC_CODE")`,
    );
    expect(wrong).toEqual([]);
    const [sum] = await shop.rows(
      `SELECT sum("DR_AMT"-"CR_AMT")::float8 gap,count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1`,
    );
    expect(sum).toMatchObject({ gap: 0 });
    expect(sum!.n).toBeGreaterThan(20);
  });
});

function sorted(rows: unknown[][]) {
  return rows.map((row) => JSON.stringify(row)).sort();
}
