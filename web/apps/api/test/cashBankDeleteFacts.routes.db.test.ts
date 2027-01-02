import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';
import {
  CLERK,
  DAY,
  YEAR,
  dmy,
  openCashBankFixture,
  type CashBankFixture,
} from './support/cashBankFixture.js';

/**
 * U122 (WP-V1F) over HTTP: what a Cash/Bank screen needs to know BEFORE it asks "Are You Sure To Delete This Voucher now?".
 *
 * The desktop's Delete checks the Lock Date, then the delete right, and only then asks (TR_CASH.cs:3207-3215). The screen
 * can do the same because the voucher read carries what the desktop's DISPLAY_DATA loads (TR_CASH.cs:2765-2766 UsDelete,
 * :2384 UserDelete comes from USER_SET.FRM_DELETE) and the company Lock Date (`DC_Main.MsLockDt`):
 *
 *   lockDate    the company Lock Date as an ISO day, '' when it is unset, unreadable or configured twice;
 *   userDelete  the voucher's own USER_DELETE = 'Y' on EVERY header row (the override the server honours on the delete route,
 *               modules/shared/saveGuards.ts voucherRightFlagTx), so a payment saved in the legacy PAY_DATA never has it:
 *               the server reads the flag from the book's header table, CASH_DATA.
 *
 * The server stays the authority: the same delete without the right is refused 403 and writes nothing.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-delete-facts';
const LEGACY = '00077';

(enabled ? describe : describe.skip)('U122 delete checks the Cash/Bank screen runs first', () => {
  let f: CashBankFixture;
  const one = {
    coBook: 'BKR',
    vchDate: DAY,
    mode: 'bank',
    partyAc: 'CUST01',
    amount: 1000,
  };
  const readOf = async (url: string) => {
    const response = await f.request('GET', url);
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  };
  /** The voucher's own USER_DELETE flag, on every row of it or on the one row `srNo` names; returns the rows set. */
  const setUserDelete = async (book: string, vchNo: string, value: string, srNo?: number) => {
    const changed = await f.exec(
      srNo === undefined
        ? `UPDATE "CASH_DATA" SET "USER_DELETE"=$4 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`
        : `UPDATE "CASH_DATA" SET "USER_DELETE"=$4 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "SR_NO"=$5`,
      tenantId,
      book,
      vchNo,
      value,
      ...(srNo === undefined ? [] : [srNo]),
    );
    expect(changed, `rows of ${book} ${vchNo} set to ${value}`).toBeGreaterThan(0);
  };

  beforeAll(async () => {
    f = await openCashBankFixture(tenantId);
    // A payment as the web wrote it before payments moved to CASH_DATA: a PAY_DATA header, no CASH_DATA row.
    await f.exec(
      `INSERT INTO "PAY_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TYPE","NET_AMT",
         "TOT_AMT","KASAR_AMT","AC_CODE","AC_NAME","CASH_AMT","HD_VCH_NO","MAIN_USER","VCH_TIME","USER_DELETE")
       VALUES ($1,'01','01',$2,'PAY',$3,$4::date,'CPAY',250,250,0,'CUST02','Second Customer',250,'0000000077','old',
               $5::timestamp,'Y')`,
      tenantId,
      YEAR,
      LEGACY,
      DAY,
      `${DAY} 10:00:00`,
    );
  }, 120_000);
  afterAll(async () => {
    if (f) await f.close();
  });

  it('the voucher read carries the Lock Date, an unset or unreadable one is empty, and another company never leaks in', async () => {
    const saved = await f.request('POST', '/receipts', one);
    expect(saved.statusCode, saved.body).toBe(201);
    // A provisioned company has the installer's CO_SET Lock Date, long before any voucher (CO_SET.json LOCK_DATE).
    const installerLock = (
      JSON.parse(
        readFileSync(new URL('./fixtures/desktop-template/CO_SET.json', import.meta.url), 'utf8'),
      ) as Array<{ LOCK_DATE: string }>
    )[0]!.LOCK_DATE.slice(0, 10);
    expect((await readOf('/receipts/00001?coBook=BKR')).lockDate).toBe(installerLock);
    const was = (
      await f.query<Array<{ was: string }>>(
        `SELECT "LOCK_DATE"::text was FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      )
    )[0]!.was;
    await f.setLockDate(null);
    expect((await readOf('/receipts/00001?coBook=BKR')).lockDate).toBe('');
    // Another company of the tenant has a Lock Date of its own, which a voucher of company 01 never shows (sentinel).
    await seedCompany(f.runtime, tenantId, '02');
    await f.exec(
      `UPDATE "CO_SET" SET "LOCK_DATE"='2099-12-31' WHERE tenant_id=$1 AND "CO_CODE"='02'`,
      tenantId,
    );
    await f.setLockDate(DAY);
    try {
      expect((await readOf('/receipts/00001?coBook=BKR')).lockDate).toBe(DAY);
      // A Lock Date written in the desktop's month/day/year form reads as the same day.
      const [y, m, d] = DAY.split('-');
      await f.setLockDate(`${Number(m)}/${Number(d)}/${y}`);
      expect((await readOf('/receipts/00001?coBook=BKR')).lockDate).toBe(DAY);
      await f.setLockDate('not a date');
      expect((await readOf('/receipts/00001?coBook=BKR')).lockDate).toBe('');
    } finally {
      await f.setLockDate(was);
    }
  });

  it("the read says whether the voucher's own USER_DELETE is 'Y' on every row of it", async () => {
    // Voucher 00002 of BKR has two rows (a multi-party receipt): the override needs both.
    const multi = await f.request('POST', '/receipts/multi', {
      coBook: 'BKR',
      vchDate: DAY,
      mode: 'bank',
      lines: [
        { partyAc: 'CUST01', amount: 300 },
        { partyAc: 'CUST02', amount: 200 },
      ],
    });
    expect(multi.statusCode, multi.body).toBe(201);
    expect((await readOf('/receipts/00001?coBook=BKR')).userDelete).toBe(false);
    await setUserDelete('BKR', '00001', 'Y');
    expect((await readOf('/receipts/00001?coBook=BKR')).userDelete).toBe(true);
    expect((await readOf('/receipts/00002?coBook=BKR')).userDelete).toBe(false);
    await setUserDelete('BKR', '00002', 'Y', 1);
    expect(
      (await readOf('/receipts/00002?coBook=BKR')).userDelete,
      'one row of two is not enough',
    ).toBe(false);
    await setUserDelete('BKR', '00002', 'Y', 2);
    expect((await readOf('/receipts/00002?coBook=BKR')).userDelete).toBe(true);
    await setUserDelete('BKR', '00001', 'N');
    await setUserDelete('BKR', '00002', 'N');
  });

  it('a payment saved in the legacy PAY_DATA carries the Lock Date too, and never the override', async () => {
    const read = await readOf(`/payments/${LEGACY}?coBook=PAY`);
    // It had no lockDate, so the screen asked its question before the server's lock guard refused the delete.
    expect(read).toMatchObject({ voucherNo: LEGACY, vchDate: DAY, amount: 250, userDelete: false });
    expect(typeof read.lockDate).toBe('string');
    expect(read.lockDate).not.toBe('');
    // The header's own USER_DELETE is 'Y' here, and still the read does not offer it: the server reads the flag from
    // CASH_DATA, where this voucher is not.
    await f.setLockDate(DAY);
    try {
      expect((await readOf(`/payments/${LEGACY}?coBook=PAY`)).lockDate).toBe(DAY);
      const before = await snapshotTenant(f.owner, tenantId);
      const refused = await f.request('DELETE', `/payments/${LEGACY}`, { coBook: 'PAY' });
      expect(refused.statusCode, refused.body).toBe(400);
      expect(refused.json().message).toBe(
        `You Cant Save and Delete This Voucher Becouse Lock Date is = ${dmy(DAY)} ....`,
      );
      const diff = diffTenant(before, await snapshotTenant(f.owner, tenantId));
      expect(diff.removed).toEqual({});
      expect(Object.keys(diff.added), 'only the request trail').toEqual(['audit_log']);
    } finally {
      await f.setLockDate(null);
    }
  });

  it('the server stays the authority: a delete without the right is refused 403 and writes only its trail; the flag the read reports is the override it honours', async () => {
    const book = 'BKR';
    const created = await f.request('POST', '/receipts', { ...one, partyAc: 'CUST02', amount: 70 });
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = String(created.json().vchNo).padStart(5, '0');
    const forbidden = await f.request('DELETE', `/receipts/${vchNo}`, { coBook: book }, CLERK);
    expect(forbidden.statusCode, forbidden.body).toBe(403);
    expect(forbidden.json()).toMatchObject({ error: 'forbidden', action: 'delete' });
    expect(await f.cashRow(book, vchNo), 'the voucher is still there').toHaveLength(1);
    const clerkRead = await f.request('GET', `/receipts/${vchNo}?coBook=${book}`, undefined, CLERK);
    expect(clerkRead.json().userDelete).toBe(false);

    // With the voucher's own USER_DELETE = 'Y' the same user may delete it, and the read said so.
    await setUserDelete(book, vchNo, 'Y');
    expect(
      (await f.request('GET', `/receipts/${vchNo}?coBook=${book}`, undefined, CLERK)).json()
        .userDelete,
    ).toBe(true);
    const before = await snapshotTenant(f.owner, tenantId);
    const allowed = await f.request('DELETE', `/receipts/${vchNo}`, { coBook: book }, CLERK);
    expect(allowed.statusCode, allowed.body).toBe(200);
    expect(await f.cashRow(book, vchNo)).toEqual([]);
    expect(await f.ledger(book, vchNo)).toEqual([]);
    const diff = diffTenant(before, await snapshotTenant(f.owner, tenantId));
    // The desktop's delete writes DELETE_DATA and removes the voucher's rows (TR_CASH.cs:3217-3223, catalog tablesWrittenCatalog).
    expect(diff.added.DELETE_DATA?.length).toBeGreaterThan(0);
    expect(Object.keys(diff.removed)).toEqual(
      expect.arrayContaining(['CASH_DATA', 'AC_DATA', 'ROJ_MEL_DATA']),
    );
  });
});
