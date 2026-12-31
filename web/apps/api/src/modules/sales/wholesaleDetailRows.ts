import {
  commPassTotalIdtl,
  detailRowIsWritten,
  rollupWholesaleDetails,
  round,
  type WholesaleDetailResult,
} from '@datacare/core';

/**
 * TR_WH_SALE's hand-typed item-detail rows for a loose issue line (`MSG_IDTL`), and the fine kasar boxes, as the
 * writer needs them (WP-30). The arithmetic is `commPassTotalIdtl` in `@datacare/core`, the same function the screen
 * previews with; this module validates what arrives, resolves the item's type, rolls the rows into the line and reads
 * the stored rows back for the reopen.
 *
 * The hosted service refuses a non-numeric figure (the desktop's `Val` reads it as 0); a negative one is taken as typed. A line that names a tag and sends no rows takes its stones from the tag (`wholesaleTagStones.ts`); rows typed
 * over them (the item-detail grid opens on a tagged row too, TR_WH_SALE.cs:7109-7277, :11264-11286) roll into the line as a
 * loose line's do.
 * Rows copied from a source document (`detailsCopied`: the Approval or quotation import, or the reopen) travel with
 * any line, tagged or loose, and are written as they came (B144).
 */
type Row = Record<string, unknown>;

export class WholesaleDetailValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WholesaleSaleValidationError';
  }
}

/** A detail row after validation and the desktop arithmetic, in the shape SL_IDTL stores. */
export interface ComputedDetail extends WholesaleDetailResult {
  itCode: string;
  dmCode: string;
  dmName: string;
  dmColor: string;
  dmSize: string;
  dmOrigin: string;
  dmRemark: string;
  dmSfNo: string;
  krLessPrc: number;
}

const TEXT_LIMITS = {
  itCode: 5,
  dmCode: 8,
  dmName: 50,
  dmColor: 15,
  dmSize: 20,
  dmOrigin: 20,
  dmRemark: 20,
  dmSfNo: 20,
} as const;
const NUMERIC = [
  'pcs',
  'pcsWt',
  'conWt',
  'krLessPrc',
  'grossWt',
  'tagWt',
  'conPct',
  'krConPct',
  'rate',
  'itAmt',
  'discPct',
  'discAmt',
  'lbrRate',
  'lbrAmt',
  'netAmt',
] as const;

const isTagged = (tagNo: unknown): boolean => {
  const t = String(tagNo ?? '').trim();
  return t !== '' && t.toUpperCase() !== 'N';
};

function validateDetail(raw: unknown, line: number, index: number): Row {
  const where = `line ${line} detail row ${index + 1}`;
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw))
    throw new WholesaleDetailValidationError(`${where} must be an object`);
  const source = raw as Row;
  const out: Row = {};
  for (const field of NUMERIC) {
    const value = source[field];
    const parsed = value == null || value === '' ? 0 : Number(value);
    if (!Number.isFinite(parsed))
      throw new WholesaleDetailValidationError(`${where}: ${field} is not a number`);
    out[field] = parsed;
  }
  for (const [field, limit] of Object.entries(TEXT_LIMITS)) {
    const text = String(source[field] ?? '').trim();
    if (text.length > limit)
      throw new WholesaleDetailValidationError(
        `${where}: ${field} is longer than ${limit} characters`,
      );
    out[field] = text;
  }
  out.rateType = String(source.rateType ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  out.itType = String(source.itType ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  return out;
}

/**
 * A detail row copied from a source document (`detailsCopied`): the Approval import's APR_IDTL rows
 * (TR_WH_SALE.cs:16904-17055), the quotation import's SL_IDTL rows (:17832-17875) or the voucher's own SL_IDTL rows on
 * reopen (DISPLAY_DATA). The desktop puts them into `DtIdtl` as stored and the save writes them back as they are
 * (:13175-13250), with no CommPassTotal_Idtl: nothing is recomputed. The desktop never writes KR_CON_WT, so it is 0.
 */
function copiedDetail(v: Row): ComputedDetail {
  const num = (field: string): number => v[field] as number;
  return {
    pcs: num('pcs'),
    pcsWt: num('pcsWt'),
    weight: num('grossWt'),
    tagWt: num('tagWt'),
    conPct: num('conPct'),
    conWt: num('conWt'),
    krConPct: num('krConPct'),
    krConWt: 0,
    rateType: v.rateType as string,
    rate: num('rate'),
    itAmt: num('itAmt'),
    discPct: num('discPct'),
    discAmt: num('discAmt'),
    lbrRate: num('lbrRate'),
    lbrAmt: num('lbrAmt'),
    netAmt: num('netAmt'),
    itType: v.itType as string,
    itCode: v.itCode as string,
    dmCode: v.dmCode as string,
    dmName: v.dmName as string,
    dmColor: v.dmColor as string,
    dmSize: v.dmSize as string,
    dmOrigin: v.dmOrigin as string,
    dmRemark: v.dmRemark as string,
    dmSfNo: v.dmSfNo as string,
    krLessPrc: num('krLessPrc'),
  };
}

/**
 * Each line's SR_NO, grid column 0 (TR_WH_SALE.cs:13058; receive :13254; WHS-140). A row removed on the form stays as an
 * empty numbered row (:10240-10256) and is left out of the save, so the rows below keep their numbers: the form sends them
 * as `srNo`. Without them, or on another form, a line's number is its place.
 */
export function lineRowNos(lines: any[], carried = true): number[] {
  if (!carried || lines.every((line) => line?.srNo == null)) return lines.map((_, i) => i + 1);
  let last = 0;
  return lines.map((line, i) => {
    const value = Number(line?.srNo);
    if (!Number.isSafeInteger(value) || value <= last || value > 9999)
      throw new WholesaleDetailValidationError(`line ${i + 1}: srNo must rise from row to row`);
    return (last = value);
  });
}

/**
 * Each issued line's `OLD_SRNO`, grid column 62 (TR_WH_SALE.cs:13079 writes it; SL_IDTL hangs off it, :13199-13205,
 * and Dm_Wh_Tour_Sale_Detl joins on it, Ac_Stock.cs:859). A line that brings its own keeps it: the Approval import
 * copies `APR_DETL.OLD_SRNO` (:16702), the quotation import and the reopen the stored `OLD_SRNO` (:17709, :12448).
 * A new row takes its row number in Add mode and the row above's + 1 in Edit mode (CommPassAdd :8363-8370). Where that
 * number is already a kept line's (an import with a gap, then a new row), the desktop gives two rows one number and
 * the save hangs both rows' detail rows on the last; the web takes the next free number instead
 * (desktop-adaptations.md, "Wh Sales line serial after an import"). Two lines naming one number are refused.
 */
export function lineOldSrNos(
  lines: any[],
  editing: boolean,
  carried = true,
  rowNos: readonly number[] = lines.map((_, i) => i + 1),
): number[] {
  // Col 62 travels with a line on the TR_WH_SALE form (Wh Sales, Wh Quotation, Rate Cut: MDI_FORM.cs:8113-8116, :8242,
  // B146); elsewhere (Tour Sales, the bullion sale) it is the row number.
  if (!carried) return lines.map((_, i) => i + 1);
  const given = lines.map((line) => {
    const value = Number(line?.oldSrNo);
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  });
  const used = new Set<number>();
  for (const [i, value] of given.entries()) {
    if (!value) continue;
    if (used.has(value))
      throw new WholesaleDetailValidationError(`line ${i + 1}: oldSrNo ${value} is another line's`);
    used.add(value);
  }
  const out: number[] = [];
  for (const [i, value] of given.entries()) {
    if (value) {
      out.push(value);
      continue;
    }
    let next = editing ? (out[i - 1] ?? 0) + 1 : rowNos[i]!;
    if (used.has(next)) next = Math.max(...used) + 1;
    used.add(next);
    out.push(next);
  }
  return out;
}

/** The request fields a Wh Sales line carries for B144 (RateCutLine extends them). */
export interface CopiedLineFields {
  /**
   * `details` are the line's own rows copied from its source (the Approval import's APR_IDTL, the quotation's or the
   * stored voucher's SL_IDTL), written as they came on a tagged or loose line (`copiedDetail`).
   */
  detailsCopied?: boolean;
  /**
   * G357: the line came copied (the reopen, the Approval or quotation import) and the operator then edited its stones, so
   * its rows are typed again (`detailsCopied` false) and the Enter walk ran only from OthWt (col 16) on
   * (wholesaleHiddenCells.ts `STONE_RETURN_COL`): the hidden cells before it keep their values.
   */
  stonesEdited?: boolean;
  /** Grid col 62, stored as OLD_SRNO: kept from the line's source or the reopen (`lineOldSrNos`). */
  oldSrNo?: number;
  /** Grid col 0, stored as SR_NO: the row's number while a removed row above it stays empty (`lineRowNos`). */
  srNo?: number;
  /**
   * B146: cols 11 BagWt, 33 Lbr%, 50 KrTouch, 51 KrWst% and 52 KrFine as the Approval import (TR_WH_SALE.cs:16757,
   * :16836, :16868-16876) or the reopen (:12467, :12515-12520) filled them; saved as BAG_WT, LBR_PRC, KR_TOUCH,
   * KR_WEST_PRC and KR_FINE (:13095, :13111, :13129-13131). No grid arithmetic sets them. Omitted, the columns keep the
   * web's earlier values (BAG_WT and LBR_PRC 0, KR_FINE the KrNwt rule `krNet`).
   */
  bagWt?: number;
  lbrPrc?: number;
  krTouch?: number;
  krWestPct?: number;
  krFine?: number;
  /** Col 22 FixWst%, saved as FIX_WEST_PRC (:13081): used in place of West% in the fine (core `wholesaleIssueLine`). */
  fixWestPct?: number;
  /** Cols 7 Style and 8 Color, saved as ITM_STYLE and ITM_COLOR (:13067-13068). A tag brings its own (:10624). */
  itemStyle?: string;
  itemColor?: string;
  /** The tag's other hallmark ids and weights and its picture id (:10719-10726), saved at :13119-13126. */
  hallmarkId2?: string;
  hallmarkId3?: string;
  hallmarkId4?: string;
  hallmarkId2Wt?: number;
  hallmarkId3Wt?: number;
  hallmarkId4Wt?: number;
  designImgId?: string;
}

/**
 * A reopened line's stored rows, col 62 and col 47: SL_IDTL hangs off OLD_SRNO, and DISPLAY_DATA puts KR_NET_WT back
 * into col 47 (TR_WH_SALE.cs:12448, :12514), which the save writes back as it is (:13128).
 */
export function storedLineDetails(stored: Map<number, Row[]>, line: Row) {
  const old = Number(line.OLD_SRNO ?? 0) || 0;
  const details = stored.get(old || Number(line.SR_NO ?? 0)) ?? [];
  return { details, oldSrNo: old, krNetWt: Number(line.KR_NET_WT ?? 0) || 0 };
}

export interface WholesaleDetailPlan {
  /** The issue line with the rows rolled into it (cols 16, 17, 28, 37), or the line itself when it has none. */
  patch: (line: any, index: number) => any;
  /** Computed rows by the line's position (index + 1); SL_IDTL takes the line's OLD_SRNO (`lineOldSrNos`). */
  rows: Map<number, ComputedDetail[]>;
}

/** Validate every line's `details`, run the desktop arithmetic and prepare the roll-up. */
export async function planWholesaleDetails(
  tx: any,
  tenantId: string,
  coCode: string,
  lines: any[],
): Promise<WholesaleDetailPlan> {
  const rows = new Map<number, ComputedDetail[]>();
  const types = new Map<string, string>();
  const typeOf = async (itCode: string): Promise<string> => {
    if (!itCode) return '';
    if (!types.has(itCode)) {
      const found: Array<{ t: string | null }> = await tx.$queryRawUnsafe(
        `SELECT "IT_TYPE" AS t FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 LIMIT 1`,
        tenantId,
        coCode,
        itCode,
      );
      types.set(
        itCode,
        String(found[0]?.t ?? '')
          .trim()
          .toUpperCase(),
      );
    }
    return types.get(itCode)!;
  };
  const rollups = new Map<number, ReturnType<typeof rollupWholesaleDetails>>();
  for (const [i, line] of lines.entries()) {
    if (line?.details === undefined) continue;
    if (!Array.isArray(line.details))
      throw new WholesaleDetailValidationError(`line ${i + 1}: details must be an array`);
    const copied = line.detailsCopied === true;
    if (line.details.length && isTagged(line.tagNo) && !copied && line.grossWt == null)
      throw new WholesaleDetailValidationError(
        `line ${i + 1} names tag ${String(line.tagNo).trim()}: send its gross weight with its typed detail rows`,
      );
    const computed: ComputedDetail[] = [];
    for (const [k, raw] of line.details.entries()) {
      const v = validateDetail(raw, i + 1, k);
      if (copied) {
        computed.push(copiedDetail(v));
        continue;
      }
      const result = commPassTotalIdtl({
        pcs: v.pcs as number,
        pcsWt: v.pcsWt as number,
        weight: v.grossWt as number,
        tagWt: v.tagWt as number,
        conPct: v.conPct as number,
        krConPct: v.krConPct as number,
        rateType: v.rateType as string,
        rate: v.rate as number,
        itAmt: v.itAmt as number,
        discPct: v.discPct as number,
        discAmt: v.discAmt as number,
        lbrRate: v.lbrRate as number,
        lbrAmt: v.lbrAmt as number,
        netAmt: v.netAmt as number,
        itType: (v.itType as string) || (await typeOf(v.itCode as string)),
      });
      computed.push({
        ...result,
        itCode: v.itCode as string,
        dmCode: v.dmCode as string,
        dmName: v.dmName as string,
        dmColor: v.dmColor as string,
        dmSize: v.dmSize as string,
        dmOrigin: v.dmOrigin as string,
        dmRemark: v.dmRemark as string,
        dmSfNo: v.dmSfNo as string,
        krLessPrc: v.krLessPrc as number,
      });
    }
    rows.set(i + 1, computed);
    // Copied rows came with the line's own figures, already rolled up where they were typed: the import and the
    // reopen fill the grid cells from the source line and never run CommPassTotal_Idtl (:16943-17055, :17838-17875).
    if (!copied)
      rollups.set(i + 1, rollupWholesaleDetails(computed, Number(line.grossWt ?? 0) || 0));
  }
  return {
    rows,
    patch: (line, index) => {
      const up = rollups.get(index + 1);
      if (!up) return line;
      const out = { ...line };
      if (up.othWt != null) {
        out.othWt = up.othWt;
        out.netWt = up.netWt;
      }
      if (up.krNwt != null) out.krNetWt = up.krNwt;
      if (up.othAmt != null) out.othAmt = up.othAmt;
      if (up.silverFine != null) out.silverFine = up.silverFine;
      return out;
    },
  };
}

/** The SL_IDTL rows of one loose line, in the order the desktop writes them (ISR_NO from 1, empty rows skipped). */
export function writtenDetails(rows: ComputedDetail[]): ComputedDetail[] {
  return rows.filter((row) => detailRowIsWritten(row));
}

/**
 * An edit that sends no `details` for a line whose stored rows exist would drop them silently: the line is matched
 * by its serial, and the serial of a line can move when another is removed. Refuse it; `[]` removes the rows.
 */
export async function assertDetailsSent(
  tx: any,
  key: {
    tenantId: string;
    CO_CODE: string;
    LC_CODE: string;
    CO_YEAR: string;
    CO_BOOK: string;
    VCH_NO: string;
  },
  lines: any[],
  rights?: { canDeleteRows?: boolean; receivedLines?: unknown[] },
): Promise<void> {
  if (rights?.canDeleteRows === false) {
    await assertNoLineDeletion(tx, key, lines.length, rights.receivedLines?.length ?? 0);
    await assertNoDetailDeletion(tx, key, lines);
  }
  const stored: Array<{ sr: number }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT "SR_NO"::int AS sr FROM "SL_IDTL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        AND coalesce("TAG_NO",'') IN ('','N')`,
    key.tenantId,
    key.CO_CODE,
    key.LC_CODE,
    key.CO_YEAR,
    key.CO_BOOK,
    key.VCH_NO,
  );
  const serials = lineOldSrNos(lines, true);
  for (const { sr } of stored) {
    const line = lines[serials.indexOf(sr)];
    if (line && line.details === undefined && !isTagged(line.tagNo))
      throw new WholesaleDetailValidationError(
        `line ${sr} carries item-detail rows: send its details (an empty list removes them)`,
      );
  }
}

/** Fine kasar from the request: absent means 0, either sign (TR_WH_SALE.cs:15985-16005), 3 places; a non-number is refused. */
export function kasarFine(raw: unknown, label: string): number {
  if (raw == null || raw === '') return 0;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new WholesaleDetailValidationError(`${label} is not a number`);
  return round(value, 3);
}

/** The stored rows of a voucher by line serial, as the reopen returns them and as the print draws them. */
export async function readStoredDetails(
  tx: any,
  key: {
    tenantId: string;
    CO_CODE: string;
    LC_CODE: string;
    CO_YEAR: string;
    CO_BOOK: string;
    VCH_NO: string;
  },
): Promise<Map<number, Row[]>> {
  const found: Row[] = await tx.$queryRawUnsafe(
    `SELECT A.*, B."IT_NAME" AS item_name FROM "SL_IDTL" A
       LEFT JOIN "ITEM_MAST" B ON B.tenant_id=A.tenant_id AND B."CO_CODE"=A."CO_CODE" AND B."IT_CODE"=A."IT_CODE"
      WHERE A.tenant_id=$1 AND A."CO_CODE"=$2 AND A."LC_CODE"=$3 AND A."CO_YEAR"=$4 AND A."CO_BOOK"=$5 AND A."VCH_NO"=$6
      ORDER BY A."SR_NO", A."ISR_NO", A.row_id`,
    key.tenantId,
    key.CO_CODE,
    key.LC_CODE,
    key.CO_YEAR,
    key.CO_BOOK,
    key.VCH_NO,
  );
  const t = (v: unknown): string => String(v ?? '').trim();
  const n = (v: unknown): number => Number(v ?? 0) || 0;
  const bySerial = new Map<number, Row[]>();
  for (const r of found) {
    const serial = n(r.SR_NO);
    const list = bySerial.get(serial) ?? [];
    list.push({
      isrNo: n(r.ISR_NO),
      itCode: t(r.IT_CODE),
      itemName: t(r.item_name),
      dmCode: t(r.DM_CODE),
      dmName: t(r.DM_NAME),
      dmColor: t(r.DM_COLOR),
      dmSize: t(r.DM_SIZE),
      dmOrigin: t(r.DM_ORIGIN),
      dmRemark: t(r.DM_REMARK),
      dmSfNo: t(r.DM_SFNO),
      pcs: n(r.IT_PCS),
      pcsWt: n(r.IT_PCS_WT),
      krLessPrc: n(r.KR_LESS_PRC),
      grossWt: n(r.IT_GWT),
      tagWt: n(r.KR_WT),
      conPct: n(r.IT_CON_PRC),
      conWt: n(r.IT_CON_WT),
      krConPct: n(r.KR_CON_PRC),
      rateType: t(r.IT_RATE_TYPE),
      rate: n(r.IT_RATE),
      itAmt: n(r.IT_AMT),
      discPct: n(r.IT_DISC_PRC),
      discAmt: n(r.IT_DISC_AMT),
      lbrRate: n(r.IT_LBR_RATE),
      lbrAmt: n(r.IT_LBR_AMT),
      netAmt: n(r.IT_NET_AMT),
      itType: t(r.IT_TYPE),
      tagNo: t(r.TAG_NO),
    });
    bySerial.set(serial, list);
  }
  return bySerial;
}

/** TR_WH_SALE.cs:7326: checked inside the edit transaction, before reversal, independently of the client. */
export async function assertNoDetailDeletion(
  tx: any,
  key: {
    tenantId: string;
    CO_CODE: string;
    LC_CODE: string;
    CO_YEAR: string;
    CO_BOOK: string;
    VCH_NO: string;
  },
  lines: any[],
): Promise<void> {
  const stored: Array<{ sr: number; count: number; tagged: boolean }> = await tx.$queryRawUnsafe(
    `SELECT "SR_NO"::int AS sr, count(*)::int AS count, bool_or(coalesce("TAG_NO",'') NOT IN ('','N')) AS tagged
       FROM "SL_IDTL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
      GROUP BY "SR_NO"`,
    key.tenantId,
    key.CO_CODE,
    key.LC_CODE,
    key.CO_YEAR,
    key.CO_BOOK,
    key.VCH_NO,
  );
  const plan = await planWholesaleDetails(tx, key.tenantId, key.CO_CODE, lines);
  // Stored rows hang off the line's OLD_SRNO; the plan keys them by the line's position.
  const serials = lineOldSrNos(lines, true);
  const sent = (sr: number) => plan.rows.get(serials.indexOf(sr) + 1);
  // A tagged line that sends no rows keeps its tag's stones; one that sends rows may not send fewer.
  if (
    stored.some((row) => {
      const rows = sent(row.sr);
      return rows ? writtenDetails(rows).length < row.count : !row.tagged;
    })
  )
    throw new WholesaleDetailValidationError('You Have No Rights.....');
}

/**
 * TR_WH_SALE.cs:10224 (issue grid) and :6389 (receive grid): without the delete right an edit may not drop a whole
 * line either. Checked inside the edit transaction, before reversal.
 */
async function assertNoLineDeletion(
  tx: any,
  key: Parameters<typeof assertNoDetailDeletion>[1],
  issued: number,
  received: number,
): Promise<void> {
  for (const [table, sent] of [
    ['RATE_CUT_ISU', issued],
    ['RATE_CUT_REC', received],
  ] as const) {
    const [row] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int AS count FROM "${table}"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      key.tenantId,
      key.CO_CODE,
      key.LC_CODE,
      key.CO_YEAR,
      key.CO_BOOK,
      key.VCH_NO,
    );
    if (sent < Number(row?.count ?? 0))
      throw new WholesaleDetailValidationError('You Have No Rights.....');
  }
}
