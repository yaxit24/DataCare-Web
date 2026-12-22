import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * The diamond stock rows of a sale: `Ac_Stock.Dm_Sale_Detl` (NextDm Ac_Stock.cs:771-776), which TR_SALE runs on every
 * save after deleting the voucher's DM_DATA (TR_SALE.cs:15954-15956), an edit included.
 *
 * One row per SL_IDTL row whose stone item has ITEM_MAST.OTH_DETL_POSTING 'Y': MAIN_SRNO 1, ENTRY_TYPE 'S', DM_SIGN '-',
 * INOUT_TYPE 'S', the line's item and counter beside the stone, TAG_NO 'N' for a line without a tag. The statement reads
 * books of MAIN_BOOK SALES and B2B SALES only, so a quotation (SL QUOT) posts none; Data Refresh rebuilds the same rows
 * (utilities/stockRefreshDerivedSpecs.ts).
 */
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();

export async function saleDiamondRowsTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  stones: readonly Row[],
  details: readonly Row[],
): Promise<Row[]> {
  const codes = [...new Set(stones.map((row) => text(row.IT_CODE)).filter(Boolean))];
  if (!codes.length) return [];
  const found: Array<{ code: unknown }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT btrim("IT_CODE"::text) AS code FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("IT_CODE"::text)=ANY($3::text[])
        AND upper(btrim(coalesce("OTH_DETL_POSTING"::text,'')))='Y'`,
    scope.tenantId,
    scope.coCode,
    codes,
  );
  const posting = new Set(found.map((row) => text(row.code)));
  return stones
    .filter((row) => posting.has(text(row.IT_CODE)))
    .map((row) => {
      const line = details.find((d) => Number(d.OLD_SRNO) === Number(row.SR_NO));
      return {
        ...{ CO_CODE: row.CO_CODE, LC_CODE: row.LC_CODE, CO_YEAR: row.CO_YEAR },
        ...{ CO_BOOK: row.CO_BOOK, VCH_NO: row.VCH_NO, VCH_DATE: row.VCH_DATE },
        ...{ MAIN_SRNO: 1, SR_NO: row.SR_NO, ISR_NO: row.ISR_NO, ENTRY_TYPE: 'S' },
        ...{ BOOK_NAME: row.VCH_TYPE, AC_CODE: row.AC_CODE, IT_CODE: row.IT_CODE },
        ...{ DM_CODE: text(row.DM_CODE), DM_ORIGIN: text(row.DM_ORIGIN) },
        ...{ DM_REMARK: text(row.DM_REMARK), DM_SIZE: text(row.DM_SIZE) },
        ...{ DM_COLOR: text(row.DM_COLOR), DM_LOT_NO: '', DM_PCS: row.IT_PCS, DM_WT: row.IT_GWT },
        ...{ DM_SIGN: '-', DM_RATE: row.IT_RATE, DM_AMT: row.IT_AMT, EMP_CODE: '' },
        ...{ TAG_NO: text(row.TAG_NO) || 'N', VCH_SRNO: row.VCH_SRNO },
        ...{ MAIN_IT_CODE: line?.IT_CODE ?? '', INOUT_TYPE: 'S', TBL_CODE: line?.TBL_CODE ?? null },
      };
    });
}
