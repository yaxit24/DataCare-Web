import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectNothingToRefresh, openShop, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  orderBody,
  orderEntry,
  retailDay,
  saleEntry,
  YEAR,
} from './support/wholeDayRetail.js';
import {
  DAY2,
  tagEntryBody,
  wholesaleDay,
  wholesaleGoldBody,
} from './support/wholeDayWholesale.js';

/**
 * Day 3: the year changes. Year Create, every button of Balance TrFr, then the first vouchers of the new year on what the
 * old one left open: an order's advance, two tags on approval, tags in stock, a party's fine and an old bill returned.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const NEXT = '2026-2027';
const DAY3 = '2026-04-01';
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };
const BUTTONS = [
  'ac-balance',
  'item-stock',
  'tag-stock',
  'sales-order',
  'approval',
  'bill-os',
  'bill-orna-isu',
  'item-lot',
];
/** Balance TrFr carries the accounts of main groups below 3 (BtmSchm.cs:2724-2812); the rest start at zero. */
const TRADING = new Set(['00003', '00008', 'KASAR', 'OLDGOLD', 'SLVSALE']);

(enabled ? describe : describe.skip)('whole day 3: the new year', () => {
  let shop: Shop;
  let books: DayBooks;
  beforeAll(async () => {
    shop = await openShop('whole-day-3', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    books = new DayBooks(shop, { from: '2025-04-01', to: DAY2 });
    for (const step of retailDay(shop, books)) await step.run();
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    for (const step of wholesaleDay(shop, books)) await step.run();
  }, 60_000);
  afterAll(async () => shop?.close());

  const save = async (
    url: string,
    body: Json,
    key: string,
    entry: Parameters<DayBooks['set']>[1],
  ) => {
    const r = await shop.ok('POST', url, body);
    expect(String(r.vchNo ?? r.voucherNo).padStart(5, '0')).toBe(key.split('/')[1]);
    books.set(key, entry);
    await books.check(key);
  };

  it('the last evening: two orders with an advance and two tags out on approval stay open', async () => {
    await save(
      '/sales-orders?coBook=SOR',
      orderBody('CUST1', 'Retail One', 3, 4000),
      'SOR/00003',
      orderEntry('SOR/00003', 'CUST1', 4000),
    );
    await save(
      '/sales-orders?coBook=SOR',
      orderBody('CUST2', 'Retail Two', 2, 1000),
      'SOR/00004',
      orderEntry('SOR/00004', 'CUST2', 1000),
    );
    await save(
      '/tour/issue',
      {
        coBook: 'TUR',
        vchDate: DAY2,
        partyAc: 'CUST1',
        empCode: '001',
        lines: [
          { itCode: 'ORG', tagNo: 'DAY1', vchSrno: 7, pcs: 1, grossWt: 5.5, netWt: 5, touch: 92 },
          { itCode: 'ORG', tagNo: 'GEN1', vchSrno: 8, pcs: 1, grossWt: 5, netWt: 5, touch: 92 },
        ],
      },
      'TUR/00002',
      {
        stock: [
          ['ORG', 'DAY1', 7, '-', 1, 5.5, 5, 4.6, 'O'],
          ['ORG', 'GEN1', 8, '-', 1, 5, 5, 4.6, 'O'],
        ],
        approvalOut: ['DAY1', 'GEN1'],
      },
    );
  });

  it('Year Create, then every Balance TrFr button: the new year opens with what the old one closed with', async () => {
    await shop.ok('POST', '/years', {
      coYear: NEXT,
      opDate: DAY3,
      clDate: '2027-03-31',
      yearMonth: '04',
    });
    await books.check('the old year after Year Create');
    for (const button of BUTTONS)
      await shop.ok('POST', `/balance-transfer/${button}`, { toYear: NEXT });
    const opening = books.carry((ac) => !TRADING.has(ac));
    shop.setClock('2026-04-01T06:00:00Z');
    await shop.openYear(NEXT);
    books.from = DAY3;
    books.to = DAY3;
    books.set('000/00000', opening);
    await books.check('the new year');
  });

  it('Balance TrFr a second time changes nothing', async () => {
    await shop.openYear(YEAR);
    for (const button of BUTTONS)
      await shop.ok('POST', `/balance-transfer/${button}`, { toYear: NEXT });
    await shop.openYear(NEXT);
    await books.check('after the second transfer');
  });

  const orderSale = () => ({
    coBook: 'SL',
    acCode: 'CUST1',
    vchDate: DAY3,
    ...TAX,
    lines: [{ itCode: 'ORG', pcs: 1, grossWt: 3, netWt: 3, rate: 6700 }],
    orders: [{ ordNo: '00003', ordBook: 'SOR', ordYear: YEAR, amount: 4000 }],
  });
  /** 3 g x 6700 = 20100, GST 603. */
  const orderSaleEntry = () => ({
    ...saleEntry('CUST1', { net: 20100, tax: 603 }, [['ORG', 'N', 0, '-', 1, 3, 3, 3, 'S']]),
    advance: [[`${YEAR} SOR/00003`, -4000]] as [string, number][],
  });

  it('a sale uses the advance of the carried order', async () => {
    await save('/sales', orderSale(), 'SL/00001', orderSaleEntry());
  });

  it('a tag comes back from the approval of the old year', async () => {
    await save(
      '/tour/return',
      {
        coBook: 'TRR',
        origBook: 'TUR',
        origYear: YEAR,
        origVchNo: '00002',
        vchDate: DAY3,
        partyAc: 'CUST1',
        empCode: '001',
        lines: [{ origSrNo: 1, itCode: 'ORG', tagNo: 'DAY1', vchSrno: 7 }],
      },
      'TRR/00001',
      { stock: [['ORG', 'DAY1', 7, '+', 1, 5.5, 5, 4.6, 'I']], approvalBack: ['DAY1'] },
    );
  });

  it('the other tag is billed from the old approval', async () => {
    // 5 g x 6700 = 33500, GST 1005.
    await save(
      '/sales',
      {
        coBook: 'SL',
        acCode: 'CUST1',
        vchDate: DAY3,
        ...TAX,
        issueNo: '00002',
        issueYear: YEAR,
        issueBook: 'TUR',
        lines: [
          {
            itCode: 'ORG',
            tagNo: 'GEN1',
            vchSrno: 8,
            pcs: 1,
            grossWt: 5,
            netWt: 5,
            rate: 6700,
            isuNo: '00002',
            isuYrcd: YEAR,
            isuDbcd: 'TUR',
            isuSrno: 2,
          },
        ],
      },
      'SL/00002',
      {
        ...saleEntry('CUST1', { net: 33500, tax: 1005 }, [
          ['ORG', 'GEN1', 8, '-', 1, 5, 5, 5, 'S'],
          ['ORG', 'GEN1', 8, '+', 1, 5, 5, 5, 'I'],
        ]),
        approvalBack: ['GEN1'],
      },
    );
  });

  it('a carried tag is sold for cash', async () => {
    // 10 g x 6700 = 67000, GST 2010.
    await save(
      '/sales',
      {
        coBook: 'SL',
        acCode: 'CUST2',
        vchDate: DAY3,
        ...TAX,
        cashAmt: 69010,
        lines: [
          {
            itCode: 'ORG',
            tagNo: 'ORG100001',
            vchSrno: 1,
            pcs: 1,
            grossWt: 10.5,
            netWt: 10,
            rate: 6700,
          },
        ],
      },
      'SL/00003',
      saleEntry(
        'CUST2',
        { net: 67000, tax: 2010 },
        [['ORG', 'ORG100001', 1, '-', 1, 10.5, 10, 10, 'S']],
        { cash: 69010 },
      ),
    );
  });

  it('the other carried order is cancelled and paid back', async () => {
    await save(
      '/order-cancel',
      {
        coBook: 'ORC',
        vchDate: DAY3,
        rows: [
          {
            ordNo: '00004',
            ordBook: 'SOR',
            ordYear: YEAR,
            adjAmt: 1000,
            kasarAmt: 0,
            paidAmt: 1000,
            paidAc: 'CASH',
          },
        ],
      },
      'ORC/00001',
      {
        legs: [
          ['CUST2', 'CASH', 1000],
          ['CASH', 'CUST2', -1000],
        ],
        advance: [[`${YEAR} SOR/00004`, -1000]],
      },
    );
  });

  it('a piece of an old-year bill comes back on a Credit Note', async () => {
    await save(
      '/sales-returns',
      {
        coBook: '346',
        acCode: 'CUST2',
        vchDate: DAY3,
        origVchNo: '00003',
        origBook: 'SL',
        origYear: YEAR,
        ...TAX,
        lines: [
          {
            itCode: 'ORG',
            tagNo: 'DAY3',
            vchSrno: 5,
            oldSrNo: 1,
            pcs: 1,
            grossWt: 7.5,
            netWt: 7,
            touch: 92,
            fineWt: 6.44,
            rate: 6600,
          },
        ],
      },
      '346/00001',
      {
        legs: [
          ['00003', 'CUST2', 46200],
          ['CUST2', '00003', -46200],
          ['GST', 'CUST2', 1386],
          ['CUST2', 'GST', -1386],
        ],
        stock: [['ORG', 'DAY3', 9, '+', 1, 7.5, 7, 6.44, 'I']],
        saleReturn: { net: 46200, tax: 1386, total: 47586 },
        gst: ['S', '-', 46200, 1386],
      },
    );
  });

  it('the wholesaler brings the gold he owed: his fine is settled', async () => {
    // Carried: 1.52 less the Fine Jv of 0.25 = 1.27 owed.
    await save(
      '/wholesale-sales',
      {
        coBook: 'WHS',
        vchDate: DAY3,
        acCode: 'WHOL1',
        itType: 'G',
        lines: [],
        receivedLines: [{ itCode: '999', grossWt: 1.27, netWt: 1.27, touch: 100 }],
      },
      'WHS/00001',
      {
        fine: [['WHOL1', '00008', 'G', 1.27]],
        stock: [['999', 'N', 0, '+', 0, 1.27, 1.27, 1.27, 'P']],
      },
    );
    expect(books.balances().gold.get('WHOL1')).toBe(0);
  });

  it('the sale on the carried order deleted: its advance is open again, and used by the bill entered again', async () => {
    const r = await shop.remove('/sales/00001', `coBook=SL&coYear=${NEXT}&lcCode=01`);
    expect(r.status, JSON.stringify(r)).toBe(200);
    books.drop('SL/00001');
    await books.check('deleted');
    await save('/sales', orderSale(), 'SL/00004', orderSaleEntry());
  });

  const openOldYear = async () => {
    await shop.openYear(YEAR);
    books.from = '2025-04-01';
    books.to = DAY2;
  };

  /**
   * The balance bar of the voucher screens: MsAcBal reads the open year's database (DC_Main.cs:1463 CO_YEAR = MCo_year), for
   * a new voucher up to its date and for the pickers without a date the whole year.
   */
  const barShowsTheYear = async () => {
    const { money } = books.balances();
    for (const ac of ['CUST1', 'CUST2', 'SUPP1', 'CASH']) {
      const owed = money.get(ac) ?? 0;
      const bar = await shop.ok('GET', `/party/${ac}/balance`);
      expect((bar.sign === 'Dr' ? 1 : -1) * bar.amount, `${ac} ${shop.year}`).toBeCloseTo(owed, 2);
      const voucher = await shop.ok('GET', `/party/${ac}/balance?asOf=${books.to} 23:59:59`);
      expect(voucher.amount, `${ac} ${shop.year} on a voucher`).toBeCloseTo(-owed, 2);
    }
  };

  it('the balance bar of the new year counts what was carried once', async () => {
    await barShowsTheYear();
  });

  it('the old year still reads as it closed', async () => {
    await openOldYear();
    await books.check('the old year afterwards');
    await barShowsTheYear();
  });

  // DAY-001. The desktop's account list sums the legs of the open year's own database (RP_LEDR.cs:6416-6426;
  // MS_YEAR.cs:1403-1406), so a closed year opened later still shows its closing balances and balances to zero.
  it('DAY-001: the account list of a closed year keeps its closing balances', async () => {
    const { actual, expected } = await books.trialBalance();
    expect(actual).toEqual(expected);
    expect(actual.total).toBe(0);
  });

  it('an old bill whose piece came back in the new year is not deleted', async () => {
    const r = await shop.remove('/sales/00003', `coBook=SL&coYear=${YEAR}&lcCode=01`);
    expect([r.status, r.message]).toEqual([
      400,
      'This bill cannot be deleted: its goods came back on Credit Note 00001 (book 346) of 01/04/2026. Delete that voucher first.',
    ]);
    await books.check('after the refusal');
  });

  it('a receipt of the old year deleted: the new year follows with the next Balance TrFr', async () => {
    const r = await shop.remove('/receipts/00001', 'coBook=BKR');
    expect(r.status, JSON.stringify(r)).toBe(200);
    books.drop('BKR/00001');
    await books.check('the old year without the receipt');
    for (const button of BUTTONS)
      await shop.ok('POST', `/balance-transfer/${button}`, { toYear: NEXT });
    const opening = books.carry((ac) => !TRADING.has(ac));
    await shop.openYear(NEXT);
    books.from = DAY3;
    books.to = DAY3;
    books.set('000/00000', opening);
    await books.check('the new year after the transfer');
  });

  it('at the end of the day nothing of Data Refresh finds anything to put right', async () => {
    await expectNothingToRefresh(shop, [YEAR, NEXT]);
  }, 300_000);

  /**
   * A tag out on approval in the old year, still open when Balance TrFr carried it, closed in the new year, then sold from
   * stock and that bill deleted: the delete marks the tag out on approval only while an open approval line holds it
   * (shared/approvalTagFlag.ts), and that looks at no year. The web copies no approval line into the new year; the close
   * marks the old year's own line (ISU_REC 'Y'), so nothing holds the tag and it stays sellable. Closed by an Approval
   * Return (DAY1), by a Sales bill from the approval (GEN1, brought back by a Credit Note), and by a Wh Sales bill (GEN9).
   */
  it('a tag of an old-year approval closed in the new year stays sellable after a deleted bill', async () => {
    const SALE = `coBook=SL&coYear=${NEXT}&lcCode=01`;
    const state = async (tag: string) =>
      (
        await shop.rows<{ id: number; apr: string | null; balance: number }>(
          `SELECT b."VCH_SRNO"::int id, b."APR_ISU" apr,
                  (SELECT coalesce(sum(CASE WHEN m."ITM_SIGN"='+' THEN 1 ELSE -1 END),0)::int FROM "MAIN_STOCK" m
                    WHERE m.tenant_id=b.tenant_id AND m."TAG_NO"=b."TAG_NO" AND m."VCH_SRNO"=b."VCH_SRNO") balance
             FROM "BAR_DETL" b WHERE b.tenant_id=$1 AND b."TAG_NO"=$2 ORDER BY b.row_id DESC LIMIT 1`,
          tag,
        )
      )[0]!;
    const issueLine = async (vchNo: string, tag: string) =>
      (
        await shop.rows<{ rec: string }>(
          `SELECT "ISU_REC" rec FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_YEAR"='${YEAR}' AND "CO_BOOK"='TUR'
              AND "VCH_NO"=$2 AND "TAG_NO"=$3`,
          vchNo,
          tag,
        )
      )[0]?.rec;
    /** Sold from stock on a bill, the bill deleted: the tag is in stock, not out on approval, and can be sold again. */
    const sellAndDelete = async (tag: string) => {
      const { id, balance } = await state(tag);
      expect(balance, `${tag} is in stock`).toBe(1);
      const line = {
        itCode: 'ORG',
        tagNo: tag,
        vchSrno: id,
        pcs: 1,
        grossWt: 5,
        netWt: 5,
        rate: 6700,
      };
      const bill = { coBook: 'SL', acCode: 'CUST2', vchDate: DAY3, ...TAX, lines: [line] };
      const no = String((await shop.ok('POST', '/sales', bill)).vchNo).padStart(5, '0');
      expect((await state(tag)).balance).toBe(0);
      expect((await shop.remove(`/sales/${no}`, SALE)).status).toBe(200);
      const after = await state(tag);
      expect({ tag, apr: after.apr === 'Y' ? 'Y' : 'not Y', balance: after.balance }).toEqual({
        tag,
        apr: 'not Y',
        balance: 1,
      });
      // Sellable again: the sale saves, and its delete gives the tag back once more.
      const again = String((await shop.ok('POST', '/sales', bill)).vchNo).padStart(5, '0');
      expect((await shop.remove(`/sales/${again}`, SALE)).status).toBe(200);
    };

    // An Approval Return in the new year closed the old year's line of DAY1 (above).
    expect(await issueLine('00002', 'DAY1')).toBe('Y');
    await sellAndDelete('DAY1');

    // A Sales bill in the new year billed GEN1 from the old approval (above); a Credit Note brings it back.
    expect(await issueLine('00002', 'GEN1')).toBe('Y');
    await shop.ok('POST', '/sales-returns', {
      coBook: '346',
      acCode: 'CUST1',
      vchDate: DAY3,
      origVchNo: '00002',
      origBook: 'SL',
      origYear: NEXT,
      ...TAX,
      lines: [
        {
          itCode: 'ORG',
          tagNo: 'GEN1',
          vchSrno: 8,
          oldSrNo: 1,
          pcs: 1,
          grossWt: 5,
          netWt: 5,
          touch: 92,
          fineWt: 4.6,
          rate: 6700,
        },
      ],
    });
    await sellAndDelete('GEN1');

    // A Wh Sales bill: a tag issued on approval in the old year after Year Create, billed from it in the new year.
    await shop.openYear(YEAR);
    await shop.ok('POST', '/stock/tag-opening', tagEntryBody('GEN9'));
    const gen9 = (await state('GEN9')).id;
    const issue = await shop.ok('POST', '/tour/issue', {
      coBook: 'TUR',
      vchDate: DAY2,
      partyAc: 'WHOL1',
      empCode: '001',
      lines: [
        { itCode: 'ORG', tagNo: 'GEN9', vchSrno: gen9, pcs: 1, grossWt: 5, netWt: 5, touch: 92 },
      ],
    });
    const issueNo = String(issue.vchNo ?? issue.voucherNo).padStart(5, '0');
    await shop.openYear(NEXT);
    expect((await state('GEN9')).apr).toBe('Y');
    const wh = await shop.ok(
      'POST',
      '/wholesale-sales',
      wholesaleGoldBody({
        vchDate: DAY3,
        lines: [
          {
            tagNo: 'GEN9',
            vchSrno: gen9,
            isuRef: { yrcd: YEAR, dbcd: 'TUR', no: issueNo, srno: 1 },
          },
        ],
      }),
    );
    expect(await issueLine(issueNo, 'GEN9')).toBe('Y');
    expect((await state('GEN9')).apr).not.toBe('Y');
    // Lite has no Wh Sales Return, so the tag does not come back to stock from this bill; deleting the bill opens the
    // approval line again, and the tag is out on approval again, as it was.
    const whNo = String(wh.vchNo ?? wh.voucherNo).padStart(5, '0');
    expect(
      (await shop.remove(`/wholesale-sales/${whNo}`, `coBook=WHS&coYear=${NEXT}&lcCode=01`)).status,
    ).toBe(200);
    expect(await issueLine(issueNo, 'GEN9')).toBe('N');
    expect((await state('GEN9')).apr).toBe('Y');
    // The Approval Return of that line closes it; the tag is sold from stock and the bill deleted: it stays sellable.
    await shop.ok('POST', '/tour/return', {
      coBook: 'TRR',
      origBook: 'TUR',
      origYear: YEAR,
      origVchNo: issueNo,
      vchDate: DAY3,
      partyAc: 'WHOL1',
      empCode: '001',
      lines: [{ origSrNo: 1, itCode: 'ORG', tagNo: 'GEN9', vchSrno: gen9 }],
    });
    await sellAndDelete('GEN9');

    await expectNothingToRefresh(shop, [YEAR, NEXT]);
  }, 300_000);
});
