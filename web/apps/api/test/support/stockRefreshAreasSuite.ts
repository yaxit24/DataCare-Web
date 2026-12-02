import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildAreaRowsTx, stockSettingsTx } from '../../src/modules/utilities/stockRefresh.js';
import { STOCK_AREAS, STOCK_COLUMNS } from '../../src/modules/utilities/stockRefreshSpecs.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * One independent fixture for each area of the Stock check other than Sales and Purchase (WP-D3F, G109 item 3), as a
 * suite run once with the API process in UTC and once in Asia/Kolkata. Each case saves source lines with a distinct
 * value in every column, and the MAIN_STOCK rows it expects are written out by hand from the desktop's INSERT ... SELECT
 * (`Ac_Stock.cs`, the line of each row) and the corrections the Stock button makes to the rebuilt rows
 * (`MS_UPDATE.cs:2829`, `:2830`, `:3047`). They are never read from the check's own output. Nothing here writes stock.
 *
 * A row is written as its 49 values in the INSERT's column order (STOCK_COLUMNS), `|` between them, in three parts:
 * the key and identity (CO_CODE..ITM_SIGN), the quantities and values (ITM_QTY..NET_AMT), and the karigar values and
 * the rest (KR_NWT..ITM_DISC). The books carry data type B and every line A, so B.DATA_TYPE, A.DATA_TYPE and the
 * constant 'A' can be told apart where a line has a data type.
 */
export function stockRefreshAreasSuite(T: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  const y = 2026;
  const YEAR = `${y}-${y + 1}`;
  const D = `${y}-06-10`;
  const STK = `${y}-06-12`;
  /** MOp_dt.AddDays(-1): the item opening is dated the day before the year opens (Ac_Stock.cs:15). */
  const EVE = `${y}-03-31`;
  const scope = { tenantId: T, coCode: '01', lcCode: '01', coYear: YEAR };

  // BOOK_DATA: code, MAIN_BOOK, BOOK_INOUT, BOOK_SNAME
  const BOOKS: Array<[string, string, string, string]> = [
    ['SR', 'SALES RETURNE', 'I', 'SRT'],
    ['WS', 'WH SALES', 'O', 'WHS'],
    ['TS', 'TOUR SALES', 'O', 'TRS'],
    ['WR', 'WH RTN', 'I', 'WHR'],
    ['SO', 'SALES ORDER', 'I', 'SOR'],
    ['OC', 'ORDER CANCEL', 'I', 'OCN'],
    ['PT', 'PURC RETURN', 'O', 'PRT'],
    ['AI', 'APR ISU', 'O', 'TUR'],
    ['AR', 'APR RTN', 'I', 'TRR'],
    ['000', 'OPSTK', 'I', 'IOP'],
    ['TG', 'TAG GEN', 'I', 'TGN'],
    ['TC', 'TAG CANCEL', 'O', 'TGC'],
    ['TT', 'TAG TRFR', 'O', 'TTR'],
  ];

  (run ? describe : describe.skip)(
    'Data Refresh stock check: a hand-derived fixture per area',
    () => {
      const owner = new PrismaClient({
        datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
      });
      const runtime = new PrismaClient();

      const columnsOf = new Map<string, Set<string>>();
      async function ins(table: string, row: Record<string, unknown>) {
        if (!columnsOf.has(table)) {
          const cols: any[] = await owner.$queryRawUnsafe(
            `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
            table,
          );
          columnsOf.set(table, new Set(cols.map((c) => c.column_name)));
        }
        const keys = Object.keys(row).filter((k) => columnsOf.get(table)!.has(k));
        await withTenant(owner, T, (tx: any) =>
          tx.$executeRawUnsafe(
            `INSERT INTO "${table}"(tenant_id,${keys.map((k) => `"${k}"`).join(',')}) VALUES ($1,${keys.map((_, i) => `$${i + 2}`).join(',')})`,
            T,
            ...keys.map((k) => row[k]),
          ),
        );
      }
      const wipe = async () => {
        const tables: any[] = await owner.$queryRawUnsafe(
          `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
        );
        await withTenant(owner, T, async (tx: any) => {
          await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
          for (const { table_name } of tables)
            await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, T);
        });
      };
      beforeAll(async () => {
        assertIsolatedTestDatabase();
        await wipe();
      });
      beforeEach(async () => {
        await wipe();
        await ins('CO_SET', { CO_CODE: '01' });
        await ins('YEAR_MAST', { CO_CODE: '01', CO_YEAR: YEAR, OP_DATE: `${y}-04-01` });
        for (const [code, main, inout, sname] of BOOKS)
          await ins('BOOK_DATA', {
            CO_CODE: '01',
            LC_CODE: '01',
            CO_BOOK: code,
            BOOK_NAME: main,
            BOOK_SNAME: sname,
            MAIN_BOOK: main,
            BOOK_INOUT: inout,
            CUR_USE: 'Y',
            DATA_TYPE: 'B',
          });
      });
      afterAll(async () => {
        await wipe();
        await runtime.$disconnect();
        await owner.$disconnect();
      });

      /** A source line of voucher 00001 with a distinct value in each column; a table keeps the columns it has. */
      const line = (book: string, extra: Record<string, unknown> = {}) => ({
        CO_CODE: '01',
        LC_CODE: '01',
        CO_YEAR: YEAR,
        CO_BOOK: book,
        VCH_NO: '00001',
        SR_NO: 3,
        OLD_SRNO: 3,
        VCH_DATE: D,
        STK_DATE: STK,
        VCH_TIME: `${D} 10:30:00`,
        AC_CODE: 'CUST',
        IT_CODE: 'G',
        TAG_NO: 'TAG001',
        VCH_SRNO: 77,
        TBL_CODE: '002',
        ITM_PCS: 4,
        ITM_GWT: 10.5,
        ITM_NWT: 10.25,
        TAG_GWT: 0,
        TAG_NWT: 0,
        ITM_TOUCH: 91.6,
        ITM_WEST_PRC: 0.75,
        ITM_FINE: 9.466,
        ITM_RATE: 6100,
        ITM_AMT: 62525,
        LBR_RATE: 12,
        LBR_AMT: 123,
        OTH_AMT: 7,
        ITM_MRP: 8,
        NET_AMT: 62655,
        KR_NET_WT: 10.2,
        KR_NWT: 10.15,
        KR_TOUCH: 92.5,
        KR_WEST_PRC: 1.25,
        KR_FINE: 9.562,
        KR_LBR_AMT: 31,
        KR_OTH_AMT: 32,
        KR_COST: 33000,
        TAG_COST: 34000,
        EMP_CODE: 'E1',
        DESIGN_NO: 'D1',
        ITM_SIZE: 'S2',
        ITM_REMARK: 'RMK',
        ITM_GHT_PRC: 3.5,
        ITM_LOT: 'L1',
        MAIN_USER: 'u1',
        DATA_TYPE: 'A',
        WITH_STOCK: 'Y',
        ISU_NO: '',
        ITM_SIGN: '-',
        TRFR_IT_CODE: '',
        TAG_STK_LESS: 'Y',
        ...extra,
      });

      /** A desktop MAIN_STOCK row: its 49 values in the INSERT's column order, `|` between them. */
      const desktop = (...parts: string[]): Record<string, string> => {
        const cells = parts.join('|').split('|');
        if (cells.length !== STOCK_COLUMNS.length)
          throw new Error(
            `${cells.length} values, not ${STOCK_COLUMNS.length}: ${parts.join('|')}`,
          );
        return Object.fromEntries(STOCK_COLUMNS.map((c, i) => [c, cells[i]!]));
      };
      /** The MAIN_STOCK rows the check builds for a voucher, in the same form, by SR_NO and then ISR_NO. */
      const built = async (area: string, voucher: string) => {
        const rows: any[] = await withTenant(runtime, T, async (tx: any) => {
          const settings = await stockSettingsTx(tx, scope);
          const a = STOCK_AREAS.find((x) => x.id === area)!;
          return (await buildAreaRowsTx(tx, a, scope, settings)).get(voucher) ?? [];
        });
        return rows
          .filter((r) => r.__table === 'MAIN_STOCK')
          .map((r) =>
            Object.fromEntries(STOCK_COLUMNS.map((c) => [c, r[c] == null ? 'NULL' : String(r[c])])),
          )
          .sort((a, b) => Number(a.SR_NO) - Number(b.SR_NO) || Number(a.ISR_NO) - Number(b.ISR_NO));
      };

      it('Sales Return: the sold line goes out and the returned line comes in (Ac_Stock.cs:246, :248)', async () => {
        await ins('SL_DETL', line('SR'));
        await ins('SL_DETL_RTN', line('SR', { SR_NO: 1, OLD_SRNO: 1 }));
        expect(await built('sales-return', 'SR/00001')).toEqual([
          // :246 SL_DETL: 'O','-', no wastage, no MRP, the karigar values of the line, B.DATA_TYPE, no lot.
          desktop(
            `01|01|${YEAR}|SR|00001|1|3|${D}|${D}|SRT|SALES RETURNE|CUST|G|TAG001|77|002|O|-`,
            '1|4|10.5|10.25|91.6|0|9.466|6100|62525|12|123|7|0|62655',
            `10.2|92.5|1.25|9.562|0|0|0|E1|${D}|u1|B|D1|S2||3.5||0`,
          ),
          // :248 SL_DETL_RTN: 'I','+', the line's own net, touch, wastage and fine as karigar values, its tag cost, its
          // own data type.
          desktop(
            `01|01|${YEAR}|SR|00001|2|1|${D}|${D}|SRT|SALES RETURNE|CUST|G|TAG001|77|002|I|+`,
            '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|0|62655',
            `10.25|91.6|0.75|9.466|0|0|34000|E1|${D}|u1|A|D1|S2||3.5||0`,
          ),
        ]);
      });

      it('Wholesale: issue, receipt, approval back, tour line and the tag-weight differences (Ac_Stock.cs:154-172)', async () => {
        // SL_TAG_WT_DIFF 'Y' adds the difference rows; OLD_GOLD_TYPE 'G' posts an old-metal line's gross as its net.
        await ins('CO_SET_NEW', { CO_CODE: '01', SL_TAG_WT_DIFF: 'Y', OLD_GOLD_TYPE: 'G' });
        // Line 1 is billed from an approval and its tag weighs more than it; line 2 weighs more than its tag.
        await ins(
          'RATE_CUT_ISU',
          line('WS', { SR_NO: 1, ISU_NO: 'A0001', TAG_GWT: 10.6, TAG_NWT: 10.3 }),
        );
        await ins(
          'RATE_CUT_ISU',
          line('WS', { SR_NO: 2, TAG_NO: 'TAG002', VCH_SRNO: 78, TAG_GWT: 10.4, TAG_NWT: 10.2 }),
        );
        await ins(
          'RATE_CUT_REC',
          line('WS', { SR_NO: 1, IT_CODE: 'OG', TAG_NO: 'N', VCH_SRNO: 0 }),
        );
        await ins('RATE_CUT_ISU', line('TS', { SR_NO: 1, TAG_NO: 'N', VCH_SRNO: 0 }));
        const issue = '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|8|62655';
        const zero = '0|0|0|0|0|0|0|0|0|0';
        expect(await built('wholesale', 'WS/00001')).toEqual([
          // :154 RATE_CUT_ISU 'S','-': the line's karigar values, its tag cost, SUBSTRING(MAIN_USER,1,15), its remark
          // as the description, its lot.
          desktop(
            `01|01|${YEAR}|WS|00001|1|1|${D}|${D}|WHS|WH SALES|CUST|G|TAG001|77|002|S|-`,
            issue,
            `10.2|92.5|1.25|9.562|0|0|34000|E1|${D}|u1|B|D1|S2|RMK|0|L1|0`,
          ),
          desktop(
            `01|01|${YEAR}|WS|00001|1|2|${D}|${D}|WHS|WH SALES|CUST|G|TAG002|78|002|S|-`,
            issue,
            `10.2|92.5|1.25|9.562|0|0|34000|E1|${D}|u1|B|D1|S2|RMK|0|L1|0`,
          ),
          // :156 RATE_CUT_REC 'P','+': tag 'N' serial 0; the old-metal net is the gross (10.5), while the karigar net
          // is the line's own net (10.25); no MRP, no cost, no lot.
          desktop(
            `01|01|${YEAR}|WS|00001|2|1|${D}|${D}|WHS|WH SALES|CUST|OG|N|0|002|P|+`,
            '1|4|10.5|10.5|91.6|0.75|9.466|6100|62525|12|123|7|0|62655',
            `10.25|91.6|0.75|9.466|0|0|0|E1|${D}|u1|B|D1|S2|RMK|0||0`,
          ),
          // :170 SR_NO 5, the tag above the line: serial 111, FORMAT(tag - line, '0.000') = 0.1 and 0.05, all else 0.
          desktop(
            `01|01|${YEAR}|WS|00001|5|1|${D}|${D}|WHS|WH SALES|CUST|G|TAG001|111|002|O|-`,
            `0|0|0.1|0.05|${zero}`,
            `0|0|0|0|0|0|0||${D}|u1|B|D1|S2||0||0`,
          ),
          // :172 SR_NO 6, the line above the tag: serial 222, table '' (so '001', MS_UPDATE.cs:3047), 'I','+'.
          desktop(
            `01|01|${YEAR}|WS|00001|6|2|${D}|${D}|WHS|WH SALES|CUST|G|TAG002|222|001|I|+`,
            `0|0|0.1|0.05|${zero}`,
            `0|0|0|0|0|0|0||${D}|u1|B|D1|S2||0||0`,
          ),
          // :160 SR_NO 7, the approval line comes back: 'APRTN', 'I','+', no employee, data type 'A', its lot.
          desktop(
            `01|01|${YEAR}|WS|00001|7|1|${D}|${D}|APRTN|WH SALES|CUST|G|TAG001|77|002|I|+`,
            issue,
            `10.2|92.5|1.25|9.562|0|0|34000||${D}|u1|A|D1|S2|RMK|0|L1|0`,
          ),
        ]);
        // A tour sale's untagged line goes out (:154) and comes back in (:165, no lot).
        expect(await built('wholesale', 'TS/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|TS|00001|1|1|${D}|${D}|TRS|TOUR SALES|CUST|G|N|0|002|S|-`,
            issue,
            `10.2|92.5|1.25|9.562|0|0|34000|E1|${D}|u1|B|D1|S2|RMK|0|L1|0`,
          ),
          desktop(
            `01|01|${YEAR}|TS|00001|4|1|${D}|${D}|TRS|TOUR SALES|CUST|G|N|0|002|I|+`,
            issue,
            `10.2|92.5|1.25|9.562|0|0|34000|E1|${D}|u1|B|D1|S2|RMK|0||0`,
          ),
        ]);
      });

      it('Wholesale Return: the untagged and the tagged line come in (Ac_Stock.cs:184, :186)', async () => {
        await ins('RATE_CUT_REC', line('WR', { SR_NO: 1, TAG_NO: 'N', VCH_SRNO: 0 }));
        await ins('RATE_CUT_REC', line('WR', { SR_NO: 2 }));
        const values = '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|0|62655';
        expect(await built('wholesale-return', 'WR/00001')).toEqual([
          // :184 untagged: the line's own net, touch, wastage and fine as karigar values.
          desktop(
            `01|01|${YEAR}|WR|00001|1|1|${D}|${D}|WHR|WH RTN|CUST|G|N|0|002|I|+`,
            values,
            `10.25|91.6|0.75|9.466|0|0|0|E1|${D}|u1|B|D1|S2|RMK|0||0`,
          ),
          // :186 tagged: the line's KR_NWT (not KR_NET_WT) and its karigar labour, other amount and cost.
          desktop(
            `01|01|${YEAR}|WR|00001|2|2|${D}|${D}|WHR|WH RTN|CUST|G|TAG001|77|002|I|+`,
            values,
            `10.15|92.5|1.25|9.562|31|32|33000|E1|${D}|u1|B|D1|S2|RMK|0||0`,
          ),
        ]);
      });

      it('Sales Order: the old-metal advance comes in and the tag kept for the order goes out (Ac_Stock.cs:93, :95)', async () => {
        const old = { IT_CODE: 'OG', ITM_PCS: 1, ITM_GWT: 5.5, ITM_NWT: 5.25, ITM_TOUCH: 80 };
        await ins(
          'SL_PR_DETL',
          line('SO', { ...old, SR_NO: 1, ITM_FINE: 4.2, ITM_RATE: 5500, NET_AMT: 23100 }),
        );
        // :93 reads only the advances dated in the year (A.VCH_DATE >= MOp_dt); :95 only lines with TAG_STK_LESS 'Y'.
        await ins('SL_PR_DETL', line('SO', { ...old, SR_NO: 2, VCH_DATE: `${y}-03-20` }));
        await ins('SL_ORD_DETL', line('SO'));
        await ins('SL_ORD_DETL', line('SO', { SR_NO: 4, TAG_NO: 'TAG002', TAG_STK_LESS: 'N' }));
        expect(await built('sales-order', 'SO/00001')).toEqual([
          // :93 SL_PR_DETL: tag 'N' serial 0, table '' (so '001'), 'P','+', the amount is the net amount, the karigar
          // values are the line's own, B.DATA_TYPE, no design or size.
          desktop(
            `01|01|${YEAR}|SO|00001|1|1|${D}|${D}|SOR|SALES ORDER|CUST|OG|N|0|001|P|+`,
            '1|1|5.5|5.25|80|0|4.2|5500|23100|0|0|0|0|23100',
            `5.25|80|0|4.2|0|0|0||${D}|u1|B||||0||0`,
          ),
          // :95 SL_ORD_DETL: 'O','-', no wastage, the MRP, the tag cost as karigar cost, data type 'A'.
          desktop(
            `01|01|${YEAR}|SO|00001|2|3|${D}|${D}|SOR|SALES ORDER|CUST|G|TAG001|77|002|O|-`,
            '1|4|10.5|10.25|91.6|0|9.466|6100|62525|12|123|7|8|62655',
            `10.2|92.5|1.25|9.562|0|0|34000|E1|${D}|u1|A|D1|S2||3.5||0`,
          ),
        ]);
      });

      it('Order Cancel: the cancelled line and its tag come back in (Ac_Stock.cs:617, :619)', async () => {
        await ins('BAR_CAN_DETL', line('OC'));
        await ins('BAR_DETL', line('OC', { SR_NO: 1, OLD_SRNO: 1 }));
        expect(await built('order-cancel', 'OC/00001')).toEqual([
          // :617 BAR_CAN_DETL: no wastage, MRP or net amount, B.DATA_TYPE, no ghat.
          desktop(
            `01|01|${YEAR}|OC|00001|1|3|${D}|${D}|OCN|ORDER CANCEL|CUST|G|TAG001|77|002|I|+`,
            '1|4|10.5|10.25|91.6|0|9.466|6100|62525|12|123|7|0|0',
            `10.2|92.5|1.25|9.562|0|0|0||${D}|u1|B|D1|S2||0||0`,
          ),
          // :619 BAR_DETL: the tag's stock date, wastage, MRP, karigar labour, other amount and cost, its data type.
          desktop(
            `01|01|${YEAR}|OC|00001|2|1|${D}|${STK}|OCN|ORDER CANCEL|CUST|G|TAG001|77|002|I|+`,
            '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|8|0',
            `10.2|92.5|1.25|9.562|31|32|33000||${D}|u1|A|D1|S2||3.5||0`,
          ),
        ]);
      });

      it('Purchase Return: every line goes out, with or without stock (Ac_Stock.cs:332)', async () => {
        await ins('PR_DETL', line('PT', { WITH_STOCK: 'N' }));
        expect(await built('purchase-return', 'PT/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|PT|00001|1|3|${D}|${D}|PRT|PURC RETURN|CUST|G|TAG001|77|002|O|-`,
            '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|0|62655',
            `10.25|91.6|0.75|9.466|0|0|0||${D}|u1|B|D1|S2||3.5||0`,
          ),
        ]);
      });

      it('Approval: an issue of the year goes out and a return comes in, keyed by the line (Ac_Stock.cs:69, :82)', async () => {
        await ins('APR_DETL', line('AI'));
        // Apr_Isu_Stk reads only issues dated in the year (A.VCH_DATE >= MOp_dt).
        await ins('APR_DETL', line('AI', { SR_NO: 4, TAG_NO: 'TAG002', VCH_DATE: `${y}-03-20` }));
        await ins('APR_DETL', line('AR'));
        const values = '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|8|0';
        const rest = `10.2|92.5|1.25|9.562|0|0|0||${D}|u1|A|D1|S2||0||0`;
        // SR_NO is the line's, ISR_NO 1; no employee, data type 'A'.
        expect(await built('approval', 'AI/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|AI|00001|3|1|${D}|${D}|TUR|APR ISU|CUST|G|TAG001|77|002|O|-`,
            values,
            rest,
          ),
        ]);
        expect(await built('approval', 'AR/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|AR|00001|3|1|${D}|${D}|TRR|APR RTN|CUST|G|TAG001|77|002|I|+`,
            values,
            rest,
          ),
        ]);
      });

      it('Tag Opening: an opening tag, generated tags and the stock item they come from (Ac_Stock.cs:29, :31, :33)', async () => {
        await ins('BAR_DETL', line('000'));
        await ins('BAR_DATA', {
          ...line('TG'),
          STK_IT_CODE: 'GS',
          VCH_TIME: `${D} 11:00:00`,
          MAIN_USER: 'u9',
        });
        await ins('BAR_DETL', line('TG', { SR_NO: 1, OLD_SRNO: 1 }));
        await ins(
          'BAR_DETL',
          line('TG', {
            SR_NO: 2,
            OLD_SRNO: 2,
            TAG_NO: 'TAG002',
            VCH_SRNO: 78,
            ITM_PCS: 1,
            ITM_GWT: 2,
            ITM_NWT: 1.9,
            ITM_FINE: 1.71,
            KR_NET_WT: 1.9,
            KR_FINE: 1.7,
          }),
        );
        const rest = `92.5|1.25|9.562|31|32|33000||${D}|u1|A|D1|S2||3.5||0`;
        // :29 'TAGOP' / 'TAG OPBL', no account, the tag's stock date, 'P','+', its MRP, no net amount, its data type.
        expect(await built('tag-opening', '000/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|000|00001|3|1|${D}|${STK}|TAGOP|TAG OPBL||G|TAG001|77|002|P|+`,
            '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|8|0',
            `10.2|${rest}`,
          ),
        ]);
        expect(await built('tag-opening', 'TG/00001')).toEqual([
          // :33 SR_NO 0 ISR_NO 3: the voucher's stock item goes out with the sums of its tags (pieces 4 + 1, gross
          // 10.5 + 2, net 10.25 + 1.9, fine 9.466 + 1.71, karigar net 10.2 + 1.9, karigar fine 9.562 + 1.7), dated,
          // timed and owned by the voucher, table '' (so '001'), B.DATA_TYPE.
          desktop(
            `01|01|${YEAR}|TG|00001|0|3|${D}|${D}|TGN|TAG GEN||GS|N|0|001|O|-`,
            '1|5|12.5|12.15|0|0|11.176|0|0|0|0|0|0|0',
            `12.1|0|0|11.262|0|0|0||${D}|u9|B||||0||0`,
          ),
          // :31 ISR_NO 2: each generated tag comes in under the book's short name and main book.
          desktop(
            `01|01|${YEAR}|TG|00001|1|2|${D}|${STK}|TGN|TAG GEN||G|TAG001|77|002|I|+`,
            '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|8|0',
            `10.2|${rest}`,
          ),
          desktop(
            `01|01|${YEAR}|TG|00001|2|2|${D}|${STK}|TGN|TAG GEN||G|TAG002|78|002|I|+`,
            '1|1|2|1.9|91.6|0.75|1.71|6100|62525|12|123|7|8|0',
            `1.9|92.5|1.25|1.7|31|32|33000||${D}|u1|A|D1|S2||3.5||0`,
          ),
        ]);
      });

      it('Tag Cancel: the line moves by its sign, a transfer brings its item in (Ac_Stock.cs:55, :57)', async () => {
        await ins('BAR_CAN_DETL', line('TC'));
        // A tag number of 5 characters or fewer is 'N' first (MS_UPDATE.cs:2752).
        await ins('BAR_CAN_DETL', line('TT', { TAG_NO: 'T12', TRFR_IT_CODE: 'S' }));
        const values = '1|4|10.5|10.25|91.6|0.75|9.466|6100|62525|12|123|7|8|0';
        const rest = `10.2|92.5|1.25|9.562|0|0|0||${D}|u1|B|D1|S2||0|L1|0`;
        // :55 no account, TR_TYPE from the sign ('-' is 'O'), no karigar amounts, B.DATA_TYPE, the line's lot.
        expect(await built('tag-cancel', 'TC/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|TC|00001|3|1|${D}|${D}|TGC|TAG CANCEL||G|TAG001|77|002|O|-`,
            values,
            rest,
          ),
        ]);
        expect(await built('tag-cancel', 'TT/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|TT|00001|3|1|${D}|${D}|TTR|TAG TRFR||G|N|77|002|O|-`,
            values,
            rest,
          ),
          // :57 ISR_NO 2: the transfer's item comes in untagged, table '001', with weights and fine but no amounts.
          desktop(
            `01|01|${YEAR}|TT|00001|3|2|${D}|${D}|TTR|TAG TRFR||S|N|0|001|I|+`,
            '1|4|10.5|10.25|91.6|0.75|9.466|0|0|0|0|0|0|0',
            `10.2|92.5|1.25|9.562|0|0|0||${D}|u1|B|D1|S2||0||0`,
          ),
        ]);
      });

      it('Item Opening: lines of data type A and B, dated the day before the year opens (Ac_Stock.cs:16, :18)', async () => {
        await ins('ITM_OPBL', line('000', { SR_NO: 1 }));
        await ins('ITM_OPBL', line('000', { SR_NO: 2, IT_CODE: 'S', DATA_TYPE: 'B' }));
        // The pieces are also the quantity; no wastage, labour rate or MRP; the karigar values are the line's own net,
        // touch, fine, labour, other amount and net amount; account '00000', tag 'N', table '' (so '001').
        const values = '4|4|10.5|10.25|91.6|0|9.466|6100|62525|0|123|7|0|62655';
        expect(await built('item-opening', '000/00001')).toEqual([
          desktop(
            `01|01|${YEAR}|000|00001|1|1|${EVE}|${EVE}|ITOBL|ITM OPBL|00000|G|N|0|001|P|+`,
            values,
            `10.25|91.6|0|9.466|123|7|62655||${EVE}|u1|A||||0||0`,
          ),
          desktop(
            `01|01|${YEAR}|000|00001|2|2|${EVE}|${EVE}|ITOBL|ITM OPBL|00000|S|N|0|001|P|+`,
            values,
            `10.25|91.6|0|9.466|123|7|62655||${EVE}|u1|B||||0||0`,
          ),
        ]);
      });
    },
  );
}
