import type { FastifyReply, FastifyRequest } from 'fastify';
import { RepairError } from '../modules/utilities/dataRepair.js';
import { STOCK_STATUSES } from '../modules/utilities/stockRefresh.js';

/**
 * The request contract of the Data Refresh routes WP-D3 added (the Stock check's voucher list and the undo of a run),
 * kept out of the route file so that file stays small.
 *
 * Engineering standards §3: a JSON Schema for params, query and body with `additionalProperties: false`, no coercion
 * and no defaults in the schema; a 400 `invalid-request` that names the offending field paths; business refusals in
 * the typed taxonomy (403, 404, 409, 422); an unexpected failure answered 500 with a correlation ID and nothing else.
 *
 * Fastify's validator removes properties a schema does not list and coerces scalar types, so `inspectRequest` looks at
 * the request before validation and records every field the schema does not name and every value of the wrong type.
 * The route attaches the validation result (`attachValidation`) instead of failing early, so the right is checked
 * before the request is judged.
 */

export const STOCK_LIST_SCHEMA = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['area'],
    properties: { area: { type: 'string', pattern: '^[a-z][a-z-]{0,39}$' } },
  },
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      offset: { type: 'string', pattern: '^[0-9]{1,6}$' },
      limit: { type: 'string', pattern: '^([1-9][0-9]?|100)$' },
      status: { type: 'string', enum: [...STOCK_STATUSES] },
    },
  },
} as const;

/** A pure check, read over GET: its id is one of the operations that record nothing (`recordPreview: false`). */
export const checkSchemaFor = (ids: readonly string[]) =>
  ({
    params: {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: { id: { type: 'string', enum: [...ids] } },
    },
    querystring: { type: 'object', additionalProperties: false, properties: {} },
  }) as const;

export const UNDO_SCHEMA = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['runId'],
    properties: { runId: { type: 'string', pattern: '^[0-9]{1,18}$' } },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      reason: { type: 'string', maxLength: 500 },
      confirmation: { type: 'string', maxLength: 200 },
      operatorPassword: { type: 'string', maxLength: 200 },
      backupReference: { type: 'string', maxLength: 128 },
    },
  },
} as const;

interface Shape {
  properties: Readonly<Record<string, { type?: string }>>;
}
interface Schema {
  querystring?: Shape;
  body?: Shape;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `preValidation` hook: remember the unknown fields and the values of the wrong type, by path. */
export function inspectRequest(schema: Schema) {
  return async (req: FastifyRequest): Promise<void> => {
    const faults: string[] = [];
    const scan = (label: string, value: unknown, shape: Shape | undefined) => {
      if (!shape || !isRecord(value)) return;
      for (const [key, found] of Object.entries(value)) {
        const declared = shape.properties[key];
        if (!declared || (declared.type === 'string' && typeof found !== 'string'))
          faults.push(`${label}.${key}`);
      }
    };
    scan('query', req.query, schema.querystring);
    scan('body', req.body, schema.body);
    (req as FastifyRequest & { requestFaults?: string[] }).requestFaults = faults;
  };
}

interface ValidationIssue {
  instancePath: string;
  keyword: string;
  params: Record<string, unknown>;
}

const pathOf = (context: string | undefined, issue: ValidationIssue): string => {
  const root = context === 'querystring' ? 'query' : (context ?? 'request');
  const inner = issue.instancePath.split('/').filter(Boolean);
  if (issue.keyword === 'required' && typeof issue.params.missingProperty === 'string')
    inner.push(issue.params.missingProperty);
  return [root, ...inner].join('.');
};

/** Answer 400 `invalid-request` with every offending field path, or return false when the request is sound. */
export function invalidRequest(req: FastifyRequest, reply: FastifyReply): boolean {
  const faults = [...((req as FastifyRequest & { requestFaults?: string[] }).requestFaults ?? [])];
  const failure = req.validationError as
    (Error & { validation?: ValidationIssue[]; validationContext?: string }) | undefined;
  for (const issue of failure?.validation ?? [])
    faults.push(pathOf(failure?.validationContext, issue));
  if (!faults.length && !failure) return false;
  void reply.code(400).send({
    error: 'invalid-request',
    message: 'The request is not valid.',
    fields: [...new Set(faults.length ? faults : ['request'])],
  });
  return true;
}

const REFUSAL_STATUS: Readonly<Record<string, number>> = {
  'run-not-found': 404,
  'unknown-operation': 404,
  'already-undone': 409,
  'changed-since': 409,
  'reauthentication-required': 403,
  'reauthentication-failed': 403,
};

/**
 * Run `work` and send its result with 200. A refusal the repair framework raises (`RepairError`) is a business rule:
 * 404 when the thing is not there, 409 when it moved, 403 when the operator's identity is not proved, otherwise 422.
 * Anything else is logged and answered as an opaque 500 that carries only the correlation ID.
 */
export async function answerRepair(
  req: FastifyRequest,
  reply: FastifyReply,
  work: () => Promise<unknown>,
): Promise<FastifyReply> {
  try {
    return reply.code(200).send(await work());
  } catch (error) {
    if (error instanceof RepairError)
      return reply
        .code(REFUSAL_STATUS[error.code] ?? 422)
        .send({ error: error.code, message: error.message });
    req.log.error({ err: error }, 'data refresh route failed');
    return reply.code(500).send({ error: 'internal-error', requestId: req.id });
  }
}
