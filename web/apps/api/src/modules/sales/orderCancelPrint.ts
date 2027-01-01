import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { billFigures } from '../documents/billFormats.js';
import { esc, num } from '../documents/docChrome.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { crystalToWords } from '../documents/crystalWords.js';
import { paperDocument, type PaperGeometry } from '../documents/desktopPaper.js';

/**
 * OrderCancelVch (TR_SL_ORD_ADJ.BtnPrint_Click, TR_SL_ORD_ADJ.cs:3794-3849; report-specs/OrderCancelVch.spec.json),
 * printed for SL_ORD_ADJ's company, location, year, book and voucher. The report groups on `{@VchGroup}` = year + book
 * + voucher + SR_NO, so every grid row prints as its own receipt:
 *
 * - group header: `{@RptTitle}` = BOOK_DATA.BOOK_NAME in a box; the company block (LOCT_MAST's when
 *   CO_MAST.REP_ADD_TYPE is 'L') beside `{@InVoiceType}` ('ORIGINAL' on a preview, the copy label when printed),
 *   'Vch Date :', 'Vch No :' and an empty 'Chq No :'; then 'Party Name :' SL_ORD_ADJ.AC_NAME with 'Amt Bal :'
 *   `{@OpAmt}` `{@OpAmtCrDr}` and the AC_MAST address lines and mobile;
 * - detail: 'Rs :' PAID_AMT, then `{@WordRuppes}` = "Ruppes : " + ucase(ToWords(PAID_AMT, 0)) when PAID_AMT <> 0;
 * - group footer: 'Net Due Amount :' `{@ClAmt}` `{@CrDrType}`, 'Vch Desc :' IT_DESC;
 * - page footer: 'For : ' + CO_NAME, 'Party signature.', 'signature.'.
 *
 * `{@OpAmt}` and `{@ClAmt}` are the template's own formulas, the constant 0, and BtnPrint passes no value for them,
 * so they print 0.00 with 'Dr' (OpAmtCrDr: > 0 is Cr) and 'Cr' (CrDrType: < 0 is Dr), as the template says.
 *
 * Vch Desc (Field8, 9330 twips, EnableCanGrow) wraps in its 622 px and the Net Due band grows with it, into the room
 * above the band (the Mac's second mend, 1 Jan 2027).
 *
 * G394: each receipt prints on the desktop's paper (desktopPaper.ts), one sheet a grid row as the group footer
 * (printed at the bottom of the page) places it: the title over the rounded frame Box1, the head and party boxes, the
 * Rs box (Box2), the Net Due band at the foot and the For / stamp box (Box3) / signatures in the page footer.
 */
export class OrderCancelPrintNotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = 'order-cancel-not-found';
  constructor(voucherNo: string) {
    super(`order cancel voucher not found: ${voucherNo}`);
    this.name = 'OrderCancelPrintNotFoundError';
  }
}

type Row = Record<string, any>;
const figure = billFigures('OrderCancelVch');

/** OrderCancelVch.xml:6-7: A4 portrait, PageContentWidth 11476 and PageContentHeight 7835 twips, margins 357 / 289. */
const ORDER_CANCEL_GEOMETRY: PaperGeometry = {
  widthTw: 11476,
  heightTw: 7835,
  topTw: 357,
  leftTw: 289,
};

/**
 * The page's own pieces, in twips / 15 from the frame's left (Box1 at 105, 11040 wide, from 480 of Section9 to 1965
 * of the page footer): the title (Tahoma 14 bold) at 120 over the frame; the company box to Line1 at 6975 and Line2 at
 * 1425; the party box to Line3 at 2595 (Amt Bal at 8010); the Rs box Box2 (4080, 2760 x 555) and the words centred
 * under it; the Net Due band (Section7, printed at the bottom of the page); the page footer with For at 6645, the
 * stamp box Box3 (8220, 1155 x 870) and the two signatures at 1500.
 */
const ORDER_CANCEL_CSS = `
  .dp-above{height:32px;padding-top:8px}.dp-frame{margin:0 22px 3px 7px}
  .rcpt{flex:1 1 auto;display:flex;flex-direction:column}
  .rcpt>div{position:relative;flex:0 0 auto}
  .occ-head{height:98.67px;border-bottom:1px solid #000000;display:flex}
  .occ-head .co{flex:0 0 451px;padding:8px 12px;font:9pt 'Microsoft Sans Serif',Arial,sans-serif;line-height:17px;border-right:1px solid #000000}
  .occ-head .co .nm{font:bold 10pt Verdana,Arial,sans-serif}
  .occ-head .vch{flex:1;padding-top:8px;font:10pt Verdana,Arial,sans-serif;line-height:19px}
  .occ-head .copy{text-align:center;font:bold 11pt Arial,sans-serif;margin-bottom:6px}
  .occ-head .kv{padding-left:18px}.occ-head .kv span:first-child{display:inline-block;width:88px}
  .occ-party{height:78px;border-bottom:1px solid #000000;padding:7px 0 0 13px;font:10pt 'Microsoft Sans Serif',Arial,sans-serif;line-height:16px}
  .occ-party .pl b{display:inline-block;width:96px;font:bold 10pt Arial,sans-serif}.occ-party .nm{font:bold 10pt Verdana,Arial,sans-serif}
  .occ-party .bal{position:absolute;left:527px;top:7px;font:bold 10pt Arial,sans-serif}.occ-party .bal b:nth-child(2){margin-left:10px}
  .occ-party .bal .dr{position:absolute;left:170px}
  .occ-party .ind{padding-left:96px}
  .occ-detail{height:81.33px}
  .occ-rs{position:absolute;left:265px;top:7px;width:184px;height:37px;border:1px solid #000000;display:flex;justify-content:space-between;align-items:center;padding:0 28px 0 30px;font:bold 10pt Arial,sans-serif}
  .occ-detail .words{position:absolute;left:25px;right:0;top:66px;text-align:center;font:bold 10pt Arial,sans-serif}
  .rcpt>.occ-space{flex:1 1 auto}
  .occ-due{min-height:52px;border-top:1px solid #000000;padding:33px 0 4px 43px}
  .occ-due .due b{position:absolute;top:5px;white-space:nowrap;font:bold 11pt Arial,sans-serif}
  .occ-due .due b:nth-child(1){left:36px}.occ-due .due b:nth-child(2){left:167px}.occ-due .due b:nth-child(3){left:298px}
  .occ-due .desc{display:flex;gap:4px;font:9pt/14px Arial,sans-serif}.occ-due .desc>span:first-child{flex:none;white-space:nowrap}
  .occ-due .desc .w{width:622px;white-space:normal;overflow-wrap:anywhere}
  .occ-foot{height:131px;border-top:1px solid #000000}
  .occ-foot .for{position:absolute;left:436px;top:11px;width:293px;text-align:center;font:italic bold 9pt Verdana,Arial,sans-serif}
  .occ-stamp{position:absolute;left:541px;top:33px;width:77px;height:58px;border:1px solid #000000}
  .occ-foot .sig{position:absolute;top:100px;left:0;right:0;font:11pt Arial,sans-serif}
  .occ-foot .sig span{position:absolute;width:203px;text-align:center;left:67px}.occ-foot .sig span+span{left:478px}
`;
const text = (value: unknown): string => String(value ?? '').trim();
const joined = (...parts: unknown[]) => parts.map(text).join(' , ');

export async function orderCancelVoucherHtml(
  prisma: any,
  scope: VoucherScope & { coYear?: string; coBook?: string },
  rawVoucherNo: string | number,
  copy?: string,
): Promise<string> {
  const voucherNo = formatVoucherNo(rawVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."SR_NO",a."VCH_DATE",a."VCH_NO",a."AC_CODE",a."AC_NAME",a."IT_DESC",
              coalesce(NULLIF(a."PAID_AMT"::text,'')::numeric,0)::float paid
         FROM "SL_ORD_ADJ" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6
        ORDER BY a."SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    if (!rows.length) throw new OrderCancelPrintNotFoundError(voucherNo);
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
    const parties = new Map<string, Row | undefined>();
    for (const code of new Set(rows.map((r) => text(r.AC_CODE)).filter(Boolean)))
      parties.set(
        code,
        (
          (await tx.$queryRawUnsafe(
            `SELECT * FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
              ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END, row_id LIMIT 1`,
            scope.tenantId,
            scope.coCode,
            code,
            scope.lcCode,
          )) as Row[]
        )[0],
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
    const title = text(book?.name) || 'Order Cancel';
    const mobile = (p: Row | undefined) =>
      text(p?.AC_MOBILE)
        ? `Mo : ${text(p?.AC_MOBILE)}`
        : text(p?.AC_PHONE)
          ? `Ph : ${text(p?.AC_MOBILE)}`
          : `Mo : ${text(p?.AC_MOBILE2)}`;
    const sheets = rows.map((r) => {
      const party = parties.get(text(r.AC_CODE));
      const paid = num(r.paid);
      const words = paid !== 0 ? `Ruppes : ${crystalToWords(paid).toUpperCase()}` : '';
      return {
        attrs: `data-sheet="${num(r.SR_NO)}"`,
        above: `<div class="dp-above"><div class="dp-title">${esc(title)}</div></div>`,
        body:
          `<section class="rcpt" data-sr="${num(r.SR_NO)}">` +
          `<div class="occ-head"><div class="co"><div class="nm">${esc(co.name)}</div><div>${esc(co.add1)}</div>` +
          `<div>${esc(co.add2)}</div><div>${esc(co.city)}</div></div>` +
          `<div class="vch"><div class="copy">${esc(copy || 'ORIGINAL')}</div>` +
          `<div class="kv"><span>Vch Date :</span> <span>${esc(formatDesktopDate(r.VCH_DATE))}</span></div>` +
          `<div class="kv"><span>Vch No :</span> <span>${esc(text(r.VCH_NO))}</span></div>` +
          `<div class="kv"><span>Chq No :</span> <span></span></div></div></div>` +
          `<div class="occ-party"><div class="pl"><b>Party Name :</b> <span class="nm">${esc(text(r.AC_NAME))}</span></div>` +
          `<div class="bal"><b>Amt Bal :</b> <b>${figure('bal', 0)}</b> <b class="dr">Dr</b></div>` +
          `<div class="ind">${esc(joined(party?.AC_ADD1, party?.AC_ADD2))}</div>` +
          `<div class="ind">${esc(joined(party?.AC_ADD3, party?.AC_CITY))}</div>` +
          `<div class="ind">${esc(mobile(party))}</div></div>` +
          `<div class="occ-detail"><div class="occ-rs"><b>Rs :</b><b>${figure('paid', paid)}</b></div>` +
          `<div class="words">${esc(words)}</div></div>` +
          `<div class="occ-space"></div>` +
          `<div class="occ-due"><div class="due"><b>Net Due Amount :</b> <b>${figure('bal', 0)}</b> <b class="cr">Cr</b></div>` +
          `<div class="desc"><span>Vch Desc :</span> <span class="w">${esc(text(r.IT_DESC))}</span></div></div>` +
          `<div class="occ-foot"><div class="for">For : ${esc(text(company?.CO_NAME))}</div><div class="occ-stamp"></div>` +
          `<div class="sig"><span>Party signature.</span><span>signature.</span></div></div>` +
          `</section>`,
      };
    });
    // No page number: its section is suppressed (OrderCancelVch.xml:357, U440).
    return paperDocument({
      title,
      geometry: ORDER_CANCEL_GEOMETRY,
      rounded: true,
      css: ORDER_CANCEL_CSS,
      sheets,
    });
  });
}
