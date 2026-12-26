import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { rowPicture } from '../modules/images/rowPicture.js';
import { getWholesaleQuotation } from '../modules/sales/rateCut.js';
import { wholesaleLots } from '../modules/sales/wholesaleLots.js';
import { saveWholesaleTouchRow } from '../modules/sales/wholesaleTouchRow.js';
import { wholesaleEntryHelps } from '../modules/sales/wholesaleEntryHelps.js';
import { wholesaleItemStock, wholesaleTagPick } from '../modules/sales/wholesaleTagPick.js';
import {
  assertWholesaleQuotationBook,
  quotationApprovalIssuedTag,
  saveWholesaleTouch,
  WholesaleLinkValidationError,
  wholesaleApprovalHelp,
  wholesaleApprovalImport,
  wholesaleOrderTagHelp,
  wholesaleQuotationHelp,
} from '../modules/sales/wholesaleLinks.js';
import type { VoucherScope } from '../modules/vouchers/numbering.js';

/**
 * The Wh Sales helps and imports (wholesaleLinks.ts), all under the Wh Sales right. Query names avoid `year` and
 * `book`, which are the session scope keys (businessScope.ts enforceRequestScope).
 */
export interface WholesaleLinkRouteHelpers {
  prisma: any;
  auth: any;
  guard: (
    req: FastifyRequest,
    reply: FastifyReply,
    action: 'view' | 'create' | 'update' | 'delete' | 'print',
  ) => boolean;
  scopeOf: (req: FastifyRequest) => VoucherScope;
  run: (reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) => Promise<unknown>;
  body: (req: FastifyRequest) => Record<string, any>;
  /** The logged-in user, whose employee the entry helps propose (B219). */
  mainUserOf: (req: FastifyRequest) => string;
}

export function registerWholesaleLinkRoutes(
  app: FastifyInstance,
  helpers: WholesaleLinkRouteHelpers,
): void {
  const { prisma, auth, guard, scopeOf, run, body, mainUserOf } = helpers;
  const query = (req: FastifyRequest) => req.query as Record<string, string | undefined>;

  // With `acCode` the same read answers what a pick needs: the party's stone rates and, with `tagNo`, the tag's stones as the
  // pick loads them (TR_WH_SALE.cs:10862-10985, :14677-14689).
  // `stockOf` answers the stock label of a row's item (:11368-11422).
  // `pictureOf` answers the row's picture (:14077-14169; WHS-040).
  // `lotOf` answers a lot's loose stock, or the list of lots (:11005-11056; WHS-074).
  const formHelps = (req: FastifyRequest): Promise<unknown> =>
    query(req).pictureOf
      ? rowPicture(prisma, scopeOf(req), query(req))
      : query(req).lotOf !== undefined
        ? wholesaleLots(prisma, scopeOf(req), query(req))
        : query(req).stockOf
          ? wholesaleItemStock(prisma, scopeOf(req), query(req))
          : query(req).acCode !== undefined
            ? wholesaleTagPick(prisma, scopeOf(req), query(req))
            : wholesaleEntryHelps(prisma, scopeOf(req), mainUserOf(req));
  // B219: the Employee a new voucher proposes (TR_WH_SALE.cs:12013-12020, :12146-12150), read once on open.
  app.get('/wholesale-sales/entry-helps', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => formHelps(req));
  });
  // WP-W1: Rate Cut and Wh Quotation are TR_WH_SALE on their own books (MDI_FORM.cs:8112, :8242), so the same
  // CLEAR_DATA; Tour Sales (TR_TOUR_SALE.cs:9926-9934) has "001" / mandatory blank and no employee-as-user.
  // Each is under its own form's right (routePolicyWholesale.ts).
  app.get('/rate-cut/entry-helps', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => formHelps(req));
  });
  app.get('/wholesale-quotations/entry-helps', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => formHelps(req));
  });
  app.get('/tour-sales/entry-helps', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () =>
      wholesaleEntryHelps(prisma, scopeOf(req), mainUserOf(req), {
        employeeAsUser: false,
        issueColumns: false,
      }),
    );
  });

  // TR_WH_SALE.cs:10287-10343: F1 on the tag column with no IsuNo lists the party's order-reserved tags.
  app.get('/wholesale-sales/help/order-tags', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () =>
      wholesaleOrderTagHelp(prisma, scopeOf(req), String(query(req).acCode ?? '')),
    );
  });
  // TR_WH_SALE.cs:16224 the IsuNo "A" help, and :16576 the open lines of the chosen approval.
  app.get('/wholesale-sales/help/approvals', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => wholesaleApprovalHelp(prisma, scopeOf(req)));
  });
  app.get('/wholesale-sales/approval-import', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = query(req);
    return run(reply, 200, () =>
      wholesaleApprovalImport(prisma, scopeOf(req), {
        year: String(q.aprYear ?? ''),
        book: String(q.aprBook ?? ''),
        vchNo: String(q.aprNo ?? ''),
      }),
    );
  });
  // TR_WH_SALE.cs:17432-17960 the "Q" button: the quotation list, then the chosen one into a new bill.
  app.get('/wholesale-sales/help/quotations', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => wholesaleQuotationHelp(prisma, scopeOf(req)));
  });
  app.get('/wholesale-sales/quotation-import', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = query(req);
    const scope = scopeOf(req);
    const quotationScope = { ...scope, coBook: String(q.qtBook ?? '') };
    return run(reply, 200, async () => {
      const refused = await quotationApprovalIssuedTag(
        prisma,
        scope,
        quotationScope.coBook,
        String(q.qtNo ?? ''),
      );
      if (refused) throw new WholesaleLinkValidationError(refused);
      // getWholesaleQuotation refuses a book that is not WH QUOT (assertRateCutBookGuard); the "Q" help lists the
      // company's one Wh Quotation book only (TR_WH_SALE.cs:17440), so a second one's quotation is not taken either.
      const quotation = await getWholesaleQuotation(prisma, quotationScope, String(q.qtNo ?? ''));
      await assertWholesaleQuotationBook(prisma, scope, quotationScope.coBook);
      return quotation;
    });
  });
  // TR_WH_SALE.cs:10345-10382: F1 on Touch / West % / Lbr Rate saves the party-item default ("Touch Update...").
  app.post('/wholesale-sales/touch', auth, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const b = body(req);
    // Enter on the last cell of the last row, on a company with TOUCH_AUTO_SAVE = Y (:11305-11323; WHS-137).
    if (b.row === true)
      return run(reply, 200, () =>
        saveWholesaleTouchRow(prisma, scopeOf(req), {
          acCode: b.acCode,
          itCode: b.itCode,
          touch: b.touch,
          west: b.west,
          labour: b.labour,
          labourType: b.labourType,
        }),
      );
    return run(reply, 200, () =>
      saveWholesaleTouch(prisma, scopeOf(req), {
        acCode: b.acCode,
        itCode: b.itCode,
        column: b.column,
        value: b.value,
        touch: b.touch,
      }),
    );
  });
}
