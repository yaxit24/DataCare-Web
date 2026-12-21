import { roundHalfEven } from '@datacare/core';
import { decimalCellText } from '@datacare/core';
import { insertRowTx } from '../posting/posting.js';
import { withTxBudget } from '../shared/txBudget.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import { SUB_LINE_TWIPS, TAG_LABEL_LAYOUTS, pt, type TagLabelObject } from './tagLabelLayouts.js';

/**
 * Tag Print (desktop tag-label reprint): list in-stock barcoded tags (BAR_DETL, not sold) and render a
 * print-ready label sheet with a REAL scannable Code39 barcode (desktop BarPrint/RtlHuidPrint parity) +
 * HUID, item/design, weights, touch, MRP. Read-only.
 */

/**
 * Desktop label-print staging columns, transcribed from the desktop statement itself
 * (TR_TAG_OPBL.cs:9190) rather than by hand:
 *   DELETE FROM TAG_PRINT_DATA
 *   INSERT INTO TAG_PRINT_DATA(...58 columns...) SELECT ...same... FROM BAR_DETL WHERE <voucher> AND SR_NO = L
 * The same statement appears in UT_TAG_PRINT, TR_TAG_SPLIT, TR_PHYSTK, TR_TAG_WT_DIFF and TR_ITM_LOT,
 * so this is the one shared writer for all of them. Crystal then reads `SELECT * FROM TAG_PRINT_DATA`.
 */
export const TAG_PRINT_STAGING_COLUMNS = [
  'CO_CODE',
  'LC_CODE',
  'CO_YEAR',
  'CO_BOOK',
  'VCH_NO',
  'SR_NO',
  'OLD_SRNO',
  'VCH_DATE',
  'STK_DATE',
  'VCH_TIME',
  'VCH_TYPE',
  'INOUT_TYPE',
  'ENTRY_TYPE',
  'BOOK_NAME',
  'AC_CODE',
  'IT_CODE',
  'TAG_NO',
  'LOT_NO',
  'DESIGN_NO',
  'TBL_CODE',
  'ITM_SIZE',
  'ITM_PCS',
  'BAG_WT',
  'ITM_GWT',
  'ITM_OTH_WT',
  'ITM_NWT',
  'ITM_GHT_PRC',
  'ITM_GHT_WT',
  'ITM_TOUCH',
  'ITM_WEST_PRC',
  'ITM_FINE',
  'LBR_PRC',
  'LBR_RATE',
  'LBR_TYPE',
  'LBR_AMT',
  'OTH_AMT',
  'ITM_RATE',
  'ITM_AMT',
  'TAG_COST',
  'ITM_MARGIN',
  'ITM_MRP',
  'ITM_REMARK',
  'SF_NO',
  'KR_NAME',
  'VCH_SRNO',
  'RATE_TYPE',
  'IT_TYPE',
  'TAG_TYPE',
  'PR_CODE',
  'HM_ID',
  'HM_ID2',
  'HM_ID3',
  'HM_ID4',
  'HM_ID_WT',
  'HM_ID2_WT',
  'HM_ID3_WT',
  'HM_ID4_WT',
  'ITM_STYLE',
  'ITM_COLOR', // TR_ITM_LOT variant of the same staging copy
  'LBR_CODE',
] as const;

export interface TagPrintStageScope {
  coCode: string;
  lcCode: string;
  coYear: string;
  coBook: string;
}

/**
 * Tag-stock report staging (`TAG_STOCK_PRINT`), the table Crystal reads for the tag-stock and HUID
 * reports. Desktop stages it per report run:
 *   RP_PHY_STOCK.cs:1830  DELETE FROM TAG_STOCK_PRINT WHERE CO_CODE = '<co>'
 *   RP_PHY_STOCK.cs:1838  INSERT INTO TAG_STOCK_PRINT(...23 cols...)
 *                         SELECT CO_CODE,...,VCH_SRNO,'+',DESIGN_NO,ITM_SIZE,TBL_CODE,1,
 *                                ITM_PCS,ITM_GWT,ITM_NWT,ITM_FINE,'A' FROM BAR_DETL WHERE ...
 *   RP_HUID.cs            the same identity set plus HM_ID..HM_ID4_WT
 * `ITM_SIGN` is the literal '+', `ITM_QTY` the literal 1 and `DATA_TYPE` the literal 'A'; everything
 * else is copied straight from BAR_DETL. This writer stages the union of the two BAR_DETL-sourced
 * statements, so a report binding either shape finds its columns populated. The MAIN_STOCK-sourced
 * (RP_ROJMEL) and LEDR_AC_DATA-sourced variants are deliberately NOT covered here — they stage
 * different columns from different tables and need their own writers.
 */
const TAG_STOCK_PRINT_COPIED_COLUMNS = [
  'CO_CODE',
  'LC_CODE',
  'CO_YEAR',
  'CO_BOOK',
  'VCH_NO',
  'SR_NO',
  'VCH_DATE',
  'VCH_TYPE',
  'INOUT_TYPE',
  'BOOK_NAME',
  'IT_CODE',
  'TAG_NO',
  'VCH_SRNO',
  'DESIGN_NO',
  'ITM_SIZE',
  'TBL_CODE',
  'ITM_PCS',
  'ITM_GWT',
  'ITM_NWT',
  'ITM_FINE',
  'HM_ID',
  'HM_ID2',
  'HM_ID3',
  'HM_ID4',
  'HM_ID_WT',
  'HM_ID2_WT',
  'HM_ID3_WT',
  'HM_ID4_WT',
  // Also present on BAR_DETL and copied by the same statement.
  'AC_CODE',
  'OTH_AMT',
  'MAIN_USER',
] as const;

/**
 * Columns the tag-stock print table carries for the OTHER two desktop staging variants.
 *
 * `RP_ROJMEL` stages the day-book shape (`DR_*`/`CR_*` money and metal columns) and `RP_TAG` stages the
 * stone-type weight breakdown (`MM_WT` diamond, `SN_WT` stone, `WX_WT` wax) plus the item description and
 * ghat percentage. They come from different source tables than BAR_DETL, so they are staged by their own
 * writer rather than being faked into the BAR_DETL copy — a zero in a money column would print as a real
 * zero on a day-book report.
 */
export const TAG_STOCK_PRINT_ROJMEL_COLUMNS = [
  'DR_AMT',
  'CR_AMT',
  'DR_GOLD',
  'CR_GOLD',
  'DR_SILVER',
  'CR_SILVER',
  'IT_DESC',
  'GHT_PRC',
  'MM_WT',
  'SN_WT',
  'WX_WT',
] as const;

/** Literal columns the desktop statement supplies rather than copying (RP_PHY_STOCK.cs:1838). */
export const TAG_STOCK_PRINT_LITERALS = { ITM_SIGN: '+', ITM_QTY: 1, DATA_TYPE: 'A' } as const;

export const TAG_STOCK_PRINT_COLUMNS = [
  ...TAG_STOCK_PRINT_COPIED_COLUMNS,
  ...(Object.keys(TAG_STOCK_PRINT_LITERALS) as Array<keyof typeof TAG_STOCK_PRINT_LITERALS>),
] as const;

export async function stageTagStockPrintRowsTx(
  tx: any,
  tenantId: string,
  scope: { coCode: string; lcCode?: string; coYear?: string },
): Promise<number> {
  const q = (c: string): string => `"${c}"`;
  const copied = TAG_STOCK_PRINT_COPIED_COLUMNS.map(q).join(',');

  // Desktop scopes this delete by company (RP_PHY_STOCK.cs:1830); forced RLS adds the tenant bound.
  await tx.$executeRawUnsafe(
    `DELETE FROM "TAG_STOCK_PRINT" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
    tenantId,
    scope.coCode,
  );

  const filters = ['tenant_id=$1', '"CO_CODE"=$2'];
  const params: unknown[] = [tenantId, scope.coCode];
  if (scope.lcCode) {
    filters.push(`"LC_CODE"=$${params.length + 1}`);
    params.push(scope.lcCode);
  }
  if (scope.coYear) {
    filters.push(`"CO_YEAR"=$${params.length + 1}`);
    params.push(scope.coYear);
  }

  return (await tx.$executeRawUnsafe(
    `INSERT INTO "TAG_STOCK_PRINT"(tenant_id,${copied},"ITM_SIGN","ITM_QTY","DATA_TYPE")
       SELECT $1::text,${copied},'+',1,'A' FROM "BAR_DETL" WHERE ${filters.join(' AND ')}`,
    ...params,
  )) as number;
}

/**
 * Stage label rows for one voucher, reproducing the desktop clear-then-copy sequence.
 *
 * Desktop runs an unqualified `DELETE FROM TAG_PRINT_DATA` because it is a single-company,
 * single-session client. Here the delete is tenant-scoped: forced RLS makes a cross-tenant delete
 * impossible, so the statement can only clear the caller's own staging rows. Within one tenant the
 * behaviour remains desktop's last-writer-wins, which is a real concurrency limitation recorded in
 * project-memory/contracts/TR_TAG_OPBL.contract.md rather than silently "improved" here.
 */
/**
 * TAG_PRINT_DATA is one shared staging table per tenant that the render reads back whole, so a job
 * (stage + render) must not interleave with another. Held to the end of the transaction.
 */
export async function lockTagPrintDataTx(tx: any, tenantId: string): Promise<void> {
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtext($1))',
    `tag-print-data:${tenantId}`,
  );
}

export async function stageTagPrintRowsTx(
  tx: any,
  tenantId: string,
  scope: TagPrintStageScope,
  voucherNo: string,
  srNos?: readonly number[],
  /**
   * Blank labels to leave before the first real one, so a part-used sticker sheet can be reused.
   *
   * Eleven `TR_*` forms plus `UT_TAG_PRINT` expose this (`nLableSkip`), and none of it existed in the web —
   * an operator had to waste the remainder of every sheet. The desktop prepends N placeholder rows with
   * `IT_CODE='00'` and `VCH_SRNO=0` BEFORE copying the real labels (`TR_TAG_OPBL.cs:11485-11492`), so the
   * report simply prints them as empty stickers.
   *
   * The count is `Math.Round(Conversion.Val(...))` in .NET, i.e. banker's rounding — 2.5 skips 2, not 3.
   */
  labelSkip?: number,
): Promise<number> {
  const q = (c: string): string => `"${c}"`;
  const cols = TAG_PRINT_STAGING_COLUMNS.map(q).join(',');

  await lockTagPrintDataTx(tx, tenantId);
  await tx.$executeRawUnsafe(`DELETE FROM "TAG_PRINT_DATA" WHERE tenant_id=$1`, tenantId);

  // Placeholder rows first: the desktop inserts them before the real labels so they print at the top.
  const skip = Math.max(0, roundHalfEven(Number(labelSkip) || 0, 0));
  for (let i = 1; i <= skip; i += 1) {
    await tx.$executeRawUnsafe(
      `INSERT INTO "TAG_PRINT_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO",
         "SR_NO","IT_CODE","VCH_SRNO") VALUES ($1,$2,$3,$4,$5,$6,$7,'00',0)`,
      tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
      i,
    );
  }

  const params: unknown[] = [
    tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  ];
  let filter = '';
  if (srNos && srNos.length) {
    filter = ` AND "SR_NO" = ANY($7::int[])`;
    params.push(srNos.map((n) => Number(n)));
  }

  // TR_TAG_OPBL.cs:11485-11523 stages blanks first, then the voucher rows. Its INSERT SELECT has no
  // ORDER BY, so SQL Server's physical order is not an authority. Use voucher SR_NO as an explicit,
  // deterministic web ordering (inferred from the grid sequence), independent of heap updates.
  return (await tx.$executeRawUnsafe(
    `INSERT INTO "TAG_PRINT_DATA"(tenant_id,${cols})
       SELECT $1::text,${cols}
         FROM "BAR_DETL"
        WHERE tenant_id=$1
          AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6${filter}
        ORDER BY "SR_NO"`,
    ...params,
  )) as number;
}

export interface PrintableTag {
  tagNo: string;
  itCode: string;
  designNo: string | null;
  tblCode: string | null;
  netWt: number;
  grossWt: number;
  touch: number;
  mrp: number;
  rate: number;
  hmId: string | null;
  pcs: number;
  /** TAG_PRINT_DATA.LBR_RATE, the labour per gram the `Labour` formula prints as `LP:`. */
  lbrRate?: number;
  /** TAG_PRINT_DATA.LBR_AMT, the labour amount the `Labour` formula prints as `LF:`. */
  lbrAmt?: number;
  /** TAG_PRINT_DATA.KR_NAME: `@ACName` of the label files (`{TAG_PRINT_DATA.KR_NAME}`). */
  krName?: string;
  /** CO_MAST.CO_NAME, placed by all four label files (BarPrint13 in the slot of its Text1 literal). */
  shopName?: string;
  /** ITEM_MAST.GR_CODE, placed by all four label files. */
  grCode?: string;
  /** The SubTagPrint lines (`IT_CODE / totext(IT_AMT,0)`), read from BAR_IDTL by the file's link. */
  subLines?: string[];
  /** The QR picture (QrPrint10 only), an inline SVG of the tag number. */
  qrSvg?: string;
}

/**
 * The four Crystal label files UT_TAG_PRINT can choose from PRINT_MAST (UT_TAG_PRINT.cs:5209 `Cr.ReportFileName`), and
 * what each one places (extraction_output/rpt_xml/*.xml):
 * - `subReport` is how its SubTagPrint.rpt is linked to the staged TAG_PRINT_DATA row: `tag` = company, TAG_NO and
 *   VCH_SRNO (BarPrint10.xml:100-101); `row` = company, LC, year, book, VCH_NO and SR_NO (QrPrint10.xml:119);
 *   `voucher` = company, LC, year, book and VCH_NO only (GhatTagPrnt.xml:102), so the whole voucher's lines print on
 *   every label; null = no sub-report (BarPrint13.xml:10 `<SubReports />`).
 * - `lessWt` is BarPrint13's `L.` line (BarPrint13.xml:217); `barcodeText` the `*TAG_NO*` text (`@TagNo`), which
 *   QrPrint10 replaces with the QR picture (QrPrint10.xml:386).
 */
export interface TagLabelFile {
  name: string;
  subReport: 'tag' | 'row' | 'voucher' | null;
  lessWt: boolean;
  barcodeText: boolean;
  qr: boolean;
}
export const TAG_LABEL_FILES: Record<string, TagLabelFile> = {
  qrprint10: { name: 'QrPrint10', subReport: 'row', lessWt: false, barcodeText: false, qr: true },
  barprint10: { name: 'BarPrint10', subReport: 'tag', lessWt: false, barcodeText: true, qr: false },
  barprint13: { name: 'BarPrint13', subReport: null, lessWt: true, barcodeText: true, qr: false },
  ghattagprnt: {
    name: 'GhatTagPrnt',
    subReport: 'voucher',
    lessWt: false,
    barcodeText: true,
    qr: false,
  },
};
/**
 * The layout of a PRINT_MAST file name (a trailing .rpt and the case are ignored). A name with no extracted Crystal
 * file (a company's own label file) prints with the BarPrint10 layout, the common one.
 */
export function tagLabelFile(fileRaw: string | undefined): TagLabelFile {
  const key = String(fileRaw ?? '')
    .trim()
    .replace(/\.rpt$/i, '')
    .toLowerCase();
  return TAG_LABEL_FILES[key] ?? TAG_LABEL_FILES.barprint10!;
}

/** BarPrint10.xml:72 `{BAR_IDTL.IT_CODE} & " / " & totext({BAR_IDTL.IT_AMT},0)`. */
export function subTagPrintLine(itCode: unknown, itAmt: unknown): string {
  const amt = typeof itAmt === 'number' && Number.isFinite(itAmt) ? itAmt : Number(itAmt) || 0;
  return `${String(itCode ?? '').trim()} / ${decimalCellText(amt, 0)}`;
}

/**
 * The weight and labour lines of one tag label, from the formulas the desktop label files share (QrPrint10, BarPrint10,
 * BarPrint13 and GhatTagPrnt: `ItmWt`, `OtherAmt`, `Labour`; extraction_output/rpt_xml/*.xml).
 *
 * Crystal's `totext(x, n)` shows n decimals and rounds half away from zero, which is `decimalCellText` (decimal.js
 * ROUND_HALF_UP rounds ties away from zero). `Labour` tests the raw value against 0 before it formats, so a value such
 * as 0.4 still prints its line (as `LP: 0`); with all three amounts at 0 the formula has no final else and the line is
 * empty. A value that is not a finite number prints as 0, so one bad row cannot blank the sheet.
 */
export function tagLabelLines(t: PrintableTag): {
  gross: string;
  net: string;
  /** BarPrint13.xml:217 `'L.'+totext(ITM_GWT-ITM_NWT,3)`. */
  less: string;
  /** `'*' + TAG_NO + '*'` (BarPrint13.xml:225). */
  barcodeText: string;
  labour: string;
} {
  const n = (v: number | undefined): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;
  const whole = (v: number): string => decimalCellText(v, 0);
  const mrp = n(t.mrp);
  const rate = n(t.lbrRate);
  const amt = n(t.lbrAmt);
  const labour =
    mrp !== 0
      ? `MRP: ${whole(mrp)}`
      : rate !== 0
        ? `LP: ${whole(rate)}`
        : amt !== 0
          ? `LF: ${whole(amt)}`
          : '';
  return {
    gross: `G.${decimalCellText(n(t.grossWt), 3)}`,
    net: `N.${decimalCellText(n(t.netWt), 3)}`,
    less: `L.${decimalCellText(n(t.grossWt) - n(t.netWt), 3)}`,
    barcodeText: `*${t.tagNo}*`,
    labour,
  };
}

export async function listPrintableTags(
  prisma: any,
  tenantId: string,
  scope: { CO_CODE: string; LC_CODE: string },
  filters?: { tblCode?: string; itCode?: string; tagFrom?: string; tagTo?: string },
): Promise<PrintableTag[]> {
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const params: unknown[] = [scope.CO_CODE, scope.LC_CODE];
    const cl: string[] = [];
    if (filters?.tblCode) {
      params.push(filters.tblCode);
      cl.push(`b."TBL_CODE"::text=$${params.length}`);
    }
    if (filters?.itCode) {
      params.push(filters.itCode);
      cl.push(`b."IT_CODE"::text=$${params.length}`);
    }
    if (filters?.tagFrom) {
      params.push(filters.tagFrom);
      cl.push(`b."TAG_NO"::text>=$${params.length}`);
    }
    if (filters?.tagTo) {
      params.push(filters.tagTo);
      cl.push(`b."TAG_NO"::text<=$${params.length}`);
    }
    const extra = cl.length ? ' AND ' + cl.join(' AND ') : '';
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT b."TAG_NO" tag,b."IT_CODE" it,b."DESIGN_NO" dn,b."TBL_CODE" tc,b."HM_ID" hm,
              coalesce(NULLIF(b."ITM_PCS"::text,'')::numeric,0)::float pcs,
              coalesce(NULLIF(b."ITM_NWT"::text,'')::numeric,0)::float nwt,
              coalesce(NULLIF(b."ITM_GWT"::text,'')::numeric,0)::float gwt,
              coalesce(NULLIF(b."ITM_TOUCH"::text,'')::numeric,0)::float touch,
              coalesce(NULLIF(b."ITM_MRP"::text,'')::numeric,0)::float mrp,
              coalesce(NULLIF(b."ITM_RATE"::text,'')::numeric,0)::float rate
         FROM "BAR_DETL" b WHERE b."CO_CODE"::text=$1 AND b."LC_CODE"::text=$2${extra}
           AND ${barTagAvailableSql('b')}
         ORDER BY b."TAG_NO",coalesce(b."VCH_SRNO",0) LIMIT 2000`,
      ...params,
    );
    return rows.map((r) => ({
      tagNo: String(r.tag),
      itCode: String(r.it ?? ''),
      designNo: r.dn ?? null,
      tblCode: r.tc ?? null,
      netWt: Number(r.nwt),
      grossWt: Number(r.gwt),
      touch: Number(r.touch),
      mrp: Number(r.mrp),
      rate: Number(r.rate),
      hmId: r.hm ?? null,
      pcs: Number(r.pcs),
    }));
  });
}

const esc = (s: unknown): string =>
  String(s ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  );

/** Code39 element patterns (9 elements/char: bar,space,… ; 'w'=wide 'n'=narrow). Scannable by any reader. */
const CODE39: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '*': 'nwnnwnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
};

/** Render a scannable Code39 barcode for `data` as inline SVG (no dependency). */
export function code39Svg(data: string, opts: { height?: number; narrow?: number } = {}): string {
  const N = opts.narrow ?? 2,
    W = N * 3,
    H = opts.height ?? 30;
  const text =
    '*' +
    String(data)
      .toUpperCase()
      .replace(/[^0-9A-Z\-. $/+%]/g, '') +
    '*';
  let x = 0;
  const rects: string[] = [];
  for (const ch of text) {
    const pat = CODE39[ch];
    if (!pat) continue;
    for (let i = 0; i < 9; i++) {
      const w = pat[i] === 'w' ? W : N;
      if (i % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${w}" height="${H}"/>`); // even index = bar
      x += w;
    }
    x += N; // inter-character narrow gap
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="${H}" viewBox="0 0 ${x} ${H}" fill="#000" preserveAspectRatio="none" style="width:100%;height:${H}px">${rects.join('')}</svg>`;
}

/**
 * Arial Bold advance widths in 1/1000 em (the Helvetica-Bold AFM, whose metrics Arial copies), for the characters a
 * tag number holds; anything else counts as the widest digit-like 611.
 */
const ARIAL_BOLD: Record<string, number> = {
  ...Object.fromEntries([...'0123456789'].map((d) => [d, 556])),
  ...Object.fromEntries(
    [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c, i) => [
      c,
      [
        722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722,
        667, 611, 722, 667, 944, 667, 667, 611,
      ][i]!,
    ]),
  ),
  '-': 333,
  '/': 278,
  '.': 278,
  ' ': 278,
};
/**
 * U283 (Win(2) workflow W1-02): the tag number's font size on the label. The Crystal object keeps its size (BarPrint10.xml
 * Field5: 960 twips = 48 pt, Arial 9 bold) and every number that fits prints at that size, as on the desktop
 * (`ORG00014`, 8 characters, 45 pt: `WF-1-8-desk.png`). A longer number (a location 01 number such as `ORG100034`, 9
 * characters, 50.5 pt) is set just small enough to fit the box, so the counter staff read the whole number instead of
 * `ORG10003` with the last digit cut; the box itself does not move.
 */
export function tagNoFontSize(tagNo: string, o: TagLabelObject): number | undefined {
  if (!o.size) return o.size;
  const em = [...tagNo].reduce((sum, ch) => sum + (ARIAL_BOLD[ch.toUpperCase()] ?? 611), 0) / 1000;
  const room = (o.width / 20) * 0.97; // twips to points, a little room for the renderer's rounding
  if (em * o.size <= room) return o.size;
  return Math.floor((room / em) * 10) / 10;
}

/**
 * Render a print-ready HTML sheet of jewellery tag labels in the layout of the chosen Crystal file (QrPrint10,
 * BarPrint10, BarPrint13, GhatTagPrnt; `tagLabelFile`). G29: every object sits at the Crystal file's position and
 * size, in its font size and weight (`TAG_LABEL_LAYOUTS`, from extraction_output/rpt_xml/<file>.xml), one label per
 * Detail section down an A4 page with the file's margins, and each object's suppress condition applies. None of the
 * files places the hallmark id or (with a non-zero width) the item code, so neither is printed.
 */
export function renderTagLabels(tags: PrintableTag[], labelSkip = 0, file?: string): string {
  const layout = tagLabelFile(file);
  const place = TAG_LABEL_LAYOUTS[layout.name] ?? TAG_LABEL_LAYOUTS.BarPrint10!;
  const labelStyle = `style="height:${pt(place.height)}"`;
  // Blank stickers before the first real label, so a part-used sheet can be reused. Eleven TR_* forms plus
  // UT_TAG_PRINT expose this as `nLableSkip`; the desktop stages placeholder rows with IT_CODE='00'
  // (TR_TAG_OPBL.cs:11485-11492). The count uses .NET banker's rounding, so 2.5 skips 2, not 3.
  const skip = Math.max(0, roundHalfEven(Number(labelSkip) || 0, 0));
  const blanks = Array.from(
    { length: skip },
    () => `<div class="lbl blank" aria-hidden="true" ${labelStyle}></div>`,
  ).join('');
  const box = (o: TagLabelObject, size = o.size) =>
    `style="top:${pt(o.top)};left:${pt(o.left)};width:${pt(o.width)};height:${pt(o.height)}` +
    (size ? `;font-size:${size}pt;font-weight:${o.bold ? 700 : 400}` : '') +
    (size ? `;text-align:${o.align ?? 'left'}` : '') +
    '"';
  const cells = tags
    .map((t) => {
      const lines = tagLabelLines(t);
      const suppressed = (o: TagLabelObject) =>
        (o.suppress === 'nwt' && !(Number(t.netWt) || 0)) ||
        (o.suppress === 'pcs' && !(Number(t.pcs) || 0)) ||
        (o.suppress === 'tag' && !t.tagNo);
      const content = (o: TagLabelObject): string => {
        switch (o.field) {
          case 'tagNo':
            return esc(t.tagNo);
          case 'gross':
            return esc(lines.gross);
          case 'net':
            return esc(lines.net);
          case 'less':
            return esc(lines.less);
          case 'labour':
            return esc(lines.labour);
          case 'krName':
            return esc(t.krName ?? '');
          case 'shopName':
            return esc(t.shopName ?? '');
          case 'grCode':
            return esc(t.grCode ?? '');
          // `*TAG_NO*` in the 3-of-9 font is the bars themselves; the text stays in the markup, not on the label.
          case 'barcode':
            return `${code39Svg(t.tagNo, { height: Math.round(o.height / 15) })}<span class="bctext">${esc(lines.barcodeText)}</span>`;
          case 'qr':
            return t.qrSvg ? `<div class="qr" data-qr="${esc(t.tagNo)}">${t.qrSvg}</div>` : '';
          case 'sub':
            return (t.subLines ?? [])
              .map((l) => `<div class="sl" style="height:${pt(SUB_LINE_TWIPS)}">${esc(l)}</div>`)
              .join('');
        }
      };
      const objects = place.objects
        .filter((o) => !suppressed(o))
        .map(
          (o) =>
            `<div class="o ${o.field}" ${box(o, o.field === 'tagNo' ? tagNoFontSize(t.tagNo, o) : o.size)}>${content(o)}</div>`,
        )
        .join('');
      return `<div class="lbl" data-file="${esc(layout.name)}" ${labelStyle}>${objects}</div>`;
    })
    .join('');
  const [mt, mr, mb, ml] = place.margins;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Tag Labels (${tags.length})</title>
    <style>
      *{box-sizing:border-box;font-family:Arial,Helvetica,sans-serif}
      @page{size:A4;margin:${pt(mt)} ${pt(mr)} ${pt(mb)} ${pt(ml)}}
      body{margin:0}
      .sheet{display:flex;flex-direction:column}
      .lbl{position:relative;width:100%;overflow:hidden;break-inside:avoid}
      .o{position:absolute;overflow:hidden;white-space:nowrap;line-height:1.15}
      .o svg{display:block}
      .sl{font-size:6pt;line-height:7.5pt}
      .qr,.qr svg{width:100%;height:100%}
      .bctext{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
      @media screen{body{margin:${pt(mt)} ${pt(mr)} 0 ${pt(ml)}}.lbl{outline:1px dashed #bbb}}
      @media print{.noprint{display:none}}
    </style></head><body>
    <div class="noprint" style="margin-bottom:8px"><button onclick="window.print()">Print</button> ${tags.length} label(s)</div>
    <div class="sheet">${blanks}${cells || (skip ? '' : '<i>no tags</i>')}</div>
    </body></html>`;
}

export interface RojmelPrintRow {
  vchNo?: string;
  srNo?: number;
  vchDate?: Date | string | null;
  vchType?: string;
  bookName?: string;
  acCode?: string;
  itCode?: string;
  itDesc?: string;
  drAmt?: number;
  crAmt?: number;
  drGold?: number;
  crGold?: number;
  drSilver?: number;
  crSilver?: number;
  ghatPct?: number;
  /** Stone-type weight breakdown: diamond, stone, wax. */
  diamondWt?: number;
  stoneWt?: number;
  waxWt?: number;
  mainUser?: string;
}

/**
 * Stage the day-book / stone-breakdown shape of `TAG_STOCK_PRINT`.
 *
 * `RP_ROJMEL` and `RP_TAG` fill the same physical table from different sources than `RP_PHY_STOCK`, with
 * the money (`DR_*`/`CR_*`) and stone-weight columns instead of the BAR_DETL tag identity. Kept as a
 * separate writer so a caller stages one shape or the other deliberately — merging them would put zeros
 * in money columns that a day-book report would print as real values.
 *
 * Appends rather than clearing: a report run stages its rows through `stageTagStockPrintTx` first (which
 * clears by company) and then adds these, matching the desktop's two-statement sequence.
 */
export async function stageRojmelPrintTx(
  tx: any,
  tenantId: string,
  scope: { coCode: string; lcCode?: string; coYear?: string; coBook?: string },
  rows: RojmelPrintRow[],
): Promise<number> {
  const n = (v: unknown): number => (v == null ? 0 : Number(v) || 0);
  const t = (v: unknown, len: number): string | null =>
    String(v ?? '')
      .trim()
      .slice(0, len) || null;
  let written = 0;
  for (const [index, row] of rows.entries()) {
    await insertRowTx(tx, 'TAG_STOCK_PRINT', tenantId, {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode ?? null,
      CO_YEAR: scope.coYear ?? null,
      CO_BOOK: scope.coBook ?? null,
      VCH_NO: t(row.vchNo, 8),
      SR_NO: row.srNo ?? index + 1,
      VCH_DATE: row.vchDate ? new Date(row.vchDate) : null,
      VCH_TYPE: t(row.vchType, 6),
      BOOK_NAME: t(row.bookName, 20),
      AC_CODE: t(row.acCode, 10),
      IT_CODE: t(row.itCode, 6),
      IT_DESC: t(row.itDesc, 255),
      DR_AMT: n(row.drAmt),
      CR_AMT: n(row.crAmt),
      DR_GOLD: n(row.drGold),
      CR_GOLD: n(row.crGold),
      DR_SILVER: n(row.drSilver),
      CR_SILVER: n(row.crSilver),
      GHT_PRC: n(row.ghatPct),
      MM_WT: n(row.diamondWt),
      SN_WT: n(row.stoneWt),
      WX_WT: n(row.waxWt),
      MAIN_USER: t(row.mainUser, 15),
      ...TAG_STOCK_PRINT_LITERALS,
    });
    written += 1;
  }
  return written;
}
