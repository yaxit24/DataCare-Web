import { round } from '@datacare/core';
import { insertRowTx } from '../posting/posting.js';
import { withTxBudget } from '../shared/txBudget.js';
import { businessNow } from '../shared/businessClock.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { writeBarTagSerialsTx } from './srnoMastTags.js';
import { nextFreeSerialTx, tagNoHead } from './tagOpeningNumbers.js';

/**
 * Tag Opening / Only Tag Entry: the pieces of TR_TAG_OPBL around the tag rows that are not the stock write itself
 * (WP-M2): the sales-order link, the employee box, and the guarded removal of a tag row.
 */

/** TR_TAG_OPBL.cs:10760-10766 (BtnSave_Click): EMP_CODE_MANDATORY = 'Y' and the employee box is blank. */
export const TAG_OPENING_EMPLOYEE_REQUIRED = 'Please Select Employee Code and Try......';

/** TR_TAG_OPBL.cs:7675-7682 (Ctrl+D on a grid row): the tag was already issued by another voucher. */
export const tagRowSoldMessage = (coBook: string, vchNo: string): string =>
  `You Cant Delete This Tag Because Tag Use in Book = ${coBook} And VchNo = ${vchNo} Transection....`;

/**
 * TR_TAG_OPBL.cs:8196 (NextDm; :8305 in the main source): picking a manufacturing line (MFG_NO, MFG_SRNO) that another
 * grid row already holds answers "Duplicate Entry" and clears the row. The web has no per-cell pick, so a save with the
 * same non-blank MFG_NO and MFG_SRNO on two rows is refused with the same text. ("Duplicate Design No",
 * :8663/:8672, is the single-client branch SSRegSrNo = HM594NEKU, not the Lite build.)
 */
export const TAG_OPENING_DUPLICATE_ENTRY = 'Duplicate Entry';
export function assertMfgLinksUnique(
  lines: ReadonlyArray<{ mfgNo?: unknown; mfgSrno?: unknown }>,
  fail: (message: string) => Error,
): void {
  const seen = new Set<string>();
  for (const line of lines) {
    const no = text(line.mfgNo);
    if (!no) continue;
    const key = `${no}|${Number(line.mfgSrno ?? 0) || 0}`;
    if (seen.has(key)) throw fail(TAG_OPENING_DUPLICATE_ENTRY);
    seen.add(key);
  }
}

const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value));
const text = (value: unknown): string => String(value ?? '').trim();

type CompleteScope = VoucherScope & { coYear: string; coBook: string };

/**
 * TR_TAG_OPBL.cs:11303, :11312 (save) and :11404, :11413 (delete): the order lines a tag row points at through
 * BAR_DETL.ORD_YRCD / ORD_DBCD / ORD_NO / ORD_SRNO get TAG_GEN = 'Y' once the tags are saved and 'N' again when the
 * voucher is deleted. The join is the desktop's (company, location, order year/book/number, OLD_SRNO).
 */
export async function setOrderTagGenTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  flag: 'Y' | 'N',
): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_GEN"=$1
       FROM "BAR_DETL" b
      WHERE o.tenant_id=b.tenant_id AND o."CO_CODE"=b."CO_CODE" AND o."LC_CODE"=b."LC_CODE"
        AND o."CO_YEAR"=b."ORD_YRCD" AND o."CO_BOOK"=b."ORD_DBCD" AND o."VCH_NO"=b."ORD_NO"
        AND o."OLD_SRNO"=b."ORD_SRNO"
        AND b.tenant_id=$2 AND b."CO_CODE"=$3 AND b."LC_CODE"=$4 AND b."CO_YEAR"=$5
        AND b."CO_BOOK"=$6 AND b."VCH_NO"=$7`,
    flag,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
}

/**
 * What the save does once the tag rows are written: each saved tag's SRNO_MAST row, deleted by TAG_SRNO + TAG_NO and
 * inserted (B235, NextDm TR_TAG_OPBL.cs:10941-10953), then the order lines the tags answer marked generated
 * (SL_ORD_DETL.TAG_GEN = 'Y', TR_TAG_OPBL.cs:11312).
 */
export async function afterTagOpeningSaveTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  details: Array<Record<string, unknown>>,
): Promise<void> {
  await writeBarTagSerialsTx(tx, scope, details);
  await setOrderTagGenTx(tx, scope, voucherNo, 'Y');
}

/**
 * The employee box (tEmpCode, TR_TAG_OPBL.cs:10760, :12437-12465): blank is refused when the company makes the
 * employee mandatory (CO_SET.EMP_CODE_MANDATORY, DC_Main.MsEmpCodeMendetry); a typed code must be a company employee
 * (the box is filled from the EMP_MAST help, which opens for an unknown code; the save does not look the code up).
 * Returns the code BAR_DATA.EMP_CODE stores.
 */
export async function tagOpeningEmployeeTx(
  tx: any,
  scope: VoucherScope,
  raw: unknown,
  fail: (message: string) => Error,
): Promise<string> {
  const code = text(raw).slice(0, 3);
  const settings: Array<{ mandatory: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_CODE_MANDATORY" mandatory FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  if (!code) {
    if (text(settings[0]?.mandatory).toUpperCase() === 'Y')
      throw fail(TAG_OPENING_EMPLOYEE_REQUIRED);
    return '';
  }
  return code;
}

/**
 * The header's employee and narration (TR_TAG_OPBL.cs:10893-10894: BAR_DATA.EMP_CODE = tEmpCode, VCH_DESC = tVchDesc).
 */
export async function tagOpeningHeaderTx(
  tx: any,
  scope: VoucherScope,
  input: { empCode?: string; vchDesc?: string },
  fail: (message: string) => Error,
): Promise<{ empCode: string; vchDesc: string }> {
  return {
    empCode: await tagOpeningEmployeeTx(tx, scope, input.empCode, fail),
    vchDesc: text(input.vchDesc),
  };
}

/**
 * TR_TAG_OPBL.cs:7703 (Ctrl+D on a grid row): removing a tag row writes one DELETE_DATA row for it at once, with the
 * desktop's own column mapping (AC_CODE = karigar, AC_NAME = tag, VCH_VAL_DR/CR = gross/net, FINE_TYPE = item type,
 * VCH_FINE_DR/CR = labour/other amount). The web writes it with the save that removes the row, in the same
 * transaction (desktop-adaptations.md): the desktop writes it before the voucher is saved.
 */
export async function auditRemovedTagRowsTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  keep: ReadonlySet<string>,
  book: { vchType: string; bookName: string },
  deleteUser: string,
): Promise<number> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "OLD_SRNO","SR_NO","VCH_DATE","VCH_TIME","KR_NAME","TAG_NO","ITM_GWT","ITM_NWT","IT_TYPE","LBR_AMT",
            "OTH_AMT","HD_VCH_NO","MAIN_USER","IT_CODE"
       FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const removed = rows.filter((row) => !keep.has(text(row.TAG_NO)));
  const deletedAt = businessNow();
  for (const row of removed) {
    await insertRowTx(tx, 'DELETE_DATA', scope.tenantId, {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      CO_YEAR: scope.coYear,
      CO_BOOK: scope.coBook,
      VCH_NO: voucherNo,
      SR_NO: n(row.OLD_SRNO ?? row.SR_NO),
      VCH_DATE: row.VCH_DATE,
      DELETE_DATE: deletedAt,
      VCH_TYPE: book.vchType,
      VCH_TIME: row.VCH_TIME,
      DELETE_TIME: deletedAt,
      BOOK_NAME: book.bookName,
      AC_CODE: text(row.KR_NAME),
      AC_NAME: text(row.TAG_NO),
      VCH_VAL_DR: n(row.ITM_GWT),
      VCH_VAL_CR: n(row.ITM_NWT),
      FINE_TYPE: text(row.IT_TYPE),
      VCH_FINE_DR: n(row.LBR_AMT),
      VCH_FINE_CR: n(row.OTH_AMT),
      HD_VCH_NO: text(row.HD_VCH_NO),
      MAIN_USER: text(row.MAIN_USER),
      DELETE_USER: deleteUser || 'system',
      VCH_DESC: `ItCode/${text(row.IT_CODE)} TagNo/${text(row.TAG_NO)}`.slice(0, 150),
    });
  }
  return removed.length;
}

export interface TagOpeningItemView {
  itCode: string;
  itName: string;
  pcs: number;
  grossWt: number;
  netWt: number;
  /** The item master's proposals for a new grid row (TR_TAG_OPBL.cs:8183-8236): IT_LBR_RATE, LBR_PRC, IT_TOUCH, IT_WEST.
   *  B250: LBR_PRC is proposed only while the grid shows its Lbr% column (`If mSG.ColWidth(30) <> 0`, NextDm
   *  TR_TAG_OPBL.cs:8089-8101); COL_MAST TAG_DETL 'Lbr%' YES_NO 'N' gives the column width 0 (:5293-5306), so the
   *  proposal is 0 and the saved tag keeps LBR_PRC 0 (:9207 writes the cell). */
  lbrRate: number;
  lbrPct: number;
  /** IT_TOUCH and IT_WEST, 0 while the grid hides the Touch or West% column (TOP-023, see `tagOpeningStockItem`). */
  touch: number;
  westPct: number;
  /** ITEM_MAST RATE_TYPE, PR_CODE and TAG_TYPE (grid columns 63, 66, 65) and IT_BAG_WT (:8058-8065). */
  rateType: string;
  prCode: string;
  tagType: string;
  bagWt: number;
  /** What the item's next tag number starts with, and the serial it takes when the grid has none yet (TOP-026). */
  tagHead: string;
  nextSerial: number;
}

/**
 * The stock item beside the Only Tag Entry header (TR_TAG_OPBL.cs:12384-12432): its name and its balance in the
 * company, location and year up to the voucher date, `+` rows minus `-` rows of MAIN_STOCK (pcs, gross, net).
 * An unknown code answers null (the desktop opens the item help instead). The grid's item cell reads the same view for
 * the master's labour rate, labour %, touch and wastage, which fill the row's blank cells (TR_TAG_OPBL.cs:8183-8236);
 * the labour % only when the company's column setup shows the Lbr% column (B250, see `lbrPct`).
 *
 * TOP-023: the pick writes IT_TOUCH and IT_WEST into the grid whether their columns show or not (NextDm :8104-8127), but
 * the cursor empties a hidden cell it passes (MSG_EnterCell, :5567-5590), so with Touch and West% hidden (the
 * installer's setup) the fine is worked out without them and is the net weight (:6550-6557). The proposal is therefore 0
 * for a hidden column.
 */
export async function tagOpeningStockItem(
  prisma: any,
  scope: VoucherScope,
  query: { itCode: string; vchDate?: string },
): Promise<TagOpeningItemView | null> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const code = text(query.itCode);
    if (!code) return null;
    const items: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "IT_NAME","IT_LBR_RATE","LBR_PRC","IT_TOUCH","IT_WEST","RATE_TYPE","PR_CODE","TAG_TYPE","IT_BAG_WT"
         FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      code,
    );
    if (!items.length) return null;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(text(query.vchDate)) ? text(query.vchDate) : null;
    const sums: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_PCS",0) ELSE -coalesce("ITM_PCS",0) END) pcs,
              sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_GWT",0) ELSE -coalesce("ITM_GWT",0) END) gwt,
              sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_NWT",0) ELSE -coalesce("ITM_NWT",0) END) nwt
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "IT_CODE"=$5 AND ($6::date IS NULL OR "VCH_DATE" <= $6::date)`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      code,
      date,
    );
    const sum = sums[0] ?? {};
    // B250: the Lbr% cell takes the item's LBR_PRC only when its column is shown (NextDm TR_TAG_OPBL.cs:8089); the
    // COL_MAST loop hides a column whose TAG_DETL row says YES_NO 'N' (:5293-5306), and a missing row leaves it shown.
    const setup: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "COL_NAME","YES_NO" FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "BOOK_NAME"='TAG_DETL'
          AND "COL_NAME" IN ('Lbr%','Touch','West%') ORDER BY row_id DESC`,
      scope.tenantId,
      scope.coCode,
    );
    const hidden = new Map(
      setup.map((row) => [text(row.COL_NAME), text(row.YES_NO).toUpperCase() === 'N']),
    );
    const proposed = (column: string, value: unknown) => (hidden.get(column) ? 0 : n(value));
    const item = { prCode: text(items[0]!.PR_CODE), tagType: text(items[0]!.TAG_TYPE) };
    return {
      itCode: code,
      itName: text(items[0]!.IT_NAME),
      pcs: n(sum.pcs),
      grossWt: round(n(sum.gwt), 3),
      netWt: round(n(sum.nwt), 3),
      lbrRate: n(items[0]!.IT_LBR_RATE),
      lbrPct: proposed('Lbr%', items[0]!.LBR_PRC),
      touch: proposed('Touch', items[0]!.IT_TOUCH),
      westPct: proposed('West%', items[0]!.IT_WEST),
      rateType: text(items[0]!.RATE_TYPE),
      ...item,
      bagWt: n(items[0]!.IT_BAG_WT),
      tagHead: tagNoHead(scope, item),
      nextSerial: await nextFreeSerialTx(tx, scope, item),
    };
  });
}

/** BtnDelete (TR_TAG_OPBL.cs:11391): one DELETE_DATA row per tag row, item type and net weight, no header row. */
export async function auditDeletedVoucherTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  rows: Array<Record<string, unknown>>,
  persisted: Record<string, unknown>,
  book: { vchType: string; bookName: string },
  deleteUser: string | undefined,
): Promise<void> {
  const deletedAt = businessNow();
  for (const row of rows) {
    await insertRowTx(tx, 'DELETE_DATA', scope.tenantId, {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      CO_YEAR: scope.coYear,
      CO_BOOK: scope.coBook,
      VCH_NO: voucherNo,
      SR_NO: n(row.SR_NO),
      VCH_DATE: row.VCH_DATE,
      DELETE_DATE: deletedAt,
      VCH_TYPE: book.vchType,
      VCH_TIME: row.VCH_TIME ?? persisted.VCH_TIME,
      DELETE_TIME: deletedAt,
      BOOK_NAME: book.bookName,
      AC_CODE: text(row.AC_CODE),
      AC_NAME: '',
      VCH_VAL_DR: 0,
      VCH_VAL_CR: 0,
      FINE_TYPE: text(row.IT_TYPE),
      VCH_FINE_DR: 0,
      VCH_FINE_CR: n(row.ITM_NWT),
      HD_VCH_NO: text(row.HD_VCH_NO) || text(persisted.HD_VCH_NO),
      MAIN_USER: text(row.MAIN_USER) || text(persisted.MAIN_USER),
      DELETE_USER: text(deleteUser) || 'system',
      VCH_DESC: `ItCode/${text(row.IT_CODE)} TagNo/${text(row.TAG_NO)}`.slice(0, 150),
    });
  }
}

/**
 * U21: the item help of the tag grid and the stock item box, narrowed by the Item Type combo (cboItType,
 * TR_TAG_OPBL.cs:10137-10146): Gold and Silver add `IT_TYPE = 'G' | 'S'`, All adds nothing (:8102, :12384).
 *
 * `help` is the desktop's help dialog (MS_HELP) over the whole query, which lists every item of the type by name with
 * its group: ItemNameL, ItCodeL, GroupL (A.IT_NAME, A.IT_CODE, B.GR_NAME LEFT JOIN GROUP_MAST, ORDER BY A.IT_NAME,
 * :8101-8118, the same help the voucher grids use, TR_PURC.cs:10463-10471). The type-ahead stays a short list by code.
 */
export async function tagOpeningItems(
  prisma: any,
  scope: VoucherScope,
  query: { q?: string; itType?: string; limit?: number; help?: boolean },
): Promise<
  Array<{ code: string; name: string; IT_TYPE: string; RATE_TYPE: string; group: string }>
> {
  const itType = ['G', 'S'].includes(text(query.itType).toUpperCase())
    ? text(query.itType).toUpperCase()
    : null;
  const help = query.help === true;
  const term = `%${text(query.q)}%`;
  const limit = help ? 100000 : Math.min(Math.max(Number(query.limit) || 20, 1), 50);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT i."IT_CODE",i."IT_NAME",i."IT_TYPE",i."RATE_TYPE",
              (SELECT g."GR_NAME" FROM "GROUP_MAST" g
                WHERE g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
                ORDER BY g.row_id LIMIT 1) AS "GR_NAME"
         FROM "ITEM_MAST" i
        WHERE i.tenant_id=$1 AND i."CO_CODE"=$2
          AND ($3::boolean OR i."IT_CODE"::text ILIKE $4 OR i."IT_NAME"::text ILIKE $4)
          AND ($5::text IS NULL OR i."IT_TYPE"=$5)
        ORDER BY CASE WHEN $3::boolean THEN i."IT_NAME" ELSE i."IT_CODE" END, i."IT_CODE" LIMIT $6`,
      scope.tenantId,
      scope.coCode,
      help,
      term,
      itType,
      limit,
    );
    return rows.map((row) => ({
      code: text(row.IT_CODE),
      name: text(row.IT_NAME),
      IT_TYPE: text(row.IT_TYPE),
      RATE_TYPE: text(row.RATE_TYPE),
      group: text(row.GR_NAME),
    }));
  });
}

/** TR_TAG_OPBL.cs:10833 (BtnSave_Click, a new voucher whose number another voucher took). */
export const tagVoucherNoChanged = (next: string): string =>
  `Current Voucher No has been changd New Voucher No is  '${next}'`;

/**
 * G35: a new voucher saves under the number in the Vch No box (tVchNo, TR_TAG_OPBL.cs:10887). The box is checked first
 * (fewer than 2 characters: "Please Change VchNo its Not Valid......", :10748-10753, the shared save guard). A number
 * another voucher of the book already has is replaced by the next one with the desktop's message (:10823-10835). A blank
 * box takes the next number, as the desktop's box always shows it (:10352-10357). Only digits name a voucher on the web
 * (numbering.ts); any other text takes the next number (desktop-adaptations.md).
 */
export async function typedTagVoucherNoTx(
  tx: any,
  scope: CompleteScope,
  typed: unknown,
  allocated: string,
): Promise<{ voucherNo: string; notice?: string }> {
  const raw = text(typed);
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 99999) return { voucherNo: allocated };
  const voucherNo = raw.padStart(5, '0');
  if (voucherNo === allocated) return { voucherNo };
  const used: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
       AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  return used.length
    ? { voucherNo: allocated, notice: tagVoucherNoChanged(allocated) }
    : { voucherNo };
}

/**
 * B18: Ctrl+D on a saved tag row (TR_TAG_OPBL.cs:7675-7682) first looks for another voucher that issued the tag
 * (MAIN_STOCK, company, location, TAG_NO, VCH_SRNO, ITM_SIGN '-'); the screen asks this before it removes the row.
 */
export async function tagRowUse(
  prisma: any,
  scope: VoucherScope,
  query: { tagNo: string; vchSrno: number },
): Promise<{ used: false } | { used: true; message: string }> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "CO_BOOK","VCH_NO" FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
         AND "TAG_NO"=$4 AND coalesce("VCH_SRNO",0)=$5::numeric AND "ITM_SIGN"='-' ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(query.tagNo),
      n(query.vchSrno),
    );
    if (!rows.length) return { used: false };
    return {
      used: true,
      message: tagRowSoldMessage(text(rows[0]!.CO_BOOK), text(rows[0]!.VCH_NO)),
    };
  });
}
