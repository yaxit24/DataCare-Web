import { withTxBudget } from '../shared/txBudget.js';

/**
 * The code-box helps of the stock reports that read the stock tables, not a master (GET /lookup/:entity):
 *
 *   stock-designs  Stock Report Design (NextDm RP_STOCK.cs:6167-6199 tDesignNo_KeyDown): Enter looks the design up in
 *                  MAIN_STOCK of the company; a design not found opens the help `A.DESIGN_NO As DesignL, B.IT_NAME As
 *                  ItNameL, B.IT_CODE as ItCodeL, B.IT_TYPE as TypeL ... WHERE A.DESIGN_NO <> '' GROUP BY ... ORDER BY
 *                  A.DESIGN_NO, B.IT_NAME, B.IT_TYPE` (U149).
 *   stock-tags     Tag Stock TagNo (NextDm RP_TAG.cs:10697-10735 tTagNo_KeyDown): Enter looks the tag up in BAR_DETL of
 *                  the company and session location; a tag not found (blank included) opens the help `A.TAG_NO AS
 *                  TagNoL, A.DESIGN_NO As DesignL, B.IT_NAME As ItNameL, A.IT_CODE as ItCodeL ... ORDER BY A.TAG_NO` (U152).
 *
 * The desktop reads one year's database; here the session year's rows (MAIN_STOCK), or the tag rows up to it (BAR_DETL,
 * where a carried tag keeps the row of the year it was made). The row whose code is the typed text comes first, so an
 * exact code is always inside the rows a type-ahead asks for.
 */
export const STOCK_HELP_ENTITIES = ['stock-designs', 'stock-tags'] as const;
export type StockHelpEntity = (typeof STOCK_HELP_ENTITIES)[number];

export function isStockHelpEntity(entity: string): entity is StockHelpEntity {
  return (STOCK_HELP_ENTITIES as readonly string[]).includes(entity);
}

export async function stockHelp(
  prisma: any,
  tenantId: string,
  entity: StockHelpEntity,
  term: string,
  coCode: string,
  limit: number | null,
  options: { lcCode?: string; coYear?: string },
): Promise<Record<string, unknown>[]> {
  const typed = String(term ?? '').trim();
  const n = limit === null ? 'ALL' : String(Math.max(1, Math.trunc(limit)));
  const year = String(options.coYear ?? '').trim();
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    if (entity === 'stock-designs') {
      const rows: any[] = await tx.$queryRawUnsafe(
        `SELECT a."DESIGN_NO" AS code, b."IT_NAME" AS name, b."IT_CODE" AS "itCode", b."IT_TYPE" AS "itType"
           FROM "MAIN_STOCK" a
           LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
          WHERE a."CO_CODE"=$1 AND COALESCE(a."DESIGN_NO",'')<>'' AND ($2='' OR a."CO_YEAR"=$2)
            AND (a."DESIGN_NO" ILIKE $3 OR b."IT_NAME" ILIKE $3)
          GROUP BY a."DESIGN_NO", b."IT_NAME", b."IT_CODE", b."IT_TYPE"
          ORDER BY (upper(a."DESIGN_NO")=upper($4)) DESC, a."DESIGN_NO", b."IT_NAME", b."IT_TYPE"
          LIMIT ${n}`,
        coCode,
        year,
        `%${typed}%`,
        typed,
      );
      return rows.map((r) => ({
        code: r.code,
        name: r.name ?? '',
        IT_CODE: r.itCode ?? '',
        IT_TYPE: r.itType ?? '',
      }));
    }
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."TAG_NO" AS code, a."DESIGN_NO" AS design, b."IT_NAME" AS name, a."IT_CODE" AS "itCode"
         FROM "BAR_DETL" a
         LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND ($3='' OR a."CO_YEAR"<=$3)
          AND (a."TAG_NO" ILIKE $4 OR b."IT_NAME" ILIKE $4)
        GROUP BY a."TAG_NO", a."DESIGN_NO", b."IT_NAME", a."IT_CODE"
        ORDER BY (upper(a."TAG_NO")=upper($5)) DESC, a."TAG_NO"
        LIMIT ${n}`,
      coCode,
      String(options.lcCode ?? ''),
      year,
      `%${typed}%`,
      typed,
    );
    return rows.map((r) => ({
      code: r.code,
      name: r.name ?? '',
      DESIGN_NO: r.design ?? '',
      IT_CODE: r.itCode ?? '',
    }));
  });
}
