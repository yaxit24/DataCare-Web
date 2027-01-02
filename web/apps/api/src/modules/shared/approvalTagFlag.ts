/**
 * BAR_DETL.APR_ISU of a tag a deleted or edited bill gives back: 'Y' only while an Approval Isu line still holds the tag
 * (an 'APR ISU' line of the same tag and serial that nothing consumed, ISU_REC not 'Y'), else 'N'.
 *
 * The desktop's Sales and Wh Sales delete set 'Y' on every tag of the bill (TR_SALE.cs:16326-16330,
 * TR_WH_SALE.cs:13571-13577), also on a tag sold straight from stock, and leave it to Data Refresh's Approval Adj, which
 * sets exactly this value (MS_UPDATE.cs:8818-8820; utilities/dataRefreshOps.ts). The web has no Data Refresh (owner
 * decision, 2 Jan 2027), so the delete writes what Approval Adj would (desktop-adaptations.md).
 */
export const approvalFlagOf = (tag: string): string => `CASE WHEN EXISTS (
  SELECT 1 FROM "APR_DETL" i
   WHERE i.tenant_id=${tag}.tenant_id AND i."CO_CODE"=${tag}."CO_CODE" AND i."LC_CODE"=${tag}."LC_CODE"
     AND i."BOOK_NAME"='APR ISU' AND i."TAG_NO"=${tag}."TAG_NO" AND i."VCH_SRNO"=${tag}."VCH_SRNO"
     AND coalesce(i."ISU_REC",'N')<>'Y'
) THEN 'Y' ELSE 'N' END`;
