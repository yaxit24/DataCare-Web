import { businessToday } from '../shared/businessClock.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { LedgerScope } from './accountLedgerShared.js';

/**
 * Form defaults of the Ledger Report (desktop RP_LEDR_Load and CLEAR_DATA).
 *
 *   From  the year's opening date (`mFromDt.Text = DC_Main.MOp_dt`, RP_LEDR.cs:4595, :4629)
 *   To    today (`mToDt.Text = DC_Main.MsSysDate`, RP_LEDR.cs:4596, :4630)
 *   metalType   CO_MAST.METAL_TYPE, a blank one is G (MS_OPNCOMP.cs:481-485). Only a silver company sees the
 *               "Gold Col Show" box, and its gold columns stay hidden until it is ticked (RP_LEDR.cs:4555-4558, :7005-7022)
 *   voucherSummary   CO_SET.LDR_SUMM = Y ticks "Vch Summ" on open (RP_LEDR.cs:4546-4549, MS_OPNCOMP.cs:685); it
 *                    decides whether a double click on an account opens the Voucher Summary or the Ledger Detail
 *                    (RP_LEDR.cs:6724-6736, :8113-8127)
 */
export interface AccountLedgerDefaults {
  fromDate: string;
  toDate: string;
  metalType: 'G' | 'S';
  voucherSummary: boolean;
  /** The City, Area and State drop-downs: the distinct non-blank values of AC_MAST, sorted (RP_LEDR.cs:4476-4543). */
  cities: string[];
  areas: string[];
  states: string[];
}

/**
 * The session year's opening date (`YEAR_MAST.OP_DATE`), or 1 April of the year the session year starts in when the
 * year has no row. Runs inside the caller's tenant-scoped transaction.
 */
export async function yearOpeningDate(tx: any, s: LedgerScope): Promise<string> {
  const rows: Array<{ opening: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "OP_DATE"::date::text AS opening FROM "YEAR_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2 AND "CO_YEAR"=$3 LIMIT 1`,
    s.tenantId,
    s.coCode,
    s.coYear ?? '',
  );
  const start = /^(\d{4})/.exec(s.coYear ?? '')?.[1] ?? businessToday().slice(0, 4);
  return rows[0]?.opening ?? `${start}-04-01`;
}

export async function accountLedgerDefaults(
  prisma: any,
  s: LedgerScope,
): Promise<AccountLedgerDefaults> {
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const fromDate = await yearOpeningDate(tx, s);
    const metal: Array<{ metal: string | null }> = await tx.$queryRawUnsafe(
      `SELECT "METAL_TYPE" AS metal FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
      s.tenantId,
      s.coCode,
    );
    const settings: Array<{ summ: string | null }> = await tx.$queryRawUnsafe(
      `SELECT "LDR_SUMM" AS summ FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
      s.tenantId,
      s.coCode,
    );
    const distinct = async (column: 'AC_CITY' | 'AC_AREA' | 'AC_STATE'): Promise<string[]> => {
      const rows: Array<{ v: string | null }> = await tx.$queryRawUnsafe(
        `SELECT DISTINCT trim("${column}") AS v FROM "AC_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"::text=$2 AND trim(coalesce("${column}",''))<>'' ORDER BY 1`,
        s.tenantId,
        s.coCode,
      );
      return rows.map((r) => String(r.v ?? ''));
    };
    return {
      fromDate,
      toDate: businessToday(),
      metalType: (String(metal[0]?.metal ?? '').trim() || 'G') === 'G' ? 'G' : 'S',
      voucherSummary: String(settings[0]?.summ ?? '').trim() === 'Y',
      cities: await distinct('AC_CITY'),
      areas: await distinct('AC_AREA'),
      states: await distinct('AC_STATE'),
    };
  });
}
