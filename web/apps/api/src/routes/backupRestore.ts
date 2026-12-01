import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  BackupRestoreError,
  applyBackupRestore,
  previewBackupRestore,
  type BackupRestoreScope,
} from '../modules/ops/backupRestoreOps.js';
import { CompanyBackupValidationError } from '../modules/ops/backupManifest.js';
import { isTransactionTimeout } from '../modules/shared/txBudget.js';

interface BackupRestoreRouteDeps {
  prisma: any;
  auth: { preHandler: unknown };
  requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  guard: (req: FastifyRequest, reply: FastifyReply, action: 'delete') => boolean;
  sess: (req: FastifyRequest) => any;
}

/**
 * The largest archive the restore accepts. A company's year as one JSON file, images included, is held in memory as
 * text and as rows while it is checked, so the limit is deliberately finite.
 */
export const RESTORE_BODY_LIMIT = 256 * 1024 * 1024;

const archiveSchema = { type: 'object' } as const;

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
   * Before the body is read. The archive may be 256 MB and the framework parses a body before it runs a preHandler, so
   * an unauthenticated caller, or one who is not an administrator, must be turned away first.
   */
  const gate = async (req: FastifyRequest, reply: FastifyReply) => {
    await requireAuth(req, reply);
    if (reply.sent) return;
    if (!isAdmin(req)) await refuse(req, reply);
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
  const answer = async (reply: FastifyReply, fn: () => Promise<unknown>) => {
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
      // A rolled-back budget failure is a retryable 503 (app.ts), never a 400 below.
      if (isTransactionTimeout(error)) throw error;
      // A refused row rolled the whole restore back; say so as the other writers do (dataImport.ts).
      const detail = String((error as { message?: string })?.message ?? '');
      if (
        (error as { code?: string })?.code === 'P2010' ||
        /Raw query failed|violates|not-null|duplicate key|value too long/i.test(detail)
      ) {
        const reason = detail.match(/Message: `([^`]+)`/)?.[1] ?? detail;
        return reply.code(400).send({
          error: 'backup-restore-failed',
          message: `The restore failed and nothing was changed: ${reason.replace(/^ERROR:\s*/, '').slice(0, 200)}`,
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
      bodyLimit: RESTORE_BODY_LIMIT,
      schema: { body: { type: 'object', required: ['doc'], properties: { doc: archiveSchema } } },
    },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      return answer(reply, () =>
        previewBackupRestore(prisma, scope, (req.body as { doc: unknown }).doc),
      );
    },
  );

  app.post(
    '/backup/restore',
    {
      ...(auth as any),
      onRequest: gate,
      bodyLimit: RESTORE_BODY_LIMIT,
      schema: {
        body: {
          type: 'object',
          required: ['doc', 'coCode', 'password', 'reason'],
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
      return answer(reply, () =>
        applyBackupRestore(prisma, scope, body.doc, {
          coCode: body.coCode,
          password: body.password,
          reason: body.reason,
        }),
      );
    },
  );
}
