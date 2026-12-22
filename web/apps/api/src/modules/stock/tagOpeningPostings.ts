import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * What a Tag Opening / Only Tag Entry save posts beside the tag rows and MAIN_STOCK (TR_TAG_OPBL BtnSave_Click, NextDm
 * :11118-11126): the lot rows of Ac_Stock.TagGen_Lot and the stone rows of Ac_Stock.Dm_Tag_Detl. Both are copied from the
 * rows just written, as the desktop's INSERT..SELECT does; the save clears the voucher's earlier rows first.
 */
type CompleteScope = VoucherScope & { coYear: string; coBook: string };
interface PostingBook {
  /** BOOK_DATA.BOOK_SNAME, MAIN_BOOK, BOOK_INOUT and DATA_TYPE. */
  vchType: string;
  mainBook: string;
  inOut: string;
  dataType: string;
}

/** Tag families whose stones post (Ac_Stock.cs:729); 'TAG OPENING' is the web's own name of an opening book. */
const STONE_BOOKS = new Set(['OPSTK', 'TAG OPENING', 'JDTR TAG', 'TAG GEN']);

export async function postTagOpeningExtrasTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  book: PostingBook,
): Promise<void> {
  const key = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
  const where = `a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6`;
  // Ac_Stock.cs:625 TagGen_Lot: MAIN_BOOK 'TAG GEN', BOOK_INOUT 'I', LOT_NO <> ''. The stock item leaves the lot, one row per tag.
  if (book.mainBook === 'TAG GEN' && book.inOut === 'I')
    await tx.$executeRawUnsafe(
      `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
         "INOUT_TYPE","ENTRY_TYPE","BOOK_NAME","AC_CODE","IT_CODE","IT_TYPE","LOT_NO","IT_PCS","IT_GWT","IT_NWT","IT_SIGN",
         "HD_VCH_NO","MAIN_USER","DATA_TYPE","DATA_TRFR","TAG_NO","VCH_SRNO","TAG_IT_CODE","PR_CODE","KR_CODE")
       SELECT a.tenant_id,a."CO_CODE",a."LC_CODE",a."CO_YEAR",a."CO_BOOK",a."VCH_NO",a."SR_NO",a."VCH_DATE",$7,
              'I','T',$8,a."AC_CODE",c."STK_IT_CODE",a."IT_TYPE",a."LOT_NO",a."ITM_PCS",a."ITM_GWT",a."ITM_NWT",'-',
              a."VCH_NO",a."MAIN_USER",$9,'N',a."TAG_NO",a."VCH_SRNO",a."IT_CODE",a."PR_CODE",a."KR_NAME"
         FROM "BAR_DETL" a
         LEFT JOIN "BAR_DATA" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."LC_CODE"=a."LC_CODE"
          AND c."CO_YEAR"=a."CO_YEAR" AND c."CO_BOOK"=a."CO_BOOK" AND c."VCH_NO"=a."VCH_NO"
        WHERE ${where} AND btrim(coalesce(a."LOT_NO",''))<>''`,
      ...key,
      book.vchType.slice(0, 6),
      book.mainBook,
      book.dataType || 'A',
    );
  // Ac_Stock.cs:729 Dm_Tag_Detl: one "in" row per stone whose item posts other details (TOP-077).
  if (STONE_BOOKS.has(book.mainBook))
    await tx.$executeRawUnsafe(
      `INSERT INTO "DM_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","MAIN_SRNO","SR_NO","ISR_NO",
         "VCH_DATE","ENTRY_TYPE","BOOK_NAME","AC_CODE","IT_CODE","DM_CODE","DM_ORIGIN","DM_REMARK","DM_SIZE","DM_COLOR",
         "DM_LOT_NO","DM_PCS","DM_WT","DM_SIGN","DM_RATE","DM_AMT","EMP_CODE","TAG_NO","VCH_SRNO","MAIN_IT_CODE",
         "INOUT_TYPE","TBL_CODE")
       SELECT a.tenant_id,a."CO_CODE",a."LC_CODE",a."CO_YEAR",a."CO_BOOK",a."VCH_NO",1,a."SR_NO",a."ISR_NO",
              a."VCH_DATE",'S',$7,a."AC_CODE",a."IT_CODE",a."DM_CODE",a."DM_ORIGIN",a."DM_REMARK",a."DM_SIZE",
              a."DM_COLOR",'',a."IT_PCS",a."IT_GWT",'+',a."IT_RATE",a."IT_AMT",'',
              CASE WHEN btrim(coalesce(a."TAG_NO",''))='' THEN 'N' ELSE a."TAG_NO" END,a."VCH_SRNO",d."IT_CODE",'P',
              d."TBL_CODE"
         FROM "BAR_IDTL" a
         JOIN "BAR_DETL" d ON d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE" AND d."LC_CODE"=a."LC_CODE"
          AND d."CO_YEAR"=a."CO_YEAR" AND d."CO_BOOK"=a."CO_BOOK" AND d."VCH_NO"=a."VCH_NO" AND d."OLD_SRNO"=a."SR_NO"
        WHERE ${where} AND EXISTS (SELECT 1 FROM "ITEM_MAST" i WHERE i.tenant_id=a.tenant_id
              AND i."CO_CODE"=a."CO_CODE" AND i."IT_CODE"=a."IT_CODE" AND i."OTH_DETL_POSTING"='Y')`,
      ...key,
      book.vchType,
    );
}
