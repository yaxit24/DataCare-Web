import type { FastifyInstance, FastifyRequest } from 'fastify';

export const TOO_MANY = 'Too many tries. Please wait a minute and try again.';

/** Counts this request on a limiter of @fastify/rate-limit; true when it is one too many. */
export async function tooMany(
  limiter: ReturnType<FastifyInstance['createRateLimit']>,
  req: FastifyRequest,
): Promise<boolean> {
  const count = await limiter(req);
  return !count.isAllowed && count.isExceeded;
}
