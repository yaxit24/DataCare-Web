import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';
import { SALE_RETURN_MESSAGES } from './saleReturnSaveChecks.js';
import type { SaleReturnLineInput } from './saleReturnReceived.js';

/** The bill the return names (SL_DATA.ISU_NO, ISU_DBCD, ISU_YRCD). */
export interface ReturnedBill {
  coYear: string;
  coBook: string;
  voucherNo: string | number;
}

const text = (value: unknown): string => String(value ?? '').trim();
const notSold = (tagNo: string) =>
  new SaleValidationError(`tag is not currently sold or was already returned: ${tagNo}`);

/**
 * WEB-CHANGE (SRT-170): a sold tag comes back once. The desktop checks nothing at the save: a tag of any year, with or
 * without its bill, is taken back (only the F1 list is the bill's, TR_SALE_RTN.cs:3870-3890), and so is one that is in
 * stock already. The web takes back the same tags and refuses only what would put one piece in stock twice:
 *
 * - The tag is a line of the bill named on the return: that line says which piece it is. It must be out of stock, and no
 *   return of that bill, nor one that did not name the tag's bill, may hold it.
 * - No bill holds it (none named, or another): the number stands for the piece. No piece with that number may be in stock,
 *   and what last happened to it must be a retail sale of the item. A number the company has never moved, a piece sold
 *   before the shop's data starts, has nothing against it.
 *
 * The line becomes a new instance of the number (returnLineTagsTx, :16644), so the sold one stays sold. Answers the sold
 * line's ITM_MRP by line index: the import copies it into TagMrp (column 35, :16613), the MRP of the returned tag's
 * BAR_DETL row (:14099).
 */
export async function assertReturnedTagsTx(
  tx: any,
  scope: VoucherScope,
  bill: ReturnedBill | undefined,
  lines: SaleReturnLineInput[],
): Promise<Map<number, number>> {
  const soldMrp = new Map<number, number>();
  const seen = new Set<string>();
  const place = [scope.tenantId, scope.coCode, scope.lcCode];
  for (const [index, line] of lines.entries()) {
    const tagNo = text(line.tagNo);
    // 'N' is the desktop's loose-stock marker, not a tag (:3917, :4773, :8585, :13387; G191).
    if (tagNo === '' || tagNo.toUpperCase() === 'N') continue;
    // WP-27 D8: the desktop's own text for a repeated tag (TR_SALE_RTN.cs:9313).
    if (seen.has(tagNo)) throw new SaleValidationError(SALE_RETURN_MESSAGES.duplicateTag);
    seen.add(tagNo);
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `tag-issue|${scope.coCode}|${scope.lcCode}|${tagNo}`,
    );
    const itCode = text(line.itCode);
    const onBill = bill ? await billLinesTx(tx, place, bill, tagNo, itCode) : [];
    const sold =
      onBill.length === 1
        ? await soldOnBillTx(tx, place, bill!, tagNo, onBill[0]!)
        : await soldAnywhereTx(tx, place, tagNo, itCode);
    if (!sold) throw notSold(tagNo);
    soldMrp.set(index, sold.mrp);
  }
  return soldMrp;
}

interface SoldLine {
  id: number;
  day: string;
  mrp: number;
}

const billLinesTx = (
  tx: any,
  place: unknown[],
  bill: ReturnedBill,
  tagNo: string,
  itCode: string,
): Promise<SoldLine[]> =>
  tx.$queryRawUnsafe(
    `SELECT coalesce("VCH_SRNO",0)::float8 AS id, to_char("VCH_DATE",'YYYY-MM-DD') AS day,
            coalesce("ITM_MRP",0)::float8 AS mrp
       FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5
        AND "VCH_NO"=$6 AND btrim("TAG_NO"::text)=$7 AND btrim("IT_CODE"::text)=$8 LIMIT 2`,
    ...place,
    bill.coYear,
    bill.coBook,
    formatVoucherNo(bill.voucherNo),
    tagNo,
    itCode,
  );

/** Pieces with the number that are in stock now, by their id. */
const inStockTx = async (tx: any, place: unknown[], tagNo: string): Promise<number[]> => {
  const rows: Array<{ id: number }> = await tx.$queryRawUnsafe(
    `SELECT coalesce("VCH_SRNO",0)::float8 AS id FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND btrim("TAG_NO"::text)=$4
      GROUP BY 1 HAVING sum(CASE WHEN "ITM_SIGN"::text='+' THEN 1 ELSE -1 END)>0`,
    ...place,
    tagNo,
  );
  return rows.map((row) => row.id);
};

async function soldOnBillTx(
  tx: any,
  place: unknown[],
  bill: ReturnedBill,
  tagNo: string,
  sold: SoldLine,
): Promise<SoldLine | null> {
  const inStock = await inStockTx(tx, place, tagNo);
  if (inStock.includes(sold.id)) return null;
  const returns: Array<{ named: boolean; id: number; later: boolean }> = await tx.$queryRawUnsafe(
    `SELECT coalesce(btrim(a."ISU_NO"::text)=$7 AND btrim(a."ISU_DBCD"::text)=$6
              AND coalesce(nullif(btrim(a."ISU_YRCD"::text),''),a."CO_YEAR"::text)=$5,false) AS named,
            coalesce(r."VCH_SRNO",0)::float8 AS id, r."VCH_DATE">=$8::date AS later
       FROM "SL_DETL_RTN" r JOIN "SL_DATA" a
         ON a.tenant_id=r.tenant_id AND a."CO_CODE"=r."CO_CODE" AND a."LC_CODE"=r."LC_CODE"
        AND a."CO_YEAR"=r."CO_YEAR" AND a."CO_BOOK"=r."CO_BOOK" AND a."VCH_NO"=r."VCH_NO"
      WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND btrim(r."TAG_NO"::text)=$4
        AND NOT EXISTS (
          SELECT 1 FROM "SL_DETL" d WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE" AND d."LC_CODE"=a."LC_CODE"
             AND d."CO_YEAR"::text=coalesce(nullif(btrim(a."ISU_YRCD"::text),''),a."CO_YEAR"::text)
             AND d."CO_BOOK"::text=a."ISU_DBCD"::text AND d."VCH_NO"::text=a."ISU_NO"::text
             AND btrim(d."TAG_NO"::text)=$4
             AND NOT (d."CO_YEAR"::text=$5 AND d."CO_BOOK"::text=$6 AND d."VCH_NO"::text=$7))`,
    ...place,
    tagNo,
    bill.coYear,
    bill.coBook,
    formatVoucherNo(bill.voucherNo),
    sold.day,
  );
  // A return without the tag's bill is this sale's when it is dated after it, or its piece is still here; one whose own
  // piece this bill sold came before the sale.
  const back = returns.some(
    (row) => row.named || (row.id !== sold.id && (row.later || inStock.includes(row.id))),
  );
  return back ? null : sold;
}

async function soldAnywhereTx(
  tx: any,
  place: unknown[],
  tagNo: string,
  itCode: string,
): Promise<{ mrp: number } | null> {
  if ((await inStockTx(tx, place, tagNo)).length) return null;
  const last: Array<{ sold: boolean; mrp: number }> = await tx.$queryRawUnsafe(
    `SELECT s.mrp IS NOT NULL AND EXISTS (
              SELECT 1 FROM "MAIN_STOCK" o WHERE o.tenant_id=m.tenant_id AND o."CO_CODE"=m."CO_CODE" AND o."LC_CODE"=m."LC_CODE"
                 AND o."CO_YEAR"=m."CO_YEAR" AND o."CO_BOOK"=m."CO_BOOK" AND o."VCH_NO"=m."VCH_NO" AND o."TAG_NO"=m."TAG_NO"
                 AND o."ITM_SIGN"::text='-') AS sold,
            coalesce(s.mrp,0)::float8 AS mrp
       FROM "MAIN_STOCK" m
       LEFT JOIN LATERAL (
         SELECT coalesce(d."ITM_MRP",0) AS mrp FROM "SL_DETL" d
          WHERE d.tenant_id=m.tenant_id AND d."CO_CODE"=m."CO_CODE" AND d."LC_CODE"=m."LC_CODE" AND d."CO_YEAR"=m."CO_YEAR"
            AND d."CO_BOOK"=m."CO_BOOK" AND d."VCH_NO"=m."VCH_NO" AND btrim(d."TAG_NO"::text)=$4
            AND btrim(d."IT_CODE"::text)=$5 LIMIT 1) s ON true
      WHERE m.tenant_id=$1 AND m."CO_CODE"=$2 AND m."LC_CODE"=$3 AND btrim(m."TAG_NO"::text)=$4
      ORDER BY m."VCH_DATE" DESC, m.row_id DESC LIMIT 1`,
    ...place,
    tagNo,
    itCode,
  );
  if (!last.length) {
    // A tag made on the web may be in stock by its TAG_STOCK row alone.
    const web: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "TAG_STOCK" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND btrim("TAG_NO"::text)=$4 LIMIT 1`,
      ...place,
      tagNo,
    );
    return web.length ? null : { mrp: 0 };
  }
  return last[0]!.sold ? { mrp: last[0]!.mrp } : null;
}
