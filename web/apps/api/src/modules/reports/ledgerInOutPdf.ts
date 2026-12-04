import type { XlsxColumn, XlsxSheet } from './xlsx.js';
import type { InOutResult } from './ledgerInOut.js';

/** Excel layout of the In Out / Ac Sale / Ac Purc prints (the PDF is ledgerInOutPrint.ts). */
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

export function inOutSheet(r: InOutResult): XlsxSheet {
  const columns: XlsxColumn[] = [
    text('Vch No', 'vchNo', 10),
    text('Date', 'date', 12),
    text('Book', 'bookName', 16),
    text('Party', 'partyName', 24),
    text('Item', 'itDesc', 26),
    n('Pcs', 'pcs', '0'),
    n('Gr Wt', 'grossWt', '0.000'),
    n('Net Wt', 'netWt', '0.000'),
    n('Touch', 'touch', '0.00'),
    n('West%', 'west', '0.000'),
    n('Fine', 'fine', '0.000'),
    n('Rate', 'rate', '0.00'),
    n('Lbr / Oth', 'other', '0.00'),
    n('Bill Amt', 'netAmt', '0.00'),
    n('Cr Amt', 'crAmt', '0.00'),
    n('Dr Amt', 'drAmt', '0.00'),
  ];
  const rows = r.rows.map((x) => ({ ...x, other: x.lbrAmt + x.othAmt }));
  return {
    name: r.report,
    columns,
    rows,
    totals: {
      itDesc: 'Total',
      pcs: r.totals.pcs,
      grossWt: r.totals.grossWt,
      netWt: r.totals.netWt,
      fine: r.totals.fine,
      other: r.totals.other,
      netAmt: r.totals.amount,
    } as unknown as Record<string, unknown>,
  };
}
