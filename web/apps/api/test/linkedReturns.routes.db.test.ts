import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openShop, type Json, type Shop } from './support/wholeDay.js';

/**
 * Linked returns (modules/shared/linkedReturns.ts): what the whole days do not reach. A sale of loose goods and a sale to a
 * wholesaler whose goods came back, and an approval that was returned (which the desktop itself refuses).
 * The desktop looks for no return on a sale (TR_SALE.cs:16113-16330, TR_WH_SALE.cs:13508-13600) and overstates the stock.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const YEAR = '2025-2026';
const DAY = '2026-03-30';
const AT = `coYear=${YEAR}&lcCode=01`;

(enabled ? describe : describe.skip)('linked returns', () => {
  let shop: Shop;
  beforeAll(async () => {
    // Wholesale Return is a menu of the higher editions.
    shop = await openShop('linked-returns', `${DAY}T06:00:00Z`, 'E');
    await shop.openYear(YEAR);
    await shop.exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','CUST1','Retail One','L','20'),($1,'01','01','WHOL1','Wholesaler','L','20')`,
    );
    await shop.exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT",
         "CUR_USE","BOOK_TBL_NAME","DATA_TYPE") VALUES ($1,'01','01','WRT','Wh Return','WRT','WH RTN','I','Y','RATE_CUT_DATA','A')`,
    );
    await shop.exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT","DATA_TYPE")
       SELECT $1,'01','01','WRT',s,ac,'WH RTN','I','A' FROM (VALUES (1,'SALES'),(2,'CASH'),(3,'ROUNDOFF')) v(s,ac)`,
    );
    await shop.ok('POST', '/stock/tag-opening', {
      coBook: 'TOP',
      vchDate: DAY,
      lines: ['LNK1', 'LNK2', 'LNK3', 'LNK4'].map((tagNo) => ({
        ...{ tagNo, itCode: 'ORG', pcs: 1, grossWt: 5, netWt: 5, touch: 92 },
      })),
    });
  }, 60_000);
  afterAll(async () => shop?.close());

  const stock = async () =>
    (
      await shop.rows<{ net: number }>(
        `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_NWT" ELSE -"ITM_NWT" END),0)::float8 AS net
           FROM "MAIN_STOCK" WHERE tenant_id=$1`,
      )
    )[0]!.net;
  const no = (r: Json) => String(r.vchNo ?? r.voucherNo).padStart(5, '0');
  const sent = (r: Json) => [r.status, r.message ?? JSON.parse(r.body || '{}').message];

  it('a loose sale: neither deleted nor cut below what came back', async () => {
    const lines = (netWt: number) => [{ itCode: 'ORG', pcs: 1, grossWt: netWt, netWt, rate: 6600 }];
    const sale = { coBook: 'SL', acCode: 'CUST1', vchDate: DAY, taxRatePct: 0, interState: false };
    const bill = no(await shop.ok('POST', '/sales', { ...sale, lines: lines(8) }));
    const note = no(
      await shop.ok('POST', '/sales-returns', {
        ...{ ...sale, coBook: 'SRT', origVchNo: bill, origBook: 'SL', origYear: YEAR },
        lines: [{ ...lines(3)[0], oldSrNo: 1, touch: 92, fineWt: 2.76 }],
      }),
    );
    const before = await stock();
    const why = `came back on Sales Return ${note} (book SRT) of 30/03/2026. Delete that voucher first.`;
    expect(sent(await shop.remove(`/sales/${bill}`, `coBook=SL&${AT}`))).toEqual([
      400,
      `This bill cannot be deleted: its goods ${why}`,
    ]);
    const edit = async (netWt: number) => {
      const { version } = await shop.ok('GET', `/sales/${bill}?coBook=SL&${AT}`);
      return shop.call('PUT', `/sales/${bill}?coBook=SL&${AT}`, {
        ...{ ...sale, lines: lines(netWt), expectedVersion: version },
      });
    };
    expect(sent(await edit(2.9))).toEqual([
      400,
      `Item ORG cannot go below 3.000 g on this bill: that weight ${why}`,
    ]);
    expect(await stock()).toBe(before);
    expect((await edit(3)).status).toBe(200);
    expect(await stock()).toBe(before + 5);
    await shop.ok('GET', `/sales-returns/${note}?coBook=SRT`);
    expect((await shop.remove(`/sales-returns/${note}`, 'coBook=SRT')).status).toBe(200);
    expect((await shop.remove(`/sales/${bill}`, `coBook=SL&${AT}`)).status).toBe(200);
  });

  it('a loose piece sold by N: loose goods to the guard, whatever serial the return gives it', async () => {
    const line = { itCode: 'ORG', tagNo: 'N', pcs: 1, grossWt: 4, netWt: 4 };
    const sale = { coBook: 'SL', acCode: 'CUST1', vchDate: DAY, taxRatePct: 0, interState: false };
    const refund = (origVchNo: string) =>
      shop.ok('POST', '/sales-returns', {
        ...{ ...sale, coBook: 'SRT', origVchNo, origBook: 'SL', origYear: YEAR },
        lines: [{ ...line, itType: 'G', rate: 6600, oldSrNo: 1, touch: 92, fineWt: 3.68 }],
      });
    const pieces = async (): Promise<number[]> =>
      (await shop.ok('GET', '/sales/loose-pieces?itType=G')).map((p: Json) => p.vchSrno);
    // The first bill and its return make the piece; the second bill sells it, and it comes back again.
    await refund(
      no(await shop.ok('POST', '/sales', { ...sale, lines: [{ ...line, rate: 6600 }] })),
    );
    const [serial] = await pieces();
    expect(serial).toBeGreaterThan(0);
    const picked = { ...line, vchSrno: serial, rate: 6600 };
    const bill = no(await shop.ok('POST', '/sales', { ...sale, lines: [picked] }));
    expect(await pieces()).toEqual([]);
    const note = no(await refund(bill));
    const back = await pieces();
    expect(back).toHaveLength(1);
    const before = await stock();

    const why = `came back on Sales Return ${note} (book SRT) of 30/03/2026. Delete that voucher first.`;
    expect(sent(await shop.remove(`/sales/${bill}`, `coBook=SL&${AT}`))).toEqual([
      400,
      `This bill cannot be deleted: its goods ${why}`,
    ]);
    const edit = async (lines: Json[]) => {
      const { version } = await shop.ok('GET', `/sales/${bill}?coBook=SL&${AT}`);
      return shop.call('PUT', `/sales/${bill}?coBook=SL&${AT}`, {
        ...{ ...sale, lines, expectedVersion: version },
      });
    };
    const tooLight = `Item ORG cannot go below 4.000 g on this bill: that weight ${why}`;
    expect(sent(await edit([{ ...picked, grossWt: 3, netWt: 3 }]))).toEqual([400, tooLight]);
    // Another article in its place does not stand for it, not even a tag of the same item.
    const tag = { itCode: 'ORG', tagNo: 'LNK2', pcs: 1, grossWt: 5, netWt: 5, rate: 6600 };
    expect(sent(await edit([tag]))).toEqual([400, tooLight]);
    expect([await stock(), await pieces()]).toEqual([before, back]);
    const kept = await edit([{ ...picked, rate: 6500 }]);
    expect(kept.status, kept.body).toBe(200);
    expect([await stock(), await pieces()]).toEqual([before, back]);
  });

  it('a wholesale sale: the piece that came back stays on it', async () => {
    const body = (tags: string[]) => ({
      ...{ coBook: 'WHS', vchDate: DAY, acCode: 'WHOL1', itType: 'G' },
      lines: tags.map((tagNo) => ({ tagNo })),
    });
    const sale = no(await shop.ok('POST', '/wholesale-sales', body(['LNK1', 'LNK2'])));
    const [tag] = await shop.rows<{ serial: number }>(
      `SELECT "VCH_SRNO"::int AS serial FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='LNK1'`,
    );
    const back = no(
      await shop.ok('POST', '/sales/wholesale-sale-return', {
        ...{ coBook: 'WRT', vchDate: DAY, partyCode: 'WHOL1' },
        lines: [
          {
            ...{ tagNo: 'LNK1', tagVoucherSrNo: tag!.serial },
            ...{ sourceYear: YEAR, sourceBook: 'WHS', sourceVoucherNo: sale },
          },
        ],
      }),
    );
    const before = await stock();
    const why = `came back on Wh Return ${back} (book WRT) of 30/03/2026. Delete that voucher first.`;
    expect(sent(await shop.remove(`/wholesale-sales/${sale}`, `coBook=WHS`))).toEqual([
      400,
      `This sale cannot be deleted: its goods ${why}`,
    ]);
    const edit = async (tags: string[]) => {
      const { version } = await shop.ok('GET', `/wholesale-sales/${sale}?coBook=WHS`);
      return shop.call('PUT', `/wholesale-sales/${sale}`, {
        ...{ ...body(tags), expectedVersion: version },
      });
    };
    expect(sent(await edit(['LNK2']))).toEqual([
      400,
      `Tag LNK1 cannot be taken off this sale: it ${why}`,
    ]);
    expect(await stock()).toBe(before);
    // The tag that did not come back may go off the sale.
    const kept = await edit(['LNK1']);
    expect(kept.status, kept.body).toBe(200);
    expect(await stock()).toBe(before + 5);
  });

  it('an approval that was returned: refused by delete (TR_APR_ISU.cs:6633), by edit and by an emptied save', async () => {
    const line = (tagNo: string, serial: number) => ({
      ...{ itCode: 'ORG', tagNo, vchSrno: serial, pcs: 1, grossWt: 5, netWt: 5, touch: 92 },
    });
    const serials = await shop.rows<{ tag: string; serial: number }>(
      `SELECT "TAG_NO" AS tag,"VCH_SRNO"::int AS serial FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO" IN ('LNK3','LNK4') ORDER BY 1`,
    );
    const lines = serials.map((t) => line(t.tag, t.serial));
    const issue = { coBook: 'TUR', vchDate: DAY, partyAc: 'CUST1', empCode: '001' };
    const out = no(await shop.ok('POST', '/tour/issue', { ...issue, lines }));
    await shop.ok('POST', '/tour/return', {
      ...{ ...issue, coBook: 'TRR', origBook: 'TUR', origYear: YEAR, origVchNo: out },
      lines: [{ ...lines[0], origSrNo: 1 }],
    });
    const before = await stock();
    expect(sent(await shop.remove(`/tour/${out}`, 'coBook=TUR'))).toEqual([
      400,
      'You Cant Delete this Voucher Because This Voucher Is Approval Returne....',
    ]);
    const { version } = await shop.ok('GET', `/tour/${out}?coBook=TUR`);
    for (const kept of [[{ ...lines[1], oldSrNo: 2 }], []]) {
      const r = await shop.call('PUT', `/tour/${out}`, {
        ...{ ...issue, lines: kept, expectedVersion: version },
      });
      expect(sent(r)).toEqual([
        400,
        'approval issue line 1 has already been returned or billed and cannot be removed or retagged',
      ]);
    }
    expect(await stock()).toBe(before);
  });
});
