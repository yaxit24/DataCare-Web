import { gridColumnSetupTx } from '../modules/sales/saleReturnHelps.js';
import { withTxBudget } from '../modules/shared/txBudget.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { CrmRouteHelpers } from './crm.js';
import {
  deletePartyOpening,
  getPartyOpening,
  listPartyOpenings,
  savePartyOpening,
  type OpeningBalanceType,
} from '../modules/finance/partyOpening.js';
import { sentVersion } from '../modules/vouchers/version.js';
import { postedNothing } from '../modules/ops/carriedYear.js';
import { postOpeningContra } from '../modules/finance/partyOpeningContra.js';

/** The rights row of the screen (routePolicy 'Cash / Bank/Account Opening Bal', desktop SUB_MENU 'Party Opening'). */
const FORM = 'Cash / Bank/Account Opening Bal';

/**
 * Party Opening (TR_AC_OPBL): the opening list, one party's opening, save and delete. The Party master's inline opening
 * keeps its `/accounts/:acCode/opening` paths and goes through the same module, so every opening writes OP_DATA in
 * book '000' and its AcOp_Ledr ledger legs. Moved out of routes/txn.ts with the rework.
 */
export function registerPartyOpeningRoutes(
  app: FastifyInstance,
  h: Pick<
    CrmRouteHelpers,
    'prisma' | 'auth' | 'guard' | 'scopeOf' | 'run' | 'body' | 'mainUserOf' | 'dataTypeOf'
  >,
  formMutationCapabilities: (
    req: FastifyRequest,
    form: string,
  ) => Promise<{ canUpdate: boolean; canDelete: boolean }>,
): void {
  const { prisma, auth, guard, scopeOf, run, body, mainUserOf } = h;
  const scope = (req: FastifyRequest) => {
    const s = scopeOf(req);
    return {
      dataType: h.dataTypeOf(req),
      tenantId: s.tenantId,
      coCode: s.coCode,
      lcCode: s.lcCode,
      coYear: s.coYear ?? '',
    };
  };
  const acCodeOf = (req: FastifyRequest) => String((req.params as any).acCode ?? '');
  const headsOf = (b: Record<string, any>) => ({
    amount: b.amount,
    sign: b.sign,
    gold: b.gold,
    goldSign: b.goldSign,
    silver: b.silver,
    silverSign: b.silverSign,
  });

  app.get('/ac-opbl', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const balanceType = String((req.query as any)?.balanceType ?? 'amount') as OpeningBalanceType;
    // With the bill grid's column setup (MSG_CLEAR reads COL_MAST book AC_OPBL, TR_AC_OPBL.cs:1634-1650).
    return run(reply, 200, async () => ({
      ...(await listPartyOpenings(prisma, scope(req), balanceType)),
      columns: await withTxBudget(prisma, scope(req).tenantId, 'read', (tx: any) =>
        gridColumnSetupTx(tx, scope(req), 'AC_OPBL'),
      ),
    }));
  });
  app.get('/ac-opbl/:acCode', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => getPartyOpening(prisma, scope(req), acCodeOf(req)));
  });
  app.post('/ac-opbl', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    const b = body(req);
    // N212: TR_AC_OPBL.cs:2647-2650 — an opening that exists (EntryMode E, :2621) needs the edit right; a new one needs
    // only the view right the menu opened with.
    const existing = await getPartyOpening(prisma, scope(req), String(b.acCode ?? '')).catch(
      () => null,
    );
    if (existing?.exists && !(await formMutationCapabilities(req, FORM)).canUpdate)
      return reply
        .code(403)
        .send({ error: 'forbidden', action: 'update', message: 'You Have No Rights.....' });
    return run(reply, 200, () =>
      savePartyOpening(prisma, {
        scope: scope(req),
        acCode: String(b.acCode ?? ''),
        mainUser: mainUserOf(req),
        ...headsOf(b),
        // The bill-wise grid; absent keeps the party's OP_DETL rows (the Party master's inline opening).
        bills: Array.isArray(b.bills) ? b.bills : undefined,
        expectedVersion: sentVersion(b, undefined),
      }),
    );
  });
  // TR_AC_OPBL.cs:2246 (OpStk_Val): the form load posts the location-wise contra opening. The web asks for it
  // explicitly; a company with several locations answers with the desktop's question first (:3319-3322).
  app.post(
    '/ac-opbl/contra-opening',
    {
      ...(auth as object),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: { confirmed: { type: 'boolean' } },
        },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'create')) return;
      const b = body(req);
      return run(reply, 200, async () => {
        const out = await postOpeningContra(prisma, scope(req), {
          mainUser: mainUserOf(req),
          confirmed: b.confirmed === true,
        });
        // The screen asks for it each time it opens: "Run Balance TrFr again" only after a real change (B453).
        if (!out.changed) postedNothing(req);
        return out;
      });
    },
  );
  app.delete('/ac-opbl/:acCode', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    const out = await run(reply, 200, () =>
      deletePartyOpening(
        prisma,
        scope(req),
        acCodeOf(req),
        mainUserOf(req),
        sentVersion(undefined, req.query),
      ),
    );
    return out;
  });

  // The Party master's inline opening (MS_ACCT) and the Opening Balance page.
  app.get('/accounts/:acCode/opening', auth as any, async (req, reply) =>
    run(reply, 200, () => getPartyOpening(prisma, scope(req), acCodeOf(req))),
  );
  app.post('/accounts/:acCode/opening', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    const b = body(req);
    return run(reply, 200, () =>
      savePartyOpening(prisma, {
        scope: scope(req),
        acCode: acCodeOf(req),
        mainUser: mainUserOf(req),
        ...headsOf(b),
      }),
    );
  });
}
