import { withTxBudget } from '../shared/txBudget.js';

/**
 * Hallmark Sale (TR_SALE_HM) totals grid, the account cell of the Cheque, Card and Scheme rows (B17). When the typed
 * name is not an account, the desktop opens MS_HELP over the accounts of the row's groups, ordered by name, with the
 * columns AcNameL, AcCodeL, GrNameL; the pick fills the name and keeps the code in the hidden column 4, which the
 * save stores as SL_DATA.BANK_AC, CARD_AC and SCHM_AC (TR_SALE_HM.cs:13306-13338, :11120-11123).
 */
export const HALLMARK_SETTLEMENT_GROUPS = {
  /** Row 7 "Cheque Amt": TR_SALE_HM.cs:13313. */
  bank: ['02', '22', '03', '23'],
  /** Row 8 "Card Amt": TR_SALE_HM.cs:13317. */
  card: ['19', '22', '23'],
  /** Row 12 "Scheme Amt": TR_SALE_HM.cs:13321. */
  scheme: ['04'],
} as const;

export type HallmarkSettlementKind = keyof typeof HALLMARK_SETTLEMENT_GROUPS;

export class HallmarkSettlementKindError extends Error {
  constructor(kind: string) {
    super(`unknown settlement account kind: ${kind}`);
    this.name = 'SaleValidationError';
  }
}

export function settlementKind(value: unknown): HallmarkSettlementKind {
  const kind = String(value ?? '');
  if (!(kind in HALLMARK_SETTLEMENT_GROUPS)) throw new HallmarkSettlementKindError(kind);
  return kind as HallmarkSettlementKind;
}

/** A LIKE pattern that matches the typed text literally: `%`, `_` and `\` are escaped (ESCAPE '\'). */
export function containsPattern(term: unknown): string {
  return `%${String(term ?? '')
    .trim()
    .replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * The help rows for one row of the grid, as LookupPicker rows (code, name, group name): one per account code (its
 * first row), ordered by name as the desktop help is (`ORDER BY A.AC_NAME`), the page limit applied in SQL.
 */
export async function hallmarkSettlementAccounts(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  kind: HallmarkSettlementKind,
  term: string,
  limit = 20,
): Promise<Array<{ code: string; name: string; group: string }>> {
  const n = Math.min(Math.max(Math.trunc(Number(limit)) || 20, 1), 50);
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
      [...HALLMARK_SETTLEMENT_GROUPS[kind]],
      containsPattern(term),
      n,
    );
    return rows.map((r) => ({
      code: String(r.code ?? '').trim(),
      name: String(r.name ?? '').trim(),
      group: String(r.group ?? '').trim(),
    }));
  });
}
