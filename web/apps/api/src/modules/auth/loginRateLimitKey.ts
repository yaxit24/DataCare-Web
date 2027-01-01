import type { FastifyRequest } from 'fastify';
import { callerAddress } from './callerAddress.js';

/**
 * The account a sign-in is for. Login names are unique per tenant and company (auth.service.ts lookup), so both are in
 * the key: failed attempts against one company's `admin` never count against another company's `admin`.
 */
export function loginAccountKey(req: FastifyRequest, tenantId: string): string {
  const body = (req.body ?? {}) as { loginName?: unknown; coCode?: unknown };
  const loginName = typeof body.loginName === 'string' ? body.loginName.trim().toLowerCase() : '';
  const coCode = typeof body.coCode === 'string' ? body.coCode.trim() : '';
  return `${tenantId}|${coCode}|${loginName}`;
}

/** The login attempt bucket: the caller's address (callerAddress.ts) plus the account the attempt is for. */
export function loginRateLimitKey(req: FastifyRequest, tenantId: string): string {
  return `${callerAddress(req)}|${loginAccountKey(req, tenantId)}`;
}
