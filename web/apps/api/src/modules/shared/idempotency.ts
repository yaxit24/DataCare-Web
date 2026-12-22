import { createHash } from 'node:crypto';
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  onSendHookHandler,
  RouteHandlerMethod,
} from 'fastify';
import { GUARDED_COMMANDS } from '@datacare/core';
import { withTxBudget, type TxBudgetPrisma } from './txBudget.js';
import { runWithCommand, type IdempotentCommand } from './idempotencyContext.js';

/**
 * Idempotent saves and deletes (N52, G29, decision D18; LITE-MASTER-PLAN WP-04).
 *
 * The web client sends `Idempotency-Key: <uuid>` with every write of `GUARDED_COMMANDS` (`@datacare/core`), and the
 * same key again when the same Save is pressed after an answer that never came. For a guarded route the API keeps one
 * receipt per (tenant, key) in `api_command_receipt`, written in the voucher's own transaction
 * (`idempotencyContext.ts`, hooked into `withTxBudget`):
 *
 *  - the same key with the same request answers the stored status and body again, with
 *    `Idempotency-Replayed: true`, and writes nothing;
 *  - the same key with a different request (another body, user, company, location, year or address) answers
 *    `409 idempotency-key-reused`, which tells the same user what the earlier request saved (the error taxonomy in docs/handbook/web/engineering-standards.md §3 and D18);
 *  - a request without the header behaves as before, so an older page keeps working; the route-policy test
 *    (`test/idempotencyRoutePolicy.test.ts`) requires the pages of guarded routes to send it;
 *  - a request that was refused after a committed step keeps no receipt, so it can never be answered as saved;
 *  - a failed save rolls its receipt back with the voucher, so a corrected retry with the same key is a new save.
 *
 * Receipts expire after the retention (D18: 30 days unless the finance owner sets another;
 * `DATACARE_IDEMPOTENCY_RETENTION_HOURS`). `purgeExpiredCommandReceipts` deletes them; a guarded request runs it
 * for its tenant at most once an hour. An expired key is free again.
 *
 * The desktop has no equivalent: its Save is a local button press, never a retried HTTP request.
 */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_REPLAYED_HEADER = 'Idempotency-Replayed';
const DEFAULT_RETENTION_HOURS = 30 * 24;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

export class IdempotencyConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConfigurationError';
  }
}

/** Receipt retention in hours: D18's 30 days, or a validated operator setting (1 hour to 400 days). */
export function idempotencyRetentionHours(): number {
  const raw = process.env.DATACARE_IDEMPOTENCY_RETENTION_HOURS?.trim();
  if (!raw) return DEFAULT_RETENTION_HOURS;
  const hours = Number(raw);
  if (!/^\d+$/.test(raw) || hours < 1 || hours > 9600)
    throw new IdempotencyConfigurationError(
      'DATACARE_IDEMPOTENCY_RETENTION_HOURS must be a whole number of hours from 1 to 9600',
    );
  return hours;
}

/** The header's key, or null when it is not 1-128 visible ASCII characters (RFC 9110 field value, no spaces). */
export function parseIdempotencyKey(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') return null;
  return /^[\x21-\x7e]{1,128}$/.test(value) ? value : null;
}

/** JSON with every object's keys sorted, so the same request always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export interface CommandIdentity {
  readonly method: string;
  readonly route: string;
  readonly actor: string;
  readonly coCode: string;
  readonly lcCode: string;
  readonly coYear?: string;
  readonly body: unknown;
  /** The route's parameters and query: a change of voucher 5 is not a change of voucher 6. */
  readonly params?: unknown;
  readonly query?: unknown;
}

const filled = (value: unknown): boolean =>
  value !== null && typeof value === 'object' && Object.keys(value).length > 0;

/** sha256 of the request as the server will execute it: address, signed-in user, session scope and body. */
export function requestSha256(identity: CommandIdentity): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        method: identity.method,
        route: identity.route,
        actor: identity.actor,
        scope: [identity.coCode, identity.lcCode, identity.coYear ?? ''],
        body: identity.body ?? null,
        ...(filled(identity.params) ? { params: identity.params } : {}),
        ...(filled(identity.query) ? { query: identity.query } : {}),
      }),
    )
    .digest('hex');
}

interface StoredReceipt {
  route: string;
  actor: string;
  request_sha256: string;
  response_status: number;
  response_body: string | null;
}

async function readReceipt(
  prisma: TxBudgetPrisma,
  command: IdempotentCommand,
): Promise<StoredReceipt | undefined> {
  const rows = await withTxBudget(
    prisma,
    command.tenantId,
    'read',
    (tx) =>
      tx.$queryRaw<StoredReceipt[]>`
      SELECT route, actor, request_sha256, response_status, response_body::text AS response_body
        FROM "api_command_receipt"
       WHERE tenant_id = ${command.tenantId} AND idempotency_key = ${command.key}
         AND expires_at > now()`,
  );
  return rows[0];
}

/** The voucher number an earlier answer carries, as the screens show it. */
function savedVoucherNo(body: string | null): string {
  try {
    const saved = JSON.parse(body ?? 'null') as { voucherNo?: unknown; vchNo?: unknown } | null;
    const no = String(saved?.voucherNo ?? saved?.vchNo ?? '').trim();
    return /^\d{1,5}$/.test(no) ? no.padStart(5, '0') : '';
  } catch {
    return '';
  }
}

/**
 * The key belongs to an earlier request that was saved, and this one is different: the user pressed Save, the answer
 * was lost, the entry was changed and Save was pressed again. The user who sent the earlier one is told what it saved.
 */
function keyReused(command: IdempotentCommand, stored: StoredReceipt) {
  const own =
    stored.actor === command.actor &&
    stored.route === command.route &&
    stored.response_body !== null;
  const vchNo = own && command.method === 'POST' ? savedVoucherNo(stored.response_body) : '';
  const message = !own
    ? 'This Save was already used for something else. Nothing was saved now. Press Save again.'
    : command.method !== 'POST'
      ? 'Your earlier change had already reached the server and is saved. What you changed after it is NOT saved. Open it again and make the later change there.'
      : vchNo
        ? `Your earlier Save had already reached the server: it is voucher ${vchNo}. What you changed after it is NOT saved. Open voucher ${vchNo} to change it. Press Save again only if this is one more voucher.`
        : 'Your earlier Save had already reached the server and is saved. What you changed after it is NOT saved. Open it again and make the later change there.';
  return { error: 'idempotency-key-reused', message, ...(vchNo ? { saved: { vchNo } } : {}) };
}

/** The stored answer for a key: the original response, or 409 when the key belongs to another request. */
function storedAnswer(
  command: IdempotentCommand,
  stored: StoredReceipt,
): { status: number; body: string; replayed: boolean } {
  if (stored.request_sha256 !== command.requestSha256 || stored.response_body === null)
    return { status: 409, body: JSON.stringify(keyReused(command, stored)), replayed: false };
  return { status: stored.response_status, body: stored.response_body, replayed: true };
}

function send(reply: FastifyReply, answer: ReturnType<typeof storedAnswer>): FastifyReply {
  if (answer.replayed) reply.header(IDEMPOTENCY_REPLAYED_HEADER, 'true');
  return reply.code(answer.status).type('application/json; charset=utf-8').send(answer.body);
}

/** Delete one tenant's expired receipts; returns how many. */
export async function purgeExpiredCommandReceipts(
  prisma: TxBudgetPrisma,
  tenantId: string,
): Promise<number> {
  return withTxBudget(
    prisma,
    tenantId,
    'voucher',
    (tx) =>
      tx.$executeRaw`
      DELETE FROM "api_command_receipt" WHERE tenant_id = ${tenantId} AND expires_at <= now()`,
  );
}

export interface IdempotencyDependencies {
  /** The signed-in session, once authentication ran; undefined otherwise. */
  session(
    req: FastifyRequest,
  ): { tenantId: string; sub: string; coCode: string; lcCode: string; coYear?: string } | undefined;
  /** True when the route's rights check passed (the handler refuses otherwise). */
  authorized(req: FastifyRequest): boolean;
}

/**
 * What a change or a delete is about: one voucher or master of one company, location and year. Books are left out (the
 * address does not always name one), so two books' vouchers of one number wait for each other, which is harmless.
 */
function targetOf(
  url: string,
  params: unknown,
  session: { coCode: string; lcCode: string; coYear?: string },
): string {
  const values = Object.values((params ?? {}) as Record<string, unknown>).map((value) =>
    String(value).replace(/^0+(?=\d)/, ''),
  );
  const family = url.replace(/\/multi(?=\/|$)/, '').replace(/\/:[^/]+/g, '');
  return [family, session.coCode, session.lcCode, session.coYear ?? '', ...values].join('|');
}

const guardedByApp = new WeakMap<FastifyInstance, Set<string>>();

/** `METHOD /path` of every route this app wrapped with the guard (read by the route-policy test). */
export function idempotencyGuardedRoutes(app: FastifyInstance): ReadonlySet<string> {
  return guardedByApp.get(app) ?? new Set();
}

/**
 * Wrap every route of `GUARDED_COMMANDS` as it is registered. Call before the routes are registered and
 * after the authentication preHandler is added, so the guard runs after authentication, scope and rights.
 */
export function registerIdempotency(
  app: FastifyInstance,
  prisma: TxBudgetPrisma,
  deps: IdempotencyDependencies,
): void {
  const specs = new Map(GUARDED_COMMANDS.map((spec) => [`${spec.method} ${spec.url}`, spec]));
  const guarded = new Set<string>();
  guardedByApp.set(app, guarded);
  const pending = new WeakMap<FastifyRequest, IdempotentCommand>();
  // The guarded requests this process is answering. A second one with the same key waits for the first one's answer to be
  // stored as it was sent: the receipt of a committed save holds the writer's result until the route has shaped it.
  const answering = new Map<string, Promise<void>>();
  const answered = new WeakMap<FastifyRequest, () => void>();
  const lastPurge = new Map<string, number>();

  const purgeIfDue = async (req: FastifyRequest, tenantId: string) => {
    const now = Date.now();
    if (now - (lastPurge.get(tenantId) ?? 0) < PURGE_INTERVAL_MS) return;
    lastPurge.set(tenantId, now);
    try {
      await purgeExpiredCommandReceipts(prisma, tenantId);
    } catch (error) {
      req.log.warn({ err: error }, 'idempotency receipt purge failed');
    }
  };

  // Runs before the response leaves. Closes the command, so the audit write after it can never claim; answers a
  // duplicate that lost the race from the winner's receipt; and keeps the stored body equal to what was sent.
  const onSend: onSendHookHandler = async (req, reply, payload) => {
    try {
      return await finish(req, reply, payload);
    } finally {
      answered.get(req)?.();
    }
  };
  const finish = async (req: FastifyRequest, reply: FastifyReply, payload: unknown) => {
    const command = pending.get(req);
    if (!command) return payload;
    pending.delete(req);
    command.closed = true;
    if (command.conflict) {
      const stored = await readReceipt(prisma, command);
      if (!stored) return payload;
      const answer = storedAnswer(command, stored);
      if (answer.replayed) reply.header(IDEMPOTENCY_REPLAYED_HEADER, 'true');
      reply.code(answer.status).type('application/json; charset=utf-8');
      return answer.body;
    }
    if (command.committed && reply.statusCode >= 400 && reply.statusCode < 500) {
      // Refused after a step had committed: the next press of Save must run, not be told that it was saved.
      await withTxBudget(
        prisma,
        command.tenantId,
        'voucher',
        (tx) =>
          tx.$executeRaw`
          DELETE FROM "api_command_receipt"
           WHERE tenant_id = ${command.tenantId} AND idempotency_key = ${command.key}`,
      );
      return payload;
    }
    if (
      command.committed &&
      typeof payload === 'string' &&
      reply.statusCode === command.status &&
      payload !== command.body
    ) {
      // The route reshaped the writer's result after its transaction; store what the client actually got.
      await withTxBudget(
        prisma,
        command.tenantId,
        'voucher',
        (tx) =>
          tx.$executeRaw`
          UPDATE "api_command_receipt" SET response_body = ${payload}::json
           WHERE tenant_id = ${command.tenantId} AND idempotency_key = ${command.key}`,
      );
    }
    return payload;
  };

  app.addHook('onRoute', (routeOptions) => {
    const methods = Array.isArray(routeOptions.method)
      ? routeOptions.method
      : [routeOptions.method];
    const spec = methods.map((method) => specs.get(`${method} ${routeOptions.url}`)).find(Boolean);
    if (!spec) return;
    const original = routeOptions.handler as RouteHandlerMethod;
    const handler = async function idempotentCommand(
      this: FastifyInstance,
      req: FastifyRequest,
      reply: FastifyReply,
    ) {
      const header = req.headers[IDEMPOTENCY_KEY_HEADER];
      const session = deps.session(req);
      if (header === undefined || !session || !deps.authorized(req))
        return original.call(this, req, reply);
      const key = parseIdempotencyKey(header);
      if (!key)
        return reply.code(400).send({
          error: 'invalid-idempotency-key',
          message: 'Idempotency-Key must be 1 to 128 visible ASCII characters',
        });
      const command: IdempotentCommand = {
        tenantId: session.tenantId,
        key,
        method: spec.method,
        route: spec.url,
        requestSha256: requestSha256({
          method: spec.method,
          route: spec.url,
          actor: session.sub,
          coCode: session.coCode,
          lcCode: session.lcCode,
          coYear: session.coYear,
          body: req.body,
          params: req.params,
          query: req.query,
        }),
        ...(spec.method === 'POST' ? {} : { target: targetOf(spec.url, req.params, session) }),
        actor: session.sub,
        status: spec.status,
        retentionHours: idempotencyRetentionHours(),
        claimed: false,
        committed: false,
        conflict: false,
        closed: false,
      };
      const address = `${session.tenantId}|${key}`;
      for (let first; (first = answering.get(address));) await first;
      let handled = false;
      let release!: () => void;
      const done = new Promise<void>((resolve) => (release = resolve));
      const settle = () => {
        if (answering.get(address) === done) answering.delete(address);
        release();
      };
      answering.set(address, done);
      answered.set(req, settle);
      // An answer that never reaches onSend (another hook failed) must not hold the key.
      reply.raw.once('close', () => {
        if (handled) settle();
      });
      await purgeIfDue(req, session.tenantId);
      const stored = await readReceipt(prisma, command);
      if (stored) return send(reply, storedAnswer(command, stored));
      pending.set(req, command);
      try {
        return await runWithCommand(command, () => original.call(this, req, reply));
      } catch (error) {
        // A duplicate that lost the race: answer from the winner's receipt instead of the claim error.
        if (command.conflict && !reply.sent) {
          pending.delete(req);
          command.closed = true;
          const winner = await readReceipt(prisma, command);
          if (winner) return send(reply, storedAnswer(command, winner));
        }
        throw error;
      } finally {
        command.closed = true;
        handled = true;
        if (reply.raw.destroyed) settle();
      }
    };
    routeOptions.handler = handler;
    const existing = routeOptions.onSend;
    routeOptions.onSend = [
      ...(existing === undefined ? [] : Array.isArray(existing) ? existing : [existing]),
      onSend,
    ];
    for (const method of methods) guarded.add(`${method} ${routeOptions.url}`);
  });
}
