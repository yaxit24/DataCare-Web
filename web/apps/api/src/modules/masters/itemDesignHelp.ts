import { withTxBudget } from '../shared/txBudget.js';

const text = (v: unknown): string => String(v ?? '').trim();
const num = (v: unknown): number => Number(v ?? 0) || 0;

/** `/lookup/item-designs?itCode=`: the Design help of a tag row (TR_PURC.cs:9918-9990). */
export const ITEM_DESIGNS = 'item-designs';

/**
 * The designs of the item's product in the Design Book, by book, design and row (TR_PURC.cs:9936-9950), with the size,
 * karigar, touch, wastage and labour a pick brings into the row (:9955-9983). With stock limits kept by design
 * (CO_SET_NEW.STK_LMIT_WITH_DESIGN) the help is the item's limit designs alone (:9920-9935).
 */
export function itemDesignHelp(
  prisma: any,
  tenantId: string,
  coCode: string,
  itCode: string,
  term: string,
  limit: number | null,
): Promise<Record<string, unknown>[]> {
  const find = `%${text(term)}%`;
  const rows = limit ?? 'ALL';
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    // MsStkLimitWithDesign (MS_OPNCOMP.cs:1027): any row of the company's CO_SET_NEW with Y.
    const setting: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "STK_LMIT_WITH_DESIGN"='Y' LIMIT 1`,
      tenantId,
      coCode,
    );
    if (setting.length) {
      const found: Array<{ design: unknown }> = await tx.$queryRawUnsafe(
        `SELECT "IT_DESIGN" design FROM "ITM_WT_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 AND coalesce("IT_DESIGN"::text,'') ILIKE $4
          GROUP BY "IT_DESIGN" ORDER BY "IT_DESIGN" LIMIT ${rows}`,
        tenantId,
        coCode,
        itCode,
        find,
      );
      return found.map((r) => ({ code: text(r.design), name: text(r.design) }));
    }
    const found: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."DESIGN_NO",a."BOOK_NAME",a."ITM_SIZE",a."KR_NAME",a."ITM_TOUCH",a."ITM_WEST_PRC",a."LBR_PRC",
              a."LBR_RATE",a."DESIGN_IMG_ID",
              (SELECT p."PR_NAME" FROM "PRODUCT_MAST" p WHERE p.tenant_id=a.tenant_id AND p."CO_CODE"=a."CO_CODE"
                 AND p."PR_CODE"=a."PR_CODE" LIMIT 1) product
         FROM "DESIGN_DETL" a JOIN "ITEM_MAST" c
           ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."PR_CODE"=a."PR_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND c."IT_CODE"=$3 AND coalesce(a."DESIGN_NO",'') ILIKE $4
        ORDER BY a."BOOK_NAME",a."DESIGN_NO",a."SR_NO" LIMIT ${rows}`,
      tenantId,
      coCode,
      itCode,
      find,
    );
    return found.map((r) => ({
      code: text(r.DESIGN_NO),
      name: text(r.BOOK_NAME),
      product: text(r.product),
      size: text(r.ITM_SIZE),
      krName: text(r.KR_NAME),
      touch: num(r.ITM_TOUCH),
      west: num(r.ITM_WEST_PRC),
      labourPct: num(r.LBR_PRC),
      labourRate: num(r.LBR_RATE),
      designImgId: text(r.DESIGN_IMG_ID),
    }));
  });
}
