import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diffTenant, snapshotTenant, type TenantDiff } from './support/tenantSnapshot.js';
import {
  expectNothingToRefresh,
  LOGIN,
  openShop,
  type Json,
  type Shop,
} from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import {
  addParties,
  approvalReturnBody,
  approvalReturnEntry,
  bill1,
  bill2,
  bill3,
  creditNoteBody,
  creditNoteEntry,
  dropOldGold,
  enterBill1,
  orderBody,
  orderCancelBody,
  orderCancelEntry,
  purchase1,
  retailDay,
  saleEntry,
  YEAR,
  type Step,
} from './support/wholeDayRetail.js';
import {
  DAY2,
  fineJvBody,
  fineJvEntry,
  stockAdjustBody,
  tagEntryBody,
  wholesaleDay,
  wholesaleGoldBody,
  wholesaleGoldEntry,
  wholesaleSilverBody,
} from './support/wholeDayWholesale.js';

/** Rows added for good, and the columns of the rows that changed. */
function changes(diff: TenantDiff) {
  const out: Record<string, unknown> = {};
  for (const table of new Set([...Object.keys(diff.added), ...Object.keys(diff.removed)])) {
    const added = diff.added[table] ?? [];
    const removed = diff.removed[table] ?? [];
    out[table] =
      added.length === removed.length
        ? added.flatMap((row, i) =>
            Object.keys(row)
              .filter((c) => JSON.stringify(row[c]) !== JSON.stringify(removed[i]![c]))
              .map((c) => `${c}: ${String(removed[i]![c])} -> ${String(row[c])}`),
          )
        : removed.length === 0
          ? 'added'
          : { added: added.length, removed: removed.length };
  }
  return out;
}

/**
 * Day 2: the fine-weight menus, then the corrections a shop makes: vouchers of day 1 edited, deleted and entered again,
 * with the whole state compared after each (support/wholeDayBooks.ts). Day 1 itself is proved by wholeDay1Retail.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const SALE = `coBook=SL&coYear=${YEAR}&lcCode=01`;

(enabled ? describe : describe.skip)('whole day 2: wholesale and corrections', () => {
  let shop: Shop;
  let books: DayBooks;
  let wholesale: Step[] = [];
  beforeAll(async () => {
    shop = await openShop('whole-day-2', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    books = new DayBooks(shop, { from: '2025-04-01', to: DAY2 });
    for (const step of retailDay(shop, books)) await step.run();
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
    wholesale = wholesaleDay(shop, books);
  }, 60_000);
  afterAll(async () => shop?.close());

  const gone = async (voucher: string, url: string, query: string) => {
    const r = await shop.remove(url, query);
    expect(r.status, JSON.stringify(r)).toBe(200);
    books.drop(voucher);
    await books.check(`deleted ${voucher}`);
  };
  /** Saves a voucher and gives the number it got. */
  const save = async (url: string, body: Json) => {
    const r = await shop.ok('POST', url, body);
    return String(r.vchNo ?? r.voucherNo).padStart(5, '0');
  };

  it.each(wholesaleDay(undefined as never, undefined as never).map((s) => s.name))(
    '%s',
    async (name) => {
      await wholesale.find((s) => s.name === name)!.run();
      await books.check(name);
    },
  );

  it('Rate Cut is no Lite menu: the program refuses it and posts nothing', async () => {
    const r = await shop.call('POST', '/rate-cut', {
      coBook: 'RTC',
      vchDate: DAY2,
      acCode: 'WHOL1',
      itType: 'G',
      lines: [],
      fineRate: 7200,
      settleCrFine: 0.5,
    });
    expect([r.status, JSON.parse(r.body).error]).toEqual([403, 'edition-unavailable']);
    await books.check('after the refused rate cut');
  });

  it('refuses what would sell or lose a tag twice, and leaves everything as it was', async () => {
    const refused = async (what: Promise<Json>) => {
      const r = await what;
      expect(r.status, JSON.stringify(r)).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
    };
    // Sold tags, a tag gone to the supplier, a cancelled one.
    await refused(shop.call('POST', '/sales', bill1.body()));
    await refused(shop.call('POST', '/wholesale-sales', wholesaleGoldBody()));
    await refused(
      shop.call('POST', '/stock/tag-cancel', {
        coBook: 'TGC',
        vchDate: DAY2,
        lines: [{ tagNo: 'DAY4' }],
      }),
    );
    // "You Cant Delete This Voucher Because  Tag Use in Sales Transection....", TR_PURC.cs:13440.
    await refused(shop.remove('/purchases/00001', 'coBook=PR'));
    // TR_TAG_OPBL.cs:11187; TR_APR_ISU.cs:6633.
    await refused(shop.remove('/stock/tag-opening/00001', 'coBook=TOP'));
    await refused(shop.remove('/tour/00001', 'coBook=TUR'));
    await books.check('after the refusals');
  });

  it('bill 2 edited: the rate drops to 6500', async () => {
    const view = await shop.ok('GET', `/sales/00002?${SALE}`);
    const lines = [{ ...bill2.body().lines[0], rate: 6500 }];
    await shop.ok('PUT', '/sales/00002', {
      ...bill2.body({ lines }),
      coYear: YEAR,
      lcCode: '01',
      expectedVersion: view.version,
    });
    // 8 x 6500 = 52000, GST 1560; the advance stays used.
    books.set('SL/00002', {
      ...bill2.entry(),
      ...saleEntry('CUST1', { net: 52000, tax: 1560 }, bill2.entry().stock!, { cash: 30000 }),
    });
    await books.check('edited bill 2');
  });

  it('the wholesale bill edited: all the fine left is cut into money', async () => {
    const view = await shop.ok('GET', '/wholesale-sales/1?coBook=WHS');
    await shop.ok('PUT', '/wholesale-sales/1', {
      ...wholesaleGoldBody({ settleCrFine: 2.52 }),
      expectedVersion: view.version,
    });
    // 5.52 - 3 = 2.52 fine x 7200 = 18144.
    const entry = wholesaleGoldEntry();
    entry.legs![0] = ['WHOL1', '00003', 18144];
    entry.legs![1] = ['00003', 'WHOL1', -18144];
    entry.fine![0] = ['WHOL1', '00003', 'G', 2.52];
    books.set('WHS/00001', entry);
    await books.check('edited wholesale bill');
    expect(books.balances().gold.get('WHOL1')).toBe(0.25); // the Fine Jv alone
  });

  it('bill 2 deleted: the advance of the order is open again; entered again it is used again', async () => {
    await gone('SL/00002', '/sales/00002', SALE);
    const no = await save('/sales', bill2.body());
    expect(no).toBe('00004'); // bill 3 is there, so the next number is taken
    books.set(`SL/${no}`, bill2.entry());
    await books.check('bill 2 entered again');
  });

  it('bill 3 deleted: its tag is out on approval again; sold again from the approval', async () => {
    await gone('SL/00003', '/sales/00003', SALE);
    const no = await save('/sales', bill3.body());
    books.set(`SL/${no}`, bill3.entry());
    await books.check('bill 3 entered again');
  });

  it('the wholesale bill and the approval return deleted: the tag is out on approval; both entered again', async () => {
    await gone('WHS/00001', '/wholesale-sales/1', 'coBook=WHS');
    await gone('TRR/00001', '/tour/return/00001', 'coBook=TRR');
    const rtn = await save('/tour/return', approvalReturnBody());
    books.set(`TRR/${rtn}`, approvalReturnEntry());
    await books.check('approval return entered again');
    const wh = await save('/wholesale-sales', wholesaleGoldBody());
    books.set(`WHS/${wh}`, wholesaleGoldEntry());
    await books.check('wholesale bill entered again');
  });

  it('credit note and bill 1 deleted, then both entered again', async () => {
    await gone('346/00001', '/sales-returns/00001', 'coBook=346');
    dropOldGold(books);
    await gone('SL/00001', '/sales/00001', SALE);
    const no = await enterBill1(shop, books);
    await books.check('bill 1 entered again');
    const note = await save('/sales-returns', { ...creditNoteBody(), origVchNo: no });
    const [tag] = await shop.rows(
      `SELECT "VCH_SRNO"::int AS serial FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='346'`,
    );
    expect(tag?.serial).toBeGreaterThan(8); // an id of its own, never one that was used (TR_SALE_RTN.cs:3801)
    books.set(`346/${note}`, creditNoteEntry(tag!.serial));
    await books.check('credit note entered again');
  });

  it('bill 1 keeps its piece while the credit note stays, in delete and in edit', async () => {
    // WEB-CHANGE: Sales has no test for a return of the bill (TR_SALE.cs:16113-16330); the desktop then has the piece twice.
    const voucherOf = (book: string, has: (key: string) => boolean) =>
      [...books.entries.keys()]
        .find((key) => key.includes(` ${book}/`) && has(key))!
        .split('/')[1]!;
    const no = voucherOf('SL', (key) => books.entries.get(key)!.sale?.net === 35500);
    const note = voucherOf('346', () => true);
    const why = `came back on Credit Note ${note} (book 346) of 30/03/2026. Delete that voucher first.`;
    const r = await shop.remove(`/sales/${no}`, SALE);
    expect([r.status, r.message]).toEqual([400, `This bill cannot be deleted: its goods ${why}`]);
    const { version } = await shop.ok('GET', `/sales/${no}?${SALE}`);
    const [line] = bill1.body().lines;
    const edit = (lines: Json[]) =>
      shop.call('PUT', `/sales/${no}?${SALE}`, bill1.body({ lines, expectedVersion: version }));
    const off = await edit([{ itCode: 'ORG', pcs: 1, grossWt: 5.5, netWt: 5, rate: 7100 }]);
    expect([off.status, JSON.parse(off.body).message]).toEqual([
      400,
      `Tag DAY1 cannot be taken off this bill: it ${why}`,
    ]);
    await books.check('after the refusals');
    // With the piece on it the bill can be edited, and without the credit note it can be deleted.
    const kept = await edit([line!]);
    expect(kept.status, kept.body).toBe(200);
    await books.check('bill 1 saved again as it was');
    await gone(`346/${note}`, `/sales-returns/${note}`, 'coBook=346');
    dropOldGold(books);
    await gone(`SL/${no}`, `/sales/${no}`, SALE);
    await enterBill1(shop, books);
    await books.check('bill 1 entered once more');
  });

  it('order cancel deleted: the advance is open again; then cancelled again', async () => {
    await gone('ORC/00001', '/order-cancel/00001', 'coBook=ORC');
    const no = await save('/order-cancel', orderCancelBody());
    books.set(`ORC/${no}`, orderCancelEntry());
    await books.check('order cancelled again');
  });

  it('tag cancel deleted: the tag is back in stock', async () => {
    await gone('TGC/00001', '/stock/tag-cancel/00001', 'coBook=TGC');
  });

  it('purchase return deleted, the purchase edited, deleted and entered again', async () => {
    await gone('PRT/00001', '/purchase-returns/00001', `coBook=PRT&coYear=${YEAR}&lcCode=01`);
    const view = await shop.ok('GET', '/purchases/00001?coBook=PR');
    const [tagged, loose] = purchase1.body().lines;
    const numbered = tagged!.tags!.map((tag, i) => ({
      ...tag,
      tagNo: `ORG10000${i + 1}`,
      vchSrno: i + 1,
    }));
    // WEB-CHANGE: 10 g loose of it went back on the Debit Note. Without the purchase they would be out of stock twice.
    const why =
      'came back on Debit Note 00001 (book 348) of 30/03/2026. Delete that voucher first.';
    const refused = await shop.remove('/purchases/00001', 'coBook=PR');
    expect([refused.status, refused.message]).toEqual([
      400,
      `This purchase cannot be deleted: its goods ${why}`,
    ]);
    const short = await shop.call('PUT', '/purchases/00001', {
      ...purchase1.body(),
      lines: [
        { ...tagged, tags: numbered },
        { ...loose, netWt: 9, grossWt: 9 },
      ],
      expectedVersion: view.version,
    });
    expect([short.status, JSON.parse(short.body).message]).toEqual([
      400,
      `Item ORG cannot go below 10.000 g on this purchase: that weight ${why}`,
    ]);
    await books.check('after the refusals');
    await shop.ok('PUT', '/purchases/00001', {
      ...purchase1.body(),
      lines: [
        { ...tagged, rate: 6100, tags: numbered },
        { ...loose, rate: 6100 },
      ],
      expectedVersion: view.version,
    });
    // 18.4 x 6100 + 2000 = 114240; 46 x 6100 = 280600; net 394840, GST 11845.20, total 406685.20 -> 406685.
    books.set('PR/00001', {
      ...purchase1.entry(),
      legs: [
        ['SUPP1', '00008', -406685],
        ['00008', 'SUPP1', 114240],
        ['00008', 'SUPP1', 280600],
        ['GSTINPUT', 'SUPP1', 11845.2],
        ['SUPP1', 'CASH', 10000],
        ['CASH', 'SUPP1', -10000],
      ],
      paise: 0.2,
      purchase: { net: 394840, tax: 11845.2, total: 406685 },
      gst: ['P', '-', 394840, 11845.2],
    });
    await books.check('purchase edited');
    await gone('348/00001', '/purchase-returns/00001', `coBook=348&coYear=${YEAR}&lcCode=01`);
    await gone('PR/00001', '/purchases/00001', 'coBook=PR');
    const no = await save('/purchases', purchase1.body());
    const tags = await shop.rows(
      `SELECT "TAG_NO" AS tag,"VCH_SRNO"::int AS serial FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_BOOK"='PR' AND "TAG_NO"<>'N' ORDER BY "ISR_NO"`,
    );
    const entry = purchase1.entry();
    entry.stock = entry.stock!.map((move, i) =>
      i === 0
        ? move
        : ([move[0], tags[i - 1]!.tag, tags[i - 1]!.serial, ...move.slice(3)] as typeof move),
    );
    books.set(`PR/${no}`, entry);
    await books.check('purchase entered again');
  });

  it('receipt, payment and contra: amounts changed, then deleted', async () => {
    await shop.ok('PUT', '/receipts/00001', {
      coBook: 'RCT',
      partyAc: 'CUST2',
      amount: 5500,
      mode: 'cash',
      vchDate: DAY2,
    });
    books.set('RCT/00001', {
      legs: [
        ['CASH', 'CUST2', 5500],
        ['CUST2', 'CASH', -5500],
      ],
    });
    await books.check('receipt changed');
    await gone('RCT/00001', '/receipts/00001', 'coBook=RCT');
    await gone('BKR/00001', '/receipts/00001', 'coBook=BKR');
    await gone('PAY/00001', '/payments/00001', 'coBook=PAY');
    await gone('BKP/00001', '/payments/00001', 'coBook=BKP');
    await gone('CON/00001', '/contra/00001', 'coBook=CON');
  });

  it('fine jv changed and deleted; stock adjust and tag entry deleted', async () => {
    const view = await shop.ok('GET', '/fine-jv/00001?coBook=FJV');
    await shop.ok('PUT', '/fine-jv/00001', { ...fineJvBody(0.4), expectedVersion: view.version });
    books.set('FJV/00001', fineJvEntry(0.4));
    await books.check('fine jv changed');
    await gone('FJV/00001', '/fine-jv/00001', 'coBook=FJV');
    await gone('SAJ/00001', '/stock/stock-adjust/00001', 'coBook=SAJ');
    await gone('TGN/00001', '/stock/tag-opening/00001', 'coBook=TGN');
  });

  /** A tag that no voucher has touched since it was made. */
  const DAY4 = { itCode: 'ORG', tagNo: 'DAY4', vchSrno: 6, pcs: 1, grossWt: 8.5, netWt: 8 };
  /** The tag-serial counter runs on (TR_PURC.cs:8757); a number once given is not given again. */
  const COUNTER = { SRNO_MAST: [expect.stringMatching(/^TAG_SRNO: \d+ -> \d+$/)] };
  /** The delete of a sale: the desktop marks every tag of the bill as on approval, also one that never was
   *  (TR_SALE.cs:16142, TR_WH_SALE.cs:13531-13533), and leaves the rest to Data Refresh's Approval Adj. The web marks
   *  it as Approval Adj would: a tag no approval line holds stays off approval (approvalTagFlag.ts; owner decision,
   *  2 Jan 2027). Only the transfer mark is written. */
  const MARK = { BAR_DETL: ['APP_TRFR: null -> N'] };
  const LOG = { DELETE_DATA: 'added', audit_log: 'added' };
  type Row = [
    menu: string,
    url: string,
    body: () => Json | Promise<Json>,
    query: string,
    left?: Record<string, unknown>,
    deleteUrl?: string,
  ];
  const thereAndBack: Row[] = [
    ['Sales, loose', '/sales', () => bill2.body({ orders: [], vchDate: DAY2 }), SALE],
    [
      'Sales, a tag with old gold, card and UPI',
      '/sales',
      () =>
        bill1.body({
          vchDate: DAY2,
          lines: [{ ...DAY4, rate: 6600 }],
          upiRows: [{ acCode: 'BANK', upiId: 'U2', amount: 2000 }],
        }),
      SALE,
      MARK,
    ],
    [
      'Sales Order',
      '/sales-orders?coBook=SOR',
      () => orderBody('CUST1', 'Retail One', 3, 500),
      'coBook=SOR',
    ],
    [
      'Sales Return',
      '/sales-returns',
      () => ({
        coBook: '346',
        acCode: 'CUST1',
        vchDate: DAY2,
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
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
      'coBook=346',
      COUNTER,
    ],
    ['Purchase', '/purchases', () => purchase1.body({ vchDate: DAY2 }), 'coBook=PR', COUNTER],
    [
      'Purchase Return',
      '/purchase-returns',
      () => ({
        coBook: 'PRT',
        acCode: 'SUPP1',
        vchDate: DAY2,
        taxRatePct: 0,
        interState: false,
        lines: [{ ...DAY4, touch: 92, rate: 6000 }],
      }),
      `coBook=PRT&coYear=${YEAR}&lcCode=01`,
    ],
    [
      'Tag Opening',
      '/stock/tag-opening',
      () => ({
        coBook: 'TOP',
        vchDate: DAY2,
        lines: [{ tagNo: 'NEW1', itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, touch: 92 }],
      }),
      'coBook=TOP',
      COUNTER,
    ],
    ['Only Tag Entry', '/stock/tag-opening', () => tagEntryBody('GEN2'), 'coBook=TGN', COUNTER],
    [
      'Approval Isu',
      '/tour/issue',
      () => ({
        coBook: 'TUR',
        vchDate: DAY2,
        partyAc: 'CUST1',
        empCode: '001',
        lines: [{ ...DAY4, touch: 92 }],
      }),
      'coBook=TUR',
      // The issue marks DAY4 out on approval and its delete clears the mark (TR_APR_ISU.cs:6673): nothing is left.
      {},
      '/tour',
    ],
    [
      'Tag Cancel',
      '/stock/tag-cancel',
      () => ({ coBook: 'TGC', vchDate: DAY2, lines: [{ tagNo: 'DAY4' }] }),
      'coBook=TGC',
    ],
    ['Stock Adjust', '/stock/stock-adjust', stockAdjustBody, 'coBook=SAJ'],
    ['Wh Sales, silver', '/wholesale-sales', wholesaleSilverBody, 'coBook=WHS'],
    [
      'Wh Sales, a tag',
      '/wholesale-sales',
      () => wholesaleGoldBody({ lines: [{ tagNo: 'DAY4' }] }),
      'coBook=WHS',
      // The delete leaves DAY4 off approval: no approval line holds it (approvalTagFlag.ts).
      {},
    ],
    ['Fine Jv', '/fine-jv', () => fineJvBody(), 'coBook=FJV'],
    [
      'Cash Received',
      '/receipts',
      () => ({
        coBook: 'RCT',
        partyAc: 'CUST1',
        amount: 100,
        kasar: 5,
        mode: 'cash',
        vchDate: DAY2,
      }),
      'coBook=RCT',
    ],
    [
      'Bank Payment',
      '/payments',
      () => ({
        coBook: 'BKP',
        partyAc: 'SUPP1',
        amount: 100,
        mode: 'bank',
        bankAc: 'BANK',
        chqNo: '9',
        vchDate: DAY2,
      }),
      'coBook=BKP',
    ],
    [
      'Contra',
      '/contra',
      () => ({
        coBook: 'CON',
        vchDate: DAY2,
        lines: [
          { crdr: 'CR', acCode: 'CASH', amount: 100 },
          { crdr: 'DR', acCode: 'BANK', amount: 100 },
        ],
      }),
      'coBook=CON',
    ],
  ];
  it.each(thereAndBack)('%s entered and deleted leaves every table as it was', async (...row) => {
    const [, url, body, query, left = {}, deleteUrl] = row;
    const before = await snapshotTenant(shop.owner, shop.tenantId);
    const no = await save(url, await body());
    const r = await shop.remove(`${deleteUrl ?? url.split('?')[0]}/${no}`, query);
    expect(r.status, JSON.stringify(r)).toBe(200);
    const diff = diffTenant(before, await snapshotTenant(shop.owner, shop.tenantId));
    expect(changes(diff)).toEqual({ ...LOG, ...left });
  });

  it('at the end of the day nothing of Data Refresh finds anything to put right', async () => {
    await expectNothingToRefresh(shop, [YEAR]);
  }, 300_000);

  /**
   * Rows the old writers saved before 2 Jan 2027: a Wh Sales narration and an Order Cancel description with no remark row,
   * and a returned tag with no serial record. The owner's practice app gets the server command once at its next update;
   * its apply puts them right, and the check is clean afterwards (no migration).
   */
  it('rows saved by the old writers are put right once by the server command', async () => {
    // The old Wh Sales and Order Cancel wrote no remark rows, and the old Sales Return no serial record of the tag it
    // took back: a Wh Sales bill with a narration is saved and its remark row taken away, as the old writer left it, and
    // so are the returned tags' serial records.
    const wh = await shop.ok('POST', '/wholesale-sales', {
      ...wholesaleSilverBody(),
      vchDesc: 'SAVED BY THE OLD WRITER',
    });
    const whNo = String(wh.vchNo ?? wh.voucherNo).padStart(5, '0');
    expect(
      await shop.exec(
        `DELETE FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND btrim("VCH_NO")=$2`,
        whNo,
      ),
    ).toBe(1);
    await shop.exec(
      `DELETE FROM "SRNO_MAST" s WHERE tenant_id=$1 AND btrim(coalesce(s."TAG_NO",''))<>'' AND EXISTS (
         SELECT 1 FROM "BAR_DETL" b WHERE b.tenant_id=s.tenant_id AND b."CO_BOOK"='346' AND b."TAG_NO"=s."TAG_NO")`,
    );
    const found = (await shop.command(['check'])).json.findings.map((f: Json) => f.id).sort();
    expect(found).toEqual(expect.arrayContaining(['data-refresh-remarks']));
    for (const area of found.filter((id: string) => !id.startsWith('stock:')))
      await shop.command([
        'apply',
        '--area',
        area,
        '--user',
        LOGIN,
        '--reason',
        'rows saved before 2 Jan 2027',
      ]);
    const after = await shop.command(['check']);
    expect([after.code, after.json.findings]).toEqual([0, []]);
    await expectNothingToRefresh(shop, [YEAR]);
  }, 300_000);
});
