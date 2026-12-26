import { yearStockRowsSql } from '../shared/carriedStock.js';
import { dotNetRoundDouble, formatCell, formatCell2, round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * What the Purchase item grid reads when the cursor leaves the ItCode cell, and the day's rates it works with. Citations
 * are to unified/src/csharp_nextdm/DataCareNext/TR_PURC.cs.
 */
export interface PurchaseItemInfo {
  /** Null: no such item in this company, or not of the book's metal (:6560-6564). */
  item: {
    itCode: string;
    itName: string;
    itType: string;
    prCode: string;
    /** TAG_TYPE, column 53 of a tag row (:10530): a stone's own rate comes only on type A (:7867). */
    tagType: string;
    /** Column 43: P per piece, 1 per 10 gram, K per kilo. */
    rateType: string;
    /** IT_TOUCH and IT_WEST; a zero leaves the cell as it is (:6604-6624). */
    touch: number;
    west: number;
    /** IT_LBR_RATE, which a new tag row takes into an empty LbrRate (:10228-10240). */
    labourRate: number;
    /** F1 on an empty Rate cell: the item group's rate of the bill's date (:6438-6469); 0 = none. */
    dayRate: number;
    /** nitGwt and nItNwt: the item's stock at this location and year up to the bill's date (:6757-6776). */
    stockGrossWt: number;
    stockNetWt: number;
  } | null;
  /** ToDayGlRate and ToDaySlRate: fine gold per gram and fine silver per gram of the latest rate row (:7464-7480). */
  goldRate: number;
  silverRate: number;
  /** The asked party: AC_SHORT, the KrCod of the first tag row (:14295-14299), and whether it has TDS (:14302-14318). */
  party: { acShort: string; withTds: boolean } | null;
}

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

export async function purchaseItemInfo(
  prisma: any,
  scope: VoucherScope,
  request: { itCode?: string; date: string; itmType?: string; acCode?: string },
): Promise<PurchaseItemInfo> {
  const code = text(request.itCode);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [fine] = await tx.$queryRawUnsafe(
      `SELECT coalesce("FINE_GL_RATE",0)::float8 gold, coalesce("FINE_SL_RATE",0)::float8 silver FROM "RATE_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_DATE" <= $4::date AND "SR_NO"=1
        ORDER BY "VCH_DATE" DESC LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      request.date,
    );
    const acCode = text(request.acCode);
    const [account] = acCode
      ? await tx.$queryRawUnsafe(
          `SELECT "AC_SHORT" short, "WITH_TDS_TAX" tds FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          acCode,
        )
      : [];
    const rates = {
      party: account
        ? { acShort: text(account.short), withTds: text(account.tds).toUpperCase() === 'Y' }
        : null,
      goldRate: formatCell2(num(fine?.gold) / 10),
      silverRate: formatCell2(num(fine?.silver) / 1000),
    };
    if (!code) return { item: null, ...rates };
    const [row] = await tx.$queryRawUnsafe(
      `SELECT btrim(i."IT_CODE"::text) code, i."IT_NAME" name, i."IT_TYPE" type, i."PR_CODE" pr, i."TAG_TYPE" tag_type,
              i."RATE_TYPE" rate_type,
              coalesce(i."IT_TOUCH",0)::float8 touch, coalesce(i."IT_WEST",0)::float8 west,
              coalesce(i."IT_LBR_RATE",0)::float8 labour,
              (SELECT r."GR_RATE"::float8 FROM "RATE_MAST" r
                WHERE r.tenant_id=i.tenant_id AND r."CO_CODE"=i."CO_CODE" AND r."LC_CODE"=$3 AND r."VCH_DATE"=$4::date
                  AND r."GR_CODE"=i."GR_CODE" ORDER BY r."SR_NO" LIMIT 1) gr_rate
         FROM "ITEM_MAST" i
        WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND upper(btrim(i."IT_CODE"::text))=upper($5)
          AND ($6='' OR $6='A' OR i."IT_TYPE"=$6)
        LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      request.date,
      code,
      text(request.itmType).toUpperCase(),
    );
    if (!row) return { item: null, ...rates };
    const [stock] = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_GWT" ELSE -"ITM_GWT" END),0)::float8 gross,
              coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_NWT" ELSE -"ITM_NWT" END),0)::float8 net
         FROM ${yearStockRowsSql({ tenant: '$1', company: '$2', location: '$3', year: '$4' }, { tags: true })} y
        WHERE "IT_CODE"=$5 AND "VCH_DATE" <= $6::date`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      row.code,
      request.date,
    );
    const rateType = text(row.rate_type);
    const group = num(row.gr_rate);
    const dayRate =
      group <= 0
        ? 0
        : rateType === 'G'
          ? dotNetRoundDouble(group / 10, 2)
          : rateType === 'K'
            ? dotNetRoundDouble(group / 10, 0)
            : rateType === '1'
              ? dotNetRoundDouble(group, 0)
              : 0;
    return {
      item: {
        itCode: text(row.code),
        itName: text(row.name),
        itType: text(row.type),
        prCode: text(row.pr),
        tagType: text(row.tag_type),
        rateType,
        touch: formatCell2(num(row.touch)),
        west: formatCell2(num(row.west)),
        labourRate: formatCell2(num(row.labour)),
        dayRate,
        stockGrossWt: formatCell(round(num(stock?.gross), 6), 3),
        stockNetWt: formatCell(round(num(stock?.net), 6), 3),
      },
      ...rates,
    };
  });
}
