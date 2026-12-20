/** Desktop tag availability is the positive signed movement balance for the exact
 * company/location/TAG_NO/VCH_SRNO/IT_CODE instance. Callers pass only a static SQL alias.
 * 'N' is the loose-stock marker, never a tag: a Sales Return writes a BAR_DETL 'N' row with its own id and stock for a
 * loose line taken back (TR_SALE_RTN.cs:13895-13979), and every desktop tag query leaves it out (TR_SALE_RTN.cs:8585,
 * TR_WH_SALE.cs:10525, BtmSchm.cs:2362).
 * U225: `untagged` keeps the 'N' rows, for the Approval Isu TagNo help, whose query has no `TAG_NO <> 'N'` and so lists a
 * loose piece with a positive VCH_SRNO balance like any tag (TR_APR_ISU.cs:4949-4953). */
export function barTagAvailableSql(alias = 'b', untagged = false): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) throw new Error('invalid SQL alias');
  const loose = untagged ? '' : `coalesce(${alias}."TAG_NO"::text,'') <> 'N' AND `;
  return `(${loose}coalesce((
    SELECT sum(CASE WHEN m."ITM_SIGN"::text='+'
                    THEN coalesce(m."VCH_SRNO",${alias}."VCH_SRNO",1)
                    ELSE -coalesce(m."VCH_SRNO",${alias}."VCH_SRNO",1) END)
      FROM "MAIN_STOCK" m
     WHERE m."CO_CODE"::text=${alias}."CO_CODE"::text
       AND m."LC_CODE"::text=${alias}."LC_CODE"::text
       AND m."TAG_NO"::text=${alias}."TAG_NO"::text
       AND coalesce(m."VCH_SRNO",0)=coalesce(${alias}."VCH_SRNO",0)
       AND coalesce(m."IT_CODE"::text,'')=coalesce(${alias}."IT_CODE"::text,'')
  ),0) > 0)`;
}
