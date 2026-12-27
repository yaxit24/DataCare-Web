import { ACCOUNT_PAIRS } from '@datacare/core';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPurchase } from '../src/modules/purchase/purchase.js';
import { createSale, deleteSale, editSale } from '../src/modules/sales/sales.js';
import { createSaleReturn } from '../src/modules/sales/salesReturn.js';
import { linkedOldPurchaseHook } from '../src/modules/sales/linkedOldPurchaseSale.js';
import { accountCheck } from '../src/modules/utilities/accountRefresh.js';
import { INSTALLER_ACCOUNTS } from '../src/modules/utilities/dataImportLite.js';
import { formatVoucherNo as fmt } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { seedLinked } from './support/linkedSaleCompany.js';
import { tenantTables } from './support/tenantSnapshot.js';

/**
 * C13: the built-in accounts under both codes. `web` is a company as the web makes it; `numbers` is one whose Party
 * Master, books, groups and tax codes carry the installer's numbers only, as a shop moved over from the desktop.
 * The rows are the desktop's: Ac_Ledr.cs:94 (GST), :96 (TCS), :107 (hallmark income 00097), :440 (hallmark expense
 * 00096); TR_PURC.cs:13724-13740, :15087-15090 (the cash sale party buys as 00050, paid in cash).
 */
const d = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
const now = new Date();
const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
const DAY = `${y}-06-15`;
const LINE = {
  itCode: 'OGS22',
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  touch: 91.6,
  rate: 6123.45,
  labourType: 'per_gram' as const,
  labourRate: 237.5,
};
const gold = (metalAmount: number, vchNo?: string) => ({
  ...(vchNo ? { vchNo } : {}),
  taxRatePct: 0,
  interState: false,
  lines: [{ itCode: 'OLDG', pcs: 1, grossWt: 5.2, netWt: 5, touch: 90, metalAmount, metal: 'G' }],
});

d.each(['web', 'numbers'] as const)('built-in accounts of a %s company (C13)', (kind) => {
  const TENANT = `c13-pairs-${kind}`;
  const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}` };
  const prisma = new PrismaClient();
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const rows = (sql: string, ...p: unknown[]): Promise<any[]> =>
    withTenant(owner, TENANT, (tx: any) => tx.$queryRawUnsafe(sql, TENANT, ...p));
  /** The code this company has for the web's `code`. */
  const own = (code: string) =>
    kind === 'web'
      ? code
      : (ACCOUNT_PAIRS[code as keyof typeof ACCOUNT_PAIRS]?.number ??
        Object.entries(INSTALLER_ACCOUNTS).find(([, web]) => web === code)?.[0] ??
        code);

  const clean = async () => {
    for (const t of await tenantTables(owner))
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id=$1`, TENANT);
  };
  /** Every configured account to its installer number; the web's own accounts without one keep their code. */
  const toNumbers = async () => {
    await rows(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" IN ('GSTINPUT','00045')`);
    const pairs = new Map(Object.entries(INSTALLER_ACCOUNTS).map(([n, web]) => [web, n]));
    for (const [web, { number }] of Object.entries(ACCOUNT_PAIRS)) pairs.set(web, number);
    for (const [table, column] of [
      ['AC_MAST', 'AC_CODE'],
      ['BOOK_DETL', 'AC_CODE'],
      ['GROUP_MAST', 'SALE_AC'],
      ['GROUP_MAST', 'PURC_AC'],
      ['TAX_MAST', 'TAX_AC'],
    ])
      for (const [web, number] of pairs)
        await rows(
          `UPDATE "${table}" SET "${column}"=$3 WHERE tenant_id=$1 AND btrim("${column}"::text)=$2`,
          web,
          number,
        );
  };
  beforeAll(() => assertIsolatedTestDatabase());
  beforeEach(async () => {
    await clean();
    await seedLinked(owner, prisma, TENANT);
    // A TCS code without its own ledger takes the company's TCS account.
    await rows(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,'01','T9',0,'TCS','TCS without a ledger',1,NULL)`,
    );
    if (kind === 'numbers') await toNumbers();
  });
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
    await owner.$disconnect();
  });

  const sale = (over: Record<string, unknown> = {}) =>
    ({
      scope: { ...scope, coBook: 'SL' },
      mainUser: 'c13clerk',
      acCode: own('WALKIN'),
      acName: 'Walk In',
      vchDate: DAY,
      taxRatePct: 3,
      taxCode: '10',
      interState: false,
      ...over,
    }) as any;
  const remove = async (vchNo: number, version?: string) =>
    deleteSale(prisma, {
      scope: { ...scope, coBook: 'SL' },
      vchNo,
      expectedVersion: version,
    } as any);
  const hook = (input: any, amount?: number) =>
    linkedOldPurchaseHook(
      input,
      amount == null ? undefined : ({ gold: gold(amount) } as any),
      async () => {},
    );
  const legs = async (book: string, vchNo: string) =>
    (
      await rows(
        `SELECT right("LEDR_KEY",2) leg, btrim("AC_CODE") ac, "DR_AMT"::float dr, "CR_AMT"::float cr
           FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
        book,
        vchNo,
      )
    ).map((r) => [r.leg, r.ac, r.dr, r.cr]);
  /** The stored postings of both vouchers, without what a save stamps. */
  const stored = () =>
    rows(
      `SELECT t, r - ARRAY['row_id','VCH_TIME','EDIT_TIME','ENT_TIME','updated_at','created_at'] r FROM (
         SELECT 'AC_DATA' t,to_jsonb(x) r FROM "AC_DATA" x WHERE tenant_id=$1 UNION ALL
         SELECT 'ROJ_MEL_DATA',to_jsonb(x) FROM "ROJ_MEL_DATA" x WHERE tenant_id=$1 UNION ALL
         SELECT 'PR_DATA',to_jsonb(x) FROM "PR_DATA" x WHERE tenant_id=$1 UNION ALL
         SELECT 'TAX_DATA',to_jsonb(x) FROM "TAX_DATA" x WHERE tenant_id=$1) q ORDER BY t, r::text`,
    );
  /** Every account a voucher posted to exists in Party Master. */
  const strangers = () =>
    rows(
      `SELECT DISTINCT btrim(a."AC_CODE") ac FROM "AC_DATA" a WHERE a.tenant_id=$1 AND NOT EXISTS (
         SELECT 1 FROM "AC_MAST" m WHERE m.tenant_id=$1 AND btrim(m."AC_CODE")=btrim(a."AC_CODE"))`,
    );
  const refreshed = async (family: string) => {
    const r = await accountCheck(prisma, family, scope, { limit: 100 });
    return { ...r.summary, reasons: r.vouchers.map((v: any) => v.reason ?? v.status) };
  };
  const clear = (total: number) => ({ match: total, total, reasons: [] });

  it('cash sale with a hallmark charge, TCS and old gold: saved, reopened, edited, refreshed, deleted', async () => {
    const extras = { hallmarkAmount: 100, hmTaxPct: 3, tcsCode: 'T9', tcsAmount: 12 };
    const probe = (await createSale(prisma, sale({ ...extras, cashAmt: 1 }), [LINE])) as any;
    const [{ tot }] = await rows(
      `SELECT "TOT_AMT"::float tot FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
      fmt(probe.vchNo),
    );
    await remove(probe.vchNo, probe.version);

    const input = sale({ ...extras, cashAmt: Math.round(tot - 3000) });
    const saved = (await createSale(prisma, input, [LINE], hook(input, 3000))) as any;
    const no = fmt(saved.vchNo);
    const [pr] = await rows(
      `SELECT "VCH_NO" no, btrim("AC_CODE") ac, "CASH_AMT"::float cash, "BILL_OS"::float os
         FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043'`,
    );
    expect(pr).toMatchObject({ ac: '00050', cash: 3000, os: 0 });
    const saleLegs = await legs('SL', no);
    const on = (ac: string) => saleLegs.filter((l) => l[1] === ac);
    expect(on(own('HMCHRG')).map((l) => l[3])).toEqual([100]);
    expect(on(own('TCS')).map((l) => l[3])).toEqual([12]);
    expect(on(own('GST')).length).toBeGreaterThan(0);
    expect(on(own('CASH')).map((l) => l[2])).toEqual([Math.round(tot)]);
    // The old gold is bought for cash: 00050 comes to nothing and the cash book pays the 3,000.
    const bought = await legs('043', pr.no);
    const net = (ac: string) =>
      bought.filter((l) => l[1] === ac).reduce((n, l) => n + l[2] - l[3], 0);
    expect(net('00050')).toBeCloseTo(0, 2);
    expect(net(own('CASH'))).toBe(-3000);
    expect(net(own('WALKIN'))).toBe(0);
    expect(await strangers()).toEqual([]);
    expect(await refreshed('sales')).toMatchObject(clear(1));
    // The refresh leaves a purchase that belongs to a sale alone (purchaseRefresh.ts), so it has nothing to change.
    expect(await refreshed('purchase')).toMatchObject({ differs: 0, total: 1 });

    // Reopened and saved unchanged: no linked purchase in the request keeps the stored one.
    const before = await stored();
    const again = (await editSale(
      prisma,
      input,
      [LINE],
      saved.vchNo,
      saved.version,
      hook(input),
    )) as any;
    expect(await stored()).toEqual(before);

    // Edited: another price for the old gold.
    const changed = sale({ ...extras, cashAmt: Math.round(tot - 3500) });
    const edited = (await editSale(
      prisma,
      changed,
      [LINE],
      saved.vchNo,
      again.version,
      hook(changed, 3500),
    )) as any;
    expect(
      await rows(
        `SELECT btrim("AC_CODE") ac,"CASH_AMT"::float cash FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043'`,
      ),
    ).toEqual([{ ac: '00050', cash: 3500 }]);
    expect(await refreshed('sales')).toMatchObject(clear(1));
    expect(await refreshed('purchase')).toMatchObject({ differs: 0, total: 1 });

    await remove(saved.vchNo, edited.version);
    expect(await stored()).toEqual([]);
  }, 60_000);

  it('purchase with a hallmark charge, on a GST code without a ledger too', async () => {
    await rows(`UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='Y' WHERE tenant_id=$1`);
    const buy = () =>
      createPurchase(
        prisma,
        {
          scope: { ...scope, coBook: 'PR' },
          mainUser: 'c13clerk',
          acCode: 'OGCUST',
          vchDate: DAY,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          hmAmount: 100,
          hmTaxPct: 3,
        } as any,
        [LINE] as any,
      );
    const first = await buy();
    const charge = (await legs('PR', fmt(first.vchNo))).filter((l) => l[0] === '16');
    expect(charge).toEqual([['16', own('HMEXP'), 100, 0]]);
    expect(await refreshed('purchase')).toMatchObject(clear(1));
    await rows(`UPDATE "TAX_MAST" SET "TAX_AC"=NULL WHERE tenant_id=$1 AND "TAX_CODE"='10'`);
    const second = await buy();
    const accounts = (await legs('PR', fmt(second.vchNo))).map((l) => l[1]);
    expect(accounts).toContain(own('GSTINPUT'));
    expect(await strangers()).toEqual([]);
  }, 60_000);

  it('sales return', async () => {
    const back = await createSaleReturn(
      prisma,
      sale({ scope: { ...scope, coBook: 'SRT' }, acCode: 'OGCUST', acName: 'Buyer' }),
      [LINE] as any,
    );
    expect((await legs('SRT', fmt(back.vchNo))).map((l) => l[1])).toContain(own('GST'));
    expect(await strangers()).toEqual([]);
    expect(await refreshed('sales-return')).toMatchObject(clear(1));
  }, 60_000);

  it('neither code in Party Master: the save is refused with the name of the account', async () => {
    await rows(
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" IN ('HMCHRG','00097','TCS','00081')`,
    );
    await expect(
      createSale(prisma, sale({ hallmarkAmount: 100, hmTaxPct: 3, cashAmt: 1 }), [LINE]),
    ).rejects.toThrow('Party Master has no Hallmark Income account (00097 or HMCHRG)');
    await expect(
      createSale(prisma, sale({ tcsCode: 'T9', tcsAmount: 12, cashAmt: 1 }), [LINE]),
    ).rejects.toThrow('Party Master has no TCS account (00081 or TCS)');
    expect(await stored()).toEqual([]);
  }, 60_000);
});
