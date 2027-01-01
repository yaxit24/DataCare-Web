import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { billFigures } from '../documents/billFormats.js';
import { esc, num } from '../documents/docChrome.js';
import {
  desktopPaper,
  textLines,
  twipsPx,
  type PaperColumn,
  type PaperGeometry,
} from '../documents/desktopPaper.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';

/**
 * TagCanBill (TR_TAG_CAN.BtnPrint_Click, TR_TAG_CAN.cs:5386-5440; report-specs/TagCanBill.spec.json), printed for
 * BAR_CAN_DATA's company, location, year, book and voucher:
 *
 * - page header: `{@RptTitle}` = BOOK_DATA.BOOK_NAME, `{@CurPag}`, `{@InVoiceType}` ('ORIGINAL' on a preview, the
 *   copy label when printed), the company block — LOCT_MAST's when CO_MAST.REP_ADD_TYPE is 'L' — with Vch Date and
 *   Vch No, then 'Party :' with the AC_MAST name, address and mobile;
 * - columns SNO / Item Name / Pcs. / Gr Wt. / Net Wt / Rate / Item Amt / Oth Amt / Net Amount;
 * - one group row per BAR_CAN_DETL line (`{@ItemName}` = TAG_NO + ' - ' + IT_NAME when the line has a tag); the
 *   BAR_CAN_IDTL stone rows are suppressed (Section5, TagCanBill.xml:1118, U441);
 * - 'Total :' with the summed Pcs, Gr Wt, Net Wt, Item Amt and Oth Amt; 'Vch Desc :'; 'For : ' + CO_NAME,
 *   'Party signature.' and 'signature.'.
 *
 * Each figure prints in the format of its field (rpt_formats.json, U471): a rate or an item amount of 0 is a dash.
 *
 * G394: it prints on the desktop's paper (desktopPaper.ts): the closed frame, the grey head row, the column rules to
 * the Total band at the foot of the last sheet, the Vch Desc box and the page header repeated on every sheet.
 */
export class TagCancelBillNotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = 'tag-cancel-not-found';
  constructor(voucherNo: string) {
    super(`tag cancel voucher not found: ${voucherNo}`);
    this.name = 'TagCancelBillNotFoundError';
  }
}

type Row = Record<string, any>;
const figure = billFigures('TagCanBill');

/** TagCanBill.xml:6-7: A4 portrait, PageContentWidth 11475 and PageContentHeight 8199 twips, margins 288 / 288. */
const TAG_CAN_GEOMETRY: PaperGeometry = { widthTw: 11475, heightTw: 8199, topTw: 288, leftTw: 288 };

/** The columns between the frame (Line20 at 105, Line18 at 11100) and the rules Line7 .. Line15 (810 .. 9720). */
const TAG_CAN_COLUMNS: PaperColumn[] = [
  { head: 'SNO', widthTw: 705, align: 'l' },
  { head: 'Item Name', widthTw: 3150, align: 'l' },
  { head: 'Pcs.', widthTw: 562, align: 'r' },
  { head: 'Gr Wt.', widthTw: 1043, align: 'r' },
  { head: 'Net Wt', widthTw: 1080, align: 'r' },
  { head: 'Rate', widthTw: 1035, align: 'r' },
  { head: 'Item Amt', widthTw: 1117, align: 'r' },
  { head: 'Oth Amt', widthTw: 923, align: 'r' },
  { head: 'Net Amount', widthTw: 1380, align: 'r' },
];

/**
 * The page's own pieces, in twips / 15: the title (Tahoma 14 bold) over the frame at 375; the company box to Line1
 * at 6300 and the ORIGINAL / Vch Date / Vch No boxes (Line4 at 810, Line3 at 1245) down to Line2 at 1605; the party
 * to the grey head row (Box2, 2775 .. 3180); the Vch Desc box (Section8, Line16 at 105 to the frame at 480); For and
 * the two signatures under the frame (Section2: For at 180, the signatures at 870).
 */
const TAG_CAN_CSS = `
  .dp-above{height:25px}.dp-frame{margin:0 21px 0 7px}
  .tgc-head{height:82px;border-bottom:1px solid #000}.tgc-head>div{padding:0}
  .tgc-head .co{flex:0 0 413px;padding:6px 12px 0;font:9pt 'Microsoft Sans Serif',Arial,sans-serif;line-height:18.5px;white-space:pre}
  .tgc-head .co .nm{font:bold 10pt/18.5px Verdana,Arial,sans-serif}
  .tgc-head .vch{display:flex;flex-direction:column}
  .tgc-head .copy{height:29px;text-align:center;font:bold 11pt/29px Arial,sans-serif;border-bottom:1px solid #000}
  .tgc-head .kv{height:29px;padding-left:28px;font:10pt/28px Verdana,Arial,sans-serif;border-bottom:1px solid #000}
  .tgc-head .kv+.kv{height:24px;line-height:24px;border-bottom:0}.tgc-head .kv span{position:absolute;left:108px}.tgc-head .kv{position:relative}
  .tgc-party{height:78px;display:grid;grid-template-columns:73px 1fr;align-content:start;padding:6px 0 0 11px;font:10pt Arial,sans-serif;line-height:16px;border-bottom:2px solid #000}
  .tgc-party .ms{font-family:'Microsoft Sans Serif',Arial,sans-serif}
  .dp-items th{border-bottom:2px solid #000;font:bold 9pt Arial,sans-serif}.dp-items td{font:bold 9pt Arial,sans-serif;padding-top:4px}
  .dp-items tfoot td{padding-top:0}
  .tgc-desc{min-height:25px;display:flex;align-items:flex-start;gap:12px;padding:5px 0 5px 24px;font:9pt/14px Arial,sans-serif}
  .tgc-desc>span:first-child{flex:none;white-space:nowrap}
  .tgc-desc .w{flex:0 1 418px;min-width:0;white-space:normal;overflow-wrap:anywhere}
  .tgc-sign{height:81px;position:relative;margin-top:2px}
  .tgc-sign .for{position:absolute;left:441px;top:12px;font:bold 10pt Verdana,Arial,sans-serif}
  .tgc-sign .sig{position:absolute;top:58px;left:54px;right:0;font:11pt Arial,sans-serif}
  .tgc-sign .sig span+span{position:absolute;left:480px}
`;
/** The Item Name cell (Field17's column, 3150 twips less the cell's 4 px paddings), bold 9pt Arial. */
const NAME_PX = twipsPx(3150) - 8;
/** Vch Desc (Field39, 6270 twips wide), 9pt Arial in lines of 14 px; its box is 25 px for one line (10 px padding). */
const DESC_PX = twipsPx(6270);
const DESC_LINE_PX = 14;
/** A line of the item box (281 twips). */
const ROW_PX = twipsPx(281);

const text = (value: unknown): string => String(value ?? '').trim();
const joined = (...parts: unknown[]) => parts.map(text).filter(Boolean).join(' , ');

export async function tagCancelBillHtml(
  prisma: any,
  scope: VoucherScope & { coYear?: string; coBook?: string },
  rawVoucherNo: string | number,
  copy?: string,
): Promise<string> {
  const voucherNo = formatVoucherNo(rawVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const key = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
    const where = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
    const dWhere = `d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4 AND d."CO_BOOK"=$5 AND d."VCH_NO"=$6`;
    const headers: Row[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE","VCH_NO","AC_CODE","VCH_DESC" FROM "BAR_CAN_DATA" WHERE ${where} ORDER BY row_id LIMIT 1`,
      ...key,
    );
    const head = headers[0];
    if (!head) throw new TagCancelBillNotFoundError(voucherNo);
    const [book]: Row[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("BOOK_NAME",'') name FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
    );
    const [company]: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const [location]: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    );
    const party: Row | undefined = text(head.AC_CODE)
      ? (
          (await tx.$queryRawUnsafe(
            `SELECT * FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
              ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END, row_id LIMIT 1`,
            scope.tenantId,
            scope.coCode,
            text(head.AC_CODE),
            scope.lcCode,
          )) as Row[]
        )[0]
      : undefined;
    const itemName = `(SELECT m."IT_NAME" FROM "ITEM_MAST" m WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE"
                        AND m."IT_CODE"=d."IT_CODE" LIMIT 1)`;
    const lines: Row[] = await tx.$queryRawUnsafe(
      `SELECT d."SR_NO",coalesce(d."TAG_NO",'') tag,coalesce(${itemName},'') name,coalesce(d."ITM_PCS",0)::float pcs,
              coalesce(d."ITM_GWT",0)::float gwt,coalesce(d."ITM_NWT",0)::float nwt,coalesce(d."ITM_RATE",0)::float rate,
              coalesce(d."ITM_AMT",0)::float amt,coalesce(d."OTH_AMT",0)::float oth
         FROM "BAR_CAN_DETL" d WHERE ${dWhere}
        ORDER BY d."SR_NO"`,
      ...key,
    );
    const useLocation = text(company?.REP_ADD_TYPE).toUpperCase() === 'L' && location;
    const co = useLocation
      ? {
          name: text(location.LC_NAME),
          add1: text(location.LC_ADD1),
          add2: joined(location.LC_ADD2, location.LC_ADD3),
          city: `${text(location.LC_CITY)} Mo : ${text(location.LC_MOBILE)} Ph : ${text(location.LC_PHONE)}`,
        }
      : {
          name: text(company?.CO_NAME),
          add1: text(company?.CO_ADD1),
          add2: joined(company?.CO_ADD2, company?.CO_ADD3),
          city: `${text(company?.CO_CITY)} Mo : ${text(company?.CO_MOBILE)} Ph : ${text(company?.CO_PHONE)}`,
        };
    const title = text(book?.name) || 'Tag Cancel';
    const totals = { pcs: 0, gwt: 0, nwt: 0, amt: 0, oth: 0 };
    // The Mac's second mend (1 Jan 2027): {@ItemName} (Field17) can grow, so a long name wraps and its line grows; the
    // split counts the places its lines take, a two-line name two of the sheet's 11.
    const places: number[] = [];
    const rows = lines.map((line) => {
      totals.pcs += num(line.pcs);
      totals.gwt += num(line.gwt);
      totals.nwt += num(line.nwt);
      totals.amt += num(line.amt);
      totals.oth += num(line.oth);
      const name = text(line.tag) ? `${text(line.tag)} - ${text(line.name)}` : text(line.name);
      places.push(textLines(name, NAME_PX, { sizePt: 9, bold: true }));
      return (
        `<tr class="grp"><td class="c">${num(line.SR_NO)}</td><td class="w">${esc(name)}</td><td class="r">${figure('pcs', line.pcs)}</td>` +
        `<td class="r">${figure('wt', line.gwt)}</td><td class="r">${figure('wt', line.nwt)}</td><td class="r">${figure('rate', line.rate)}</td>` +
        `<td class="r">${figure('amount', line.amt)}</td><td class="r">${figure('oth', line.oth)}</td><td></td></tr>`
      );
    });
    const partyBlock = party
      ? `<div class="tgc-party"><b>Party :</b><span>${esc(text(party.AC_NAME))}</span>` +
        `<span></span><span class="ms">${esc(joined(party.AC_ADD1, party.AC_ADD2))}</span>` +
        `<span></span><span class="ms">${esc(joined(party.AC_ADD3, party.AC_CITY))}</span>` +
        `<span></span><span class="ms">Mo : ${esc(text(party.AC_MOBILE))}</span></div>`
      : `<div class="tgc-party"><b>Party :</b><span></span></div>`;
    const pageHead =
      `<div class="dp-boxes tgc-head"><div class="co"><div class="nm">${esc(co.name)}</div><div>${esc(co.add1)}</div>` +
      `<div>${esc(co.add2)}</div><div>${esc(co.city)}</div></div>` +
      `<div class="vch"><div class="copy">${esc(copy || 'ORIGINAL')}</div>` +
      `<div class="kv">Vch Date : <span>${esc(formatDesktopDate(head.VCH_DATE))}</span></div>` +
      `<div class="kv">Vch No : <span>${esc(text(head.VCH_NO))}</span></div></div></div>` +
      partyBlock;
    // Vch Desc (Field39) can grow too: its page footer (Section8) then takes the room of as many lines of the items.
    const desc = text(head.VCH_DESC);
    const descExtra = (textLines(desc, DESC_PX, { sizePt: 9 }) - 1) * DESC_LINE_PX;
    const descPlaces = Math.ceil(descExtra / ROW_PX);
    return desktopPaper({
      title,
      geometry: TAG_CAN_GEOMETRY,
      css: TAG_CAN_CSS,
      above: (page) =>
        `<div class="dp-above"><div class="dp-title">${esc(title)}</div><div class="dp-pg">${page}</div></div>`,
      head: pageHead,
      items: {
        cols: TAG_CAN_COLUMNS,
        rows,
        places,
        // Section7 (Total, printed at the bottom of the page) down to Line16 of Section8, where the rules end.
        totals:
          `<tr><td></td><td class="r">Total :</td><td class="r">${figure('sumPcs', totals.pcs)}</td><td class="r">${figure('sumWt', totals.gwt)}</td>` +
          `<td class="r">${figure('sumWt', totals.nwt)}</td><td></td><td class="r">${figure('sumAmt', totals.amt)}</td>` +
          `<td class="r">${figure('sumAmt', totals.oth)}</td><td></td></tr>`,
        headTw: 405,
        rowTw: 281,
        totalsTw: 435,
        // Between the page header (3195) and the page footers (510 + 1215) of the 8199-twip page: 11 lines of 281,
        // and 10 on the last page, where the Total section (330) takes its room.
        perSheet: Math.max(1, 11 - descPlaces),
        onLastSheet: Math.max(0, 10 - descPlaces),
      },
      foot: `<div class="dp-foot tgc-desc"><span>Vch Desc :</span><span class="w">${esc(desc)}</span></div>`,
      after:
        `<div class="tgc-sign"><div class="for">For : ${esc(text(company?.CO_NAME))}</div>` +
        `<div class="sig"><span>Party signature.</span><span>signature.</span></div></div>`,
    });
  });
}
