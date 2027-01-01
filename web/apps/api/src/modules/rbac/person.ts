import type { Tx } from '../shared/txBudget.js';
import { lockCompanyLogins } from './companyLoginsLock.js';
import { UserMasterValidationError } from './userMasterError.js';
import { KEEP_PAUSE_SQL, notPausedSql } from './userPauseSql.js';

/**
 * One person, several companies (APP_MODE=saas). The sign-in by username alone checks one password, that of the LOGIN_MAST
 * row of `platform.login.login_co_code`, and a person may stand in LOGIN_MAST of several companies of the shop. So there a
 * password and a pause belong to the person: they are written to every row of the name, and it does not matter through
 * which company somebody signs in, or whether that row is switched off one day. User type and rights stay with the company.
 *
 * A shop of its own (no row in platform.shop) signs in with a company code and keeps one password per company: there every
 * function here sees the one row of the open company.
 */
export interface PersonRow {
  rowId: string;
  coCode: string;
  coName: string;
  loginName: string;
  password: string | null;
  category: string | null;
  paused: boolean;
  /** The row whose password the sign-in checks. */
  signsIn: boolean;
}

interface Scope {
  tenantId: string;
  coCode: string;
}

const SHOP = `EXISTS (SELECT 1 FROM platform.this_shop())`;
/** The company whose row holds the password of the name in $2. */
const SIGN_IN_COMPANY = `(SELECT f.login_co_code FROM platform.this_shop_logins() n
  CROSS JOIN LATERAL platform.find_login(n.login) f WHERE upper(n.login_name)=upper($2))`;

/** Locks the logins of the open company and of every other company the name stands in, always in the same order. */
export async function lockPersonTx(tx: Tx, scope: Scope, loginName: string): Promise<void> {
  const companies = await tx.$queryRawUnsafe<Array<{ co: string }>>(
    `SELECT $1::text AS co UNION
     SELECT "CO_CODE"::text FROM "LOGIN_MAST"
      WHERE upper("LOGIN_NAME")=upper($2) AND "CO_CODE" IS NOT NULL AND ${SHOP} ORDER BY 1`,
    scope.coCode,
    loginName,
  );
  for (const { co } of companies) await lockCompanyLogins(tx, { ...scope, coCode: co });
}

/** The active rows of a person, locked. `loginName` is the name as the open company stores it. */
export async function personRowsTx(tx: Tx, scope: Scope, loginName: string): Promise<PersonRow[]> {
  return tx.$queryRawUnsafe<PersonRow[]>(
    `SELECT l."row_id"::text AS "rowId",l."CO_CODE"::text AS "coCode",
            coalesce((SELECT c."CO_NAME"::text FROM "CO_MAST" c WHERE c."CO_CODE"=l."CO_CODE" LIMIT 1),'') AS "coName",
            l."LOGIN_NAME"::text AS "loginName",l."LOGIN_PWD" AS password,l."LOGIN_CATG"::text AS category,
            NOT ${notPausedSql('l')} AS paused,
            coalesce(l."CO_CODE"=${SIGN_IN_COMPANY},true) AS "signsIn"
       FROM "LOGIN_MAST" l
      WHERE l."LOGIN_ACTIVE"='Y'
        AND ((l."CO_CODE"=$1 AND l."LOGIN_NAME"=$2) OR (upper(l."LOGIN_NAME")=upper($2) AND ${SHOP}))
      ORDER BY l."CO_CODE",l."row_id" FOR UPDATE OF l`,
    scope.coCode,
    loginName,
  );
}

/**
 * A new password or a pause reaches into every company the person works in, so whoever gives it must be an administrator in
 * each of them. Otherwise an administrator of one company could take over the administrator of another. One's own password
 * is one's own.
 */
export async function assertMayDecideFor(
  tx: Tx,
  scope: Scope,
  person: readonly PersonRow[],
  actor: string,
): Promise<void> {
  const others = person.filter((row) => row.coCode !== scope.coCode);
  if (!others.length || person.some((row) => row.loginName.toUpperCase() === actor.toUpperCase()))
    return;
  const administers = await tx.$queryRawUnsafe<Array<{ co: string }>>(
    `SELECT "CO_CODE"::text AS co FROM "LOGIN_MAST"
      WHERE upper("LOGIN_NAME")=upper($1) AND "LOGIN_ACTIVE"='Y' AND ${notPausedSql()}
        AND upper(coalesce("LOGIN_CATG",'')) LIKE 'A%'`,
    actor,
  );
  const closed = others.find((row) => !administers.some(({ co }) => co === row.coCode));
  if (closed)
    throw new UserMasterValidationError(
      `${closed.loginName} also works in company ${`${closed.coCode} ${closed.coName}`.trim()}. ` +
        'This needs somebody who is an administrator there too.',
      'loginName',
      403,
    );
}

/** Writes a new password to every row of a person; a pause stays, the wait after wrong passwords ends. */
export async function writePasswordTx(
  tx: Tx,
  person: readonly PersonRow[],
  hash: string,
  mustChange: 'Y' | 'N',
): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "LOGIN_MAST"
        SET "LOGIN_PWD"=$1,"PASSWORD_RESET_REQUIRED"=$2,"PASSWORD_CHANGED_AT"=clock_timestamp(),
            "FAILED_LOGIN_COUNT"=0,"LOGIN_BLOCKED_UNTIL"=${KEEP_PAUSE_SQL}
      WHERE "row_id"=ANY($3::bigint[])`,
    hash,
    mustChange,
    person.map((row) => row.rowId),
  );
}

/** Ends the sessions of a person, except one. `alsoOpen` ends those that have a company of the person open, too. */
export async function endSessionsTx(
  tx: Tx,
  person: readonly PersonRow[],
  reason: string,
  { keep = '', alsoOpen = false }: { keep?: string; alsoOpen?: boolean } = {},
): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "auth_session" SET "revoked_at"=clock_timestamp(),"revoke_reason"=$3
      WHERE "login_name"=ANY($1::text[]) AND "revoked_at" IS NULL AND "session_id"<>$4
        AND ("login_co_code"=ANY($2::text[]) OR ($5 AND "co_code"=ANY($2::text[])))`,
    person.map((row) => row.loginName),
    person.map((row) => row.coCode),
    reason,
    keep,
    alsoOpen,
  );
}
