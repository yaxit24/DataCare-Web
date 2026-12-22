import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { salePrintFiles } from '../src/modules/sales/salePrintChoice.js';
import { tagPrintSetDefault, tagPrintSetup } from '../src/modules/stock/tagPrintScreen.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B216 (WP-P1): a new company has the desktop's PRINT_MAST rows, so Other > Tag Print opens with `BarPrint10` selected
 * and Print is not refused for want of a label file.
 *
 * Desktop: Load lists the company's PRINT_MAST rows of type TAG (QR when QR_CODE_GEN is on) and selects the one marked
 * PRINT_SET_A = 'Y' (UT_TAG_PRINT.cs:4925-4957). A new company copies every PRINT_MAST row of company 01
 * (MS_YEAR.cs:1585-1586): TAG BarPrint10 Y and BarSatoPrint N, QR QrPrint10 Y, SALES SalesBillA4Gst (book type T) Y,
 * SalesBillA4 Y, SalesBillHz N and SalesBillVr N (type M), WH SALES WhSalesBill Y and RATE CUT RateCutItmBill Y (type F).
 * `templateMasters.db.test.ts` compares the nine rows with the installer fixture; this file proves what the screens read.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'new-company-print-files';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const scope = {
  tenantId: TENANT,
  coCode: '01',
  lcCode: '01',
  coYear: `${startYear}-${startYear + 1}`,
};

databaseDescribe('B216: a new company has the desktop PRINT_MAST label and bill files', () => {
  let owner: PrismaClient;
  const wipe = async () => {
    const tables = (await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    )) as Array<{ table_name: string }>;
    for (const { table_name: table } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
  };
  const marks = async () =>
    (
      (await owner.$queryRawUnsafe(
        `SELECT "PRINT_TYPE" t,"PRINT_FILE" f,"PRINT_SET_A" a FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
          ORDER BY "PRINT_TYPE","PRINT_FILE"`,
        TENANT,
      )) as Array<{ t: string; f: string; a: string }>
    ).map((r) => `${r.t}/${r.f}/${r.a}`);

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    await wipe();
    await seedCompany(owner, TENANT, '01', { coName: 'New Print Co', lcCode: '01' });
  });
  afterAll(async () => {
    if (!owner) return;
    await wipe();
    await owner.$disconnect();
  });

  it('seeds the nine rows of the installer, each with its type, book type and default mark', async () => {
    expect(await marks()).toEqual([
      'QR/QrPrint10/Y',
      'RATE CUT/RateCutItmBill/Y',
      'SALES/SalesBillA4/Y',
      'SALES/SalesBillA4Gst/Y',
      'SALES/SalesBillHz/N',
      'SALES/SalesBillVr/N',
      'TAG/BarPrint10/Y',
      'TAG/BarSatoPrint/N',
      'WH SALES/WhSalesBill/Y',
    ]);
  });

  it('Tag Print opens with BarPrint10 selected (UT_TAG_PRINT.cs:4925-4957)', async () => {
    const setup = await tagPrintSetup(owner, scope);
    expect(setup).toMatchObject({
      files: ['BarPrint10', 'BarSatoPrint'],
      defaultFile: 'BarPrint10',
      qr: false,
    });
  });

  it('U267 Tag Print reads the TAG_DETL column setup: a new company hides GhtWt, Touch, West% and Fine (UT_TAG_PRINT.cs:2035-2052)', async () => {
    const setup = await tagPrintSetup(owner, scope);
    const shown = (name: string) => setup.columns.find((c) => c.name === name)?.visible;
    // The installer's company 01 rows (COL_MAST.json, copied by MS_YEAR.cs:1571-1572): the four are YES_NO = 'N'.
    expect(['GhtWt', 'Touch', 'West%', 'Fine'].map(shown)).toEqual([false, false, false, false]);
    expect(
      ['Counter', 'Design', 'Size', 'Pcs', 'LbrRate', 'LbrAmt', 'OthAmt', 'Mrp'].map(shown),
    ).toEqual(Array(8).fill(true));
    expect(setup.columns.every((c) => typeof c.newName === 'string')).toBe(true);
  });

  it('with QR_CODE_GEN on the list is the QR files and QrPrint10 is selected', async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "QR_CODE_GEN"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    try {
      expect(await tagPrintSetup(owner, scope)).toMatchObject({
        qr: true,
        files: ['QrPrint10'],
        defaultFile: 'QrPrint10',
      });
    } finally {
      await owner.$executeRawUnsafe(
        `UPDATE "CO_SET_NEW" SET "QR_CODE_GEN"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        TENANT,
      );
    }
  });

  it('the Sales book (BOOK_TYPE T) lists SalesBillA4Gst, selected, from the company itself', async () => {
    const list = await salePrintFiles(owner, { ...scope, coBook: 'SL' });
    expect(list).toEqual({
      files: ['', 'SalesBillA4Gst'],
      selected: 'SalesBillA4Gst',
      fromCompany: '01',
      duplicate: false, // CO_SET.DUP_PRINT, the Duplicate tick of MS_PRINT
    });
  });

  it('Set takes a listed file and a name the company lacks is still "Unknown print file:"', async () => {
    const set = await tagPrintSetDefault(owner, scope, 'BarSatoPrint');
    expect(set).toEqual({ defaultFile: 'BarSatoPrint', message: 'Tag Print Report Default Set' });
    expect(await marks()).toContain('TAG/BarPrint10/N');
    expect(await marks()).toContain('TAG/BarSatoPrint/Y');
    await expect(tagPrintSetDefault(owner, scope, 'NoSuchFile')).rejects.toThrow(
      'Unknown print file: NoSuchFile',
    );
  });
});
