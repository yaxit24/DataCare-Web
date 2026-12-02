/**
 * One PR_IDTL row of the purchase stone/diamond sub-grid (TR_PURC.cs:13211-13243), keyed by the parent line's RowSrNo
 * (its OLD_SRNO, :13222; B30) plus ISR_NO. Kept out of `purchase.ts` (size ceiling).
 */
import { round } from '@datacare/core';
import type { PurchaseStoneInput } from './purchase.js';
import { stoneRowIsWritten } from './purchaseBookRules.js';
import { nextTagNoTx, type VoucherScope } from '../vouchers/numbering.js';

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => (value == null ? 0 : Number(value));

export function purchaseStoneRows(p: {
  key: Record<string, unknown>;
  vchDate: unknown;
  book: { vchType: string; inout: string; bookName: string };
  acCode: string;
  mainUser: string | null | undefined;
  parentSrNo: number;
  stones: readonly PurchaseStoneInput[] | undefined;
}): Record<string, unknown>[] {
  // The desktop writes a row only when its Pcs + Weight + Net Amount is not zero (:13209).
  return (p.stones ?? []).filter(stoneRowIsWritten).map((stone, sIdx) => ({
    ...p.key,
    VCH_DATE: p.vchDate,
    VCH_TYPE: p.book.vchType, // FormBookSname :13217
    INOUT_TYPE: p.book.inout, // FormBookInOut :13218
    ENTRY_TYPE: 'P', // literal       :13219
    BOOK_NAME: p.book.bookName, // FormMainBook  :13220
    // tAcCode.Text :13221. Kept although the Next24M rows hold NULL: that data comes from a desktop build whose
    // writer differs from this source (its Purc_Ledr leg codes differ from Ac_Ledr.cs:377-466 too).
    AC_CODE: p.acCode,
    // Not set by the writer (:13213-13244), so the desktop column default applies: VCH_SRNO is
    // NOT NULL DEFAULT 0 on PR_IDTL, 0 on every desktop row.
    VCH_SRNO: 0,
    SR_NO: p.parentSrNo, // parent's RowSrNo = OLD_SRNO :13222 (B30)
    ISR_NO: stone.isrNo ?? sIdx + 1, // [0]           :13223
    IT_CODE: text(stone.itCode).slice(0, 10) || null, // [1]  :13224
    DM_CODE: text(stone.dmCode).slice(0, 10) || null, // [3]  :13225
    DM_NAME: text(stone.dmName).slice(0, 50) || null, // [4]  :13226
    DM_COLOR: text(stone.dmColor).slice(0, 15) || null, // [5]  :13227
    DM_SIZE: text(stone.dmSize).slice(0, 15) || null, // [6]  :13228
    DM_ORIGIN: text(stone.dmOrigin).slice(0, 15) || null, // [7]  :13229
    DM_REMARK: text(stone.dmRemark).slice(0, 50) || null, // [8]  :13230
    DM_SFNO: text(stone.dmSfNo).slice(0, 15) || null, // [9]  :13231
    IT_PCS: num(stone.pcs), // [12] :13232
    IT_GWT: num(stone.grossWt), // [14] :13233
    IT_CON_PRC: num(stone.conPct), // [15] :13234
    IT_RATE_TYPE: text(stone.rateType).slice(0, 1) || null, // [16] :13235
    IT_RATE: num(stone.rate), // [17] :13236
    IT_AMT: round(num(stone.amount), 2), // [18] :13237
    IT_LBR_RATE: num(stone.lbrRate), // [19] :13238
    IT_LBR_AMT: round(num(stone.lbrAmount), 2), // [20] :13239
    IT_NET_AMT: round(num(stone.netAmount), 2), // [21] :13240
    IT_CON_WT: num(stone.conWt), // [22] :13241
    IT_TYPE: text(stone.itType).slice(0, 1) || null, // [23] :13242
    // Karigar side of the same stone (the desktop's shared TblIdtl block). A job-work settlement
    // prices the stone portion from these columns.
    DM_LEB: text(stone.dmLeb).slice(0, 15) || null,
    IT_PCS_WT: num(stone.pcsWt),
    KR_WT: num(stone.karigarWt),
    KR_LESS_PRC: num(stone.karigarLessPct),
    KR_CON_PRC: num(stone.karigarConPct),
    KR_CON_WT: num(stone.karigarConWt),
    KR_RATE: num(stone.karigarRate),
    KR_AMT: num(stone.karigarAmount),
    KR_LBR_RATE: num(stone.karigarLabourRate),
    KR_LBR_AMT: num(stone.karigarLabourAmount),
    KR_NET_AMT: num(stone.karigarNetAmount),
    MAIN_USER: p.mainUser || null, // MainUser :13243
  }));
}

/**
 * Each purchased tag receives the desktop VCH_SRNO identity even when TAG_NO is manual. On an EDIT the identity must not
 * move: a tag already carrying a serial from this voucher keeps it. The persisted map is CONSUMED as it is read, so two
 * lines naming one tag never share a serial. B06: on a TAG PURCHASE book every line is a tag, and a line with an item
 * and a blank tag cell takes a new number (TR_PURC_HM.cs:8180-8200); its `in.tagNo` is set to it.
 */
export async function allocatePurchaseTagsTx(
  tx: any,
  scope: VoucherScope,
  computed: Array<{ in: { tagNo?: string; itCode?: unknown } }>,
  opts: { isTagBook: boolean; pad: number; persisted?: Map<string, number> },
): Promise<Map<number, number>> {
  const persisted = new Map(opts.persisted ?? []);
  const serials = new Map<number, number>();
  for (const [index, c] of computed.entries()) {
    const prefix = text(c.in.itCode).slice(0, 3);
    if (opts.isTagBook && !text(c.in.tagNo) && text(c.in.itCode)) {
      const fresh = await nextTagNoTx(tx, scope, { prefix, pad: opts.pad });
      c.in = { ...c.in, tagNo: fresh.tagNo };
      serials.set(index, fresh.srno);
      continue;
    }
    const tagNo = text(c.in.tagNo);
    if (!tagNo) continue;
    const reused = persisted.get(tagNo);
    if (reused != null && reused > 0) {
      persisted.delete(tagNo);
      serials.set(index, reused);
      continue;
    }
    serials.set(index, (await nextTagNoTx(tx, scope, { prefix, pad: opts.pad })).srno);
  }
  return serials;
}
