import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { yearCreateOpening } from '../modules/masters/year.js';

/**
 * Year Create's opening values (desktop MS_YEAR_Load → CLEAR_DATA → BtnCancel_Click, MS_YEAR.cs:883, :917-919,
 * :993-1055): GET /years/defaults answers the financial year that contains the shop's today with its dates and start
 * month, and whether the company counts alternate years (MS_OPNCOMP.cs:475; the Start Month box, :884-893). The server
 * answers, in the business time zone and from the company's own setting, so a browser's clock or zone and a company that
 * has no year row yet change nothing. The year list and the save stay in `txn.ts`. Its own file so `txn.ts` does not grow.
 */
export interface YearCreateRouteHelpers {
  prisma: any;
  auth: any;
  guard: (
    req: FastifyRequest,
    reply: FastifyReply,
    action: 'view' | 'create' | 'update' | 'delete' | 'print',
  ) => boolean;
  scopeOf: (req: FastifyRequest) => { tenantId: string; coCode: string };
  run: (reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) => Promise<unknown>;
}

export function registerYearCreateRoutes(app: FastifyInstance, h: YearCreateRouteHelpers): void {
  const { prisma, auth, guard, scopeOf, run } = h;
  app.get('/years/defaults', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const s = scopeOf(req);
    return run(reply, 200, () =>
      yearCreateOpening(prisma, { tenantId: s.tenantId, coCode: s.coCode }),
    );
  });
}
