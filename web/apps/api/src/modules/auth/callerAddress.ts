import type { FastifyRequest } from 'fastify';

/**
 * The caller's address, for anything that counts per caller (the sign-in brake, a brake on new shops). Fastify takes it
 * from X-Forwarded-For only when the connection comes from a proxy named in TRUST_PROXY (app.ts `trustProxy`: the web
 * server); the web server in turn sets that header from its own connection (apps/web/server/clientAddress.mjs).
 */
export function callerAddress(req: FastifyRequest): string {
  return req.ip;
}
