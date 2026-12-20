import { SaleValidationError } from './sales.js';

/**
 * The item master facts a sale bill needs, read once per save (moved out of sales.ts, behaviour unchanged):
 * the income account per item (GROUP_MAST.SALE_AC), the stored item type, the item name and the item's PR_CODE /
 * RATE_TYPE. Fails closed on an item without a type or a group income account.
 */
export async function resolveSaleItemMastersTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  lines: ReadonlyArray<{ itCode?: unknown }>,
  opts: { isSalesQuotation: boolean; rateUnfix?: unknown },
): Promise<{
  saleAcByItem: Record<string, string>;
  metalByItem: Record<string, string>;
  nameByItem: Record<string, string>;
  masterByItem: Record<string, { pr: string; rt: string }>;
}> {
  // Per-group income accounts (GROUP_MAST.SALE_AC, fallback salesAc); several → one leg per line (G169).
  const itCodes = Array.from(
    new Set(lines.map((l) => String(l.itCode ?? '').trim()).filter(Boolean)),
  );
  const saleAcByItem: Record<string, string> = {};
  /** ITEM_MAST.IT_TYPE as stored: G gold, S silver, O other (the line grid's cell 59, TR_SALE.cs:15466). */
  const metalByItem: Record<string, string> = {};
  // The Rojmel's IT_DESC carries the item NAME (Ac_Rojmel.Sales_Rojmel selects C.IT_NAME); all 245 real
  // sale metal rows have it populated.
  const nameByItem: Record<string, string> = {};
  // B213: the item pick fills grid cells 61 PR_CODE and 58 RATE_TYPE from ITEM_MAST (TR_SALE.cs:12830-12833).
  const masterByItem: Record<string, { pr: string; rt: string }> = {};
  if (itCodes.length) {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT i."IT_CODE" ic, i."IT_TYPE" metal, i."IT_NAME" iname, i."PR_CODE" pr, i."RATE_TYPE" rt,
              g."SALE_AC" sac FROM "ITEM_MAST" i
         LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id
          AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
         WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text = ANY($3::text[])`,
      scope.tenantId,
      scope.coCode,
      itCodes,
    );
    for (const r of rows) {
      const item = String(r.ic ?? '').trim();
      const account = String(r.sac ?? '').trim();
      const metal = String(r.metal ?? '')
        .trim()
        .toUpperCase();
      if (!item) throw new SaleValidationError(`item not found or invalid: ${item || '?'}`);
      if (!opts.isSalesQuotation && !account)
        throw new SaleValidationError(`missing GROUP_MAST.SALE_AC for item ${item || '?'}`);
      // The desktop sells any item type: TR_SALE has no metal check, and items of type 'O' (other) were sold in the
      // 2024-25 year. Only an item without a type is refused, as a configuration gap.
      if (!metal) {
        throw new SaleValidationError(`invalid ITEM_MAST.IT_TYPE for item ${item || '?'}`);
      }
      if (account) saleAcByItem[item] = account;
      metalByItem[item] = metal;
      nameByItem[item] = r.iname != null ? String(r.iname) : '';
      masterByItem[item] = { pr: String(r.pr ?? '').trim(), rt: String(r.rt ?? '').trim() };
    }
    const missingItems = itCodes.filter((item) => !metalByItem[item]);
    if (missingItems.length) {
      throw new SaleValidationError(`item configuration missing: ${missingItems.join(', ')}`);
    }
    const missing = itCodes.filter((item) => !saleAcByItem[item]);
    if (!opts.isSalesQuotation && missing.length)
      throw new SaleValidationError(
        `item/group posting configuration missing: ${missing.join(', ')}`,
      );
    if (opts.rateUnfix) {
      const missingMetal = itCodes.filter((item) => !metalByItem[item]);
      if (missingMetal.length)
        throw new SaleValidationError(
          `item metal type missing for unfixed sale: ${missingMetal.join(', ')}`,
        );
    }
  }
  return { saleAcByItem, metalByItem, nameByItem, masterByItem };
}
