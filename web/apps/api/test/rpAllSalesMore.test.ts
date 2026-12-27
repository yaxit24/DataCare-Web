import { describe, expect, it } from 'vitest';
import {
  parseRpAllRequest,
  shapeSalesResult,
  shapeOrderResult,
  RpAllRequestError,
  SALES_SPECS,
} from '../src/modules/reports/rpAll/index.js';
import { exportTable } from '../src/modules/reports/rpAll/exportRows.js';
import { buildSalesQuery } from '../src/modules/reports/rpAll/salesQuery.js';
import { buildOrderQuery } from '../src/modules/reports/rpAll/orderQuery.js';
import { ORDER_SPECS } from '../src/modules/reports/rpAll/orderLayouts.js';
import { rpAllReportHtml } from '../src/modules/reports/rpAll/reportHtml.js';
import type { SalesMode } from '../src/modules/reports/rpAll/salesLayouts.js';
import type { RpAllRecord } from '../src/modules/reports/rpAll/types.js';
import { shapeApprovalResult } from '../src/modules/reports/rpAll/index.js';
import { rpAllPrintHtml } from '../src/modules/reports/rpAll/printHtml.js';
import { shapePurchaseResult } from '../src/modules/reports/purchaseReport.js';
import { PURCHASE_SPECS } from '../src/modules/reports/rpAll/purchaseLayouts.js';

/**
 * WP-R2 (G53, G54, B10): the seven further Sales Report buttons, the session data type and the report PDF, as pure
 * logic. Fixture rows are written as the source tables hold them; every expected figure is added up here from the
 * fixture with the template's formula (cited), never read back from the code under test.
 */

const SESSION = { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027' };
const Q = { fromDate: '2026-04-01', toDate: '2026-04-30' };
const req = (query: Record<string, unknown>, session = SESSION) =>
  parseRpAllRequest('sales', { ...Q, ...query }, session);
const sqlOf = (
  mode: SalesMode,
  query: Record<string, unknown> = {},
  session: typeof SESSION & { dataType?: string } = SESSION,
) => {
  const r = req({ mode, ...query }, session);
  const spec = SALES_SPECS[mode];
  const variant =
    r.billPrint && spec.bill ? spec.bill : r.returns && spec.ret ? spec.ret : spec.sale;
  return buildSalesQuery({
    shape: variant.query,
    scope: session,
    filters: r.filters,
    applied: new Set(spec.filters),
    orderOnly: r.orderOnly,
  });
};
const round = (x: number, dp: number) => Number(x.toFixed(dp));

/** RATE_CUT_ISU ('I') and RATE_CUT_REC ('R') rows as the staging copies them (RP_ALL.cs:8924, :8927). */
const staged = (over: Partial<Record<string, string | number | null>>): RpAllRecord => ({
  entryType: 'I',
  rowKey: 'I1',
  lcCode: '01',
  coYear: '2026-2027',
  coBook: 'WS',
  vchNo: '00001',
  srNo: 1,
  vchDate: '2026-04-05',
  acCode: 'P1',
  itCode: 'G22',
  itDesc: '',
  itName: 'Gold 22K',
  itType: 'G',
  partyName: 'Party One',
  pcs: 1,
  gwt: 10,
  nwt: 9.5,
  touch: 91.6,
  westPrc: 2,
  fine: 8.892,
  netAmt: 0,
  empCode: 'E01',
  empMastCode: 'E01',
  empName: 'Ravi',
  ...over,
});
const WH: RpAllRecord[] = [
  staged({}),
  staged({ rowKey: 'I2', srNo: 2, itDesc: 'BANGLE PAIR', nwt: 20, gwt: 21, fine: 18.72 }),
  staged({
    rowKey: 'I3',
    vchNo: '00002',
    acCode: 'P2',
    partyName: 'Party Two',
    itType: 'S',
    itName: 'Silver',
    nwt: 100,
    gwt: 100,
    fine: 92,
    pcs: 2,
  }),
  staged({
    entryType: 'R',
    rowKey: 'R1',
    nwt: 5,
    gwt: 5,
    fine: 4.6,
    netAmt: 1500,
    empCode: 'E02',
    empMastCode: 'E02',
    empName: 'Mina',
  }),
];

describe('Wh Sales (BtnWhSales → WhSalesIsuRec)', () => {
  it('bands issue/received, item type with "<type> Total :", party header sums; no grand total', () => {
    const result = shapeSalesResult(req({ mode: 'wh-sales' }), WH);
    expect(result.template).toBe('WhSalesIsuRec');
    expect(result.title).toBe('Wh Sales IsuRec Report From 01/04/2026 To 30/04/2026');
    expect(result.grandTotal).toBe(false);
    expect(result.zoom).toBe(false);
    const labels = result.groups.map((g) => [g.depth, g.label]);
    // @Issue_Rec_Type (I → Issue Item), the hidden CO_BOOK band, @ItemType (G → Gold, else Silver), AC_NAME.
    expect(labels).toEqual([
      [0, 'Issue Item'],
      [1, ''],
      [2, 'Gold'],
      [3, 'Party One'],
      [2, 'Silver'],
      [3, 'Party Two'],
      [0, 'Received Item'],
      [1, ''],
      [2, 'Gold'],
      [3, 'Party One'],
    ]);
    const gold = result.groups.find((g) => g.depth === 2 && g.label === 'Gold')!;
    expect(gold.caption).toBe('Gold Total :');
    // Sum ({RATE_CUT_ISU_REC.ITM_FINE}, {ITEM_MAST.IT_TYPE}) over the two issued gold rows.
    expect(gold.totals.fine).toBe(round(8.892 + 18.72, 3));
    expect(gold.totals.nwt).toBe(29.5);
    const issue = result.groups.find((g) => g.depth === 0 && g.label === 'Issue Item')!;
    expect(issue.totals.nwt).toBe(129.5);
    expect(issue.totals.pcs).toBe(4);
    // @ItemName = IT_DESC when not blank, else IT_NAME.
    expect(result.rows.map((r) => r.cells.itemName)).toEqual([
      'Gold 22K',
      'BANGLE PAIR',
      'Silver',
      'Gold 22K',
    ]);
  });

  it('exports the entry-type footer without a caption and the item footer with its label', () => {
    const table = exportTable(shapeSalesResult(req({ mode: 'wh-sales' }), WH));
    const totals = table.lines.filter((l) => l._kind === 'total').map((l) => [l._band, l.nwt]);
    expect(totals).toEqual([
      ['Gold Total :', '29.500'],
      ['Silver Total :', '100.000'],
      ['', '129.500'],
      ['Gold Total :', '5.000'],
      ['', '5.000'],
    ]);
  });

  it('reads the session location only, then applies the report location, employee and party filters', () => {
    const q = sqlOf('wh-sales', { empCode: 'E01', city: 'SURAT', prCode: 'P1' });
    expect(q.text).toMatch(/FROM "RATE_CUT_ISU" r/);
    expect(q.text).toMatch(/FROM "RATE_CUT_REC" r/);
    expect(q.text).toMatch(/r\."LC_CODE" = \$2/);
    expect(q.values[1]).toBe('01');
    expect(q.text).toMatch(/s\."EMP_CODE" = \$\d/);
    expect(q.text).toMatch(/ac\."AC_CITY" = \$\d/);
    expect(q.text).toMatch(/im\."PR_CODE" = \$\d/);
    expect(q.text).not.toContain('SURAT');
    // A head-office run that names branch 02 still stages only its own location (RP_ALL.cs:8924 MLc_code).
    const ho = { ...SESSION, lcCode: '00' };
    const branch = sqlOf('wh-sales', { lcCode: '02' }, ho);
    expect(branch.values[1]).toBe('00');
    expect(branch.values).toContain('02');
  });
});

describe('Wh Summ (BtnWhSumm) and Emp WhSales (BtnWhEmpSale)', () => {
  it('No to "Wh Sales Bill Print": WhSalesSumm prints the bands only', () => {
    const result = shapeSalesResult(req({ mode: 'wh-summ' }), WH);
    expect(result.template).toBe('WhSalesSumm');
    expect(result.rows).toEqual([]);
    expect(result.groups.find((g) => g.label === 'Party Two')!.totals.fine).toBe(92);
  });

  it('Yes: one RATE_CUT_DATA bill per row, each printed by the Wh Sales voucher print', () => {
    const r = req({ mode: 'wh-summ', billPrint: 'yes' });
    expect(r.billPrint).toBe(true);
    const bills: RpAllRecord[] = [
      {
        lcCode: '01',
        coYear: '2026-2027',
        coBook: 'WS',
        vchNo: '00002',
        srNo: 0,
        vchDate: '2026-04-06',
        acName: 'B',
        drAmt: 2500,
      },
      {
        lcCode: '01',
        coYear: '2026-2027',
        coBook: 'WS',
        vchNo: '00001',
        srNo: 0,
        vchDate: '2026-04-05',
        acName: 'A',
        drAmt: 1000,
      },
    ];
    const result = shapeSalesResult(r, bills);
    expect(result.rows.map((row) => row.cells.vchNo)).toEqual(['00001', '00002']);
    expect(result.bills).toEqual([
      {
        voucherKey: '01|2026-2027|WS|00001|0',
        print: '/wholesale-sales/00001/print?coBook=WS&format=html&copy=S',
      },
      {
        voucherKey: '01|2026-2027|WS|00002|0',
        print: '/wholesale-sales/00002/print?coBook=WS&format=html&copy=S',
      },
    ]);
    expect(sqlOf('wh-summ', { billPrint: 'yes' }).text).toMatch(/FROM "RATE_CUT_DATA" d/);
  });

  it('Yes reports the selectors the bill formula leaves out (RP_ALL.cs:11063-11096 has no Pr/Gr/item type/employee)', () => {
    const r = req({
      mode: 'wh-summ',
      billPrint: 'yes',
      prCode: 'P1',
      grCode: 'GR1',
      itemType: 'Gold',
      empCode: 'E01',
      acCode: 'P1',
    });
    expect(shapeSalesResult(r, []).ignoredFilters).toEqual([
      'prCode',
      'grCode',
      'empCode',
      'itemType',
    ]);
    const q = sqlOf('wh-summ', { billPrint: 'yes', prCode: 'P1', empCode: 'E01', acCode: 'P1' });
    expect(q.values).toContain('P1');
    expect(q.values).not.toContain('E01');
    // The No branch (the summary) applies all of them (RP_ALL.cs:11128-11179).
    const no = req({ mode: 'wh-summ', prCode: 'P1', empCode: 'E01' });
    expect(shapeSalesResult(no, []).ignoredFilters).toEqual([]);
  });

  it('Emp WhSales: issued rows only, the employee footer prints "<code>-<name>" with its sums', () => {
    const issued = WH.filter((r) => r.entryType === 'I');
    const result = shapeSalesResult(req({ mode: 'emp-wh-sales' }), issued);
    expect(result.template).toBe('WhSalesEmp');
    const emp = result.groups.find((g) => g.depth === 1)!;
    expect(emp.label).toBe('E01-Ravi');
    expect(emp.caption).toBe('E01-Ravi');
    expect(emp.totals.nwt).toBe(129.5);
    const voucher = result.groups.find((g) => g.depth === 2 && g.key === 'WS00001')!;
    expect(voucher.label).toBe('00001 05/04/2026 Party One');
    expect(voucher.totals.fine).toBe(round(8.892 + 18.72, 3));
    expect(sqlOf('emp-wh-sales').text).not.toMatch(/RATE_CUT_REC/);
  });

  it('Labour Work: LBR_ISU_DETL and LBR_REC_DETL with a blank employee, as the staging writes', () => {
    const q = sqlOf('labour', { empCode: 'E01' });
    expect(q.text).toMatch(/FROM "LBR_ISU_DETL" r/);
    expect(q.text).toMatch(/FROM "LBR_REC_DETL" r/);
    expect(q.text).toMatch(/''::text AS "EMP_CODE"/);
    expect(shapeSalesResult(req({ mode: 'labour' }), WH).template).toBe('LbrWorkRpt');
  });
});

describe('Counter Sales (btnCounterSale → CounterSale)', () => {
  const ms = (over: Partial<Record<string, string | number | null>>): RpAllRecord => ({
    lcCode: '01',
    coYear: '2026-2027',
    coBook: 'SL',
    vchNo: '00001',
    rowKey: '1',
    vchDate: '2026-04-05',
    vchType: 'SL',
    tagNo: 'T1',
    itCode: 'G22',
    tblCode: 'C1',
    itmSign: '-',
    itName: 'Gold 22K',
    itType: 'G',
    tableName: 'Counter One',
    pcs: 1,
    gwt: 10,
    nwt: 9.5,
    rate: 6000,
    itmAmt: 57000,
    lbrAmt: 4750,
    othAmt: 0,
    netAmt: 61750,
    ...over,
  });
  it('OUTWARD before INWARD, counter bands, @ItemAmt only with a rate, GRAND TOTAL', () => {
    const rows = [
      ms({}),
      ms({
        rowKey: '2',
        vchNo: '00002',
        rate: 0,
        itmAmt: 900,
        netAmt: 900,
        tblCode: 'C2',
        tableName: 'Counter Two',
      }),
      ms({ rowKey: '3', itmSign: '+', netAmt: 100, itmAmt: 100 }),
    ];
    const result = shapeSalesResult(req({ mode: 'counter' }), rows);
    expect(result.groups.filter((g) => g.depth === 0).map((g) => g.label)).toEqual([
      'OUTWARD',
      'INWARD',
    ]);
    const out = result.groups[0]!;
    // @ItemAmt = ITM_AMT when ITM_RATE <> 0, else 0.
    expect(out.totals.itemAmt).toBe(57000);
    expect(out.totals.netAmt).toBe(62650);
    expect(result.grandTotalCaption).toBe('GRAND TOTAL :');
    expect(result.totals.netAmt).toBe(62750);
  });
  it('reads MAIN_STOCK TR_TYPE S and its own DATA_TYPE for an A/B session', () => {
    const q = sqlOf('counter', {}, { ...SESSION, dataType: 'B' });
    expect(q.text).toMatch(/ms\."TR_TYPE" = 'S'/);
    expect(q.text).toMatch(/btrim\(ms\."DATA_TYPE"\) = 'B'/);
    expect(q.text).not.toMatch(/"BOOK_DATA" bt/);
  });
});

describe('Sales Bill (BtnSalesBill) and Cash/Bank Bill (btnCashBank)', () => {
  const bill = (over: Record<string, string | number | null>): RpAllRecord => ({
    lcCode: '01',
    coYear: '2026-2027',
    coBook: 'SL',
    vchNo: '00001',
    srNo: 0,
    vchDate: '2026-04-05',
    acName: 'Cust',
    totAmt: 1030,
    rtnTotAmt: 0,
    printFile: 'SaleBillA4Gst',
    bookType: 'T',
    ...over,
  });
  it('No to the return prompt: every bill prints with the PRINT_MAST-selected file', () => {
    const result = shapeSalesResult(req({ mode: 'bill' }), [bill({})]);
    expect(result.template).toBe('SaleBillA4Gst');
    expect(result.bills).toEqual([
      {
        voucherKey: '01|2026-2027|SL|00001|0',
        print: '/sales/00001/print?coBook=SL&file=SaleBillA4Gst&format=html&copy=D',
      },
    ]);
    const q = sqlOf('bill');
    expect(q.text).toMatch(
      /"PRINT_TYPE" = 'SALES' AND pm\."BOOK_TYPE" = 'T' AND pm\."PRINT_SET_A" = 'Y'/,
    );
    expect(q.text).not.toMatch(/SL_DETL_RTN/);
  });
  it('Yes: the bills with return lines print their credit note', () => {
    const result = shapeSalesResult(req({ mode: 'bill', returns: 'yes' }), [
      bill({ rtnTotAmt: 515 }),
    ]);
    expect(result.variant).toBe('return');
    expect(result.bills![0]!.print).toBe('/sales-returns/00001/print?coBook=SL&format=html&copy=D');
    expect(result.rows[0]!.cells.amount).toBe(515);
    expect(sqlOf('bill', { returns: 'yes' }).text).toMatch(
      /EXISTS \(SELECT 1 FROM "SL_DETL_RTN" r/,
    );
  });
  it('Cash/Bank Bill refuses without a book with the desktop text (RP_ALL.cs:9810)', () => {
    expect(() => req({ mode: 'cash-bank-bill' })).toThrowError(RpAllRequestError);
    expect(() => req({ mode: 'cash-bank-bill' })).toThrowError(
      'Please Select Book Code First And Try...',
    );
    expect(() => req({ mode: 'cash-bank-bill', bookCode: 'RCT' })).not.toThrowError();
  });
  it('one row per voucher; receipt or payment print; CashBankBillAc for a T book', () => {
    const rows: RpAllRecord[] = [
      {
        lcCode: '01',
        coYear: '2026-2027',
        coBook: 'RCT',
        vchNo: '00001',
        srNo: 1,
        vchDate: '2026-04-05',
        acName: 'A',
        recAmt: 500,
        inoutType: 'I',
        bookType: '',
      },
      {
        lcCode: '01',
        coYear: '2026-2027',
        coBook: 'RCT',
        vchNo: '00001',
        srNo: 2,
        vchDate: '2026-04-05',
        acName: 'B',
        recAmt: 700,
        inoutType: 'I',
        bookType: '',
      },
    ];
    const r = req({ mode: 'cash-bank-bill', bookCode: 'RCT' });
    // The SQL sums a voucher's CASH_DATA lines into one row (one print of the whole voucher).
    const sql = sqlOf('cash-bank-bill', { bookCode: 'RCT' });
    expect(sql.text).toMatch(/sum\(COALESCE\(d\."REC_AMT", 0\)::float8\) AS "recAmt"/);
    expect(sql.text).toMatch(
      /GROUP BY d\."LC_CODE", d\."CO_YEAR", d\."CO_BOOK", d\."VCH_NO"\n ORDER BY "lcCode", "coBook", "vchNo"$/,
    );
    const result = shapeSalesResult(r, [{ ...rows[0]!, srNo: 0, recAmt: 1200 }]);
    expect(result.template).toBe('CashBankBill');
    expect(result.rows).toHaveLength(1);
    expect(result.bills).toHaveLength(1);
    expect(result.bills![0]!.print).toBe(
      '/finance/receipt-voucher?vchNo=00001&coBook=RCT&format=html&copy=D',
    );
    const paid = shapeSalesResult(r, [{ ...rows[0]!, inoutType: 'O', bookType: 'T' }]);
    expect(paid.template).toBe('CashBankBillAc');
    expect(paid.bills![0]!.print).toMatch(/^\/finance\/payment-voucher\?/);
  });
});

describe('B10: the session data type on the book of every RP_ALL Sales and Order formula', () => {
  it('adds BOOK_DATA.DATA_TYPE for A and B sessions only, never from the request', () => {
    const typed = sqlOf('report', {}, { ...SESSION, dataType: 'A' });
    expect(typed.text).toMatch(/"BOOK_DATA" bt[\s\S]*LIMIT 1\) = 'A'/);
    expect(sqlOf('item', {}, { ...SESSION, dataType: 'B' }).text).toMatch(/LIMIT 1\) = 'B'/);
    expect(sqlOf('with-order', {}, { ...SESSION, dataType: 'B' }).text).toMatch(
      /bt\.tenant_id=l\.tenant_id/,
    );
    expect(sqlOf('report', { dataType: 'B' }).text).not.toMatch(/"BOOK_DATA" bt/);
    expect(sqlOf('report', {}, { ...SESSION, dataType: 'C' }).text).not.toMatch(/"BOOK_DATA" bt/);
    for (const mode of ['bill', 'wh-sales', 'labour'] as const)
      expect(sqlOf(mode, { bookCode: 'X' }, { ...SESSION, dataType: 'B' }).text).toMatch(
        /LIMIT 1\) = 'B'/,
      );
  });
  it('Order Report: on the order (or bill) book', () => {
    const r = parseRpAllRequest('order', { ...Q, mode: 'report' }, SESSION);
    const q = buildOrderQuery({
      shape: ORDER_SPECS.report.variant.query,
      scope: { ...SESSION, dataType: 'B' },
      filters: r.filters,
      applied: new Set(ORDER_SPECS.report.filters),
    });
    expect(q.text).toMatch(/bt\.tenant_id=d\.tenant_id[\s\S]*LIMIT 1\) = 'B'/);
  });
});

describe('G58: print content of Approval Rpt and Purchase Rpt against their templates', () => {
  const apr = (over: Record<string, string | number | null>): RpAllRecord => ({
    vchGroup: '2026-2027AI00001',
    vchDate: '2026-04-05',
    coYear: '2026-2027',
    coBook: 'AI',
    vchNo: '00001',
    lcCode: '01',
    acCode: 'P1',
    acName: 'Party One',
    bookName: 'APR ISSUE',
    prCode: 'PR1',
    productName: 'Rings',
    itemCode: 'G22',
    itemName: 'Gold Ring',
    designNo: 'D7',
    tagNo: 'T1',
    srNo: 1,
    pcs: 1,
    grossWt: 5.125,
    netWt: 5,
    otherAmount: 0,
    itemAmount: 0,
    labourAmount: 0,
    netAmount: 0,
    outPcs: 1,
    inPcs: 0,
    pendingPcs: 1,
    status: 'N',
    ...over,
  });
  it('AprInOut / AprPan tag footer prints the voucher, date, tag and item fields, no "Total" caption', () => {
    for (const mode of ['inout', 'pending'] as const) {
      const result = shapeApprovalResult(
        { branch: 'approval', mode, fromDate: Q.fromDate, toDate: Q.toDate, filters: {} },
        [apr({}), apr({ srNo: 2, tagNo: null, itemName: 'Gold Chain', designNo: '' })],
      );
      const lines = exportTable(result).lines;
      const footers = lines.filter((l) => l._kind === 'total').map((l) => l._band);
      // Section9 (AprInOut: VCH_NO, @OpDate, TAG_NO, IT_NAME; AprPan: @VchNo, @VchDate, TAG_NO, DESIGN_NO,
      // IT_CODE, IT_NAME). A NULL tag sorts first (Crystal ascending) and prints a blank tag.
      const expected =
        mode === 'inout'
          ? [
              '00001 05/04/2026 Gold Chain',
              '00001 05/04/2026 T1 Gold Ring',
              'Party Total :',
              'Grand Total :',
            ]
          : [
              '00001 05/04/2026 G22 Gold Chain',
              '00001 05/04/2026 T1 D7 G22 Gold Ring',
              'Party Total :',
              'Grand Total :',
            ];
      expect(footers).toEqual(expected);
      expect(footers).not.toContain('Total');
      // The tag header (Section7) is suppressed: no band line carries the tag alone.
      expect(lines.some((l) => l._kind === 'group' && /^\s*T1$/.test(l._band ?? ''))).toBe(false);
      // Weights print 3 places, pieces 0 (the web rule D19; the template carries no number format).
      const tagLine = lines.find((l) => l._band === expected[1])!;
      expect(tagLine.grossWt).toBe('5.125');
      expect(tagLine.pcs).toBe('1');
    }
  });
  it('Purchase Rpt PDF prints every template column caption, and each band', () => {
    const response = shapePurchaseResult({ mode: 'register', filters: { ...Q, lcCode: '01' } }, [
      {
        lcCode: '01',
        coYear: '2026-2027',
        coBook: 'PR',
        vchNo: '00001',
        vchDate: '2026-04-05',
        billNo: 'B1',
        acCode: 'S1',
        acName: 'Supplier',
        netAmt: 1000,
        taxAmt: 30,
        totAmt: 1030,
        cashAmt: 0,
        partyName: 'Supplier',
        city: 'SURAT',
        bookName: 'Purchase',
      },
    ]);
    const html = rpAllPrintHtml(response, { name: 'Shop', address: 'Road' });
    for (const column of PURCHASE_SPECS.register.layout.columns)
      expect(html).toContain(`>${column.caption}</b>`);
    expect(html).toContain(response.title);
    // PurcSumm has no line of voucher totals; that one is the screen's (U391).
    expect(html).not.toContain('Voucher totals');
    expect(html).toContain('>1030.00</b>');
  });
});
describe('G54: the report print document', () => {
  it('prints the title, template and the same lines as the export, escaped', () => {
    const result = shapeSalesResult(req({ mode: 'counter' }), [
      {
        lcCode: '01',
        coYear: '2026-2027',
        coBook: 'SL',
        vchNo: '<b>1</b>',
        rowKey: '1',
        vchDate: '2026-04-05',
        vchType: 'SL',
        tagNo: '',
        itCode: 'G',
        tblCode: '',
        itmSign: '-',
        itName: 'Ring',
        itType: 'G',
        tableName: null,
        pcs: 1,
        gwt: 1,
        nwt: 1,
        rate: 1,
        itmAmt: 1,
        lbrAmt: 0,
        othAmt: 0,
        netAmt: 1,
      },
    ]);
    const html = rpAllReportHtml(result, exportTable(result));
    expect(html).toContain('<h1>Counter Wise Sales Report From 01/04/2026 To 30/04/2026</h1>');
    expect(html).toContain('Counter Sales · CounterSale');
    expect(html).toContain('&lt;b&gt;1&lt;/b&gt;');
    expect(html).not.toContain('<b>1</b>');
    expect(html.indexOf('OUTWARD')).toBeLessThan(html.indexOf('GRAND TOTAL :'));
    expect(html).toContain('<th>Net amt</th>');
  });
  it('an empty Order Report prints its title and the zero grand total', () => {
    const r = parseRpAllRequest('order', { ...Q, mode: 'report' }, SESSION);
    const result = shapeOrderResult(r, []);
    const table = exportTable(result);
    const html = rpAllReportHtml(result, table);
    expect(html).toContain(`<h1>${result.title}</h1>`);
    expect(html.match(/<tr class="/g) ?? []).toHaveLength(table.lines.length);
  });
});
