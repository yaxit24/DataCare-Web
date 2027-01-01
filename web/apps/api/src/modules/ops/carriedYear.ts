import type { FastifyInstance, FastifyRequest } from 'fastify';
import { CARRIED_OPENING_BOOK_NAME } from '../shared/carriedOpening.js';
import { isPartySql } from '../shared/partyAccounts.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { RoutePolicy } from '../rbac/routePolicy.js';
import {
  closingSumsTx,
  headsText,
  yearsTx,
  type BalanceTransferScope,
  type ClosingSums,
} from './balanceTransfer.js';
import { acOpeningHeads, nextYearOf } from './balanceTransferRules.js';

/**
 * B326: what a shop must know after it changes a year whose balances were already carried. The new year keeps the
 * carried figures until Balance TrFr runs again, as on the desktop, whose new year is a database of its own
 * (BtmSchm.cs:2682-2731 is the only writer of its OP_DATA); nothing is carried by itself. The desktop says nothing; the
 * web says it after each such save (`X-Year-Carried`, shown by components/CarriedYearNotice.tsx) and in Data Refresh >
 * Account (desktop-adaptations.md "Year change: C14").
 */
export const YEAR_CARRIED_HEADER = 'X-Year-Carried';

/** The menu groups whose forms enter vouchers. */
const VOUCHER_GROUPS = [
  'Sales',
  'Purchase',
  'Transaction',
  'ExtraTran',
  'Karigar',
  'Cash / Bank',
  'Inventory',
  'Manufacturing',
  'Loans (Dhrn)',
  'Membership',
];
/** Forms of those groups that post no balance and no stock. */
const POSTS_NOTHING = new Set([
  'Sales/Estimate',
  'Sales/Sales Quotation',
  'Sales/Wholesale Quotation',
  'Purchase/Purchase Quotation',
  'Cash / Bank/Daily Rate',
  'Cash / Bank/Reminders',
  'Inventory/Tag Print',
  'Inventory/Physical Stock',
]);

/** The route saves, changes or deletes a voucher. */
export function writesVoucher(policy: RoutePolicy | undefined): boolean {
  const form = policy?.form ?? '';
  return (
    policy?.kind === 'form' &&
    ['create', 'update', 'delete'].includes(policy.action ?? '') &&
    VOUCHER_GROUPS.some((group) => form.startsWith(`${group}/`)) &&
    !POSTS_NOTHING.has(form)
  );
}

const nothingPosted = new WeakSet<FastifyRequest>();
/** A route of a voucher form says that this request moved no balance, so no year has to be carried again (B453). */
export function postedNothing(req: FastifyRequest): void {
  nothingPosted.add(req);
}

/** The year the session year's balances were carried to by Ac Balence or Item Stock; null when they were not. */
export async function carriedToYearTx(
  tx: any,
  scope: BalanceTransferScope,
): Promise<string | null> {
  const next = nextYearOf(await yearsTx(tx, scope.coCode), String(scope.coYear ?? '').trim());
  if (!next) return null;
  const [row] = await tx.$queryRawUnsafe(
    `SELECT EXISTS (SELECT 1 FROM "AC_DATA" d WHERE d."CO_CODE"=$1 AND d."LC_CODE"=$2 AND d."CO_YEAR"=$3
                       AND d."CO_BOOK"='000' AND d."BOOK_NAME"=$4)
         OR EXISTS (SELECT 1 FROM "ITM_OPBL" o WHERE o."CO_CODE"=$1 AND o."LC_CODE"=$2 AND o."CO_YEAR"=$3
                       AND o."CARRIED_FROM" IS NOT NULL) AS carried`,
    scope.coCode,
    scope.lcCode ?? '01',
    next.coYear,
    CARRIED_OPENING_BOOK_NAME,
  );
  return row?.carried ? next.coYear : null;
}

/** After a voucher write in a carried year the reply names the year that has to be carried again. */
export function registerCarriedYearNotice(app: FastifyInstance, prisma: any): void {
  app.addHook('onSend', async (req: FastifyRequest, reply, payload: unknown) => {
    const session = (req as { session?: Record<string, any> }).session;
    const policy = (req.routeOptions.config as any)?.authorizationPolicy as RoutePolicy | undefined;
    if (!session?.coYear || reply.statusCode >= 300 || !writesVoucher(policy)) return payload;
    if (nothingPosted.has(req)) return payload;
    try {
      const scope = {
        tenantId: session.tenantId,
        coCode: session.coCode,
        lcCode: session.lcCode,
        coYear: session.coYear,
      };
      const year = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
        carriedToYearTx(tx, scope),
      );
      if (year) reply.header(YEAR_CARRIED_HEADER, year);
    } catch (error) {
      // The voucher is saved; a notice that could not be worked out must not turn that into a failure.
      req.log.warn({ err: error }, 'carried-year notice failed');
    }
    return payload;
  });
}

/** A party whose opening in `scope.coYear` is no longer the closing of the year before. */
export interface CarryDrift {
  acCode: string;
  dataType: string;
  fromYear: string;
  closing: string;
  carried: string;
}

/**
 * The parties whose carried opening (the legs Balance TrFr wrote into `scope.coYear`) differs from what the carry would
 * write now. Empty when the year holds no carried party opening.
 */
export async function carryDriftTx(tx: any, scope: BalanceTransferScope): Promise<CarryDrift[]> {
  const toYear = String(scope.coYear ?? '').trim();
  const years = await yearsTx(tx, scope.coCode);
  const from = years.find((y) => nextYearOf(years, y.coYear)?.coYear === toYear);
  if (!from?.clDate) return [];
  const carried: ClosingSums[] = await tx.$queryRawUnsafe(
    `SELECT a."AC_CODE" ac, coalesce(NULLIF(a."DATA_TYPE",''),'A') dt,
            sum(coalesce(a."CR_AMT",0) - coalesce(a."DR_AMT",0))::text money,
            coalesce(sum(CASE WHEN a."SIGN"='+' THEN a."FINE_WT" ELSE -a."FINE_WT" END) FILTER (WHERE a."IT_TYPE"='G'),0)::text gold,
            coalesce(sum(CASE WHEN a."SIGN"='+' THEN a."FINE_WT" ELSE -a."FINE_WT" END) FILTER (WHERE a."IT_TYPE"='S'),0)::text silver
       FROM "AC_DATA" a
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."CO_YEAR"=$3 AND a."CO_BOOK"='000' AND a."BOOK_NAME"=$4
        AND ${isPartySql('a')}
      GROUP BY 1, 2`,
    scope.coCode,
    scope.lcCode ?? '01',
    toYear,
    CARRIED_OPENING_BOOK_NAME,
  );
  if (!carried.length) return [];
  const closing = await closingSumsTx(
    tx,
    scope,
    { fromYear: from.coYear, clDate: from.clDate },
    isPartySql('a'),
  );
  const textOf = (rows: ClosingSums[]) =>
    new Map(rows.map((r) => [`${r.ac}|${r.dt}`, headsText(acOpeningHeads(r))]));
  const now = textOf(closing);
  const then = textOf(carried);
  return [...new Set([...then.keys(), ...now.keys()])].sort().flatMap((key) => {
    const [acCode, dataType] = key.split('|') as [string, string];
    const [a, b] = [now.get(key) ?? 'nil', then.get(key) ?? 'nil'];
    return a === b ? [] : [{ acCode, dataType, fromYear: from.coYear, closing: a, carried: b }];
  });
}
