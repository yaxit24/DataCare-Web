import { fiscalYearDates, formatDesktopDate, toIsoDate, yearCreateDefaults } from '@datacare/core';
import { businessTimeZone, businessWallClock } from '../shared/businessClock.js';
import { withTxBudget } from '../shared/txBudget.js';
import { CLONE_TEMPLATE_CO_CODE, cloneCompanyTx } from './companyClone.js';
import { yearsTx } from '../ops/balanceTransfer.js';
import { carryOpeningsTx } from '../ops/yearEnd.js';

/**
 * Financial-year master (desktop "Year Create", `MS_YEAR`): create a company year (YEAR_MAST: OP_DATE opening,
 * CL_DATE closing, YEAR_MONTH start month). First-year provisioning copies masters;
 * balances are carried separately by Balance TrFr. Additive; RLS-scoped.
 *
 * CL_DATE is the year's last day, not a "closed" flag: `MS_YEAR.cs:1035-1040` fills 01/04/yyyy and 31/03/yyyy+1
 * from the year code and `:1196`/`:1224` save it as entered. Every voucher writer bounds its date by OP_DATE and
 * CL_DATE (`vouchers/lifecycle.ts` `assertFiscalDateTx`), so a year without a closing date cannot post at all.
 * The desktop has no year close/reopen on this form; period locking is `CO_SET.LOCK_DATE` / `LAST_DAY_LOCK`.
 */
export interface YearRow {
  coYear: string;
  opDate: string | null;
  clDate: string | null;
  yearMonth: string;
}

export class YearValidationError extends Error {
  override name = 'YearValidationError';
}

export async function listYears(
  prisma: any,
  scope: { tenantId: string; coCode: string },
): Promise<YearRow[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT "CO_YEAR" y, "OP_DATE"::text od, "CL_DATE"::text cd, coalesce("YEAR_MONTH",'') ym FROM "YEAR_MAST" WHERE "CO_CODE"=$1 ORDER BY "CO_YEAR"`,
      scope.coCode,
    );
    return rows.map((r) => ({
      coYear: String(r.y ?? ''),
      opDate: r.od ? toIsoDate(r.od) : null,
      clDate: r.cd ? toIsoDate(r.cd) : null,
      yearMonth: String(r.ym ?? ''),
    }));
  });
}

/** What Year Create opens with: the company's alternate-year flag and the values for the shop's today. */
export interface YearCreateOpening {
  /**
   * The company counts alternate years (CO_MAST.ALTER_YEAR = 'Y', the desktop's MsAlterYear, MS_OPNCOMP.cs:475). The
   * screen shows the Start Month box only then (MS_YEAR.cs:884-893) and `createYear` builds the year code from it. It is
   * the company's own setting, so it is known before the company has a year row.
   */
  alternateYear: boolean;
  coYear: string;
  opDate: string;
  clDate: string;
  yearMonth: string;
}

/**
 * The values the Year Create form opens with (MS_YEAR_Load → CLEAR_DATA → BtnCancel_Click, MS_YEAR.cs:883, :917-919,
 * :993-1055): the financial year that contains today, by the shared kernel rule `yearCreateDefaults`. Today is the
 * shop's day (the desktop reads its own PC clock), taken in the business time zone at `instant` (now when omitted), so a
 * browser or server in another zone near 1 April cannot open the form in the wrong financial year (`shared/businessClock.ts`).
 */
export async function yearCreateOpening(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  instant?: Date,
  zone: string = businessTimeZone(),
): Promise<YearCreateOpening> {
  const alternateYear = await withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [company] = await tx.$queryRawUnsafe(
      'SELECT "ALTER_YEAR" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND deleted_at IS NULL',
      scope.tenantId,
      scope.coCode,
    );
    return company?.ALTER_YEAR === 'Y';
  });
  const [year, month] = businessWallClock(instant, zone).date.split('-').map(Number);
  return { alternateYear, ...yearCreateDefaults({ year: year!, month: month! }, alternateYear) };
}

/**
 * Resolve the year's opening and closing dates with the shared desktop rule (`@datacare/core`
 * `fiscalYearDates`, MS_YEAR.cs:1035-1043), throwing the operator-facing reason when it cannot.
 */
export function resolveYearDates(input: {
  coYear: string;
  opDate?: string;
  clDate?: string;
  yearMonth?: string;
}): { opDate: string; clDate: string; yearMonth: string } {
  const dates = fiscalYearDates(input);
  if (dates.error !== undefined) throw new YearValidationError(dates.error);
  return dates;
}

/** Year Create's answer for a year code the company already has (U160, MS_YEAR.cs:1389-1395). */
export const YEAR_ALREADY_EXISTS = 'Year Is Already Exist...Now ReOpen Sofware...';
/** BtnSave_Click on an existing year without the Edit right (MS_YEAR.cs:1146-1150). */
export const YEAR_NO_EDIT_RIGHT = 'You Have No Rights.....';

/**
 * B325: the dates may not touch another year of the company. Each desktop year is a database of its own, so MS_YEAR
 * checks nothing (MS_YEAR.cs:1140-1201); here the years share one, and two years with the same dates would both claim a
 * day's vouchers (desktop-adaptations.md "Year change: C14").
 */
async function refuseOverlapTx(
  tx: any,
  coCode: string,
  coYear: string,
  dates: { opDate: string; clDate: string },
): Promise<void> {
  const other = (await yearsTx(tx, coCode)).find(
    (y) =>
      y.coYear !== coYear &&
      y.opDate &&
      y.clDate &&
      y.opDate <= dates.clDate &&
      dates.opDate <= y.clDate,
  );
  if (other)
    throw new YearValidationError(
      `${formatDesktopDate(dates.opDate)} to ${formatDesktopDate(dates.clDate)} overlaps the year ${other.coYear} (${formatDesktopDate(other.opDate!)} to ${formatDesktopDate(other.clDate!)}). Type the Opening and Closing Date of the year ${coYear}.`,
    );
}

/**
 * Year Create's Save (BtnSave_Click, MS_YEAR.cs:1141-1397). A new year code inserts its YEAR_MAST row. A year code the
 * company already has (U160, coordinator decision 21 Dec: copy the desktop): DISPLAY_DATA put the form in edit mode
 * (:899-915), so Save needs the Edit right ("You Have No Rights.....", :1146-1150), then deletes the year's row and
 * writes it again with the typed Opening and Closing Date (:1170-1201) and answers "Year Is Already Exist...Now ReOpen
 * Sofware..." (:1391-1395) with no other question. `canUpdate` is the user's Edit right on the form (USER_SET FRM_EDIT).
 */
export async function createYear(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  input: {
    coYear: string;
    opDate?: string;
    clDate?: string;
    yearMonth?: string;
    oldMethod?: string;
    mainUser?: string;
  },
  options: { canUpdate?: boolean } = {},
): Promise<{ coYear: string; opDate: string; clDate: string; existed?: true; message?: string }> {
  let coYear = String(input.coYear ?? '').trim();
  if (!coYear) throw new YearValidationError('coYear is required');
  if (coYear.length > 9) throw new YearValidationError('year code is at most 9 characters');
  const dates = resolveYearDates({ ...input, coYear });
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    // Serialize duplicate checks and derive alternate-year mode from stored company configuration.
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `year-create:${scope.tenantId}:${scope.coCode}`,
    );
    const [company] = await tx.$queryRawUnsafe(
      'SELECT "ALTER_YEAR" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND deleted_at IS NULL',
      scope.tenantId,
      scope.coCode,
    );
    if (!company) throw new YearValidationError('Company is unavailable');
    const alternate = company.ALTER_YEAR === 'Y';
    if (alternate) coYear = coYear.slice(0, 4) + dates.yearMonth;
    await refuseOverlapTx(tx, scope.coCode, coYear, dates);
    const ex: any[] = await tx.$queryRawUnsafe(
      `SELECT count(*) FILTER (WHERE "CO_YEAR"=$2)::int n, count(*)::int years
         FROM "YEAR_MAST" WHERE "CO_CODE"=$1 AND tenant_id=$3`,
      scope.coCode,
      coYear,
      scope.tenantId,
    );
    if (ex[0]?.n > 0) {
      if (!options.canUpdate) throw new YearValidationError(YEAR_NO_EDIT_RIGHT);
      // MS_YEAR.cs:1170-1201: DELETE the year's row, then INSERT it again with the typed dates, OLD_METHOD and the user.
      // The web rewrites the same row in place (one database, the row keeps its identity), with the same values.
      await tx.$executeRawUnsafe(
        `UPDATE "YEAR_MAST" SET "OP_DATE"=$4,"CL_DATE"=$5::date,"YEAR_MONTH"=$6,"OLD_METHOD"=$7,"MAIN_USER"=$8
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
        scope.tenantId,
        scope.coCode,
        coYear,
        dates.opDate,
        dates.clDate,
        dates.yearMonth,
        alternate ? 'N' : 'Y',
        input.mainUser ? String(input.mainUser).slice(0, 15) : null,
      );
      return {
        coYear,
        opDate: dates.opDate,
        clDate: dates.clDate,
        existed: true,
        message: YEAR_ALREADY_EXISTS,
      };
    }
    const firstYear = Number(ex[0]?.years ?? 0) === 0;
    // OP_DATE is varchar in the migrated schema and CL_DATE a timestamp; both carry the ISO day.
    // OLD_METHOD 'Y' is what the standard (non alter-year) desktop save writes (MS_YEAR.cs:1197).
    await tx.$executeRawUnsafe(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE","YEAR_MONTH","OLD_METHOD","MAIN_USER")
       VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8)`,
      scope.tenantId,
      scope.coCode,
      coYear,
      dates.opDate,
      dates.clDate,
      dates.yearMonth,
      alternate ? 'N' : 'Y',
      input.mainUser ? String(input.mainUser).slice(0, 15) : null,
    );
    // The desktop copies the company's masters and configuration only when a NEW company gets its first year
    // (`MS_YEAR.cs:1357-1363` runs `NewCompParmCreat` when `NewCompCode` is set by `MS_COMPANY.cs:6196`).
    // Opening the next year of an existing company copies nothing, and the template company (01) is the copy
    // source, so it is never cloned into itself. Non-destructive: each table is skipped when it already has rows.
    if (firstYear && scope.coCode !== CLONE_TEMPLATE_CO_CODE)
      await cloneCompanyTx(tx, scope.tenantId, scope.coCode, { desktopDefaults: true });
    return { coYear, opDate: dates.opDate, clDate: dates.clDate };
  });
}

/**
 * Year Create's Carry Forward. It runs the single carried-opening writer of WP-23 (ops/yearEnd.ts carryOpeningsTx: the
 * Balance TrFr party carry for parties, Year-End Close's writer for the other accounts; architect, 2026-11-22, owner
 * may override), so Year Create, Year-End Close and Balance TrFr never write two openings for one account. No
 * desktop form does this and no screen calls it: the route has Year-End Close's right, which Lite does not have.
 */
export async function carryForwardOpenings(
  prisma: any,
  scope: { tenantId: string; coCode: string; lcCode?: string },
  fromYear: string,
  toYear: string,
  mainUser = 'system',
): Promise<{ parties: number }> {
  if (!String(fromYear ?? '').trim() || !String(toYear ?? '').trim() || fromYear === toYear)
    throw new YearValidationError('a From Year and a different To Year are required');
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    const result = await carryOpeningsTx(tx, scope as any, fromYear, toYear, mainUser);
    return { parties: result.carried };
  });
}
