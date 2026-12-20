import type { XlsxColumn, XlsxSheet } from './xlsx.js';
import type { SummResult } from './ledgerSumm.js';
import type { WithWtResult } from './ledgerWithWt.js';

/** Excel layout of the voucher-wise Gold / Silver summaries and the With Weight print (the PDF is the Crystal page). */
const text = (header: string, key: string, width = 14): XlsxColumn => ({
  header,
  key,
  type: 'text',
  width,
});
const n = (header: string, key: string, format: string): XlsxColumn => ({
  header,
  key,
  type: 'number',
  format,
  width: 12,
});

export function summSheet(r: SummResult): XlsxSheet {
  const columns: XlsxColumn[] = [
    text('Book', 'bookName', 16),
    text('Vch No', 'vchNo', 10),
    text('Date', 'date', 12),
    text('Name', 'acName', 20),
    text('Item', 'itDesc', 24),
    n('Pcs', 'pcs', '0'),
    n('Gr Wt', 'grossWt', '0.000'),
    n('Net Wt', 'netWt', '0.000'),
    n('Touch', 'touch', '0.00'),
    n('West', 'west', '0.000'),
    n('Fine', 'fine', '0.000'),
    n('Rate', 'rate', '0.00'),
    n('Cr Amt', 'crAmt', '0.00'),
    n('Dr Amt', 'drAmt', '0.00'),
    text('Sign', 'sign', 6),
  ];
  return {
    name: r.report,
    columns,
    rows: [
      { acName: 'Opening Balance', fine: r.opening.fine, crAmt: r.opening.amount },
      ...(r.rows as unknown as Record<string, unknown>[]),
      { acName: 'Closing Balance', fine: r.closing.fine, crAmt: r.closing.amount },
    ],
    totals: {
      acName: 'Total',
      fine: r.rows.reduce((t, x) => t + x.fine, 0),
      crAmt: r.rows.reduce((t, x) => t + x.crAmt, 0),
      drAmt: r.rows.reduce((t, x) => t + x.drAmt, 0),
    } as unknown as Record<string, unknown>,
  };
}

export function withWtSheet(r: WithWtResult): XlsxSheet {
  const columns: XlsxColumn[] = [
    text('Type', 'vchType', 8),
    text('Vch No', 'vchNo', 10),
    text('Bill No', 'billNo', 10),
    text('Date', 'date', 12),
    text('Ac Name', 'ldName', 24),
    n('Debit Rs', 'drAmt', '0.00'),
    n('Credit Rs', 'crAmt', '0.00'),
    n('G Dr Wt', 'drGold', '0.000'),
    n('G Cr Wt', 'crGold', '0.000'),
    n('Sl. Dr Wt', 'drSilver', '0.000'),
    n('Sl. Cr Wt', 'crSilver', '0.000'),
  ];
  const t = (g: (x: WithWtResult['rows'][number]) => number): number =>
    r.rows.reduce((a, x) => a + g(x), 0);
  return {
    name: r.report,
    columns,
    rows: [
      {
        ldName: 'Opening Balance',
        crAmt: r.opening.amount,
        crGold: r.opening.gold,
        crSilver: r.opening.silver,
      },
      ...(r.rows as unknown as Record<string, unknown>[]),
    ],
    totals: {
      ldName: 'Total',
      drAmt: t((x) => x.drAmt),
      crAmt: t((x) => x.crAmt),
      drGold: t((x) => x.drGold),
      crGold: t((x) => x.crGold),
      drSilver: t((x) => x.drSilver),
      crSilver: t((x) => x.crSilver),
    } as unknown as Record<string, unknown>,
  };
}
