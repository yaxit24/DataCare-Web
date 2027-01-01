import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BILL_FORMATS,
  billFigures,
  type BillLayout,
} from '../src/modules/documents/billFormats.js';

/** U415: every format of BILL_FORMATS against the formats read from the .rpt files. */
type Field = {
  report: string;
  section: string;
  source: string;
  number: Record<string, any> | null;
};
const url = new URL('../../../../extraction_output/rpt_formats.json', import.meta.url);
const fields: Field[] = JSON.parse(readFileSync(url, 'utf8').replace(/^\uFEFF/, '')).fieldObjects;

const format = (n: Record<string, any>) =>
  `${n.decimalPlaces}${n.suppressIfZero ? 'b' : String(n.zeroValueText ?? '').trim() === '-' ? '-' : ''}${n.useThousandsSeparator ? ',' : ''}${n.negativeFormat === 'NotNegative' ? 'n' : ''}`;

const FOOT = 'NET_AMT@Section11 DISC_AMT TOT_AMT @Cashamt CARD_AMT CHQ_AMT KASAR_AMT BILL_OS';
const gst = (detail: string, amount = 'ITM_AMT', foot = FOOT) => ({
  ...{
    opAmt: '@OpAmt',
    clAmt: '@ClAmt',
    srNo: 'SR_NO',
    pcs: 'ITM_PCS',
    gwt: 'ITM_GWT',
    nwt: 'ITM_NWT',
  },
  ...{ rate: 'ITM_RATE', amount, other: '@OtherCharg', taxable: `${detail}.NET_AMT` },
  ...{ stonePcs: 'IT_PCS', stoneGwt: 'IT_GWT', stoneRate: 'IT_RATE', stoneAmt: 'IT_AMT' },
  ...{ sumPcs: '#RTotal4', sumWt: '#RTotal2 #RTotal3', sumAmt: 'NET_AMT@Section7' },
  ...{ tax: 'IGST_TAX CGST_TAX SGST_TAX', foot },
});
const plain = {
  ...{ srNo: 'SR_NO', pcs: 'ITM_PCS', wt: 'ITM_GWT ITM_NWT ITM_FINE', touch: 'ITM_TOUCH' },
  ...{ west: 'ITM_WEST_PRC', rate: 'ITM_RATE', amount: 'NET_AMT', sumPcs: 'Sum ITM_PCS' },
  ...{ sumWt: 'Sum ITM_GWT Sum ITM_NWT Sum ITM_FINE', sumAmt: 'Sum NET_AMT' },
  ...{ foot: 'TAX_AMT TOT_AMT @TotalRecAmt KASAR_AMT BILL_OS' },
  ...{ opAmt: '@OpAmt', clAmt: '@ClAmt', opGold: '@OpGold', clGold: '@ClGold' },
};
const memo = {
  ...{ srNo: 'SR_NO', pcs: 'ITM_PCS', wt: 'ITM_GWT ITM_NWT', rate: 'ITM_RATE' },
  ...{ lbrRate: 'LBR_RATE', oth: 'OTH_AMT', amount: 'SL_DETL.NET_AMT' },
  ...{ stonePcs: 'IT_PCS', stoneGwt: 'IT_GWT', stoneRate: 'IT_RATE', stoneAmt: 'IT_NET_AMT' },
  ...{ foot: 'SL_DATA.NET_AMT DISC_AMT TAX_AMT TOT_AMT CARD_AMT KASAR_AMT BILL_OS' },
  ...{ opAmt: '@OpAmt', clAmt: '@ClAmt' },
};
const order = { labour: 'LBR_RATE OTH_AMT', opAmt: '@OpAmt', clAmt: '@ClAmt' };
const cash = { opAmt: '@OpAmt', recAmt: 'REC_AMT', clAmt: '@ClAmt' };
const { oth: _noOthOnVr, ...memoVr } = memo;

/** file, layout of the table, the fields of the file behind each entry (`Sum X` a total, `X@Section` one place). */
const FILES: Array<[string, BillLayout, Record<string, string>]> = [
  ['SalesBillA4', 'gstBill', { ...gst('SL_DETL'), amount: '#RTotal7' }],
  ['SalesBillA4Gst', 'gstBill', gst('SL_DETL')],
  ['SalesBillHzGst', 'gstBill', gst('SL_DETL')],
  ['PurcBillA4Gst', 'gstBill', gst('PR_DETL')],
  ['PrRtnBillGst', 'gstBill', gst('PR_DETL')],
  [
    ...(['SalesRtnA4Gst', 'SalesRtnA4Gst'] as const),
    gst('SL_DETL_RTN', 'ITM_AMT', 'RTN_NET_AMT DISC_AMT RTN_TOT_AMT RTN_CARD_AMT RTN_BILL_OS'),
  ],
  [
    ...(['SalesRtnA4', 'SalesRtnA4'] as const),
    {
      ...{ srNo: '@SrNo', pcs: 'ITM_PCS', wt: 'ITM_GWT ITM_NWT', lbrRate: 'LBR_RATE' },
      ...{ amount: 'LBR_AMT OTH_AMT NET_AMT', received: 'SL_DATA.CASH_AMT CARD_AMT CHQ_AMT' },
      ...{ foot: '@DrTot @CrTot RTN_CASH_AMT RTN_CARD_AMT RTN_CHQ_AMT BILL_OS RTN_BILL_OS' },
      ...{ opAmt: '@OpAmt', clAmt: '@ClAmt' },
    },
  ],
  ['SalesBillHz', 'SalesBillHz', memo],
  ['SalesBillVr', 'SalesBillVr', memoVr],
  ['PurcBillA4', 'plainPurchase', plain],
  ['PrRtnBill', 'plainPurchase', plain],
  ['OrderBill', 'OrderBill', order],
  ['OrdVchImg', 'OrderBill', order],
  ['OrderVch', 'OrderVch', { opAmt: '@OpAmt', clAmt: '@ClAmt' }],
  ['CashBankBill', 'CashBankBill', cash],
  ['CashBankBillAc', 'CashBankBill', cash],
  [
    ...(['RateCutBill', 'RateCutBill'] as const),
    {
      ...{ fine: 'TOT_FINE_CR TOT_FINE_DR', rate: 'FINE_RATE', amount: 'DR_AMT SL_BILL_OS CR_AMT' },
      ...{ bal: '@OpAmt @ClAmt', gold: '@OpGold @ClGold' },
      ...{ opSilver: '@OpSilver@Section2', clSilver: '@CLSilver' },
    },
  ],
  [
    ...(['WhSalesBill', 'WhSalesBill'] as const),
    {
      ...{ srNo: '@SrNo', pcs: 'ITM_PCS', wt: 'ITM_GWT@Section9 ITM_NWT', touch: 'ITM_TOUCH' },
      ...{ west: 'ITM_WEST_PRC', fine: 'ITM_FINE', amount: 'LBR_AMT NET_AMT' },
      ...{ groupGwt: 'Sum ITM_GWT', rate: 'FINE_RATE', bal: '@OpAmt @ClAmt' },
      ...{ footFine: '@IsuFine @RecFine DR_FINE KSR_FINE_CR TOT_FINE_DR @TotRecFine @TotIsuFine' },
      ...{ footAmt: '@SlAmt @PurcAmt @RCutDr @CrTot @DrTot PR_CASH_AMT SL_KASAR_AMT SL_BILL_OS' },
      ...{ gold: '@OpGold @ClGold', opSilver: '@OpSilver', clSilver: '@ClSilver' },
    },
  ],
  [
    ...(['WhSalesBillSumm', 'WhSalesBillSumm'] as const),
    {
      ...{
        pcs: 'Sum ITM_PCS@Section9',
        wt: 'Sum ITM_GWT Sum ITM_NWT',
        fine: 'Sum ITM_FINE@Section9',
      },
      ...{ amount: 'Sum NET_AMT', totalPcs: 'Sum ITM_PCS@Section13' },
      ...{ totalFine: 'Sum ITM_FINE@Section13' },
    },
  ],
  ['OrderCancelVch', 'OrderCancelVch', { bal: '@OpAmt @ClAmt', paid: 'PAID_AMT' }],
  ['ContraBill', 'ContraBill', { amount: 'CR_AMT DR_AMT' }],
  ['FineJvBill', 'FineJvBill', { fine: 'CR_FINE DR_FINE' }],
  [
    ...(['TagCanBill', 'TagCanBill'] as const),
    {
      ...{ pcs: 'ITM_PCS', wt: 'ITM_GWT ITM_NWT', rate: 'ITM_RATE', amount: 'ITM_AMT' },
      ...{ oth: 'OTH_AMT', sumPcs: '#RTotal1', sumWt: '#RTotal2 #RTotal3' },
      sumAmt: '#RTotal4 #RTotal5',
    },
  ],
  [
    ...(['TagReNumberVch', 'TagReNumberVch'] as const),
    {
      ...{ pcs: 'ITM_PCS', gwt: 'ITM_GWT', nwt: 'ITM_NWT', amount: 'LBR_AMT OTH_AMT' },
      ...{
        sumPcs: 'Sum ITM_PCS',
        sumWt: 'Sum ITM_GWT Sum ITM_NWT',
        sumAmt: 'Sum LBR_AMT Sum OTH_AMT',
      },
    },
  ],
];

/**
 * U483 once set SalesBillVr `@OpAmt` / `@ClAmt` and TagCanBill Oth Amt apart from their file, from pictures of the .NET
 * export route. G387 (decided by the Mac, 1 Jan 2027) took that back: the export is no witness for a separator, the app's own
 * View prints a system-default field grouped (SalesRtnA4 Os Bal `-34,902.00 Dr`). No field is set apart from its file now.
 */
const PRINTED: Record<string, Record<string, { file: string; page: string }>> = {};

/** The formats a file gives to a field named as above. */
function formatsOf(file: string, name: string): string[] {
  const [, sum, column, section] = /^(Sum )?(.+?)(?:@(Section\d+))?$/.exec(name)!;
  return fields
    .filter((f) => f.report === file && f.number && (!section || f.section === section))
    .filter((f) => {
      const total = /^Sum \(\{([^}]*)\}/.exec(f.source)?.[1];
      const source = total ?? f.source.replace(/[{}]/g, '');
      return (
        Boolean(total) === Boolean(sum) && (source === column || source.endsWith(`.${column}`))
      );
    })
    .map((f) => format(f.number!));
}

describe('U415: the bills print each field in the format of its file', () => {
  it.each(FILES)('%s', (file, layout, sources) => {
    const wrong: string[] = [];
    for (const [entry, names] of Object.entries(sources)) {
      const table = (BILL_FORMATS[layout] as Record<string, string>)[entry];
      const seen = PRINTED[file]?.[entry];
      if (seen) expect(table, `${file} ${entry} as printed`).toBe(seen.page);
      const want = seen ? seen.file : table;
      for (const name of names.match(/(?:Sum )?\S+/g)!) {
        const got = [...new Set(formatsOf(file, name))];
        if (got.length !== 1 || got[0] !== want)
          wrong.push(`${entry} ${name}: table ${want}, file ${got.join('|') || 'none'}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('G387: a system-default field prints grouped in threes, as the View of SalesRtnA4 prints its Os Bal', () => {
  it('SalesBillVr Amt Bal / Os Bal and TagCanBill Oth Amt', () => {
    const vr = billFigures('SalesBillVr');
    expect(vr('opAmt', -60000)).toBe('-60,000.00');
    expect(vr('clAmt', -60008)).toBe('-60,008.00');
    expect(vr('clAmt', 102707)).toBe('102,707.00');
    expect(billFigures('TagCanBill')('oth', 1200)).toBe('1,200.00');
    expect(billFigures('SalesRtnA4')('clAmt', -34902)).toBe('-34,902.00');
  });
});
