import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { carryAcBalance } from '../src/modules/ops/balanceTransfer.js';
import { writesVoucher, YEAR_CARRIED_HEADER } from '../src/modules/ops/carriedYear.js';
import { routePolicyFor } from '../src/modules/rbac/routePolicy.js';
import { accountCheck } from '../src/modules/utilities/accountRefresh.js';
import {
  CASHIER,
  DAY,
  YEAR,
  openCashBankFixture,
  type CashBankFixture,
} from './support/cashBankFixture.js';

/**
 * B326: a voucher of a year that was already carried. The new year keeps the carried figures until Balance TrFr runs
 * again (the desktop's new year is a database of its own, BtmSchm.cs:2682-2731), so the reply to each save, change and
 * delete names that year, and Data Refresh > Account in the new year shows the carry as out of date.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'carried-year-notice';
const start = Number(YEAR.slice(0, 4));
const NEXT = `${start + 1}-${start + 2}`;
const HEADER = YEAR_CARRIED_HEADER.toLowerCase();

it('the notice belongs to the routes that save, change or delete a voucher', () => {
  for (const [method, url, said] of [
    ['POST', '/receipts', true],
    ['DELETE', '/receipts/:vchNo', true],
    ['GET', '/receipts/:vchNo', false],
    ['POST', '/balance-transfer/ac-balance', false],
    ['POST', '/masters/:name', false],
  ] as const)
    expect([method, url, writesVoucher(routePolicyFor(method, url))]).toEqual([method, url, said]);
});

(enabled ? describe : describe.skip)('B326: a voucher of a carried year', () => {
  let f: CashBankFixture;
  const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };
  const receipt = (amount: number, partyAc = 'CUST01') => ({
    coBook: 'BKR',
    vchDate: DAY,
    mode: 'bank',
    partyAc,
    amount,
  });
  const carry = () => carryAcBalance(f.runtime, scope, { toYear: NEXT, mainUser: 'TEST' });
  const refresh = async () => {
    const r = await accountCheck(
      f.runtime,
      'party-opening',
      { ...scope, coYear: NEXT },
      { limit: 100 },
    );
    return {
      summary: r.summary,
      reasons: r.vouchers.filter((v) => v.reason).map((v) => `${v.status}: ${v.reason}`),
    };
  };

  beforeAll(async () => {
    f = await openCashBankFixture(tenantId);
    await f.exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4::timestamp)`,
      tenantId,
      NEXT,
      `${start + 1}-04-01`,
      `${start + 2}-03-31`,
    );
  }, 120_000);
  afterAll(async () => {
    if (f) await f.close();
  });

  it('nothing is said before a carry; after it every save, change and delete names the new year', async () => {
    const first = await f.request('POST', '/receipts', receipt(10000));
    expect(first.statusCode, first.body).toBe(201);
    expect(first.headers[HEADER]).toBeUndefined();
    await carry();
    const fresh = await refresh();
    expect(fresh.reasons).toEqual([]);
    expect(fresh.summary.match).toBeGreaterThan(0);
    expect(fresh.summary.match).toBe(fresh.summary.total);

    const second = await f.request('POST', '/receipts', receipt(2000));
    expect(second.statusCode, second.body).toBe(201);
    expect(second.headers[HEADER]).toBe(NEXT);
    const vchNo = String(second.json().vchNo).padStart(5, '0');
    const read = await f.request('GET', `/receipts/${vchNo}?coBook=BKR`);
    expect(read.headers[HEADER]).toBeUndefined();
    const refused = await f.request('POST', '/receipts', receipt(0));
    expect(refused.statusCode).toBeGreaterThanOrEqual(400);
    expect(refused.headers[HEADER]).toBeUndefined();

    const stale = await refresh();
    // The party and the bank account: both are balance-sheet accounts the carry opens.
    expect(stale.summary.unverified).toBe(2);
    expect(stale.summary.match).toBe(fresh.summary.match - 2);
    expect(stale.reasons.filter((r) => r.includes('CUST01'))).toEqual([
      expect.stringMatching(
        new RegExp(
          `^unverified: party CUST01/A: the carried opening is out of date: ${YEAR} closes at 12,000\\.00 Cr, carried 10,000\\.00 Cr\\. Open ${YEAR} and run Balance TrFr > Ac Balence again$`,
        ),
      ),
    ]);

    const gone = await f.request('DELETE', `/receipts/${vchNo}`, { coBook: 'BKR' });
    expect(gone.statusCode, gone.body).toBe(200);
    expect(gone.headers[HEADER]).toBe(NEXT);
    // The old year closes at the carried figure again, so the carry is right again.
    expect(await refresh()).toEqual(fresh);
  });

  it('opening the Party Opening form says nothing; a contra opening that moves an amount does (B453)', async () => {
    await f.exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Master','Party Opening','Y','Y','Y','Y')`,
      tenantId,
      CASHIER,
    );
    const openForm = async () => {
      const reply = await f.request('POST', '/ac-opbl/contra-opening', { confirmed: true });
      expect(reply.statusCode, reply.body).toBe(200);
      return reply.headers[HEADER];
    };
    expect(await openForm()).toBeUndefined();
    await f.exec(
      `INSERT INTO "BAL_GR"(tenant_id,"CO_CODE","CLG_AC","OP_AC") VALUES ($1,'01','CUST01','CUST02')`,
      tenantId,
    );
    await f.exec(
      `INSERT INTO "OP_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","OP_AMT","DATA_TYPE")
       VALUES ($1,'01','01',$2,'000','00000','CUST01',100,'A')`,
      tenantId,
      YEAR,
    );
    expect(await openForm()).toBe(NEXT);
    expect(await openForm()).toBeUndefined();
    for (const table of ['BAL_GR', 'OP_DATA'])
      await f.exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND btrim("${table === 'BAL_GR' ? 'CLG_AC' : 'AC_CODE'}")='CUST01'`,
        tenantId,
      );
    await f.exec(
      `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND ("LEDR_KEY","VCH_NO","CO_BOOK") IN
         (SELECT d."LEDR_KEY", d."VCH_NO", d."CO_BOOK" FROM "AC_DATA" d JOIN "CONTRA_DATA" c
             ON c.tenant_id=d.tenant_id AND c."CO_BOOK"=d."CO_BOOK" AND c."VCH_NO"=d."VCH_NO" WHERE d.tenant_id=$1)`,
      tenantId,
      YEAR,
    );
    await f.exec(`DELETE FROM "CONTRA_DATA" WHERE tenant_id=$1`, tenantId);
  });

  it('a party that had no opening when the year was carried is listed too, and a new carry clears the list', async () => {
    const other = await f.request('POST', '/receipts', receipt(300, 'CUST02'));
    expect(other.headers[HEADER]).toBe(NEXT);
    const { reasons } = await refresh();
    expect(reasons).toHaveLength(2);
    expect(reasons).toContainEqual(
      expect.stringMatching(/party CUST02\/A: .* closes at 300\.00 Cr, carried nil\. /),
    );
    await carry();
    expect((await refresh()).reasons).toEqual([]);
  });
});
