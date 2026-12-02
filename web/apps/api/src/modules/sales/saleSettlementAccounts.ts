import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * U210: the account help the Sales totals grid opens on the cheque and card rows (TR_SALE.cs:18618-18650). An
 * account name the operator typed that is not in AC_MAST opens MS_HELP over these groups, ordered by name:
 * cheque (row 6) AC_GR 02, 22, 03, 23 (:18626); card (row 7) AC_GR 02, 19, 22, 23 (:18630). The pick fills the
 * name (column 1) and the code (column 4), which the save requires when the amount is not 0 (:15034-15042).
 */
export const SETTLEMENT_ACCOUNT_GROUPS = {
  cheque: ['02', '22', '03', '23'],
  card: ['02', '19', '22', '23'],
} as const;
export type SettlementAccountKind = keyof typeof SETTLEMENT_ACCOUNT_GROUPS;

export const isSettlementAccountKind = (value: unknown): value is SettlementAccountKind =>
  value === 'cheque' || value === 'card';

export async function saleSettlementAccounts(
  prisma: any,
  scope: VoucherScope,
  input: { kind: SettlementAccountKind; q: string; limit: number },
): Promise<Array<{ code: string; name: string; group: string }>> {
  const groups = [...SETTLEMENT_ACCOUNT_GROUPS[input.kind]];
  const q = input.q.trim().toUpperCase();
  const limit = Math.min(Math.max(Math.trunc(input.limit) || 20, 1), 100);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows = (await tx.$queryRawUnsafe(
      `SELECT a."AC_CODE" AS code, a."AC_NAME" AS name,
              COALESCE((SELECT g."AC_GR_NAME" FROM "AC_GROUP" g WHERE g.tenant_id=a.tenant_id
                AND g."CO_CODE"=a."CO_CODE" AND g."AC_GR"=a."AC_GR" LIMIT 1),'') AS "group"
         FROM "AC_MAST" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."AC_GR" = ANY($3::text[])
          AND ($4 = '' OR upper(a."AC_NAME") LIKE $4 || '%' OR upper(a."AC_CODE") LIKE $4 || '%')
        ORDER BY a."AC_NAME", a."AC_CODE"
        LIMIT $5`,
      scope.tenantId,
      scope.coCode,
      groups,
      q,
      limit,
    )) as Array<{ code: string; name: string; group: string }>;
    return rows.map((r) => ({
      code: String(r.code ?? ''),
      name: String(r.name ?? ''),
      group: r.group,
    }));
  });
}
