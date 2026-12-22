import { roundHalfEven, vbVal } from '@datacare/core';
import { businessToday } from '../shared/businessClock.js';
import { insertRowTx } from '../posting/posting.js';
import { withTxBudget } from '../shared/txBudget.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import { tagQrSvg } from '../integrations/barcode.js';
import {
  TAG_PRINT_STAGING_COLUMNS,
  renderTagLabels,
  subTagPrintLine,
  hasLabelLayout,
  tagLabelFile,
  type PrintableTag,
} from './tagPrint.js';
import { TAG_LABEL_LAYOUTS } from './tagLabelLayouts.js';
import { TEST_TAG, type LabelPrinterOptions } from './tagLabelSheet.js';

/**
 * Tag Print (desktop UT_TAG_PRINT, menu Other → Tag Print; MDI_FORM.cs:8596-8605 opens the form directly).
 *
 * - Load (UT_TAG_PRINT.cs:4735-5013): the user's rights row, the label files of PRINT_MAST (PRINT_TYPE 'QR' when
 *   QR_CODE_GEN is on, else 'TAG') with the one marked PRINT_SET_A 'Y' selected, and the item types (Gold first when
 *   CO_MAST.METAL_TYPE is G, else Silver).
 * - The grid is filled from a voucher (tBookCode, tVchNo: the voucher's BAR_DETL rows by SR_NO; a book of the
 *   Tag Cancel family reads BAR_CAN_DETL joined to BAR_DETL, :5284-5403) or from the stock (tGrCode, tPrCode and the
 *   item type: the in-stock tags of the location by item and tag, MSG_VCH_FILL :5575-5635), every row marked Y. A
 *   tag typed in the TagNo column is looked up in the location's stock, the latest instance first (:4102-4420).
 * - Print (BtnPrint_Click :5122-5226) needs the print right, clears TAG_PRINT_DATA, writes the label-skip rows
 *   (SR_NO 1..n, VCH_NO 00000, IT_CODE '00') and copies the BAR_DETL row of every Y row into it; the label file then
 *   reads TAG_PRINT_DATA.
 * - Hm Id Update (chkHmIdUpdate :5656-5666, BtnSave_Click :5073-5096) writes HM_ID..HM_ID4, their weights, LBR_PRC,
 *   ITM_MRP and LBR_RATE back to BAR_DETL for every row with a tag and an HM id or a Lbr% or Mrp, then prints.
 * - Set (BtnTagSet_Click :5636-5655) marks the chosen file PRINT_SET_A 'Y' and the others 'N'.
 *
 * Deliberate differences, recorded on the gap: a voucher of the Tag Cancel family is found by its book's table
 * (BAR_CAN_DATA) instead of the literal book code 140; the stock rule is the web's tag balance over MAIN_STOCK
 * (every year) rather than the year's rows; TAG_PRINT_DATA is cleared for the tenant only, and IMAGE_DATA is not
 * cleared (the desktop's unqualified DELETE FROM IMAGE_DATA also removes scheme member pictures); the labels print in
 * the web's HTML label sheet, one layout per Crystal label file (QrPrint10, BarPrint10, BarPrint13, GhatTagPrnt; N249/G261),
 * with the SubTagPrint lines read from BAR_IDTL by each file's link; the QR picture is generated into the sheet and
 * IMAGE_DATA is not written; Hm Id Update and Set need the edit right (the desktop checks none). The RFID writer and the
 * Print Type combo (shown for named registrations only, :4960-4980) are left out.
 */
export class TagPrintValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TagPrintValidationError';
  }
}

export interface TagPrintScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
}

/** cboItemTyp's items (Load :4990-4997); the filter is the first letter of the item type. */
export const TAG_PRINT_ITEM_TYPES: ReadonlyArray<readonly [string, string]> = [
  ['Gold', 'G'],
  ['Silver', 'S'],
  ['Diamond', 'D'],
  ['Real Stone', 'R'],
  ['Emitation', 'E'],
  ['Other', 'O'],
  ['Platinum', 'P'],
];

export const TAG_PRINT_MESSAGES = {
  NO_PRINT_RIGHTS: 'You Have No Print Rights.....',
  HM_FIRST: 'Please First Update Hmid Data and Then print',
  DUPLICATE_TAG: 'Duplicate Tag No',
  REMOVE_ROW: 'This Row Record will Removed permantley ?',
  /** BtnTagSet_Click, UT_TAG_PRINT.cs:5653. */
  DEFAULT_SET: 'Tag Print Report Default Set',
} as const;

/** One grid row (MSG columns 1-44 of MSG_CLEAR :1816-2077). */
export interface TagPrintRow {
  tagNo: string;
  itCode: string;
  itName: string;
  counter: string;
  design: string;
  size: string;
  lCode: string;
  bagWt: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  ghatWt: string;
  touch: string;
  wastage: string;
  fine: string;
  lbrPrc: string;
  lbrType: string;
  lbrRate: string;
  lbrAmt: string;
  othAmt: string;
  mrp: string;
  krCode: string;
  vchSrno: number;
  hmIds: [string, string, string, string];
  hmWts: [string, string, string, string];
}

const text = (v: unknown): string => String(v ?? '').trim();
/** Strings.Format(Val(x), "0.000") / "0.00". */
const fmt = (v: unknown, places: number): string => roundHalfEven(vbVal(v), places).toFixed(places);

function rowOf(r: any): TagPrintRow {
  return {
    tagNo: text(r.TAG_NO),
    itCode: text(r.IT_CODE),
    itName: text(r.IT_NAME),
    counter: text(r.TBL_CODE),
    design: text(r.DESIGN_NO),
    size: text(r.ITM_SIZE),
    lCode: text(r.LBR_CODE),
    bagWt: fmt(r.BAG_WT, 3),
    pcs: text(r.ITM_PCS),
    grossWt: fmt(r.ITM_GWT, 3),
    netWt: fmt(r.ITM_NWT, 3),
    ghatWt: fmt(r.ITM_GHT_WT, 3),
    touch: fmt(r.ITM_TOUCH, 2),
    wastage: fmt(r.ITM_WEST_PRC, 2),
    fine: fmt(r.ITM_FINE, 3),
    lbrPrc: fmt(r.LBR_PRC, 2),
    lbrType: text(r.LBR_TYPE),
    lbrRate: fmt(r.LBR_RATE, 2),
    lbrAmt: fmt(r.LBR_AMT, 2),
    othAmt: fmt(r.OTH_AMT, 2),
    mrp: fmt(r.ITM_MRP, 2),
    krCode: text(r.KR_NAME),
    vchSrno: Number(r.VCH_SRNO ?? 0),
    hmIds: [text(r.HM_ID), text(r.HM_ID2), text(r.HM_ID3), text(r.HM_ID4)],
    hmWts: [fmt(r.HM_ID_WT, 3), fmt(r.HM_ID2_WT, 3), fmt(r.HM_ID3_WT, 3), fmt(r.HM_ID4_WT, 3)],
  };
}

const ITEM_JOIN = `LEFT JOIN "ITEM_MAST" i ON i.tenant_id=b.tenant_id AND i."CO_CODE"=b."CO_CODE" AND i."IT_CODE"=b."IT_CODE"`;

export interface TagPrintSetup {
  files: string[];
  defaultFile: string;
  qr: boolean;
  itemTypes: string[];
  itemType: string;
  /** CO_SET_NEW.DESIGN_HELP = Y: the tag help shows the design first (:4122-4130). */
  designHelp: boolean;
  /**
   * U267: the company column setup of the grid, COL_MAST BOOK_NAME 'TAG_DETL' (DC_Main.cs:1676 reads it into RsClDetl).
   * MSG_CLEAR gives a column whose caption has a row with YES_NO = 'N' the width 0 and takes COL_NEW_NAME as its caption
   * (UT_TAG_PRINT.cs:2035-2052).
   */
  columns: Array<{ name: string; newName: string; visible: boolean }>;
}

/** Load: the label files, the default file and the default item type. */
export async function tagPrintSetup(prisma: any, scope: TagPrintScope): Promise<TagPrintSetup> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const behavior = await resolveSettingsBehaviorTx(tx, scope);
    const qr = behavior.qrCodeGeneration;
    const files: any[] = await tx.$queryRawUnsafe(
      `SELECT "PRINT_FILE","PRINT_SET_A" FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "PRINT_TYPE"=$3
        ORDER BY "PRINT_FILE", row_id`,
      scope.tenantId,
      scope.coCode,
      qr ? 'QR' : 'TAG',
    );
    const [co]: any[] = await tx.$queryRawUnsafe(
      `SELECT "METAL_TYPE" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const [help]: any[] = await tx.$queryRawUnsafe(
      `SELECT "DESIGN_HELP" FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const names = files.map((f) => text(f.PRINT_FILE)).filter(Boolean);
    // The Load loop (UT_TAG_PRINT.cs:4942-4954) has no break, so the last row marked Y wins; with none marked the box
    // stays empty.
    const marked = [...files].reverse().find((f) => text(f.PRINT_SET_A) === 'Y');
    // MS_OPNCOMP.cs:481-485: a blank METAL_TYPE is G.
    const metal = text(co?.METAL_TYPE) || 'G';
    const columnRows: any[] = await tx.$queryRawUnsafe(
      `SELECT "COL_NAME","COL_NEW_NAME","YES_NO" FROM "COL_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "BOOK_NAME"='TAG_DETL'
        ORDER BY row_id`,
      scope.tenantId,
      scope.coCode,
    );
    return {
      columns: columnRows.map((row) => ({
        name: text(row.COL_NAME),
        newName: text(row.COL_NEW_NAME),
        visible: text(row.YES_NO).toUpperCase() !== 'N',
      })),
      files: names,
      defaultFile: marked ? text(marked.PRINT_FILE) : '',
      qr,
      itemTypes: TAG_PRINT_ITEM_TYPES.map(([name]) => name),
      itemType: metal === 'G' ? 'Gold' : 'Silver',
      designHelp: text(help?.DESIGN_HELP) === 'Y',
    };
  });
}

/** BtnTagSet_Click: the chosen file becomes the default of its type. */
export async function tagPrintSetDefault(
  prisma: any,
  scope: TagPrintScope,
  fileRaw: string,
): Promise<{ defaultFile: string; message: string }> {
  const file = text(fileRaw);
  if (!file) throw new TagPrintValidationError('choose a print file first');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const behavior = await resolveSettingsBehaviorTx(tx, scope);
    const type = behavior.qrCodeGeneration ? 'QR' : 'TAG';
    const [known]: any[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "PRINT_TYPE"=$3 AND "PRINT_FILE"=$4 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      type,
      file,
    );
    if (!known) throw new TagPrintValidationError(`Unknown print file: ${file}`);
    await tx.$executeRawUnsafe(
      `UPDATE "PRINT_MAST" SET "PRINT_SET_A"=CASE WHEN "PRINT_FILE"=$4 THEN 'Y' ELSE 'N' END
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "PRINT_TYPE"=$3`,
      scope.tenantId,
      scope.coCode,
      type,
      file,
    );
    return { defaultFile: file, message: TAG_PRINT_MESSAGES.DEFAULT_SET };
  });
}

/** tBookCode_KeyDown (:5439-5482): the book of the location, and whether it is a Tag Cancel family book. */
export async function tagPrintBook(
  prisma: any,
  scope: TagPrintScope,
  codeRaw: string,
): Promise<{ code: string; name: string; cancelFamily: boolean } | null> {
  const code = text(codeRaw).toUpperCase();
  if (!code) return null;
  const [book]: any[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT "CO_BOOK","BOOK_NAME","BOOK_TBL_NAME" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      code,
    ),
  );
  if (!book) return null;
  return {
    code: text(book.CO_BOOK),
    name: text(book.BOOK_NAME),
    cancelFamily: text(book.BOOK_TBL_NAME).toUpperCase() === 'BAR_CAN_DATA',
  };
}

/** The book help (UT_TAG_PRINT.cs:5411-5425): every book of the location that ever had a tag, by name. */
export async function tagPrintBooks(
  prisma: any,
  scope: TagPrintScope,
): Promise<Array<{ name: string; code: string }>> {
  const rows: any[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT t.book, coalesce(max(k."BOOK_NAME"),'') name FROM (
          SELECT DISTINCT "CO_BOOK" book FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3) t
        LEFT JOIN "BOOK_DATA" k ON k.tenant_id=$1 AND k."CO_CODE"=$2 AND k."LC_CODE"=$3 AND k."CO_BOOK"=t.book
        WHERE coalesce(t.book,'')<>'' GROUP BY t.book ORDER BY 2, t.book`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    ),
  );
  return rows.map((r) => ({ name: text(r.name), code: text(r.book) }));
}

/** tVchNo's help (:5318-5326): the book's vouchers with their date and party. */
export async function tagPrintVouchers(
  prisma: any,
  scope: TagPrintScope,
  bookRaw: string,
): Promise<Array<{ vchNo: string; vchDate: string; party: string }>> {
  const book = await tagPrintBook(prisma, scope, bookRaw);
  if (!book) return [];
  const rows: any[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT a."VCH_NO" v, to_char(min(a."VCH_DATE"),'DD/MM/YYYY') d, coalesce(max(p."AC_NAME"),'') party
         FROM "BAR_DETL" a LEFT JOIN "AC_MAST" p ON p.tenant_id=a.tenant_id AND p."CO_CODE"=a."CO_CODE" AND p."AC_CODE"=a."AC_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
        GROUP BY a."VCH_NO" ORDER BY a."VCH_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      book.code,
    ),
  );
  return rows.map((r) => ({ vchNo: text(r.v), vchDate: text(r.d), party: text(r.party) }));
}

/**
 * tVchNo_KeyDown (:5278-5349): the voucher's tags by SR_NO, every row marked Y. Only BAR_DETL is read, so a Tag Cancel voucher
 * finds nothing and the help opens.
 */
export async function tagPrintVoucher(
  prisma: any,
  scope: TagPrintScope,
  bookRaw: string,
  vchNoRaw: string,
): Promise<TagPrintRow[]> {
  const book = await tagPrintBook(prisma, scope, bookRaw);
  const vchNo = text(vchNoRaw);
  if (!book || !vchNo) return [];
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT b.*, i."IT_NAME" FROM "BAR_DETL" b ${ITEM_JOIN}
        WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."CO_YEAR"=$4 AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6
        ORDER BY b."SR_NO", b.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      book.code,
      vchNo,
    );
    return rows.filter((r) => text(r.TAG_NO)).map(rowOf);
  });
}

/** One instance per tag: the latest BAR_DETL row of each in-stock (TAG_NO, VCH_SRNO). */
const STOCK_SQL = (extra: string) => `
  SELECT * FROM (
    SELECT DISTINCT ON (b."TAG_NO", b."VCH_SRNO") b.*, i."IT_NAME", i."GR_CODE" item_group, i."PR_CODE" item_product,
           i."IT_TYPE" item_type
      FROM "BAR_DETL" b ${ITEM_JOIN}
     WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND coalesce(b."TAG_NO",'')<>''
       AND ${barTagAvailableSql('b')} ${extra}
     ORDER BY b."TAG_NO", b."VCH_SRNO", b."VCH_TIME" DESC NULLS LAST, b.row_id DESC) s`;

/**
 * MSG_VCH_FILL (:5575-5635): the location's in-stock tags with a stock date up to today, by product, group and item
 * type, ordered by item and tag.
 */
export async function tagPrintStock(
  prisma: any,
  scope: TagPrintScope,
  filters: { group?: string; product?: string; itemType?: string },
): Promise<TagPrintRow[]> {
  const params: unknown[] = [scope.tenantId, scope.coCode, scope.lcCode];
  const where: string[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (text(filters.product)) add('item_product=?', text(filters.product).toUpperCase());
  if (text(filters.group)) add('item_group=?', text(filters.group).toUpperCase());
  const type = TAG_PRINT_ITEM_TYPES.find(([name]) => name === text(filters.itemType));
  if (type) add('item_type=?', type[1]);
  // C.STK_DATE <= today (:5578); the web keeps STK_DATE as ISO text, a text it cannot read passes.
  add(
    `(s."STK_DATE" !~ '^\\d{4}-\\d{2}-\\d{2}' OR substr(s."STK_DATE",1,10) <= ?)`,
    businessToday(),
  );
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `${STOCK_SQL('')} WHERE ${where.join(' AND ')} ORDER BY s."IT_CODE", s."TAG_NO", s."VCH_SRNO"`,
      ...params,
    );
    return rows.map(rowOf);
  });
}

/** One row of the tag helps (:4122-4257, :4284-4389). */
const tagHelpRow = (r: any): Record<string, string> => ({
  tagNo: text(r.TAG_NO),
  itName: text(r.IT_NAME),
  itCode: text(r.IT_CODE),
  design: text(r.DESIGN_NO),
  grossWt: fmt(r.ITM_GWT, 3),
  netWt: fmt(r.ITM_NWT, 3),
  mrp: fmt(r.ITM_MRP, 2),
  vchSrno: String(r.VCH_SRNO ?? ''),
});

/**
 * A tag typed in the TagNo column (:4102-4420): its in-stock instance at the location. A number that is in stock more than once
 * gives the list to choose from (:4284-4389), the newest first; the chosen one comes back with its VCH_SRNO.
 */
export async function tagPrintTag(
  prisma: any,
  scope: TagPrintScope,
  tagNoRaw: string,
  vchSrnoRaw = '',
): Promise<{ row: TagPrintRow | null; choices?: Array<Record<string, string>> }> {
  const tagNo = text(tagNoRaw).toUpperCase();
  if (!tagNo) return { row: null };
  const chosen = text(vchSrnoRaw);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `${STOCK_SQL('AND b."TAG_NO"=$4')} ORDER BY s."VCH_DATE" DESC NULLS LAST, s."VCH_TIME" DESC NULLS LAST, s.row_id DESC`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tagNo,
    );
    if (chosen) {
      const row = rows.find((r) => Number(r.VCH_SRNO ?? 0) === Number(chosen));
      return { row: row ? rowOf(row) : null };
    }
    if (rows.length > 1) return { row: null, choices: rows.map(tagHelpRow) };
    return { row: rows[0] ? rowOf(rows[0]) : null };
  });
}

/** The TagNo help (:4132-4136): every in-stock tag of the location, by tag. */
export async function tagPrintTags(
  prisma: any,
  scope: TagPrintScope,
): Promise<Array<Record<string, string>>> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `${STOCK_SQL('')} ORDER BY s."TAG_NO", s."VCH_TIME" DESC NULLS LAST`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    );
    return rows.map(tagHelpRow);
  });
}

/**
 * The group and product lists of tGrCode and tPrCode (:5465-5528). A typed code is looked up in all of them; the help shows only
 * those with an item of the chosen Item Type (`itemType`).
 */
export async function tagPrintLookups(
  prisma: any,
  scope: TagPrintScope,
  kind: 'groups' | 'products',
  itemType = '',
): Promise<Array<Record<string, string>>> {
  const type = TAG_PRINT_ITEM_TYPES.find(([name]) => name === text(itemType))?.[1] ?? '';
  const ofType = (column: 'GR_CODE' | 'PR_CODE') =>
    `AND ($3='' OR EXISTS (SELECT 1 FROM "ITEM_MAST" i WHERE i.tenant_id=m.tenant_id AND i."CO_CODE"=m."CO_CODE"
                             AND i."${column}"=m."${column}" AND i."IT_TYPE"=$3))`;
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] =
      kind === 'groups'
        ? await tx.$queryRawUnsafe(
            `SELECT "GR_NAME" name,"GR_CODE" code,"GR_TYPE" type,"TRAD_TYPE" trade FROM "GROUP_MAST" m
              WHERE tenant_id=$1 AND "CO_CODE"=$2 ${ofType('GR_CODE')} ORDER BY "GR_NAME", row_id`,
            scope.tenantId,
            scope.coCode,
            type,
          )
        : await tx.$queryRawUnsafe(
            `SELECT "PR_NAME" name,"PR_CODE" code FROM "PRODUCT_MAST" m
              WHERE tenant_id=$1 AND "CO_CODE"=$2 ${ofType('PR_CODE')} ORDER BY "PR_NAME", row_id`,
            scope.tenantId,
            scope.coCode,
            type,
          );
    return rows.map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, text(v)])),
    ) as Array<Record<string, string>>;
  });
}

export interface TagPrintHmInput {
  tagNo: string;
  vchSrno: number;
  hmIds?: string[];
  hmWts?: Array<string | number>;
  lbrPrc?: string | number;
  mrp?: string | number;
  lbrRate?: string | number;
}

/** BtnSave_Click (:5073-5096): the HM ids and weights, Lbr%, Mrp and LRate of every changed row back to BAR_DETL. */
export async function tagPrintHmUpdate(
  prisma: any,
  scope: TagPrintScope,
  rows: TagPrintHmInput[],
): Promise<{ updated: number }> {
  // MSG[i,2] <> "" And (MSG[i,10] <> "" Or Val(MSG[i,32]) + Val(MSG[i,30]) <> 0) (:5085).
  const work = rows.filter(
    (r) => text(r.tagNo) && (text(r.hmIds?.[0]) !== '' || vbVal(r.lbrPrc) + vbVal(r.mrp) !== 0),
  );
  for (const r of work)
    for (const id of r.hmIds ?? [])
      if (text(id).length > 10)
        throw new TagPrintValidationError('an HM id is at most 10 characters');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    let updated = 0;
    for (const r of work) {
      const ids = [0, 1, 2, 3].map((i) => text(r.hmIds?.[i]).toUpperCase());
      const wts = [0, 1, 2, 3].map((i) => vbVal(r.hmWts?.[i]));
      updated += Number(
        await tx.$executeRawUnsafe(
          `UPDATE "BAR_DETL" SET "HM_ID"=$5,"HM_ID_WT"=$6,"HM_ID2"=$7,"HM_ID2_WT"=$8,"HM_ID3"=$9,"HM_ID3_WT"=$10,
                  "HM_ID4"=$11,"HM_ID4_WT"=$12,"LBR_PRC"=$13,"ITM_MRP"=$14,"LBR_RATE"=$15
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "TAG_NO"=$3 AND coalesce("VCH_SRNO",0)=$4`,
          scope.tenantId,
          scope.coCode,
          text(r.tagNo).toUpperCase(),
          Number(r.vchSrno ?? 0),
          ids[0],
          wts[0],
          ids[1],
          wts[1],
          ids[2],
          wts[2],
          ids[3],
          wts[3],
          vbVal(r.lbrPrc),
          vbVal(r.mrp),
          vbVal(r.lbrRate),
        ),
      );
    }
    return { updated };
  });
}

export interface TagPrintStageInput {
  book: string;
  labelSkip?: string | number;
  /** cboPrintfile.Text (UT_TAG_PRINT.cs:5200): the label file the print is for; checked against PRINT_MAST when sent (an empty text is refused). */
  file?: string;
  tags: Array<{ tagNo: string; vchSrno: number }>;
}

/**
 * BtnPrint_Click (:5131-5175): TAG_PRINT_DATA cleared, the label-skip rows written (Math.Round of Val, banker's), then
 * the BAR_DETL row of every Y row copied, in grid order.
 */
export async function tagPrintStage(
  prisma: any,
  scope: TagPrintScope,
  input: TagPrintStageInput,
): Promise<{ skipped: number; staged: number; file: string; notice?: string }> {
  const skip = Math.max(0, roundHalfEven(vbVal(input.labelSkip), 0));
  if (skip > 500) throw new TagPrintValidationError('Lable Skip is at most 500');
  const tags = input.tags.filter((t) => text(t.tagNo));
  if (!tags.length && !skip) throw new TagPrintValidationError('mark at least one tag Y to print');
  const book = text(input.book).toUpperCase();
  const cols = TAG_PRINT_STAGING_COLUMNS.filter((c) => c !== 'CO_CODE').map((c) => `"${c}"`);
  const file = text(input.file);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    // The desktop hands the combo text to Crystal as "<app>\\Report\\<text>.RPT" (:5209). An empty text names no
    // report file, so Crystal cannot open it and nothing prints; the desktop has no message of its own. The web refuses
    // an empty or unknown name, before anything is cleared. A request that sends no file at all (not the screen) is
    // not checked.
    if (input.file !== undefined) {
      const behavior = await resolveSettingsBehaviorTx(tx, scope);
      const [known]: any[] = file
        ? await tx.$queryRawUnsafe(
            `SELECT 1 FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "PRINT_TYPE"=$3 AND "PRINT_FILE"=$4 LIMIT 1`,
            scope.tenantId,
            scope.coCode,
            behavior.qrCodeGeneration ? 'QR' : 'TAG',
            file,
          )
        : [];
      if (!known) throw new TagPrintValidationError(`Unknown print file: ${file}`);
    }
    await tx.$executeRawUnsafe(`DELETE FROM "TAG_PRINT_DATA" WHERE tenant_id=$1`, scope.tenantId);
    for (let i = 1; i <= skip; i += 1)
      await insertRowTx(tx, 'TAG_PRINT_DATA', scope.tenantId, {
        CO_CODE: scope.coCode,
        LC_CODE: scope.lcCode,
        CO_YEAR: scope.coYear,
        CO_BOOK: book,
        VCH_NO: '00000',
        SR_NO: i,
        IT_CODE: '00',
        VCH_SRNO: 0,
      });
    let staged = 0;
    for (const t of tags)
      staged += Number(
        await tx.$executeRawUnsafe(
          `INSERT INTO "TAG_PRINT_DATA"(tenant_id,"CO_CODE",${cols.join(',')})
             SELECT $1::text,$2::text,${cols.join(',')} FROM "BAR_DETL"
              WHERE row_id=(SELECT row_id FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
                              AND "TAG_NO"=$4 AND coalesce("VCH_SRNO",0)=$5 ORDER BY row_id DESC LIMIT 1)`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          text(t.tagNo).toUpperCase(),
          Number(t.vchSrno ?? 0),
        ),
      );
    // A company's own .rpt has no layout here: the labels print as BarPrint10, and the screen says it.
    const notice =
      file && !hasLabelLayout(file)
        ? `Label file ${file} has no layout in the web. The labels print as BarPrint10.`
        : undefined;
    return { skipped: skip, staged, file, ...(notice ? { notice } : {}) };
  });
}

/**
 * The order the labels print in: each Crystal file sorts its records itself (`<SortFields>`, ascending), so the grid's or
 * the voucher's order does not reach the paper. BarPrint10, QrPrint10 and GhatTagPrnt sort by TAG_NO (BarPrint10.xml:333,
 * QrPrint10.xml:398, GhatTagPrnt.xml:368); a Lable Skip row has none, so the blanks come first. BarPrint13 sorts by SR_NO
 * and then TAG_NO (BarPrint13.xml:201-202); its skip rows are numbered 1..n (UT_TAG_PRINT.cs:5147-5155), so there a blank
 * stands before the tag of the same SR_NO, as on the desktop.
 */
export function labelOrder(sort: ReadonlyArray<'SR_NO' | 'TAG_NO'>) {
  return (a: any, b: any): number => {
    for (const key of sort) {
      const [x, y] =
        key === 'SR_NO' ? [vbVal(a.SR_NO), vbVal(b.SR_NO)] : [text(a.TAG_NO), text(b.TAG_NO)];
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  };
}

/**
 * The label sheet of the staged rows in the layout of `file` (the label file reads SELECT * FROM TAG_PRINT_DATA,
 * UT_TAG_PRINT.cs:5189). The file is a print-time choice, not a column of TAG_PRINT_DATA.
 *
 * Besides the staged row, a label reads CO_MAST.CO_NAME and ITEM_MAST.GR_CODE (placed by all four files) and, for the
 * files with SubTagPrint.rpt, the BAR_IDTL rows its link selects (`TAG_LABEL_FILES`). A Lable Skip blank has no tag and
 * prints none.
 *
 * The `_*Tx` form runs inside the caller's transaction, so a screen that stages and renders in ONE transaction
 * (the tag-opening print, WP-32) reads back exactly the rows it staged: another operator's interleaved job
 * cannot contaminate the response.
 */
export async function tagPrintLabelsTx(
  tx: any,
  scope: TagPrintScope,
  fileRaw = '',
  printer: LabelPrinterOptions = {},
): Promise<string> {
  const layout = tagLabelFile(fileRaw);
  const { rows, shop, groups, subs } = await (async () => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "TAG_PRINT_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id`,
      scope.tenantId,
      scope.coCode,
    );
    rows.sort(labelOrder(TAG_LABEL_LAYOUTS[layout.name]!.sort));
    const [co]: any[] = await tx.$queryRawUnsafe(
      `SELECT "CO_NAME" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const items: any[] = await tx.$queryRawUnsafe(
      `SELECT "IT_CODE","GR_CODE" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      scope.tenantId,
      scope.coCode,
    );
    const groups = new Map<string, string>(items.map((i) => [text(i.IT_CODE), text(i.GR_CODE)]));
    const subs = new Map<string, string[]>();
    if (layout.subReport)
      for (const r of rows.filter((x) => text(x.TAG_NO))) {
        const key = subKey(layout.subReport, r);
        if (subs.has(key)) continue;
        const lines: any[] = await tx.$queryRawUnsafe(
          ...subReportQuery(
            layout.subReport,
            scope,
            r,
            layout.name === 'QrPrint10' ? 'IT_NET_AMT' : 'IT_AMT',
          ),
        );
        subs.set(
          key,
          lines.map((l) => subTagPrintLine(l.IT_CODE, l.amt)),
        );
      }
    return { rows, shop: text(co?.CO_NAME), groups, subs };
  })();
  const tags: Array<PrintableTag | null> = [];
  for (const r of rows) {
    if (!text(r.TAG_NO)) {
      // A Lable Skip row: an empty label.
      if (text(r.IT_CODE) === '00' && Number(r.VCH_SRNO ?? 0) === 0) tags.push(null);
      continue;
    }
    tags.push({
      tagNo: text(r.TAG_NO),
      itCode: text(r.IT_CODE),
      designNo: text(r.DESIGN_NO) || null,
      tblCode: text(r.TBL_CODE) || null,
      netWt: vbVal(r.ITM_NWT),
      grossWt: vbVal(r.ITM_GWT),
      touch: vbVal(r.ITM_TOUCH),
      mrp: vbVal(r.ITM_MRP),
      rate: vbVal(r.ITM_RATE),
      hmId: text(r.HM_ID) || null,
      pcs: vbVal(r.ITM_PCS),
      lbrRate: vbVal(r.LBR_RATE),
      lbrAmt: vbVal(r.LBR_AMT),
      krName: text(r.KR_NAME),
      shopName: shop,
      grCode: groups.get(text(r.IT_CODE)) ?? '',
      subLines: layout.subReport ? (subs.get(subKey(layout.subReport, r)) ?? []) : [],
      // The QR picture comes from the tag number; the desktop writes it to IMAGE_DATA (:5181), the web does not.
      ...(layout.qr ? { qrSvg: await tagQrSvg(text(r.TAG_NO)) } : {}),
    });
  }
  return renderTagLabels(tags, 0, layout.name, printer);
}

/**
 * The Test Label (web addition, desktop-adaptations.md): one sample label of the chosen file with a frame at the label's
 * edges, to line a label printer up. It reads the company's name and touches no TAG_PRINT_DATA row.
 */
export async function tagPrintTestLabel(
  prisma: any,
  scope: TagPrintScope,
  fileRaw: string,
  printer: LabelPrinterOptions,
): Promise<string> {
  const layout = tagLabelFile(fileRaw);
  const [co]: any[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT "CO_NAME" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    ),
  );
  const sample: PrintableTag = {
    ...TEST_TAG,
    shopName: text(co?.CO_NAME),
    subLines: layout.subReport ? TEST_TAG.subLines : [],
    ...(layout.qr ? { qrSvg: await tagQrSvg(TEST_TAG.tagNo) } : {}),
  };
  return renderTagLabels([sample], 0, layout.name, { ...printer, test: true });
}

export async function tagPrintLabels(
  prisma: any,
  scope: TagPrintScope,
  fileRaw = '',
  printer: LabelPrinterOptions = {},
): Promise<string> {
  return withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tagPrintLabelsTx(tx, scope, fileRaw, printer),
  );
}

type SubLink = 'tag' | 'row' | 'voucher';
const subKey = (link: SubLink, r: any): string =>
  link === 'tag'
    ? `t|${text(r.TAG_NO)}|${Number(r.VCH_SRNO ?? 0)}`
    : [
        link,
        text(r.LC_CODE),
        text(r.CO_YEAR),
        text(r.CO_BOOK),
        text(r.VCH_NO),
        link === 'row' ? Number(r.SR_NO ?? 0) : '',
      ].join('|');

/**
 * SubTagPrint's BAR_IDTL selection, one query per link rule of the main file:
 * BarPrint10 company + TAG_NO + VCH_SRNO (BarPrint10.xml:100-101); QrPrint10 company + LC + year + book + VCH_NO + SR_NO
 * (QrPrint10.xml:119); GhatTagPrnt company + LC + year + book + VCH_NO (GhatTagPrnt.xml:102).
 * OtherDetl uses IT_NET_AMT for QrPrint10 (:72), IT_AMT for BarPrint10 (:72) and GhatTagPrnt (:61).
 */
function subReportQuery(
  link: SubLink,
  scope: TagPrintScope,
  r: any,
  amountColumn: 'IT_AMT' | 'IT_NET_AMT',
): [string, ...unknown[]] {
  const head = `SELECT "IT_CODE", coalesce("${amountColumn}",0)::float amt FROM "BAR_IDTL" WHERE tenant_id=$1 AND "CO_CODE"=$2`;
  const order = ` ORDER BY coalesce("ISR_NO",0), row_id`;
  if (link === 'tag')
    return [
      `${head} AND "TAG_NO"=$3 AND coalesce("VCH_SRNO",0)=$4${order}`,
      scope.tenantId,
      scope.coCode,
      text(r.TAG_NO),
      Number(r.VCH_SRNO ?? 0),
    ];
  const base: unknown[] = [
    scope.tenantId,
    scope.coCode,
    text(r.LC_CODE),
    text(r.CO_YEAR),
    text(r.CO_BOOK),
    text(r.VCH_NO),
  ];
  const sql = `${head} AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
  return link === 'row'
    ? [`${sql} AND coalesce("SR_NO",0)=$7${order}`, ...base, Number(r.SR_NO ?? 0)]
    : [`${sql}${order}`, ...base];
}
