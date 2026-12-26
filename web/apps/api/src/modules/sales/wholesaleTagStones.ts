/**
 * The stones of an issued tag on a TR_WH_SALE voucher.
 *
 * Picking a tag on the Wh Sales grid reads the tag's BAR_IDTL rows into the item-detail grid (TR_WH_SALE.cs:10113-10148:
 * `WHERE TAG_NO = tag AND VCH_SRNO = the tag instance`). Save writes that grid to SL_IDTL (:13162-13250): ENTRY_TYPE
 * 'W', SR_NO the line's serial, ISR_NO 1.. restarting for each line, only a row whose pieces, gross weight, less weight
 * or net amount is not zero (:13190-13194). Dm_Wh_Tour_Sale_Detl (Ac_Stock.cs:857-861, called at :13358) then projects
 * those rows into DM_DATA for a line whose item has OTH_DETL_POSTING = 'Y', on a WH SALES or TOUR SALES book only:
 * MAIN_SRNO 1, ENTRY_TYPE 'S', DM_SIGN '-', INOUT_TYPE 'S', MAIN_IT_CODE and TBL_CODE from the issued line.
 *
 * A loose line has no tag instance and so no stones; its hand-typed item-detail rows (WP-30, `wholesaleDetailRows.ts`)
 * are written the same way, TAG_NO '' (:13187) and VCH_SRNO 0, and projected into DM_DATA by the same rule
 * (the tag cell of the DM_DATA select is 'N' where SL_IDTL holds an empty tag, Ac_Stock.cs:857). Rows copied with a
 * line from the Approval or quotation import or the reopen (B144) are written as they came, under the line's tag, and so
 * are the rows of a tag opened and changed in the item-detail grid (:7109-7277, :7744-7959).
 * Every row's SR_NO is the line's OLD_SRNO (`MSG[row, 62]`, :13199-13205).
 */
import { writtenDetails, type ComputedDetail } from './wholesaleDetailRows.js';
import { pickedTagStonesTx } from './wholesaleTagPick.js';
type Row = Record<string, unknown>;

/** The main books whose vouchers Dm_Wh_Tour_Sale_Detl projects (`B.MAIN_BOOK IN ('WH SALES','TOUR SALES')`). */
const DM_DATA_BOOKS = new Set(['WH SALES', 'TOUR SALES']);

const n = (value: unknown): number => Number(value ?? 0) || 0;
/** `Field & ""` / `Conversion.Val(Field)` of the DtIdtl fill (:10113-10148): a NULL stone cell is stored '' / 0. */
const t = (value: unknown): string => String(value ?? '');

export interface WholesaleStoneRows {
  idtl: Row[];
  dmData: Row[];
}

/**
 * SL_IDTL and DM_DATA rows for the issued lines. `issued` are the RATE_CUT_ISU rows already built for the voucher; the
 * stones are read from the tags' BAR_IDTL. Pure reads: the caller writes the rows with the voucher.
 */
export async function buildWholesaleStoneRows(
  tx: any,
  tenantId: string,
  voucher: { mainBook: string; mainUser: string | null; hiddenVoucherNo: string },
  issued: Row[],
  loose: Map<number, ComputedDetail[]> = new Map(),
): Promise<WholesaleStoneRows> {
  const idtl: Row[] = [];
  const dmData: Row[] = [];
  const posting = new Map<string, boolean>();
  const postsDetail = async (coCode: string, itCode: string): Promise<boolean> => {
    if (!posting.has(itCode)) {
      const found: Array<{ flag: string | null }> = await tx.$queryRawUnsafe(
        `SELECT "OTH_DETL_POSTING" AS flag FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 LIMIT 1`,
        tenantId,
        coCode,
        itCode,
      );
      posting.set(itCode, String(found[0]?.flag ?? '').toUpperCase() === 'Y');
    }
    return posting.get(itCode)!;
  };
  for (const [index, line] of issued.entries()) {
    const tag = String(line.TAG_NO ?? '').trim();
    const instance = n(line.VCH_SRNO);
    const tagged = !!tag && tag.toUpperCase() !== 'N';
    // SL_IDTL.SR_NO is the line's OLD_SRNO, grid col 62 (:13199-13205); DM_DATA takes it from SL_IDTL (Ac_Stock.cs:859).
    const serial = line.OLD_SRNO ?? line.SR_NO;
    const own = loose.get(index + 1);
    // A tagged line with rows of its own (copied from the approval, the quotation or the stored voucher, B144) writes
    // those, as the desktop writes whatever DtIdtl holds; only a freshly picked tag reads its BAR_IDTL.
    if (!tagged || own) {
      let isr = 0;
      for (const row of writtenDetails(own ?? [])) {
        isr += 1;
        const itCode = row.itCode;
        idtl.push({
          CO_CODE: line.CO_CODE,
          LC_CODE: line.LC_CODE,
          CO_YEAR: line.CO_YEAR,
          CO_BOOK: line.CO_BOOK,
          VCH_NO: line.VCH_NO,
          HD_VCH_NO: voucher.hiddenVoucherNo,
          VCH_DATE: line.VCH_DATE,
          AC_CODE: line.AC_CODE,
          VCH_TYPE: line.VCH_TYPE,
          INOUT_TYPE: line.INOUT_TYPE,
          ENTRY_TYPE: 'W',
          BOOK_NAME: line.BOOK_NAME,
          SR_NO: serial,
          TAG_NO: tagged ? tag : '', // the grid's own cell, empty on a loose line (:13187)
          VCH_SRNO: tagged ? instance : 0,
          ISR_NO: isr,
          IT_CODE: itCode,
          DM_CODE: row.dmCode,
          DM_NAME: row.dmName,
          DM_COLOR: row.dmColor,
          DM_SIZE: row.dmSize,
          DM_ORIGIN: row.dmOrigin,
          DM_REMARK: row.dmRemark,
          DM_SFNO: row.dmSfNo,
          IT_PCS: row.pcs,
          IT_PCS_WT: row.pcsWt,
          KR_LESS_PRC: row.krLessPrc,
          IT_GWT: row.weight,
          KR_WT: row.tagWt,
          IT_CON_PRC: row.conPct,
          IT_RATE_TYPE: row.rateType,
          IT_RATE: row.rate,
          IT_AMT: row.itAmt,
          IT_DISC_PRC: row.discPct,
          IT_DISC_AMT: row.discAmt,
          IT_LBR_RATE: row.lbrRate,
          IT_LBR_AMT: row.lbrAmt,
          IT_NET_AMT: row.netAmt,
          KR_CON_PRC: row.krConPct,
          IT_CON_WT: row.conWt,
          // The desktop never writes KR_CON_WT (read on reopen at :12629 only): 0, so a read-back is identical.
          KR_CON_WT: 0,
          IT_TYPE: row.itType,
          MAIN_USER: voucher.mainUser,
        });
        if (
          DM_DATA_BOOKS.has(voucher.mainBook) &&
          itCode &&
          (await postsDetail(String(line.CO_CODE), itCode))
        ) {
          dmData.push({
            CO_CODE: line.CO_CODE,
            LC_CODE: line.LC_CODE,
            CO_YEAR: line.CO_YEAR,
            CO_BOOK: line.CO_BOOK,
            VCH_NO: line.VCH_NO,
            MAIN_SRNO: 1,
            SR_NO: serial,
            ISR_NO: isr,
            VCH_DATE: line.VCH_DATE,
            ENTRY_TYPE: 'S',
            BOOK_NAME: line.VCH_TYPE,
            AC_CODE: line.AC_CODE,
            IT_CODE: itCode,
            DM_CODE: row.dmCode,
            DM_ORIGIN: row.dmOrigin,
            DM_REMARK: row.dmRemark,
            DM_SIZE: row.dmSize,
            DM_COLOR: row.dmColor,
            DM_LOT_NO: '',
            DM_PCS: row.pcs,
            DM_WT: row.weight,
            DM_SIGN: '-',
            DM_RATE: row.rate,
            DM_AMT: row.itAmt,
            EMP_CODE: '',
            TAG_NO: tagged ? tag : 'N',
            VCH_SRNO: tagged ? instance : 0,
            MAIN_IT_CODE: line.IT_CODE,
            INOUT_TYPE: 'S',
            TBL_CODE: line.TBL_CODE ?? null,
          });
        }
      }
      continue;
    }
    if (instance === 0) continue;
    // KrWt, KrLs%, the party's rate and the marked items as the pick loads them (wholesaleTagPick.ts).
    const { stones } = await pickedTagStonesTx(tx, tenantId, {
      coCode: String(line.CO_CODE),
      lcCode: String(line.LC_CODE),
      tagNo: tag,
      vchSrno: instance,
      acCode: String(line.AC_CODE ?? ''),
    });
    let isrNo = 0;
    for (const stone of stones) {
      if (n(stone.IT_PCS) + n(stone.IT_GWT) + n(stone.KR_WT) + n(stone.IT_NET_AMT) === 0) continue;
      isrNo += 1;
      idtl.push({
        CO_CODE: line.CO_CODE,
        LC_CODE: line.LC_CODE,
        CO_YEAR: line.CO_YEAR,
        CO_BOOK: line.CO_BOOK,
        VCH_NO: line.VCH_NO,
        HD_VCH_NO: voucher.hiddenVoucherNo,
        VCH_DATE: line.VCH_DATE,
        AC_CODE: line.AC_CODE,
        VCH_TYPE: line.VCH_TYPE,
        INOUT_TYPE: line.INOUT_TYPE,
        ENTRY_TYPE: 'W',
        BOOK_NAME: line.BOOK_NAME,
        SR_NO: serial,
        TAG_NO: tag,
        VCH_SRNO: instance,
        ISR_NO: isrNo,
        IT_CODE: t(stone.IT_CODE),
        DM_CODE: t(stone.DM_CODE),
        DM_NAME: t(stone.DM_NAME),
        DM_COLOR: t(stone.DM_COLOR),
        DM_SIZE: t(stone.DM_SIZE),
        DM_ORIGIN: t(stone.DM_ORIGIN),
        DM_REMARK: t(stone.DM_REMARK),
        DM_SFNO: t(stone.DM_SFNO),
        IT_PCS: n(stone.IT_PCS),
        IT_PCS_WT: 0,
        KR_LESS_PRC: n(stone.KR_LESS_PRC),
        IT_GWT: n(stone.IT_GWT),
        KR_WT: n(stone.KR_WT),
        IT_CON_PRC: n(stone.IT_CON_PRC),
        IT_RATE_TYPE: t(stone.IT_RATE_TYPE),
        IT_RATE: n(stone.IT_RATE),
        IT_AMT: n(stone.IT_AMT),
        IT_DISC_PRC: n(stone.IT_DISC_PRC),
        IT_DISC_AMT: n(stone.IT_DISC_AMT),
        IT_LBR_RATE: n(stone.IT_LBR_RATE),
        IT_LBR_AMT: n(stone.IT_LBR_AMT),
        IT_NET_AMT: n(stone.IT_NET_AMT),
        KR_CON_PRC: n(stone.KR_CON_PRC),
        IT_CON_WT: n(stone.IT_CON_WT),
        IT_TYPE: t(stone.IT_TYPE),
        MAIN_USER: voucher.mainUser,
      });
      const itCode = t(stone.IT_CODE);
      if (
        DM_DATA_BOOKS.has(voucher.mainBook) &&
        itCode &&
        (await postsDetail(String(line.CO_CODE), itCode))
      ) {
        dmData.push({
          CO_CODE: line.CO_CODE,
          LC_CODE: line.LC_CODE,
          CO_YEAR: line.CO_YEAR,
          CO_BOOK: line.CO_BOOK,
          VCH_NO: line.VCH_NO,
          MAIN_SRNO: 1,
          SR_NO: serial,
          ISR_NO: isrNo,
          VCH_DATE: line.VCH_DATE,
          ENTRY_TYPE: 'S',
          BOOK_NAME: line.VCH_TYPE,
          AC_CODE: line.AC_CODE,
          IT_CODE: itCode,
          DM_CODE: t(stone.DM_CODE),
          DM_ORIGIN: t(stone.DM_ORIGIN),
          DM_REMARK: t(stone.DM_REMARK),
          DM_SIZE: t(stone.DM_SIZE),
          DM_COLOR: t(stone.DM_COLOR),
          DM_LOT_NO: '',
          DM_PCS: n(stone.IT_PCS),
          DM_WT: n(stone.IT_GWT),
          DM_SIGN: '-',
          DM_RATE: n(stone.IT_RATE),
          DM_AMT: n(stone.IT_AMT),
          EMP_CODE: '',
          TAG_NO: tag,
          VCH_SRNO: instance,
          MAIN_IT_CODE: line.IT_CODE,
          INOUT_TYPE: 'S',
          TBL_CODE: line.TBL_CODE ?? null,
        });
      }
    }
  }
  return { idtl, dmData };
}
