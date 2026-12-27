import { ACCOUNT_PAIRS, type BuiltInAccount } from '@datacare/core';
import { DESKTOP_DEFAULT_ACCOUNT_ROLES } from './bookTemplates.js';

/** Named `...ValidationError` so that the routes answer 400 with its text. */
export class BuiltInAccountValidationError extends Error {
  constructor(account: BuiltInAccount) {
    const { number, name } = ACCOUNT_PAIRS[account];
    super(
      `Party Master has no ${name} account (${number} or ${account}): create it and save again`,
    );
    this.name = 'BuiltInAccountValidationError';
  }
}

/**
 * The company's own code of a built-in account (packages/core accountPairs.ts): the web's name or the installer's number,
 * whichever AC_MAST has; with both, the web's, as before. Null when it has neither.
 */
export async function findBuiltInAccountTx(
  tx: any,
  scope: { tenantId?: string; coCode: string },
  account: BuiltInAccount,
): Promise<{ ac: string; name: string } | null> {
  const [row]: Array<{ ac: string; name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT btrim("AC_CODE"::text) ac,"AC_NAME" name FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE"::text) IN ($3::text,$4::text)
      ORDER BY (btrim("AC_CODE"::text)=$3::text) DESC, row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    account,
    ACCOUNT_PAIRS[account].number,
  );
  return row ? { ac: row.ac, name: String(row.name ?? '').trim() } : null;
}

/** The same for a posting: a company without the account is refused, never posted to a code it does not have. */
export async function builtInAccountTx(
  tx: any,
  scope: { tenantId?: string; coCode: string },
  account: BuiltInAccount,
): Promise<string> {
  const found = await findBuiltInAccountTx(tx, scope, account);
  if (!found) throw new BuiltInAccountValidationError(account);
  return found.ac;
}

/**
 * For Data Refresh: the company's own account, when the voucher's stored ledger has it. A leg on any other account was
 * named by the request at the save and cannot be derived again, so the caller refuses the voucher.
 */
export async function postedBuiltInAccountTx(
  tx: any,
  scope: { tenantId?: string; coCode: string },
  account: BuiltInAccount,
  storedLedger: ReadonlyArray<Record<string, unknown>>,
): Promise<string> {
  const found = await findBuiltInAccountTx(tx, scope, account);
  return found && storedLedger.some((r) => String(r.AC_CODE ?? '').trim() === found.ac)
    ? found.ac
    : '';
}

/**
 * An account the desktop names by its number in a master it writes (B406): that number when the company has it, else the
 * account of the same role on a company made on the web (bookTemplates.ts). With neither, the number, as the desktop.
 */
export async function desktopRoleAccountTx(
  tx: any,
  scope: { tenantId?: string; coCode: string },
  number: string,
): Promise<string> {
  const role = DESKTOP_DEFAULT_ACCOUNT_ROLES[number] ?? number;
  const [row]: Array<{ ac: string }> = await tx.$queryRawUnsafe(
    `SELECT btrim("AC_CODE"::text) ac FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE"::text) IN ($3::text,$4::text)
      ORDER BY (btrim("AC_CODE"::text)=$3::text) DESC, row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    number,
    role,
  );
  return row?.ac ?? number;
}
