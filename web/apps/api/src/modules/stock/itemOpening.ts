import { openingDataType, rowDataTypeSql } from '../auth/dataTypePolicy.js';
import {
  isItemOpeningType,
  itemOpeningRowSaved,
  round,
  toIsoDate,
  type ItemOpeningRow,
  type ItemOpeningTypeCode,
} from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { insertRowTx } from '../posting/posting.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { STOCK_CORRECTION_BOOK_NAME } from '../shared/carriedStock.js';
import { assertVoucherVersionTx, versionKeyOf, voucherVersionTx } from '../vouchers/version.js';

/**
 * Item Opening (desktop TR_ITM_OPBL, menu Master → Item Opening; MDI_FORM.cs:7690-7699 opens the form directly, with
 * no book help). The opening stock of loose (non-tag) items, one grid per metal type.
 *
 * The desktop keeps one opening per metal type in book '000', with the type letter as VCH_NO (TR_ITM_OPBL.cs:1414-1441):
 * - Enter on the metal type lists every item of that type (ITEM_MAST, ordered IT_TYPE, GR_CODE, IT_NAME) and fills each
 *   row from the item's ITM_OPBL row (DISPLAY_DATA, :1269-1370).
 * - Save deletes the type's ITM_OPBL rows and writes one row per grid row whose gross weight plus pieces is not zero,
 *   SR_NO = the grid row (so the numbers keep their gaps), then rewrites the stock rows (Ac_Stock.Itm_Opbl_Stk,
 *   Ac_Stock.cs:11-21) and the other-detail rows (Ac_Stock.Dm_Itm_Opbl_Detl, :734-741), and answers "Data Are Saved.".
 * - Delete removes the stock, other-detail and opening rows of the type (BtnDelete_Click, :1492-1517).
 *
 * Stock rows are dated the day before the year opens, VCH_TYPE 'ITOBL', BOOK_NAME 'ITM OPBL', AC_CODE '00000', with the
 * karigar columns copied from the item columns; there is no ledger effect and no BAR_DATA header.
 *
 * The type's rows carry a version token (N51, D17): the read returns `version`, and a save or delete must send it back
 * as `expectedVersion`, so two operators who opened the same type cannot overwrite each other. The desktop has no such
 * check: the later save wins.
 *
 * Two deliberate differences from the desktop, both recorded on the gap:
 * - DISPLAY_DATA reads ITM_OPBL with no year or book filter (:1286) and takes the first row, so an item's opening
 *   from another year can fill this year's grid and be saved into it. The web reads this year's book '000' rows.
 * - The desktop's stock and other-detail deletes cover every row of book '000' with the letter as voucher number; book
 *   '000' also holds Tag Opening's TAGOP rows (numeric voucher numbers), so the web deletes only the ITOBL rows.
 */
export const ITEM_OPENING_BOOK = '000';
const VCH_TYPE = 'ITOBL';
const STOCK_BOOK_NAME = 'ITM OPBL';
const OPENING_AC_CODE = '00000';
/** The desktop data type for a single-book company (MsDataType 'A'); the A/B split is an Advance-edition feature. */
/** The rows a save or delete of one type replaces; the version token is computed over them. */
const WRITE_SET = ['ITM_OPBL', 'MAIN_STOCK', 'DM_DATA'] as const;

export class ItemOpeningValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ItemOpeningValidationError';
  }
}

export interface ItemOpeningScope {
  dataType?: string;
  tenantId: string;
  coCode: string;
  lcCode?: string;
  coYear?: string;
}

/** One grid row: the item and its opening (every value 0 when the item has none). */
export interface ItemOpeningGridRow extends ItemOpeningRow {
  srNo: number;
  itCode: string;
  itName: string;
  rateType: string;
  itType: string;
  /** True when the row came from a saved ITM_OPBL row. */
  saved: boolean;
}

export interface ItemOpeningGrid {
  type: ItemOpeningTypeCode;
  /** The stock date: the day before the year opens. Null when the year has no opening date. */
  stockDate: string | null;
  rows: ItemOpeningGridRow[];
  /** The version token of the type's rows (N51); send it back as `expectedVersion`. */
  version: string;
}

/**
 * One grid row of a save: the cell values as the grid holds them. The desktop saves the cells (Conversion.Val of each
 * column, TR_ITM_OPBL.cs:1424-1440) without recomputing them: CommPassTotal runs as a cell is left (:887-925), so a row
 * reloaded and saved unchanged keeps its stored fine and amounts. The screen computes the cells with core's
 * itemOpeningRow; the server stores them in the grid's formats.
 */
export interface ItemOpeningSaveLine {
  itCode?: string;
  pcs?: number | string | null;
  grossWt?: number | string | null;
  netWt?: number | string | null;
  touch?: number | string | null;
  westPct?: number | string | null;
  fineWt?: number | string | null;
  rate?: number | string | null;
  amount?: number | string | null;
  lbrType?: string | null;
  lbrRate?: number | string | null;
  lbrAmt?: number | string | null;
  othAmt?: number | string | null;
  netAmt?: number | string | null;
}

export interface SaveItemOpeningInput {
  scope: ItemOpeningScope;
  type: string;
  /** The grid in row order; a row's position (1-based) becomes its SR_NO. */
  rows: ItemOpeningSaveLine[];
  /** The `version` returned when the grid was read. */
  expectedVersion: string;
  mainUser?: string;
}

const scopeOf = (s: ItemOpeningScope) => ({
  coCode: s.coCode,
  lcCode: s.lcCode ?? '01',
  coYear: s.coYear ?? '',
});
const text = (v: unknown) => String(v ?? '').trim();

/** Conversion.Val of a cell held in its grid format (MSG_LeaveCell, TR_ITM_OPBL.cs:887-925). */
function cell(value: unknown, places: number): number {
  const parsed = typeof value === 'number' ? value : Number(text(value) || 0);
  if (!Number.isFinite(parsed))
    throw new ItemOpeningValidationError(`not a number: ${text(value).slice(0, 20)}`);
  return round(parsed, places);
}

/** The cells of one grid row as the desktop saves them. */
export function itemOpeningCells(line: ItemOpeningSaveLine): ItemOpeningRow {
  return {
    pcs: cell(line.pcs, 0),
    grossWt: cell(line.grossWt, 3),
    netWt: cell(line.netWt, 3),
    touch: cell(line.touch, 2),
    westPct: cell(line.westPct, 2),
    fineWt: cell(line.fineWt, 3),
    rate: cell(line.rate, 2),
    amount: cell(line.amount, 2),
    lbrType: text(line.lbrType).slice(0, 1).toUpperCase(),
    lbrRate: cell(line.lbrRate, 2),
    lbrAmt: cell(line.lbrAmt, 2),
    othAmt: cell(line.othAmt, 2),
    netAmt: cell(line.netAmt, 2),
  };
}

function typeOf(raw: unknown): ItemOpeningTypeCode {
  const type = text(raw).slice(0, 1).toUpperCase();
  if (!isItemOpeningType(type))
    throw new ItemOpeningValidationError(DESKTOP_MESSAGES.ITEM_OPENING_METAL_TYPE_REQUIRED);
  return type;
}

const versionKey = (scope: ItemOpeningScope, type: string) => {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  return versionKeyOf(
    { tenantId: scope.tenantId, coCode, lcCode, coYear, coBook: ITEM_OPENING_BOOK },
    type,
  );
};

/**
 * Serialise saves and deletes of one company/location/year/type, so two cannot interleave their delete and insert,
 * then refuse a stale version before anything changes.
 */
async function lockTx(
  tx: any,
  scope: ItemOpeningScope,
  type: string,
  expectedVersion: string,
): Promise<void> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtext($1))',
    `item-opening:${scope.tenantId}:${coCode}:${lcCode}:${coYear}:${type}`,
  );
  await assertVoucherVersionTx(tx, WRITE_SET, versionKey(scope, type), expectedVersion);
}

/** The day before the year opens (MOp_dt.AddDays(-1)), or null when the year has no opening date. */
async function stockDateTx(tx: any, scope: ItemOpeningScope): Promise<Date | null> {
  const { coCode, coYear } = scopeOf(scope);
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT "OP_DATE"::text AS op FROM "YEAR_MAST" WHERE "CO_CODE"=$1 AND "CO_YEAR"=$2 LIMIT 1`,
    coCode,
    coYear,
  );
  const iso = toIsoDate(rows[0]?.op);
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

const isoDay = (d: Date | null) => (d ? toIsoDate(d) : null);

async function itemsTx(tx: any, coCode: string, type: string) {
  return (await tx.$queryRawUnsafe(
    `SELECT "IT_CODE" code, "IT_NAME" name, "IT_TYPE" it, "RATE_TYPE" rt, "OTH_DETL_POSTING" oth
       FROM "ITEM_MAST" WHERE "CO_CODE"=$1 AND "IT_TYPE"=$2
      ORDER BY "IT_TYPE", "GR_CODE", "IT_NAME", "IT_CODE"`,
    coCode,
    type,
  )) as Array<{ code: string; name: string; it: string; rt: string | null; oth: string | null }>;
}

/** Read the grid for one metal type (DISPLAY_DATA, TR_ITM_OPBL.cs:1269-1370). */
export async function getItemOpening(
  prisma: any,
  scope: ItemOpeningScope,
  typeRaw: string,
): Promise<ItemOpeningGrid> {
  const type = typeOf(typeRaw);
  const { coCode, lcCode, coYear } = scopeOf(scope);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const items = await itemsTx(tx, coCode, type);
    const saved: any[] = await tx.$queryRawUnsafe(
      `SELECT DISTINCT ON ("IT_CODE") "IT_CODE" code, "CARRIED_FROM" cf, coalesce("ITM_PCS",0)::float pcs, coalesce("ITM_GWT",0)::float gwt,
              coalesce("ITM_NWT",0)::float nwt, coalesce("ITM_TOUCH",0)::float touch,
              coalesce("ITM_WEST_PRC",0)::float west, coalesce("ITM_FINE",0)::float fine,
              coalesce("ITM_RATE",0)::float rate, coalesce("ITM_AMT",0)::float amt, coalesce("LBR_TYPE",'') lt,
              coalesce("LBR_RATE",0)::float lr, coalesce("LBR_AMT",0)::float la, coalesce("OTH_AMT",0)::float oa,
              coalesce("NET_AMT",0)::float na
         FROM "ITM_OPBL"
        WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND ${rowDataTypeSql()}=$5
        ORDER BY "IT_CODE", "SR_NO", row_id`,
      coCode,
      lcCode,
      coYear,
      ITEM_OPENING_BOOK,
      openingDataType(scope.dataType),
    );
    const byCode = new Map(saved.map((r) => [String(r.code), r]));
    const rows = items.map((item, index): ItemOpeningGridRow => {
      const r = byCode.get(String(item.code));
      return {
        srNo: index + 1,
        itCode: String(item.code),
        itName: String(item.name ?? ''),
        rateType: text(item.rt),
        itType: text(item.it),
        // A carried item taken off the opening keeps a row of zeros (emptyCarriedRowsTx): on the grid it has no opening.
        saved:
          Boolean(r) && (!r.cf || [r.pcs, r.gwt, r.nwt, r.amt, r.na].some((v) => Number(v) !== 0)),
        // A saved row shows as stored: the grid reloads the columns, it does not recompute them.
        pcs: r ? Number(r.pcs) : 0,
        grossWt: r ? Number(r.gwt) : 0,
        netWt: r ? Number(r.nwt) : 0,
        touch: r ? Number(r.touch) : 0,
        westPct: r ? Number(r.west) : 0,
        fineWt: r ? Number(r.fine) : 0,
        rate: r ? Number(r.rate) : 0,
        amount: r ? Number(r.amt) : 0,
        lbrType: r ? text(r.lt) : '',
        lbrRate: r ? Number(r.lr) : 0,
        lbrAmt: r ? Number(r.la) : 0,
        othAmt: r ? Number(r.oa) : 0,
        netAmt: r ? Number(r.na) : 0,
      };
    });
    return {
      type,
      stockDate: isoDay(await stockDateTx(tx, scope)),
      rows,
      version: await voucherVersionTx(tx, WRITE_SET, versionKey(scope, type)),
    };
  });
}

/** The figures of an item opening its stock row holds, in MAIN_STOCK's column order. */
interface OpeningFigures {
  pcs: number;
  gwt: number;
  nwt: number;
  fine: number;
  amt: number;
  lbr: number;
  oth: number;
  net: number;
}
const FIGURES: readonly (keyof OpeningFigures)[] = [
  'pcs',
  'gwt',
  'nwt',
  'fine',
  'amt',
  'lbr',
  'oth',
  'net',
];
const NO_FIGURES: OpeningFigures = {
  pcs: 0,
  gwt: 0,
  nwt: 0,
  fine: 0,
  amt: 0,
  lbr: 0,
  oth: 0,
  net: 0,
};

/**
 * New minus carried as stock rows: one '+' row, one '-' row when some figure went down, both when they moved in opposite
 * directions, none when they agree.
 */
export function openingCorrection(
  now: OpeningFigures,
  carried: OpeningFigures,
): Array<{ sign: '+' | '-'; figures: OpeningFigures }> {
  const change = (key: keyof OpeningFigures) => round(now[key] - carried[key], 3);
  return (['+', '-'] as const)
    .map((sign) => ({
      sign,
      figures: Object.fromEntries(
        FIGURES.map((key) => [key, Math.max(0, sign === '+' ? change(key) : -change(key))]),
      ) as unknown as OpeningFigures,
    }))
    .filter((row) => FIGURES.some((key) => row.figures[key] !== 0));
}

/**
 * The type's rows carried by Balance TrFr (ITM_OPBL.CARRIED_FROM) with the figures the carry gave them: ITM_OPBL's less
 * the corrections made since (shared/carriedStock.ts). Only the session's opening data type: Balance TrFr carries item
 * stock as 'A' (BtmSchm.cs:2921-3002), so a B session's own opening is not marked carried because of A's carried rows.
 */
async function carriedRowsTx(
  tx: any,
  scope: ItemOpeningScope,
  type: string,
): Promise<Map<string, { from: string; srNo: number; carried: OpeningFigures }>> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const key = `"CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5 AND ${rowDataTypeSql()}=$6`;
  const signed = (column: string) =>
    `sum(CASE WHEN "ITM_SIGN"='-' THEN -1 ELSE 1 END * coalesce("${column}",0))`;
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT o."IT_CODE" it, o."CARRIED_FROM" cf, coalesce(o."SR_NO",0)::int sr,
            (coalesce(o."ITM_PCS",0)-coalesce(c.pcs,0))::float pcs, (coalesce(o."ITM_GWT",0)-coalesce(c.gwt,0))::float gwt,
            (coalesce(o."ITM_NWT",0)-coalesce(c.nwt,0))::float nwt, (coalesce(o."ITM_FINE",0)-coalesce(c.fine,0))::float fine,
            (coalesce(o."ITM_AMT",0)-coalesce(c.amt,0))::float amt, (coalesce(o."LBR_AMT",0)-coalesce(c.lbr,0))::float lbr,
            (coalesce(o."OTH_AMT",0)-coalesce(c.oth,0))::float oth, (coalesce(o."NET_AMT",0)-coalesce(c.net,0))::float net
       FROM (SELECT * FROM "ITM_OPBL" WHERE ${key} AND "CARRIED_FROM" IS NOT NULL) o
       LEFT JOIN (SELECT "IT_CODE", ${signed('ITM_PCS')} pcs, ${signed('ITM_GWT')} gwt, ${signed('ITM_NWT')} nwt,
                         ${signed('ITM_FINE')} fine, ${signed('ITM_AMT')} amt, ${signed('LBR_AMT')} lbr,
                         ${signed('OTH_AMT')} oth, ${signed('NET_AMT')} net
                    FROM "MAIN_STOCK" WHERE ${key} AND "BOOK_NAME"='${STOCK_CORRECTION_BOOK_NAME}'
                   GROUP BY "IT_CODE") c ON c."IT_CODE"=o."IT_CODE"`,
    coCode,
    lcCode,
    coYear,
    ITEM_OPENING_BOOK,
    type,
    openingDataType(scope.dataType),
  );
  return new Map(
    rows.map((r) => [
      String(r.it),
      {
        from: String(r.cf),
        srNo: Number(r.sr),
        carried: Object.fromEntries(
          FIGURES.map((f) => [f, round(Number(r[f]), 3)]),
        ) as unknown as OpeningFigures,
      },
    ]),
  );
}

async function deleteTypeTx(tx: any, scope: ItemOpeningScope, type: string): Promise<number> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const base = `"CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`;
  // Every table is scoped to the session's opening type, blank or NULL read as 'A'. DM_DATA's DATA_TYPE is web-only
  // (migration 20261126100000): the desktop deletes these rows by book and type letter alone (TR_ITM_OPBL.cs:1456,
  // :1511), which would let one data type destroy the other's other-detail rows.
  const where = `${base} AND ${rowDataTypeSql()}=$6`;
  const args = [coCode, lcCode, coYear, ITEM_OPENING_BOOK, type, openingDataType(scope.dataType)];
  await tx.$executeRawUnsafe(
    `DELETE FROM "MAIN_STOCK" WHERE ${where} AND "VCH_TYPE"='${VCH_TYPE}'`,
    ...args,
  );
  await tx.$executeRawUnsafe(
    `DELETE FROM "DM_DATA" WHERE ${where} AND "BOOK_NAME"='${VCH_TYPE}'`,
    ...args,
  );
  return Number(await tx.$executeRawUnsafe(`DELETE FROM "ITM_OPBL" WHERE ${where}`, ...args));
}

const figuresOf = (row: ItemOpeningRow): OpeningFigures => ({
  pcs: row.pcs,
  gwt: row.grossWt,
  nwt: row.netWt,
  fine: row.fineWt,
  amt: row.amount,
  lbr: row.lbrAmt,
  oth: row.othAmt,
  net: row.netAmt,
});

/**
 * One stock row of an item opening. Ac_Stock.Itm_Opbl_Stk (NextDm Ac_Stock.cs:15, :17): SR_NO = the line's SR_NO, ISR_NO 1
 * for data type A and 2 for B (the unified copy swaps the two; the desktop's own rows, 72 in the migrated data, follow
 * NextDm). `correction` marks the rows of a changed carried opening (web-only, ISR_NO 3 and 4).
 */
function openingStockRow(
  scope: ItemOpeningScope,
  type: string,
  line: { srNo: number; itCode: string; touch: number; rate: number },
  stockDate: Date | null,
  mainUser: string,
  { sign, figures: f }: { sign: '+' | '-'; figures: OpeningFigures },
  correction = false,
): Record<string, unknown> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const dataType = openingDataType(scope.dataType);
  return {
    CO_CODE: coCode,
    LC_CODE: lcCode,
    CO_YEAR: coYear,
    CO_BOOK: ITEM_OPENING_BOOK,
    VCH_NO: type,
    SR_NO: line.srNo,
    ISR_NO: correction ? (sign === '+' ? 3 : 4) : dataType === 'B' ? 2 : 1,
    VCH_DATE: stockDate,
    STK_DATE: isoDay(stockDate),
    VCH_TYPE,
    BOOK_NAME: correction ? STOCK_CORRECTION_BOOK_NAME : STOCK_BOOK_NAME,
    AC_CODE: OPENING_AC_CODE,
    IT_CODE: line.itCode,
    TAG_NO: 'N',
    VCH_SRNO: 0,
    TBL_CODE: '',
    TR_TYPE: 'P',
    ITM_SIGN: sign,
    ITM_QTY: f.pcs,
    ITM_PCS: f.pcs,
    ITM_GWT: f.gwt,
    ITM_NWT: f.nwt,
    ITM_TOUCH: line.touch,
    ITM_WEST: 0,
    ITM_FINE: f.fine,
    ITM_RATE: line.rate,
    ITM_AMT: f.amt,
    LBR_RATE: 0,
    LBR_AMT: f.lbr,
    OTH_AMT: f.oth,
    ITM_MRP: 0,
    NET_AMT: f.net,
    KR_NWT: f.nwt,
    KR_TOUCH: line.touch,
    KR_WEST: 0,
    KR_FINE: f.fine,
    KR_LBR_AMT: f.lbr,
    KR_OTH_AMT: f.oth,
    KR_COST: f.net,
    EMP_CODE: '',
    ENTRY_TIME: stockDate,
    MAIN_USER: mainUser,
    DATA_TYPE: dataType,
    DESIGN_NO: '',
    ITM_SIZE: '',
    ITM_DESC: '',
    GHT_PRC: 0,
  };
}

/** Post new minus carried for one carried item (IOP-032); `row` null empties it. */
async function postCorrectionTx(
  tx: any,
  scope: ItemOpeningScope,
  type: string,
  itCode: string,
  srNo: number,
  row: ItemOpeningRow | null,
  carried: OpeningFigures,
  mainUser: string,
): Promise<void> {
  const changes = openingCorrection(row ? figuresOf(row) : NO_FIGURES, carried);
  if (!changes.length) return;
  const stockDate = await stockDateTx(tx, scope);
  if (!stockDate)
    throw new ItemOpeningValidationError(
      `year ${scopeOf(scope).coYear || '(none)'} has no opening date; open the company year first`,
    );
  const line = { srNo, itCode, touch: row?.touch ?? 0, rate: row?.rate ?? 0 };
  for (const change of changes)
    await insertRowTx(
      tx,
      'MAIN_STOCK',
      scope.tenantId,
      openingStockRow(scope, type, line, stockDate, mainUser, change, true),
    );
}

/** Carried items taken off the opening: a row of zeros that keeps the marker, and the correction down to zero. */
async function emptyCarriedRowsTx(
  tx: any,
  scope: ItemOpeningScope,
  type: string,
  items: Map<string, { from: string; srNo: number; carried: OpeningFigures }>,
  mainUser: string,
): Promise<void> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  for (const [itCode, item] of items) {
    await insertRowTx(tx, 'ITM_OPBL', scope.tenantId, {
      CO_CODE: coCode,
      LC_CODE: lcCode,
      CO_YEAR: coYear,
      CO_BOOK: ITEM_OPENING_BOOK,
      VCH_NO: type,
      SR_NO: item.srNo,
      IT_CODE: itCode,
      ITM_PCS: 0,
      ITM_GWT: 0,
      ITM_NWT: 0,
      ITM_TOUCH: 0,
      ITM_FINE: 0,
      ITM_RATE: 0,
      ITM_AMT: 0,
      LBR_RATE: 0,
      LBR_AMT: 0,
      OTH_AMT: 0,
      NET_AMT: 0,
      MAIN_USER: mainUser,
      DATA_TYPE: openingDataType(scope.dataType),
      DATA_TRFR: 'Y',
      CARRIED_FROM: item.from,
    });
    await postCorrectionTx(tx, scope, type, itCode, item.srNo, null, item.carried, mainUser);
  }
}

/** Save the grid of one metal type (BtnSave_Click, TR_ITM_OPBL.cs:1380-1490). */
export async function saveItemOpening(
  prisma: any,
  input: SaveItemOpeningInput,
): Promise<ItemOpeningGrid> {
  const type = typeOf(input.type);
  if (!Array.isArray(input.rows)) throw new ItemOpeningValidationError('rows must be a list');
  const { coCode, lcCode, coYear } = scopeOf(input.scope);
  const mainUser = input.mainUser ?? 'system';
  await withTxBudget(prisma, input.scope.tenantId, 'voucher', async (tx: any) => {
    await lockTx(tx, input.scope, type, input.expectedVersion);
    const items = new Map((await itemsTx(tx, coCode, type)).map((i) => [String(i.code), i]));
    const lines: Array<{ srNo: number; itCode: string; row: ItemOpeningRow; oth: boolean }> = [];
    input.rows.forEach((line, index) => {
      const itCode = text(line?.itCode).toUpperCase();
      const row = itemOpeningCells(line ?? {});
      if (!itemOpeningRowSaved(row)) return;
      // The desktop saves such a row with a blank IT_CODE (TR_ITM_OPBL.cs:1420-1424); the web refuses it instead of
      // writing stock for no item.
      if (!itCode) throw new ItemOpeningValidationError(`row ${index + 1}: item code is required`);
      const item = items.get(itCode);
      if (!item)
        throw new ItemOpeningValidationError(
          `item ${itCode} is not a ${type} item in this company`,
        );
      lines.push({
        srNo: index + 1,
        itCode,
        row,
        oth: text(item.oth).toUpperCase() === 'Y',
      });
    });
    const stockDate = lines.length ? await stockDateTx(tx, input.scope) : null;
    if (lines.length && !stockDate)
      throw new ItemOpeningValidationError(
        `year ${coYear || '(none)'} has no opening date; open the company year first`,
      );
    // An item carried by Balance TrFr (ITM_OPBL.CARRIED_FROM) is already in stock through the closing year's MAIN_STOCK,
    // which the web reads across years. Its row keeps the marker with the figures typed, and only new minus carried is
    // posted (shared/carriedStock.ts); a carried item whose row is emptied keeps a row of zeros, so it stays corrected.
    const carried = await carriedRowsTx(tx, input.scope, type);
    await deleteTypeTx(tx, input.scope, type);
    const key = {
      CO_CODE: coCode,
      LC_CODE: lcCode,
      CO_YEAR: coYear,
      CO_BOOK: ITEM_OPENING_BOOK,
      VCH_NO: type,
    };
    for (const { srNo, itCode, row } of lines) {
      await insertRowTx(tx, 'ITM_OPBL', input.scope.tenantId, {
        ...key,
        SR_NO: srNo,
        IT_CODE: itCode,
        ITM_PCS: row.pcs,
        ITM_GWT: row.grossWt,
        ITM_NWT: row.netWt,
        ITM_TOUCH: row.touch,
        ITM_WEST_PRC: row.westPct,
        ITM_FINE: row.fineWt,
        ITM_RATE: row.rate,
        ITM_AMT: row.amount,
        LBR_TYPE: row.lbrType,
        LBR_RATE: row.lbrRate,
        LBR_AMT: row.lbrAmt,
        OTH_AMT: row.othAmt,
        NET_AMT: row.netAmt,
        MAIN_USER: mainUser,
        DATA_TYPE: openingDataType(input.scope.dataType),
        // The save leaves DATA_TRFR to the column default 'Y' (MS_UPDATE.cs:21658); the migrated rows all hold 'Y'.
        DATA_TRFR: 'Y',
        ...(carried.has(itCode) ? { CARRIED_FROM: carried.get(itCode)!.from } : {}),
      });
    }
    await emptyCarriedRowsTx(
      tx,
      input.scope,
      type,
      new Map([...carried].filter(([itCode]) => !lines.some((l) => l.itCode === itCode))),
      mainUser,
    );
    for (const { srNo, itCode, row, oth } of lines) {
      const from = carried.get(itCode);
      if (from) {
        await postCorrectionTx(tx, input.scope, type, itCode, srNo, row, from.carried, mainUser);
        continue;
      }
      await insertRowTx(
        tx,
        'MAIN_STOCK',
        input.scope.tenantId,
        openingStockRow(
          input.scope,
          type,
          { srNo, itCode, touch: row.touch, rate: row.rate },
          stockDate,
          mainUser,
          {
            sign: '+',
            figures: figuresOf(row),
          },
        ),
      );
      if (!oth) continue;
      // Ac_Stock.Dm_Itm_Opbl_Detl (Ac_Stock.cs:734-741): only items posting other details (OTH_DETL_POSTING 'Y').
      await insertRowTx(tx, 'DM_DATA', input.scope.tenantId, {
        ...key,
        MAIN_SRNO: 1,
        SR_NO: srNo,
        // DM_DATA's key ends in MAIN_SRNO, SR_NO, ISR_NO, so A's and B's row for the same grid row would collide. A keeps
        // the desktop's ISR_NO 1 (Ac_Stock.cs:734-741); B writes 2 (web-only, so both types can hold an opening).
        ISR_NO: openingDataType(input.scope.dataType) === 'B' ? 2 : 1,
        VCH_DATE: stockDate,
        ENTRY_TYPE: 'L',
        BOOK_NAME: VCH_TYPE,
        AC_CODE: OPENING_AC_CODE,
        IT_CODE: itCode,
        DM_CODE: itCode,
        DM_ORIGIN: '',
        DM_REMARK: '',
        DM_SIZE: '',
        DM_COLOR: '',
        DM_LOT_NO: '',
        DM_PCS: row.pcs,
        DM_WT: row.grossWt,
        DM_SIGN: '+',
        DM_RATE: row.rate,
        DM_AMT: row.amount,
        EMP_CODE: '',
        TAG_NO: 'N',
        VCH_SRNO: 0,
        MAIN_IT_CODE: '',
        INOUT_TYPE: 'P',
        TBL_CODE: '',
        DATA_TYPE: openingDataType(input.scope.dataType),
      });
    }
  });
  return getItemOpening(prisma, input.scope, type);
}

/** Delete the opening of one metal type (BtnDelete_Click, TR_ITM_OPBL.cs:1492-1517). */
export async function deleteItemOpening(
  prisma: any,
  scope: ItemOpeningScope,
  typeRaw: string,
  expectedVersion: string,
  deleteUser = 'system',
): Promise<{ type: ItemOpeningTypeCode; deleted: number }> {
  const type = text(typeRaw).slice(0, 1).toUpperCase();
  if (!isItemOpeningType(type))
    throw new ItemOpeningValidationError(DESKTOP_MESSAGES.ITEM_SELECT_FOR_DELETE);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await lockTx(tx, scope, type, expectedVersion);
    const carried = await carriedRowsTx(tx, scope, type);
    const deleted = await deleteTypeTx(tx, scope, type);
    await emptyCarriedRowsTx(tx, scope, type, carried, deleteUser);
    return { type, deleted };
  });
}
