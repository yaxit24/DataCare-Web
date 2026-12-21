/**
 * U286: whether a tag of a purchase voucher is already issued (a MAIN_STOCK '-' row of another voucher), the test the
 * delete makes under lock (assertPurchaseTagsUnconsumedTx), read without locks for the reopened view. TR_PURC's delete
 * runs it before the Yes/No (NextDm TR_PURC.cs:13434-13442), so the screen refuses at once.
 *
 * `params` are the purchase key: tenant, company, location, year, book, voucher number.
 */
export async function purchaseTagUsedInSaleTx(tx: any, params: unknown[]): Promise<boolean> {
  const rows: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "BAR_DETL" b
      WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."CO_YEAR"=$4
        AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6
        AND NULLIF(btrim(coalesce(b."TAG_NO"::text,'')),'') IS NOT NULL AND b."TAG_NO"::text <> 'N'
        AND EXISTS (SELECT 1 FROM "MAIN_STOCK" m
          WHERE m.tenant_id=b.tenant_id AND m."CO_CODE"=b."CO_CODE" AND m."LC_CODE"=b."LC_CODE"
            AND m."TAG_NO"::text=b."TAG_NO"::text
            AND coalesce(m."VCH_SRNO",0)=coalesce(b."VCH_SRNO",0)
            AND coalesce(m."IT_CODE"::text,'')=coalesce(b."IT_CODE"::text,'')
            AND m."ITM_SIGN"::text='-'
            AND NOT (coalesce(m."CO_YEAR"::text,'')=$4 AND coalesce(m."CO_BOOK"::text,'')=$5
                     AND coalesce(m."VCH_NO"::text,'')=$6))
      LIMIT 1`,
    ...params,
  );
  return rows.length > 0;
}
