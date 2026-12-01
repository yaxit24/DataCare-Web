import { round } from '@datacare/core';
import { businessWallClock } from '../shared/businessClock.js';
import { withTxBudget } from '../shared/txBudget.js';
import { partyBalance } from './partyBalance.js';

/**
 * The balance an account had before a voucher's own entry time: the desktop's `DC_Main.MsAcBal(AcCode, TranTime)`
 * (DC_Main.cs:1463-1486), which fills the voucher screens' LOpAmt label (TR_CONTRA.cs:1975-2025,
 * TR_SL_ORD_ADJ.cs:2674-2690).
 *
 * Opening = Sum(CR_AMT - DR_AMT) and the signed gold / silver fine (`SIGN '+'` credits) over the account's AC_DATA
 * rows of this company, location and year whose ENTRY_TIME is strictly before `asOf`, restricted to the session's
 * data type unless it is C (All). A positive amount is a credit balance, a negative one a debit balance. The desktop
 * formats the figures `0.00` / `0.000` before using them, so they are rounded the same way here.
 *
 * Unlike partyBalance.ts (all years, Dr positive, the balance bar of the party pickers), this reader is the one the
 * voucher date and time decide.
 */
export interface AccountOpeningBalance {
  acCode: string;
  /** The `YYYY-MM-DD HH:mm:ss` wall-clock cut-off the balance was read at (ENTRY_TIME is compared before it). */
  asOf: string;
  /** Sum(CR_AMT - DR_AMT): positive = Cr, negative = Dr. */
  amount: number;
  /** Signed gold fine: positive = Cr Fine, negative = Dr Fine. */
  gold: number;
  silver: number;
}

const AS_OF = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2})?$/;

/**
 * A date alone means a voucher that is not saved yet: it will be stamped with its date and the shop's clock
 * (`voucherTimestamp`, vouchers/lifecycle.ts), so the opening is read strictly before that moment, on the same
 * business clock (B37). The time-of-day is the full business wall clock *with milliseconds*, exactly the precision
 * `voucherTimestamp`/`businessNow` store in ENTRY_TIME/VCH_TIME. Flooring it to whole seconds (an earlier mistake)
 * opened a `[floor, now)` window: an entry committed a few hundred ms before the read — e.g. the previous voucher —
 * was momentarily excluded here yet counted a second later, so the balance label jumped by that entry's amount
 * between two reads taken moments apart. A saved voucher sends its own stored date and time (seconds, as the desktop
 * shows them); its own legs share that exact VCH_TIME and the strict `<` keeps them out of their own opening.
 */
function cutoffOf(asOf: string, now?: Date): string {
  if (asOf.length > 10) return asOf.replace('T', ' ');
  return `${asOf} ${businessWallClock(now).time}`;
}

export class AccountBalanceInputError extends Error {
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'AccountBalanceInputError';
  }
}

export async function accountOpeningBalance(
  prisma: any,
  scope: {
    tenantId: string;
    coCode: string;
    lcCode: string;
    coYear: string;
    /** MsDataType: A, B or C. Anything else reads every type, as C does. */
    dataType?: string;
  },
  acCode: string,
  asOf: string,
  /** The instant of the request (tests freeze it); the shop's clock at that instant completes a date-only cut-off. */
  now?: Date,
): Promise<AccountOpeningBalance> {
  if (!AS_OF.test(asOf))
    throw new AccountBalanceInputError(
      `asOf must be a date, or a date and time, YYYY-MM-DD[ HH:mm:ss]`,
    );
  const cutoff = cutoffOf(asOf, now);
  const type = scope.dataType === 'A' || scope.dataType === 'B' ? scope.dataType : 'C';
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(coalesce(NULLIF("CR_AMT"::text,'')::numeric,0) - coalesce(NULLIF("DR_AMT"::text,'')::numeric,0)),0)::float8 amount,
              coalesce(sum(CASE WHEN "IT_TYPE"='G' THEN (CASE WHEN "SIGN"='+' THEN 1 ELSE -1 END) * coalesce(NULLIF("FINE_WT"::text,'')::numeric,0) ELSE 0 END),0)::float8 gold,
              coalesce(sum(CASE WHEN "IT_TYPE"='S' THEN (CASE WHEN "SIGN"='+' THEN 1 ELSE -1 END) * coalesce(NULLIF("FINE_WT"::text,'')::numeric,0) ELSE 0 END),0)::float8 silver
         FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "AC_CODE"=$5
          AND "ENTRY_TIME" < $6::timestamp
          AND ($7='C' OR "DATA_TYPE"=$7)`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      acCode,
      cutoff,
      type,
    );
    const row = rows[0] ?? {};
    return {
      acCode,
      asOf: cutoff,
      amount: round(Number(row.amount ?? 0), 2),
      gold: round(Number(row.gold ?? 0), 3),
      silver: round(Number(row.silver ?? 0), 3),
    };
  });
}

/** Query schema of GET /party/:acCode/balance: only the optional `asOf`. */
export const BALANCE_SCHEMA = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      asOf: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}(?:[ T]\\d{2}:\\d{2}:\\d{2})?$' },
    },
  },
} as const;

/** With `asOf` the voucher screens' opening (MsAcBal); without it the party pickers' balance bar. */
export function balanceFor(
  prisma: any,
  s: {
    tenantId: string;
    coCode: string;
    lcCode: string;
    coYear?: string;
    dataType?: string;
  },
  acCode: string,
  asOf?: string,
) {
  if (!asOf) return partyBalance(prisma, { tenantId: s.tenantId, coCode: s.coCode }, acCode);
  return accountOpeningBalance(
    prisma,
    {
      tenantId: s.tenantId,
      coCode: s.coCode,
      lcCode: s.lcCode,
      coYear: s.coYear ?? '',
      dataType: s.dataType,
    },
    acCode,
    asOf,
  );
}
