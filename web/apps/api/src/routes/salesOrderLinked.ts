import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  LinkedPurchaseForbiddenError,
  linkedPurchaseViewsTx,
  purchaseViewCheck,
} from '../modules/sales/linkedOldPurchaseSale.js';
import { billsWithOrderAdvanceTx } from '../modules/sales/orderDeleteRule.js';
import { getSalesOrder } from '../modules/sales/salesOrder.js';
import { salesOrderLinkedHook } from '../modules/sales/salesOrderLinkedPurchase.js';
import type { VoucherScope } from '../modules/vouchers/numbering.js';

type Run = (reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) => Promise<unknown>;

/**
 * G06: the Sales Order routes' linked URD purchase (salesOrderLinkedPurchase.ts), kept out of routes/txn.ts (size
 * budget). POST / PUT take `linkedOldPurchase: { gold?, silver?, remove? }` in the purchase writer's
 * shape, as POST /sales does; a change to a stored purchase needs Purchase Edit and a removal Purchase Delete, refused
 * 403 naming it. GET returns `linkedOldPurchases`.
 */
export function salesOrderLinkRoutes(h: {
  prisma: any;
  body: (req: FastifyRequest) => Record<string, any>;
  purchaseInputOf: (req: FastifyRequest, b: Record<string, any>) => Record<string, any>;
  sess: (req: FastifyRequest) => {
    tenantId: string;
    sub: string;
    coCode: string;
    loginCoCode: string;
  };
}) {
  const sessionOf = (req: FastifyRequest, lcCode: string) => {
    const s = h.sess(req);
    return { ...s, loginName: s.sub, lcCode };
  };
  return {
    /** The order input with its linked-purchase hook (none unless the body carries or the order has a purchase). */
    input<T extends { scope: VoucherScope; acCode: string }>(req: FastifyRequest, input: T) {
      return {
        ...input,
        linkedHook: salesOrderLinkedHook(
          input,
          h.body(req).linkedOldPurchase,
          (x) => h.purchaseInputOf(req, x),
          sessionOf(req, input.scope.lcCode),
          h.body(req).oldMetalOff,
        ),
      };
    },
    /** `run` with the linked purchase's missing Purchase right as a 403 naming it (as the sale routes). */
    async run(run: Run, reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) {
      return run(reply, okCode, fn).catch((e) => {
        if (!(e instanceof LinkedPurchaseForbiddenError)) throw e;
        return reply
          .code(403)
          .send({ error: 'forbidden', form: e.form, action: e.action, message: e.message });
      });
    },
    /** GET /sales-orders/:vchNo with the purchases linked to the order (the reopen view with the Purchase view right). */
    async get(req: FastifyRequest, scope: VoucherScope, vchNo: string) {
      // One read transaction: the order and the purchases linked to it.
      return getSalesOrder(h.prisma, scope, vchNo, {
        extra: async (tx, voucherNo) => ({
          advanceInBills: await billsWithOrderAdvanceTx(tx, scope, voucherNo), // U493
          linkedOldPurchases: await linkedPurchaseViewsTx(
            tx,
            scope,
            voucherNo,
            purchaseViewCheck(sessionOf(req, scope.lcCode)),
          ),
        }),
      });
    },
  };
}
