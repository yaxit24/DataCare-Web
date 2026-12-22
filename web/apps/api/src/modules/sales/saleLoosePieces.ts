import { withTxBudget } from '../shared/txBudget.js';
import { barTagAvailableSql } from '../shared/stockSql.js';
import { SaleValidationError } from './sales.js';

/**
 * The loose pieces of the Sales grid (SAL-060): a piece a customer returned without a tag number goes back into stock
 * as BAR_DETL TAG_NO 'N' with its own VCH_SRNO, and typing N in TagNo sells that piece (TR_SALE.cs:12234-12342). The row
 * is saved with TAG_NO 'N' and VCH_SRNO from column 52 (:15231, :15283), and Sale_Stk copies both into the '-' stock
 * row (Ac_Stock.cs:108), so the piece's `HAVING SUM(+/- VCH_SRNO) > 0` balance goes to zero and it leaves the list.
 */
type Scope = { tenantId: string; coCode: string; lcCode: string };
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

/** The tag cell's 'N' is a row without a tag; the serial beside it names the piece. */
export function saleLineTag<T extends { tagNo?: string }>(line: T): T {
  return text(line.tagNo).toUpperCase() === 'N' ? { ...line, tagNo: undefined } : line;
}

export interface LoosePiece {
  tagNo: string;
  itName: string;
  itCode: string;
  designNo: string;
  grossWt: string;
  netWt: string;
  mrp: string;
  vchSrno: number;
}

/** :12234 and :12313: the N pieces in stock, not issued to an employee, of the book's item type, newest first. */
export async function saleLoosePieces(
  prisma: any,
  scope: Scope,
  itType: string,
): Promise<LoosePiece[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM (
         SELECT DISTINCT ON (coalesce(b."VCH_SRNO",0),coalesce(b."IT_CODE"::text,''))
                coalesce(b."VCH_SRNO",0)::float8 srno,b."IT_CODE" ic,i."IT_NAME" name,b."DESIGN_NO" design,
                to_char(coalesce(b."ITM_GWT",0),'FM999999990.000') gwt,to_char(coalesce(b."ITM_NWT",0),'FM999999990.000') nwt,
                to_char(coalesce(b."ITM_MRP",0),'FM999999999990.00') mrp,b."VCH_DATE" d
           FROM "BAR_DETL" b
           LEFT JOIN "ITEM_MAST" i ON i.tenant_id=b.tenant_id AND i."CO_CODE"=b."CO_CODE" AND i."IT_CODE"=b."IT_CODE"
          WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."TAG_NO"='N'
            AND coalesce(b."VCH_SRNO",0)<>0 AND coalesce(b."EMP_ISU"::text,'')<>'Y'
            AND ($4 IN ('','A') OR upper(btrim(b."IT_TYPE"::text))=$4)
            AND ${barTagAvailableSql('b', true)}
          ORDER BY coalesce(b."VCH_SRNO",0),coalesce(b."IT_CODE"::text,''),b.row_id) p
        ORDER BY p.d DESC NULLS LAST,p.srno DESC`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(itType).toUpperCase(),
    );
    return rows.map((r) => ({
      ...{ tagNo: 'N', itName: text(r.name), itCode: text(r.ic), designNo: text(r.design) },
      ...{ grossWt: text(r.gwt), netWt: text(r.nwt), mrp: text(r.mrp), vchSrno: num(r.srno) },
    }));
  });
}

interface LooseLine {
  itCode?: string;
  tagNo?: string;
  vchSrno?: number;
  isuNo?: string;
}

/**
 * The VCH_SRNO of each line without a tag, by line index. A new pick must still be in stock: the piece's BAR_DETL row is
 * locked first, so two bills cannot both sell it (the desktop checks only when the cell is entered). A line whose item
 * is no longer the piece's is an ordinary loose line. An approval line keeps its source's serial, which was checked
 * against APR_DETL; a serial BAR_DETL does not know is kept on an edit of the bill that already holds it.
 */
export async function issueLoosePiecesTx(
  tx: any,
  scope: Scope,
  lines: readonly LooseLine[],
  isEdit: boolean,
): Promise<Map<number, number>> {
  const serials = new Map<number, number>();
  const taken = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const serial = num(line.vchSrno);
    if (line.tagNo || !serial) continue;
    if (text(line.isuNo)) {
      serials.set(index, serial);
      continue;
    }
    const itCode = text(line.itCode);
    const pieces: Row[] = await tx.$queryRawUnsafe(
      `SELECT row_id,btrim("IT_CODE"::text) ic FROM "BAR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"='N' AND coalesce("VCH_SRNO",0)=$4::numeric
        ORDER BY row_id FOR UPDATE`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      serial,
    );
    if (!pieces.length) {
      if (isEdit) serials.set(index, serial);
      continue;
    }
    if (!pieces.some((p) => text(p.ic) === itCode)) continue;
    const key = `${serial}|${itCode}`;
    // Read after the lock: a bill that sold the piece meanwhile has committed its stock row.
    const [live]: Row[] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "BAR_DETL" b
        WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."TAG_NO"='N'
          AND coalesce(b."VCH_SRNO",0)=$4::numeric AND btrim(b."IT_CODE"::text)=$5 AND ${barTagAvailableSql('b', true)}`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      serial,
      itCode,
    );
    if (taken.has(key) || num(live?.n) === 0)
      throw new SaleValidationError(
        `The loose piece on row ${index + 1} (${itCode}) is not in stock any more`,
      );
    taken.add(key);
    serials.set(index, serial);
  }
  return serials;
}
