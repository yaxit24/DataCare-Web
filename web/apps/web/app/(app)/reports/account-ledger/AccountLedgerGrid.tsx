'use client';
import { WindowedRows } from '../../../../components/WindowedRows';
import { formatDesktopDate } from '@datacare/core';
import { narrowSummary, NO_SEARCH, type LedgerSearch } from './ledgerSearch';
import type { AccountLedgerResult, AgeingRow, DetailRow, SummaryRow } from './types';

/** en-IN money (2dp) and weight (3dp) formatting; blank for zero so the grid reads like the desktop. */
const money = (n: number): string =>
  n
    ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '';
const wt = (n: number): string =>
  n
    ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
    : '';
const t = (k: string, totals: Record<string, number | string>): number => Number(totals[k] ?? 0);
/** The summary's silver columns: N3 when CO_SET_NEW.SILVER_THREE_DIGIT is Y, else N2 (RP_LEDR.cs:5252, :5420-5424). */
const silverWt = (n: number, three: boolean): string =>
  n
    ? Number(n).toLocaleString('en-IN', {
        minimumFractionDigits: three ? 3 : 2,
        maximumFractionDigits: three ? 3 : 2,
      })
    : '';

export function AccountLedgerGrid({
  result,
  hideGold,
  onOpenAccount,
  onZoom,
  found = NO_SEARCH,
  onRow,
  silverWt3 = false,
}: {
  result: AccountLedgerResult;
  /** CO_SET_NEW.SILVER_THREE_DIGIT = Y (the summary's silver format). */
  silverWt3?: boolean;
  /** The search box typed in last: it narrows the rows, not the totals (G203). */
  found?: LedgerSearch;
  /** The cursor came to a summary row (DGV_RowEnter). */
  onRow: (row: SummaryRow) => void;
  /** A silver company's drill-downs keep the gold columns hidden until "Gold Col Show" is ticked. */
  hideGold: boolean;
  onOpenAccount: (acCode: string) => void;
  /** DGV_DoubleClick on a Detail / Voucher Summary row (RP_LEDR.cs:10624-11119). */
  onZoom: (row: DetailRow) => void;
}) {
  if (result.view === 'summary')
    return (
      <SummaryGrid
        result={result}
        onOpenAccount={onOpenAccount}
        found={found}
        onRow={onRow}
        silverWt3={silverWt3}
      />
    );
  if (result.view === 'ageing') return <AgeingGrid result={result} />;
  return <DetailGrid result={result} hideGold={hideGold} onZoom={onZoom} />;
}

function SummaryGrid({
  result,
  onOpenAccount,
  found,
  onRow,
  silverWt3,
}: {
  result: AccountLedgerResult;
  onOpenAccount: (acCode: string) => void;
  found: LedgerSearch;
  onRow: (row: SummaryRow) => void;
  silverWt3: boolean;
}) {
  const all = result.rows as SummaryRow[];
  const rows = narrowSummary(all, found);
  const tot = result.totals;
  return (
    <table className="grid" data-testid="ledger-summary-grid">
      <thead>
        <tr>
          {/* The summary captions (RP_LEDR.cs:5717-5770): SrNo, Party Name, Mobile, DrAmt ... CrSilver (U145). */}
          <th>SrNo</th>
          <th>Party Name</th>
          <th>Mobile</th>
          <th className="num">DrAmt</th>
          <th className="num">CrAmt</th>
          <th className="num">DrGold</th>
          <th className="num">CrGold</th>
          <th className="num">DrSilver</th>
          <th className="num">CrSilver</th>
        </tr>
      </thead>
      <tbody>
        <WindowedRows
          rows={rows}
          row={(r) => (
            <tr
              key={r.acCode}
              data-account={r.acCode}
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onFocus={() => onRow(r)}
              onDoubleClick={() => onOpenAccount(r.acCode)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onOpenAccount(r.acCode);
              }}
            >
              <td>{r.srNo}</td>
              <td>{r.acName ?? r.acCode}</td>
              <td>{r.mobile ?? ''}</td>
              <td className="num">{money(r.drAmt)}</td>
              <td className="num">{money(r.crAmt)}</td>
              <td className="num">{wt(r.drGold)}</td>
              <td className="num">{wt(r.crGold)}</td>
              <td className="num">{silverWt(r.drSilver, silverWt3)}</td>
              <td className="num">{silverWt(r.crSilver, silverWt3)}</td>
            </tr>
          )}
        />
        {rows.length === 0 && (
          <tr>
            <td colSpan={9} className="muted">
              No accounts for the selected filters.
            </td>
          </tr>
        )}
      </tbody>
      {all.length > 0 && (
        <tfoot>
          <tr className="totals">
            <td colSpan={3}>Total</td>
            <td className="num">{money(t('drAmt', tot))}</td>
            <td className="num">{money(t('crAmt', tot))}</td>
            <td className="num">{wt(t('drGold', tot))}</td>
            <td className="num">{wt(t('crGold', tot))}</td>
            <td className="num">{silverWt(t('drSilver', tot), silverWt3)}</td>
            <td className="num">{silverWt(t('crSilver', tot), silverWt3)}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}

function DetailGrid({
  result,
  hideGold,
  onZoom,
}: {
  result: AccountLedgerResult;
  hideGold: boolean;
  onZoom: (row: DetailRow) => void;
}) {
  const rows = result.rows as DetailRow[];
  const tot = result.totals;
  const gold = !hideGold;
  // DGV_VCH_FILL adds "Party Name" and hides it (RP_LEDR.cs:7759-7760); Ledger Detail shows it (:6932).
  const showParty = result.view !== 'voucher-summary';
  // The Bill (Ledger Detail) / BillNo (Voucher Summary) column shows when CO_SET.LEDR_BILL_COL is Y (RP_LEDR.cs:6916-6925,
  // :7743-7752; G118).
  const showBill = result.billColumn === true;
  const leading = 4 + (showBill ? 1 : 0) + (showParty ? 1 : 0);
  // The columns of DGV_DETL / DGV_VCH (RP_LEDR.cs:6934-7000, :7741-7830): after each Bal column its Cr/Dr label.
  return (
    <table className="grid" data-testid="ledger-detail-grid">
      <thead>
        <tr>
          <th>Sr</th>
          <th>Book</th>
          <th>VchNo</th>
          <th>Date</th>
          {showBill && <th>{result.view === 'voucher-summary' ? 'BillNo' : 'Bill'}</th>}
          {showParty && <th>Party Name</th>}
          <th className="num">Cr Amt</th>
          <th className="num">Dr Amt</th>
          <th className="num">Bal Amt</th>
          <th>CrDr</th>
          {gold && (
            <>
              <th className="num">Cr Gold</th>
              <th className="num">Dr Gold</th>
              <th className="num">Bal Gold</th>
              <th>CrDr</th>
            </>
          )}
          <th className="num">Cr Silver</th>
          <th className="num">Dr Silver</th>
          <th className="num">Bal Silver</th>
          <th>CrDr</th>
          <th>Remark</th>
        </tr>
      </thead>
      <tbody>
        <WindowedRows
          rows={rows}
          row={(r) => (
            <tr
              key={r.srNo}
              // The Op Balance row opens no voucher (it has no book or number); the other rows open theirs on a double
              // click (RP_LEDR.cs:10624, :11120) or, as a web addition for the keyboard, Enter.
              tabIndex={r.isOpening ? undefined : 0}
              data-opening={r.isOpening ? 'true' : undefined}
              onDoubleClick={() => onZoom(r)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onZoom(r);
                }
              }}
            >
              <td>{r.srNo}</td>
              <td>{r.bookName ?? r.book ?? ''}</td>
              <td>{r.vchNo ?? ''}</td>
              <td>{r.date ? formatDesktopDate(r.date) : ''}</td>
              {showBill && <td>{r.billNo ?? ''}</td>}
              {showParty && <td>{r.party ?? ''}</td>}
              <td className="num">{money(r.crAmt)}</td>
              <td className="num">{money(r.drAmt)}</td>
              <td className="num">{money(r.balAmt)}</td>
              <td>{r.amtSide}</td>
              {gold && (
                <>
                  <td className="num">{wt(r.crGold)}</td>
                  <td className="num">{wt(r.drGold)}</td>
                  <td className="num">{wt(r.balGold)}</td>
                  <td>{r.goldSide}</td>
                </>
              )}
              <td className="num">{wt(r.crSilver)}</td>
              <td className="num">{wt(r.drSilver)}</td>
              <td className="num">{wt(r.balSilver)}</td>
              <td>{r.silverSide}</td>
              <td>{r.remark ?? ''}</td>
            </tr>
          )}
        />
        {rows.length === 0 && (
          <tr>
            <td colSpan={leading + (gold ? 13 : 9)} className="muted">
              No ledger entries for the selected filters.
            </td>
          </tr>
        )}
      </tbody>
      {rows.length > 0 && (
        <tfoot>
          <tr className="totals">
            <td colSpan={leading}>Total</td>
            <td className="num">{money(t('crAmt', tot))}</td>
            <td className="num">{money(t('drAmt', tot))}</td>
            <td className="num">{money(t('balAmt', tot))}</td>
            <td>{String(tot.amtSide ?? '')}</td>
            {gold && (
              <>
                <td className="num">{wt(t('crGold', tot))}</td>
                <td className="num">{wt(t('drGold', tot))}</td>
                <td className="num">{wt(t('balGold', tot))}</td>
                <td>{String(tot.goldSide ?? '')}</td>
              </>
            )}
            <td className="num">{wt(t('crSilver', tot))}</td>
            <td className="num">{wt(t('drSilver', tot))}</td>
            <td className="num">{wt(t('balSilver', tot))}</td>
            <td>{String(tot.silverSide ?? '')}</td>
            <td />
          </tr>
        </tfoot>
      )}
    </table>
  );
}

function AgeingGrid({ result }: { result: AccountLedgerResult }) {
  const rows = result.rows as AgeingRow[];
  const tot = result.totals;
  return (
    <table className="grid">
      <thead>
        <tr>
          <th>Party Name</th>
          <th className="num">0-15</th>
          <th className="num">16-30</th>
          <th className="num">31-45</th>
          <th className="num">46-60</th>
          <th className="num">61-90</th>
          <th className="num">91-120</th>
          <th className="num">121-150</th>
          <th className="num">151+</th>
          <th className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.acCode}>
            <td>{r.acName ?? r.acCode}</td>
            <td className="num">{money(r.amt15)}</td>
            <td className="num">{money(r.amt30)}</td>
            <td className="num">{money(r.amt45)}</td>
            <td className="num">{money(r.amt60)}</td>
            <td className="num">{money(r.amt90)}</td>
            <td className="num">{money(r.amt120)}</td>
            <td className="num">{money(r.amt150)}</td>
            <td className="num">{money(r.amt151)}</td>
            <td className="num">{money(r.amt)}</td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan={10} className="muted">
              No outstanding debit balances as of the selected date.
            </td>
          </tr>
        )}
      </tbody>
      {rows.length > 0 && (
        <tfoot>
          <tr className="totals">
            <td>Total</td>
            <td className="num">{money(t('amt15', tot))}</td>
            <td className="num">{money(t('amt30', tot))}</td>
            <td className="num">{money(t('amt45', tot))}</td>
            <td className="num">{money(t('amt60', tot))}</td>
            <td className="num">{money(t('amt90', tot))}</td>
            <td className="num">{money(t('amt120', tot))}</td>
            <td className="num">{money(t('amt150', tot))}</td>
            <td className="num">{money(t('amt151', tot))}</td>
            <td className="num">{money(t('amt', tot))}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}
