import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  BackupRestoreError,
  applyBackupRestore,
  previewBackupRestore,
  type BackupRestoreScope,
} from '../modules/ops/backupRestoreOps.js';
import { CompanyBackupValidationError } from '../modules/ops/backupManifest.js';
import { restoreRequestLimit } from '../modules/ops/backupLimits.js';
import { isTransactionTimeout } from '../modules/shared/txBudget.js';

interface BackupRestoreRouteDeps {
  prisma: any;
  auth: { preHandler: unknown };
  requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  guard: (req: FastifyRequest, reply: FastifyReply, action: 'delete') => boolean;
  sess: (req: FastifyRequest) => any;
}

const archiveSchema = { type: 'object' } as const;
const PREVIEW_FIELDS = ['doc'];
const RESTORE_FIELDS = ['doc', 'coCode', 'password', 'reason'];

/**
 * Company → Data Backup, Restore (B12, WP-C3; desktop UT_BKP.cs:1253-1273, modules/ops/backupRestoreOps.ts).
 *
 *   POST /backup/restore/preview  {doc}                              what the file is and what it would replace; no write
 *   POST /backup/restore          {doc, coCode, password, reason}    replace the signed-in company with the file
 *
 * Both are administrator-only in the route policy (a refusal answers with the desktop's Print-right text,
 * UT_BKP.cs:1258-1261) and checked again here, as the company reset does. The tenant and company come from the
 * signed-in session, never from the body.
 */
export function registerBackupRestoreRoutes(
  app: FastifyInstance,
  deps: BackupRestoreRouteDeps,
): void {
  const { prisma, auth, requireAuth, guard, sess } = deps;
  // One limit for the file Backup Data hands out and the file this accepts (modules/ops/backupLimits.ts), read once.
  const bodyLimit = restoreRequestLimit();
  const isAdmin = (req: FastifyRequest): boolean =>
    Boolean((req as FastifyRequest & { principal?: { isAdmin?: boolean } }).principal?.isAdmin);
  const refuse = (req: FastifyRequest, reply: FastifyReply) =>
    reply.code(403).send({
      error: 'forbidden',
      form: 'Utilities/Backup',
      action: (req.routeOptions.config as any)?.authorizationPolicy?.action ?? 'update',
      message: 'You Have No Print Rights.....',
    });
  /**
   * Before the body is read. The archive may be as large as the backup limit and the framework parses a body before
   * it runs a preHandler, so an unauthenticated caller, or one who is not an administrator, must be turned away first.
   */
  const gate = async (req: FastifyRequest, reply: FastifyReply) => {
    await requireAuth(req, reply);
    if (reply.sent) return;
    if (!isAdmin(req)) await refuse(req, reply);
  };
  /**
   * Fastify's default validator drops a field it does not know. A restore replaces a company, so an unknown field is
   * refused instead (the same rule as the stray-link deletion, routes/purchaseVoucher.ts).
   */
  const onlyFields = (allowed: string[]) => async (req: FastifyRequest, reply: FastifyReply) => {
    const body = req.body as Record<string, unknown> | null | undefined;
    if (body && typeof body === 'object' && Object.keys(body).some((key) => !allowed.includes(key)))
      await reply
        .code(400)
        .send({ error: 'invalid-request', message: 'Unexpected restore fields' });
  };
  const scopeOf = (req: FastifyRequest, reply: FastifyReply): BackupRestoreScope | null => {
    if (!guard(req, reply, 'delete')) return null;
    if (!isAdmin(req)) {
      void refuse(req, reply);
      return null;
    }
    const s = sess(req);
    return {
      tenantId: s.tenantId,
      coCode: s.coCode,
      coYear: s.coYear,
      loginCoCode: s.loginCoCode,
      operator: String(s.sub ?? ''),
    };
  };
  const answer = async (req: FastifyRequest, reply: FastifyReply, fn: () => Promise<unknown>) => {
    try {
      return reply.code(200).send(await fn());
    } catch (error) {
      if (error instanceof BackupRestoreError)
        return reply.code(error.statusCode).send({
          error: 'backup-restore',
          code: error.code,
          message: error.message,
          ...(error.statusCode === 503 ? { retryable: true } : {}),
        });
      if (error instanceof CompanyBackupValidationError)
        return reply.code(400).send({ error: error.name, message: error.message });
      // A rolled-back budget failure is a retryable 503 (app.ts), never a failure of the file below.
      if (isTransactionTimeout(error)) throw error;
      // The database refused a row and the whole restore rolled back. What it said (a constraint, a table, a value)
      // is the server's business: it goes to the log with the request id, and the caller gets that id to quote.
      const detail = String((error as { message?: string })?.message ?? '');
      if (
        (error as { code?: string })?.code === 'P2010' ||
        /Raw query failed|violates|not-null|duplicate key|value too long/i.test(detail)
      ) {
        req.log.error({ err: error, correlationId: req.id }, 'backup restore failed; rolled back');
        return reply.code(422).send({
          error: 'backup-restore-failed',
          code: 'restore-failed',
          message:
            'The restore could not be completed and nothing was changed. Quote the reference below to support.',
          correlationId: req.id,
        });
      }
      throw error;
    }
  };

  app.post(
    '/backup/restore/preview',
    {
      ...(auth as any),
      onRequest: gate,
      preValidation: onlyFields(PREVIEW_FIELDS),
      bodyLimit,
      schema: {
        body: {
          type: 'object',
          required: ['doc'],
          additionalProperties: false,
          properties: { doc: archiveSchema },
        },
      },
    },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      return answer(req, reply, () =>
        previewBackupRestore(prisma, scope, (req.body as { doc: unknown }).doc),
      );
    },
  );

  app.post(
    '/backup/restore',
    {
      ...(auth as any),
      onRequest: gate,
      preValidation: onlyFields(RESTORE_FIELDS),
      bodyLimit,
      schema: {
        body: {
          type: 'object',
          required: ['doc', 'coCode', 'password', 'reason'],
          additionalProperties: false,
          properties: {
            doc: archiveSchema,
            coCode: { type: 'string', maxLength: 2 },
            password: { type: 'string', maxLength: 128 },
            reason: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      const body = req.body as { doc: unknown; coCode: string; password: string; reason: string };
      return answer(req, reply, () =>
        applyBackupRestore(prisma, scope, body.doc, {
          coCode: body.coCode,
          password: body.password,
          reason: body.reason,
        }),
      );
    },
  );
}
