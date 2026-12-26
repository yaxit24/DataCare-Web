import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { salePrintFiles } from './salePrintChoice.js';

/**
 * G14 (WP-P1, D8): the Wh Sales print choice of TR_WH_SALE.
 *
 * - `PrintVchSet` (TR_WH_SALE.cs:11929-11990), run on load and after every save: the book's PRINT_MAST files
 *   (`PRINT_TYPE` = the main book, `BOOK_TYPE` = the book type), a blank entry first, the `PRINT_SET_A = 'Y'` one
 *   selected; with none for the company the list is company "01"'s; with none there either, `RateCutItmBill` for a
 *   RATE CUT book and `WhSalesBill` for any other (:11975-11984).
 * - `BtnTagSet_Click` (:17401-17410) makes the chosen file the default ("Print Report Default Set"), the same two
 *   updates as TR_SALE's Set (`setSalePrintDefault`).
 * - `BtnPrint_Click` (:13654-13845): the print right, then MS_PRINT (Original ticked, Duplicate ticked when
 *   CO_SET.DUP_PRINT = 'Y', MS_PRINT.cs:314, :389-396), then the chosen file, one copy per ticked box with
 *   `InVoiceType = 'ORIGINAL' / 'DUPLICATE' / 'TRIPLICATE'` (:13822-13841).
 *
 * The web prints HTML/PDF, so each file name maps to a web template. WhSalesBill is the one web template of a WH SALES
 * book; any other name prints with it. The response says so (`X-Print-Template: …; default`), as the Sales print
 * choice does (salePrintChoice.ts), and the file list names those files (`noWebLayout`) so the screen shows a note when
 * one is chosen, before anything is printed. The HUID box (WhHuidPrint) and the item-image box (WhSalesImage, hidden unless a
 * registration shows it, :4872, :11856) have no web template.
 */
export const WH_DEFAULT_FILE = (mainBook: string): string =>
  mainBook === 'RATE CUT' ? 'RateCutItmBill' : 'WhSalesBill';

const TEMPLATES: Record<string, string> = {
  whsalesbill: 'wh-sales-bill',
  // WP-P1F: RateCutItmBill.spec.json is WhSalesBill.spec.json without the group's Gr Wt subtotal (its only difference).
  ratecutitmbill: 'rate-cut-itm-bill',
  // WP-W1: WhSalesBillSumm (wholesaleBillLayouts.ts); RateCutBill prints for a voucher with no lines (:13782-13786).
  whsalesbillsumm: 'wh-sales-bill-summ',
  ratecutbill: 'rate-cut-bill',
};

export function chooseWholesaleTemplate(fileRaw: unknown): {
  file: string;
  template: string;
  isDefault: boolean;
} {
  const file = String(fileRaw ?? '').trim();
  const known = TEMPLATES[file.toLowerCase()];
  return { file, template: known ?? 'wh-sales-bill', isDefault: !known };
}

/** `InVoiceType` of each MS_PRINT copy (TR_WH_SALE.cs:13824-13841). */
export const WH_INVOICE_TYPES: Record<string, string> = {
  O: 'ORIGINAL',
  D: 'DUPLICATE',
  T: 'TRIPLICATE',
  // Wh Summ's bills on the Sales Report (RP_ALL.cs:11042).
  S: 'DUPLICATE FOR SUPPLIER',
};

export async function wholesalePrintFiles(
  prisma: any,
  scope: VoucherScope,
): Promise<{
  files: string[];
  selected: string;
  fromCompany: string;
  duplicate: boolean;
  /** The listed files with no web layout: Print uses the WhSalesBill layout for them and the screen says so. */
  noWebLayout: string[];
}> {
  const list = await salePrintFiles(prisma, scope, WH_DEFAULT_FILE);
  const settings = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    resolveSettingsBehaviorTx(tx, scope),
  );
  return {
    ...list,
    duplicate: settings.duplicatePrint,
    noWebLayout: list.files.filter((file) => file && chooseWholesaleTemplate(file).isDefault),
  };
}
