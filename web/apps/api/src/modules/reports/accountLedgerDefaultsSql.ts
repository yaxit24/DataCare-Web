import { quoteIdent } from '../security/sql.js';
import type { Tx } from '../shared/txBudget.js';

/**
 * The raw reads behind the Ledger Report's form defaults (desktop RP_LEDR_Load), kept in one reviewed module
 * (engineering-standards section 5): every value is a bound parameter and the one interpolated identifier comes from
 * the allow-list below, quoted by security/sql.ts. Each statement scopes by tenant explicitly as well as by RLS.
 */

/** The AC_MAST columns of the City, Area and State drop-downs (RP_LEDR.cs:4476-4543): the only identifiers used. */
export const MASTER_LIST_COLUMNS = {
  cities: 'AC_CITY',
  areas: 'AC_AREA',
  states: 'AC_STATE',
} as const;
export type MasterList = keyof typeof MASTER_LIST_COLUMNS;

/** `YEAR_MAST.OP_DATE` of the session year (RP_LEDR.cs:4595 `MOp_dt`), as `YYYY-MM-DD`, or null without a row. */
export async function selectYearOpening(
  tx: Tx,
  scope: { tenantId: string; coCode: string; coYear: string },
): Promise<string | null> {
  const rows = await tx.$queryRawUnsafe<Array<{ opening: string | null }>>(
    `SELECT "OP_DATE"::date::text AS opening FROM "YEAR_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2 AND "CO_YEAR"=$3 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.coYear,
  );
  return rows[0]?.opening ?? null;
}

/** `CO_MAST.METAL_TYPE` of the company (MS_OPNCOMP.cs:481-485), blank or null when unset. */
export async function selectCompanyMetal(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<string | null> {
  const rows = await tx.$queryRawUnsafe<Array<{ metal: string | null }>>(
    `SELECT "METAL_TYPE" AS metal FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return rows[0]?.metal ?? null;
}

/** `CO_MAST.WORK_TYPE` (MS_OPNCOMP.cs:476), upper-cased and trimmed. */
export async function selectCompanyWorkType(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<string> {
  const rows = await tx.$queryRawUnsafe<Array<{ v: string | null }>>(
    `SELECT "WORK_TYPE" AS v FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return String(rows[0]?.v ?? '')
    .trim()
    .toUpperCase();
}

/** `CO_SET.LDR_SUMM` (MS_OPNCOMP.cs:685): `Y` ticks "Vch Summ" on open (RP_LEDR.cs:4546-4549). */
export async function selectLedgerSummarySetting(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<string | null> {
  const rows = await tx.$queryRawUnsafe<Array<{ summ: string | null }>>(
    `SELECT "LDR_SUMM" AS summ FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return rows[0]?.summ ?? null;
}

/** The distinct non-blank trimmed values of one allow-listed AC_MAST column of the company, sorted. */
export async function selectDistinctMasterValues(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
  list: MasterList,
): Promise<string[]> {
  const column = quoteIdent(MASTER_LIST_COLUMNS[list]);
  const rows = await tx.$queryRawUnsafe<Array<{ v: string | null }>>(
    `SELECT DISTINCT trim(${column}) AS v FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2 AND trim(coalesce(${column},''))<>'' ORDER BY 1`,
    scope.tenantId,
    scope.coCode,
  );
  return rows.map((r) => String(r.v ?? ''));
}

/** `CO_SET_NEW.SILVER_THREE_DIGIT` (MS_OPNCOMP.cs:1021, blank read as 'N' :1249), upper-cased and trimmed. */
export async function selectSilverThreeDigit(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<string> {
  const rows = await tx.$queryRawUnsafe<Array<{ v: string | null }>>(
    `SELECT "SILVER_THREE_DIGIT" AS v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return String(rows[0]?.v ?? '')
    .trim()
    .toUpperCase();
}

/** `CO_SET_NEW.RPT_TOT_SHOW` (MsRptTotShow, blank is not 'Y'), upper-cased and trimmed. */
export async function selectReportTotalShow(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
): Promise<string> {
  const rows = await tx.$queryRawUnsafe<Array<{ v: string | null }>>(
    `SELECT "RPT_TOT_SHOW" AS v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return String(rows[0]?.v ?? '')
    .trim()
    .toUpperCase();
}
