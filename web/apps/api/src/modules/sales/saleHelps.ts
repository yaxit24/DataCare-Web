import { yearStockRowsSql } from '../shared/carriedStock.js';
import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { accountOpeningBalance } from '../finance/acBalance.js';
import { getEntityImageState } from '../images/entityImage.js';
import { formatVoucherNo } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';
import { ownOfRow, type WithOwn } from '../shopConfig/ownValues.js';

/**
 * The help lists and labels of the Sales form that read more than one master (NextDm TR_SALE.cs): the party's order tags
 * and order rates, the item's stock, the bill lists of Voucher No, the PAN box and the party's opening balance. Every
 * row has the desktop help's columns, already in the text the help shows.
 */
type Scope = { tenantId: string; coCode: string; lcCode: string; coYear?: string; coBook?: string };
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;
const WEIGHT = 'FM999999990.000';
const MONEY = 'FM999999999990.00';

const read = <T>(prisma: any, scope: Scope, fn: (tx: any) => Promise<T>): Promise<T> =>
  withTxBudget(prisma, scope.tenantId, 'read', fn);
const trimmed = (rows: Row[]): Array<Record<string, string>> =>
  rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, text(v)])));
/** An order's line with the shop's own values of it, which go to the bill (S9a). */
type OrderLine = Record<string, string> & WithOwn;
const withOwn = (rows: Row[]): OrderLine[] =>
  rows.map(({ custom, ...row }) => Object.assign(trimmed([row])[0]!, ownOfRow({ custom })));

/** SAL-082, :11891: F1 in TagNo, the tags of this party's sales orders that are not sold yet. */
export function saleOrderTags(
  prisma: any,
  scope: Scope,
  query: { acCode: string; itType: string },
): Promise<OrderLine[]> {
  return read(prisma, scope, async (tx) =>
    withOwn(
      await tx.$queryRawUnsafe(
        `SELECT a."ORD_NO" "ordNo",d.name "acName",a."TAG_NO" "tagNo",a."DESIGN_NO" "designNo",i."IT_NAME" "itName",
                a."IT_CODE" "itCode",to_char(coalesce(a."ITM_GWT",0),'${WEIGHT}') "grossWt",
                to_char(coalesce(a."ITM_NWT",0),'${WEIGHT}') "netWt",to_char(coalesce(a."ITM_MRP",0),'${MONEY}') mrp,
                coalesce(a."VCH_SRNO",0) "vchSrno",a."ORD_YRCD" "ordYrcd",a."ORD_DBCD" "ordDbcd",
                coalesce(a."ORD_SRNO",0) "ordSrno",b."TAG_STK_LESS" "tagStkLess",b."custom"
           FROM "BAR_DETL" a
           JOIN "SL_ORD_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
            AND b."CO_YEAR"=a."ORD_YRCD" AND b."CO_BOOK"=a."ORD_DBCD" AND b."VCH_NO"=a."ORD_NO"
            AND coalesce(b."OLD_SRNO",0)=coalesce(a."ORD_SRNO",0)
           LEFT JOIN "ITEM_MAST" i ON i.tenant_id=a.tenant_id AND i."CO_CODE"=a."CO_CODE" AND i."IT_CODE"=a."IT_CODE"
           LEFT JOIN LATERAL (SELECT m."AC_NAME" name FROM "AC_MAST" m WHERE m.tenant_id=a.tenant_id
                AND m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."ORD_AC" LIMIT 1) d ON true
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND btrim(coalesce(a."ORD_NO",''))<>''
            AND b."TAG_SALE"='N' AND btrim(a."ORD_AC")=$4 AND ($5 IN ('','A') OR upper(btrim(b."IT_TYPE"))=$5)
          ORDER BY a."ORD_NO",a."TAG_NO",a.row_id`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        text(query.acCode),
        text(query.itType).toUpperCase(),
      ),
    ),
  );
}

/**
 * SAL-102, :12069: F1 in ItRate, the order lines with an open advance and this party's (and 00020's) unsold lines, newest
 * first. The desktop's `A AND B OR C AND D` lets its second half read other companies and locations; here both halves
 * stay in the bill's own.
 */
export function saleOrderRates(prisma: any, scope: Scope, acCode: string): Promise<OrderLine[]> {
  return read(prisma, scope, async (tx) =>
    withOwn(
      await tx.$queryRawUnsafe(
        `SELECT a."AC_NAME" "acName",to_char(a."VCH_DATE",'DD/MM/YYYY') "orderDt",a."VCH_NO" "orderNo",
                b."ITM_REMARK" "itemName",b."DESIGN_NO" "designNo",to_char(coalesce(b."ITM_GWT",0),'${WEIGHT}') "grossWt",
                to_char(coalesce(b."ITM_RATE",0),'${MONEY}') rate,to_char(coalesce(b."LBR_RATE",0),'${MONEY}') "lbrRate",
                to_char(coalesce(b."LBR_AMT",0),'${MONEY}') "lbrAmt",to_char(coalesce(b."ITM_GHT_WT",0),'${WEIGHT}') "ghtWt",
                b."RATE_FIX" "rateFix",b."custom"
           FROM "SL_ORD_DATA" a
           JOIN "SL_ORD_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
            AND b."CO_YEAR"=a."CO_YEAR" AND b."CO_BOOK"=a."CO_BOOK" AND b."VCH_NO"=a."VCH_NO"
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
            AND (coalesce(a."ADV_AMT",0)-coalesce(a."ORD_ADJ_AMT",0)>0
              OR (b."TAG_SALE"='N' AND btrim(a."AC_CODE") IN ('00020',$4)))
          ORDER BY a."VCH_DATE" DESC,a."VCH_NO" DESC,b."SR_NO"`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        text(acCode),
      ),
    ),
  );
}

export interface SaleItemStock {
  itName: string;
  /** null: no stock rows, the label stays "Itm Stk :" (:13050-13053). */
  stock: { pcs: number; grossWt: string; netWt: string } | null;
}

/**
 * SAL-097 to 100: the item's name and its stock on the bill date, from the year's MAIN_STOCK rows: the untagged ones for
 * a row without a tag (:13043), every one for a tagged row (:13058).
 */
export function saleItemStock(
  prisma: any,
  scope: Scope,
  query: { itCode: string; vchDate: string; tagged: boolean },
): Promise<SaleItemStock> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(query.vchDate)))
    throw new SaleValidationError('vchDate must be YYYY-MM-DD');
  return read(prisma, scope, async (tx) => {
    const itCode = text(query.itCode);
    const [item]: Row[] = await tx.$queryRawUnsafe(
      `SELECT "IT_NAME" name FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("IT_CODE"::text)=$3 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      itCode,
    );
    const yearRows = yearStockRowsSql(
      { tenant: '$1', company: '$2', location: '$3', year: '$4' },
      { tags: query.tagged },
    );
    const [stock]: Row[] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int n,
              sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END*coalesce("ITM_PCS",0))::float8 pcs,
              to_char(sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END*coalesce("ITM_GWT",0)),'${MONEY}') gwt,
              to_char(sum(CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END*coalesce("ITM_NWT",0)),'${MONEY}') nwt
         FROM ${yearRows} y
        WHERE btrim("IT_CODE"::text)=$5
          AND "VCH_DATE"::date<=$6::date AND ($7::boolean OR "TAG_NO"='N')`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear ?? '',
      itCode,
      toIsoDate(query.vchDate),
      query.tagged,
    );
    return {
      itName: text(item?.name),
      stock: num(stock?.n)
        ? { pcs: num(stock!.pcs), grossWt: text(stock!.gwt), netWt: text(stock!.nwt) }
        : null,
    };
  });
}

/**
 * SAL-408, SAL-409 (:16534): F1 in Voucher No, every bill of the book and year. `differs`, Ctrl+V (:16874): the bills whose
 * party name is not the master's, the cash party 00045 apart.
 */
export function saleBillList(
  prisma: any,
  scope: Scope,
  differs: boolean,
): Promise<Array<Record<string, string>>> {
  return read(prisma, scope, async (tx) =>
    trimmed(
      await tx.$queryRawUnsafe(
        `SELECT a."VCH_NO" "vchNo",to_char(a."VCH_DATE",'DD/MM/YYYY') "vchDate",a."BILL_NO" "refNo",
                a."AC_NAME" "partyName",a."VCH_DESC" "vchDesc",b.ref "refBy",a."MAIN_USER" "user",
                to_char(coalesce(a."TOT_AMT",0),'${MONEY}') "billAmt",b.code "masterAc",b.name "masterName"
           FROM "SL_DATA" a
           LEFT JOIN LATERAL (SELECT m."AC_CODE" code,m."AC_NAME" name,m."AC_REF_NAME" ref FROM "AC_MAST" m
                WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE" LIMIT 1) b ON true
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
            AND (NOT $6::boolean OR (lower(btrim(b.name))<>lower(btrim(coalesce(a."AC_NAME",''))) AND btrim(a."AC_CODE") NOT IN ('00045','WALKIN')))
          ORDER BY a."VCH_NO"`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coYear ?? '',
        scope.coBook ?? '',
        differs,
      ),
    ),
  );
}

/**
 * SAL-451, :20367-20378: the PAN box after the save asked for the party's PAN. The desktop writes it over whatever is
 * there; the box opens only for a party without one, so a PAN saved meanwhile by another operator stands.
 */
export async function saveSalePartyPan(
  prisma: any,
  scope: Scope,
  body: { acCode: string; pan: string },
): Promise<{ updated: true }> {
  const pan = text(body.pan).toUpperCase();
  if (!pan || pan.length > 12) throw new SaleValidationError('Pan No takes 1 to 12 characters');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const changed = await tx.$executeRawUnsafe(
      `UPDATE "AC_MAST" SET "AC_PANNO"=$4 WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE"::text)=$3
          AND btrim(coalesce("AC_PANNO",''))=''`,
      scope.tenantId,
      scope.coCode,
      text(body.acCode),
      pan,
    );
    if (!changed) throw new SaleValidationError('This party already has a Pan No');
    return { updated: true as const };
  });
}

/**
 * SAL-433, SAL-434: the party's opening balance beside the bill (LOpAmt). DC_Main.MsAcBal up to the bill's date and time:
 * now for a new bill, its own VCH_TIME for a saved one (:14274), which is then reduced by the old-metal purchases linked
 * to it (:14275-14286) and by what was adjusted against it (AD_ADJ, :14288-14299). A linked purchase counts only when
 * its own rows are in the opening: the web writes it in the bill's own second.
 */
export async function saleOpeningBalance(
  prisma: any,
  scope: Scope & { dataType?: string },
  query: { acCode: string; vchDate: string; vchNo: string },
): Promise<{ amount: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(query.vchDate)))
    throw new SaleValidationError('vchDate must be YYYY-MM-DD');
  const vchNo = text(query.vchNo) ? formatVoucherNo(text(query.vchNo)) : '';
  const [bill]: Row[] = vchNo
    ? await read(prisma, scope, (tx) =>
        tx.$queryRawUnsafe(
          `SELECT to_char(s."VCH_TIME",'YYYY-MM-DD HH24:MI:SS') at,
                  (SELECT coalesce(sum(p."TOT_AMT"),0) FROM "PR_DATA" p WHERE p.tenant_id=s.tenant_id
                     AND p."CO_CODE"=s."CO_CODE" AND p."LC_CODE"=s."LC_CODE" AND p."SL_BILL_YRCD"=s."CO_YEAR"
                     AND p."SL_BILL_DBCD"=s."CO_BOOK" AND p."SL_BILL_NO"=s."VCH_NO"
                     AND p."VCH_TIME"<date_trunc('second',s."VCH_TIME"))::float8 purchases,
                  (SELECT coalesce(sum(d."ADJ_AMT"),0) FROM "AD_ADJ" d WHERE d.tenant_id=s.tenant_id
                     AND d."CO_CODE"=s."CO_CODE" AND d."LC_CODE"=s."LC_CODE" AND d."SBILL_YRCD"=s."CO_YEAR"
                     AND d."SBILL_DBCD"=s."CO_BOOK" AND d."SBILL_NO"=s."VCH_NO")::float8 adjusted
             FROM "SL_DATA" s WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."CO_YEAR"=$4
              AND s."CO_BOOK"=$5 AND s."VCH_NO"=$6 LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          scope.coYear ?? '',
          scope.coBook ?? '',
          vchNo,
        ),
      )
    : [];
  const opening = await accountOpeningBalance(
    prisma,
    { ...scope, coYear: scope.coYear ?? '' },
    text(query.acCode),
    text(bill?.at) || text(query.vchDate),
  );
  let amount = opening.amount;
  // A zero opening is left alone, as the desktop's two branches do.
  for (const part of [num(bill?.purchases), num(bill?.adjusted)]) if (amount !== 0) amount -= part;
  return { amount: round(amount, 2) };
}

/**
 * SAL-101, TagItmImage (TR_SALE.cs:16666-16767): the picture of a row. A row with a design and a design image shows that
 * image (type D), another one its tag's own by tag number and serial. Read under the Sales right, as on the desktop.
 */
export async function saleRowImage(
  prisma: any,
  scope: Scope,
  row: { tagNo: string; vchSrno: number; designNo: string; designImageId: string },
): Promise<{ mimeType: string; data: string } | null> {
  const design = text(row.designImageId);
  const byDesign = design !== '' && design !== 'N' && text(row.designNo) !== '';
  const entityKey = byDesign ? design : text(row.tagNo);
  if (!entityKey || entityKey === 'N') return null;
  const { image } = await getEntityImageState(prisma, {
    ...{ tenantId: scope.tenantId, coCode: scope.coCode, entityKey },
    // A design's picture belongs to the company (images/orderImage.ts), a tag's to its location.
    ...(byDesign
      ? { entityType: 'DESIGN', lcCode: '', instance: 0, imageType: 'D' }
      : { entityType: 'TAG', lcCode: scope.lcCode, instance: num(row.vchSrno) }),
  });
  return image.state === 'present' ? { mimeType: image.mimeType, data: image.data } : null;
}
