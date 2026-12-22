/**
 * The stones of the Purchase tag grid (TR_PURC `MSG_IDTL`, table DtIdtl): their BAR_IDTL rows, their DM_DATA rows and
 * their way back into the grid. Without them a tag's stones are lost to its later sale, return or split, which read
 * BAR_IDTL.
 */
import { readStoneSubDetail, stoneSubDetailColumns } from '../shared/stoneSubDetail.js';
import type { PurchaseStoneInput } from './purchase.js';

type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

export interface PurchaseTagStoneInput extends PurchaseStoneInput {
  /** KrP/W, column 20. */
  karigarRateType?: string;
}

/** Whether the desktop writes the row: Pcs + KrWt + Weight + NetAmt is not zero (TR_PURC.cs:13085). */
const isWritten = (s: PurchaseTagStoneInput): boolean =>
  num(s.pcs) + num(s.karigarWt) + num(s.grossWt) + num(s.netAmount) !== 0;

/** BAR_IDTL of one tag (TR_PURC.cs:13085-13140): SR_NO is the tag's OLD_SRNO, ISR_NO counts from 1 under it. */
export function purchaseTagStoneRows(
  tag: Row,
  stones: readonly PurchaseTagStoneInput[] | null | undefined,
  itemTypes: Map<string, { itType: string }>,
): Row[] {
  return (stones ?? []).filter(isWritten).map((stone, index) => ({
    ...{ CO_CODE: tag.CO_CODE, LC_CODE: tag.LC_CODE, CO_YEAR: tag.CO_YEAR, CO_BOOK: tag.CO_BOOK },
    ...{ VCH_NO: tag.VCH_NO, VCH_DATE: tag.VCH_DATE, VCH_TYPE: tag.VCH_TYPE },
    ...{ INOUT_TYPE: tag.INOUT_TYPE, ENTRY_TYPE: 'P', BOOK_NAME: tag.BOOK_NAME },
    ...{ SR_NO: tag.OLD_SRNO, ISR_NO: index + 1, TAG_NO: tag.TAG_NO, VCH_SRNO: tag.VCH_SRNO },
    IT_CODE: text(stone.itCode).slice(0, 5) || null,
    ...stoneSubDetailColumns(stone),
    IT_PCS: num(stone.pcs),
    IT_GWT: num(stone.grossWt),
    IT_AMT: num(stone.amount),
    IT_NET_AMT: num(stone.netAmount),
    KR_RATE_TYPE: text(stone.karigarRateType).slice(0, 1) || null,
    IT_TYPE:
      text(stone.itType).slice(0, 1) ||
      itemTypes.get(text(stone.itCode))?.itType.slice(0, 1) ||
      null,
    MAIN_USER: tag.MAIN_USER,
  }));
}

/** One tag's stored BAR_IDTL rows as the grid's stones: those of its OLD_SRNO and tag number. */
export function purchaseTagStoneView(tag: Row, stored: readonly Row[]): Row[] {
  const srNo = num(tag.OLD_SRNO) || num(tag.SR_NO);
  return stored
    .filter((row) => num(row.SR_NO) === srNo && text(row.TAG_NO) === text(tag.TAG_NO))
    .map((row) => ({ ...readStoneSubDetail(row), karigarRateType: text(row.KR_RATE_TYPE) }));
}

/**
 * The second DM_DATA statement of Dm_Purc_Detl (Ac_Stock.cs:757): one row, MAIN_SRNO 2 and ENTRY_TYPE 'S', per tag stone
 * whose item is marked for other detail posting (ITEM_MAST.OTH_DETL_POSTING 'Y').
 */
export async function purchaseTagStoneDiamondRowsTx(
  tx: { $queryRawUnsafe: (...args: any[]) => Promise<any> },
  tenantId: string,
  coCode: string,
  acCode: string,
  tags: readonly Row[],
  stones: readonly Row[],
): Promise<Row[]> {
  if (!stones.length) return [];
  const found: Array<{ it: string }> = await tx.$queryRawUnsafe(
    `SELECT btrim("IT_CODE"::text) AS it FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND upper(btrim(coalesce("OTH_DETL_POSTING"::text,'')))='Y' AND "IT_CODE"::text = ANY($3::text[])`,
    tenantId,
    coCode,
    [...new Set(stones.map((s) => text(s.IT_CODE)))],
  );
  const posts = new Set(found.map((r) => r.it));
  const tagOf = new Map(tags.map((t) => [num(t.OLD_SRNO), t]));
  return stones
    .filter((s) => posts.has(text(s.IT_CODE)))
    .map((s) => {
      const tag = tagOf.get(num(s.SR_NO)) ?? {};
      return {
        ...{ CO_CODE: s.CO_CODE, LC_CODE: s.LC_CODE, CO_YEAR: s.CO_YEAR, CO_BOOK: s.CO_BOOK },
        ...{ VCH_NO: s.VCH_NO, MAIN_SRNO: 2, SR_NO: s.SR_NO, ISR_NO: s.ISR_NO },
        ...{ VCH_DATE: s.VCH_DATE, ENTRY_TYPE: 'S', BOOK_NAME: s.VCH_TYPE, AC_CODE: acCode },
        ...{ IT_CODE: s.IT_CODE, DM_CODE: s.DM_CODE, DM_ORIGIN: s.DM_ORIGIN },
        ...{ DM_REMARK: s.DM_REMARK, DM_SIZE: s.DM_SIZE, DM_COLOR: s.DM_COLOR, DM_LOT_NO: '' },
        ...{ DM_PCS: s.IT_PCS, DM_WT: s.IT_GWT, DM_SIGN: '+', DM_RATE: s.IT_RATE },
        ...{ DM_AMT: s.IT_AMT, EMP_CODE: '', TAG_NO: text(s.TAG_NO) || 'N' },
        ...{ VCH_SRNO: s.VCH_SRNO, MAIN_IT_CODE: tag.IT_CODE, INOUT_TYPE: 'P' },
        TBL_CODE: text(tag.TBL_CODE),
      };
    });
}
