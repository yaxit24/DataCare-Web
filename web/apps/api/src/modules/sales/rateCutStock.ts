import { tagWeightDiffRows } from './tagWeightDiffStock.js';
import { asStored } from './wholesaleLineCells.js';

/** Moved out of rateCut.ts (size ceiling). The voucher key and book class the stock rows carry. */
interface StockCtx {
  key: Record<string, unknown>;
  cls: { vchType?: string | null; bookName?: string | null; dataType?: string | null };
  vchDate: Date;
  /** The lines' VCH_TIME, which Wh_Sale_Stk copies (Ac_Stock.cs:146-175). */
  vchTime: Date;
}

const num = (v: unknown): number => (v == null || v === '' ? 0 : Number(v));
const txt = (v: unknown, len: number): string | null =>
  String(v ?? '')
    .trim()
    .slice(0, len) || null;

/**
 * MAIN_STOCK rows — `Ac_Stock.Wh_Sale_Stk` (Ac_Stock.cs:146-176), built from the very rows written above so the
 * two can never disagree, which is what the desktop's `INSERT … SELECT FROM RATE_CUT_ISU / RATE_CUT_REC` gives.
 *
 *   issued line   → SR_NO 1, TR_TYPE 'S', ITM_SIGN '-', the line's tag and tag instance, KR_* and TAG_COST
 *   received line → SR_NO 2, TR_TYPE 'P', ITM_SIGN '+', TAG_NO 'N', VCH_SRNO 0, ITM_MRP 0, KR_* = the line's
 *                   own net weight / touch / wastage / fine, KR_COST 0, ITM_LOT ''
 *
 * `ITM_NWT` is the net weight, except that old gold / old silver (`IT_CODE` OG / OS) takes the GROSS weight when
 * `CO_SET_NEW.OLD_GOLD_TYPE` is 'G' (`MsOldGoldType`, blank → 'N', MS_OPNCOMP.cs:1132-1135).
 *
 * The web wrote no stock at all, so a sold tag stayed in stock and could be sold again, and received metal never
 * reached the stock register.
 *
 *   linked issued line (ISU_NO <> '', a WH SALES or RATE CUT book) → also SR_NO 7, VCH_TYPE 'APRTN', TR_TYPE 'I',
 *                   ITM_SIGN '+', the plain net weight, EMP_CODE '', DATA_TYPE 'A' (Ac_Stock.cs:157-160: written
 *                   unless the registration serial is DM017NEDM, VS344NEBU or VS357NEBU, so for a Lite company;
 *                   B144 (1), WP-W1). The Data Refresh stock spec has the same statement (`approval-back`).
 *
 * `SL_TAG_WT_DIFF` = 'Y' adds SR_NO 5 / 6, the tag-versus-line weight difference (tagWeightDiffStock.ts, WHS-366).
 * SR_NO 4 (tour) is deferred.
 */
export function buildStockRows(
  ctx: StockCtx,
  issuedLines: Record<string, unknown>[],
  receivedLines: Record<string, unknown>[],
  { oldGoldType, tagWeightDiff }: { oldGoldType: string; tagWeightDiff: boolean },
): Record<string, unknown>[] {
  const { key, cls } = ctx;
  const issuedRows = issuedLines.map((row) => asStored('RATE_CUT_ISU', row));
  const receivedRows = receivedLines.map((row) => asStored('RATE_CUT_REC', row));
  const stockDate = ctx.vchDate.toISOString().slice(0, 10);
  const netFor = (row: Record<string, unknown>): number => {
    const itCode = String(row.IT_CODE ?? '')
      .trim()
      .toUpperCase();
    return (itCode === 'OG' || itCode === 'OS') && oldGoldType === 'G'
      ? num(row.ITM_GWT)
      : num(row.ITM_NWT);
  };
  const common = (row: Record<string, unknown>) => ({
    ...key,
    ISR_NO: num(row.SR_NO),
    VCH_DATE: ctx.vchDate,
    STK_DATE: stockDate,
    VCH_TYPE: txt(cls.vchType, 6),
    BOOK_NAME: cls.bookName,
    AC_CODE: row.AC_CODE ?? null,
    IT_CODE: row.IT_CODE ?? null,
    TBL_CODE: row.TBL_CODE ?? null,
    ITM_QTY: 1,
    ITM_PCS: num(row.ITM_PCS),
    ITM_GWT: num(row.ITM_GWT),
    ITM_NWT: netFor(row),
    ITM_TOUCH: num(row.ITM_TOUCH),
    ITM_WEST: num(row.ITM_WEST_PRC),
    ITM_FINE: num(row.ITM_FINE),
    ITM_RATE: num(row.ITM_RATE),
    ITM_AMT: num(row.ITM_AMT),
    LBR_RATE: num(row.LBR_RATE),
    LBR_AMT: num(row.LBR_AMT),
    OTH_AMT: num(row.OTH_AMT),
    NET_AMT: num(row.NET_AMT),
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    EMP_CODE: txt(row.EMP_CODE, 3),
    ENTRY_TIME: ctx.vchTime,
    MAIN_USER: txt(row.MAIN_USER, 15),
    DATA_TYPE: txt(cls.dataType, 1) ?? 'A',
    DESIGN_NO: row.DESIGN_NO ?? null,
    ITM_SIZE: row.ITM_SIZE == null ? null : String(row.ITM_SIZE).slice(0, 20),
    ITM_DESC: txt(row.ITM_REMARK, 255),
    GHT_PRC: 0,
    ITM_DISC: '0',
  });
  return [
    ...issuedRows.map((row) => ({
      ...common(row),
      SR_NO: 1,
      TAG_NO: txt(row.TAG_NO, 15) ?? 'N',
      VCH_SRNO: num(row.VCH_SRNO),
      TR_TYPE: 'S',
      ITM_SIGN: '-',
      ITM_MRP: num(row.ITM_MRP),
      KR_NWT: num(row.KR_NET_WT),
      KR_TOUCH: num(row.KR_TOUCH),
      KR_WEST: num(row.KR_WEST_PRC),
      KR_FINE: num(row.KR_FINE),
      KR_COST: num(row.TAG_COST),
      ITM_LOT: String(row.ITM_LOT ?? '').slice(0, 255),
    })),
    ...(['WH SALES', 'RATE CUT'].includes(String(cls.bookName ?? '').toUpperCase())
      ? issuedRows
          .filter((row) => String(row.ISU_NO ?? '').trim() !== '')
          .map((row) => ({
            ...common(row),
            SR_NO: 7,
            VCH_TYPE: 'APRTN',
            ITM_NWT: num(row.ITM_NWT),
            TAG_NO: txt(row.TAG_NO, 15) ?? 'N',
            VCH_SRNO: num(row.VCH_SRNO),
            TR_TYPE: 'I',
            ITM_SIGN: '+',
            ITM_MRP: num(row.ITM_MRP),
            KR_NWT: num(row.KR_NET_WT),
            KR_TOUCH: num(row.KR_TOUCH),
            KR_WEST: num(row.KR_WEST_PRC),
            KR_FINE: num(row.KR_FINE),
            KR_COST: num(row.TAG_COST),
            EMP_CODE: '',
            DATA_TYPE: 'A',
            ITM_LOT: String(row.ITM_LOT ?? '').slice(0, 255),
          }))
      : []),
    ...receivedRows.map((row) => ({
      ...common(row),
      SR_NO: 2,
      TAG_NO: 'N',
      VCH_SRNO: 0,
      TR_TYPE: 'P',
      ITM_SIGN: '+',
      ITM_MRP: 0,
      KR_NWT: num(row.ITM_NWT),
      KR_TOUCH: num(row.ITM_TOUCH),
      KR_WEST: num(row.ITM_WEST_PRC),
      KR_FINE: num(row.ITM_FINE),
      KR_COST: 0,
      ITM_LOT: '',
    })),
    ...(tagWeightDiff
      ? tagWeightDiffRows(
          issuedRows,
          {
            ...key,
            VCH_DATE: ctx.vchDate,
            STK_DATE: stockDate,
            VCH_TYPE: txt(cls.vchType, 6),
            BOOK_NAME: cls.bookName,
            AC_CODE: issuedRows[0]?.AC_CODE ?? null,
            ENTRY_TIME: ctx.vchTime,
            MAIN_USER: txt(issuedRows[0]?.MAIN_USER, 15),
            DATA_TYPE: txt(cls.dataType, 1) ?? 'A',
          },
          { short: 5, over: 6 },
          () => 0,
        )
      : []),
  ];
}
