import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { readRowChangeTx } from './saleRowChange.js';
import { readWhIsuHiddenColumnsTx } from './wholesaleHiddenCells.js';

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
export interface ColumnSetup {
  name: string;
  caption: string;
  hidden: boolean;
  repeat: boolean;
}

export interface WholesaleEntryHelps {
  employee: { empCode: string; empName: string } | null;
  /**
   * B248: the issue grid's columns the company hides (COL_MAST BOOK_NAME 'WH_ISU', `YES_NO = 'N'`, TR_WH_SALE.cs:8228-8245
   * of the NextDm build), upper-cased original names. The screen leaves a hidden labour cell out of the grid and blank on
   * the line, as the desktop's Enter path does (wholesaleHiddenCells.ts). Tour Sales is its own form: none.
   */
  issueHiddenColumns: string[];
  /** The company's column setup of the three grids: hidden, renamed (COL_NEW_NAME) and repeated (COL_RPT 'Y') columns. */
  columns: { issue: ColumnSetup[]; receive: ColumnSetup[]; detail: ColumnSetup[] };
  /** The Item Type a new voucher opens on: Gold for METAL_TYPE 'G' or blank, else Silver (TR_WH_SALE.cs:12102-12108). */
  itemType: 'G' | 'S';
  /** B265: CO_SET.SL_ROW_CHANGE 'Y' (TR_WH_SALE.cs:11004-11021): a tag on the last issue row opens a new row, not walked. */
  rowChange: boolean;
}

const text = (value: unknown): string => String(value ?? '').trim();

export function wholesaleEntryHelps(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  user: string,
  options: { employeeAsUser?: boolean; issueColumns?: boolean } = {},
): Promise<WholesaleEntryHelps> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const issueHiddenColumns =
      options.issueColumns === false
        ? []
        : [...(await readWhIsuHiddenColumnsTx(tx, scope.tenantId, scope.coCode))].sort();
    return {
      employee: await entryEmployee(tx, scope, user, options),
      issueHiddenColumns,
      columns:
        options.issueColumns === false
          ? { issue: [], receive: [], detail: [] }
          : await columnSetupTx(tx, scope),
      itemType: await companyItemTypeTx(tx, scope),
      rowChange: options.issueColumns !== false && (await readRowChangeTx(tx, scope)),
    };
  });
}

/**
 * COL_MAST of the three grids: `WH_ISU` (TR_WH_SALE.cs:8228-8245), `WH_REC` (:6260-6312) and `TAG_IDTL` (:7254-7270).
 * `YES_NO = 'N'` gives a column no width; any other row shows its COL_NEW_NAME; COL_RPT 'Y' starts a new row with the value
 * of the row above (:8375-8390, :6330-6342).
 */
async function columnSetupTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<WholesaleEntryHelps['columns']> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT upper(btrim("BOOK_NAME")) AS grid,"COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO" FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=ANY($3::text[]) ORDER BY row_id`,
    scope.tenantId,
    scope.coCode,
    ['WH_ISU', 'WH_REC', 'TAG_IDTL'],
  );
  const of = (grid: string): ColumnSetup[] =>
    rows
      .filter((row) => row.grid === grid)
      .map((row) => ({
        name: text(row.COL_NAME).toUpperCase(),
        caption: text(row.COL_NEW_NAME),
        hidden: text(row.YES_NO).toUpperCase() === 'N',
        repeat: text(row.COL_RPT).toUpperCase() === 'Y',
      }));
  return { issue: of('WH_ISU'), receive: of('WH_REC'), detail: of('TAG_IDTL') };
}

async function companyItemTypeTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<'G' | 'S'> {
  const rows: Array<{ metal: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "METAL_TYPE" AS metal FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return ['', 'G'].includes(text(rows[0]?.metal).toUpperCase()) ? 'G' : 'S';
}

async function entryEmployee(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  user: string,
  options: { employeeAsUser?: boolean },
): Promise<WholesaleEntryHelps['employee']> {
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
    return row ? { empCode: text(row.EMP_CODE), empName: text(row.EMP_NAME) } : null;
  }
  const mandatory: Array<{ mandatory: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_CODE_MANDATORY" AS mandatory FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  if (text(mandatory[0]?.mandatory).toUpperCase() === 'Y') return null;
  // The plain default: "001" with no name — nothing on the desktop fills tEmpName for it.
  return { empCode: '001', empName: '' };
}
