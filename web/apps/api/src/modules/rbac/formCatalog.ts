import { formAvailability, type EditionPolicy } from '@datacare/core';
/**
 * Canonical form catalog for server-side USER_SET enforcement.
 *
 * `mainMenu/subMenu` are the web labels shown in the rights editor and returned by `/me`.
 * `aliases` preserve desktop MENU_DATA/SUB_MENU names. Desktop authorization is keyed by current
 * location + user + SUB_MENU (MDI_FORM/MS_USER); MAIN_MENU is descriptive and is not relied on as a
 * security key.
 */
export interface FormCatalogEntry {
  mainMenu: string;
  subMenu: string;
  aliases?: readonly string[];
}

const groups: Record<string, readonly string[]> = {
  Company: ['Balance TrFr'],
  Masters: [
    'Accounts',
    'Customers',
    'Party (rich)',
    'Items',
    'Auto Item',
    'Item Groups',
    'Taxes',
    'Metal Rates',
    'Opening Balance',
    'Labour Update',
    'Employees',
    'Books / Series',
    'Products',
    'Locations',
    'Designs',
    'Design Book',
    'Item Cities',
    'Diamonds',
    'Models',
    'States',
    'Loyalty Points',
    'Labour Types',
    'Touch / Purity',
    'Manufacturing',
    'Conversions',
    'Message Templates',
    'Companies',
    'Financial Years',
    'Year Create',
    'Addresses',
    'Live Gold Rate Cfg',
    'Schemes',
    'Counters',
    'Diamond Sizes',
    'Item Stock Limits',
    'Item Weight Slabs',
    'Styles / Columns',
    'Print Formats',
    'e-Invoice GSP Config',
    'Franchise Accounts',
    'Account Group',
    'Trade Master',
  ],
  Sales: [
    'Sales Invoice',
    'Hallmark Sale',
    'Wholesale Sale',
    'Wholesale Quotation',
    'Wholesale Sale Return',
    'Sales Return',
    'Labour Sale',
    'Sales Order',
    'Order Cancel',
    'Estimate',
    'Sales Quotation',
    'Bullion Booking',
    'Bul Sales',
    'Tour / Approval Sale',
    'Approval Return',
    'VP Parcel',
  ],
  Purchase: [
    'Purchase Invoice',
    'Purchase Quotation',
    'Purchase Return',
    'Hallmark Purchase',
    'Consignment Purchase',
    'Other Purchase',
    'Other Income',
    'Other Commission / Expense Voucher',
    'Fine Settlement',
  ],
  Transaction: ['Stock In', 'Stock Out', 'E CrntNote', 'E Invoice'],
  ExtraTran: ['Old Item Sales'],
  Karigar: ['Tour Order'],
  'Cash / Bank': [
    // TR_CASH behind four menus, each with its own right (MDI_FORM.cs:13963, :13992, :15882, :15911; cashBankRights.ts).
    'Cash Received',
    'Bank Received',
    'Multi-Party Receipt',
    'Cash Payment',
    'Bank Payment',
    'Contra',
    'Journal Voucher',
    'Account Opening Bal',
    'Fine JV (metal transfer)',
    'Bill-to-Bill Settle',
    'Bank Reconciliation',
    'Daily Rate',
    'Reminders',
    'Rate Cut (price fixing)',
    'Ledger Adjustment',
    'Employee Salary JV',
    'Card / UPI Receipt',
    'Digital Gold Book',
    'VP Adjustment',
    'Location Amount Transfer',
  ],
  Inventory: [
    'Stock / Tags',
    'Tag Opening',
    'Tag Print',
    'Item Opening (non-tag)',
    'Tag Cancel',
    'Tag Adjust',
    'Tag Weight Diff',
    'Tag Split',
    'Physical Stock',
    'Stock Adjust',
    'Tag Transfer',
    'Counter Transfer',
    'Stone/Dm-Cf',
    'Lot Management',
    'Fine In / Out',
  ],
  Manufacturing: [
    'Karigar Issue',
    'Karigar Receive',
    'Repair Receipt',
    'MFG Issue',
    'MFG Receive',
    'Setting Isu',
    'Setting Rec',
    'Job-work Issue',
    'Job-work Receive',
    'Order Issue',
    'Melting',
  ],
  'Loans (Dhrn)': [
    'Pledge Issue',
    'Pledge Receipt',
    'Interest Receipt',
    'Loan Received',
    'Loan Issue',
  ],
  Membership: ['Members & Loyalty', 'Saving Schemes', 'Gold Adjust'],
  Reports: [
    'Last Visit',
    'Address Print',
    'Entry Check',
    'User Report',
    'Sales Register',
    'Purchase Register',
    'Day Book',
    // The desktop's F11 day book (RP_ROJMEL): metal weights beside money.
    'Rojmel',
    'Final Reports',
    'Trial Balance',
    'Balance Sheet',
    'Account Ledger',
    'Account Balances',
    'Outstanding (Debtors/Creditors)',
    'Bill-wise Outstanding',
    'Cash / Bank Book',
    'Party Statement',
    'HSN Tax Summary',
    'Scheme / Member Adjustments',
    'Scheme Monthly Report',
    'Item Stock Ledger',
    'Monthly Purchase',
    'Purchase by Party',
    'Group Trial Balance',
    'GSTR-2 (Purchase)',
    'Sales Return Register',
    'Karigar Statement',
    'Rate List',
    'Daily Sales Summary',
    'Top Items',
    'Employee Sales',
    'Purchase Return Register',
    'Contra Register',
    'Area-wise Outstanding',
    'Item-Group Stock',
    'Sales GST (Monthly)',
    'Bill Aging',
    'Stock by Location',
    'Purchase by Item',
    'Purchase Rpt',
    'Voucher Register',
    'Trial Balance (Full)',
    'Sales by Group',
    'Cash Day Summary',
    'Customer CRM',
    'Area-wise Sales',
    'Location-wise Sales',
    'GST Input Register',
    'GST Report',
    'Sales Report',
    'Delete Data',
    'Point Report',
    'Approval Report',
    'Order Report',
    'VP Report',
    'Bullion Report',
    'Karigar Report',
    'Repair Report',
    'Pledge Outstanding',
    'Dhiran Report',
    'Loan Report',
    'Karigar Balances',
    'Stock Valuation',
    'Tag-Stock Report',
    'Stock Report',
    'Tag Estimate',
    'Order Zoom',
    'Karigar Ledger',
    'Old Gold / Exchange',
    'Sales by Party',
    'Sales by Item',
    'Monthly Sales',
    'GSTR-1',
    'GSTR-3B',
    'Report Layouts (Crystal)',
    'Form Layouts (Desktop)',
    'HuId Report',
    'ItStk Level',

    'Bill Wise Profit',

    'Physical Stock',

    'Movement',
    'Branch InOut',
    'Other Item Report',
    'Design Move',
    'Consi Report',
    'Old Stock',
    'Trading Report',
    'Tour Report',
    'Tour Tag',
    'Order Track',
    'Graph Report',
    'Mfg InOut',
    'Mfg Lot IsuRec',
    'Mfg Ledger',
  ],
  Utilities: [
    'Utilities Home',
    'Integrations & Rates',
    'Settings',
    'Audit Log',
    'Import / Export',
    'Data Export',
    'Estimate Reset',
    'Data Import',
    'Backup',
    'Data Refresh',
    'Data Repair',
    'Users & Rights',
    'Provision Company',
    'e-Invoice (IRN)',
    'Year-End Close',
    'Voucher Renumber',
    'Reminders',
    'Reminder Entry',
    'Customer Entry',
    'HDD Registry',
    'User Request',
    'Window Tiles',
  ],
};

const aliases: Record<string, readonly string[]> = {
  'Masters/Accounts': ['Party', 'Party Master', 'Account', 'Account Master'],
  'Masters/Customers': ['Party', 'Party Master', 'Customer'],
  'Masters/Party (rich)': ['Party', 'Party Master'],
  'Masters/Items': ['Item', 'Item Master'],
  // MDI_FORM.cs:7660 opens MS_EMP from the 'Employee' button, whose name is the USER_SET SUB_MENU (:7034).
  'Masters/Employees': ['Employee', 'Employee Master'],
  // N212 (G225): the desktop checks USER_SET by the menu button's caption (MsUserRightForm = MsSideBtn, MDI_FORM.cs:7034,
  // :7111, :7264), so each Lite menu's caption must reach the web forms that menu's screen uses. The case labels of the
  // MDI_FORM dispatch: Address :7610, Product :7620, AutoItem :7640, Tax :7670, Party Opening :7680, Purchase Rtn
  // :7893, Approval Isu :8300, Approval Rtn :8312, Fine Jv Entry :8360, Tag Stock :8891, Sales Report :8901,
  // Purchase Rpt :8911, Cash Bank :8941 and Gst Report :8951 (RP_GST's Gstr 1, 2 and 3 views, RP_GST.cs:1340-1392).
  'Masters/Addresses': ['Address'],
  'Masters/Products': ['Product'],
  'Masters/Auto Item': ['AutoItem'],
  'Masters/Taxes': ['Tax'],
  'Cash / Bank/Account Opening Bal': ['Party Opening'],
  // MS_ACCT shows the party's opening balance itself; the web Party page reads and writes it through these routes.
  'Masters/Opening Balance': ['Party', 'Party Opening'],
  'Purchase/Purchase Return': ['Purchase Rtn'],
  'Cash / Bank/Fine JV (metal transfer)': ['Fine Jv Entry'],
  'Reports/Sales Register': ['Sales Report'],
  // WP-11 phase two: the dedicated RP_ALL screen shares the Sales Report caption's USER_SET row with Sales Register.
  'Reports/Sales Report': ['Sales Report'],
  'Reports/Sales by Party': ['Sales Report'],
  'Reports/Sales by Item': ['Sales Report'],
  'Reports/Sales by Group': ['Sales Report'],
  'Reports/Purchase Register': ['Purchase Rpt'],
  'Reports/Purchase Rpt': ['Purchase Rpt'],
  'Reports/Purchase by Party': ['Purchase Rpt'],
  'Reports/Purchase by Item': ['Purchase Rpt'],
  'Reports/Cash / Bank Book': ['Cash Bank'],
  'Reports/GSTR-1': ['Gst Report'],
  'Reports/GSTR-2 (Purchase)': ['Gst Report'],
  'Reports/GSTR-3B': ['Gst Report'],
  'Reports/HSN Tax Summary': ['Gst Report'],
  'Masters/Item Groups': ['Item Group', 'Group Master', 'Group'],
  'Masters/Metal Rates': ['Daily Rate', 'Rate Master'],
  'Masters/Books / Series': ['Book', 'Book Master', 'Books'],
  'Masters/Companies': ['Company', 'Company Create'],
  'Masters/Financial Years': ['Year Select', 'Financial Year'],
  'Masters/Year Create': ['Year Create'],
  'Company/Balance TrFr': ['Balance TrFr', 'Balance Transfer', 'BtmSchm', 'MS_BAL_TRFR'],
  'Masters/Diamond Sizes': ['Dm Size', 'Diamond Size', 'MS_STK_LIMIT'],
  'Masters/Item Stock Limits': ['ItStk Limit', 'Item Stock Limit', 'MS_STK_LIMIT'],
  'Sales/Sales Invoice': ['Sales', 'Sale', 'Gold Tax Invoice'],
  'Sales/Sales Quotation': [
    'Sl Quotation',
    'Sale Quotation',
    'Sales Quotation',
    'SL QUOT',
    'TR_SALE',
  ],
  'Sales/Bul Sales': [
    'Bul Sales',
    'Bullion Sales',
    'Bullion Sale',
    'BUL WH SALE',
    'BUL SALE',
    'TR_BUL_SALE',
  ],
  'Sales/Wholesale Sale': ['Wh Sales', 'Wholesale Sales'],
  'Sales/Wholesale Quotation': ['Wh Quotation', 'WH QUOT', 'WHQUT'],
  'Sales/Wholesale Sale Return': ['WH RTN', 'Wholesale Sales Return', 'TR_WH_SALE_RTN'],
  'Sales/Labour Sale': ['Labour Invoice'],
  'Sales/Tour / Approval Sale': ['Tour', 'Approval Sale', 'Approval Isu'],
  'Sales/Approval Return': ['Tour Return', 'Approval Return', 'Approval Rtn'],
  'Sales/VP Parcel': ['VP Parcel', 'TR_VP'],
  'Purchase/Purchase Invoice': ['Purchase'],
  'Purchase/Purchase Quotation': ['Pr Quotation', 'Purchase Quotation', 'PR QUOT', 'TR_PURC'],
  'Purchase/Hallmark Purchase': ['Purchase HM'],
  'Purchase/Consignment Purchase': ['Consi Purc', 'Consignment Purc', 'CON PUR', 'TR_PR_SL_UAE'],
  'Purchase/Other Commission / Expense Voucher': ['Other Commission', 'Service Comm', 'OTH COMM'],
  'ExtraTran/Old Item Sales': ['Old Item Sales', 'OldItem Sales', 'OLD ITEM SALES', 'TR_PURC'],
  'Transaction/Stock In': ['Stock In', 'INWORD', 'TR_INOUT'],
  'Transaction/Stock Out': ['Stock Out', 'OUTWORD', 'TR_INOUT'],
  'Karigar/Tour Order': ['Tour Order', 'TOUR ORDER', 'TR_SALE_ORD'],
  'Manufacturing/Setting Isu': ['Setting Isu', 'MFG STNG ISU'],
  'Manufacturing/Setting Rec': ['Setting Rec', 'MFG STNG REC'],
  'Transaction/E CrntNote': ['E CrntNote', 'E Credit Note', 'E CRNT', 'TR_SL_EBILL'],
  'Transaction/E Invoice': ['E Invoice', 'E INVOICE', 'TR_SL_EBILL'],
  // Desktop MENU_DATA SM_NAME is 'Contra Entry' (MDI_FORM.cs:8100 `case "Contra Entry"`), so that is
  // the USER_SET right a migrated user holds.
  'Cash / Bank/Contra': ['Contra Entry'],
  'Cash / Bank/Card / UPI Receipt': ['Card Received', 'UPI Received'],
  'Cash / Bank/Journal Voucher': ['Journal', 'JV Entry'],
  'Cash / Bank/Rate Cut (price fixing)': ['Rate Cut'],
  'Cash / Bank/VP Adjustment': ['VP Adjust', 'VP Adjustment'],
  'Inventory/Stock / Tags': ['Stock', 'Tag Stock'],
  'Inventory/Tag Opening': ['Tag Opening Balance', 'Only Tag Entry'],
  'Inventory/Tag Adjust': ['Tag Adjust', 'TAG ADJ', 'TR_TAG_CAN'],
  'Inventory/Stone/Dm-Cf': ['Stone/Dm-Cf', 'SF PRINT', 'TR_PHYSTK'],
  'Inventory/Item Opening (non-tag)': ['Item Opening'],
  'Manufacturing/Karigar Issue': ['Karigar Isu'],
  'Manufacturing/Karigar Receive': ['Karigar Rec'],
  'Manufacturing/Repair Receipt': [
    'Repairing Received',
    'Reparing Received',
    'Repairing Issue',
    'Reparing Issue',
  ],
  'Manufacturing/Job-work Issue': ['Jobwork Issue'],
  'Manufacturing/Job-work Receive': ['Jobwork Receive'],
  'Loans (Dhrn)/Pledge Issue': ['Dhiran Issue', 'Dhrn Issue'],
  'Loans (Dhrn)/Pledge Receipt': ['Dhiran Receipt', 'Dhrn Receipt'],
  'Loans (Dhrn)/Interest Receipt': ['Dhiran Interest', 'Dhrn Interest'],
  'Loans (Dhrn)/Loan Received': ['Loan Received', 'LOAN REC', 'TR_DHRN_ISU'],
  'Loans (Dhrn)/Loan Issue': ['Loan Issue', 'LOAN ISSUE', 'TR_DHRN_REC'],
  'Membership/Gold Adjust': ['Gold Adjust', 'MEMB GOLD ADJ', 'TR_MEMB_ADJ'],
  'Reports/Account Ledger': ['Ledger Report'],
  'Reports/Outstanding (Debtors/Creditors)': ['Outstanding', 'Bill Os Day'],
  // 'Stock Report' is its own form now (RP_STOCK, MDI_FORM.cs:8881); Tag Stock is RP_TAG (MDI_FORM.cs:8891).
  'Reports/Tag-Stock Report': ['Tag Stock Report', 'Tag Stock'],
  // Desktop MDI menu names, verbatim: 'Tag Estmate' is the desktop's own misspelling (MDI_FORM.cs:8994)
  // and 'Order Zoom' opens RP_ORDER (MDI_FORM.cs:7147). Both are bound to Ctrl chords in the shell.
  'Reports/Tag Estimate': ['Tag Estmate'],
  'Reports/Order Zoom': ['Order Zoom'],
  'Reports/Pledge Outstanding': ['Dhiran Outstanding', 'Dhrn Outstanding'],
  'Reports/Final Reports': [
    'Final Reports',
    'RP_BALANCE',
    'Profit and Loss',
    'Balance Sheet',
    'Trial Balance',
  ],
  'Reports/Last Visit': ['Last Visit'],
  'Reports/Address Print': ['Address Print'],
  'Reports/Entry Check': ['Entry Check', 'RP_USER'],
  'Reports/User Report': ['User Report'],
  'Reports/Dhiran Report': ['Dhiran Report', 'Dhiran Reg', 'Panding Dhiran'],
  'Reports/Loan Report': ['Loan Report', 'Loan Reg', 'Panding Loan'],
  'Reports/GST Report': ['Gst Report', 'Tax Report', 'RP_TAX'],
  'Reports/Delete Data': ['Delete Data', 'RP_ORDER'],
  'Reports/Point Report': ['Point Report', 'Member Point Report', 'RP_ORDER'],
  'Reports/Approval Report': ['Approval Rpt', 'RP_ALL'],
  // WP-14 D6: the RP_ALL "Order Report" caption (MDI_FORM.cs:8931 {{case "Order Report":}}).
  'Reports/Order Report': ['Order Report'],
  'Reports/VP Report': ['Vp Report', 'VP Report', 'RP_ALL'],
  'Reports/Bullion Report': ['Bul Report', 'Bullion Report', 'RP_ALL'],
  'Reports/Karigar Report': ['Kr Report', 'Karigar Report', 'RP_ALL'],
  'Reports/Repair Report': ['Reparing Rpt', 'Repairing Rpt', 'Repair Report', 'RP_ALL'],
  'Reports/Scheme Monthly Report': ['Monthly Report', 'Member Monthly Report', 'RP_STK_LEVEL'],
  'Reports/Branch InOut': ['Branch InOut', 'Branch In Out Stock', 'RP_LC_INOUT'],
  'Reports/Other Item Report': [
    'Oth Itm Rpt',
    'Other Item Report',
    'Other Item InOut',
    'RP_OTH_DETL',
  ],
  'Reports/Design Move': [
    'Deisgn Move',
    'Design Move',
    'Design / Size',
    'Item / Size',
    'RP_STK_MOVE',
  ],
  'Reports/Consi Report': ['Consi Report', 'Consignment Report', 'RP_CONSI_APR'],
  'Reports/Old Stock': ['Old Stock', 'Old Stock Zoom', 'RP_SLPR_ZOOM'],
  'Reports/Trading Report': ['Trading Report', 'RP_TRADING'],
  'Reports/Tour Report': ['Tour Report', 'RP_TOUR_ZOOM'],
  'Reports/Tour Tag': ['Tour Tag', 'RP_TOUR_ZOOM'],
  'Reports/Order Track': ['Order Track', 'Order Traking Report', 'Jadtar Ord', 'RP_ORD_TRACK'],
  'Reports/Graph Report': ['Graph Report', 'Graph', 'RP_GRAPH'],
  'Reports/Mfg InOut': ['Mfg InOut', 'Manufacturing InOut', 'RP_MFG_ZOOM'],
  'Reports/Mfg Lot IsuRec': ['Lot IsuRec', 'Lot Wise Report', 'RP_MFG_ZOOM'],
  'Reports/Mfg Ledger': ['Mfg Ledger', 'RP_MFG_LEDR', 'RP_LEDR'],
  'Utilities/Settings': ['Admin Setting', 'Setting Main'],
  'Utilities/Backup': ['Data Backup'],
  'Utilities/Data Export': ['Data Export', 'Data Transfer', 'UT_EXPORT'],
  'Utilities/Estimate Reset': ['Estimate Reset', 'UT_IMPORT'],
  'Utilities/Data Import': ['Data Import'],
  'Utilities/Data Refresh': ['Data Refresh'],
  'Utilities/Data Repair': ['Data Repair'],
  'Utilities/Users & Rights': ['User Create', 'Users'],
  'Utilities/Provision Company': ['Company Create'],
  'Utilities/e-Invoice (IRN)': ['E Invoice', 'e-Invoice', 'E-Excel'],
  'Utilities/Reminder Entry': ['Reminder Entry'],
  'Utilities/Customer Entry': ['Cust Entry', 'Customer Entry', 'UT_CUST_ENTRY'],
  'Utilities/HDD Registry': ['Hdd Update', 'Pc Registrar No', 'UT_HDD'],
  'Utilities/User Request': ['User Request', 'UT_USER_REQUEST'],
  'Utilities/Window Tiles': ['Window', 'Tile Menu', 'UT_WINDOW'],
};

export const formKey = (mainMenu: string, subMenu: string): string => `${mainMenu}/${subMenu}`;

export const FORM_CATALOG: FormCatalogEntry[] = Object.entries(groups).flatMap(
  ([mainMenu, subMenus]) =>
    subMenus.map((subMenu) => {
      const key = formKey(mainMenu, subMenu);
      const a = aliases[key];
      return a ? { mainMenu, subMenu, aliases: a } : { mainMenu, subMenu };
    }),
);

const byKey = new Map(FORM_CATALOG.map((entry) => [formKey(entry.mainMenu, entry.subMenu), entry]));

/**
 * The forms the rights editor lists. With an edition gate (N171) only the running edition's forms are listed, plus
 * the higher editions' forms when Beta is on, as MS_USER lists only the MENU_DATA rows of the running edition.
 */
export function getFormCatalog(edition?: EditionPolicy | null): FormCatalogEntry[] {
  return FORM_CATALOG.filter(
    ({ mainMenu, subMenu }) =>
      !edition || formAvailability(formKey(mainMenu, subMenu), edition) !== 'unavailable',
  ).map(({ mainMenu, subMenu }) => ({ mainMenu, subMenu }));
}

export function getFormEntry(key: string): FormCatalogEntry | undefined {
  return byKey.get(key);
}

export function rightNamesForForm(key: string): string[] {
  const entry = getFormEntry(key);
  if (!entry) throw new Error(`unknown form key: ${key}`);
  return [entry.subMenu, ...(entry.aliases ?? [])];
}

export function canonicalFormsForRight(subMenu: string): string[] {
  const wanted = subMenu.trim().toUpperCase();
  if (!wanted) return [];
  return FORM_CATALOG.filter((entry) =>
    [entry.subMenu, ...(entry.aliases ?? [])].some((name) => name.trim().toUpperCase() === wanted),
  ).map((entry) => formKey(entry.mainMenu, entry.subMenu));
}

/**
 * Three Lite reports are one menu with one right on the desktop and several pages on the web, each a form of its own here. The
 * row of the menu decides for its pages wherever rights are read; a page's own row counts only for a user without one
 * (O12). So a user whose saved rows still name the pages neither loses nor keeps a page against the menu's right.
 */
const PAGES: Readonly<Record<string, readonly string[]>> = {
  'Sales Report': ['Sales Register', 'Sales by Party', 'Sales by Item', 'Sales by Group'],
  'Purchase Rpt': ['Purchase Register', 'Purchase by Party', 'Purchase by Item'],
  'GST Report': ['GSTR-1', 'GSTR-2 (Purchase)', 'GSTR-3B', 'HSN Tax Summary'],
};
const menuOfPage = new Map(
  Object.entries(PAGES).flatMap(([menu, pages]) =>
    pages.map((page) => [formKey('Reports', page), menu.toUpperCase()] as const),
  ),
);
/** The caption, in capitals, of the menu whose right the form has; '' for a form with a right of its own. */
export const menuCaptionOf = (form: string): string => menuOfPage.get(form) ?? '';
