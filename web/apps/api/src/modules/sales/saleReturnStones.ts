import type { VoucherScope } from '../vouchers/numbering.js';
import { stonesByLine } from './saleResiduals.js';

/**
 * The stones of a Sales Return (NextDm TR_SALE_RTN.cs).
 *
 * - Items given: the stone grid of the top row is saved to SL_IDTL (:14486-14638), SR_NO the row number.
 * - Items taken back: the stone grid of the "Receive Item" row is saved to BAR_IDTL (:13604-13774) under the returned
 *   piece's own tag number and id, SR_NO the row's OLD_SRNO (column 50), so the next sale of the piece finds its stones.
 * - A row is written when Pcs + Gwt + NetAmt is not 0; ENTRY_TYPE 'S', ISR_NO 1..n within its line.
 * - Dm_Sale_Return_Detl (Ac_Stock.cs:777-782, called :13358-13362) copies both to the diamond stock DM_DATA for a stone
 *   item with OTH_DETL_POSTING 'Y': given MAIN_SRNO 1 '-' 'S', taken back MAIN_SRNO 2 '+' 'I'.
 *
 * Purchase and Wh Sales write DM_DATA by their own statements (Ac_Stock.cs has one per form).
 */
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);

/** One line of either grid with the stones to write. */
export interface ReturnStoneLine {
  /** SL_IDTL / BAR_IDTL SR_NO. */
  srNo: number;
  tagNo: string;
  vchSrno: number;
  itCode: string;
  tblCode: unknown;
  stones: readonly Row[];
}

export const returnStoneKept = (stone: Row): boolean =>
  n(stone.IT_PCS) + n(stone.IT_GWT) + n(stone.IT_NET_AMT) !== 0;

export interface ReturnStoneHeader {
  key: Row;
  vchDate: unknown;
  hdVchNo: string;
  acCode: string;
  vchType: string;
  inout: string;
  bookName: string;
  mainUser: string;
}

/** The SL_IDTL ('given') or BAR_IDTL ('returned') rows; BAR_IDTL has no HD_VCH_NO. */
export function returnStoneRows(
  side: 'given' | 'returned',
  h: ReturnStoneHeader,
  lines: readonly ReturnStoneLine[],
): Row[] {
  return lines.flatMap((line) =>
    line.stones.filter(returnStoneKept).map((s, index) => ({
      ...h.key,
      ...(side === 'given' ? { HD_VCH_NO: h.hdVchNo } : {}),
      VCH_DATE: h.vchDate,
      AC_CODE: h.acCode,
      VCH_TYPE: h.vchType,
      INOUT_TYPE: text(h.inout).slice(0, 1) || 'I',
      ENTRY_TYPE: 'S',
      BOOK_NAME: h.bookName,
      SR_NO: line.srNo,
      TAG_NO: line.tagNo,
      VCH_SRNO: line.vchSrno,
      ISR_NO: index + 1,
      IT_CODE: text(s.IT_CODE),
      DM_CODE: text(s.DM_CODE),
      DM_NAME: text(s.DM_NAME),
      DM_COLOR: text(s.DM_COLOR),
      DM_SIZE: text(s.DM_SIZE),
      DM_ORIGIN: text(s.DM_ORIGIN),
      DM_REMARK: text(s.DM_REMARK),
      DM_SFNO: text(s.DM_SFNO),
      IT_PCS: n(s.IT_PCS),
      IT_GWT: n(s.IT_GWT),
      KR_WT: n(s.KR_WT),
      IT_CON_PRC: n(s.IT_CON_PRC),
      IT_RATE_TYPE: text(s.IT_RATE_TYPE).slice(0, 1),
      IT_RATE: n(s.IT_RATE),
      IT_AMT: n(s.IT_AMT),
      IT_LBR_RATE: n(s.IT_LBR_RATE),
      IT_LBR_AMT: n(s.IT_LBR_AMT),
      IT_NET_AMT: n(s.IT_NET_AMT),
      IT_CON_WT: n(s.IT_CON_WT),
      IT_TYPE: text(s.IT_TYPE).slice(0, 1),
      MAIN_USER: text(h.mainUser).slice(0, 15),
    })),
  );
}

/** The DM_DATA rows of one side, from the stone rows just built and the lines they belong to. */
export async function returnDiamondRowsTx(
  tx: any,
  scope: VoucherScope,
  side: 'given' | 'returned',
  h: ReturnStoneHeader,
  rows: readonly Row[],
  lines: readonly ReturnStoneLine[],
): Promise<Row[]> {
  if (!rows.length) return [];
  const posted: Array<{ code: unknown }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT btrim("IT_CODE"::text) AS code FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"::text=ANY($3::text[])
        AND upper(btrim(coalesce("OTH_DETL_POSTING"::text,'')))='Y'`,
    scope.tenantId,
    scope.coCode,
    [...new Set(rows.map((row) => text(row.IT_CODE)))],
  );
  const posting = new Set(posted.map((row) => text(row.code)));
  return rows
    .filter((row) => posting.has(text(row.IT_CODE)))
    .map((row) => {
      const line = lines.find((l) => l.srNo === row.SR_NO && l.vchSrno === row.VCH_SRNO);
      return {
        ...h.key,
        MAIN_SRNO: side === 'given' ? 1 : 2,
        SR_NO: row.SR_NO,
        ISR_NO: row.ISR_NO,
        VCH_DATE: h.vchDate,
        ENTRY_TYPE: 'S',
        BOOK_NAME: h.vchType,
        AC_CODE: h.acCode,
        IT_CODE: row.IT_CODE,
        DM_CODE: row.DM_CODE,
        DM_ORIGIN: row.DM_ORIGIN,
        DM_REMARK: row.DM_REMARK,
        DM_SIZE: row.DM_SIZE,
        DM_COLOR: row.DM_COLOR,
        DM_LOT_NO: '',
        DM_PCS: row.IT_PCS,
        DM_WT: row.IT_GWT,
        DM_SIGN: side === 'given' ? '-' : '+',
        DM_RATE: row.IT_RATE,
        DM_AMT: row.IT_AMT,
        EMP_CODE: '',
        TAG_NO: text(row.TAG_NO) || 'N',
        VCH_SRNO: row.VCH_SRNO,
        MAIN_IT_CODE: line?.itCode ?? '',
        INOUT_TYPE: side === 'given' ? 'S' : 'I',
        TBL_CODE: line?.tblCode ?? null,
      };
    });
}

/** The columns the stone grid carries, and the item's name beside its code. */
const STONE_SELECT = `s."SR_NO",s."ISR_NO",s."TAG_NO",coalesce(s."VCH_SRNO",0)::float "VCH_SRNO",s."IT_CODE",i."IT_NAME",
  s."IT_TYPE",s."DM_CODE",s."DM_NAME",s."DM_COLOR",s."DM_SIZE",s."DM_ORIGIN",s."DM_REMARK",s."DM_SFNO",
  s."IT_PCS"::float "IT_PCS",s."IT_GWT"::float "IT_GWT",s."KR_WT"::float "KR_WT",s."IT_CON_PRC"::float "IT_CON_PRC",
  s."IT_RATE_TYPE",s."IT_RATE"::float "IT_RATE",s."IT_AMT"::float "IT_AMT",s."IT_LBR_RATE"::float "IT_LBR_RATE",
  s."IT_LBR_AMT"::float "IT_LBR_AMT",s."IT_NET_AMT"::float "IT_NET_AMT",s."IT_CON_WT"::float "IT_CON_WT"`;
const ITEM_JOIN = `LEFT JOIN "ITEM_MAST" i ON i.tenant_id=s.tenant_id AND i."CO_CODE"=s."CO_CODE" AND i."IT_CODE"=s."IT_CODE"`;

/** A stone row as the grid holds it: the row's own keys are the line's, so they are left out. */
function gridStone(row: Row): Row {
  const { SR_NO: _sr, TAG_NO: _tag, VCH_SRNO: _id, ...stone } = row;
  return stone;
}

/** Every stone row of one voucher. */
export async function voucherStonesTx(
  tx: any,
  table: 'SL_IDTL' | 'BAR_IDTL',
  scope: VoucherScope,
  voucherNo: string,
): Promise<Row[]> {
  return tx.$queryRawUnsafe(
    `SELECT ${STONE_SELECT} FROM "${table}" s ${ITEM_JOIN}
      WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."CO_YEAR"=$4 AND s."CO_BOOK"=$5
        AND s."VCH_NO"=$6 ORDER BY s."SR_NO",s."ISR_NO",s.row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear ?? '',
    scope.coBook ?? '',
    voucherNo,
  );
}

/** The stones of a stock piece (BAR_IDTL of the tag and its id, :9058-9195), for a tag handed out. */
export async function tagStonesTx(
  tx: any,
  scope: VoucherScope,
  tagNo: string,
  vchSrno: number,
): Promise<Row[]> {
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT ${STONE_SELECT} FROM "BAR_IDTL" s ${ITEM_JOIN}
      WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."TAG_NO"=$4 AND coalesce(s."VCH_SRNO",0)=$5
      ORDER BY s."SR_NO",s."ISR_NO",s.row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    tagNo,
    vchSrno,
  );
  return rows.filter(returnStoneKept).map(gridStone);
}

/**
 * The stones of a reopened return's lines (:10230-10273, :10375-10405). The desktop joins them by SR_NO = OLD_SRNO; the
 * web also asks for the line's own id where the row has one, since a typed line and a bill line can share a number.
 */
export function stonesOfLine(
  rows: readonly Row[],
  line: { srNo: number; oldSrNo: number; vchSrno: number },
): Row[] {
  const own = rows.filter((row) => n(row.VCH_SRNO) !== 0 && n(row.VCH_SRNO) === line.vchSrno);
  const at = line.oldSrNo || line.srNo;
  return (
    own.length ? own : rows.filter((row) => n(row.SR_NO) === at && n(row.VCH_SRNO) === 0)
  ).map(gridStone);
}

/**
 * The stones of the sold lines (SL_IDTL of the bill), by the sold line's OLD_SRNO, else its SR_NO (:16540-16571; one
 * line by its tag, :3966-4014). The hallmark row an older web sale wrote for a tag is not a stone (stonesByLine).
 */
export function soldStones(rows: readonly Row[], lines: ReadonlyArray<Row>): Map<number, Row[]> {
  const at = (line: Row) => n(line.OLD_SRNO) || n(line.SR_NO);
  const names = new Map(rows.map((row) => [text(row.IT_CODE), row.IT_NAME]));
  const byLine = stonesByLine(
    rows,
    lines.map((line) => ({ srNo: at(line), tagNo: text(line.TAG_NO), itCode: text(line.IT_CODE) })),
  );
  return new Map(
    lines.map((line, index) => [
      index,
      (byLine.get(at(line)) ?? [])
        .filter(returnStoneKept)
        .map((stone) => ({ ...gridStone(stone), IT_NAME: names.get(text(stone.IT_CODE)) ?? '' })),
    ]),
  );
}
