import type { FastifyRequest } from 'fastify';
import { callerAddress } from './callerAddress.js';

/** Where a sign-in goes: many shops found by the user name (APP_MODE=saas), or the one shop `tenantId`. */
export interface LoginAccountScope {
  saas: boolean;
  tenantId: string;
}

/**
 * The account a sign-in is for, as both sign-in brakes count it.
 * - Many shops: the user name alone, in the form platform.find_login compares it (`lower(btrim(login))`: spaces trimmed
 *   at both ends, lower case). Nothing else of the request goes in, since the name alone finds the account.
 * - One shop: login names are unique per tenant and company (auth.service.ts lookup), so both are in the key: failed
 *   attempts against one company's `admin` never count against another company's `admin`.
 */
export function loginAccountKey(req: FastifyRequest, scope: LoginAccountScope): string {
  const body = (req.body ?? {}) as { loginName?: unknown; coCode?: unknown };
  const name = typeof body.loginName === 'string' ? body.loginName : '';
  if (scope.saas) return `saas|${name.replace(/^ +| +$/g, '').toLowerCase()}`;
  const coCode = typeof body.coCode === 'string' ? body.coCode.trim() : '';
  return `${scope.tenantId}|${coCode}|${name.trim().toLowerCase()}`;
}

/** The login attempt bucket: the caller's address (callerAddress.ts) plus the account the attempt is for. */
export function loginRateLimitKey(req: FastifyRequest, scope: LoginAccountScope): string {
  return `${callerAddress(req)}|${loginAccountKey(req, scope)}`;
}
