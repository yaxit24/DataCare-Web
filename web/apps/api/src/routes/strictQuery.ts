import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Engineering standards §3 (D16): a route's query schema is `additionalProperties: false`, and a request with a key the
 * schema does not name is answered 400 `invalid-request` with that key's path, not served as if the key were absent.
 *
 * Fastify's validator removes the properties a schema does not list before the handler runs, so the handler would never
 * see the stray key. A `preValidation` hook therefore records the raw keys first (`recordUnknownQuery`), and the handler
 * answers after the central authorization has run (`refuseUnknownQuery`): a caller without the right is told 403, not
 * what is wrong with its request. The Data Refresh routes do the same with their `inspectRequest` / `invalidRequest`
 * (dataRefreshContract.ts); this is the same contract for a plain query string, with no dependency on that module.
 */
declare module 'fastify' {
  interface FastifyRequest {
    /** The query keys the route's schema does not name, sorted; set by `recordUnknownQuery`. */
    unknownQueryKeys?: string[];
  }
  interface FastifyContextConfig {
    /**
     * The route parses its own report filters. The shared guard (app.ts `enforceReportFilters`) refuses a filter such as
     * `bookCode` on a /reports/* route that does not bind it in REPORT_FILTER_BINDINGS, which is right for a generic
     * report and wrong for one whose Book and Party boxes are its own selectors and which fails closed itself. The route
     * says so here, with its options, so no list in the shared file grows with every such report.
     */
    ownsReportFilters?: boolean;
  }
}

/** A `preValidation` hook: remember the query keys outside `allowed`. */
export function recordUnknownQuery(allowed: readonly string[]) {
  const known = new Set(allowed);
  return async (req: FastifyRequest): Promise<void> => {
    const query: unknown = req.query;
    const keys = typeof query === 'object' && query !== null ? Object.keys(query) : [];
    req.unknownQueryKeys = keys.filter((key) => !known.has(key)).sort();
  };
}

/** Answer 400 `invalid-request` naming every unknown key and return true, or return false when there is none. */
export function refuseUnknownQuery(req: FastifyRequest, reply: FastifyReply): boolean {
  const keys = req.unknownQueryKeys ?? [];
  if (!keys.length) return false;
  void reply.code(400).send({
    error: 'invalid-request',
    message: 'The request is not valid.',
    fields: keys.map((key) => `query.${key}`),
  });
  return true;
}
