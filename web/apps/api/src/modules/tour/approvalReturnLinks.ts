import { num, text } from '../finance/lifecycle.js';
import {
  APPROVAL_MESSAGES,
  isApprovalTag,
  TourValidationError,
  type ApprovalRow as Row,
  type CompleteApprovalScope,
  type TourIssueLine,
} from './approvalTypes.js';

/**
 * ART-042: a saved Approval Rtn whose issue line or tag record is gone is changed and deleted like any other. The desktop
 * marks the issue line and the tag with UPDATE ... FROM joins that then touch no row (TR_APR_ISU.cs:6412-6417,
 * :6664-6670) and rewrites or removes the voucher (:6101-6103).
 */

/** The saved row a line of the edit stands for: the same row number, item, tag and issue line. */
export const savedReturnRow = (
  saved: TourIssueLine[],
  line: TourIssueLine,
): TourIssueLine | undefined =>
  saved.find(
    (old) =>
      num(old.oldSrNo) === num(line.oldSrNo) &&
      text(old.itCode) === text(line.itCode) &&
      (text(old.tagNo) || 'N') === (text(line.tagNo) || 'N') &&
      num(old.vchSrno) === num(line.vchSrno) &&
      num(old.isuSrNo) === num(line.isuSrNo ?? line.origSrNo),
  );

/** Whether the piece's tag record is another item's; no record at all says nothing against the piece. */
export async function tagOfAnotherItemTx(
  tx: any,
  scope: CompleteApprovalScope,
  row: Row,
): Promise<boolean> {
  const bars: Array<{ same: boolean }> = await tx.$queryRawUnsafe(
    `SELECT coalesce("IT_CODE"::text,'')=coalesce($6::text,'') AS same FROM "BAR_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
        AND coalesce("VCH_SRNO",0)::numeric=$5::numeric ORDER BY row_id FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    text(row.TAG_NO),
    num(row.VCH_SRNO),
    text(row.IT_CODE),
  );
  return bars.length > 0 && !bars.some((bar) => bar.same);
}

/**
 * WEB-CHANGE: rows that left a return, by Delete or an edit, may not take the goods with them. The desktop removes the
 * stock row whatever the issue says, so a piece whose closed issue line is not reached is then neither in stock nor on
 * approval. Run after the voucher's rows are gone and the issue lines it reaches are open again.
 */
export async function assertGoodsKeptTx(
  tx: any,
  scope: CompleteApprovalScope,
  removed: Row[],
): Promise<void> {
  for (const row of removed) {
    const tagged = isApprovalTag(row.TAG_NO);
    // A loose row says which issue line it came from; one with its whole link opened that line again, if there is one.
    if (!tagged && (!text(row.ISU_NO) || (text(row.ISU_YRCD) && text(row.ISU_DBCD)))) continue;
    const [found]: Array<{ lost: boolean }> = tagged
      ? await tx.$queryRawUnsafe(
          `SELECT NOT EXISTS (
                    SELECT 1 FROM "APR_DETL" d JOIN "BOOK_DATA" b ON b.tenant_id=d.tenant_id AND b."CO_CODE"=d."CO_CODE"
                       AND b."LC_CODE"=d."LC_CODE" AND b."CO_BOOK"=d."CO_BOOK" AND upper(btrim(b."MAIN_BOOK"))='APR ISU'
                     WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."TAG_NO"=$4
                       AND coalesce(d."VCH_SRNO",0)::numeric=$5::numeric AND coalesce(d."IT_CODE"::text,'')=$6
                       AND coalesce(d."ISU_REC",'N')='N')
              AND coalesce((SELECT sum(CASE WHEN "ITM_SIGN"::text='+' THEN 1 ELSE -1 END) FROM "MAIN_STOCK"
                     WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
                       AND coalesce("VCH_SRNO",0)::numeric=$5::numeric),0)<=0 AS lost`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          text(row.TAG_NO),
          num(row.VCH_SRNO),
          text(row.IT_CODE),
        )
      : await tx.$queryRawUnsafe(
          `SELECT EXISTS (
                    SELECT 1 FROM "APR_DETL" d JOIN "BOOK_DATA" b ON b.tenant_id=d.tenant_id AND b."CO_CODE"=d."CO_CODE"
                       AND b."LC_CODE"=d."LC_CODE" AND b."CO_BOOK"=d."CO_BOOK" AND upper(btrim(b."MAIN_BOOK"))='APR ISU'
                     WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4 AND d."VCH_NO"=$5
                       AND d."OLD_SRNO"::numeric=$6::numeric AND coalesce(d."IT_CODE"::text,'')=$7
                       AND d."ISU_REC"='Y') AS lost`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          text(row.ISU_YRCD) || text(row.CO_YEAR),
          text(row.ISU_NO),
          num(row.ISU_SRNO),
          text(row.IT_CODE),
        );
    if (found?.lost) throw new TourValidationError(APPROVAL_MESSAGES.LEGACY_RETURN_UNLINKED);
  }
}

/** The saved rows of a return that an edit leaves out. */
export const removedReturnRows = (saved: Row[], lines: TourIssueLine[]): Row[] =>
  saved.filter(
    (row) =>
      !lines.some((line) =>
        isApprovalTag(row.TAG_NO)
          ? text(line.tagNo) === text(row.TAG_NO) && num(line.vchSrno) === num(row.VCH_SRNO)
          : num(line.oldSrNo) === num(row.OLD_SRNO) && text(line.itCode) === text(row.IT_CODE),
      ),
  );
