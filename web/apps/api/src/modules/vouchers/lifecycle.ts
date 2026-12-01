import { toIsoDate } from '@datacare/core';
import { businessWallClock } from '../shared/businessClock.js';
import { formatVoucherNo, type VoucherScope } from './numbering.js';

type CompleteVoucherScope = VoucherScope & { coYear: string; coBook: string };

type PersistedVoucherHeader = {
  VCH_NO: unknown;
  VCH_DATE: unknown;
  VCH_TIME: unknown;
  VCH_CLOCK: unknown;
  HD_VCH_NO: unknown;
  MAIN_USER: unknown;
} & Record<string, unknown>;

class FiscalDateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FiscalDateValidationError';
  }
}

/**
 * N183 (G193): a voucher another operator has already deleted is a stale document, not a server fault. The stable
 * reason `voucher-not-found` (404) lets the screen say so and offer a reload (03-shared-contracts.md, conflict rule 9).
 * `statusCode` also gives routes outside `run()` the same answer through Fastify's default error handler.
 */
class PersistedVoucherNotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = 'voucher-not-found';
  constructor(voucherNo: string) {
    super(`voucher not found: ${voucherNo}`);
    this.name = 'PersistedVoucherNotFoundError';
  }
}

class PersistedVoucherAmbiguousError extends Error {
  readonly statusCode = 409;
  readonly code = 'voucher-ambiguous';
  constructor(voucherNo: string) {
    super(`voucher is ambiguous: ${voucherNo}`);
    this.name = 'PersistedVoucherAmbiguousError';
  }
}

const q = (identifier: string): string => `"${identifier.replace(/"/g, '""')}"`;
const text = (value: unknown): string => String(value ?? '').trim();

export async function nextHiddenVoucherNoTx(
  tx: any,
  scope: VoucherScope & { coBook: string },
): Promise<string> {
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtext($1))',
    ['melting-temp', scope.tenantId, scope.coCode, scope.lcCode, scope.coBook].join('|'),
  );
  const rows: Array<{ max_no: unknown }> = await tx.$queryRawUnsafe(
    `SELECT coalesce(max(CASE WHEN "VCH_NO"::text ~ '^[0-9]+$'
                             THEN "VCH_NO"::text::int END),0)::int AS max_no
       FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_BOOK"=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  return formatVoucherNo(Number(rows[0]?.max_no ?? 0) + 1);
}

/** A saved VCH_TIME's wall clock: `to_char(...,'HH24:MI:SS.MS')` text, or a Date read back from the column. */
const SAVED_CLOCK = /^(\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/;

function savedClock(prior: unknown): string | undefined {
  if (typeof prior === 'string') {
    const match = SAVED_CLOCK.exec(prior);
    return match ? `${match[1]}.${(match[2] ?? '').padEnd(3, '0').slice(0, 3)}` : undefined;
  }
  // The driver adapter reads a timestamp without time zone into a Date whose UTC parts are the stored clock.
  if (prior instanceof Date && !Number.isNaN(prior.getTime()))
    return prior.toISOString().slice(11, 23);
  return undefined;
}

/**
 * VCH_TIME of a voucher dated `date` (a calendar date: midnight UTC, as a `date` column reads and writes it).
 * The desktop stamps "<voucher date> <wall clock>" (TR_SALE.cs:15331): the saved clock when a voucher is reopened
 * (TR_SALE.cs:14242), Now at the first save (TR_SALE.cs:14013, :15054). Now is the shop's clock in the business time
 * zone, not the server's (B37). The result's UTC parts are that day and clock, which is what the driver adapter
 * stores, so the date part is the voucher date in every process zone (B41; shared/businessClock.ts).
 */
export function voucherTimestamp(date: Date, prior?: unknown): Date {
  const day = toIsoDate(date);
  return new Date(`${day}T${savedClock(prior) ?? businessWallClock().time}Z`);
}

export async function assertFiscalDateTx(
  tx: any,
  scope: VoucherScope & { coYear: string },
  isoDate: string,
): Promise<void> {
  const rows: Array<{ OP_DATE: unknown; CL_DATE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT left("OP_DATE"::text,10) AS "OP_DATE","CL_DATE"::date::text AS "CL_DATE"
       FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND coalesce(nullif(btrim("CO_YEAR"::text),''),left("OP_DATE"::text,4))=$3
       ORDER BY row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    scope.coYear,
  );
  if (rows.length !== 1 || !rows[0]?.OP_DATE || !rows[0]?.CL_DATE) {
    throw new FiscalDateValidationError(
      `fiscal year ${scope.coYear} has no unambiguous opening and closing dates`,
    );
  }
  const opening = toIsoDate(rows[0].OP_DATE);
  const closing = toIsoDate(rows[0].CL_DATE);
  if (isoDate < opening || isoDate > closing) {
    throw new FiscalDateValidationError(
      `voucher date ${isoDate} is outside fiscal year ${opening} to ${closing}`,
    );
  }
}

export async function persistedVoucherHeaderTx(
  tx: any,
  options: {
    table: string;
    scope: CompleteVoucherScope;
    voucherNo: string;
    extraColumns: readonly string[];
  },
): Promise<PersistedVoucherHeader> {
  const { table, scope, voucherNo, extraColumns } = options;
  const extras = extraColumns.length ? `,${extraColumns.map(q).join(',')}` : '';
  const rows: PersistedVoucherHeader[] = await tx.$queryRawUnsafe(
    `SELECT "VCH_NO","VCH_DATE","VCH_TIME",to_char("VCH_TIME",'HH24:MI:SS.MS') AS "VCH_CLOCK",
            "HD_VCH_NO","MAIN_USER"${extras} FROM ${q(table)}
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  if (rows.length === 0) throw new PersistedVoucherNotFoundError(voucherNo);
  const first = rows[0]!;
  const columns = Object.keys(first);
  if (rows.some((row) => columns.some((column) => text(row[column]) !== text(first[column])))) {
    throw new PersistedVoucherAmbiguousError(voucherNo);
  }
  return first;
}

/**
 * A PUT edits a saved voucher; it never creates one. The desktop opens a typed number with Enter and, when no voucher
 * has it, stays in add mode (TR_SALE.cs:14851 {{EntryMode = "A";}}); a new voucher is then numbered at save from MAX+1
 * (TR_SALE.cs:15143 {{Current Voucher No has been changd New Voucher No is}}). The web equivalent of that add path is
 * POST, which takes its number from `nextVoucherNoTx` under the book's advisory lock. A PUT to a number with no saved
 * header would otherwise write that typed number outside the lock, and the header tables without a unique key
 * (RATE_CUT_DATA, BAR_CAN_DATA) would then hold two vouchers under one number. Call this first in every edit writer:
 * it locks the stored header rows (FOR UPDATE) or answers `404 voucher-not-found`.
 */
export async function assertSavedVoucherTx(
  tx: any,
  table: string,
  scope: CompleteVoucherScope,
  voucherNo: string,
): Promise<void> {
  const rows: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM ${q(table)}
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text AND "LC_CODE"::text=$3::text
        AND "CO_YEAR"::text=$4::text AND "CO_BOOK"::text=$5::text AND "VCH_NO"::text=$6::text
        FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  if (rows.length === 0) throw new PersistedVoucherNotFoundError(voucherNo);
}

export async function deleteVoucherWriteSetTx(
  tx: any,
  options: {
    tables: readonly string[];
    key: { scope: CompleteVoucherScope; voucherNo: string };
    tempBook?: { voucherNo: string };
  },
): Promise<void> {
  const { scope, voucherNo } = options.key;
  const params = [
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  ];
  for (const table of options.tables) {
    await tx.$executeRawUnsafe(
      `DELETE FROM ${q(table)} WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      ...params,
    );
  }
  if (options.tempBook) {
    await tx.$executeRawUnsafe(
      `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
      options.tempBook.voucherNo,
    );
  }
}
