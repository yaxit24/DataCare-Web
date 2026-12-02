import { round } from '@datacare/core';
import type { RpAllColumn, RpAllLayout, RpAllRecord } from './types.js';
import type { SalesFilterKey, SalesModeSpec, SalesMoreMode, SalesVariant } from './salesLayouts.js';

/**
 * The seven PanelSale buttons that do not read SL_DATA through a register template (G53). Each layout is read from
 * its extracted template (extraction_output/rpt_xml/<Template>.xml); the click handlers are cited per spec.
 *
 *   Sales Bill      BtnSalesBill     RP_ALL.cs:9005-9133    PRINT_MAST 'SALES' bill per voucher / SalesRtnA4Print
 *   Wh Sales        BtnWhSales       RP_ALL.cs:8913-9003    WhSalesIsuRec
 *   Cash/Bank Bill  btnCashBank      RP_ALL.cs:9797-9895    CashBankBill / CashBankBillAc per voucher
 *   Wh Summ         BtnWhSumm        RP_ALL.cs:10996-11202  PRINT_MAST 'WH SALES' bill per voucher / WhSalesSumm
 *   Emp WhSales     BtnWhEmpSale     RP_ALL.cs:11265-11353  WhSalesEmp
 *   Counter Sales   btnCounterSale   RP_ALL.cs:11658-11733  CounterSale
 *   Labour Work     btnLabourRpt     RP_ALL.cs:12020-12110  LbrWorkRpt
 *
 * The four staging buttons first DELETE and re-INSERT RATE_CUT_ISU_REC for the whole company (RP_ALL.cs:8924-8930):
 * a report that writes, shared by every user of the company. The web reads the same rows directly (salesMoreQuery.ts)
 * and writes nothing. The bill buttons print one document per voucher through Crystal; the web lists the selected
 * vouchers and prints each with its voucher print (desktop-adaptations.md, D8).
 */

const n = (record: RpAllRecord, key: string): number => {
  const v = record[key];
  return typeof v === 'number' ? v : v === null || v === undefined || v === '' ? 0 : Number(v);
};
const t = (record: RpAllRecord, key: string): string => String(record[key] ?? '');

const col = (
  key: string,
  caption: string,
  kind: RpAllColumn['kind'],
  level: RpAllColumn['level'],
  extra: Partial<RpAllColumn> = {},
): RpAllColumn => ({ key, caption, kind, level, captionSource: 'template', ...extra });

// ---- RATE_CUT_ISU_REC templates: WhSalesIsuRec, WhSalesSumm, LbrWorkRpt, WhSalesEmp -----------------------------

/** A staged row is one source row: Crystal's Sum adds every record, so the line key is the source row itself. */
const STAGED_KEYS = {
  voucher: ['entryType', 'lcCode', 'coYear', 'coBook', 'vchNo'],
  line: ['rowKey'],
};

/** @Issue_Rec_Type: ENTRY_TYPE 'I' → "Issue Item", anything else "Received Item". */
const ISSUE_RECEIVED = { I: 'Issue Item' } as const;
/** @ItemType of the staging templates: 'G' → "Gold", anything else "Silver" (WhSalesIsuRec.xml @ItemType). */
const GOLD_SILVER = { G: 'Gold' } as const;

const stagedColumns = (touchWest: boolean): RpAllColumn[] => [
  col('vchNo', 'Vch No', 'text', 'line'),
  col('vchDate', 'Date', 'date', 'line'),
  // @ItemName = IT_DESC (the source's ITM_REMARK) when not blank, else ITEM_MAST.IT_NAME.
  col('itemName', 'Item Name', 'text', 'line'),
  col('pcs', 'Pcs.', 'pcs', 'line', { total: true }),
  col('gwt', 'Gr Wt.', 'weight', 'line', { total: true }),
  col('nwt', 'Net Wt', 'weight', 'line', { total: true }),
  ...(touchWest
    ? [col('touch', 'Touch', 'rate', 'line'), col('westPrc', 'West', 'rate', 'line')]
    : []),
  col('fine', 'FineWt.', 'weight', 'line', { total: true }),
  col('netAmt', 'Net Amount', 'money', 'line', { total: true }),
];

/**
 * WhSalesIsuRec / WhSalesSumm / LbrWorkRpt share one design: groups ENTRY_TYPE (header @Issue_Rec_Type, footer sums
 * without a caption) → CO_BOOK (header and footer suppressed) → IT_TYPE (header @ItemType, footer "@ItemType
 * Total :") → @VchGroup = AC_CODE (header AC_MAST.AC_NAME with the party's sums; footer suppressed) → VCH_NO
 * (suppressed). WhSalesSumm suppresses the detail band (Section5) and prints the bands only. No report footer.
 */
const stagedLayout = (template: string, titlePrefix: string, rows: boolean): RpAllLayout => ({
  template,
  titlePrefix,
  groups: [
    {
      key: 'entryType',
      labelKeys: [],
      labelMap: ISSUE_RECEIVED,
      labelDefault: 'Received Item',
      subtotal: 'footer',
      subtotalCaption: '',
    },
    { key: 'coBook', labelKeys: [], labelMap: {}, labelDefault: '', subtotal: 'none' },
    {
      key: 'itType',
      labelKeys: [],
      labelMap: GOLD_SILVER,
      labelDefault: 'Silver',
      subtotal: 'footer',
      subtotalCaption: 'Total :',
      captionFromLabel: true,
    },
    { key: 'acCode', labelKeys: ['partyName'], subtotal: 'header' },
  ],
  sort: [{ key: 'vchNo' }, { key: 'srNo' }],
  keys: STAGED_KEYS,
  rowLevels: rows ? ['line'] : [],
  columns: stagedColumns(true),
  grandTotal: false,
});

/**
 * WhSalesEmp: groups ENTRY_TYPE (header and footer suppressed) → EMP_CODE (header @EmpName = code-name, footer
 * @EmpName with the employee's sums) → @VchGroup = CO_BOOK + VCH_NO (header Vch No, Date, AC_MAST.AC_NAME and the
 * voucher's sums). Detail and report footer suppressed. No Touch/West columns.
 */
const empLayout: RpAllLayout = {
  template: 'WhSalesEmp',
  titlePrefix: 'Emp Wise Wh Sales Report',
  groups: [
    { key: 'entryType', labelKeys: [], labelMap: {}, labelDefault: '', subtotal: 'none' },
    {
      key: 'empCode',
      labelKeys: ['empLabel'],
      subtotal: 'footer',
      subtotalCaption: '',
      captionFromLabel: true,
    },
    { key: 'vchGroup', labelKeys: ['vchNo', 'vchDate', 'partyName'], subtotal: 'header' },
  ],
  sort: [{ key: 'srNo' }],
  keys: STAGED_KEYS,
  rowLevels: [],
  columns: stagedColumns(false),
  grandTotal: false,
};

const stagedDerive = (r: RpAllRecord): Record<string, number | string | null> => ({
  itemName: t(r, 'itDesc') !== '' ? t(r, 'itDesc') : t(r, 'itName'),
  vchGroup: `${t(r, 'coBook')}${t(r, 'vchNo')}`,
  // @EmpName = EMP_MAST.EMP_CODE & "-" & EMP_MAST.EMP_NAME (blank master: "-").
  empLabel: `${t(r, 'empMastCode')}-${t(r, 'empName')}`,
});

/** Filters of the four staging handlers, all the same (RP_ALL.cs:8934-8982, :11128-11179, :11284-11332, :12041-12089). */
const STAGED_FILTERS: readonly SalesFilterKey[] = [
  'lcCode',
  'prCode',
  'coBook',
  'acCode',
  'city',
  'area',
  'state',
  'itemType',
  'grCode',
  'empCode',
  'books',
];

// ---- CounterSale ---------------------------------------------------------------------------------------------------

/**
 * CounterSale: groups @InOutSign (ITM_SIGN = '+', a Boolean: False sorts first; header @InOutType INWARD/OUTWARD with
 * its sums) → TBL_CODE (header TABLE_MAST.TABLE_NAME; its "TOTAL :" footer Section8 is suppressed) → VCH_DATE and
 * @ItemGroup = IT_TYPE (headers and footers suppressed, ordering only); records sorted by IT_CODE. Report footer
 * "GRAND TOTAL :". @ItemAmt = ITM_AMT when ITM_RATE <> 0, else 0; @NetAmt = NET_AMT.
 */
const counterLayout: RpAllLayout = {
  template: 'CounterSale',
  titlePrefix: 'Counter Wise Sales Report',
  groups: [
    {
      key: 'inOutSign',
      labelKeys: [],
      labelMap: { '1': 'INWARD' },
      labelDefault: 'OUTWARD',
      subtotal: 'header',
    },
    { key: 'tblCode', labelKeys: ['tableName'], subtotal: 'none' },
  ],
  sort: [{ key: 'vchDate' }, { key: 'itType' }, { key: 'itCode' }],
  keys: { voucher: ['lcCode', 'coYear', 'coBook', 'vchNo'], line: ['rowKey'] },
  rowLevels: ['line'],
  columns: [
    col('vchType', 'VchType', 'text', 'line'),
    col('vchDate', 'Date', 'date', 'line', { captionSource: 'field' }),
    col('vchNo', 'VchNo', 'text', 'line'),
    col('tagNo', 'Tag No', 'text', 'line'),
    col('itName', 'Item Name', 'text', 'line'),
    col('pcs', 'Pcs', 'pcs', 'line', { total: true }),
    col('gwt', 'Gross Wt', 'weight', 'line', { total: true }),
    col('nwt', 'Net Wt', 'weight', 'line', { total: true }),
    col('rate', 'It Rate', 'rate', 'line'),
    col('itemAmt', 'item Amt', 'money', 'line', { total: true }),
    col('lbrAmt', 'LbrAmt', 'money', 'line', { total: true }),
    col('othAmt', 'Other', 'money', 'line', { total: true }),
    col('netAmt', 'Net amt', 'money', 'line', { total: true }),
  ],
  grandTotal: true,
  grandTotalCaption: 'GRAND TOTAL :',
};

// ---- Bill prints ---------------------------------------------------------------------------------------------------

/** One row per printed document; the screen prints each through the row's `printPath`. */
const billLayout = (template: string, titlePrefix: string, amountCaption: string): RpAllLayout => ({
  template,
  titlePrefix,
  groups: [],
  sort: [{ key: 'vchDate' }, { key: 'coBook' }, { key: 'vchNo' }, { key: 'srNo' }],
  keys: { voucher: ['lcCode', 'coYear', 'coBook', 'vchNo', 'srNo'] },
  rowLevels: ['voucher'],
  columns: [
    col('coBook', 'Book', 'text', 'voucher', { captionSource: 'field' }),
    col('vchNo', 'Vch No', 'text', 'voucher', { captionSource: 'field' }),
    col('vchDate', 'Date', 'date', 'voucher', { captionSource: 'field' }),
    col('acName', 'Party Name', 'text', 'voucher', { captionSource: 'field' }),
    col('amount', amountCaption, 'money', 'voucher', { captionSource: 'field' }),
  ],
  grandTotal: false,
});

const q = (value: string) => encodeURIComponent(value);
/**
 * The copy text of every RP_ALL bill print: the N path's MaPirntCopy = "'ACCOUNT COPY'" (RP_ALL.cs:9118 Sales Bill,
 * :9881 Cash/Bank Bill, :11102 Wh Summ). The O path prints InVoiceType = 'DUPLICATE FOR SUPPLIER' instead (:9124,
 * :9888, :11108); the web has no CO_SET.CRYSTAL_RPT setting and follows the N path for all four (desktop-adaptations.md).
 */
const BILL_COPY = 'A';
/** The same text on the Receipt/Payment voucher print, which takes the label itself (cashBankCheque.ts). */
const FINANCE_COPY = 'ACCOUNT COPY';

/** The PRINT_MAST file the selection prints with (the PRINT_SET_A = 'Y' row the query read), else a name. */
const printFileOr = (fallback: string) => (records: readonly RpAllRecord[]) => {
  const file = records.find((r) => t(r, 'printFile') !== '');
  return file ? t(file, 'printFile') : fallback;
};

/** Filters of the three bill handlers (RP_ALL.cs:9080-9112, :9843-9875, :11063-11096). */
const BILL_FILTERS: readonly SalesFilterKey[] = [
  'lcCode',
  'coBook',
  'acCode',
  'city',
  'area',
  'state',
  'books',
];

const saleBill: SalesVariant = {
  layout: billLayout('SalesBill', 'Sales Bill', 'Bill Amt'),
  query: { from: 'bills', kind: 'sale' },
  derive: (r) => ({ amount: n(r, 'totAmt') }),
  // The PRINT_MAST 'SALES' / BOOK_TYPE 'T' file with PRINT_SET_A = 'Y' (RP_ALL.cs:9018-9052) picks the web template
  // through chooseSaleTemplate (salePrintChoice.ts), as the Sales Invoice print does.
  printPath: (r) =>
    `/sales/${q(t(r, 'vchNo'))}/print?coBook=${q(t(r, 'coBook'))}&file=${q(t(r, 'printFile'))}&format=html&copy=${BILL_COPY}`,
  templateOf: printFileOr('SalesBill'),
  cite: 'RP_ALL.cs:9005-9052,9071-9133',
};

/**
 * "Sales Return (Creditnote) Report" Yes: SalesRtnA4Print over the return lines it stages from SL_DETL_RTN
 * (RP_ALL.cs:9055-9059). The template is not in the repository; the web lists the selected bills that carry
 * return lines and prints each credit note (desktop-adaptations.md).
 */
const saleReturnBill: SalesVariant = {
  layout: billLayout('SalesRtnA4Print', 'Sales Return Bill', 'Return Amt'),
  query: { from: 'bills', kind: 'sale-return' },
  derive: (r) => ({ amount: n(r, 'rtnTotAmt') }),
  printPath: (r) =>
    `/sales-returns/${q(t(r, 'vchNo'))}/print?coBook=${q(t(r, 'coBook'))}&format=html&copy=${BILL_COPY}`,
  cite: 'RP_ALL.cs:9053-9064,9077-9133',
};

const wholesaleBill: SalesVariant = {
  layout: billLayout('WhSalesBill', 'Wh Sales Bill', 'Bill Amt'),
  query: { from: 'bills', kind: 'wholesale' },
  // RATE_CUT_DATA.DR_AMT is the bill amount the PRINT_MAST layouts print in words (@WordRuppes).
  derive: (r) => ({ amount: n(r, 'drAmt') }),
  printPath: (r) =>
    `/wholesale-sales/${q(t(r, 'vchNo'))}/print?coBook=${q(t(r, 'coBook'))}&format=html&copy=${BILL_COPY}`,
  // The PRINT_MAST 'WH SALES' file with PRINT_SET_A = 'Y' (RP_ALL.cs:11020-11059); the web prints the Wh Sales bill.
  templateOf: printFileOr('WhSalesBill'),
  filters: BILL_FILTERS,
  cite: 'RP_ALL.cs:11009-11122',
};

/** CashBankBill(.Ac): the copy the N print path passes (RP_ALL.cs:9879 MaPirntCopy = "'ACCOUNT COPY'"). */
const cashBill: SalesVariant = {
  layout: billLayout('CashBankBill', 'Cash/Bank Bill', 'Amount'),
  query: { from: 'bills', kind: 'cash' },
  derive: (r) => ({ amount: n(r, 'recAmt') }),
  printPath: (r) =>
    `/finance/${t(r, 'inoutType') === 'I' ? 'receipt' : 'payment'}-voucher?vchNo=${q(t(r, 'vchNo'))}&coBook=${q(t(r, 'coBook'))}&format=html&copy=${q(FINANCE_COPY)}`,
  // BOOK_TYPE 'T' prints CashBankBillAc, any other CashBankBill (RP_ALL.cs:9815-9839).
  templateOf: (records) =>
    records.some((r) => t(r, 'bookType') === 'T') ? 'CashBankBillAc' : 'CashBankBill',
  cite: 'RP_ALL.cs:9797-9895',
};

export const SALES_MORE_SPECS: Readonly<Record<SalesMoreMode, SalesModeSpec>> = {
  bill: {
    mode: 'bill',
    caption: 'Sales Bill',
    filters: BILL_FILTERS,
    // MsgBox("Sales Return (Creditnote) Report", 4): Yes/No with Yes as the default button (RP_ALL.cs:9053).
    returnPrompt: true,
    orderPrompt: false,
    sale: saleBill,
    ret: saleReturnBill,
  },
  'wh-sales': {
    mode: 'wh-sales',
    caption: 'Wh Sales',
    filters: STAGED_FILTERS,
    returnPrompt: false,
    orderPrompt: false,
    sale: {
      layout: stagedLayout('WhSalesIsuRec', 'Wh Sales IsuRec Report', true),
      query: { from: 'staging', source: 'wholesale' },
      derive: stagedDerive,
      cite: 'RP_ALL.cs:8913-9003; WhSalesIsuRec.xml',
    },
  },
  'cash-bank-bill': {
    mode: 'cash-bank-bill',
    caption: 'Cash/Bank Bill',
    filters: BILL_FILTERS,
    returnPrompt: false,
    orderPrompt: false,
    // RP_ALL.cs:9810 {{MsgBox("Please Select Book Code First And Try...")}}
    requiresBook: 'Please Select Book Code First And Try...',
    sale: cashBill,
  },
  'wh-summ': {
    mode: 'wh-summ',
    caption: 'Wh Summ',
    filters: STAGED_FILTERS,
    returnPrompt: false,
    orderPrompt: false,
    billPrompt: true,
    sale: {
      layout: stagedLayout('WhSalesSumm', 'Wh Sales Summ Report', false),
      query: { from: 'staging', source: 'wholesale' },
      derive: stagedDerive,
      cite: 'RP_ALL.cs:11123-11200; WhSalesSumm.xml',
    },
    bill: wholesaleBill,
  },
  'emp-wh-sales': {
    mode: 'emp-wh-sales',
    caption: 'Emp  WhSales',
    filters: STAGED_FILTERS,
    returnPrompt: false,
    orderPrompt: false,
    sale: {
      layout: empLayout,
      query: { from: 'staging', source: 'wholesale-issue' },
      derive: stagedDerive,
      cite: 'RP_ALL.cs:11265-11353; WhSalesEmp.xml',
    },
  },
  counter: {
    mode: 'counter',
    caption: 'Counter Sales',
    // RP_ALL.cs:11672-11712: no State, no employee.
    filters: [
      'lcCode',
      'coBook',
      'acCode',
      'city',
      'area',
      'itemType',
      'prCode',
      'grCode',
      'books',
    ],
    returnPrompt: false,
    orderPrompt: false,
    sale: {
      layout: counterLayout,
      query: { from: 'counter' },
      derive: (r) => ({
        inOutSign: t(r, 'itmSign') === '+' ? '1' : '0',
        itemAmt: n(r, 'rate') !== 0 ? round(n(r, 'itmAmt'), 6) : 0,
      }),
      cite: 'RP_ALL.cs:11658-11733; CounterSale.xml',
    },
  },
  labour: {
    mode: 'labour',
    caption: 'Labour Work',
    filters: STAGED_FILTERS,
    returnPrompt: false,
    orderPrompt: false,
    sale: {
      layout: stagedLayout('LbrWorkRpt', 'Labour Work Report', true),
      query: { from: 'staging', source: 'labour' },
      derive: stagedDerive,
      cite: 'RP_ALL.cs:12020-12110; LbrWorkRpt.xml',
    },
  },
};
