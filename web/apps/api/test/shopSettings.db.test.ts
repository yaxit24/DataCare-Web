import { SHOP_GRIDS, SHOP_SETTINGS } from '@datacare/core';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getShopSettings,
  saveShopColumns,
  saveShopSettings,
} from '../src/modules/settings/shopSettings.js';

const d = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
const TENANT = 'shop-settings';
const scope = { tenantId: TENANT, coCode: '01' };

d('Company / Settings (O1)', () => {
  const prisma = new PrismaClient();
  const rows = (where = '') =>
    withTenant(prisma, TENANT, (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "CO_CODE" co,"BOOK_NAME" book,"COL_NAME" name,"COL_NEW_NAME" caption,"COL_RPT" rpt,"YES_NO" shown
           FROM "COL_MAST" WHERE tenant_id=$1 ${where} ORDER BY row_id`,
        TENANT,
      ),
    ) as Promise<Array<Record<string, string>>>;
  const wipe = () =>
    withTenant(prisma, TENANT, async (tx: any) => {
      for (const table of ['COL_MAST', 'CO_SET', 'CO_SET_NEW'])
        await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
    });
  const column = async (book: string, name: string) =>
    (await getShopSettings(prisma, scope)).grids
      .find((grid) => grid.book === book)!
      .columns.find((entry) => entry.name === name)!;

  beforeAll(async () => {
    await wipe();
    await withTenant(prisma, TENANT, async (tx: any) => {
      for (const [co, book, name, caption, rpt, shown] of [
        ['01', 'SALES', 'Counter', 'Tray', 'Y', 'Y'],
        ['01', 'SALES', 'GhtWt', 'GhtWt', 'N', 'N'],
        ['02', 'SALES', 'Counter', 'Counter', 'N', 'Y'],
      ])
        await tx.$executeRawUnsafe(
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO")
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          TENANT,
          co,
          book,
          name,
          caption,
          rpt,
          shown,
        );
    });
  });
  afterAll(async () => {
    await wipe();
    await prisma.$disconnect();
  });

  it('answers the ten settings and every grid with the company names and what is shown', async () => {
    const answer = await getShopSettings(prisma, scope);
    expect(answer.settings.map((setting) => setting.id)).toEqual(SHOP_SETTINGS.map((s) => s.id));
    expect(answer.grids.map((grid) => grid.book)).toEqual(SHOP_GRIDS.map((grid) => grid.book));
    expect(await column('SALES', 'Counter')).toEqual({
      name: 'Counter',
      caption: 'Tray',
      shown: true,
    });
    expect((await column('SALES', 'GhtWt')).shown).toBe(false);
    expect((await column('TAG_DETL', 'Remark')).shown).toBe(false); // no row: the grid leaves it out
    expect((await column('TAG_DETL', 'Design')).shown).toBe(true);
  });

  it('a column save changes YES_NO of that company and nothing else', async () => {
    await saveShopColumns(prisma, scope, [
      { book: 'SALES', name: 'Counter', shown: false },
      { book: 'SALES', name: 'GhtWt', shown: true },
      { book: 'TAG_DETL', name: 'Remark', shown: true },
    ]);
    expect(await rows()).toEqual([
      { co: '01', book: 'SALES', name: 'Counter', caption: 'Tray', rpt: 'Y', shown: 'N' },
      { co: '01', book: 'SALES', name: 'GhtWt', caption: 'GhtWt', rpt: 'N', shown: 'Y' },
      { co: '02', book: 'SALES', name: 'Counter', caption: 'Counter', rpt: 'N', shown: 'Y' },
      { co: '01', book: 'TAG_DETL', name: 'Remark', caption: 'Remark', rpt: 'N', shown: 'Y' },
    ]);
  });

  it('two saves of a column without a row add it once', async () => {
    const change = [{ book: 'WH_ISU', name: 'Design', shown: false }];
    await Promise.all([1, 2, 3].map(() => saveShopColumns(prisma, scope, change)));
    expect(await rows(`AND "BOOK_NAME"='WH_ISU'`)).toHaveLength(1);
  });

  it('refuses a column the page does not offer, and saves none of the others', async () => {
    const before = await rows();
    for (const refused of [
      { book: 'SALES', name: 'NetWt', shown: false },
      { book: 'SALES', name: 'Mrp', shown: false },
      { book: 'DESIGN DETL', name: 'Counter', shown: false },
      { book: 'SALES', name: 'Counter', shown: 'Y' },
      null,
    ])
      await expect(
        saveShopColumns(prisma, scope, [{ book: 'SALES', name: 'Touch', shown: false }, refused]),
      ).rejects.toMatchObject({ name: 'SettingsError' });
    await expect(saveShopColumns(prisma, scope, undefined)).rejects.toThrow('no columns supplied');
    expect(await rows()).toEqual(before);
  });

  it('saves the ten settings and refuses any other, rounding among them', async () => {
    await saveShopSettings(prisma, scope, {
      'CO_SET_NEW.PRINT_FORM_BTN': 'P',
      'CO_SET.CASH_LIMIT': '200000',
    });
    await expect(
      saveShopSettings(prisma, scope, {
        'CO_SET_NEW.PRINT_FORM_BTN': 'V',
        'CO_SET.TAX_ROF': '0',
      }),
    ).rejects.toMatchObject({ details: { 'CO_SET.TAX_ROF': 'cannot be changed on this page' } });
    const values = Object.fromEntries(
      (await getShopSettings(prisma, scope)).settings.map((s) => [s.id, s.value]),
    );
    expect(values['CO_SET_NEW.PRINT_FORM_BTN']).toBe('P');
    expect(Number(values['CO_SET.CASH_LIMIT'])).toBe(200000);
  });
});
