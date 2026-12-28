import { describe, expect, it } from 'vitest';
import type { SummResult, SummRow } from '../src/modules/reports/ledgerSumm.js';
import { summPrintHtml } from '../src/modules/reports/ledgerSummPrint.js';
import { halfRowsOf, printField, printHeads, printRowsOf } from './printRows.js';

/**
 * U251: the printed look of the Ledger Report voucher-wise Gold / Silver prints against the desktop prints of account
 * 000203 C1 RAMESH (Win(2) round 2: V-G111-silver-hz-desk.png, V9-G111-gold-hz-desk.png, V9-G111-gold-yes-desk.png) and
 * the Crystal layouts (extraction_output/rpt_xml/JmUdFineSlHz.xml, JmUdFineHzSumm.xml, JmUdFineHzSummVch.xml,
 * JmUdFineSlSum.xml):
 *  - the VCH_NO group header is "Hide (Drill-Down OK)" in 1.rpt (Area7) and suppressed in 2.rpt: no voucher line;
 *  - dates dd/MM/yy (`01/12/23`);
 *  - "Opening Balance 0.000 0.00" on both halves (Jma shows OpBal / OpAmtBal unless < 0, Udr unless > 0);
 *  - the Party Name layout prints {@Rate_OthAmt} (the cut rate) on its detail lines; the item layouts do not;
 *  - each half ends with its totals (zero weights / fine blank, amount without decimals) and its own
 *    "Closing Balance <fine> <amount>" line; no combined "Fine Jma ... Amount Jma ..." line;
 *  - JmUdFineSlSum's detail section is Hide (Drill-Down OK): only the voucher footer lines print.
 * Rows are a hand-made subset of the desktop's FINE_DATA for that account (all ISR 1, money legs, no item).
 */
const row = (over: Partial<SummRow>): SummRow => ({
  ord: 0,
  gi: 0,
  coYear: '2023-2024',
  coBook: '026',
  vchNo: '00001',
  vchType: 'TGSL',
  bookName: 'SALES',
  date: '2023-12-01',
  acName: null,
  ldCode: '00001',
  ldName: 'CASH ON HAND',
  itCode: null,
  itDesc: null,
  itemType: null,
  pcs: 0,
  grossWt: 0,
  netWt: 0,
  touch: 0,
  west: 0,
  fine: 0,
  rate: 0,
  amount: 0,
  crAmt: 0,
  drAmt: 0,
  sign: null,
  dataType: 'A',
  ...over,
});

const ROWS: SummRow[] = [
  // Jma (CR_AMT) money legs
  row({ vchNo: '00001', vchType: 'TGSL', ldCode: '00001', ldName: 'CASH ON HAND', crAmt: 55900 }),
  row({
    vchNo: '00001',
    vchType: 'TGSL',
    ldCode: '00057',
    ldName: 'KASAR JAVK A/C',
    crAmt: 20,
    gi: 1,
  }),
  row({
    vchNo: '00002',
    vchType: 'GSRT',
    coBook: '046',
    ldCode: '',
    ldName: null,
    crAmt: 12900,
    rate: 6000,
  }),
  // Udr (DR_AMT) money legs
  row({ vchNo: '00001', vchType: 'TGSL', ldCode: '00003', ldName: 'SALES GOLD A/C', drAmt: 66420 }),
  row({
    vchNo: '00004',
    vchType: 'TGSL',
    ldCode: '',
    ldName: null,
    drAmt: 2400,
    rate: 6000,
    gi: 2,
  }),
];

const result = (report: string, kind: 'gold' | 'silver'): SummResult => ({
  kind,
  report,
  question:
    kind === 'gold' ? 'Hz Jama Udhar Gold Voucher Wise Summ Report' : 'Silver Report Summery',
  company: { name: 'DATACARE SOFTECH', address: 'AHMEDABAD 380058' },
  title: `Ledr With ${kind === 'gold' ? 'Gold' : 'Silver'} Fine Report As On 02/12/2026`,
  parameters: [],
  period: { fromDate: '2023-04-01', toDate: '2026-12-02' },
  dataType: 'C',
  account: { acCode: '000203', acName: 'C1 RAMESH', city: null },
  opening: { amount: 0, fine: 0 },
  // 55,900 + 20 + 12,900 = 68,820 Jama; 66,420 + 2,400 = 68,820 Udhar
  closing: { amount: 0, fine: 0 },
  rows: ROWS,
});

describe('U251 Gold / Silver Hz print look', () => {
  for (const [report, kind] of [
    ['JmUdFineSlHz', 'silver'],
    ['JmUdFineHzSumm', 'gold'],
    ['JmUdFineHzSummVch', 'gold'],
  ] as const) {
    it(`${report}: no voucher-number line, dd/MM/yy, opening 0.000 0.00 on both halves`, () => {
      const html = summPrintHtml(result(report, kind));
      expect(html).not.toContain('data-row="group-vch"');
      for (const word of ['Jma', 'Udr'] as const) {
        expect(printField(html, `opFine${word}`)).toBe('0.000');
        expect(printField(html, `opAmt${word}`)).toBe('0.00');
        const lines = halfRowsOf(html, word, 'ledger');
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) expect(line[2]).toBe('01/12/23');
      }
      expect(printHeads(html).filter((h) => h === 'Opening Balance')).toHaveLength(2);
      expect(html.split('</thead>')[1]).not.toMatch(/\d\d\/\d\d\/20\d\d/);
      // the combined fine/amount line is not on the desktop print; each half has its own Closing Balance
      expect(html).not.toContain('Fine Jma');
      expect(html).not.toContain('Amount Jma');
    });
  }

  it('JmUdFineSlHz: half totals print the amount without decimals and blank zero weights; closing per half with 2 decimals', () => {
    const html = summPrintHtml(result('JmUdFineSlHz', 'silver'));
    expect(halfRowsOf(html, 'Jma', 'half-total')[0]!.filter(Boolean)).toEqual(['68820']);
    expect(halfRowsOf(html, 'Udr', 'half-total')[0]!.filter(Boolean)).toEqual(['68820']);
    expect([printField(html, 'fineJma'), printField(html, 'amtJma')]).toEqual([
      '0.000',
      '68820.00',
    ]);
    // the detail line: Book, Vch No, Date, name, then only the amount (weights and fine are suppressed objects)
    expect(halfRowsOf(html, 'Jma', 'ledger')[0]!.filter(Boolean)).toEqual([
      'TGSL',
      '00001',
      '01/12/23',
      'CASH ON HAND',
      '55900.00',
    ]);
    // Net Fine Balance and Closing Balance of the account, under the halves
    expect(['clFine', 'clFineSide', 'clAmt', 'clAmtSide'].map((c) => printField(html, c))).toEqual([
      '0.000',
      'Udhar',
      '0.00',
      'Udhar',
    ]);
  });

  it('JmUdFineHzSummVch (Party Name): the RATE CUT lines carry the cut rate in Oth / Cut; the gold closing has no decimals', () => {
    const html = summPrintHtml(result('JmUdFineHzSummVch', 'gold'));
    const jma = halfRowsOf(html, 'Jma', 'ledger');
    expect(jma.find((c) => c[3] === 'RATE CUT')!.filter(Boolean)).toEqual([
      'GSRT',
      '00002',
      '01/12/23',
      'RATE CUT',
      '6000.00',
      '12900.00',
    ]);
    expect(jma.find((c) => c[3] === 'CASH ON HAND')!.filter(Boolean)).toEqual([
      'TGSL',
      '00001',
      '01/12/23',
      'CASH ON HAND',
      '55900.00',
    ]);
    expect(
      halfRowsOf(html, 'Udr', 'ledger')
        .find((c) => c[3] === 'RATE CUT')!
        .filter(Boolean),
    ).toEqual(['TGSL', '00004', '01/12/23', 'RATE CUT', '6000.00', '2400.00']);
    expect([printField(html, 'fineUdr'), printField(html, 'amtUdr')]).toEqual(['0.000', '68820']);
  });

  it('JmUdFineHzSumm (item layout): no cut rate on the detail lines', () => {
    const html = summPrintHtml(result('JmUdFineHzSumm', 'gold'));
    const rc = halfRowsOf(html, 'Jma', 'ledger').find((c) => c[3] === 'RATE CUT')!;
    expect(rc.filter(Boolean)).toEqual(['GSRT', '00002', '01/12/23', 'RATE CUT', '12900.00']);
  });

  it('opening on its own side: a Jama opening prints on Jma only, an Udhar opening on Udr only, without a minus (U480)', () => {
    const jama = summPrintHtml({
      ...result('JmUdFineSlHz', 'silver'),
      opening: { amount: 500, fine: 1.5 },
    });
    expect([printField(jama, 'opFineJma'), printField(jama, 'opAmtJma')]).toEqual([
      '1.500',
      '500.00',
    ]);
    expect([printField(jama, 'opFineUdr'), printField(jama, 'opAmtUdr')]).toEqual(['', '']);
    // FilneCrTot / AmtCrTot add a positive opening
    expect([printField(jama, 'fineJma'), printField(jama, 'amtJma')]).toEqual([
      '1.500',
      '69320.00',
    ]);
    const udhar = summPrintHtml({
      ...result('JmUdFineSlHz', 'silver'),
      opening: { amount: -500, fine: 0 },
    });
    expect([printField(udhar, 'opFineJma'), printField(udhar, 'opAmtJma')]).toEqual(['0.000', '']);
    expect([printField(udhar, 'opFineUdr'), printField(udhar, 'opAmtUdr')]).toEqual([
      '0.000',
      '500.00',
    ]);
  });

  it('JmUdFineSlSum: the hidden detail section prints no line rows; voucher footers, dd/MM/yy and a Closing Balance row', () => {
    const html = summPrintHtml(result('JmUdFineSlSum', 'silver'));
    expect(html).not.toContain('data-row="line"');
    const totals = printRowsOf(html, 'voucher-total');
    expect(totals.map((c) => [c[0], c[1], c[2]])).toEqual([
      // grouped and ordered by year + book + voucher (026 before 046)
      ['TGSL', '01/12/23', '00001'],
      ['TGSL', '01/12/23', '00004'],
      ['GSRT', '01/12/23', '00002'],
    ]);
    expect(printRowsOf(html, 'opening')[0]!.filter(Boolean)).toEqual([
      'Opening Balance',
      '0.000',
      '0.00',
      '0.000',
      '0.00',
    ]);
    expect(['fineJma', 'amtJma', 'fineUdr', 'amtUdr'].map((c) => printField(html, c))).toEqual([
      '0.000',
      '68820.00',
      '0.000',
      '68820.00',
    ]);
  });
});
