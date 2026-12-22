import { roundHalfEven, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { businessToday } from '../shared/businessClock.js';
import { SaleValidationError } from './sales.js';
import { tagScanRate } from './saleTagScan.js';

/**
 * What a chosen item brings into the Sales grid row beside its name (NextDm TR_SALE.cs:12700-12790): the item's
 * RATE_TYPE, the day's rate of its group (RATE_MAST of the bill date, else of today, :12719-12753, the same arithmetic as
 * a scanned tag), its standard labour rate (:12760-12773) and its Lbr% (:12774-12788). The screen applies them only to
 * the cells the desktop finds empty.
 */
type Scope = { tenantId: string; coCode: string; lcCode: string };
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

export interface SaleItemPick {
  found: boolean;
  itCode: string;
  rateType: string;
  /** Column 22: absent leaves the cell, null blanks it (no day rate), else the rate. Only for a row without MRP. */
  rate?: number | null;
  labourRate: number;
  labourPct: number;
  /** SAL-180, F1 in the old-gold grid's Rate: Math.Round(GR_RATE of the bill date / 10, 0), 0 without one (:7485-7504). */
  oldMetalRate?: number;
}

export async function saleItemPick(
  prisma: any,
  scope: Scope,
  query: { itCode: string; vchDate: string },
): Promise<SaleItemPick> {
  const itCode = text(query.itCode);
  if (!itCode) throw new SaleValidationError('itCode is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(query.vchDate)))
    throw new SaleValidationError('vchDate must be YYYY-MM-DD');
  const vchDate = toIsoDate(query.vchDate);
  const today = businessToday();
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const [item]: Row[] = await tx.$queryRawUnsafe(
      `SELECT "RATE_TYPE" rate_type,"GR_CODE" gr,coalesce("IT_LBR_RATE",0)::float8 lbr_rate,
              coalesce("LBR_PRC",0)::float8 lbr_prc
         FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("IT_CODE"::text)=$3 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      itCode,
    );
    if (!item) return { found: false, itCode, rateType: '', labourRate: 0, labourPct: 0 };
    const rates: Row[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE"::date::text d,"GR_CODE" gr,"GR_RATE"::float8 rate FROM "RATE_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_DATE"::date IN ($4::date,$5::date)
        ORDER BY "SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      vchDate,
      today,
    );
    const rateOn = (day: string) =>
      rates.find((r) => text(r.d) === day && text(r.gr) === text(item.gr))?.rate as
        number | undefined;
    const rateType = text(item.rate_type);
    const loaded = rates.some((r) => text(r.d) === today);
    return {
      found: true,
      itCode,
      rateType,
      rate: tagScanRate(rateType, 0, loaded, rateOn(vchDate), rateOn(today)),
      labourRate: num(item.lbr_rate),
      labourPct: num(item.lbr_prc),
      oldMetalRate: roundHalfEven(Math.max(num(rateOn(vchDate)), 0) / 10, 0),
    };
  });
}
