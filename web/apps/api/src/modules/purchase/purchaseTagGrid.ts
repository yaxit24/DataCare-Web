/**
 * G200 (WP-T1G): the tag grid of the plain Purchase form (TR_PURC `MSG`, the second grid reached with Esc from the item
 * grid). Kept out of `purchase.ts` (size ceiling).
 *
 * The desktop's tag grid is one grid per voucher; each row is a new tag with its own ItCode. On save (TR_PURC.cs
 * :13297-13401) every row whose ItCode and TagNo are filled and whose Mrp + GrWt + OthAmt is not zero (or an L Type P row
 * with a labour amount, :13335) becomes one BAR_DETL row, SR_NO = the grid row (:13348). The item line keeps one PR_DETL
 * row with TAG_NO '' (:13176) and WITH_STOCK 'N' (:13161-13164), and Purc_Stk then posts one MAIN_STOCK row per BAR_DETL
 * row, SR_NO 2 and ISR_NO = BAR_DETL.SR_NO (Ac_Stock.cs:142), and none for the WITH_STOCK 'N' line (:140).
 *
 * The web carries the grid rows under the item line they were typed after (`PurchaseLineInput.tags`); the grid row
 * number is the position in that flattened list. A reopened voucher hands each stored tag back to an item line (below).
 *
 * The cells the Lite grid shows (COL_MAST TAG_DETL, the template's YES_NO 'Y' rows): ItCode, TagNo, Counter, Design,
 * Size, HuId, Pcs, GrWt, LsWt, NetWt, LType, LbrRate, LbrAmt, OthAmt, PrCost, Mrp, Image, KrCod. The hidden ones (Touch,
 * West%, Ght, the karigar touch and labour, ItRate, ItAmt, TagCost, Margin) stay 0, so CommPassTotal (TR_PURC.cs
 * :9370-10100) gives: NetWt = GrWt - LsWt (:9706, :9722); KrNwt = GrWt - KrOthWt = GrWt (:9710); Fine = NetWt + GhtWt
 * = NetWt when Touch + West% is 0 (:9764); LbrAmt = Math.Round(basis x LbrRate, 0) with the basis of the L Type, P
 * pieces, N net (+ ghat), K (net + ghat) / 1000, else gross (:9960-10020), and the typed LbrAmt when LbrRate is 0;
 * PrCost is the typed cost because KrLAmt + KrOthAmt + ItAmt is 0 (:10030-10040).
 */
import { dotNetRoundDouble, purchaseDefaultLabourType, round } from '@datacare/core';
import { nextTagNoTx, type VoucherScope } from '../vouchers/numbering.js';
import { numberBlankTagsTx } from './purchaseTagNumber.js';
import { PurchaseValidationError } from './purchaseValidation.js';
import { ownLinesAt, ownOfRow, type WithOwn } from '../shopConfig/ownValues.js';
import {
  purchaseTagStoneDiamondRowsTx,
  purchaseTagStoneRows,
  purchaseTagStoneView,
  type PurchaseTagStoneInput,
} from './purchaseTagStones.js';

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => {
  const n = value == null || value === '' ? 0 : Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number): number => round(n, 2);
const round3 = (n: number): number => round(n, 3);

/** One row of the tag grid (TR_PURC `MSG[i, c]`, the BAR_DETL column it saves to at TR_PURC.cs:13348-13390). */
export interface PurchaseTagRowInput {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  itCode?: string; // [2]  IT_CODE; blank = the item line's
  tagNo?: string; // [3]  TAG_NO; blank = NewTagNo (TR_PURC.cs:9302-9304, :11177-11302)
  tagSrno?: number; // [45] TAG_SRNO
  vchSrno?: number; // [51] VCH_SRNO, the tag's identity; kept on an edit
  tblCode?: string; // [4]  TBL_CODE (Counter)
  designNo?: string; // [5]  DESIGN_NO
  itmSize?: string; // [7]  ITM_SIZE
  huid?: string; // [8]  HM_ID
  pcs?: number; // [10] ITM_PCS
  grossWt?: number; // [11] ITM_GWT
  lessWt?: number; // [12] ITM_OTH_WT (LsWt)
  netWt?: number; // [13] ITM_NWT; blank = GrWt - LsWt
  lbrCode?: string; // [21] LBR_CODE (LCode)
  labourType?: string; // [28] LBR_TYPE (LType)
  labourRate?: number; // [29] LBR_RATE
  labourAmount?: number; // [30] LBR_AMT when LbrRate is 0
  otherAmount?: number; // [31] OTH_AMT
  cost?: number; // [35] KR_COST (PrCost)
  mrp?: number; // [40] ITM_MRP
  krCode?: string; // [44] KR_NAME (KrCod)
  designImgId?: string; // [83] DESIGN_IMG_ID, of the design picked in the help (:9983)
  empCode?: string; // [43] EMP_CODE
  huid2?: string; // [66] HM_ID2, with HuId 3 and 4
  huid3?: string;
  huid4?: string;
  huidWt?: number; // [69] HM_ID_WT, with the weights of HuId 2 to 4
  huid2Wt?: number;
  huid3Wt?: number;
  huid4Wt?: number;
  ordNo?: string; // [1]  ORD_NO, the order the tag was made for (:10016-10053)
  ordSrno?: number; // [74] ORD_SRNO
  ordYrcd?: string; // [75] ORD_YRCD
  ordDbcd?: string; // [76] ORD_DBCD
  ordAc?: string; // [78] ORD_AC
  ordLcCode?: string; // [79] ORD_LC_CODE
  stones?: PurchaseTagStoneInput[] | null; // MSG_IDTL, purchaseTagStones.ts
}

type TagLine = { itCode?: unknown; tags?: PurchaseTagRowInput[] | null };

/** Whether an item line carries tag-grid rows. */
export function lineHasTagRows(line: TagLine): boolean {
  return Array.isArray(line.tags) && line.tags.length > 0;
}

/**
 * PR_DETL.WITH_STOCK of a line with tag rows: the typed WthStk cell, else 'N'. TR_PURC saves 'N' when the tag grid's
 * first row has a tag (TR_PURC.cs:13161-13164); with the WthStk column shown it saves the cell, whose new-row value is
 * N (C2 spec, `r2-t-itemrow-desk.png`). A typed Y is kept, as the desktop keeps it.
 */
export function tagLineWithStock(typed: unknown): string {
  return text(typed).slice(0, 1).toUpperCase() || 'N';
}

interface ItemInfo {
  prCode: string;
  tagType: string;
  itType: string;
  rateType: string;
}

async function tagItemsTx(
  tx: any,
  scope: VoucherScope,
  codes: string[],
): Promise<Map<string, ItemInfo>> {
  if (!codes.length) return new Map();
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE","PR_CODE","TAG_TYPE","IT_TYPE","RATE_TYPE" FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"::text = ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    codes,
  );
  return new Map(
    rows.map((r) => [
      text(r.IT_CODE),
      {
        prCode: text(r.PR_CODE),
        tagType: text(r.TAG_TYPE),
        itType: text(r.IT_TYPE).toUpperCase(),
        rateType: text(r.RATE_TYPE),
      },
    ]),
  );
}

/** LbrAmt of a tag row (CommPassTotal, TR_PURC.cs:9960-10020): Math.Round(basis x LbrRate, 0), banker's rounding. */
export function tagLabourAmount(row: {
  labourType: string;
  labourRate: number;
  labourAmount?: number;
  pcs: number;
  grossWt: number;
  netWt: number;
}): number {
  if (row.labourRate === 0) return round2(num(row.labourAmount));
  switch (row.labourType) {
    case 'P':
      return dotNetRoundDouble(row.pcs * row.labourRate, 0);
    case 'N': // net + ghat; the grid's ghat is hidden and 0, so MsLbrWithGht gives the same product
      return dotNetRoundDouble(row.netWt * row.labourRate, 0);
    case 'K':
      return dotNetRoundDouble(row.netWt * (row.labourRate / 1000), 0);
    default:
      return dotNetRoundDouble(row.grossWt * row.labourRate, 0);
  }
}

export interface TagGridContext {
  key: Record<string, unknown>;
  vchDate: Date;
  vchTime: unknown;
  vchType: string;
  bookName: string;
  acCode: string;
  mainUser: string;
  hdVchNo: string;
  /** CO_SET.LBR_TYPE: a new row's L Type, MsLbrType (CommPassAdd, TR_PURC.cs:9030). */
  companyLabourType: string;
  vbImport: boolean;
  pad: number;
  /** Grid rows are numbered after the line-level tags' SR_NO when a voucher holds both. */
  srNoOffset: number;
  /** TR_PURC_HM (TAG PURCHASE) has no tag grid: its tag is the line's own (purchaseTagNumber.ts). */
  isTagBook: boolean;
  /** This voucher's stored tag serials by tag number (an edit keeps each tag's VCH_SRNO). */
  persisted?: Map<string, number>;
}

export interface TagGridResult {
  barDetl: Record<string, unknown>[];
  mainStock: Record<string, unknown>[];
  /** The tags' stones: BAR_IDTL (TR_PURC.cs:13059-13143) and their DM_DATA rows (Ac_Stock.cs:757). */
  stones: Record<string, unknown>[];
  diamonds: Record<string, unknown>[];
  /** S9a: the typed rows by the SR_NO they are stored under, for their own values. */
  own: WithOwn[];
  /** TR_PURC.cs:13304: the grid totals Mrp, or GrWt + LbrAmt + OthAmt, are not zero, so BAR_DATA is written. */
  hasContent: boolean;
}

/**
 * The BAR_DETL and MAIN_STOCK rows of the voucher's tag grid. A blank TagNo is numbered with NewTagNo (purchaseTagNumber.ts,
 * the same rule as TR_PURC.cs:11177-11302); a row the desktop would not save is skipped, as :13335 skips it.
 */
export async function purchaseTagGridTx(
  tx: any,
  scope: VoucherScope,
  lines: TagLine[],
  ctx: TagGridContext,
): Promise<TagGridResult> {
  const flat = lines.flatMap((line) =>
    lineHasTagRows(line)
      ? line.tags!.map((t) => ({ ...t, itCode: text(t.itCode) || text(line.itCode) }))
      : [],
  );
  if (!flat.length)
    return { barDetl: [], mainStock: [], stones: [], diamonds: [], own: [], hasContent: false };
  if (ctx.isTagBook)
    throw new PurchaseValidationError(
      'a TAG PURCHASE book has no tag grid: enter the tag on the line',
    );
  const codes = [
    ...new Set(flat.flatMap((t) => [t.itCode, ...(t.stones ?? []).map((s) => s.itCode)].map(text))),
  ].filter(Boolean);
  const items = await tagItemsTx(tx, scope, codes);
  const missing = codes.find((code) => !items.has(code));
  if (missing) throw new PurchaseValidationError(`item not found or invalid: ${missing}`);
  // ItCode Enter copies PR_CODE, IT_TYPE, TAG_TYPE and RATE_TYPE of the item into the row (TR_PURC.cs:10527-10531).
  const rows = flat.map((t) => {
    const item = items.get(text(t.itCode));
    return {
      in: {
        ...t,
        tagNo: text(t.tagNo),
        prCode: item?.prCode ?? '',
        tagType: item?.tagType ?? '',
        tagSrno: num(t.tagSrno),
      },
      item,
    };
  });
  await numberBlankTagsTx(tx, scope, rows, ctx.vbImport, ctx.persisted ?? new Map());
  const persisted = new Map(ctx.persisted ?? []);
  const vchDay = ctx.vchDate.toISOString().slice(0, 10);
  const barDetl: Record<string, unknown>[] = [];
  const mainStock: Record<string, unknown>[] = [];
  const stones: Record<string, unknown>[] = [];
  let totals = 0;
  let mrpTotal = 0;
  for (const [index, row] of rows.entries()) {
    const t = row.in;
    const item = row.item;
    const srNo = ctx.srNoOffset + index + 1;
    const pcs = num(t.pcs);
    const grossWt = round3(num(t.grossWt));
    const lessWt = round3(num(t.lessWt));
    const netWt =
      t.netWt == null || (t.netWt as unknown) === ''
        ? round3(grossWt - lessWt)
        : round3(num(t.netWt));
    // A blank L Type is the item's P for a pieces-rated item, else MsLbrType (TR_PURC.cs:10533-10540).
    const labourType =
      text(t.labourType).toUpperCase().slice(0, 1) ||
      (item?.rateType === 'P' ? 'P' : purchaseDefaultLabourType(ctx.companyLabourType));
    const labourRate = round2(num(t.labourRate));
    const labourAmount = tagLabourAmount({
      labourType,
      labourRate,
      labourAmount: t.labourAmount,
      pcs,
      grossWt,
      netWt,
    });
    const otherAmount = round2(num(t.otherAmount));
    const mrp = round2(num(t.mrp));
    totals += grossWt + labourAmount + otherAmount;
    mrpTotal += mrp;
    const tagNo = text(t.tagNo);
    // TR_PURC.cs:13335: ItCode and TagNo filled and Mrp + GrWt + OthAmt not zero, or an L Type P row with LbrAmt.
    const saved =
      (!!text(t.itCode) && !!tagNo && mrp + grossWt + otherAmount !== 0) ||
      (labourType === 'P' && labourAmount !== 0);
    if (!saved) continue;
    let vchSrno = persisted.get(tagNo) ?? 0;
    if (vchSrno > 0) persisted.delete(tagNo);
    else
      vchSrno = (await nextTagNoTx(tx, scope, { prefix: text(t.itCode).slice(0, 3), pad: ctx.pad }))
        .srno;
    // The fine is the net weight: Touch and West% are hidden in the Lite grid (:9764). KR_TOUCH / KR_WEST_PRC / KR_FINE
    // are the row's Touch, West% and Fine (:13377-13381), as the Lite desktop saved them (C2 spec: KR_FINE 10 / 5.5).
    const fine = netWt;
    const cost = round2(num(t.cost));
    const bar: Record<string, unknown> = {
      ...ctx.key,
      VCH_DATE: ctx.vchDate,
      STK_DATE: vchDay, // :13347
      AC_CODE: ctx.acCode,
      VCH_TYPE: ctx.vchType,
      INOUT_TYPE: 'I',
      ENTRY_TYPE: 'P',
      BOOK_NAME: ctx.bookName,
      SR_NO: srNo,
      OLD_SRNO: index + 1, // [46], the grid row on a new voucher (CommPassAdd, :9033)
      IT_CODE: text(t.itCode),
      TAG_NO: tagNo,
      TBL_CODE: text(t.tblCode).slice(0, 3),
      DESIGN_NO: text(t.designNo).slice(0, 20),
      ITM_STYLE: '',
      ITM_SIZE: text(t.itmSize).slice(0, 20),
      HM_ID: text(t.huid) || null,
      BAG_WT: 0,
      ITM_PCS: pcs,
      ITM_GWT: grossWt,
      ITM_OTH_WT: lessWt,
      ITM_NWT: netWt,
      // [14] and [15] are hidden (COL_MAST 'TAG_DETL'), so the cursor blanks them (:8826-8851), and an empty KrNwt takes
      // the NetWt (:9538-9545). B281.
      KR_OTH_WT: 0,
      KR_NET_WT: netWt,
      KR_GHT_PRC: 0,
      KR_GHT_WT: 0,
      KR_TOUCH: 0,
      KR_WEST_PRC: 0,
      KR_FINE: fine,
      ITM_GHT_PRC: 0,
      ITM_GHT_WT: 0,
      ITM_TOUCH: 0,
      ITM_WEST_PRC: 0,
      ITM_FINE: fine,
      LBR_CODE: text(t.lbrCode).slice(0, 10),
      LBR_PRC: 0,
      LBR_TYPE: labourType,
      LBR_RATE: labourRate,
      LBR_AMT: labourAmount,
      OTH_AMT: otherAmount,
      KR_LBR_RATE: 0,
      KR_LBR_AMT: 0,
      KR_OTH_AMT: 0,
      KR_COST: cost,
      ITM_RATE: 0,
      ITM_AMT: 0,
      TAG_COST: 0,
      ITM_MARGIN: 0,
      ITM_MRP: mrp,
      EMP_CODE: text(t.empCode).slice(0, 10),
      KR_NAME: text(t.krCode).slice(0, 10),
      ITM_REMARK: '',
      TAG_SRNO: num(t.tagSrno),
      RATE_TYPE: item?.rateType ?? '',
      IT_TYPE: item?.itType ?? '',
      TAG_TYPE: text(t.tagType).slice(0, 1),
      PR_CODE: text(t.prCode).slice(0, 2),
      VCH_SRNO: vchSrno,
      APR_ISU: 'N', // [65] 'N' on a new row (:9042, :13394-13401)
      EMP_ISU: 'N', // [80]
      DESIGN_IMG_ID: text(t.designImgId).slice(0, 50) || 'N', // [83]
      HM_ID2: text(t.huid2).slice(0, 10),
      HM_ID3: text(t.huid3).slice(0, 10),
      HM_ID4: text(t.huid4).slice(0, 10),
      HM_ID_WT: round3(num(t.huidWt)),
      HM_ID2_WT: round3(num(t.huid2Wt)),
      HM_ID3_WT: round3(num(t.huid3Wt)),
      HM_ID4_WT: round3(num(t.huid4Wt)),
      VCH_TIME: ctx.vchTime,
      DATA_TRFR: 'N',
      MAIN_USER: ctx.mainUser || null,
      HD_VCH_NO: ctx.hdVchNo,
      ORD_NO: text(t.ordNo).slice(0, 10), // :13034-13039
      ORD_SRNO: num(t.ordSrno),
      ORD_YRCD: text(t.ordYrcd),
      ORD_DBCD: text(t.ordDbcd).slice(0, 3),
      ORD_AC: text(t.ordAc).slice(0, 10),
      ORD_LC_CODE: text(t.ordLcCode).slice(0, 2),
    };
    barDetl.push(bar);
    stones.push(...purchaseTagStoneRows(bar, t.stones, items));
    // Purc_Stk's tag insert (Ac_Stock.cs:142), cell by cell from the BAR_DETL row.
    mainStock.push({
      ...ctx.key,
      SR_NO: 2,
      ISR_NO: srNo,
      VCH_DATE: ctx.vchDate,
      STK_DATE: vchDay,
      VCH_TYPE: ctx.vchType,
      BOOK_NAME: ctx.bookName,
      AC_CODE: ctx.acCode,
      IT_CODE: bar.IT_CODE,
      TAG_NO: tagNo,
      VCH_SRNO: vchSrno,
      TBL_CODE: bar.TBL_CODE,
      TR_TYPE: 'P',
      ITM_SIGN: '+',
      ITM_QTY: 1,
      ITM_PCS: pcs,
      ITM_GWT: grossWt,
      ITM_NWT: netWt,
      // CASE WHEN A.ITM_TOUCH = 0 THEN A.KR_* ELSE A.ITM_* END: the touch is 0, so the karigar values.
      ITM_TOUCH: 0,
      ITM_WEST: 0,
      ITM_FINE: fine,
      ITM_RATE: 0,
      ITM_AMT: 0,
      LBR_RATE: labourRate,
      LBR_AMT: labourAmount,
      OTH_AMT: otherAmount,
      ITM_MRP: mrp,
      NET_AMT: 0,
      KR_NWT: netWt,
      KR_TOUCH: 0,
      KR_WEST: 0,
      KR_FINE: fine,
      KR_LBR_AMT: 0,
      KR_OTH_AMT: 0,
      KR_COST: cost,
      EMP_CODE: '',
      MAIN_USER: ctx.mainUser || null,
      DESIGN_NO: bar.DESIGN_NO,
      ITM_SIZE: bar.ITM_SIZE,
      ITM_DESC: '',
      GHT_PRC: 0,
      ITM_LOT: '',
      ITM_DISC: 0,
    });
  }
  const diamonds = await purchaseTagStoneDiamondRowsTx(
    tx,
    scope.tenantId,
    scope.coCode,
    ctx.acCode,
    barDetl,
    stones,
  );
  return {
    ...{ barDetl, mainStock, stones, diamonds },
    own: ownLinesAt(rows.map((row, index) => [ctx.srNoOffset + index + 1, row.in] as const)),
    hasContent: mrpTotal !== 0 || round3(totals) !== 0,
  };
}

/** A stored tag-grid row (BAR_DETL) as a `PurchaseTagRowInput`, so an unchanged save writes it back. */
export function purchaseTagRowView(
  row: Record<string, unknown>,
  stones: Record<string, unknown>[] = [],
): Record<string, unknown> {
  return {
    srNo: num(row.SR_NO),
    itCode: text(row.IT_CODE),
    tagNo: text(row.TAG_NO),
    tagSrno: num(row.TAG_SRNO),
    vchSrno: num(row.VCH_SRNO),
    tblCode: text(row.TBL_CODE),
    designNo: text(row.DESIGN_NO),
    itmSize: text(row.ITM_SIZE),
    huid: text(row.HM_ID),
    pcs: num(row.ITM_PCS),
    grossWt: num(row.ITM_GWT),
    lessWt: num(row.ITM_OTH_WT),
    netWt: num(row.ITM_NWT),
    lbrCode: text(row.LBR_CODE),
    labourType: text(row.LBR_TYPE),
    labourRate: num(row.LBR_RATE),
    labourAmount: num(row.LBR_AMT),
    otherAmount: num(row.OTH_AMT),
    cost: num(row.KR_COST),
    mrp: num(row.ITM_MRP),
    krCode: text(row.KR_NAME),
    designImgId: text(row.DESIGN_IMG_ID),
    empCode: text(row.EMP_CODE),
    huid2: text(row.HM_ID2),
    huid3: text(row.HM_ID3),
    huid4: text(row.HM_ID4),
    huidWt: num(row.HM_ID_WT),
    huid2Wt: num(row.HM_ID2_WT),
    huid3Wt: num(row.HM_ID3_WT),
    huid4Wt: num(row.HM_ID4_WT),
    ordNo: text(row.ORD_NO),
    ordSrno: num(row.ORD_SRNO),
    ordYrcd: text(row.ORD_YRCD),
    ordDbcd: text(row.ORD_DBCD),
    ordAc: text(row.ORD_AC),
    ordLcCode: text(row.ORD_LC_CODE),
    ...(stones.length ? { stones } : {}),
    ...ownOfRow(row),
  };
}

/**
 * Hand a reopened voucher's tag-grid rows back to its item lines. The desktop grid is one list (TR_PURC.cs:12560-12640
 * fills it from BAR_DETL by SR_NO), so the stored rows carry no line; each row goes, in SR_NO order, to the current line
 * when the item matches, else to the next line of that item, else stays with the current line. A voucher the web saved
 * reopens with every tag under the line it was typed after, in the same order, so an unchanged save keeps every SR_NO.
 * Rows of a line-level tag (PR_DETL.TAG_NO, the TAG PURCHASE form's model) are left out.
 */
export function withTagGrid(
  lines: Array<Record<string, unknown>>,
  source:
    | []
    | [
        details: Array<Record<string, unknown>>,
        tags: Array<Record<string, unknown>>,
        stones: Array<Record<string, unknown>>,
      ],
): Array<Record<string, unknown>> {
  if (source.length) attachTagGrid(lines, source[0], source[1], source[2]);
  return lines;
}

function attachTagGrid(
  lines: Array<Record<string, unknown>>,
  details: Array<Record<string, unknown>>,
  tags: Array<Record<string, unknown>>,
  stones: Array<Record<string, unknown>>,
): void {
  const lineTags = new Set(details.map((d) => text(d.TAG_NO)).filter((t) => t && t !== 'N'));
  const grid = tags.filter((t) => text(t.TAG_NO) && !lineTags.has(text(t.TAG_NO)));
  if (!grid.length || !lines.length) return;
  for (const line of lines) line.tags = [];
  let current = 0;
  for (const tag of grid) {
    const item = text(tag.IT_CODE);
    if (text(lines[current]?.itCode) !== item) {
      const next = lines.findIndex((l, i) => i > current && text(l.itCode) === item);
      if (next >= 0) current = next;
    }
    (lines[current]!.tags as unknown[]).push(
      purchaseTagRowView(tag, purchaseTagStoneView(tag, stones)),
    );
  }
}

/** `GET /purchases/next-tag-no`: the TagNo NewTagNo shows when Enter leaves the tag row's ItCode (TR_PURC.cs:9302). */
export async function previewPurchaseTagNoTx(
  tx: any,
  scope: VoucherScope,
  itCode: string,
  taken: Array<{ tagNo?: string; itCode?: string; tagSrno?: number }>,
  vbImport: boolean,
): Promise<{ tagNo: string; tagSrno: number; prCode: string; tagType: string }> {
  const codes = [...new Set([itCode, ...taken.map((t) => text(t.itCode))].filter(Boolean))];
  const items = await tagItemsTx(tx, scope, codes);
  const wrap = (t: { tagNo?: string; itCode?: string; tagSrno?: number }) => {
    const item = items.get(text(t.itCode));
    return {
      in: {
        tagNo: text(t.tagNo),
        itCode: text(t.itCode),
        tagSrno: num(t.tagSrno),
        prCode: item?.prCode ?? '',
        tagType: item?.tagType ?? '',
      } as {
        tagNo?: string;
        itCode?: unknown;
        prCode?: string;
        tagType?: string;
        tagSrno?: number;
      },
    };
  };
  const target = wrap({ itCode });
  const rows = [...taken.filter((t) => text(t.tagNo)).map(wrap), target];
  await numberBlankTagsTx(tx, scope, rows, vbImport);
  return {
    tagNo: text(target.in.tagNo),
    tagSrno: num(target.in.tagSrno),
    prCode: text(target.in.prCode),
    tagType: text(target.in.tagType),
  };
}
