import { GOLD_PURCHASE, GOLD_SALES } from '../ops/seedBookSlots.js';

/**
 * B376: the links the installer's template gives the gold pair, as a company provisioned today has them (installer
 * GROUP_MAST.json 916/FGL/GO/ORD and BAL_GR.json GO -> 00003 / 00008; BOOK_DETL.json slots of the gold books, in the web's
 * book codes: seedCompany.ts BOOKS, seedLiteSalesBooks.ts, seedLitePurchaseBooks.ts, seedBookSlots.ts). The list is held
 * equal to what provisioning writes by companyScreenGoldLinks.routes.db.test.ts.
 */
export const TEMPLATE_GOLD_GROUPS: readonly string[] = ['916', 'FGL', 'GO', 'ORD'];
export const TEMPLATE_GOLD_TRADE_TYPES: readonly string[] = ['GO'];
export const TEMPLATE_GOLD_BOOK_SLOTS: ReadonlyArray<
  readonly [book: string, srNo: number, account: string]
> = [
  ['032', 1, GOLD_SALES],
  ['035', 1, GOLD_PURCHASE],
  ['041', 1, GOLD_PURCHASE],
  ['346', 1, GOLD_SALES],
  ['348', 1, GOLD_PURCHASE],
  ['KRR', 1, GOLD_PURCHASE],
  ['LBR', 1, GOLD_SALES],
  ['PR', 1, GOLD_PURCHASE],
  ['PRT', 1, GOLD_PURCHASE],
  ['RTC', 1, GOLD_SALES],
  ['RTC', 2, GOLD_PURCHASE],
  ['SL', 1, GOLD_SALES],
  ['SRT', 1, GOLD_SALES],
  ['TPR', 1, GOLD_PURCHASE],
  ['TSL', 1, GOLD_SALES],
  ['TSL', 2, GOLD_PURCHASE],
  ['TSP', 6, GOLD_SALES],
  ['TSP', 7, GOLD_PURCHASE],
  ['WHS', 1, GOLD_SALES],
  ['WHS', 2, GOLD_PURCHASE],
];
/** The web's default accounts the gold links had before O7; a copied value equal to one of them is no choice of the shop's. */
const OLD_DEFAULT: Record<string, string> = { [GOLD_SALES]: 'SALES', [GOLD_PURCHASE]: 'PURCHASE' };

/**
 * The repair B376 on a company just copied from 01 with no old company chosen (MS_YEAR.cs:1557-1591 copies 01's rows as
 * they are). Where the template has 00003 / 00008 and the copied value is the web's old default SALES / PURCHASE, the
 * template's account is written (a book slot with that account's name); any other value is the shop's own and stays, as
 * the desktop copies it. Runs after provisioning, so the company has 00003 / 00008 even where 01 lacks them.
 */
export async function mendTemplateGoldLinksTx(
  tx: any,
  tenant: string,
  coCode: string,
): Promise<void> {
  for (const [table, key, codes] of [
    ['GROUP_MAST', 'GR_CODE', TEMPLATE_GOLD_GROUPS],
    ['BAL_GR', 'TRAD_TYPE', TEMPLATE_GOLD_TRADE_TYPES],
  ] as const)
    for (const [column, account] of [
      ['SALE_AC', GOLD_SALES],
      ['PURC_AC', GOLD_PURCHASE],
    ] as const)
      await tx.$executeRawUnsafe(
        `UPDATE "${table}" SET "${column}"=$3 WHERE tenant_id=$1 AND "CO_CODE"=$2
           AND btrim("${key}") = ANY($4::text[]) AND btrim("${column}")=$5`,
        tenant,
        coCode,
        account,
        codes,
        OLD_DEFAULT[account],
      );
  for (const [book, srNo, account] of TEMPLATE_GOLD_BOOK_SLOTS)
    await tx.$executeRawUnsafe(
      `UPDATE "BOOK_DETL" d SET "AC_CODE"=$5::text,
         "AC_NAME"=coalesce((SELECT a."AC_NAME" FROM "AC_MAST" a WHERE a.tenant_id=$1 AND a."CO_CODE"=$2
                               AND a."AC_CODE"=$5::text ORDER BY a.row_id LIMIT 1),d."AC_NAME")
        WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND btrim(d."CO_BOOK")=$3 AND d."SR_NO"=$4 AND btrim(d."AC_CODE")=$6`,
      tenant,
      coCode,
      book,
      srNo,
      account,
      OLD_DEFAULT[account],
    );
}
