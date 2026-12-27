/**
 * The built-in accounts under both codes (C13). A company made on the web has named accounts (seedCompany.ts
 * SYSTEM_ACCOUNTS); one moved over from the desktop keeps the installer's numbers (AC_MAST.json), which are never renamed.
 * Everything that looks for such an account without a book slot or a setting asks for the web's code and takes the one the
 * company has. The numbers are those the desktop names in its source or its TAX_MAST.
 */
export const ACCOUNT_PAIRS = {
  /** CASH ON HAND. */
  CASH: { number: '00001', name: 'Cash on Hand' },
  /** PURCHASE OLD GOLD A/C: GROUP_MAST.PURC_AC of the old gold group. */
  OLDGOLD: { number: '00010', name: 'Purchase Old Gold' },
  /** TDS A/C: TAX_AC of the TDS code (Ac_Ledr.cs:112-114). */
  TDS: { number: '00013', name: 'TDS' },
  /** ORDER ADVANCE, the counter party of an order (TR_SALE_ORD.cs:8447). */
  ORDADV: { number: '00020', name: 'Order Advance' },
  /** CASH SALES A/C, the counter party of a sale (TR_SALE.cs:19125). */
  WALKIN: { number: '00045', name: 'Cash Sales' },
  /** TCS TAX A/C: TAX_AC of the TCS code (Ac_Ledr.cs:96). */
  TCS: { number: '00081', name: 'TCS' },
  /** GST TAX: TAX_AC of every GST code, on a sale and on a purchase alike (Ac_Ledr.cs:94, :397). */
  GST: { number: '00085', name: 'GST' },
  GSTINPUT: { number: '00085', name: 'GST' },
  /** HALLMARK EXP A/C, a purchase's hallmark charge (Ac_Ledr.cs:440). */
  HMEXP: { number: '00096', name: 'Hallmark Expense' },
  /** HALLMARK INC A/C, a sale's hallmark charge (Ac_Ledr.cs:107). */
  HMCHRG: { number: '00097', name: 'Hallmark Income' },
} as const;
export type BuiltInAccount = keyof typeof ACCOUNT_PAIRS;

const isAccount = (account: BuiltInAccount, code: unknown): boolean => {
  const typed = String(code ?? '')
    .trim()
    .toUpperCase();
  return typed === account || typed === ACCOUNT_PAIRS[account].number;
};

/** The cash sale party, 00045 or WALKIN: its name is typed and its bill is paid in full by its Cash. */
export const isCashSaleParty = (code: unknown): boolean => isAccount('WALKIN', code);
/** The order counter party, 00020 or ORDADV. */
export const isOrderCounterParty = (code: unknown): boolean => isAccount('ORDADV', code);

/** The party of a purchase of old metal against a sale: the cash sale party buys as 00050 (TR_PURC.cs:13724-13740). */
export const linkedPurchaseParty = (saleParty: unknown): string =>
  isCashSaleParty(saleParty) ? '00050' : String(saleParty ?? '').trim();
