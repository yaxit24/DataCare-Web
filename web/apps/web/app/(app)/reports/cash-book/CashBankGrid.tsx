import { WindowedRows } from '../../../../components/WindowedRows';
import { formatDesktopDate } from '@datacare/core';
import type { CashBankResult, CashBankRow } from './types';

/** Amounts as the desktop's N2 cells show them; a zero amount is a blank cell (DGV_DETL_CellFormatting, RP_CASH_BANK.cs:3343-3394). */
const amount = (value: number): string =>
  value
    ? value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '';

/** The columns of DGV_DETL in the desktop's order (RP_CASH_BANK.cs:3178-3213); CoBook, AcCode and MainBook are hidden. */
const COLUMNS = [
  'Sr',
  'Book',
  'VchNo',
  'Date',
  'Party Name',
  'Area',
  'Dr Amt',
  'Cr Amt',
  'Bal Amt',
  'CrDr',
];

/**
 * The Cash Bank grid: the Op Balance row, one row per ledger entry with its running balance, and a "Total :" row
 * closing the grid when the period has a movement (RP_CASH_BANK.cs:3219-3336).
 */
export function CashBankGrid({
  result,
  onZoom,
}: {
  result: CashBankResult;
  /** DGV_DETL_DoubleClick (RP_CASH_BANK.cs:3697): the voucher of an entry row opens in its own screen. */
  onZoom: (row: CashBankRow) => void;
}) {
  const showTotal = result.rows.some((row) => row.kind === 'entry');
  return (
    <div className="cash-bank-grid" style={{ overflow: 'auto', maxHeight: 'calc(100vh - 292px)' }}>
      <table className="grid" aria-label="Cash Bank">
        <thead>
          <tr>
            {COLUMNS.map((caption, index) => (
              <th key={caption} className={index >= 6 && index <= 8 ? 'num' : undefined}>
                {caption}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <WindowedRows
            rows={result.rows}
            row={(row) => (
              <tr
                key={row.srNo}
                data-kind={row.kind}
                // The Op Balance row opens no voucher; Enter is a web addition for the keyboard.
                tabIndex={row.kind === 'entry' ? 0 : undefined}
                onDoubleClick={() => onZoom(row)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onZoom(row);
                  }
                }}
              >
                <td>{row.srNo}</td>
                <td>{row.book}</td>
                <td>{row.vchNo}</td>
                <td>{row.date ? formatDesktopDate(row.date) : ''}</td>
                <td>{row.party}</td>
                <td>{row.area}</td>
                <td className="num">{amount(row.drAmt)}</td>
                <td className="num">{amount(row.crAmt)}</td>
                <td className="num">{amount(row.balAmt)}</td>
                {/* U159: CrDr is centred (Columns[9] Alignment MiddleCenter, RP_CASH_BANK.cs:3207). */}
                <td style={{ textAlign: 'center' }}>{row.side}</td>
              </tr>
            )}
          />
          {showTotal && (
            <tr className="totals" data-kind="total">
              <td />
              <td />
              <td />
              <td />
              <td>Total :</td>
              <td />
              <td className="num">{amount(result.totals.drAmt)}</td>
              <td className="num">{amount(result.totals.crAmt)}</td>
              <td className="num">{amount(result.totals.balAmt)}</td>
              <td style={{ textAlign: 'center' }}>{result.totals.side}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
