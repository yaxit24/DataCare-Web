import { round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * The helps of the Tag Opening / Only Tag Entry grid cells and of the lot box (TR_TAG_OPBL, NextDm source): the queries
 * the desktop opens MS_HELP over, and what the screen takes from a picked row.
 */

const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);
const text = (value: unknown): string => String(value ?? '').trim();
const weight = (value: unknown): string => round(n(value), 3).toFixed(3);

export type TagCellHelp = 'counter' | 'karigar' | 'design' | 'order' | 'lot';
export const TAG_CELL_HELPS: ReadonlySet<string> = new Set([
  'counter',
  'karigar',
  'design',
  'order',
  'lot',
]);

type HelpRow = Record<string, string | number>;

/**
 * The rows of a cell's help.
 * - `counter`: TABLE_MAST of the location by name (:8748-8771).
 * - `karigar`: the parties with a short name, of the location unless the company shows every branch's accounts
 *   (MsAllBranchAcShow), by name (:7775-7811). KR_NAME holds the short name.
 * - `design`: DESIGN_DETL of the item's product, with the size, karigar, touch, wastage and labour the row takes
 *   (:7653-7711).
 * - `order`: karigar orders not yet received (APR_DETL, BOOK_NAME 'KARIGAR ORDER') and sales order lines without a tag
 *   or a design issue (:7813-7862).
 * - `lot`: the lots with an open balance (:13003-13010).
 */
export async function tagCellHelp(
  prisma: any,
  scope: VoucherScope,
  kind: TagCellHelp,
  query: { itCode?: string },
): Promise<HelpRow[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const at = [scope.tenantId, scope.coCode, scope.lcCode];
    if (kind === 'counter') {
      const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT "TABLE_CODE" code,"TABLE_NAME" name FROM "TABLE_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 ORDER BY "TABLE_NAME"`,
        ...at,
      );
      return rows.map((row) => ({ code: text(row.code), name: text(row.name) }));
    }
    if (kind === 'karigar') {
      const { branchAllAccountShow } = await resolveSettingsBehaviorTx(tx, scope);
      const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT "AC_SHORT" code,"AC_NAME" name FROM "AC_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND ($4::boolean OR "LC_CODE"=$3) AND coalesce("AC_SHORT",'')<>''
          ORDER BY "AC_NAME"`,
        ...at,
        branchAllAccountShow,
      );
      return rows.map((row) => ({ code: text(row.code), name: text(row.name) }));
    }
    if (kind === 'design') {
      const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT a.*, b."PR_NAME" FROM "DESIGN_DETL" a
           JOIN "ITEM_MAST" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."PR_CODE"=a."PR_CODE"
           LEFT JOIN "PRODUCT_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."PR_CODE"=a."PR_CODE"
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND c."IT_CODE"=$3
          ORDER BY a."BOOK_NAME",a."DESIGN_NO",a."SR_NO"`,
        scope.tenantId,
        scope.coCode,
        text(query.itCode),
      );
      return rows.map((row) => ({
        code: text(row.DESIGN_NO),
        style: text(row.ITM_STYLE),
        book: text(row.BOOK_NAME),
        product: text(row.PR_NAME),
        size: text(row.ITM_SIZE),
        karigar: text(row.KR_NAME),
        grossWt: weight(row.ITM_GWT),
        touch: n(row.ITM_TOUCH),
        westPct: n(row.ITM_WEST_PRC),
        lbrPct: n(row.LBR_PRC),
        lbrRate: n(row.LBR_RATE),
        designImageId: text(row.DESIGN_IMG_ID),
      }));
    }
    if (kind === 'order') {
      const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT a."ISU_AC_NAME" customer,a."ISU_NO" code,a."DESIGN_NO" design,b."IT_NAME" item,a."ITM_REMARK" remark,
                a."ITM_SIZE" size,a."ISU_SRNO" sr,a."ISU_YRCD" yr,a."ISU_DBCD" book,a."ISU_AC_CODE" ac,
                c."AC_NAME" karigar_name,c."AC_SHORT" karigar,a."VCH_DATE"::text dt,'' color,a."ISU_LC_CODE" lc
           FROM "APR_DETL" a
           LEFT JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
           LEFT JOIN "AC_MAST" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."AC_CODE"=a."AC_CODE"
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."BOOK_NAME"='KARIGAR ORDER' AND a."ISU_REC"='N'
         UNION ALL
         SELECT f."AC_NAME",d."VCH_NO",d."DESIGN_NO",e."IT_NAME",d."ITM_REMARK",d."ITM_SIZE",d."OLD_SRNO",d."CO_YEAR",
                d."CO_BOOK",d."AC_CODE",'','',d."VCH_DATE"::text,d."ITM_COLOR",d."LC_CODE"
           FROM "SL_ORD_DATA" f
           JOIN "SL_ORD_DETL" d ON d.tenant_id=f.tenant_id AND d."CO_CODE"=f."CO_CODE" AND d."LC_CODE"=f."LC_CODE"
                AND d."CO_YEAR"=f."CO_YEAR" AND d."CO_BOOK"=f."CO_BOOK" AND d."VCH_NO"=f."VCH_NO"
           LEFT JOIN "ITEM_MAST" e ON e.tenant_id=d.tenant_id AND e."CO_CODE"=d."CO_CODE" AND e."IT_CODE"=d."IT_CODE"
          WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."TAG_GEN"='N' AND d."DESIGN_ISU"='N'`,
        ...at,
      );
      return rows.map((row) => ({
        code: text(row.code),
        customer: text(row.customer),
        design: text(row.design),
        item: text(row.item),
        remark: text(row.remark),
        size: text(row.size),
        ordSrno: n(row.sr),
        ordYrcd: text(row.yr),
        ordDbcd: text(row.book),
        ordAc: text(row.ac),
        karigarName: text(row.karigar_name),
        karigar: text(row.karigar),
        date: text(row.dt).slice(0, 10).split('-').reverse().join('/'),
        color: text(row.color),
        ordLcCode: text(row.lc),
      }));
    }
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."LOT_NO" code,b."IT_NAME" name,a."IT_CODE" item,
              max(coalesce(a."KR_CODE",'')) FILTER (WHERE a."IT_SIGN"='+') karigar,
              ${LOT_SUMS}
         FROM "LOT_DETL" a
         LEFT JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
        GROUP BY a."LOT_NO",b."IT_NAME",a."IT_CODE"
       HAVING sum(CASE WHEN a."IT_SIGN"='+' THEN coalesce(a."IT_PCS",0) ELSE -coalesce(a."IT_PCS",0) END) > 0
        ORDER BY a."LOT_NO"`,
      ...at,
    );
    return rows.map((row) => ({
      code: text(row.code),
      name: text(row.name),
      itCode: text(row.item),
      karigar: text(row.karigar),
      lotPcs: n(row.in_pcs),
      lotGwt: weight(row.in_gwt),
      lotNwt: weight(row.in_nwt),
      adjPcs: n(row.out_pcs),
      adjGwt: weight(row.out_gwt),
      adjNwt: weight(row.out_nwt),
      balPcs: n(row.in_pcs) - n(row.out_pcs),
      balGwt: weight(n(row.in_gwt) - n(row.out_gwt)),
      balNwt: weight(n(row.in_nwt) - n(row.out_nwt)),
    }));
  });
}

const sumOf = (column: string, sign: '+' | '-', as: string) =>
  `sum(CASE WHEN a."IT_SIGN"='${sign}' THEN coalesce(a."${column}",0) ELSE 0 END) ${as}`;
const LOT_SUMS = [
  sumOf('IT_PCS', '+', 'in_pcs'),
  sumOf('IT_GWT', '+', 'in_gwt'),
  sumOf('IT_NWT', '+', 'in_nwt'),
  sumOf('IT_PCS', '-', 'out_pcs'),
  sumOf('IT_GWT', '-', 'out_gwt'),
  sumOf('IT_NWT', '-', 'out_nwt'),
].join(',');

export interface TagLotView {
  lotNo: string;
  itCode: string;
  itName: string;
  pcs: number;
  grossWt: number;
  netWt: number;
  /** ITM_TOUCH, ITM_WEST_PRC and the party's short name of the lot's purchase or karigar receipt; null without one. */
  source: { touch: number; westPct: number; karigar: string } | null;
}

/**
 * Enter in the lot box (tLotNo_KeyDown, :12983-13082): a lot the location knows brings its stock item, its balance of the
 * year and the touch, wastage and karigar it was received with (PR_DETL, else KR_DETL). Null opens the lot help.
 *
 * The desktop's first test adds the gross of the out rows instead of taking it off (`ELSE -A.IT_PCS+A.IT_GWT`, :12993), so
 * it is only "the lot exists"; a used-up lot is then found by the second query, whose HAVING asks for a balance (:13040),
 * and shows zero. The web answers the same: the lot is known, with a zero balance and no stock item to fill.
 */
export async function tagLot(
  prisma: any,
  scope: VoucherScope,
  rawLotNo: string,
): Promise<TagLotView | null> {
  const lotNo = text(rawLotNo);
  if (!lotNo) return null;
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const known: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "LOT_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "LOT_NO"=$4
        GROUP BY "LOT_NO","IT_CODE"
       HAVING sum(CASE WHEN "IT_SIGN"='+' THEN coalesce("IT_PCS",0) ELSE -coalesce("IT_PCS",0) END
                  + coalesce("IT_GWT",0)) > 0 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      lotNo,
    );
    if (!known.length) return null;
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."IT_CODE" item,b."IT_NAME" name,${LOT_SUMS}
         FROM "LOT_DETL" a
         LEFT JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."CO_YEAR"=$3 AND a."LOT_NO"=$4
        GROUP BY a."IT_CODE",b."IT_NAME"
       HAVING sum(CASE WHEN a."IT_SIGN"='+' THEN 1 ELSE -1 END * (coalesce(a."IT_GWT",0)+coalesce(a."IT_PCS",0))) > 0
        ORDER BY a."IT_CODE" LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.coYear,
      lotNo,
    );
    const row = rows[0];
    if (!row) return { lotNo, itCode: '', itName: '', pcs: 0, grossWt: 0, netWt: 0, source: null };
    return {
      lotNo,
      itCode: text(row.item),
      itName: text(row.name),
      pcs: n(row.in_pcs) - n(row.out_pcs),
      grossWt: round(n(row.in_gwt) - n(row.out_gwt), 3),
      netWt: round(n(row.in_nwt) - n(row.out_nwt), 3),
      source: await lotSourceTx(tx, scope, lotNo),
    };
  });
}

/** Where the lot came from: its purchase row, else its karigar receipt (:10211-10218, :13048-13062). */
export async function lotSourceTx(
  tx: any,
  scope: VoucherScope,
  lotNo: string,
): Promise<TagLotView['source']> {
  if (!lotNo) return null;
  const from = (table: 'PR_DETL' | 'KR_DETL', order: number) =>
    `SELECT ${order} o,d.row_id,d."ITM_TOUCH" touch,d."ITM_WEST_PRC" west,p."AC_SHORT" karigar FROM "${table}" d
       LEFT JOIN "AC_MAST" p ON p.tenant_id=d.tenant_id AND p."CO_CODE"=d."CO_CODE" AND p."AC_CODE"=d."AC_CODE"
      WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."CO_YEAR"=$3 AND d."LOT_NO"=$4`;
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `${from('PR_DETL', 1)} UNION ALL ${from('KR_DETL', 2)} ORDER BY 1,2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.coYear,
    lotNo,
  );
  const row = rows[0];
  return row
    ? { touch: n(row.touch), westPct: n(row.west), karigar: text(row.karigar).slice(0, 5) }
    : null;
}

/** What a blank form asks of the company: the user's own employee (:10164-10168) and whether lots are kept (:10133). */
export const tagOpeningEntryFacts = (prisma: any, scope: VoucherScope, user: string) =>
  withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => ({
    employee: await employeeForUserTx(tx, scope, user),
    purchaseLot: (await resolveSettingsBehaviorTx(tx, scope)).purchaseLot,
  }));

/**
 * Whether a tag of the voucher went out in another one, which Delete says before it asks (BtnDelete_Click, NextDm
 * :11183-11192: MAIN_STOCK rows with ITM_SIGN '-' and a tag number of the voucher; the web also matches the location and
 * tag id, as its delete does). `voucher` is the tenant, company,
 * location, year, book and number.
 */
export async function tagsIssuedTx(tx: any, voucher: unknown[]): Promise<boolean> {
  const rows: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "MAIN_STOCK" s JOIN "BAR_DETL" b ON b.tenant_id=s.tenant_id AND b."CO_CODE"=s."CO_CODE"
        AND b."LC_CODE"=s."LC_CODE" AND b."TAG_NO"=s."TAG_NO" AND coalesce(b."VCH_SRNO",0)=coalesce(s."VCH_SRNO",0)
      WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."CO_YEAR"=$4 AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6
        AND s."ITM_SIGN"='-' LIMIT 1`,
    ...voucher,
  );
  return rows.length > 0;
}
