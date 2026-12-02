import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PdfRenderer } from '../modules/reports/render.js';
import type { TxBudgetPrisma } from '../modules/shared/txBudget.js';
import { registerCashBankReportRoutes, type CashBankRouteHelpers } from './cashBankReport.js';
import { registerGstReportRoutes } from './gstReport.js';

/**
 * The two reports of WP-R3, registered together: the Gst Report (RP_GST, with its statutory Gstr 1, Gstr 2 and Gstr 3
 * prints) and the Cash Bank report (RP_CASH_BANK). txn.ts calls this one function, so the route registry of that file,
 * which is over its size budget and may not grow, takes no line for them beyond the one it already had for the Gst Report.
 */
export interface GstCashBankHelpers {
  prisma: TxBudgetPrisma;
  auth: { preHandler: (req: FastifyRequest, reply: FastifyReply) => Promise<void> };
  guard: CashBankRouteHelpers['guard'];
  readScope: (req: FastifyRequest) => {
    tenantId: string;
    coCode: string;
    lcCode: string;
    coYear?: string;
    dataType?: string;
  };
  pdfRenderer?: PdfRenderer;
}

export function registerGstCashBankRoutes(app: FastifyInstance, helpers: GstCashBankHelpers): void {
  const { prisma, auth, guard, readScope, pdfRenderer } = helpers;
  registerGstReportRoutes(app, { prisma, auth, scopeOf: readScope, pdfRenderer });
  registerCashBankReportRoutes(app, { prisma, auth, guard, readScope });
}
