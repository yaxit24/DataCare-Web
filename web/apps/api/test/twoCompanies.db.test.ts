import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { yearEndClose } from '../src/modules/ops/yearEnd.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';
import { nextTagNoTx } from '../src/modules/vouchers/numbering.js';
import { uploadFile } from './support/backupArchive.js';
import {
  BOTH_WAYS,
  DAY,
  FACTS,
  NEXT_YEAR,
  PASSWORD,
  YEAR,
  YEAR_RANGE,
  openTwoCompanyShop,
  type Co,
  type TwoCompanyShop,
} from './support/twoCompanyShop.js';

/**
 * Z3: work in company 02 never touches company 01 of the same shop, and the other way round. The desktop keeps every one
 * of these tables per company (its statements carry CO_CODE), and row level security separates shops only. Each test does
 * one kind of work in one company through the route the screen calls and compares every row of the other company (every
 * table with a company column) before and after, both ways. `twoCompaniesRepair.db.test.ts` holds the Data Repair cases.
 *
 * The tests run in order: later ones use the bills, users and years of the earlier ones; restore and reset come last.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'z3-two-companies';
const png = readFileSync(new URL('./fixtures/order-design-portrait.png', import.meta.url));
const jpeg = readFileSync(new URL('./fixtures/order-tag-landscape.jpg', import.meta.url));
const REASON = 'Two companies stay apart, checked by a test';

(enabled ? describe : describe.skip)('Two companies of one shop stay apart (Z3)', () => {
  let shop: TwoCompanyShop;
  const ok = async (reply: ReturnType<TwoCompanyShop['call']>, status = 200) => {
    const response = await reply;
    expect(response.statusCode, response.body).toBe(status);
    return response;
  };
  const group = (name: string) => ({
    ...{ code: 'ZZ1', name, itemType: 'G', tradeType: 'GO', rateTouch: '91.60', purcTouch: '92' },
    ...{ melting: '0', west: '0', saleAc: 'SALES', purcAc: 'PURCHASE', hsn: '7113', taxPct: '3' },
    rateDisplay: true,
  });

  beforeAll(async () => {
    shop = await openTwoCompanyShop(tenantId);
  }, 180_000);
  afterAll(async () => {
    if (shop) await shop.close();
  }, 120_000);

  it('starts with a row for both companies in nearly every company table', async () => {
    expect(shop.sentinels.length).toBeGreaterThan(60);
    const first = await shop.snapshot('01');
    const second = await shop.snapshot('02');
    expect(Object.keys(second).sort()).toEqual(Object.keys(first).sort());
  });

  it('voucher numbers: each company counts its own bills from 1', async () => {
    for (const [co] of BOTH_WAYS) {
      await shop.apart(co, ['SL_DATA', 'AC_DATA'], async () => {
        expect(await shop.sell(co)).toBe(1);
        expect(await shop.sell(co)).toBe(2);
      });
    }
  });

  it('deleting bill 2 of one company leaves bill 2 of the other', async () => {
    for (const [co, other] of BOTH_WAYS) {
      const { version } = (await ok(shop.call(co, 'GET', '/sales/2?coBook=SL'))).json();
      await shop.apart(co, ['SL_DATA', 'AC_DATA'], () =>
        ok(shop.call(co, 'DELETE', `/sales/2?coBook=SL&expectedVersion=${version}`)),
      );
      // Its number is taken again, whatever the other company has.
      expect(await shop.sell(co)).toBe(2);
      await ok(shop.call(other, 'GET', '/sales/2?coBook=SL'));
    }
  });

  it('tag numbers: each company has its own counter', async () => {
    const next = (co: Co) =>
      withTxBudget(shop.runtime, tenantId, 'voucher', (tx: any) =>
        nextTagNoTx(tx, { tenantId, coCode: co, lcCode: '01', coYear: YEAR, coBook: 'PR' }),
      );
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['SRNO_MAST'], async () => {
        expect((await next(co)).srno).toBe(1);
        expect((await next(co)).srno).toBe(2);
        expect((await next(co)).srno).toBe(3);
      });
  });

  it('prints and reports carry the open company and nothing of the other', async () => {
    for (const [co, other] of BOTH_WAYS) {
      const own = FACTS[co];
      const foreign = Object.values(FACTS[other]);
      const read = async (url: string, ...holds: string[]) => {
        const { body } = await ok(shop.call(co, 'GET', url));
        for (const text of holds) expect(body, url).toContain(text);
        for (const text of foreign) expect(body, url).not.toContain(text);
      };
      await read('/company-identity/print', own.name, own.address);
      await read('/masters/group-master/print?format=html', own.name);
      await read('/sales/1/print?coBook=SL&format=html', own.name, own.party);
      await read(
        `/reports/gst-report/print?doc=gstr1&format=html&${YEAR_RANGE}`,
        own.name,
        own.gstin,
      );
      await read(`/reports/sales-report?mode=register&${YEAR_RANGE}`, own.party);
    }
  });

  it('masters: a group saved, changed and deleted in one company', async () => {
    const url = '/masters/group-master';
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['GROUP_MAST'], () =>
        ok(shop.call(co, 'POST', url, group(`GROUP OF ${co}`)), 201),
      );
    for (const [co, other] of BOTH_WAYS) {
      const list = (await ok(shop.call(co, 'GET', url))).body;
      expect(list).toContain(`GROUP OF ${co}`);
      expect(list).not.toContain(`GROUP OF ${other}`);
    }
    const versionOf = async (co: Co) =>
      (await ok(shop.call(co, 'GET', `${url}/ZZ1`))).json().version as string;
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['GROUP_MAST'], async () =>
        ok(
          shop.call(co, 'PUT', `${url}/ZZ1`, {
            ...group(`GROUP TWO OF ${co}`),
            expectedVersion: await versionOf(co),
          }),
        ),
      );
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['GROUP_MAST'], async () =>
        ok(shop.call(co, 'DELETE', `${url}/ZZ1?expectedVersion=${await versionOf(co)}`)),
      );
  });

  it('books: a book of the same code saved and deleted in one company', async () => {
    const url = '/masters/books-master';
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['BOOK_DATA', 'BOOK_DETL'], () =>
        ok(
          shop.call(co, 'POST', url, {
            ...{ code: 'Z01', name: `Book of ${co}`, short: 'ZS', curUse: 'Y', family: 'SALES' },
            ...{ itemType: 'G', inout: 'O', bookType: 'T', vchSeries: 'ZS', resetBook: '' },
            ...{ trfrBook: '', mobileEntry: 'Y', slots: [{ srNo: 1, acCode: 'SALES' }] },
          }),
          201,
        ),
      );
    for (const [co] of BOTH_WAYS) {
      const { version } = (await ok(shop.call(co, 'GET', `${url}/Z01`))).json();
      await shop.apart(co, ['BOOK_DATA', 'BOOK_DETL'], () =>
        ok(shop.call(co, 'DELETE', `${url}/Z01?expectedVersion=${version}`)),
      );
    }
  });

  it('daily rate: saved, read and deleted for one company', async () => {
    const save = (co: Co, rate: number) =>
      shop.call(co, 'POST', '/daily-rate', {
        ...{ date: DAY, goldRate: rate, silverRate: 85000, empCode: '' },
        rows: [{ grCode: 'GO', touch: 92, taxPct: 0, rate, taxRate: rate, prRate: 0 }],
      });
    const goldOf = async (co: Co) =>
      (await ok(shop.call(co, 'GET', `/daily-rate?date=${DAY}`))).json().goldRate as number;
    await shop.apart('02', ['RATE_MAST'], () => ok(save('02', 72002), 201));
    expect(await goldOf('01')).toBe(0);
    await shop.apart('01', ['RATE_MAST'], () => ok(save('01', 72001), 201));
    expect([await goldOf('01'), await goldOf('02')]).toEqual([72001, 72002]);
    await shop.apart('02', ['RATE_MAST'], () =>
      ok(shop.call('02', 'DELETE', `/daily-rate?date=${DAY}`)),
    );
    expect([await goldOf('01'), await goldOf('02')]).toEqual([72001, 0]);
  });

  it('settings: ten settings and grid columns of one company, read back in turn without a stale answer', async () => {
    const limitOf = async (co: Co) =>
      Number(
        (await ok(shop.call(co, 'GET', '/shop-settings')))
          .json()
          .settings.find((s: { id: string }) => s.id === 'CO_SET.CASH_LIMIT').value,
      );
    const counterShown = async (co: Co) =>
      (await ok(shop.call(co, 'GET', '/shop-settings')))
        .json()
        .grids.find((g: { book: string }) => g.book === 'SALES')
        .columns.find((c: { name: string }) => c.name === 'Counter').shown as boolean;
    for (const [co] of BOTH_WAYS) {
      await shop.apart(co, ['CO_SET'], () =>
        ok(shop.call(co, 'POST', '/shop-settings', { 'CO_SET.CASH_LIMIT': `10000${Number(co)}` })),
      );
    }
    for (const co of ['01', '02', '01', '02'] as const)
      expect(await limitOf(co)).toBe(100000 + Number(co));
    const otherBefore = await counterShown('01');
    await shop.apart('02', ['COL_MAST'], () =>
      ok(
        shop.call('02', 'POST', '/shop-settings/columns', {
          columns: [{ book: 'SALES', name: 'Counter', shown: !otherBefore }],
        }),
      ),
    );
    expect([await counterShown('01'), await counterShown('02')]).toEqual([
      otherBefore,
      !otherBefore,
    ]);
  });

  it('users and rights: the user RAMESH of one company is not the RAMESH of the other', async () => {
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['LOGIN_MAST', 'USER_SET'], () =>
        ok(
          shop.call(co, 'POST', '/admin/users', {
            ...{ loginName: 'RAMESH', userType: 'User' },
            ...{ password: 'tulsibag', confirmPassword: 'tulsibag' },
          }),
          201,
        ),
      );
    for (const [co] of BOTH_WAYS)
      await shop.apart(co, ['USER_SET'], () =>
        ok(
          shop.call(co, 'POST', '/admin/users/RAMESH/form-rights', {
            rows: [{ mainMenu: 'Masters', subMenu: 'Items', view: true }],
          }),
        ),
      );
    // Both are signed in when 02 deletes its own RAMESH: only that one loses the session.
    await shop.exec(
      `INSERT INTO "auth_session"(tenant_id,session_id,login_name,login_co_code,co_code,lc_code,refresh_jti_hash,expires_at)
       VALUES ($1,'z3-ramesh-01','RAMESH','01','01','01',repeat('a',64),now()+interval '1 day'),
              ($1,'z3-ramesh-02','RAMESH','02','02','01',repeat('b',64),now()+interval '1 day')`,
      tenantId,
    );
    await shop.apart('02', ['LOGIN_MAST'], () =>
      ok(shop.call('02', 'DELETE', '/admin/users/RAMESH')),
    );
    expect(
      await shop.rows(
        `SELECT session_id id, revoked_at IS NOT NULL revoked FROM "auth_session"
          WHERE tenant_id=$1 AND login_name='RAMESH' ORDER BY session_id`,
        tenantId,
      ),
    ).toEqual([
      { id: 'z3-ramesh-01', revoked: false },
      { id: 'z3-ramesh-02', revoked: true },
    ]);
    const names = async (co: Co) =>
      (await ok(shop.call(co, 'GET', '/admin/users')))
        .json()
        .map((user: { loginName: string }) => user.loginName);
    expect(await names('01')).toContain('RAMESH');
    expect(await names('02')).not.toContain('RAMESH');
  });

  it('images: the photo of the same tag number in both companies', async () => {
    const key = { entityType: 'TAG', entityKey: 'Z3-TAG', instance: '9', imageType: 'T' };
    const query = new URLSearchParams(key).toString();
    const versionOf = async (co: Co) =>
      (await ok(shop.call(co, 'GET', `/stock/tag-image/state?${query}`))).json().version as string;
    const save = async (co: Co, data: Buffer, mimeType: string) =>
      ok(
        shop.call(co, 'POST', '/stock/tag-image', {
          ...{ ...key, instance: 9, data: data.toString('base64'), mimeType },
          version: await versionOf(co),
        }),
      );
    const bytes = async (co: Co) =>
      (await ok(shop.call(co, 'GET', `/stock/tag-image?${query}`))).rawPayload;
    await shop.apart('02', ['ENTITY_IMAGE'], () => save('02', png, 'image/png'));
    expect((await shop.call('01', 'GET', `/stock/tag-image?${query}`)).statusCode).toBe(404);
    await shop.apart('01', ['ENTITY_IMAGE'], () => save('01', jpeg, 'image/jpeg'));
    expect((await bytes('02')).equals(png)).toBe(true);
    expect((await bytes('01')).equals(jpeg)).toBe(true);
    await shop.apart('02', ['ENTITY_IMAGE'], async () =>
      ok(shop.call('02', 'DELETE', `/stock/tag-image?${query}&version=${await versionOf('02')}`)),
    );
    expect((await bytes('01')).equals(jpeg)).toBe(true);
  });

  it('a receipt key of one company is refused in the other and saves nothing there', async () => {
    for (const [co, other] of BOTH_WAYS) {
      const receipt = {
        ...{ coBook: 'RCT', vchDate: DAY, partyAc: 'CUST01', partyName: 'Same Party' },
        ...{ amount: 500, mode: 'cash' },
      };
      const headers = { 'idempotency-key': `z3-key-${co}` };
      await shop.apart(co, ['AC_DATA'], () =>
        ok(shop.call(co, 'POST', '/receipts', receipt, headers), 201),
      );
      await shop.unchanged(['01', '02'], async () => {
        const reused = await ok(shop.call(other, 'POST', '/receipts', receipt, headers), 409);
        expect(reused.json()).toMatchObject({ error: 'idempotency-key-reused' });
      });
    }
  });

  it('the audit trail names the company the work was done in', async () => {
    const count = async (co: Co) =>
      Number(
        (
          await shop.rows(
            `SELECT count(*)::int n FROM "audit_log"
              WHERE tenant_id=$1 AND co_code=$2 AND path='/shop-settings'`,
            tenantId,
            co,
          )
        )[0]!.n,
      );
    const before = [await count('01'), await count('02')];
    await ok(shop.call('02', 'POST', '/shop-settings', { 'CO_SET.CASH_LIMIT': '100002' }));
    expect([await count('01'), await count('02')]).toEqual([before[0], before[1]! + 1]);
  });

  it('a new year and its carried openings', async () => {
    for (const [co] of BOTH_WAYS) {
      await shop.apart(co, ['YEAR_MAST'], () =>
        ok(shop.call(co, 'POST', '/years', { coYear: NEXT_YEAR }), 201),
      );
      const scope = { tenantId, coCode: co, lcCode: '01', coYear: YEAR, coBook: '000' };
      await shop.apart(co, ['AC_DATA'], async () => {
        const closed = await yearEndClose(shop.runtime, {
          ...{ scope, fromYear: YEAR, toYear: NEXT_YEAR },
        });
        expect(closed.carried).toBeGreaterThan(0);
      });
    }
  });

  it('a third company is made from one, changed and deleted: 01 and 02 keep every row', async () => {
    let number = 3;
    for (const [co] of BOTH_WAYS) {
      const code = `0${number++}`;
      await shop.unchanged(['01', '02'], async () => {
        await ok(
          shop.call(co, 'POST', '/company-identity', {
            ...{ CO_CODE: code, CO_NAME: `SHOP ${code}`, sourceCoCode: co },
            ...{ importAllParties: true, firstYear: { coYear: YEAR } },
          }),
        );
        const { version, ...identity } = (
          await ok(shop.call(co, 'GET', `/company-identity/${code}`))
        ).json();
        const changed = await ok(
          shop.call(co, 'PUT', '/company-identity', {
            ...{ ...identity, CO_ADD1: 'THIRD SHOP ROAD', expectedVersion: version },
          }),
        );
        await ok(
          shop.call(
            co,
            'DELETE',
            `/company-identity/${code}?expectedVersion=${changed.json().version}`,
          ),
        );
      });
    }
  });

  it('a restore brings one company back and leaves every row of the other', async () => {
    for (const [co] of BOTH_WAYS) {
      const file = (await ok(shop.call(co, 'GET', '/backup'))).rawPayload;
      await shop.exec(
        `UPDATE "GROUP_MAST" SET "GR_NAME"=$2 WHERE tenant_id=$1 AND "GR_CODE"='01'`,
        tenantId,
        `CHANGED SINCE ${co}`,
      );
      await shop.apart(co, ['GROUP_MAST'], async () => {
        const uploadId = await uploadFile(shop.app, shop.cookie(co), file);
        const body = { uploadId, coCode: co, password: PASSWORD, reason: REASON };
        await ok(shop.call(co, 'POST', '/backup/restore', body));
      });
      await shop.signIn(co);
    }
  }, 300_000);

  it('a reset clears one company and leaves every row of the other', async () => {
    for (const [co] of BOTH_WAYS) {
      const preview = await ok(shop.call(co, 'GET', `/companies/${co}/reset/preview`));
      await shop.apart(co, ['AC_DATA', 'SL_DATA'], () =>
        ok(
          shop.call(co, 'POST', `/companies/${co}/reset`, {
            ...{ coCode: co, coName: FACTS[co].name, password: PASSWORD, reason: REASON },
            fingerprint: preview.json().fingerprint,
          }),
        ),
      );
    }
  }, 300_000);
});
