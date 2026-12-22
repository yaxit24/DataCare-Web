import { readStoneSubDetail, stoneSubDetailColumns } from '../shared/stoneSubDetail.js';
import type { TagOpeningLine } from './tagOpeningLifecycle.js';

/**
 * The stone/component rows of Tag Opening and Only Tag Entry (MSG_IDTL, TR_TAG_OPBL.cs:3303-3308, :3980-4472) and
 * their BAR_IDTL write (BtnSave_Click, :11188-11287): one row per operator row with a non-zero Pcs, Weight, KrWt or
 * NetAmt (:11206), ISR_NO counting from 1 under each tag (:11208-11211, :11248), the tag's SR_NO, TAG_NO and VCH_SRNO
 * (:11238-11247). A blank grid writes none (B112: the tag's own item is never copied into BAR_IDTL).
 */

const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);
const text = (value: unknown): string => String(value ?? '').trim();

export function tagStoneRows(
  lines: TagOpeningLine[],
  base: Record<string, unknown>,
  /** `srNo` is the tag's OLD_SRNO, which the stone rows carry. */
  identities: Array<{ tagNo: string; vchSrno: number; srNo: number }>,
  types: Map<string, string>,
  mainUser: string,
): Array<Record<string, unknown>> {
  return lines.flatMap((line, index) =>
    (line.stones ?? [])
      .filter(
        (stone) =>
          n(stone.pcs) +
            n(stone.grossWt) +
            n(stone.karigarWt) +
            n(stone.netAmount ?? stone.netAmt) !==
          0,
      )
      .map((stone, stoneIndex) => ({
        ...base,
        SR_NO: identities[index]!.srNo,
        ISR_NO: stoneIndex + 1,
        TAG_NO: identities[index]!.tagNo,
        VCH_SRNO: identities[index]!.vchSrno,
        IT_CODE: text(stone.itCode).slice(0, 5) || null,
        IT_TYPE: text(stone.itType).slice(0, 1) || types.get(text(stone.itCode)) || null,
        ...stoneSubDetailColumns(stone),
        IT_PCS: n(stone.pcs),
        IT_GWT: n(stone.grossWt),
        IT_AMT: n(stone.amount),
        IT_NET_AMT: n(stone.netAmount ?? stone.netAmt),
        KR_ACT_WT: n(stone.karigarActWt),
        KR_ACT_PRC: n(stone.karigarActPct),
        // Disc%, DiscAmt and KrP/W (TR_TAG_OPBL.cs:11269-11272; columns 24, 25, 27).
        KR_LESS_WT: n(stone.karigarLessWt), // mSG_IDTL[i, 18] :11264
        IT_DISC_PRC: n(stone.discPct),
        IT_DISC_AMT: n(stone.discAmt),
        KR_RATE_TYPE: text(stone.karigarRateType).slice(0, 1),
        MAIN_USER: mainUser || null,
      })),
  );
}

/** The item codes the stone rows name, for the item-type lookup and the unknown-item refusal. */
export const tagStoneItemCodes = (lines: TagOpeningLine[]): string[] =>
  lines.flatMap((line) => (line.stones ?? []).map((stone) => text(stone.itCode))).filter(Boolean);

/** The voucher's BAR_IDTL rows grouped by the tag row's SR_NO, in the input shape the writer takes. */
export async function readTagStonesTx(
  tx: any,
  params: unknown[],
): Promise<Map<number, Array<Record<string, unknown>>>> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT * FROM "BAR_IDTL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
      AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO","ISR_NO"`,
    ...params,
  );
  const bySrNo = new Map<number, Array<Record<string, unknown>>>();
  for (const row of rows) {
    const list = bySrNo.get(n(row.SR_NO)) ?? [];
    list.push({
      ...readStoneSubDetail(row),
      karigarActWt: n(row.KR_ACT_WT),
      karigarActPct: n(row.KR_ACT_PRC),
      karigarLessWt: n(row.KR_LESS_WT),
      discPct: n(row.IT_DISC_PRC),
      discAmt: n(row.IT_DISC_AMT),
      karigarRateType: text(row.KR_RATE_TYPE),
    });
    bySrNo.set(n(row.SR_NO), list);
  }
  return bySrNo;
}
