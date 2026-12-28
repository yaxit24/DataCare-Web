import { describe, expect, it } from 'vitest';
import {
  acLedgerHtml,
  acLedgerFigures,
  acSummLdrHtml,
  buildAcSummLdr,
  type AcLedgerResult,
} from '../src/modules/reports/ledgerAcPrints.js';
import type { SummaryRow } from '../src/modules/reports/accountLedgerShared.js';
import {
  buildItemLedgerPrint,
  itemLedgerPrintHtml,
} from '../src/modules/reports/stockReport/itemLedgerPrint.js';
import type { ItemLedger } from '../src/modules/reports/stockReport/index.js';
import {
  buildTagItmSumm,
  buildTagStkRpt,
  tagCoAdd,
  tagItmSummHtml,
  tagItmType,
  tagStkRptHtml,
  type TagStkRptRow,
} from '../src/modules/reports/tagStockPrint.js';
import { printHeads, printRows, printRowsOf } from './printRows.js';

/**
 * The Crystal layouts of the Ledger Report, Stock Report InOut and Tag Stock prints (G117, G120, G121, G122), read
 * from extraction_output/rpt_xml (AcLedger, AcSummLdr, ItemLedger, TagStkRpt, TagItmSumm). Every expected figure is
 * worked by hand from the rows listed here, never from the builder.
 */

// ------------------------------------------------------------------------------------------------- AcLedger

describe('AcLedger (Ledger Report drill-down Print answered No, RP_LEDR.cs:6301-6362)', () => {
  const rec = (
    date: string,
    vchNo: string,
    vchType: string,
    dr: number,
    cr: number,
    desc = '',
  ) => ({
    vchType,
    vchNo,
    date,
    counterName: `CTR ${vchType}`,
    desc,
    drAmt: dr,
    crAmt: cr,
  });
  // The desktop's own preview (C7-ledger-print-after-no-desk.png), first five TGSL lines and the ODCAN line:
  // opening 0; Dr 66420; Cr 10000, 55900, 20, 500; Dr 5000 later.
  const result: AcLedgerResult = {
    report: 'AcLedger',
    company: { name: 'DATACARE SOFTECH', address: '505, SHIVALIK AHMEDABAD' },
    title: 'Ledr Report As On 02/12/2026',
    period: { fromDate: '2023-04-01', toDate: '2026-12-02' },
    account: { acCode: '000203', acName: 'C1 RAMESH' },
    openingNet: 0,
    records: [
      rec('2023-12-02', '00001', 'ODCAN', 5000, 0),
      rec('2023-12-01', '00001', 'TGSL', 66420, 0, 'GOLD 22K'),
      rec('2023-12-01', '00001', 'TGSL', 0, 10000),
      rec('2023-12-01', '00001', 'TGSL', 0, 55900),
      rec('2023-12-01', '00001', 'TGSL', 0, 20),
      rec('2023-12-01', '00001', 'TGSL', 0, 500),
      // Section6 is suppressed when CR_AMT + DR_AMT = 0
      rec('2023-12-01', '00001', 'TGSL', 0, 0),
    ],
  };

  it('sorts by date then voucher, runs the balance from the opening and suppresses the zero line', () => {
    const fig = acLedgerFigures(result);
    expect(fig.lines.map((l) => [l.vchType, l.balAmt, l.side])).toEqual([
      ['TGSL', 66420, 'Dr'], // 0 + 0 - 66420
      ['TGSL', 56420, 'Dr'], // + 10000
      ['TGSL', 520, 'Dr'], // + 55900
      ['TGSL', 500, 'Dr'], // + 20
      ['TGSL', 0, 'Cr'], // + 500: 0 is Cr (@RsCrDr 'Dr' only below 0)
      ['ODCAN', 5000, 'Dr'], // - 5000
    ]);
    // Transaction Total: Dr 66420 + 5000 = 71420; Cr 10000 + 55900 + 20 + 500 = 66420; @BalDiff = 66420 - 71420 = -5000
    expect([fig.drTotal, fig.crTotal, fig.balDiff]).toEqual([71420, 66420, -5000]);
  });

  it('prints the band, opening, lines, description, Transaction Total and the Dr closing in Credit Rs', () => {
    const html = acLedgerHtml(result);
    expect(html).toContain('data-template="AcLedger"');
    expect(html).toContain('Ledr Report As On 02/12/2026');
    expect(html).toContain('>C1 RAMESH<');
    // opening 0 prints 0.00 in both columns (neither suppress formula is true)
    expect(printRowsOf(html, 'opening')).toEqual([['Opening Balance :', '0.00', '0.00']]);
    expect(printRowsOf(html, 'line')[0]!.slice(2, 5)).toEqual([
      ...['01/12/2023', 'CTR TGSL', '66420.00'],
    ]);
    expect(html).toContain('>GOLD 22K<');
    expect(printRowsOf(html, 'transaction-total')).toEqual([
      ['Transaction Total :', '71420.00', '66420.00'],
    ]);
    // @BalDiff -5000: Debit Rs suppressed (< 0), Credit Rs shows it, Balance 5000.00 Dr
    expect(printRowsOf(html, 'closing')).toEqual([
      ['Closing Balance :', '', '5000.00', '5000.00', 'Dr'],
    ]);
    expect(html.match(/data-row="line"/g)).toHaveLength(6);
  });

  it('a Dr opening stands in Debit Rs and adds to the Debit total', () => {
    const fig = acLedgerFigures({
      ...result,
      openingNet: -100,
      records: [rec('2023-12-01', '1', 'X', 0, 300)],
    });
    // Dr total = |-100| + 0 = 100; Cr total = 300; BalDiff 200 Cr; balance -100 + 300 = 200 Cr
    expect([
      fig.drTotal,
      fig.crTotal,
      fig.balDiff,
      fig.lines[0]!.balAmt,
      fig.lines[0]!.side,
    ]).toEqual([100, 300, 200, 200, 'Cr']);
    const html = acLedgerHtml({
      ...result,
      openingNet: -100,
      records: [rec('2023-12-01', '1', 'X', 0, 300)],
    });
    expect(printRowsOf(html, 'opening')).toEqual([['Opening Balance :', '100.00', '']]);
    expect(printRowsOf(html, 'closing')).toEqual([
      ['Closing Balance :', '200.00', '', '200.00', 'Cr'],
    ]);
  });

  it('U289: an opening-only page keeps the Crystal column places of a page with movement rows (AcLedger.xml)', () => {
    const withLines = acLedgerHtml(result);
    const openingOnly = acLedgerHtml({ ...result, openingNet: 60000, records: [] });
    // Every column has its place from the layout file, not from what the page holds: Debit Rs ends at 6616 + 1439 twips,
    // Credit Rs at 8101 + 1319, on the heading, the opening and a line alike.
    const style = (html: string) => html.match(/<style>.*?<\/style>/s)![0];
    expect(style(openingOnly)).toBe(style(withLines));
    const right = (band: string, col: string) => {
      const row = withLines.match(new RegExp(`<div class="${band}">.*?</div>`))![0];
      const i = row.match(new RegExp(`class="(i\\d+)"[^>]*data-col="${col}"`))![1];
      return style(withLines).match(
        new RegExp(`\\.${band}>\\.${i}\\{[^}]*width:([\\d.]+)pt;text-align:right`),
      )![1];
    };
    expect(right('opening', 'dr')).toBe(right('line', 'dr'));
    expect(right('opening', 'cr')).toBe(right('line', 'cr'));
    expect(right('line', 'dr')).not.toBe(right('line', 'cr'));
    // The opening-only figures (V13-03): Opening 60000.00 in Credit Rs, Transaction Total 0.00 / 60000.00, Closing.
    expect(printRowsOf(openingOnly, 'opening')).toEqual([['Opening Balance :', '', '60000.00']]);
    expect(printRowsOf(openingOnly, 'closing')).toEqual([
      ['Closing Balance :', '60000.00', '', '60000.00', 'Cr'],
    ]);
    expect(openingOnly.match(/data-row="line"/g)).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ AcSummLdr

describe('AcSummLdr (Ledger Report summary Print, RP_LEDR.cs:6123-6214)', () => {
  const row = (acCode: string, acName: string, v: Partial<SummaryRow>): SummaryRow => ({
    srNo: 0,
    acCode,
    acName,
    mobile: null,
    drAmt: 0,
    crAmt: 0,
    drGold: 0,
    crGold: 0,
    drSilver: 0,
    crSilver: 0,
    refBy: null,
    city: null,
    khataNo: null,
    ...v,
  });
  const groups = new Map([
    ['P1', { acGr: '20', acGrName: 'SUNDRY DEBTORS', acName: 'ZETA' }],
    ['P2', { acGr: '20', acGrName: 'SUNDRY DEBTORS', acName: 'ALPHA' }],
    ['C1', { acGr: '05', acGrName: 'CASH', acName: 'CASH ON HAND' }],
  ]);
  const rows = [
    row('P1', 'ZETA', { drAmt: 1000.5, drGold: 1.234 }),
    row('P2', 'ALPHA', { crAmt: 250, crSilver: 10.5 }),
    row('C1', 'CASH ON HAND', { drAmt: 400 }),
    row('', 'Total', { drAmt: 9999 }), // the grid's total row has no Code and is not copied
  ];

  it('groups by AC_GR then account name, with Group Total and Grand Total', () => {
    const m = buildAcSummLdr(rows, groups);
    expect(m.groups.map((g) => [g.acGr, g.acGrName, g.lines.map((l) => l.acName)])).toEqual([
      ['05', 'CASH', ['CASH ON HAND']],
      ['20', 'SUNDRY DEBTORS', ['ALPHA', 'ZETA']],
    ]);
    expect(m.groups[1]!.total).toEqual({
      drAmt: 1000.5,
      crAmt: 250,
      drGold: 1.234,
      crGold: 0,
      drSilver: 0,
      crSilver: 10.5,
    });
    // Grand: Dr 1000.50 + 400 = 1400.50
    expect(m.total.drAmt).toBe(1400.5);
    const html = acSummLdrHtml({
      report: 'AcSummLdr',
      company: { name: 'CO', address: 'A B C' },
      title: 'Ledr Report As On 31/03/2024',
      ...m,
    });
    expect(printHeads(html)).toEqual([
      ...['Ac Name', 'Debit Rs', 'Credit Rs', 'G Dr Wt', 'G Cr Wt', 'Sl Dr Wt', 'Sl Cr Wt'],
    ]);
    // Formats of AcSummLdr.rpt: a zero prints `-` on a line and in a Group Total, 0.00 / 0.000 in the Grand Total; silver has
    // two decimals on a line and three in the totals (U406).
    expect(printRows(html)).toEqual([
      ['group', '05', 'CASH'],
      ['account', 'CASH ON HAND', '400.00', '-', '-', '-', '-', '-'],
      ['group-total', 'Group Total :', '400.00', '-', '-', '-', '-', '-'],
      ['group', '20', 'SUNDRY DEBTORS'],
      ['account', 'ALPHA', '-', '250.00', '-', '-', '-', '10.50'],
      ['account', 'ZETA', '1000.50', '-', '1.234', '-', '-', '-'],
      ['group-total', 'Group Total :', '1000.50', '250.00', '1.234', '-', '-', '10.500'],
      ['grand-total', 'Grand Total :', '1400.50', '250.00', '1.234', '0.000', '0.000', '10.500'],
    ]);
    expect(html).not.toContain('9999');
  });
});

// ----------------------------------------------------------------------------------------------- ItemLedger

describe('ItemLedger (Stock Report InOut print, RP_STOCK.cs:5943-5973)', () => {
  const ledger: ItemLedger = {
    title: 'Stock Ledger Report From 01/04/2024 To 30/04/2024',
    fromDate: '2024-04-01',
    toDate: '2024-04-30',
    items: [
      {
        code: 'B2',
        name: 'SILVER CHAIN',
        openingPcs: 0,
        openingNetWt: 0,
        openingRecNetWt: 0,
        openingIsuNetWt: 0,
        openingRecGrossWt: 0,
        openingIsuGrossWt: 0,
        rows: [
          {
            date: '2024-04-05',
            vchType: 'PUR',
            vchNo: '1',
            party: 'P',
            tagNo: '',
            pcs: 1,
            grossWt: 5,
            netWt: 4,
            sign: '+',
          },
        ],
        closingPcs: 1,
        closingNetWt: 4,
      },
      {
        code: 'A1',
        name: 'GOLD RING',
        openingPcs: 3,
        openingNetWt: 25,
        // before From: + 40 net / 42 gross, - 15 net / 16 gross
        openingRecNetWt: 40,
        openingIsuNetWt: 15,
        openingRecGrossWt: 42,
        openingIsuGrossWt: 16,
        rows: [
          {
            date: '2024-04-10',
            vchType: 'SAL',
            vchNo: '7',
            party: 'RAMESH',
            tagNo: '',
            pcs: 1,
            grossWt: 6,
            netWt: 5,
            sign: '-',
          },
          {
            date: '2024-04-03',
            vchType: 'PUR',
            vchNo: '2',
            party: 'KARIGAR',
            tagNo: '',
            pcs: 2,
            grossWt: 11,
            netWt: 10,
            sign: '+',
          },
        ],
        closingPcs: 4,
        closingNetWt: 30,
      },
    ],
  };

  it('opening, running balances and the closing per item, items by code', () => {
    const [a, b] = buildItemLedgerPrint(ledger);
    expect([a!.code, b!.code]).toEqual(['A1', 'B2']);
    // @ItOpCr = 40 - 15 = 25; @ItOpIsuGwt = 42 - 16 = 26
    expect(a!.opening).toEqual({ shown: true, isuGross: 26, isuNet: 25, cr: 25, dr: 0 });
    // sorted by date: PUR 03/04 (+11 / +10) then SAL 10/04 (-6 / -5); gross from 0, net from 25
    expect(
      a!.lines.map((l) => [
        l.vchType,
        l.recGross,
        l.recNet,
        l.isuGross,
        l.isuNet,
        l.balGross,
        l.balNet,
      ]),
    ).toEqual([
      ['PUR', 11, 10, 0, 0, 11, 35],
      ['SAL', 0, 0, 6, 5, 5, 30],
    ]);
    // @ItemClosing = (25 + 10) - (0 + 5) = 30
    expect(a!.closing).toEqual({ isuGross: 6, isuNet: 5, recGross: 11, recNet: 10, balNet: 30 });
    // no opening: Section4 suppressed (@ItOpCr + @ItOpDr = 0)
    expect(b!.opening.shown).toBe(false);
    expect(b!.closing.balNet).toBe(4);
  });

  it('a net Dr opening prints nothing under Isu Net and starts Balance Net below zero', () => {
    const item = {
      ...ledger.items[1]!,
      openingRecNetWt: 5,
      openingIsuNetWt: 8,
      openingRecGrossWt: 5,
      openingIsuGrossWt: 9,
      rows: [],
    };
    const [p] = buildItemLedgerPrint({ ...ledger, items: [item] });
    // @ItOpCr 0, @ItOpDr 3, @ItOpIsuGwt 0 (gross 5 - 9 < 0); closing (0 + 0) - (3 + 0) = -3
    expect(p!.opening).toEqual({ shown: true, isuGross: 0, isuNet: 0, cr: 0, dr: 3 });
    expect(p!.closing.balNet).toBe(-3);
  });

  it('prints the captions, the Opening and Closing lines and blank zero cells', () => {
    const html = itemLedgerPrintHtml(ledger, { name: 'CO', address: 'A1 A2 CITY' });
    expect(html).toContain('size:A4 landscape');
    for (const cap of [
      'Item Name',
      'Isu Gross',
      'Isu Net',
      'Rec Gross',
      'Rec Net',
      'Balance Gross',
      'Balance Net',
    ])
      expect(printHeads(html)).toContain(cap);
    expect(html).toContain('Stock Ledger Report From 01/04/2024 To 30/04/2024');
    // The stored formats: Balance Gross and the Isu Gross of the opening and the closing line have two decimals.
    expect(printRowsOf(html, 'opening')).toEqual([
      ['Opening Balance :', '26.00', '25.000', '0.00'],
    ]);
    expect(printRowsOf(html, 'line')).toContainEqual([
      'PUR',
      '2',
      '03/04/2024',
      'KARIGAR',
      '',
      '',
      '11.000',
      '10.000',
      '11.00',
      '35.000',
    ]);
    // one closing line an item; the first one's
    expect(printRowsOf(html, 'closing')[0]).toEqual([
      'Closing Balance :',
      '6.00',
      '5.000',
      '11.000',
      '10.000',
      '30.000',
    ]);
    expect(html.match(/data-row="opening"/g)).toHaveLength(1);
  });
});

// ----------------------------------------------------------------------------------------- TagStkRpt / TagItmSumm

describe('TagStkRpt (Tag Stock Print, Tag Wise, RP_TAG.cs:8690-8733)', () => {
  const tag = (
    tagNo: string,
    itCode: string,
    prCode: string,
    grCode: string,
    pcs: number,
    grossWt: number,
    netWt: number,
    vchDate = '2024-04-02',
  ): TagStkRptRow => ({
    tagNo,
    design: 'D1',
    size: '8',
    itCode,
    itName: `NAME ${itCode}`,
    prCode,
    prName: `PROD ${prCode}`,
    grCode,
    grName: `GRP ${grCode}`,
    pcs,
    grossWt,
    netWt,
    vchDate,
  });
  const rows = [
    tag('T3', 'I2', 'P1', 'G1', 1, 3.5, 3.25),
    tag('T1', 'I1', 'P1', 'G1', 2, 2, 1.75),
    tag('T9', 'I9', 'P0', 'G9', 1, 9, 9),
    tag('T5', 'I1', 'P1', 'G2', 1, 1, 1),
    tag('', 'I1', 'P1', 'G1', 1, 100, 100), // no TagNo: not printed
    tag('T7', 'I1', 'P1', 'G1', 1, 50, 50, '2024-05-01'), // after To: not printed
  ];

  it('product > group > item > tag, group sums unlabelled, product and report TOTAL (no Tag Pcs sum)', () => {
    const lines = buildTagStkRpt(rows, '2024-04-30');
    expect(
      lines.map((l) =>
        l.kind === 'tag' ? `tag ${l.row.tagNo}` : `${l.kind} ${'label' in l ? l.label : ''}`.trim(),
      ),
    ).toEqual([
      'product PROD P0',
      'group GRP G9',
      'tag T9',
      'group-total',
      'product-total PROD P0',
      'product PROD P1',
      'group GRP G1',
      'tag T1',
      'tag T3',
      'group-total',
      'group GRP G2',
      'tag T5',
      'group-total',
      'product-total PROD P1',
      'grand-total TOTAL :',
    ]);
    const sums = lines.filter((l) => 'sums' in l).map((l) => ('sums' in l ? l.sums : null));
    // G9: 1 / 9 / 9; G1: 2+1 = 3 pcs, 2+3.5 = 5.5, 1.75+3.25 = 5; G2: 1/1/1; P1 4 / 6.5 / 6; report 5 / 15.5 / 15
    expect(sums).toEqual([
      { itemPcs: 1, grossWt: 9, netWt: 9 },
      { itemPcs: 1, grossWt: 9, netWt: 9 },
      { itemPcs: 3, grossWt: 5.5, netWt: 5 },
      { itemPcs: 1, grossWt: 1, netWt: 1 },
      { itemPcs: 4, grossWt: 6.5, netWt: 6 },
      { itemPcs: 5, grossWt: 15.5, netWt: 15 },
    ]);
    const html = tagStkRptHtml({
      company: 'CO',
      address: tagCoAdd({ add1: 'A1', add2: 'A2', add3: '', city: 'SURAT', phone: '999' }),
      title: 'Tag Wise Stock As on Date 01/04/2024 To 30/04/2024',
      lines,
    });
    expect(html).toContain('A1 A2  SURAT Ph-999');
    expect(printHeads(html)).toEqual([
      ...['TagNo', 'Design', 'Size', 'Item Name', 'Tag Pcs', 'Item Pcs', 'Gross  Wt', 'Net  Wt'],
    ]);
    expect(printRowsOf(html, 'tag')).toContainEqual([
      ...['T1', 'D1', '8', 'NAME I1', '1', '2', '2.000', '1.750'],
    ]);
    expect(printRowsOf(html, 'group-total')).toContainEqual(['3', '5.500', '5.000']);
    expect(printRowsOf(html, 'product-total')).toContainEqual([
      ...['PROD P1', 'TOTAL :', '4', '6.500', '6.000'],
    ]);
    expect(printRowsOf(html, 'grand-total')).toEqual([['TOTAL :', '5', '15.500', '15.000']]);
  });
});

describe('TagItmSumm (Tag Summ Print and Summ, RP_TAG.cs:8528-8565, :8755-8790)', () => {
  it('groups the summary rows by item type with the sums in the header, and TOTAL', () => {
    expect(['G', 'S', 'P', 'D', 'E', 'R', 'X'].map(tagItmType)).toEqual([
      'Gold',
      'Silver',
      'Pletinam',
      'Diamond',
      'Emitation',
      'Real Stone',
      'Other',
    ]);
    const model = buildTagItmSumm([
      { key: 'S1', name: 'SILVER PAYAL', itType: 'S', qty: 2, pcs: 4, grossWt: 100, netWt: 98.5 },
      { key: 'G2', name: 'RING', itType: 'G', qty: 3, pcs: 3, grossWt: 12.345, netWt: 11 },
      { key: 'G1', name: 'CHAIN', itType: 'G', qty: 1, pcs: 1, grossWt: 10, netWt: 9.5 },
    ]);
    expect(model.groups.map((g) => [g.label, g.rows.map((r) => r.key), g.sums])).toEqual([
      // grid order inside the group (the record sort is TAG_NO, blank on summary rows)
      ['Gold', ['G2', 'G1'], { tagPcs: 4, itemPcs: 4, grossWt: 22.345, netWt: 20.5 }],
      ['Silver', ['S1'], { tagPcs: 2, itemPcs: 4, grossWt: 100, netWt: 98.5 }],
    ]);
    expect(model.total).toEqual({ tagPcs: 6, itemPcs: 8, grossWt: 122.345, netWt: 119 });
    const html = tagItmSummHtml({
      company: 'CO',
      address: 'X',
      title: 'Tag Wise Stock Summary As on Date',
      model,
    });
    expect(printHeads(html)).toEqual([
      ...['Code', 'Name', 'Tag Pcs', 'Item Pcs', 'Gross  Wt', 'Net  Wt'],
    ]);
    // TagItmSumm.rpt prints the weights of an item type whole, those of an item and of the report with three decimals.
    expect(printRows(html)).toEqual([
      ['item-type', 'Gold', '4', '4', '22', '21'],
      ['item', 'G2', 'RING', '3', '3', '12.345', '11.000'],
      ['item', 'G1', 'CHAIN', '1', '1', '10.000', '9.500'],
      ['item-type', 'Silver', '2', '4', '100', '99'],
      ['item', 'S1', 'SILVER PAYAL', '2', '4', '100.000', '98.500'],
      ['grand-total', 'TOTAL :', '6', '8', '122.345', '119.000'],
    ]);
  });
});
