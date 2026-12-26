import { toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import { isWalkInAccount } from './walkInParty.js';
import { isStockHelpEntity, stockHelp } from '../reports/stockHelp.js';
import { ITEM_DESIGNS, itemDesignHelp } from './itemDesignHelp.js';

/**
 * Lookup sources: master table + code/name columns for type-ahead pickers (LookupPicker UI). `help` is the ORDER BY of
 * the desktop help query over the same table (the F1 help, `help=Y`); the type-ahead orders by code.
 */
const SOURCES: Record<
  string,
  {
    table: string;
    code: string;
    name: string;
    extra?: string[];
    help?: string[];
    /** The source is per location (its table has LC_CODE and the desktop help filters on it). */
    byLocation?: boolean;
    /** A fixed filter of the source, written here (never from the request). */
    where?: string;
  }
> = {
  accounts: {
    table: 'AC_MAST',
    code: 'AC_CODE',
    name: 'AC_NAME',
    // AC_CR_DAYS: the Sales party pick fills Cr Days (TR_SALE.cs:17553).
    extra: ['AC_GST_TYPE', 'AC_CITY', 'AC_MOBILE', 'AC_STATE', 'AC_CR_DAYS'],
  },
  customers: {
    table: 'AC_MAST',
    code: 'AC_CODE',
    name: 'AC_NAME',
    extra: ['AC_GST_TYPE', 'AC_CITY', 'AC_MOBILE', 'AC_STATE'],
  },
  // The item help is itemHelpTx.
  // OTH_RATE and CON_PRC: the Sales stone grid's ItCode defaults (TR_SALE.cs:8270-8281). TAG_TYPE and PR_CODE: the Sales
  // Return clears a tag of another product (TR_SALE_RTN.cs:4137-4179).
  items: {
    table: 'ITEM_MAST',
    code: 'IT_CODE',
    name: 'IT_NAME',
    extra: [
      'IT_TYPE',
      'RATE_TYPE',
      'OTH_RATE',
      'OTH_RATE_TYPE',
      'CON_PRC',
      'IT_LBR_RATE',
      'IT_BAG_WT',
      'TAG_TYPE',
      'PR_CODE',
    ],
  },
  // MS_ITEM.cs:3410 (GrNameL, GrCodeL, TypeL, TradTypeL; ORDER BY GR_NAME).
  groups: {
    table: 'GROUP_MAST',
    code: 'GR_CODE',
    name: 'GR_NAME',
    extra: ['GR_TYPE', 'TRAD_TYPE'],
    help: ['GR_NAME'],
  },
  // RP_LEDR.cs:8153 (AC_GR as GrCode, AC_GR_NAME As AcGroupL, AC_SUB_GR AS MainGroupL; ORDER BY AC_GR).
  'ac-groups': {
    table: 'AC_GROUP',
    code: 'AC_GR',
    name: 'AC_GR_NAME',
    extra: ['AC_MAIN_GR', 'AC_SUB_GR'],
  },
  // MS_ITEM.cs:3094 (ORDER BY PR_NAME).
  products: { table: 'PRODUCT_MAST', code: 'PR_CODE', name: 'PR_NAME', help: ['PR_NAME'] },
  // Purchase Rpt's lc Code help (RP_ALL.cs:7680-7717 reads LOCT_MAST).
  locations: {
    table: 'LOCT_MAST',
    code: 'LC_CODE',
    name: 'LC_NAME',
    extra: ['LC_ADD1', 'LC_CITY'],
  },
  // TR_CASH.cs:3612 (ORDER BY EMP_NAME).
  employees: { table: 'EMP_MAST', code: 'EMP_CODE', name: 'EMP_NAME', help: ['EMP_NAME'] },
  // The labour code of Item Stock Limits (MS_STK_LIMIT.cs:1326-1335: LbrCodeL, CategoryL, LbrValueR by category, code).
  labour: {
    table: 'LBR_MAST',
    code: 'LBR_CODE',
    name: 'LBR_CATG',
    extra: ['LBR_VAL'],
    help: ['LBR_CATG', 'LBR_CODE'],
  },
  // TR_TAG_CAN.cs:4234-4258: the Counter cell's help (TABLE_NAME As CounterL, TABLE_CODE as CodeL of the location, ORDER BY
  // TABLE_NAME).
  counters: {
    table: 'TABLE_MAST',
    code: 'TABLE_CODE',
    name: 'TABLE_NAME',
    help: ['TABLE_NAME'],
    byLocation: true,
  },
  // The KrCod help of a tag row (TR_PURC.cs:9996-10016: KarigarL, CodeL of the location's accounts with a short code).
  'karigar-codes': {
    table: 'AC_MAST',
    code: 'AC_SHORT',
    name: 'AC_NAME',
    help: ['AC_NAME'],
    byLocation: true,
    where: `coalesce("AC_SHORT",'') <> ''`,
  },
  designs: { table: 'DESIGN_MAST', code: 'DESIGN_NO', name: 'DESIGN_NO' },
  /**
   * Diamond / stone master, for the `*_IDTL` sub-detail grids' `DM_CODE` column.
   *
   * The desktop reads `DM_MAST` at 60 call sites and its sub-detail grids offer a picker on that
   * column, but the web had no lookup source for it — so even once the sub-detail grid existed,
   * `DmCode` would have been free text and `DmName`/`DmColor` would never autofill. The extras are
   * the columns the desktop fills alongside the code.
   */
  diamonds: {
    table: 'DM_MAST',
    code: 'DM_CODE',
    name: 'DM_NAME',
    extra: ['DM_COLOR', 'DM_SHAPE', 'DM_CLARITY', 'SL_RATE', 'PR_RATE'],
    // TR_PURC.cs:5742 (ORDER BY A.DM_NAME).
    help: ['DM_NAME'],
  },
  tags: {
    table: 'BAR_DETL',
    code: 'TAG_NO',
    name: 'IT_CODE',
    extra: ['ITM_NWT', 'ITM_GWT', 'ITM_TOUCH', 'ITM_FINE', 'ITM_RATE', 'ITM_MRP'],
    // 'N' is the loose-stock marker a Sales Return's loose line writes to BAR_DETL (TR_SALE_RTN.cs:13979); every desktop
    // tag help leaves it out (TR_SALE_RTN.cs:8585, TR_WH_SALE.cs:10525).
    where: `"TAG_NO"::text <> 'N'`,
  },
  // The Sales Party Name help over the address book (tAcName_KeyDown F1, TR_SALE.cs:19545-19557: AcNameL, AcCodeL,
  // AddressL, CityL, MobileL of the company and location, ORDER BY AC_NAME).
  addresses: {
    table: 'ADD_MAST',
    code: 'AC_CODE',
    name: 'AC_NAME',
    extra: ['AC_ADD1', 'AC_CITY', 'AC_MOBILE'],
    help: ['AC_NAME'],
    byLocation: true,
  },
  states: { table: 'STATE_MAST', code: 'STATE_CODE', name: 'STATE_NAME', extra: ['STATE_SHORT'] },
  /**
   * RP_ALL (Order Report) selector lists: the City/Area combos load the distinct AC_MAST values
   * (RP_ALL.cs:7019 {{SELECT AC_CITY FROM AC_MAST WHERE CO_CODE = '}}, :7053 AC_AREA) and Cust Name help lists
   * the names stored on the orders (RP_ALL.cs:9693 {{SELECT A.AC_NAME As CustomerNameL,A.AC_CODE AS AcCodel FROM SL_ORD_DATA AS A}}).
   */
  cities: { table: 'AC_MAST', code: 'AC_CITY', name: 'AC_CITY' },
  areas: { table: 'AC_MAST', code: 'AC_AREA', name: 'AC_AREA' },
  'order-customers': { table: 'SL_ORD_DATA', code: 'AC_NAME', name: 'AC_CODE' },
  books: {
    table: 'BOOK_DATA',
    code: 'CO_BOOK',
    name: 'BOOK_NAME',
    extra: ['BOOK_TYPE', 'BOOK_INOUT', 'BOOK_VCH_TYPE'],
    // UT_TAG_PRINT.cs:5454 (ORDER BY B.BOOK_NAME).
    help: ['BOOK_NAME'],
  },
  // The Book boxes of the reports: the books of the session's location (RP_ALL.cs:7230-7236, ORDER BY A.BOOK_NAME).
  'location-books': {
    table: 'BOOK_DATA',
    code: 'CO_BOOK',
    name: 'BOOK_NAME',
    help: ['BOOK_NAME'],
    byLocation: true,
  },
};

const q = (id: string): string => '"' + id.replace(/[^A-Za-z0-9_]/g, '') + '"';
const text = (v: unknown): string => String(v ?? '').trim();
const num = (v: unknown): number => Number(v ?? 0);

/**
 * U125: the rows a lookup request asks for. The F1 help of a code box (`help=Y`) asks for every row, as the desktop help
 * lists its whole query (TR_PURC.cs:14632-14657, MS_ITEM.cs:3094-3100, MS_HELP.cs:1745-1852): null, no LIMIT. Any other
 * request (the type-ahead 20, a report selector 50) asks for `limit`, the caller's fallback when it is missing.
 */
export function requestedRows(
  query: { help?: unknown; limit?: unknown },
  fallback = 20,
): number | null {
  if (query.help === 'Y') return null;
  return Number(query.limit) || fallback;
}

/**
 * The LIMIT of a lookup query: null (every row) for the help; otherwise a whole positive count up to `max` (a negative
 * LIMIT is a SQL error), `fallback` when the count is missing or not a number.
 */
export function lookupRowLimit(limit: unknown, max = 50, fallback = 20): number | null {
  if (limit === null) return null;
  const n = Math.trunc(Number(limit));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
}

export interface LookupOptions {
  /** Account groups (AC_GR) a box is limited to: the Cheque and Card rows of a purchase (TR_PURC.cs:14748-14784). */
  acGroups?: readonly string[];
  lcCode?: string;
  coYear?: string;
  acCode?: string;
  itType?: string;
  /** The item whose designs `item-designs` lists. */
  itCode?: string;
  /** The F1 help (`help=Y`): the desktop help query, every row in its ORDER BY. */
  help?: boolean;
  /**
   * B142: the voucher form whose party help is asked. 'sale' is TR_SALE's, which adds PanNo and leaves out account group
   * 15 outside the Standard edition; 'approval' is TR_APR_ISU's, without group 15; any other value is the Purchase/Cash/
   * Sales Order help.
   */
  form?: string;
  /** The running edition code (MsSoftType); an absent code is the default edition, Lite (runtimeConfig.ts). */
  edition?: string;
}

/** CO_SET_NEW.BRANCH_ALL_AC_SHOW, the desktop's MsAllBranchAcShow (MS_OPNCOMP.cs:997); a missing row is blank, not 'Y'. */
async function allBranchAccountsTx(tx: any, coCode: string): Promise<boolean> {
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT "BRANCH_ALL_AC_SHOW" FROM "CO_SET_NEW" WHERE "CO_CODE"=$1 LIMIT 1`,
    coCode,
  );
  return text(rows[0]?.BRANCH_ALL_AC_SHOW) === 'Y';
}

/**
 * The party help of the voucher screens (tAcCode_KeyDown, TR_PURC.cs:14632-14657; TR_CASH.cs:2227-2249 and
 * TR_SALE_ORD.cs:10460-10480 are the same query): AcName, AcCode, Group (the group's name), Area, Address, City and
 * Mobile of the accounts in scope. With BRANCH_ALL_AC_SHOW every account of the company by location and name; at a
 * location other than 00 the company's codes below 100 and the location's codes from 200, by name; at 00 the location's
 * accounts, by name. A code that is not a number, which the desktop's CAST cannot read, is listed at its own location, as
 * the Party master's list does (partyMaster.ts). The rows also carry the type-ahead's fields, so a pick fills the screen
 * as a typed code does. The Sales screen's help (`form: 'sale'`, B142) is TR_SALE.cs:17695-17740's: the same rows plus
 * PanNo, without the accounts of group 15 unless the edition is Standard.
 */
async function partyHelpTx(
  tx: any,
  coCode: string,
  lcCode: string,
  variant: { form?: string; edition?: string } = {},
): Promise<Record<string, unknown>[]> {
  const allBranch = await allBranchAccountsTx(tx, coCode);
  const code = `btrim(a."AC_CODE")`;
  // B142: TR_SALE's help (17695-17740) is the party help plus PanNo, and outside the Standard edition (MsSoftType 'S') it
  // adds `AND A.AC_GR <> '15'` (loans and advances) to the accounts of the company or the location, :17705, :17709, :17713.
  // At another location the common accounts below 100 are the first SELECT of the UNION, which has no such condition.
  const sale = variant.form === 'sale';
  // Approval Isu and Rtn leave them out in every edition (TR_APR_ISU.cs:7378, :7382, :7386).
  const noLoans =
    (sale && variant.edition !== 'S') || variant.form === 'approval'
      ? ` AND a."AC_GR" <> '15'`
      : '';
  // SOR-090: the Sales Order's UPI help is the party help over the bank and card groups (TR_SALE_ORD.cs:3833-3845); its
  // query for location 00 alone leaves out group 21. A typed code of any group is still taken (:3828).
  const upi =
    variant.form === 'order-upi'
      ? ` AND btrim(a."AC_GR") IN ('19','22','23','02'${allBranch || lcCode !== '00' ? `,'21'` : ''})`
      : '';
  const scope = allBranch
    ? noLoans
    : lcCode === '00'
      ? `AND a."LC_CODE"=$2${noLoans}`
      : `AND CASE WHEN ${code} ~ '^[0-9]+$'
               THEN ${code}::numeric < 100 OR (a."LC_CODE"=$2${noLoans} AND ${code}::numeric >= 200)
               ELSE a."LC_CODE"=$2${noLoans} END`;
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT a."AC_CODE",a."AC_NAME",a."AC_GST_TYPE",a."AC_CITY",a."AC_MOBILE",a."AC_STATE",a."AC_AREA",a."AC_ADD1",
            a."AC_PANNO",a."AC_CR_DAYS",
            (SELECT g."AC_GR_NAME" FROM "AC_GROUP" g
              WHERE g.tenant_id=a.tenant_id AND g."CO_CODE"=a."CO_CODE" AND g."AC_GR"=a."AC_GR"
              ORDER BY g.row_id LIMIT 1) AS "AC_GR_NAME"
       FROM "AC_MAST" a
      WHERE a."CO_CODE"=$1 ${scope}${upi}
      ORDER BY ${allBranch ? 'a."LC_CODE",' : ''}a."AC_NAME",a.row_id`,
    ...(allBranch ? [coCode] : [coCode, lcCode]),
  );
  return rows.map((r) => ({
    code: r.AC_CODE,
    name: r.AC_NAME,
    AC_GST_TYPE: r.AC_GST_TYPE,
    AC_CITY: r.AC_CITY,
    AC_MOBILE: r.AC_MOBILE,
    AC_STATE: r.AC_STATE,
    group: text(r.AC_GR_NAME),
    area: text(r.AC_AREA),
    address: text(r.AC_ADD1),
    ...(sale ? { panNo: text(r.AC_PANNO), AC_CR_DAYS: r.AC_CR_DAYS } : {}),
    isWalkIn: isWalkInAccount(r.AC_CODE),
  }));
}

/** The Cheque and Card rows' help (TR_PURC.cs:14756-14766, TR_WH_SALE.cs:15077-15086): name, code and group name, by name. */
async function bankHelpTx(
  tx: any,
  coCode: string,
  acGroups: readonly string[],
): Promise<Record<string, unknown>[]> {
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT a."AC_CODE",a."AC_NAME",
            (SELECT g."AC_GR_NAME" FROM "AC_GROUP" g
              WHERE g.tenant_id=a.tenant_id AND g."CO_CODE"=a."CO_CODE" AND g."AC_GR"=a."AC_GR"
              ORDER BY g.row_id LIMIT 1) AS "AC_GR_NAME"
       FROM "AC_MAST" a
      WHERE a."CO_CODE"=$1 AND btrim(a."AC_GR"::text)=ANY($2::text[])
      ORDER BY a."AC_NAME",a.row_id`,
    coCode,
    [...acGroups],
  );
  return rows.map((r) => ({ code: r.AC_CODE, name: r.AC_NAME, group: text(r.AC_GR_NAME) }));
}

/**
 * The voucher grids' item help (TEXT_ENTRY_KeyDown, TR_PURC.cs:10463-10471): ItemNameL, ItCodeL and GroupL, the item's
 * group name, of every item of the company by name. The rows also carry the type-ahead's fields. A book of one metal lists
 * its own items (`itType`). The Sales item row (`form: 'sale'`, TR_SALE.cs:12659-12663) and the items a Sales Return hands
 * out without a tag (`form: 'return-given'`, TR_SALE_RTN.cs:8338-8357) leave out BULK_SALE 'N'.
 */
async function itemHelpTx(
  tx: any,
  coCode: string,
  itType = '',
  form?: string,
): Promise<Record<string, unknown>[]> {
  const bulkOnly =
    form === 'sale'
      ? ` AND i."BULK_SALE" IS DISTINCT FROM 'N'`
      : form === 'return-given'
        ? ` AND i."BULK_SALE"<>'N'`
        : '';
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE",i."IT_NAME",i."IT_TYPE",i."RATE_TYPE",i."OTH_RATE",i."OTH_RATE_TYPE",i."CON_PRC",i."IT_LBR_RATE",i."IT_BAG_WT",
            i."TAG_TYPE",i."PR_CODE",i."GR_CODE",
            (SELECT g."GR_NAME" FROM "GROUP_MAST" g
              WHERE g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
              ORDER BY g.row_id LIMIT 1) AS "GR_NAME"
       FROM "ITEM_MAST" i
      WHERE i."CO_CODE"=$1 AND ($2='' OR $2='A' OR i."IT_TYPE"=$2)${bulkOnly}
      ORDER BY i."IT_NAME",i."IT_CODE"`,
    coCode,
    itType,
  );
  return rows.map((r) => ({
    code: r.IT_CODE,
    name: r.IT_NAME,
    IT_TYPE: r.IT_TYPE,
    RATE_TYPE: r.RATE_TYPE,
    OTH_RATE: r.OTH_RATE,
    OTH_RATE_TYPE: r.OTH_RATE_TYPE,
    CON_PRC: r.CON_PRC,
    IT_LBR_RATE: r.IT_LBR_RATE,
    IT_BAG_WT: r.IT_BAG_WT,
    TAG_TYPE: r.TAG_TYPE,
    PR_CODE: r.PR_CODE,
    GR_CODE: r.GR_CODE,
    group: text(r.GR_NAME),
  }));
}

function serialText(v: unknown): string {
  const n = Number(v);
  if (Number.isFinite(n)) return Number.isInteger(n) ? String(n) : String(n);
  return text(v);
}

/**
 * Workflow lookup for TR_BUL_BOOKING sources used by rate-cut / wholesale sale.
 *
 * A booking source is not a master row. It is a scoped voucher line whose remaining quantity is
 * `BUL_DATA.ITM_GWT - BUL_DATA.ADJ_WT`, and the rate-cut writer consumes it by joining
 * `RATE_CUT_* .ISU_YRCD/ISU_DBCD/ISU_NO/ISU_SRNO` to
 * `BUL_DATA.CO_YEAR/CO_BOOK/VCH_NO/OLD_SRNO`. Returning only rows with a positive remainder gives the
 * operator the same class of selectable sources the desktop offers and prevents free-text source keys
 * from being the normal path.
 */
export async function lookupBullionBookings(
  prisma: any,
  tenantId: string,
  term: string,
  coCode: string,
  limit: number | null = 20,
  options: LookupOptions = {},
): Promise<Record<string, unknown>[]> {
  const n = lookupRowLimit(limit) ?? 'ALL';
  const find = `%${text(term)}%`;
  const lcCode = text(options.lcCode);
  const coYear = text(options.coYear);
  const acCode = text(options.acCode);
  const itType = text(options.itType);
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const rows: Record<string, unknown>[] = await tx.$queryRawUnsafe(
      `SELECT "CO_YEAR","CO_BOOK","VCH_NO",coalesce("OLD_SRNO","SR_NO")::float8 AS "SOURCE_SRNO",
              "LC_CODE","AC_CODE","IT_CODE","IT_TYPE","IT_DESC","VCH_DATE"::text AS "VCH_DATE",
              coalesce("ITM_GWT",0)::float8 AS "ITM_GWT",
              coalesce("ADJ_WT",0)::float8 AS "ADJ_WT",
              (coalesce("ITM_GWT",0) - coalesce("ADJ_WT",0))::float8 AS "AVAILABLE_WT",
              coalesce("ITM_RATE",0)::float8 AS "ITM_RATE",
              coalesce("MCX_RATE",0)::float8 AS "MCX_RATE",
              coalesce("ITM_AMT",0)::float8 AS "ITM_AMT"
         FROM "BUL_DATA"
        WHERE tenant_id=$1
          AND "CO_CODE"=$2
          AND ($3::text='' OR "LC_CODE"=$3)
          AND ($4::text='' OR "CO_YEAR"=$4)
          AND ($5::text='' OR "AC_CODE"=$5)
          AND ($6::text='' OR "IT_TYPE"=$6)
          AND (coalesce("ITM_GWT",0) - coalesce("ADJ_WT",0)) > 0
          AND (
            $7::text='%%'
            OR "CO_BOOK"::text ILIKE $7
            OR "VCH_NO"::text ILIKE $7
            OR "AC_CODE"::text ILIKE $7
            OR coalesce("IT_CODE",'')::text ILIKE $7
            OR coalesce("IT_DESC",'')::text ILIKE $7
          )
        ORDER BY "VCH_DATE" NULLS LAST,"CO_YEAR","CO_BOOK","VCH_NO","SOURCE_SRNO"
        LIMIT ${n}`,
      tenantId,
      coCode,
      lcCode,
      coYear,
      acCode,
      itType,
      find,
    );
    return rows.map((r) => {
      const srno = serialText(r.SOURCE_SRNO);
      const year = text(r.CO_YEAR);
      const book = text(r.CO_BOOK);
      const voucher = text(r.VCH_NO);
      const availableWt = num(r.AVAILABLE_WT);
      const item = text(r.IT_CODE) || text(r.IT_TYPE);
      return {
        code: `${year}/${book}/${voucher}/${srno}`,
        name: `${text(r.AC_CODE)} · ${item} · ${availableWt.toFixed(3)}g available`,
        CO_YEAR: year,
        CO_BOOK: book,
        VCH_NO: voucher,
        SR_NO: num(r.SOURCE_SRNO),
        OLD_SRNO: num(r.SOURCE_SRNO),
        LC_CODE: text(r.LC_CODE),
        AC_CODE: text(r.AC_CODE),
        IT_CODE: text(r.IT_CODE),
        IT_TYPE: text(r.IT_TYPE),
        IT_DESC: text(r.IT_DESC),
        VCH_DATE: toIsoDate(r.VCH_DATE),
        ITM_GWT: num(r.ITM_GWT),
        ADJ_WT: num(r.ADJ_WT),
        AVAILABLE_WT: availableWt,
        ITM_RATE: num(r.ITM_RATE),
        MCX_RATE: num(r.MCX_RATE),
        ITM_AMT: num(r.ITM_AMT),
        issueYear: year,
        issueBook: book,
        issueNo: voucher,
        issueSrno: num(r.SOURCE_SRNO),
        issueLcCode: text(r.LC_CODE),
        availableWt,
      };
    });
  });
}

/**
 * Tags that can be ISSUED now, for the wholesale / rate-cut tag picker.
 *
 * The desktop's tag help lists only tags whose signed stock balance is positive
 * (TR_WH_SALE.cs:10601 `GROUP BY … HAVING SUM(CASE WHEN ITM_SIGN = '+' …) > 0`) for the company and location.
 * The generic `tags` source lists every BAR_DETL row ever written, sold ones included, so an operator could pick a
 * sold tag and only learn at save that it is gone.
 *
 * One row per tag INSTANCE (TAG_NO, VCH_SRNO, IT_CODE), with the first BAR_DETL row's figures, as the save path
 * resolves it (`availableBarTags`); tags that exist only in TAG_STOCK (created on the web) are listed too, but not next
 * to a piece in stock with the same number: the desktop knows only the BAR_DETL pieces with a MAIN_STOCK balance
 * (TR_SALE.cs:12230-12234), and a sale deleted under a tag id that is not the tag's own leaves such a row behind. The
 * figures returned are the ones the grid shows before save — weights, purity, stored fine, labour and amounts.
 */
export async function lookupAvailableTags(
  prisma: any,
  tenantId: string,
  term: string,
  coCode: string,
  limit: number | null = 20,
  options: LookupOptions = {},
): Promise<Record<string, unknown>[]> {
  const n = lookupRowLimit(limit) ?? 'ALL';
  const find = `%${text(term)}%`;
  const lcCode = text(options.lcCode);
  // U225: `form=approval` is the Approval Isu TagNo help (TR_APR_ISU.cs:4949-4953). Its query has no TAG_NO <> 'N', so a
  // loose piece in stock with a positive VCH_SRNO balance (a Sales Return's loose line, TR_SALE_RTN.cs:13895-13979) is
  // listed as TagNo N, by TAG_NO first like any tag; every other tag help leaves it out.
  const untagged = options.form === 'approval';
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const rows: Record<string, unknown>[] = await tx.$queryRawUnsafe(
      `WITH bar AS (
         SELECT DISTINCT ON (b."TAG_NO",coalesce(b."VCH_SRNO",0),coalesce(b."IT_CODE"::text,''))
                b."TAG_NO",coalesce(b."VCH_SRNO",0)::float8 AS "VCH_SRNO",b."IT_CODE",i."IT_NAME",
                coalesce(b."ITM_PCS",0)::float8 AS "ITM_PCS",coalesce(b."ITM_GWT",0)::float8 AS "ITM_GWT",
                coalesce(b."ITM_OTH_WT",0)::float8 AS "ITM_OTH_WT",coalesce(b."ITM_NWT",0)::float8 AS "ITM_NWT",
                coalesce(b."ITM_GHT_PRC",0)::float8 AS "ITM_GHT_PRC",coalesce(b."ITM_GHT_WT",0)::float8 AS "ITM_GHT_WT",
                coalesce(b."ITM_TOUCH",0)::float8 AS "ITM_TOUCH",
                coalesce(b."ITM_WEST_PRC",0)::float8 AS "ITM_WEST_PRC",
                coalesce(b."ITM_FINE",0)::float8 AS "ITM_FINE",b."TBL_CODE",b."DESIGN_NO",b."ITM_SIZE",
                b."KR_NAME",b."PR_CODE",b."LBR_TYPE",coalesce(b."LBR_RATE",0)::float8 AS "LBR_RATE",
                coalesce(b."LBR_AMT",0)::float8 AS "LBR_AMT",coalesce(b."OTH_AMT",0)::float8 AS "OTH_AMT",
                coalesce(b."ITM_RATE",0)::float8 AS "ITM_RATE",coalesce(b."ITM_MRP",0)::float8 AS "ITM_MRP",
                coalesce(b."KR_COST",0)::float8 AS "KR_COST",b."HM_ID",
                coalesce(b."HM_ID_WT",0)::float8 AS "HM_ID_WT",
                b."RATE_TYPE",i."RATE_TYPE" AS "ITEM_RATE_TYPE",coalesce(i."IT_TYPE",b."IT_TYPE") AS "IT_TYPE",
                'BAR_DETL' AS source,
                b.row_id AS sort_key
           FROM "BAR_DETL" b
           LEFT JOIN "ITEM_MAST" i
             ON i.tenant_id=b.tenant_id AND i."CO_CODE"=b."CO_CODE" AND i."IT_CODE"=b."IT_CODE"
          WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND ($3::text='' OR b."LC_CODE"=$3)
            AND coalesce(b."EMP_ISU"::text,'') <> 'Y'
            AND (b."TAG_NO"::text ILIKE $4 OR coalesce(b."IT_CODE",'')::text ILIKE $4)
            AND ${barTagAvailableSql('b', untagged)}
          ORDER BY b."TAG_NO",coalesce(b."VCH_SRNO",0),coalesce(b."IT_CODE"::text,''),b.row_id
       ),
       web AS (
         SELECT s."TAG_NO",coalesce(s."VCH_SRNO",0)::float8 AS "VCH_SRNO",NULL::text AS "IT_CODE",
                NULL::text AS "IT_NAME",coalesce(s."ITM_PCS",0)::float8 AS "ITM_PCS",
                coalesce(s."ITM_GWT",0)::float8 AS "ITM_GWT",0::float8 AS "ITM_OTH_WT",
                coalesce(s."ITM_NWT",0)::float8 AS "ITM_NWT",0::float8 AS "ITM_GHT_PRC",0::float8 AS "ITM_GHT_WT",
                0::float8 AS "ITM_TOUCH",0::float8 AS "ITM_WEST_PRC",0::float8 AS "ITM_FINE",
                NULL::text AS "TBL_CODE",s."DESIGN_NO",s."ITM_SIZE",NULL::text AS "KR_NAME",s."PR_CODE",
                s."LBR_TYPE",coalesce(s."LBR_RATE",0)::float8 AS "LBR_RATE",
                coalesce(s."LBR_AMT",0)::float8 AS "LBR_AMT",coalesce(s."OTH_AMT",0)::float8 AS "OTH_AMT",
                0::float8 AS "ITM_RATE",coalesce(s."ITM_MRP",0)::float8 AS "ITM_MRP",
                0::float8 AS "KR_COST",NULL::text AS "HM_ID",0::float8 AS "HM_ID_WT",NULL::text AS "RATE_TYPE",
                NULL::text AS "ITEM_RATE_TYPE",s."IT_TYPE",'TAG_STOCK' AS source,0::bigint AS sort_key
           FROM "TAG_STOCK" s
          WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND ($3::text='' OR s."LC_CODE"=$3)
            AND s."TAG_NO"::text ILIKE $4
            AND NOT EXISTS (SELECT 1 FROM "BAR_DETL" b WHERE b.tenant_id=s.tenant_id
                              AND b."CO_CODE"=s."CO_CODE" AND b."LC_CODE"=s."LC_CODE"
                              AND b."TAG_NO"=s."TAG_NO"
                              AND coalesce(b."VCH_SRNO",0)=coalesce(s."VCH_SRNO",0))
            AND ($3::text='' OR s."TAG_NO" NOT IN (SELECT "TAG_NO" FROM bar WHERE "TAG_NO" IS NOT NULL))
       )
       SELECT * FROM (SELECT * FROM bar UNION ALL SELECT * FROM web) t
        WHERE $6::text IN ('','A') OR upper(btrim("IT_TYPE"::text))=$6
        ORDER BY (upper(btrim("TAG_NO"::text)) = upper(btrim($5::text))) DESC,"TAG_NO","VCH_SRNO" LIMIT ${n}`,
      tenantId,
      coCode,
      lcCode,
      find,
      // B140: the typed tag number leads the list (the desktop reads `TAG_NO = <typed>` first).
      text(term),
      // The book's item type, as the item help (TR_SALE.cs:12234-12249).
      text(options.itType).toUpperCase(),
    );
    const sourceIds = rows
      .filter((row) => text(row.source) === 'BAR_DETL')
      .map((row) => text(row.sort_key));
    const richRows: Record<string, unknown>[] = sourceIds.length
      ? await tx.$queryRawUnsafe(
          `SELECT b.row_id::text source_id,b."LOT_NO",b."ITM_COLOR",b."ITM_STYLE",
                  coalesce(b."TAG_COST",0)::float8 "TAG_COST",b."HM_ID",b."HM_ID2",b."HM_ID3",b."HM_ID4",
                  coalesce(b."HM_ID_WT",0)::float8 "HM_ID_WT",coalesce(b."HM_ID2_WT",0)::float8 "HM_ID2_WT",
                  coalesce(b."HM_ID3_WT",0)::float8 "HM_ID3_WT",coalesce(b."HM_ID4_WT",0)::float8 "HM_ID4_WT",
                  coalesce(b."BAG_WT",0)::float8 "BAG_WT",coalesce(b."ITM_GHT_WT",0)::float8 "ITM_GHT_WT",
                  coalesce(b."LBR_PRC",0)::float8 "LBR_PRC",coalesce(b."ITM_AMT",0)::float8 "ITM_AMT",
                  coalesce(b."KR_NET_WT",0)::float8 "KR_NET_WT",coalesce(b."KR_TOUCH",0)::float8 "KR_TOUCH",
                  coalesce(b."KR_WEST_PRC",0)::float8 "KR_WEST_PRC",coalesce(b."KR_FINE",0)::float8 "KR_FINE",
                  coalesce(b."KR_LBR_RATE",0)::float8 "KR_LBR_RATE",coalesce(b."KR_LBR_AMT",0)::float8 "KR_LBR_AMT",
                  coalesce(b."KR_OTH_WT",0)::float8 "KR_OTH_WT",coalesce(b."KR_OTH_AMT",0)::float8 "KR_OTH_AMT",
                  b."RATE_TYPE",b."IT_TYPE",b."DESIGN_IMG_ID"
             FROM "BAR_DETL" b WHERE b.tenant_id=$1 AND b.row_id::text=ANY($2::text[])`,
          tenantId,
          sourceIds,
        )
      : [];
    const richById = new Map(
      richRows.map(({ source_id: sourceId, ...row }) => [text(sourceId), row] as const),
    );
    const componentTags = [
      ...new Set(
        rows
          .filter((row) => text(row.source) === 'BAR_DETL')
          .map((row) => text(row.TAG_NO))
          .filter(Boolean),
      ),
    ];
    const componentRows: Record<string, unknown>[] = componentTags.length
      ? await tx.$queryRawUnsafe(
          `SELECT i."TAG_NO",coalesce(i."VCH_SRNO",0)::float8 "VCH_SRNO",
                  coalesce(i."ISR_NO",0)::float8 "ISR_NO",i."IT_CODE",i."DM_CODE",i."DM_NAME",i."DM_SIZE",
                  i."DM_SFNO",i."DM_LEB",i."DM_COLOR",i."DM_ORIGIN",i."DM_REMARK",i."IT_RATE_TYPE",i."IT_TYPE",
                  coalesce(i."IT_PCS",0)::float8 "IT_PCS",coalesce(i."IT_PCS_WT",0)::float8 "IT_PCS_WT",
                  coalesce(i."IT_GWT",0)::float8 "IT_GWT",coalesce(i."KR_WT",0)::float8 "KR_WT",
                  coalesce(i."IT_CON_PRC",0)::float8 "IT_CON_PRC",coalesce(i."IT_CON_WT",0)::float8 "IT_CON_WT",
                  coalesce(i."IT_RATE",0)::float8 "IT_RATE",coalesce(i."IT_AMT",0)::float8 "IT_AMT",
                  coalesce(i."IT_LBR_RATE",0)::float8 "IT_LBR_RATE",coalesce(i."IT_LBR_AMT",0)::float8 "IT_LBR_AMT",
                  coalesce(i."IT_NET_AMT",0)::float8 "IT_NET_AMT",coalesce(i."KR_LESS_PRC",0)::float8 "KR_LESS_PRC",
                  coalesce(i."KR_CON_PRC",0)::float8 "KR_CON_PRC",coalesce(i."KR_CON_WT",0)::float8 "KR_CON_WT",
                  coalesce(i."KR_RATE",0)::float8 "KR_RATE",coalesce(i."KR_AMT",0)::float8 "KR_AMT",
                  coalesce(i."KR_LBR_RATE",0)::float8 "KR_LBR_RATE",coalesce(i."KR_LBR_AMT",0)::float8 "KR_LBR_AMT",
                  coalesce(i."KR_NET_AMT",0)::float8 "KR_NET_AMT"
             FROM "BAR_IDTL" i
            WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND ($3::text='' OR i."LC_CODE"=$3)
              AND i."TAG_NO"=ANY($4::text[])
            ORDER BY i."TAG_NO",i."VCH_SRNO",i."ISR_NO",i.row_id`,
          tenantId,
          coCode,
          lcCode,
          componentTags,
        )
      : [];
    const stonesByIdentity = new Map<string, Record<string, unknown>[]>();
    for (const stone of componentRows) {
      const key = `${text(stone.TAG_NO)}|${num(stone.VCH_SRNO)}`;
      const values = stonesByIdentity.get(key) ?? [];
      values.push({
        isrNo: num(stone.ISR_NO),
        itCode: text(stone.IT_CODE),
        dmCode: text(stone.DM_CODE),
        dmName: text(stone.DM_NAME),
        dmSize: text(stone.DM_SIZE),
        dmSfNo: text(stone.DM_SFNO),
        dmLeb: text(stone.DM_LEB),
        dmColor: text(stone.DM_COLOR),
        dmOrigin: text(stone.DM_ORIGIN),
        dmRemark: text(stone.DM_REMARK),
        pcs: num(stone.IT_PCS),
        pcsWt: num(stone.IT_PCS_WT),
        grossWt: num(stone.IT_GWT),
        karigarWt: num(stone.KR_WT),
        conPct: num(stone.IT_CON_PRC),
        conWt: num(stone.IT_CON_WT),
        rateType: text(stone.IT_RATE_TYPE),
        rate: num(stone.IT_RATE),
        amount: num(stone.IT_AMT),
        lbrRate: num(stone.IT_LBR_RATE),
        lbrAmount: num(stone.IT_LBR_AMT),
        netAmount: num(stone.IT_NET_AMT),
        karigarLessPct: num(stone.KR_LESS_PRC),
        karigarConPct: num(stone.KR_CON_PRC),
        karigarConWt: num(stone.KR_CON_WT),
        karigarRate: num(stone.KR_RATE),
        karigarAmount: num(stone.KR_AMT),
        karigarLabourRate: num(stone.KR_LBR_RATE),
        karigarLabourAmount: num(stone.KR_LBR_AMT),
        karigarNetAmount: num(stone.KR_NET_AMT),
        itType: text(stone.IT_TYPE),
      });
      stonesByIdentity.set(key, values);
    }
    // Two live instances may share a tag number. `ambiguous` marks them; the screen sends the picked row's
    // VCH_SRNO and IT_CODE with the tag, so the save reserves exactly that instance.
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(text(row.TAG_NO), (counts.get(text(row.TAG_NO)) ?? 0) + 1);
    return rows.map(({ sort_key: sourceId, ...row }) => {
      const ambiguous = (counts.get(text(row.TAG_NO)) ?? 0) > 1;
      const name =
        [text(row.IT_CODE), text(row.IT_NAME)].filter(Boolean).join(' · ') || text(row.PR_CODE);
      const rich = richById.get(text(sourceId)) ?? {};
      return {
        code: text(row.TAG_NO),
        // The operator must be able to tell the instances apart in the list itself.
        name: ambiguous ? `${name} · #${serialText(row.VCH_SRNO)}` : name,
        ambiguous,
        ...row,
        ...rich,
        stones: stonesByIdentity.get(`${text(row.TAG_NO)}|${num(row.VCH_SRNO)}`) ?? [],
      };
    });
  });
}

/**
 * Search a master by code or name (case-insensitive), scoped to the company: the type-ahead, by code. With `help`, the
 * desktop help query instead: every row in its ORDER BY (the party help: partyHelpTx).
 */
export async function lookup(
  prisma: any,
  tenantId: string,
  entity: string,
  term: string,
  coCode: string,
  limit: number | null = 20,
  options: LookupOptions = {},
): Promise<Record<string, unknown>[]> {
  if (entity === 'bullion-bookings') {
    return lookupBullionBookings(prisma, tenantId, term, coCode, limit, options);
  }
  if (entity === 'available-tags') {
    return lookupAvailableTags(prisma, tenantId, term, coCode, limit, options);
  }
  // U149, U152: the Stock Report Design and Tag Stock TagNo helps read the stock tables (reports/stockHelp.ts).
  if (isStockHelpEntity(entity))
    return stockHelp(
      prisma,
      tenantId,
      entity,
      term,
      coCode,
      options.help ? null : lookupRowLimit(limit),
      options,
    );
  if (entity === ITEM_DESIGNS)
    return itemDesignHelp(
      prisma,
      tenantId,
      coCode,
      text(options.itCode),
      term,
      options.help ? null : lookupRowLimit(limit),
    );
  const s = SOURCES[entity];
  if (!s) return [];
  const help = options.help === true;
  if (help && (entity === 'accounts' || entity === 'customers') && !options.acGroups?.length)
    return withTxBudget(prisma, tenantId, 'read', (tx: any) =>
      partyHelpTx(tx, coCode, text(options.lcCode), {
        form: options.form,
        edition: options.edition,
      }),
    );
  if (help && entity === 'accounts' && options.acGroups?.length)
    return withTxBudget(prisma, tenantId, 'read', (tx: any) =>
      bankHelpTx(tx, coCode, options.acGroups!),
    );
  if (help && entity === 'items')
    return withTxBudget(prisma, tenantId, 'read', (tx: any) =>
      itemHelpTx(tx, coCode, text(options.itType), options.form),
    );
  const n = help ? 'ALL' : (lookupRowLimit(limit) ?? 'ALL');
  const order = (help ? (s.help ?? [s.code]) : [s.code]).map(q).join(',');
  const t = `%${(term || '').trim()}%`;
  const cols = [s.code, s.name, ...(s.extra ?? [])].filter((c, i, a) => a.indexOf(c) === i);
  const sel = cols.map((c) => `${q(c)}`).join(',');
  // company filter only if the table has CO_CODE
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const hasCo =
      (
        await tx.$queryRawUnsafe(
          `SELECT count(*)::int n FROM information_schema.columns WHERE table_name=$1 AND column_name='CO_CODE'`,
          s.table,
        )
      )[0].n > 0;
    // A per-location source always filters its location, as the desktop does; no location answers nothing.
    const byLocation = !!s.byLocation;
    const coClause = hasCo
      ? `${q('CO_CODE')}=$3 AND ${byLocation ? `${q('LC_CODE')}=$4 AND ` : ''}${s.where ? `${s.where} AND ` : ''}`
      : `${s.where ? `${s.where} AND ` : ''}`;
    const params: unknown[] = hasCo ? [t, t, coCode] : [t, t];
    if (hasCo && byLocation) params.push(text(options.lcCode));
    // B140: the row whose code is the typed text leads the type-ahead, as the desktop's `AC_CODE = <typed>` lookup comes
    // before any list (TR_PURC.cs:14628-14630): a code that merely contains the text sorts after it, and the exact code is
    // inside the first rows however many others match. The help keeps its own order (the desktop query's ORDER BY).
    // A book of one metal offers its own items only (FormItmType, TR_PURC.cs:6560-6564).
    const itType = entity === 'items' ? text(options.itType) : '';
    let typeClause = '';
    if (itType && itType !== 'A') {
      params.push(itType);
      typeClause = `"IT_TYPE"=$${params.length} AND `;
    }
    if (entity === 'items' && options.form === 'sale')
      typeClause += `"BULK_SALE" IS DISTINCT FROM 'N' AND `;
    // The typed code of an item given without a tag too (TR_SALE_RTN.cs:8338), as its help (itemHelpTx).
    if (entity === 'items' && options.form === 'return-given')
      typeClause += `"BULK_SALE"<>'N' AND `;
    if (options.acGroups?.length && s.table === 'AC_MAST') {
      params.push([...options.acGroups]);
      typeClause += `btrim("AC_GR"::text)=ANY($${params.length}::text[]) AND `;
    }
    const typed = text(term);
    const exact = !help && typed !== '';
    if (exact) params.push(typed);
    const exactFlag = exact
      ? `, (upper(btrim(${q(s.code)}::text)) = upper(btrim($${params.length}::text))) AS "__exact"`
      : '';
    const query = `SELECT DISTINCT ${sel}${exactFlag} FROM ${q(s.table)} WHERE ${coClause}${typeClause}(${q(s.code)}::text ILIKE $1 OR ${q(s.name)}::text ILIKE $2)`;
    const rows: Record<string, unknown>[] = await tx.$queryRawUnsafe(
      exact
        ? `SELECT ${sel} FROM (${query}) found ORDER BY "__exact" DESC, ${order} LIMIT ${n}`
        : `${query} ORDER BY ${order} LIMIT ${n}`,
      ...params,
    );
    return rows.map((r) => ({
      code: r[s.code],
      name: r[s.name],
      ...Object.fromEntries((s.extra ?? []).map((e) => [e, r[e]])),
      // The walk-in party sends the voucher's cursor to its name box (U221); the party help carries the same flag.
      ...(entity === 'accounts' || entity === 'customers'
        ? { isWalkIn: isWalkInAccount(r[s.code]) }
        : {}),
    }));
  });
}

export const LOOKUP_ENTITIES = Object.keys(SOURCES);
