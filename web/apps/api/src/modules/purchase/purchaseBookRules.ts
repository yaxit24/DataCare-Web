/**
 * WP-T1: small TR_PURC / TR_PURC_HM / TR_KR_ISU save rules kept out of `purchase.ts` and `purchaseReturn.ts` (size
 * ceilings). Each rule cites the desktop line it copies.
 */
import { yearStockRowsSql } from '../shared/carriedStock.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { withTxBudget } from '../shared/txBudget.js';
import { PurchaseValidationError } from './purchaseValidation.js';

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => (value == null ? 0 : Number(value));

/**
 * B23: the desktop's Gold / Silver URD purchase books are recognised by NUMBER. TR_SALE.cs:19006-19017 and
 * :19043-19054 open TR_PURC on CurBook "043" / "044" with `CurBookMain = "PURCHASE"` set in memory, whatever the
 * BOOK_DATA row says; the 2024-25 desktop year has these books with a blank MAIN_BOOK. A blank family on one of
 * them is therefore PURCHASE; any other value is taken as stored.
 */
export const DESKTOP_URD_PURCHASE_BOOKS: Readonly<Record<string, 'G' | 'S'>> = {
  '043': 'G',
  '044': 'S',
};

export function effectivePurchaseMainBook(storedMainBook: unknown, coBook: unknown): string {
  const stored = text(storedMainBook).toUpperCase();
  if (stored) return stored;
  return DESKTOP_URD_PURCHASE_BOOKS[text(coBook)] ? 'PURCHASE' : '';
}

/**
 * B24 / B101: whether the save writes GST-register rows. Purc_GST inserts TAX_DATA only for a book whose STORED
 * MAIN_BOOK is a purchase family and whose BOOK_TYPE is 'T' (Ac_Tax.cs:111-132, `B.MAIN_BOOK IN ('PURCHASE','CON
 * PUR','TAG PURCHASE','B2B PURC') AND B.BOOK_TYPE = 'T'`); Purc_Rtn_GST the same with `B.MAIN_BOOK = 'PURC RETURN'`
 * (:229-246). The ledger tax legs are not gated: Purc_Ledr / Purc_Rtn_Ledr post PR_DATA.TAX_AMT on any book.
 */
export async function bookWritesGstRegisterTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode' | 'coBook'>,
  mainBooks: readonly string[],
): Promise<boolean> {
  const rows: Array<{ MAIN_BOOK: unknown; BOOK_TYPE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "MAIN_BOOK","BOOK_TYPE" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
      ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const row = rows[0];
  if (!row) return false;
  return (
    text(row.BOOK_TYPE).toUpperCase() === 'T' &&
    mainBooks.includes(text(row.MAIN_BOOK).toUpperCase())
  );
}

export const PURC_GST_MAIN_BOOKS = ['PURCHASE', 'CON PUR', 'TAG PURCHASE', 'B2B PURC'] as const;
export const PURC_RTN_GST_MAIN_BOOKS = ['PURC RETURN'] as const;

/**
 * B07: PR_DETL.WITH_STOCK. TR_PURC shows the WthStk column on a purchase book and saves a blank cell as 'Y'
 * (TR_PURC.cs:13149-13155); TR_PURC_HM does the same (TR_PURC_HM.cs:8008-8012) except on a TAG PURCHASE book, where
 * the stock comes from BAR_DETL and the line is saved 'N' (:8023-8025). The column-hidden branch ('N' when the tag
 * grid's first row has a tag, TR_PURC.cs:13161-13164) belongs to the OLD ITEM SALES book, which this writer refuses.
 */
export function purchaseWithStock(typed: unknown, isTagBook: boolean): 'Y' | 'N' | string {
  if (isTagBook) return 'N';
  return text(typed).slice(0, 1).toUpperCase() || 'Y';
}

/**
 * Purc_Stk (Ac_Stock.cs:140) moves a loose PR_DETL line into stock only when `A.WITH_STOCK = 'Y'`; the tagged side
 * comes from BAR_DETL (:142). A tagged web line therefore always moves stock; a loose line only when 'Y'.
 */
export function purchaseLineMovesStock(
  line: { tagNo?: unknown },
  withStock: unknown,
  isTagBook = false,
): boolean {
  // A TAG PURCHASE line moves stock through its BAR_DETL row even when it got no tag number: Purc_Stk's BAR_DETL insert
  // has no TAG_NO filter and posts the desktop's TAG_NO 'N' row (Ac_Stock.cs:142; TR_PURC_HM.cs:8221-8224).
  return isTagBook || !!text(line.tagNo) || text(withStock) === 'Y';
}

/**
 * B30: TR_PURC writes a PR_IDTL row only when its Pcs + Weight + Net Amount is not zero (TR_PURC.cs:13209), keyed by
 * the parent line's RowSrNo (`DtIdtlPr[24]`, :13222), which is the line's OLD_SRNO (`mSG_PR[i,57]`, :13098; the
 * stone grid copies it from column 57, :6179, :6596) and not its renumbered Sr column.
 */
export function stoneRowIsWritten(stone: {
  pcs?: unknown;
  grossWt?: unknown;
  netAmount?: unknown;
}): boolean {
  return num(stone.pcs) + num(stone.grossWt) + num(stone.netAmount) !== 0;
}

/**
 * The line's OLD_SRNO (TR_PURC.cs:6523-6530): on a new voucher the grid row number; on a reopened voucher the stored
 * value of a kept line (:12371), and for a line added while editing the previous line's value + 1.
 */
export function purchaseOldSrNos(
  prior: ReadonlyArray<Record<string, unknown> | undefined>,
  isEdit: boolean,
): number[] {
  const out: number[] = [];
  for (let idx = 0; idx < prior.length; idx++) {
    const kept = num(prior[idx]?.OLD_SRNO);
    if (kept > 0) out.push(kept);
    else if (!isEdit) out.push(idx + 1);
    else out.push((idx > 0 ? out[idx - 1]! : 0) + 1);
  }
  return out;
}

/**
 * B06: the BAR_DATA header of a purchase's tags. TR_PURC deletes and rewrites it on every save when the tag grid
 * holds any weight or amount (TR_PURC.cs:13297-13329); TR_PURC_HM on a TAG PURCHASE book when the line grid does
 * (TR_PURC_HM.cs:8155-8179). The voucher delete removes it (TR_PURC.cs:13893). BAR_DATA has no RE_TRFR column here,
 * so the desktop's RE_TRFR flag (:13317-13324) is not stored (desktop-adaptations.md).
 */
export function purchaseBarDataRow(input: {
  key: Record<string, unknown>;
  vchDate: unknown;
  vchTime: unknown;
  empCode: unknown;
  vchDesc: unknown;
  mainUser: unknown;
}): Record<string, unknown> {
  return {
    ...input.key,
    VCH_DATE: input.vchDate,
    STK_IT_CODE: '',
    VCH_TIME: input.vchTime,
    EMP_CODE: text(input.empCode).slice(0, 3),
    VCH_DESC: text(input.vchDesc),
    DATA_TRFR: 'N',
    MAIN_USER: text(input.mainUser) || null,
  };
}

/** The tag-grid totals test of TR_PURC.cs:13304 / TR_PURC_HM.cs:8162 over the lines that carry the tags. */
export function purchaseTagsHaveContent(
  lines: ReadonlyArray<{
    grossWt?: unknown;
    pcs?: unknown;
    mrp?: unknown;
    otherAmount?: unknown;
    metal: number;
    labour: number;
  }>,
): boolean {
  return lines.some(
    (l) =>
      num(l.mrp) !== 0 ||
      num(l.grossWt) + num(l.pcs) + l.metal + l.labour + num(l.otherAmount) !== 0,
  );
}

/** The BAR_DATA rows of a purchase save: one header when it has tags whose lines hold content, else none. */
export function purchaseBarDataRows(
  hasTags: boolean,
  computed: ReadonlyArray<{
    in: { tagNo?: unknown; grossWt?: unknown; pcs?: unknown; mrp?: unknown; otherAmount?: unknown };
    calc: { metal: number; labour: number };
  }>,
  header: Parameters<typeof purchaseBarDataRow>[0],
): Record<string, unknown>[] {
  const tagged = computed
    .filter((c) => !!text(c.in.tagNo))
    .map((c) => ({ ...c.in, metal: c.calc.metal, labour: c.calc.labour }));
  return hasTags && purchaseTagsHaveContent(tagged) ? [purchaseBarDataRow(header)] : [];
}
/**
 * B15: TR_KR_ISU refuses a loose (untagged) return row on a new voucher when `MsNegativeStkSale = 'N'` and its gross
 * weight is above the item's loose stock at the voucher date (TR_KR_ISU.cs:3917-3920). The stock is the signed gross
 * of MAIN_STOCK rows with TAG_NO 'N' for the company, location and year, dated on or before the voucher
 * (ItmStk, :7028-7043), formatted to three decimals. The check is per row, as the desktop's.
 */
export async function assertReturnLooseStockTx(
  tx: any,
  scope: VoucherScope & { coYear: string },
  vchDate: string,
  lines: ReadonlyArray<{ itCode?: unknown; tagNo?: unknown; grossWt?: unknown }>,
): Promise<void> {
  for (const line of lines) {
    if (text(line.tagNo)) continue;
    const itCode = text(line.itCode);
    if (!itCode) continue;
    const rows: Array<{ gwt: unknown }> = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_GWT",0)
                               ELSE -coalesce("ITM_GWT",0) END),0)::numeric(18,3)::text AS gwt
         FROM ${yearStockRowsSql({ tenant: '$1', company: '$2', location: '$3', year: '$4' }, { tags: false })} y
        WHERE "IT_CODE"=$5
          AND "VCH_DATE"::date <= $6::date AND btrim(coalesce("TAG_NO"::text,''))='N'`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      itCode,
      vchDate,
    );
    const stock = Number(rows[0]?.gwt ?? 0);
    if (num(line.grossWt) > stock) {
      throw new PurchaseValidationError(
        `Negative Stock is Not Allow Curent Stock = ${stock.toFixed(3)} `,
      );
    }
  }
}

/**
 * G01 / G05: the employee the screen proposes on a new voucher. With `MsEmpAsUser = 'Y'` (CO_SET_NEW.EMP_AS_USER,
 * MS_OPNCOMP.cs:999) the desktop reads the employee whose EMP_MAST.USER_NAME is the logged-in user
 * (MS_OPNCOMP.cs:1438-1446) and puts it in the Employee box when the form opens (TR_PURC.cs:12083-12087,
 * TR_KR_ISU.cs:4580-4584). Nothing is proposed otherwise.
 */
export async function employeeForUserTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  user: string,
): Promise<{ empCode: string; empName: string } | null> {
  const flags: Array<{ flag: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_AS_USER" AS flag FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  if (text(flags[0]?.flag).toUpperCase() !== 'Y') return null;
  const rows: Array<{ EMP_CODE: unknown; EMP_NAME: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_CODE","EMP_NAME" FROM "EMP_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim(coalesce("USER_NAME"::text,''))=$3
      ORDER BY "EMP_CODE" LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    text(user),
  );
  const row = rows[0];
  return row ? { empCode: text(row.EMP_CODE), empName: text(row.EMP_NAME) } : null;
}

/**
 * U14: the narration F1 help of TR_PURC and TR_KR_ISU (tVchDesc_KeyDown, TR_PURC.cs:14857-14869, TR_KR_ISU.cs:6043):
 * the distinct non-blank VCH_DESC values shorter than `MsVchDescHelpLenth` (CO_SET_NEW.VCH_DESC_HELP_LENT, 25 when
 * 0, MS_OPNCOMP.cs:995, :1196-1198), in order. The web reads PR_DATA of the session company for both forms; the
 * desktop reads every company's rows, and the return form reads KR_DATA (desktop-adaptations.md).
 */
async function purchaseNarrationsTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<string[]> {
  const settings: Array<{ len: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "VCH_DESC_HELP_LENT" AS len FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const length = Math.trunc(num(settings[0]?.len)) || 25;
  const rows: Array<{ desc: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "VCH_DESC" AS "desc" FROM "PR_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND coalesce("VCH_DESC",'') <> ''
        AND length("VCH_DESC") < $3
      GROUP BY "VCH_DESC" ORDER BY "VCH_DESC" LIMIT 500`,
    scope.tenantId,
    scope.coCode,
    length,
  );
  return rows.map((row) => text(row.desc));
}

/**
 * B113: the tax row's F1 help of TR_PURC and TR_KR_ISU (TR_PURC.cs:15211, TR_KR_ISU.cs:6396): every TAX_MAST parent
 * row (SR_NO 0) of the company by code, with its name and rate. The screen sends the picked CODE, so two masters at
 * one rate are told apart (resolveTaxPolicyTx resolves by code).
 */
async function purchaseTaxCodesTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<Array<{ code: string; name: string; pct: number }>> {
  const rows: Array<{ code: unknown; name: unknown; pct: unknown }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT ON (btrim("TAX_CODE"::text)) btrim("TAX_CODE"::text) AS code,"TAX_NAME" AS name,
            coalesce("TAX_PRC",0)::float8 AS pct
       FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND coalesce("SR_NO",0)=0
      ORDER BY btrim("TAX_CODE"::text)`,
    scope.tenantId,
    scope.coCode,
  );
  return rows.map((r) => ({ code: text(r.code), name: text(r.name), pct: num(r.pct) }));
}

/** CO_MAST.CO_SNAME = 'UAE' (DC_Main.MCo_SName, MS_OPNCOMP.cs:472). */
export async function companyIsUaeTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<boolean> {
  const rows: Array<{ sname: string }> = await tx.$queryRawUnsafe(
    `SELECT upper(btrim(coalesce("CO_SNAME",''))) sname FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return rows[0]?.sname === 'UAE';
}

type ColumnSetup = Record<string, { caption: string; shown: boolean }>;

/** `GET /purchases/entry-helps` and `GET /purchase-returns/entry-helps`: the three helps in one read transaction. */
export function purchaseEntryHelps(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  user: string,
): Promise<{
  employee: { empCode: string; empName: string } | null;
  narrations: string[];
  taxes: Array<{ code: string; name: string; pct: number }>;
  /** The Rate UnFix box shows only for a UAE company (TR_PURC_HM.cs:3703 Visible = false, :6941-6944 Visible = true). */
  rateUnfixOffered: boolean;
  /** Column Setup of the Purchase item grid, COL_MAST BOOK_NAME 'PURC_AC' (TR_PURC.cs:6266-6290), by upper-cased name. */
  columns: ColumnSetup;
  /** The same of the tag grid and its stone grid, 'TAG_DETL' and 'TAG_IDTL' (TR_PURC.cs:7691-7700, :8618-8630). */
  tagColumns: ColumnSetup;
  tagStoneColumns: ColumnSetup;
}> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => ({
    employee: await employeeForUserTx(tx, scope, user),
    narrations: await purchaseNarrationsTx(tx, scope),
    taxes: await purchaseTaxCodesTx(tx, scope),
    rateUnfixOffered: await companyIsUaeTx(tx, scope),
    columns: await withLotColumnsTx(tx, scope, await purchaseColumnSetupTx(tx, scope, 'PURC_AC')),
    tagColumns: await purchaseColumnSetupTx(tx, scope, 'TAG_DETL'),
    tagStoneColumns: await purchaseColumnSetupTx(tx, scope, 'TAG_IDTL'),
  }));
}

/**
 * LotNo stands in the item grid only with CO_SET_NEW.PURC_LOT = Y and ItmLot only with ITM_WITH_LOT_STK = Y
 * (TR_PURC.cs:6078-6103); Column Setup can hide them, never show them (:6284-6287).
 */
async function withLotColumnsTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  columns: ColumnSetup,
): Promise<ColumnSetup> {
  const [set]: Array<{ lot: boolean; item: boolean }> = await tx.$queryRawUnsafe(
    `SELECT coalesce(bool_or("PURC_LOT"='Y'),false) AS lot, coalesce(bool_or("ITM_WITH_LOT_STK"='Y'),false) AS item
       FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
    scope.tenantId,
    scope.coCode,
  );
  const lot = (name: string, caption: string, on: boolean) => {
    const row = columns[name] ?? { caption, shown: true };
    return { [name]: { ...row, shown: on && row.shown } };
  };
  return {
    ...columns,
    ...lot('LOTNO', 'LotNo', set!.lot),
    ...lot('ITMLOT', 'ItmLot', set!.item),
  };
}

async function purchaseColumnSetupTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  book: 'PURC_AC' | 'TAG_DETL' | 'TAG_IDTL',
): Promise<ColumnSetup> {
  const rows: Array<{ name: unknown; caption: unknown; shown: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "COL_NAME" name,"COL_NEW_NAME" caption,"YES_NO" shown FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=$3`,
    scope.tenantId,
    scope.coCode,
    book,
  );
  return Object.fromEntries(
    rows.map((r) => [
      text(r.name).toUpperCase(),
      { caption: text(r.caption), shown: text(r.shown).toUpperCase() !== 'N' },
    ]),
  );
}
