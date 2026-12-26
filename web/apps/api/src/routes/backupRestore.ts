import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  BackupRestoreError,
  applyBackupRestore,
  previewBackupRestore,
  type BackupRestoreScope,
} from '../modules/ops/backupRestoreOps.js';
import { CompanyBackupValidationError } from '../modules/ops/backupManifest.js';
import {
  BackupTooLargeError,
  RESTORE_PART_BYTES,
  companyBackupMaxBytes,
} from '../modules/ops/backupLimits.js';
import { openBackupFile } from '../modules/ops/backupSource.js';
import {
  RUNNING,
  RestoreUploads,
  removeLeftUploads,
  type UploadOwner,
  type UploadStep,
} from '../modules/ops/backupUploads.js';
import { isTransactionTimeout } from '../modules/shared/txBudget.js';

interface BackupRestoreRouteDeps {
  prisma: any;
  auth: { preHandler: unknown };
  requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  guard: (req: FastifyRequest, reply: FastifyReply, action: 'delete') => boolean;
  sess: (req: FastifyRequest) => any;
  uploads?: RestoreUploads;
  /** How long a request waits for the work before it answers that the work still runs. */
  answerWithinMs?: number;
}

/** Well under the ten minutes the web server waits for an answer (web/apps/web/next.config.mjs). */
const ANSWER_WITHIN_MS = 25_000;
const uploadIdSchema = { type: 'string', pattern: '^[0-9a-f-]{36}$' } as const;
const START_FIELDS = ['size'];
const PREVIEW_FIELDS = ['uploadId'];
const RESTORE_FIELDS = ['uploadId', 'coCode', 'password', 'reason'];

/**
 * The bytes of one part, as the request's body. Hooks that look for named fields in a body (auth/bookDataType.ts) list the
 * entries of an object, which for a plain Buffer is one entry per byte: over 1 GB of memory and seconds for each part.
 */
export class UploadPart {
  readonly #bytes: Buffer;
  constructor(bytes: Buffer) {
    this.#bytes = bytes;
  }
  get bytes(): Buffer {
    return this.#bytes;
  }
}

/**
 * Company → Data Backup, Restore (B12, WP-C3; desktop UT_BKP.cs:1253-1273, modules/ops/backupRestoreOps.ts).
 *
 *   POST   /backup/restore/uploads      {size}                 starts a file of that many bytes; answers its id
 *   PUT    /backup/restore/uploads/:id  ?offset=N, the bytes   the next part of it
 *   DELETE /backup/restore/uploads/:id                         the operator cancelled: the file is deleted
 *   POST   /backup/restore/preview      {uploadId}             what the file is and what it would replace; no write
 *   POST   /backup/restore              {uploadId, coCode, password, reason}   replace the signed-in company with it
 *   GET    /backup/restore/uploads/:id  ?step=preview|restore  how the check or the restore started last has ended
 *
 * The file is sent once, in parts (B275), and read as a stream, so neither this process nor the web server in front of it
 * ever holds it. A check or restore that takes longer than a request should answers 202 {running:true} and goes on; the
 * screen then asks for its end.
 *
 * All are administrator-only in the route policy (a refusal answers with the desktop's Print-right text,
 * UT_BKP.cs:1258-1261) and checked again here, as the company reset does. The tenant and company come from the
 * signed-in session, never from the body.
 */
export function registerBackupRestoreRoutes(
  app: FastifyInstance,
  deps: BackupRestoreRouteDeps,
): void {
  const { prisma, auth, requireAuth, guard, sess } = deps;
  const v2MaxBytes = companyBackupMaxBytes();
  const uploads = deps.uploads ?? new RestoreUploads();
  const answerWithinMs = deps.answerWithinMs ?? ANSWER_WITHIN_MS;
  void removeLeftUploads();
  app.addHook('onClose', () => uploads.close());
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
   * Before the body is read. A part of a file is megabytes and the framework parses a body before it runs a preHandler, so an unauthenticated caller, or one who is not an administrator, must be turned away first.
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
  const ownerOf = (scope: BackupRestoreScope, req: FastifyRequest): UploadOwner => ({
    tenantId: scope.tenantId,
    coCode: scope.coCode,
    sessionId: String(sess(req).sid ?? ''),
    operator: scope.operator,
  });
  const answer = async (req: FastifyRequest, reply: FastifyReply, fn: () => Promise<unknown>) => {
    try {
      const value = await fn();
      return value === RUNNING
        ? reply.code(202).send({ running: true })
        : reply.code(200).send(value);
    } catch (error) {
      if (error instanceof BackupTooLargeError)
        return reply
          .code(error.statusCode)
          .send({ error: error.code, message: error.message, limitBytes: error.limitBytes });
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
    '/backup/restore/uploads',
    {
      ...(auth as any),
      onRequest: gate,
      preValidation: onlyFields(START_FIELDS),
      schema: {
        body: {
          type: 'object',
          required: ['size'],
          additionalProperties: false,
          properties: { size: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER } },
        },
      },
    },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      return answer(req, reply, () =>
        uploads.begin(ownerOf(scope, req), (req.body as { size: number }).size),
      );
    },
  );

  const uploadParams = { type: 'object', properties: { id: uploadIdSchema } } as const;
  const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

  // In a scope of its own: only this route takes a body of plain bytes.
  void app.register(async (server) => {
    server.addContentTypeParser(
      'application/octet-stream',
      { parseAs: 'buffer' },
      (_req, body, done) => done(null, new UploadPart(body as Buffer)),
    );
    server.put(
      '/backup/restore/uploads/:id',
      {
        ...(auth as any),
        onRequest: gate,
        bodyLimit: RESTORE_PART_BYTES,
        schema: {
          params: uploadParams,
          querystring: {
            type: 'object',
            required: ['offset'],
            properties: {
              offset: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
            },
          },
        },
      },
      async (req, reply) => {
        const scope = scopeOf(req, reply);
        if (!scope) return reply;
        const { offset } = req.query as { offset: number };
        const part = req.body instanceof UploadPart ? req.body.bytes : Buffer.alloc(0);
        return answer(req, reply, () =>
          uploads.write(ownerOf(scope, req), idOf(req), offset, part),
        );
      },
    );
  });

  app.get(
    '/backup/restore/uploads/:id',
    {
      ...(auth as any),
      onRequest: gate,
      schema: {
        params: uploadParams,
        querystring: {
          type: 'object',
          required: ['step'],
          properties: { step: { type: 'string', enum: ['preview', 'restore'] } },
        },
      },
    },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      return answer(req, reply, () =>
        uploads.outcome(
          ownerOf(scope, req),
          idOf(req),
          (req.query as { step: UploadStep }).step,
          answerWithinMs,
        ),
      );
    },
  );

  app.delete(
    '/backup/restore/uploads/:id',
    { ...(auth as any), onRequest: gate, schema: { params: uploadParams } },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      return answer(req, reply, async () => {
        await uploads.cancel(ownerOf(scope, req), idOf(req));
        return { cancelled: true };
      });
    },
  );

  app.post(
    '/backup/restore/preview',
    {
      ...(auth as any),
      onRequest: gate,
      preValidation: onlyFields(PREVIEW_FIELDS),
      schema: {
        body: {
          type: 'object',
          required: ['uploadId'],
          additionalProperties: false,
          properties: { uploadId: uploadIdSchema },
        },
      },
    },
    async (req, reply) => {
      const scope = scopeOf(req, reply);
      if (!scope) return reply;
      const { uploadId } = req.body as { uploadId: string };
      const owner = ownerOf(scope, req);
      return answer(req, reply, async () => {
        uploads.start(owner, uploadId, 'preview', (path) =>
          previewBackupRestore(prisma, scope, () =>
            openBackupFile(targetOf(scope), path, v2MaxBytes),
          ),
        );
        return uploads.outcome(owner, uploadId, 'preview', answerWithinMs);
      });
    },
  );

  app.post(
    '/backup/restore',
    {
      ...(auth as any),
      onRequest: gate,
      preValidation: onlyFields(RESTORE_FIELDS),
      schema: {
        body: {
          type: 'object',
          required: ['uploadId', 'coCode', 'password', 'reason'],
          additionalProperties: false,
          properties: {
            uploadId: uploadIdSchema,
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
      const { uploadId, coCode, password, reason } = req.body as {
        uploadId: string;
        coCode: string;
        password: string;
        reason: string;
      };
      const owner = ownerOf(scope, req);
      return answer(req, reply, async () => {
        uploads.start(owner, uploadId, 'restore', (path) =>
          applyBackupRestore(
            prisma,
            scope,
            () => openBackupFile(targetOf(scope), path, v2MaxBytes),
            { coCode, password, reason },
          ),
        );
        return uploads.outcome(owner, uploadId, 'restore', answerWithinMs);
      });
    },
  );
}

const targetOf = (scope: BackupRestoreScope) => ({
  tenantId: scope.tenantId,
  companyCode: scope.coCode,
});
