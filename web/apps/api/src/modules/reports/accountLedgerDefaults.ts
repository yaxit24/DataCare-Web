import { businessToday } from '../shared/businessClock.js';
import { withTxBudget, type Tx, type TxBudgetPrisma } from '../shared/txBudget.js';
import {
  selectCompanyMetal,
  selectCompanyWorkType,
  selectDistinctMasterValues,
  selectLedgerSummarySetting,
  selectReportTotalShow,
  selectSilverThreeDigit,
  selectYearOpening,
} from './accountLedgerDefaultsSql.js';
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
  /** CO_MAST.WORK_TYPE, a blank one is R (MS_OPNCOMP.cs:476-479); W relabels In Out as Ac Sale (RP_LEDR.cs:4590-4593). */
  workType: 'R' | 'W';
  /** The City, Area and State drop-downs: the distinct non-blank values of AC_MAST, sorted (RP_LEDR.cs:4476-4543). */
  cities: string[];
  areas: string[];
  states: string[];
  /**
   * CO_SET_NEW.SILVER_THREE_DIGIT = Y: the summary's silver columns read N3, else N2 (RP_LEDR.cs:5252, :5420-5424; U145).
   */
  silverWt3: boolean;
  /** CO_SET_NEW.RPT_TOT_SHOW = Y: a list opens on its last line (MsRptTotShow, RP_LEDR.cs:5039, :7255-7260, :8052-8057). */
  lastLine: boolean;
}

/**
 * The session year's opening date (`YEAR_MAST.OP_DATE`), or 1 April of the year the session year starts in when the
 * year has no row. Runs inside the caller's tenant-scoped transaction.
 */
export async function yearOpeningDate(tx: Tx, s: LedgerScope): Promise<string> {
  const opening = await selectYearOpening(tx, {
    tenantId: s.tenantId,
    coCode: s.coCode,
    coYear: s.coYear ?? '',
  });
  const start = /^(\d{4})/.exec(s.coYear ?? '')?.[1] ?? businessToday().slice(0, 4);
  return opening ?? `${start}-04-01`;
}

export async function accountLedgerDefaults(
  prisma: TxBudgetPrisma,
  s: LedgerScope,
): Promise<AccountLedgerDefaults> {
  return withTxBudget(prisma, s.tenantId, 'read', async (tx) => {
    const company = { tenantId: s.tenantId, coCode: s.coCode };
    const metal = await selectCompanyMetal(tx, company);
    const summary = await selectLedgerSummarySetting(tx, company);
    return {
      fromDate: await yearOpeningDate(tx, s),
      toDate: businessToday(),
      metalType: (String(metal ?? '').trim() || 'G') === 'G' ? 'G' : 'S',
      voucherSummary: String(summary ?? '').trim() === 'Y',
      workType: (await selectCompanyWorkType(tx, company)) === 'W' ? 'W' : 'R',
      cities: await selectDistinctMasterValues(tx, company, 'cities'),
      areas: await selectDistinctMasterValues(tx, company, 'areas'),
      states: await selectDistinctMasterValues(tx, company, 'states'),
      silverWt3: (await selectSilverThreeDigit(tx, company)) === 'Y',
      lastLine: (await selectReportTotalShow(tx, company)) === 'Y',
    };
  });
}
