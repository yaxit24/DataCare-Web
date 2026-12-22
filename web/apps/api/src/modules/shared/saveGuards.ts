/**
 * Shared desktop save refusals (plan X01). Each guard copies the text and the condition of the desktop form's
 * save block; the forms repeat them (TR_PURC.cs:12802-12832, TR_KR_ISU.cs:4959-4977, TR_SALE.cs:15028-15063,
 * TR_SALE_ORD.cs:8955-9017, TR_TAG_OPBL.cs:10748-10772). Guards are pure; `loadSaveGuardFactsTx` reads the
 * facts they need (CO_SET.EMP_CODE_MANDATORY, CO_MAST.CO_TYPE, YEAR_MAST dates) inside the caller's transaction.
 * The lock-date refusal stays with `assertPeriodOpen`, which every writer already calls.
 */
import { toIsoDate } from '@datacare/core';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { assertSafeIdent, quoteIdent } from '../security/sql.js';
import { tableColumnsTx } from './schemaCatalog.js';
import { withTxBudget } from './txBudget.js';
import { DESKTOP_BOOK_TABLES } from '../ops/seedCompany.js';

export class SaveGuardValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveGuardValidationError';
  }
}

export const SAVE_GUARD_MESSAGES = {
  employee: 'Please Select Employee Code and Try......',
  chequeBank: 'Please Select Bank Account And Try Because Chq Rec Amt <> 0......',
  cardBank: 'Please Select Card Bank Account And Try Because Card Amt <> 0......',
  companyTypeB: 'You Cant Save This Voucher Becouse This Company Type is B......',
  outsideYear:
    'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...',
  afterClose:
    'You Cant Save Entry Because Voucher Date Not Grater Then Closing Date... Please Change Date...',
  tagVchNo: 'Please Change VchNo its Not Valid......',
  noRights: 'You Have No Rights.....',
} as const;

const text = (value: unknown): string => String(value ?? '').trim();
const amount = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const fail = (message: string): never => {
  throw new SaveGuardValidationError(message);
};

/** `MsEmpCodeMendetry = 'Y'` and a blank employee box. */
export function assertEmployeeCode(input: { mandatory: boolean; empCode: unknown }): void {
  if (input.mandatory && !text(input.empCode)) fail(SAVE_GUARD_MESSAGES.employee);
}

/**
 * A non-zero cheque (or card) amount needs its bank account. TR_SALE.cs:15040 and TR_SALE_ORD.cs:8987 skip one
 * of the two checks when `CardCommAdj = 'N'`; the caller says which with `skipCheque` / `skipCard`.
 */
export function assertBankForTender(input: {
  chequeAmt?: unknown;
  chequeBank?: unknown;
  cardAmt?: unknown;
  cardBank?: unknown;
  skipCheque?: boolean;
  skipCard?: boolean;
}): void {
  if (!input.skipCheque && amount(input.chequeAmt) !== 0 && !text(input.chequeBank))
    fail(SAVE_GUARD_MESSAGES.chequeBank);
  if (!input.skipCard && amount(input.cardAmt) !== 0 && !text(input.cardBank))
    fail(SAVE_GUARD_MESSAGES.cardBank);
}

/** `MCo_Type = 'B'` in add mode. A company with several CO_MAST rows is refused when any is B. */
export function assertNotCompanyTypeB(input: {
  companyTypes: readonly string[];
  isNew: boolean;
}): void {
  if (input.isNew && input.companyTypes.some((type) => text(type).toUpperCase() === 'B'))
    fail(SAVE_GUARD_MESSAGES.companyTypeB);
}

/** Opening <= voucher date <= closing, all `YYYY-MM-DD`. */
export function assertVoucherDateInYear(input: {
  opening: string;
  closing: string;
  date: string;
}): void {
  if (input.date < input.opening || input.date > input.closing)
    fail(SAVE_GUARD_MESSAGES.outsideYear);
}

/** Tag Opening checks the closing date only (TR_TAG_OPBL.cs:10767). */
export function assertVoucherDateNotAfterClose(input: { closing: string; date: string }): void {
  if (input.date > input.closing) fail(SAVE_GUARD_MESSAGES.afterClose);
}

/** TR_TAG_OPBL.cs:10748: `Len(tVchNo.Text) < 2`. */
export function assertTagOpeningVchNo(vchNo: unknown): void {
  if (text(vchNo).length < 2) fail(SAVE_GUARD_MESSAGES.tagVchNo);
}

/**
 * TR_SALE.cs:15070 (save) and :16310 (delete): the action is refused unless the voucher's own USER_UPDATE /
 * USER_DELETE is exactly 'Y' or the session holds the form's Edit / Delete right.
 */
export function voucherRightOverrideAllows(input: {
  sessionMay: boolean;
  voucherFlag: unknown;
}): boolean {
  return input.sessionMay || input.voucherFlag === 'Y';
}

export interface SaveGuardFacts {
  employeeMandatory: boolean;
  companyTypes: string[];
  opening: string | null;
  closing: string | null;
}

/** Reads the facts the guards need. Missing or ambiguous YEAR_MAST dates fail closed. */
export async function loadSaveGuardFactsTx(
  tx: any,
  scope: VoucherScope & { coYear: string },
): Promise<SaveGuardFacts> {
  const settings: Array<{ mandatory: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_CODE_MANDATORY" mandatory FROM "CO_SET"
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const types: Array<{ type: string }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT upper(btrim(coalesce("CO_TYPE"::text,''))) AS "type" FROM "CO_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
    scope.tenantId,
    scope.coCode,
  );
  const years: Array<{ OP_DATE: unknown; CL_DATE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT left("OP_DATE"::text,10) AS "OP_DATE","CL_DATE"::date::text AS "CL_DATE"
       FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND coalesce(nullif(btrim("CO_YEAR"::text),''),left("OP_DATE"::text,4))=$3
      ORDER BY row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    scope.coYear,
  );
  const year = years.length === 1 ? years[0] : undefined;
  return {
    employeeMandatory: text(settings[0]?.mandatory).toUpperCase() === 'Y',
    companyTypes: types.map((row) => row.type),
    opening: year?.OP_DATE ? toIsoDate(year.OP_DATE) : null,
    closing: year?.CL_DATE ? toIsoDate(year.CL_DATE) : null,
  };
}

/** The year must be unambiguous, or the date check cannot be trusted (same fail-closed rule as assertFiscalDateTx). */
export function requireYearDates(
  facts: SaveGuardFacts,
  coYear: string,
): { opening: string; closing: string } {
  if (!facts.opening || !facts.closing)
    throw new SaveGuardValidationError(
      `fiscal year ${coYear} has no unambiguous opening and closing dates`,
    );
  return { opening: facts.opening, closing: facts.closing };
}

/**
 * Company type B (new vouchers) and the voucher date inside the year, for a writer that already runs its own
 * employee and tender checks (Sales: TR_SALE.cs:15046-15063).
 */
export async function assertCompanyTypeAndYearTx(
  tx: any,
  scope: VoucherScope & { coYear: string },
  input: { isNew: boolean; date: Date | string },
): Promise<void> {
  const facts = await loadSaveGuardFactsTx(tx, scope);
  assertNotCompanyTypeB({ companyTypes: facts.companyTypes, isNew: input.isNew });
  assertVoucherDateInYear({
    ...requireYearDates(facts, scope.coYear),
    date: toIsoDate(input.date),
  });
}

/**
 * Tag Opening / Only Tag Entry save block, in the desktop's order (TR_TAG_OPBL.cs:10748-10772): voucher number,
 * company type B on a new voucher, employee, a date after the closing date. The form has no employee box yet
 * (G34, WP-M2), so the employee check runs only when the caller says the field exists.
 */
export async function assertTagOpeningSaveTx(
  tx: any,
  scope: VoucherScope & { coYear: string },
  input: {
    isNew: boolean;
    /** The number being saved; a new voucher's number is allocated by the server afterwards, so it is omitted. */
    vchNo?: unknown;
    date: Date | string;
    empCode?: unknown;
    noEmployeeField?: boolean;
  },
): Promise<void> {
  if (input.vchNo !== undefined) assertTagOpeningVchNo(input.vchNo);
  const facts = await loadSaveGuardFactsTx(tx, scope);
  assertNotCompanyTypeB({ companyTypes: facts.companyTypes, isNew: input.isNew });
  if (!input.noEmployeeField)
    assertEmployeeCode({ mandatory: facts.employeeMandatory, empCode: input.empCode });
  const { closing } = requireYearDates(facts, scope.coYear);
  assertVoucherDateNotAfterClose({ closing, date: toIsoDate(input.date) });
}

/**
 * The common block of a voucher save, in the desktop's order: employee, tender banks, company type, year.
 * One call per writer. Tag Opening, which has its own order and texts, calls the single guards.
 */
export async function assertCommonSaveGuardsTx(
  tx: any,
  scope: VoucherScope & { coYear: string },
  input: {
    isNew: boolean;
    date: Date | string;
    empCode?: unknown;
    chequeAmt?: unknown;
    chequeBank?: unknown;
    cardAmt?: unknown;
    cardBank?: unknown;
    skipCheque?: boolean;
    skipCard?: boolean;
    /** A form without an employee box (today: Purchase Rtn until WP-T1 adds it) cannot be refused for a blank one. */
    noEmployeeField?: boolean;
    /** Sales Order: a date before the opening is allowed after a confirmation (TR_SALE_ORD.cs:9017-9025). */
    allowBeforeOpening?: boolean;
  },
): Promise<void> {
  const facts = await loadSaveGuardFactsTx(tx, scope);
  if (!input.noEmployeeField)
    assertEmployeeCode({ mandatory: facts.employeeMandatory, empCode: input.empCode });
  assertBankForTender(input);
  assertNotCompanyTypeB({ companyTypes: facts.companyTypes, isNew: input.isNew });
  const { opening, closing } = requireYearDates(facts, scope.coYear);
  const date = toIsoDate(input.date);
  if (input.allowBeforeOpening) {
    assertVoucherDateInYear({ opening: date < opening ? date : opening, closing, date });
  } else {
    assertVoucherDateInYear({ opening, closing, date });
  }
}

const VOUCHER_IDENTITY = ['CO_CODE', 'LC_CODE', 'CO_YEAR', 'CO_BOOK', 'VCH_NO'] as const;
/**
 * The header table of a book whose BOOK_TBL_NAME is blank (a web-provisioned or older book): the desktop points every
 * cash and bank book at CASH_DATA (MS_UPDATE.cs:7821), the other families at the tables MS_UPDATE writes
 * (seedCompany.ts DESKTOP_BOOK_TABLES).
 */
export const FAMILY_HEADER_TABLE: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(DESKTOP_BOOK_TABLES).map(([book, t]) => [book, t.table])),
  'CASH REC': 'CASH_DATA',
  'CASH PAY': 'CASH_DATA',
  'BANK REC': 'CASH_DATA',
  'BANK PAY': 'CASH_DATA',
  // The web's own cash books (seedCompany RCT / PAY) save into CASH_DATA like TR_CASH (cashBank.ts:41-45).
  RECEIPT: 'CASH_DATA',
  PAYMENT: 'CASH_DATA',
  'TAG OPENING': 'BAR_DATA',
  'TAG GEN': 'BAR_DATA',
};

/**
 * G22 / X02: the voucher's own USER_UPDATE / USER_DELETE flag, read from the book's header table
 * (BOOK_DATA.BOOK_TBL_NAME, as every desktop form opens it: TR_CASH.cs:2765-2766, TR_CONTRA.cs:2451-2452,
 * TR_PURC.cs:12235-12236, TR_SALE.cs:14417-14418). True only when the voucher exists and every header row of it
 * carries 'Y'. A book without a table name, a table without the flag, or an unknown voucher grants nothing.
 */
export async function voucherRightFlagTx(
  tx: any,
  scope: { tenantId: string; coCode: string; lcCode: string; coYear: string; coBook: string },
  vchNo: unknown,
  action: 'update' | 'delete',
): Promise<boolean> {
  let voucherNo: string;
  try {
    voucherNo = formatVoucherNo(String(vchNo ?? ''));
  } catch {
    return false;
  }
  const books: Array<{ table_name: unknown; main_book: unknown }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT NULLIF(btrim(coalesce("BOOK_TBL_NAME"::text,'')),'') AS table_name,
                     upper(btrim(coalesce("MAIN_BOOK"::text,''))) AS main_book
       FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 AND "LC_CODE"::text=$3 AND "CO_BOOK"::text=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const tables = [
    ...new Set(
      books
        .map((row) => text(row.table_name) || FAMILY_HEADER_TABLE[text(row.main_book)] || '')
        .filter(Boolean),
    ),
  ];
  if (tables.length !== 1) return false;
  let table: string;
  try {
    table = assertSafeIdent(tables[0]!);
  } catch {
    return false;
  }
  const flag = action === 'update' ? 'USER_UPDATE' : 'USER_DELETE';
  const columns = await tableColumnsTx(tx, table);
  if (!columns.has(flag) || !VOUCHER_IDENTITY.every((column) => columns.has(column))) return false;
  const rows: Array<{ flag: unknown }> = await tx.$queryRawUnsafe(
    `SELECT ${quoteIdent(flag)}::text AS flag FROM ${quoteIdent(table)}
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2 AND "LC_CODE"::text=$3 AND "CO_YEAR"::text=$4
        AND "CO_BOOK"::text=$5 AND "VCH_NO"::text=$6`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  return rows.length > 0 && rows.every((row) => row.flag === 'Y');
}

/** The same read in its own short read transaction, for the route hook. */
export function voucherRightFlag(
  prisma: any,
  scope: { tenantId: string; coCode: string; lcCode: string; coYear: string; coBook: string },
  vchNo: unknown,
  action: 'update' | 'delete',
): Promise<boolean> {
  return withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    voucherRightFlagTx(tx, scope, vchNo, action),
  );
}

/**
 * Sales Order (TR_SALE_ORD.cs:8955-9016): employee, company type B on a new order, and a date after the closing date.
 * A date before the opening is the desktop's last-year confirmation (:9017-9025, Q14), left to the order writer.
 * TR_SALE_ORD's bank checks (:8987-8997) are already in salesOrderTender.ts.
 */
export async function assertSalesOrderSaveGuardsTx(
  tx: any,
  scope: VoucherScope,
  isNew: boolean,
  date: Date,
  empCode: unknown,
): Promise<void> {
  await assertCommonSaveGuardsTx(tx, scope as VoucherScope & { coYear: string }, {
    isNew,
    date,
    empCode,
    allowBeforeOpening: true,
  });
}
