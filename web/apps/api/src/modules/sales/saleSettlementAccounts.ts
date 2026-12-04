import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { containsPattern, type HallmarkSettlementKind } from './hallmarkSettlementAccounts.js';

/**
 * U210: the account help the Sales totals grid opens on the cheque, card and scheme rows (TR_SALE.cs:18618-18650).
 * An account name the operator typed that is not in AC_MAST opens MS_HELP over these groups, ordered by name: cheque
 * (row 6) AC_GR 02, 22, 03, 23 (:18626); card (row 7) AC_GR 02, 19, 22, 23 (:18630); scheme (row 11) AC_GR 04
 * (:18634). The pick fills the name (column 1) and the code (column 4), which the save requires when the amount is
 * not 0 (:15034-15045). Served by `GET /sales/settlement-accounts?form=sale`; Hallmark Sale's rows (TR_SALE_HM.cs,
 * card without 02) are the route's default form.
 */
export const SALE_SETTLEMENT_GROUPS: Record<HallmarkSettlementKind, readonly string[]> = {
  bank: ['02', '22', '03', '23'],
  card: ['02', '19', '22', '23'],
  scheme: ['04'],
};

/** The help rows of one Sales totals row, as LookupPicker rows: one per account code, ordered by name. */
export async function saleSettlementAccounts(
  prisma: any,
  scope: VoucherScope,
  input: { kind: HallmarkSettlementKind; q: string; limit: number },
): Promise<Array<{ code: string; name: string; group: string }>> {
  const limit = Math.min(Math.max(Math.trunc(input.limit) || 20, 1), 50);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<{ code: unknown; name: unknown; group: unknown }> = await tx.$queryRawUnsafe(
      `SELECT code,"name","group" FROM (
         SELECT DISTINCT ON (a."AC_CODE") a."AC_CODE" code,a."AC_NAME" "name",g."AC_GR_NAME" "group"
           FROM "AC_MAST" a
           LEFT JOIN "AC_GROUP" g ON g.tenant_id=a.tenant_id AND g."CO_CODE"=a."CO_CODE" AND g."AC_GR"=a."AC_GR"
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."AC_GR"::text = ANY($3::text[])
            AND (a."AC_CODE"::text ILIKE $4 ESCAPE '\\' OR coalesce(a."AC_NAME",'')::text ILIKE $4 ESCAPE '\\')
          ORDER BY a."AC_CODE",a.row_id
       ) accounts
       ORDER BY coalesce("name",''),code
       LIMIT $5`,
      scope.tenantId,
      scope.coCode,
      [...SALE_SETTLEMENT_GROUPS[input.kind]],
      containsPattern(input.q),
      limit,
    );
    return rows.map((r) => ({
      code: String(r.code ?? '').trim(),
      name: String(r.name ?? '').trim(),
      group: String(r.group ?? '').trim(),
    }));
  });
}
