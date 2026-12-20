import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * B219: the Employee a NEW Wh Sales voucher opens with. The desktop's CLEAR_DATA fills tEmpCode with "001",
 * blank when the company's employee is mandatory (`DC_Main.MsEmpCodeMendetry`, CO_SET.EMP_CODE_MANDATORY,
 * MS_OPNCOMP.cs:710 — TR_WH_SALE.cs:12013-12020), and the logged-in user's employee replaces it when
 * employee-as-user is on (`DC_Main.MsEmpAsUser`, CO_SET_NEW.EMP_AS_USER, MS_OPNCOMP.cs:999; the EMP_MAST row
 * whose USER_NAME is the user, MS_OPNCOMP.cs:1438-1446 — TR_WH_SALE.cs:12146-12150, which also fills the name).
 * Nothing is proposed for a mandatory employee or a user without one: the box opens blank and the save refuses
 * it (wholesaleSaveChecks.ts, TR_WH_SALE.cs:12790-12795).
 *
 * Rate Cut and Wh Quotation open the same form (MDI_FORM.cs:8112-8118, :8238-8246), so they read the same. Tour
 * Sales' own CLEAR_DATA (TR_TOUR_SALE.cs:9926-9934) has the "001" / mandatory-blank rule and no employee-as-user
 * branch (the form never reads MsEmpAsUser), so it passes `employeeAsUser: false`.
 *
 * The Conv % half of the defaults is screen state (blankVoucher's "99.50", TR_WH_SALE.cs:12013) and is tested in
 * apps/web; this read is the employee only, resolved server-side because the user's employee is.
 */
export interface WholesaleEntryHelps {
  employee: { empCode: string; empName: string } | null;
}

const text = (value: unknown): string => String(value ?? '').trim();

export function wholesaleEntryHelps(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  user: string,
  options: { employeeAsUser?: boolean } = {},
): Promise<WholesaleEntryHelps> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    // MsEmpAsUser first: it wins over the mandatory blank (TR_WH_SALE.cs:12146-12150 runs after :12013-12020).
    const asUser: Array<{ flag: unknown }> =
      options.employeeAsUser === false
        ? []
        : await tx.$queryRawUnsafe(
            `SELECT "EMP_AS_USER" AS flag FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
            scope.tenantId,
            scope.coCode,
          );
    if (text(asUser[0]?.flag).toUpperCase() === 'Y') {
      const rows: Array<{ EMP_CODE: unknown; EMP_NAME: unknown }> = await tx.$queryRawUnsafe(
        `SELECT "EMP_CODE","EMP_NAME" FROM "EMP_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim(coalesce("USER_NAME"::text,''))=$3
          ORDER BY "EMP_CODE" LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        text(user),
      );
      const row = rows[0];
      // A user without an employee row leaves MsUserEmpCode blank, so the box opens empty.
      return {
        employee: row ? { empCode: text(row.EMP_CODE), empName: text(row.EMP_NAME) } : null,
      };
    }
    const mandatory: Array<{ mandatory: unknown }> = await tx.$queryRawUnsafe(
      `SELECT "EMP_CODE_MANDATORY" AS mandatory FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    if (text(mandatory[0]?.mandatory).toUpperCase() === 'Y') return { employee: null };
    // The plain default: "001" with no name — nothing on the desktop fills tEmpName for it.
    return { employee: { empCode: '001', empName: '' } };
  });
}
