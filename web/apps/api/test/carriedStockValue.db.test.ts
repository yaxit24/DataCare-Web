import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, withTenant } from '@datacare/db';
import { carryItemStock } from '../src/modules/ops/balanceTransfer.js';
import { yearEndPreview } from '../src/modules/ops/yearEnd.js';
import { closingStockValuation } from '../src/modules/reports/closingStock.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';

/**
 * B321: a year's stock is its own rows and the opening it was carried with. The desktop's Trading_Stock lists the groups
 * of the year's MAIN_STOCK (`WHERE A.CO_YEAR = MCo_year`, Ac_Final.cs:40), and there the carried opening is rows of that
 * year (Ac_Stock.cs:11-29). In the web the carry posts no stock row, so a group that only stands in stock from last year
 * was missing from the Balance Sheet, and Year-End Close showed a stock fine of 0 for a year without movement.
 */
(RUN ? describe : describe.skip)('closing stock of a year that opened with a carry (B321)', () => {
  const prisma = new PrismaClient();
  const tenantId = 'carried-stock-value';
  const CO = '01';
  const YEARS = [
    ['2024-2025', '2024-04-01', '2025-03-31'],
    ['2025-2026', '2025-04-01', '2026-03-31'],
    ['2026-2027', '2026-04-01', '2027-03-31'],
    ['2027-2028', '2027-04-01', '2028-03-31'],
  ] as const;
  const TABLES = 'MAIN_STOCK ITM_OPBL ITEM_MAST GROUP_MAST BAL_GR CO_SET_NEW YEAR_MAST CO_MAST';

  const run = <T>(fn: (tx: any) => Promise<T>) => withTenant(prisma, tenantId, fn);
  const add = (table: string, values: Record<string, unknown>) =>
    run((tx) => {
      const cols = Object.keys(values);
      return tx.$executeRawUnsafe(
        `INSERT INTO "${table}"(tenant_id,${cols.map((c) => `"${c}"`).join(',')})
         VALUES ($1,${cols.map((c, i) => `$${i + 2}${/_DATE$/.test(c) && table === 'MAIN_STOCK' ? '::date' : ''}`).join(',')})`,
        tenantId,
        ...Object.values(values),
      );
    });
  const clean = () =>
    run(async (tx: any) => {
      for (const t of TABLES.split(' '))
        await tx.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id=$1`, tenantId);
    });
  const stock = (values: Record<string, unknown>) =>
    add('MAIN_STOCK', {
      CO_CODE: CO,
      LC_CODE: '01',
      CO_YEAR: YEARS[0][0],
      CO_BOOK: 'PUR',
      VCH_NO: '1',
      SR_NO: 1,
      VCH_DATE: '2024-06-01',
      TAG_NO: 'N',
      TR_TYPE: 'P',
      ITM_SIGN: '+',
      ITM_PCS: 1,
      ITM_MRP: 0,
      ...values,
    });
  const sheet = (year: number, lcCode?: string) =>
    closingStockValuation(
      prisma,
      { tenantId, coCode: CO, coYear: YEARS[year]![0], ...(lcCode ? { lcCode } : {}) },
      { closingDate: YEARS[year]![2], goldRate: 70000, silverRate: 0 },
    );
  const fineOf = async (year: number) =>
    (
      await yearEndPreview(prisma, {
        scope: { tenantId, coCode: CO, lcCode: '01' } as any,
        fromYear: YEARS[year]![0],
      })
    ).closingStockFine;
  const carry = (year: number) =>
    carryItemStock(
      prisma,
      { tenantId, coCode: CO, lcCode: '01', coYear: YEARS[year]![0] } as any,
      { toYear: YEARS[year + 1]![0], mainUser: 'TEST' } as any,
    );

  beforeAll(async () => {
    await clean();
    await add('CO_MAST', { CO_CODE: CO, CO_NAME: 'Carry Jewellers' });
    await add('CO_SET_NEW', { CO_CODE: CO, PROFIT_RPT_TYPE: 'F' });
    for (const [year, op, cl] of YEARS)
      await add('YEAR_MAST', { CO_CODE: CO, CO_YEAR: year, OP_DATE: op, CL_DATE: cl });
    for (const [code, fine] of [
      ['GA', '10.000'],
      ['GB', '4.000'],
    ]) {
      await add('BAL_GR', {
        CO_CODE: CO,
        TRAD_TYPE: code,
        TRAD_NAME: `Group ${code}`,
        IT_TYPE: 'G',
        AVG_FINE: fine,
        AVG_AMT: '0',
        CLG_AC: `CLG${code}`,
        CLOSING_AC: `CLO${code}`,
      });
      await add('ITEM_MAST', {
        CO_CODE: CO,
        IT_CODE: `IT${code}`,
        IT_NAME: code,
        IT_TYPE: 'G',
        TRAD_TYPE: code,
      });
    }
    // Year 1: 10 g of untagged GA at touch 92 and one tag of 4 g of GB.
    await stock({
      IT_CODE: 'ITGA',
      ITM_GWT: 10,
      ITM_NWT: 10,
      ITM_FINE: 9.2,
      KR_NWT: 10,
      KR_FINE: 9.2,
    });
    await stock({
      IT_CODE: 'ITGB',
      SR_NO: 2,
      TAG_NO: 'T1',
      VCH_SRNO: 7,
      ITM_GWT: 4,
      ITM_NWT: 4,
      ITM_FINE: 4,
    });
  });
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
  });

  it('values both groups in the first year', async () => {
    const r = await sheet(0);
    expect(r.rows.map((x) => [x.code, x.value, x.clNwt])).toEqual([
      ['GA', 70000, 10],
      ['GB', 28000, 4],
    ]);
    expect(await fineOf(0)).toBe(13.2);
  });

  it('a group that only stands in stock from last year keeps its value on the Balance Sheet', async () => {
    await carry(0);
    // Year 2 has no stock row of its own at all: 98,000 was missing.
    for (const lc of [undefined, '01']) {
      const r = await sheet(1, lc);
      expect(r.rows.map((x) => [x.code, x.value, x.clNwt])).toEqual([
        ['GA', 70000, 10],
        ['GB', 28000, 4],
      ]);
      expect(r.total).toBe(98000);
    }
    expect((await sheet(1, '02')).total).toBe(0);
  });

  it('B327: a carried tag opens with its own weights and amounts, not its last stock row (Ac_Stock.cs:22-29)', async () => {
    const tag = { CO_CODE: CO, LC_CODE: '01', IT_CODE: 'ITGB', TAG_NO: 'T1', VCH_SRNO: 7 };
    await add('BAR_DETL', { ...tag, ITM_PCS: 1, ITM_GWT: 3, ITM_NWT: 2.5, ITM_FINE: 2.5 });
    try {
      expect((await sheet(1)).rows.map((x) => [x.code, x.clNwt])).toEqual([
        ['GA', 10],
        ['GB', 2.5],
      ]);
      expect(await fineOf(1)).toBe(11.7);
      // The year the tag moved in keeps its own rows.
      expect(await fineOf(0)).toBe(13.2);
    } finally {
      await run((tx: any) =>
        tx.$executeRawUnsafe(`DELETE FROM "BAR_DETL" WHERE tenant_id=$1`, tenantId),
      );
    }
  });

  it('Year-End Close shows the carried fine: carry, no movement, carry again', async () => {
    // The carry writes net 10 at the average touch 92 (G42): 9.2, and the tag stands with its own 4.
    expect(await fineOf(1)).toBe(13.2);
    await carry(1);
    expect(await fineOf(2)).toBe(13.2);
    // Year 3 sells the tag: its own rows and the opening are counted once each.
    await stock({
      CO_YEAR: YEARS[2][0],
      CO_BOOK: 'SAL',
      VCH_DATE: '2026-07-01',
      TR_TYPE: 'S',
      ITM_SIGN: '-',
      IT_CODE: 'ITGB',
      TAG_NO: 'T1',
      VCH_SRNO: 7,
      ITM_GWT: 4,
      ITM_NWT: 4,
      ITM_FINE: 4,
    });
    expect(await fineOf(2)).toBe(9.2);
    await carry(2);
    expect(await fineOf(3)).toBe(9.2);
    expect((await sheet(3)).rows.map((x) => x.code)).toEqual(['GA']);
  });
});
