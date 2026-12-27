/** WP-53 S5, layer L3: the web's own reports against the totals of the desktop. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accountLedgerReport } from '../src/modules/reports/accountLedgerReport.js';
import { stockSummary } from '../src/modules/reports/stockReport/index.js';
import { tagStockReport } from '../src/modules/reports/tagStock.js';
import { nextVoucherNo } from '../src/modules/vouchers/numbering.js';
import { FIGURES_FILE, FIGURES_KIND } from '../../../tools/cutover/figures.mjs';
import { clearTrial } from '../../../tools/cutover/load.mjs';
import { compareScreens } from '../../../tools/cutover/screens.mjs';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'trial-screens-test';
const YEAR = '2024-2025';
const api = { accountLedgerReport, stockSummary, tagStockReport, nextVoucherNo };

(RUN ? describe : describe.skip)('the screens of a moved shop against the desktop totals', () => {
  let owner: PrismaClient;
  let app: PrismaClient;
  const folder = mkdtempSync(join(tmpdir(), 'cutover-screens-'));
  const key = (...parts: string[]) => JSON.stringify(parts);
  const at = ['00', YEAR];
  const ledger = (account: string, day: string, dr: string, cr: string) => [
    key(...at, account, day),
    key('1', dr, cr),
  ];
  const metal = (account: string, type: string, sign: string, weight: string) => [
    key(...at, account, type, sign),
    key('1', '0.0000', '0.0000', weight),
  ];
  const stock = (item: string, tagged: string, pcs: string, net: string) => [
    key(...at, item, '', tagged),
    key('1', pcs, net, net, net),
  ];
  // Written by hand from the rows below, as SQL Server adds them up.
  const desktop = () => ({
    kind: FIGURES_KIND,
    coCode: '01',
    figures: {
      ledgerPerDay: [
        ledger('P01', '2024-04-01', '1000.5000', '0.0000'),
        ledger('P01', '2024-04-02', '0.0000', '400.2500'),
        ledger('S01', '2024-04-01', '0.0000', '1000.5000'),
        ledger('CASH', '2024-04-02', '400.2500', '0.0000'),
        // After today: the summary does not have it yet.
        ledger('P01', '2099-01-01', '7.0000', '0.0000'),
      ],
      ledgerPerAccount: [
        metal('P01', 'G', '+', '12.3450'),
        metal('P01', 'G', '-', '2.0000'),
        metal('P01', 'S', '-', '100.0000'),
      ],
      // HID is an item the desktop leaves out of its Stock Report too.
      stockPerItem: [
        stock('GR', '1', '1.0000', '5.0000'),
        stock('GR', '0', '3.0000', '20.1250'),
        stock('HID', '0', '1.0000', '9.0000'),
      ],
      tagsInStock: [[key('00', 'GR00001', 'GR', '100404000001'), key('1', '1', '5', '5', '5')]],
    },
    vouchers: { SL_DATA: [[key(...at, '026'), key('2', '00007')]], PR_DATA: [] } as Record<
      string,
      string[][]
    >,
  });
  const compare = (figures: ReturnType<typeof desktop>) => {
    writeFileSync(join(folder, FIGURES_FILE), JSON.stringify(figures));
    return compareScreens({ app, tenant: TENANT, figures: folder, api, today: '2026-12-27' });
  };

  beforeAll(async () => {
    owner = new PrismaClient({ datasourceUrl: process.env.MIGRATE_DATABASE_URL! });
    app = new PrismaClient();
    await clearTrial({ owner, app, tenant: TENANT });
    const put = (table: string, rows: Record<string, unknown>[], placed = true) =>
      withTenant(app, TENANT, async (tx) => {
        for (const row of rows) {
          const all = {
            tenant_id: TENANT,
            CO_CODE: '01',
            ...(placed ? { LC_CODE: '00', CO_YEAR: YEAR } : {}),
            ...row,
          };
          const names = Object.keys(all).map((name) => `"${name}"`);
          await tx.$executeRawUnsafe(
            `INSERT INTO "${table}"(${names}) SELECT ${names} FROM jsonb_populate_record(NULL::"${table}",$1::jsonb)`,
            JSON.stringify(all),
          );
        }
      });
    await put('CO_SET', [{}], false);
    const leg = (LEDR_KEY: string, AC_CODE: string, VCH_DATE: string, rest: object) => ({
      ...{ LEDR_KEY, AC_CODE, VCH_DATE, CO_BOOK: '026', VCH_NO: '00001', BOOK_NAME: 'SALES' },
      ...rest,
    });
    await put('AC_DATA', [
      leg('1', 'P01', '2024-04-01', { DR_AMT: 1000.5, IT_TYPE: 'G', SIGN: '+', FINE_WT: 12.345 }),
      leg('2', 'S01', '2024-04-01', { CR_AMT: 1000.5 }),
      leg('3', 'P01', '2024-04-02', { CR_AMT: 400.25, IT_TYPE: 'G', SIGN: '-', FINE_WT: 2 }),
      leg('4', 'CASH', '2024-04-02', { DR_AMT: 400.25 }),
      leg('5', 'P01', '2024-04-02', { IT_TYPE: 'S', SIGN: '-', FINE_WT: 100 }),
      leg('6', 'P01', '2099-01-01', { DR_AMT: 7 }),
    ]);
    await put(
      'ITEM_MAST',
      [
        { IT_CODE: 'GR', IT_NAME: 'GOLD RING', IT_TYPE: 'G', STK_DISPLAY: 'Y' },
        { IT_CODE: 'HID', IT_NAME: 'HIDDEN', IT_TYPE: 'G', STK_DISPLAY: 'N' },
      ],
      false,
    );
    const move = (IT_CODE: string, TAG_NO: string, ITM_SIGN: string, pcs: number, net: number) => ({
      ...{ IT_CODE, TAG_NO, ITM_SIGN, ITM_PCS: pcs, ITM_GWT: net, ITM_NWT: net, ITM_FINE: net },
      ...{ CO_BOOK: '000', VCH_NO: '00001', VCH_DATE: '2024-04-01', TR_TYPE: 'P' },
      VCH_SRNO: TAG_NO === 'N' ? 0 : 100404000001,
    });
    await put('MAIN_STOCK', [
      move('GR', 'GR00001', '+', 1, 5),
      move('GR', 'N', '+', 4, 25.125),
      move('GR', 'N', '-', 1, 5),
      move('HID', 'N', '+', 1, 9),
    ]);
    await put('BAR_DETL', [
      {
        ...{ IT_CODE: 'GR', TAG_NO: 'GR00001', VCH_SRNO: 100404000001, SR_NO: 1, ITM_PCS: 1 },
        ...{ CO_BOOK: '000', VCH_NO: '00001', VCH_DATE: '2024-04-01', ITM_GWT: 5, ITM_NWT: 5 },
      },
    ]);
    const book = (CO_BOOK: string, MAIN_BOOK: string, BOOK_TBL_NAME: string) => ({
      ...{ LC_CODE: '00', CO_BOOK, MAIN_BOOK, BOOK_TBL_NAME },
    });
    await put(
      'BOOK_DATA',
      [book('026', 'SALES', 'SL_DATA'), book('041', 'PURCHASE', 'PR_DATA')],
      false,
    );
    await put('SL_DATA', [
      { CO_BOOK: '026', VCH_NO: '00001' },
      { CO_BOOK: '026', VCH_NO: '00007' },
    ]);
  });
  afterAll(async () => {
    await clearTrial({ owner, app, tenant: TENANT });
    await owner.$disconnect();
    await app.$disconnect();
    rmSync(folder, { recursive: true, force: true });
  });

  it('finds the same accounts, items, tags and next numbers', async () => {
    const { report, local } = await compare(desktop());
    expect(local).toEqual({});
    expect(report).toEqual({
      kind: 'datacare.cutover-screens/1',
      equal: true,
      years: 1,
      screens: {
        accountLedger: { desktop: 3, web: 3, different: 0 },
        stockReport: { desktop: 1, web: 1, different: 0, notShown: 1 },
        tagStock: { desktop: 1, web: 1, different: 0 },
        nextVoucher: { desktop: 2, web: 2, different: 0 },
      },
    });
  });

  it('names what a screen shows differently: a paisa, a milligram, a tag, a number', async () => {
    const other = desktop();
    other.figures.ledgerPerDay[2] = ledger('S01', '2024-04-01', '0.0000', '1000.5100');
    other.figures.ledgerPerAccount[0] = metal('P01', 'G', '+', '12.3460');
    other.figures.stockPerItem[1] = stock('GR', '0', '3.0000', '20.1260');
    other.figures.tagsInStock.push([key('00', 'GR00002', 'GR', '100404000002'), key('1', '1')]);
    other.vouchers.SL_DATA = [[key(...at, '026'), key('3', '00008')]];
    const { report, local } = await compare(other);
    expect(report.equal).toBe(false);
    const found = Object.fromEntries(
      Object.entries(report.screens).map(([name, { different }]) => [name, different]),
    );
    expect(found).toEqual({ accountLedger: 2, stockReport: 1, tagStock: 1, nextVoucher: 1 });
    expect(local.accountLedger?.[key(...at)]).toContainEqual({
      key: 'S01',
      desktop: ['1000.51', '0', '0'],
      web: ['1000.5', '0', '0'],
    });
    expect(local.nextVoucher?.[key(...at, '026')]).toEqual([
      { key: 'next', desktop: ['9'], web: ['8'] },
    ]);
  });
});
