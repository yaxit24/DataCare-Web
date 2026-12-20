import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  applyRepair,
  listRepairs,
  previewRepair,
  repairHistory,
} from '../modules/utilities/dataRepair.js';
import '../modules/utilities/dataRepairOps.js';
import { dataRefreshOperationIds } from '../modules/utilities/dataRefreshOps.js';
import { accountCheck, accountRefreshFamilies } from '../modules/utilities/accountRefresh.js';
import { stockAreaList, stockCheck } from '../modules/utilities/stockRefresh.js';
import { stockRepairAreas } from '../modules/utilities/stockRefreshApply.js';
import { undoAuthorityFor, undoRun } from '../modules/utilities/dataRefreshUndo.js';
import {
  answerRepair,
  checkSchemaFor,
  inspectRequest,
  invalidRequest,
  STOCK_LIST_SCHEMA,
  UNDO_SCHEMA,
} from './dataRefreshContract.js';

interface DataRepairRouteDeps {
  prisma: any;
  auth: { preHandler: unknown };
  guard: (req: FastifyRequest, reply: FastifyReply, action: 'view' | 'delete' | 'print') => boolean;
  sess: (req: FastifyRequest) => any;
  run: (reply: FastifyReply, status: number, fn: () => Promise<unknown>) => Promise<unknown>;
}

/** Existing Data Repair URLs, extracted so the frozen transaction route file does not grow. */
export function registerDataRepairRoutes(app: FastifyInstance, deps: DataRepairRouteDeps): void {
  const { prisma, auth, guard, sess, run } = deps;

  app.get('/utilities/data-repair/operations', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return {
      operations: listRepairs().map((operation) => ({
        id: operation.id,
        title: operation.title,
        description: operation.description,
        desktopSource: operation.desktopSource,
        risk: operation.risk,
        tables: operation.tables,
        applyAvailable: operation.applyAvailable !== false,
        blockedReason: operation.blockedReason ?? null,
        completionText: operation.completionText ?? null,
      })),
    };
  });

  app.post('/utilities/data-repair/:id/preview', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = sess(req);
    return run(reply, 200, () =>
      previewRepair(
        prisma,
        String((req.params as any).id),
        {
          tenantId: scope.tenantId,
          coCode: scope.coCode,
          lcCode: scope.lcCode,
          coYear: scope.coYear,
        },
        scope.sub ?? 'unknown',
      ),
    );
  });

  app.post('/utilities/data-repair/:id/apply', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    const scope = sess(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const applied = await applyRepair(
        prisma,
        String((req.params as any).id),
        {
          tenantId: scope.tenantId,
          coCode: scope.coCode,
          lcCode: scope.lcCode,
          coYear: scope.coYear,
        },
        {
          previewHash: String(body.previewHash ?? ''),
          confirmation: body.confirmation ? String(body.confirmation) : undefined,
          operator: scope.sub ?? 'unknown',
          loginCoCode: scope.loginCoCode,
          reason: body.reason ? String(body.reason) : undefined,
          operatorPassword: body.operatorPassword ? String(body.operatorPassword) : undefined,
          backupReference: body.backupReference ? String(body.backupReference) : undefined,
        },
      );
      return reply.code(200).send(applied);
    } catch (error: any) {
      if (
        error?.name === 'RepairError' &&
        (error.code === 'reauthentication-required' || error.code === 'reauthentication-failed')
      ) {
        return reply
          .code(403)
          .send({ error: 'RepairError', code: error.code, message: error.message });
      }
      if (error?.name === 'RepairError') {
        return reply
          .code(400)
          .send({ error: 'RepairError', code: error.code, message: error.message });
      }
      throw error;
    }
  });

  app.get('/utilities/data-repair/runs', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const scope = sess(req);
    return {
      runs: await repairHistory(prisma, { tenantId: scope.tenantId, coCode: scope.coCode }),
    };
  });

  // Data Refresh (desktop MS_UPDATE): the six operator actions under the caption's Print right. The same registered
  // repairs, narrowed to the six; the advanced Data Repair console above stays administrator-only.
  const SIX = new Set(dataRefreshOperationIds());
  const six = (req: FastifyRequest, reply: FastifyReply): string | null => {
    const id = String((req.params as any).id);
    if (SIX.has(id)) return id;
    void reply.code(404).send({ error: 'unknown-operation' });
    return null;
  };
  const scopeOf = (req: FastifyRequest) => {
    const s = sess(req);
    return { tenantId: s.tenantId, coCode: s.coCode, lcCode: s.lcCode, coYear: s.coYear };
  };

  app.get('/utilities/data-refresh/operations', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    return {
      operations: listRepairs()
        .filter((operation) => SIX.has(operation.id))
        .map((operation) => ({
          id: operation.id,
          title: operation.title,
          description: operation.description,
          desktopSource: operation.desktopSource,
          risk: operation.risk,
          tables: operation.tables,
          applyAvailable: operation.applyAvailable !== false,
          blockedReason: operation.blockedReason ?? null,
          completionText: operation.completionText ?? null,
          // A pure check is read over GET /utilities/data-refresh/checks/:id and records nothing.
          check: operation.recordPreview === false,
        })),
      accountFamilies: accountRefreshFamilies(),
      stockAreas: stockAreaList(),
      stockRepairAreas: stockRepairAreas(),
    };
  });

  // The Stock check's per-voucher list of one area, a page at a time (read-only; the preview shows page one).
  app.get(
    '/utilities/data-refresh/stock/:area/vouchers',
    {
      ...(auth as object),
      attachValidation: true,
      schema: STOCK_LIST_SCHEMA,
      preValidation: inspectRequest(STOCK_LIST_SCHEMA),
    },
    async (req, reply) => {
      if (!guard(req, reply, 'print')) return;
      if (invalidRequest(req, reply)) return;
      const { area } = req.params as { area: string };
      const query = req.query as { offset?: string; limit?: string; status?: string };
      return answerRepair(req, reply, () =>
        stockCheck(prisma, area, scopeOf(req), {
          offset: query.offset === undefined ? 0 : Number(query.offset),
          limit: query.limit === undefined ? 50 : Number(query.limit),
          status: query.status,
        }),
      );
    },
  );

  // The Account check's per-voucher list, a page at a time (read-only; the audited preview shows the first page).
  app.get('/utilities/data-refresh/account/:family/vouchers', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const query = (req.query ?? {}) as Record<string, unknown>;
    try {
      return await accountCheck(prisma, String((req.params as any).family), scopeOf(req), {
        offset: Number(query.offset ?? 0) || 0,
        limit: Number(query.limit ?? 50) || 50,
        status: query.status ? String(query.status) : undefined,
      });
    } catch (error: any) {
      if (error?.name === 'RepairError')
        return reply
          .code(error.code === 'unknown-operation' ? 404 : 400)
          .send({ error: 'RepairError', code: error.code, message: error.message });
      throw error;
    }
  });

  // A pure check (Stock, Old Field): read over GET, so that looking at it writes nothing at all, not even the request audit
  // every authenticated POST gets. The same preview as POST .../:id/preview, for the operations that record none.
  const checkSchema = checkSchemaFor(
    listRepairs()
      .filter((operation) => operation.recordPreview === false && SIX.has(operation.id))
      .map((operation) => operation.id),
  );
  app.get(
    '/utilities/data-refresh/checks/:id',
    {
      ...(auth as object),
      attachValidation: true,
      schema: checkSchema,
      preValidation: inspectRequest(checkSchema),
    },
    async (req, reply) => {
      if (!guard(req, reply, 'print')) return;
      if (invalidRequest(req, reply)) return;
      const { id } = req.params as { id: string };
      return answerRepair(req, reply, () =>
        previewRepair(prisma, id, scopeOf(req), sess(req).sub ?? 'unknown'),
      );
    },
  );

  app.post('/utilities/data-refresh/:id/preview', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const id = six(req, reply);
    if (!id) return;
    return run(reply, 200, () =>
      previewRepair(prisma, id, scopeOf(req), sess(req).sub ?? 'unknown'),
    );
  });

  app.post('/utilities/data-refresh/:id/apply', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const id = six(req, reply);
    if (!id) return;
    const scope = sess(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const applied = await applyRepair(prisma, id, scopeOf(req), {
        previewHash: String(body.previewHash ?? ''),
        confirmation: body.confirmation ? String(body.confirmation) : undefined,
        operator: scope.sub ?? 'unknown',
        loginCoCode: scope.loginCoCode,
        reason: body.reason ? String(body.reason) : undefined,
        operatorPassword: body.operatorPassword ? String(body.operatorPassword) : undefined,
        backupReference: body.backupReference ? String(body.backupReference) : undefined,
      });
      return reply.code(200).send(applied);
    } catch (error: any) {
      if (
        error?.name === 'RepairError' &&
        (error.code === 'reauthentication-required' || error.code === 'reauthentication-failed')
      )
        return reply
          .code(403)
          .send({ error: 'RepairError', code: error.code, message: error.message });
      if (error?.name === 'RepairError')
        return reply
          .code(400)
          .send({ error: 'RepairError', code: error.code, message: error.message });
      // A failed write rolled the whole apply back; answer it as the other writers do (`run` in txn.ts).
      const text = String(error?.message ?? '');
      if (
        error?.code === 'P2010' ||
        /Raw query failed|violates|not-null|duplicate key/i.test(text)
      ) {
        req.log.warn({ err: error }, 'data refresh apply failed on invalid data');
        return reply.code(400).send({
          error: 'invalid-data',
          detail: 'Data Refresh could not be applied because the data is invalid.',
        });
      }
      throw error;
    }
  });

  app.get('/utilities/data-refresh/runs', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const s = sess(req);
    const runs = await repairHistory(prisma, {
      tenantId: s.tenantId,
      coCode: s.coCode,
      operationIds: [...SIX],
      canUndoIn: { lcCode: s.lcCode ?? null, coYear: s.coYear ?? null },
    });
    // What undoing a run asks for, published up front like the authority of an apply.
    return {
      runs: runs.map((run: any) =>
        run.can_undo
          ? {
              ...run,
              undo_authority: undoAuthorityFor(String(run.operation_id), {
                tenantId: s.tenantId,
                coCode: String(run.co_code),
              }),
            }
          : run,
      ),
    };
  });

  // Undo of an applied run of the session's company, location and year: the rows the repair replaced are put back,
  // all or nothing.
  app.post(
    '/utilities/data-refresh/runs/:runId/undo',
    {
      ...(auth as object),
      attachValidation: true,
      schema: UNDO_SCHEMA,
      preValidation: inspectRequest(UNDO_SCHEMA),
    },
    async (req, reply) => {
      if (!guard(req, reply, 'print')) return;
      if (invalidRequest(req, reply)) return;
      const session = sess(req);
      const { runId } = req.params as { runId: string };
      const body = req.body as {
        reason?: string;
        confirmation?: string;
        operatorPassword?: string;
        backupReference?: string;
      };
      return answerRepair(req, reply, () =>
        undoRun(prisma, runId, scopeOf(req), {
          operator: session.sub ?? 'unknown',
          loginCoCode: session.loginCoCode,
          reason: body.reason,
          confirmation: body.confirmation,
          operatorPassword: body.operatorPassword,
          backupReference: body.backupReference,
        }),
      );
    },
  );
}
