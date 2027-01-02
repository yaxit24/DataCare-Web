/**
 * B214: the BAR_DATA and BAR_DETL rows of a Sales Return (TR_SALE_RTN.cs:13860-14240).
 *
 * - BAR_DATA: one header row when the "Receive Item" grid has a value, MRP or pieces + net + amount (:13861-13893):
 *   the voucher key, the date, STK_IT_CODE '', the time, the employee, the narration, DATA_TRFR 'N' and the creator.
 * - BAR_DETL: one row per received line whose TagNo cell is not blank (:13901), ENTRY_TYPE 'P', the line's weights,
 *   purity and fine, ITM_RATE and ITM_AMT 0, the tag-labour cells 29-35 (LBR_CODE, LBR_PRC, LBR_RATE, LBR_AMT, OTH_AMT,
 *   TAG_COST, ITM_MRP), the identity columns PR_CODE, TAG_TYPE, RATE_TYPE and IT_TYPE, TAG_SRNO and VCH_SRNO, APR_ISU
 *   and EMP_ISU 'N', DATA_TYPE 'A' when blank (:13908-14229).
 *
 * The web writes BAR_DETL only for the tags the return generates. The desktop also writes it for an imported line, the
 * loose 'N' and a sold tag coming back, which gives that tag a second BAR_DETL row; the web's tag readers and the
 * returned-tag check take one row per tag id, so those rows are not written (desktop-adaptations.md, "Sales Return
 * tags").
 */
export function returnTagRows(p: {
  key: Record<string, unknown>;
  vchDate: unknown;
  acCode: string;
  vchType: string;
  bookName: string;
  hdVchNo: string;
  mainUser: string;
  empCode: string | null;
  /** The SL_DETL_RTN rows the return writes. */
  detail: Record<string, unknown>[];
  /** The indexes of the rows whose tag this save generated or keeps from its own earlier save. */
  ownTags: Set<number>;
}): { barData: Record<string, unknown>[]; barDetl: Record<string, unknown>[] } {
  const num = (v: unknown) => (v == null ? 0 : Number(v));
  const valued = p.detail.some(
    (row) => num(row.ITM_MRP) !== 0 || num(row.ITM_PCS) + num(row.ITM_NWT) + num(row.NET_AMT) !== 0,
  );
  const barData = valued
    ? [
        {
          ...p.key,
          VCH_DATE: p.vchDate,
          STK_IT_CODE: '',
          VCH_TIME: p.vchDate,
          EMP_CODE: p.empCode ?? '',
          VCH_DESC: '',
          DATA_TRFR: 'N',
          MAIN_USER: p.mainUser,
        },
      ]
    : [];
  const barDetl = p.detail
    .filter(
      (row, index) =>
        p.ownTags.has(index) && num(row.ITM_PCS) + num(row.ITM_NWT) + num(row.NET_AMT) !== 0,
    )
    .map((row) => ({
      ...p.key,
      VCH_DATE: p.vchDate,
      STK_DATE: p.vchDate,
      HD_VCH_NO: p.hdVchNo,
      AC_CODE: p.acCode,
      VCH_TYPE: p.vchType,
      INOUT_TYPE: 'I',
      ENTRY_TYPE: 'P',
      BOOK_NAME: p.bookName,
      SR_NO: row.SR_NO,
      OLD_SRNO: num(row.OLD_SRNO),
      IT_CODE: row.IT_CODE,
      TAG_NO: row.TAG_NO,
      TBL_CODE: row.TBL_CODE,
      DESIGN_NO: row.DESIGN_NO,
      ITM_SIZE: row.ITM_SIZE,
      HM_ID: row.HM_ID,
      ITM_PCS: num(row.ITM_PCS),
      ITM_GWT: num(row.ITM_GWT),
      ITM_OTH_WT: num(row.ITM_OTH_WT),
      ITM_NWT: num(row.ITM_NWT),
      ITM_GHT_PRC: num(row.ITM_GHT_PRC),
      ITM_GHT_WT: num(row.ITM_GHT_WT),
      ITM_TOUCH: num(row.ITM_TOUCH),
      ITM_WEST_PRC: num(row.ITM_WEST_PRC),
      ITM_FINE: num(row.ITM_FINE),
      KR_GHT_WT: num(row.ITM_GHT_WT),
      KR_TOUCH: num(row.ITM_TOUCH),
      KR_WEST_PRC: num(row.ITM_WEST_PRC),
      KR_FINE: num(row.ITM_FINE),
      ITM_RATE: 0,
      ITM_AMT: 0,
      LBR_TYPE: row.LBR_TYPE,
      LBR_PRC: num(row.TAG_LBR_PRC),
      LBR_RATE: num(row.TAG_LBR_RATE),
      LBR_AMT: num(row.TAG_LBR_AMT),
      OTH_AMT: num(row.TAG_OTH_AMT),
      KR_COST: num(row.TAG_COST),
      TAG_COST: num(row.TAG_COST),
      ITM_MRP: num(row.ITM_MRP),
      KR_NAME: row.KR_NAME,
      RATE_TYPE: row.RATE_TYPE,
      IT_TYPE: row.IT_TYPE,
      VCH_TIME: p.vchDate,
      PR_CODE: row.PR_CODE,
      TAG_TYPE: row.TAG_TYPE,
      KR_LBR_RATE: 0,
      KR_LBR_AMT: 0,
      KR_OTH_AMT: 0,
      TAG_SRNO: num(row.TAG_SRNO),
      VCH_SRNO: num(row.VCH_SRNO),
      APR_ISU: 'N',
      EMP_ISU: 'N',
      DESIGN_IMG_ID: row.DESIGN_IMG_ID,
      HM_ID2: row.HM_ID2,
      HM_ID3: row.HM_ID3,
      HM_ID4: row.HM_ID4,
      HM_ID_WT: num(row.HM_ID_WT),
      HM_ID2_WT: num(row.HM_ID2_WT),
      HM_ID3_WT: num(row.HM_ID3_WT),
      HM_ID4_WT: num(row.HM_ID4_WT),
      DATA_TYPE: 'A',
      DATA_TRFR: 'N',
      MAIN_USER: p.mainUser,
    }));
  return { barData, barDetl };
}
