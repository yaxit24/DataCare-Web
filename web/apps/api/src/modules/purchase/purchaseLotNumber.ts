import type { VoucherScope } from '../vouchers/numbering.js';
import { withTxBudget } from '../shared/txBudget.js';

const text = (value: unknown): string => String(value ?? '').trim();
/** `Val(Right(lot, n))`: the leading digits of the last n characters. */
const tail = (lot: string, digits: number): number => {
  const parsed = Number.parseFloat(lot.slice(-digits));
  return Number.isFinite(parsed) ? parsed : 0;
};

export interface LotNumberQuery {
  /** lot: the LotNo cell (LotNoGen, TR_PURC.cs:10748-10778). item: the ItmLot cell (ItmLotGen, :10780-10811). */
  kind: 'lot' | 'item';
  itCode: string;
  /** The cell's own text: only a blank cell is pushed past the other rows (:10760, :10792). */
  own: string;
  /** The bill's date; ItmLot carries its month (:10800-10804). */
  date: string;
  /** The grid's other rows. */
  others: Array<{ itCode?: unknown; lot?: unknown }>;
}

/**
 * F1 in LotNo or ItmLot: the product code, then the location when it is not 00, then the next serial of that product.
 * LotNo takes five digits after the lots of LOT_DETL; ItmLot four, after the month of the bill and the last digit of the
 * year's first part, counted over the ITM_LOT_DETL lots of that year digit.
 */
export async function nextPurchaseLotNo(
  prisma: any,
  scope: VoucherScope,
  query: LotNumberQuery,
): Promise<{ lotNo: string }> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const codes = [query.itCode, ...query.others.map((row) => text(row.itCode))].filter(Boolean);
    const items: Array<{ code: string; pr: string }> = await tx.$queryRawUnsafe(
      `SELECT "IT_CODE" AS code, coalesce("PR_CODE",'') AS pr FROM "ITEM_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=ANY($3::text[])`,
      scope.tenantId,
      scope.coCode,
      codes,
    );
    const product = new Map(items.map((item) => [text(item.code), text(item.pr)]));
    const pr = product.get(query.itCode) ?? '';
    const yearDigit = String(scope.coYear ?? '').slice(3, 4);
    const digits = query.kind === 'lot' ? 5 : 4;
    const [last]: Array<{ serial: string }> =
      query.kind === 'lot'
        ? await tx.$queryRawUnsafe(
            `SELECT right("LOT_NO",5) AS serial FROM "LOT_DETL"
              WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "PR_CODE"=$4 AND right("LOT_NO",5) ~ '^[0-9]{5}$'
              ORDER BY 1 DESC LIMIT 1`,
            ...[scope.tenantId, scope.coCode, scope.lcCode, pr],
          )
        : await tx.$queryRawUnsafe(
            `SELECT right("LOT_NO",4) AS serial FROM "ITM_LOT_DETL"
              WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "PR_CODE"=$4 AND substring("LOT_NO",5,1)=$5
              ORDER BY 1 DESC LIMIT 1`,
            ...[scope.tenantId, scope.coCode, scope.lcCode, pr, yearDigit],
          );
    let serial = last ? tail(last.serial, digits) + 1 : 1;
    if (!query.own)
      for (const row of query.others) {
        const lot = text(row.lot);
        if (!lot || (product.get(text(row.itCode)) ?? '') !== pr) continue;
        serial = Math.max(serial, tail(lot, digits) + 1);
      }
    const location = scope.lcCode === '00' ? '' : String(Number.parseFloat(scope.lcCode) || 0);
    const middle = query.kind === 'lot' ? '' : query.date.slice(5, 7) + yearDigit;
    return { lotNo: pr + middle + location + String(serial).padStart(digits, '0') };
  });
}
