'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyEvent } from 'react';
import { useEditionCode } from '../../../../components/BusinessScope';
import { LookupPicker } from '../../../../components/LookupPicker';
import { useAccountLedger, type FinePrintKind } from './useAccountLedger';
import { AccountLedgerGrid } from './AccountLedgerGrid';
import type { AccountLedgerView, DetailRow } from './types';

/**
 * Account Ledger report — the desktop RP_LEDR screen (Lite "Ledger Report" menu). A dedicated static route
 * so it takes precedence over the generic `[report]` page, which cannot grow and cannot express RP_LEDR's
 * account summary, voucher/detail drill-down and debit ageing.
 *
 * Opens like the desktop (RP_LEDR.cs:4595-4596): From = the year's opening date, To = today. The account selectors
 * (Type, Ac Group, Khata, Ref by, City, Area, State, Opning Balance, With Zero Balance) narrow the account summary
 * (AcSumm, :6403-6436); "Vch Summ" picks the drill-down a double click opens (:6724-6736).
 *
 * Keyboard (desktop parity, RP_LEDR.cs:5998-6095): Enter moves through the selectors and runs; F1 opens
 * the account lookup (owned by LookupPicker); Esc leaves a drill-down back to the summary, or the screen.
 * The only `button.primary` is Run (the surface crawl presses it); Print/Excel/CSV are ghost buttons that
 * act only after a successful run.
 */
const VIEWS: Array<{ value: AccountLedgerView; label: string }> = [
  { value: 'summary', label: 'Account Summary' },
  { value: 'detail', label: 'Ledger Detail' },
  { value: 'voucher-summary', label: 'Voucher Summary' },
  { value: 'ageing', label: 'Debit Ageing' },
];

/** cboAcType items (RP_LEDR.cs:4565-4571): blank, then the account types A to E. */
const AC_TYPES = ['', 'A', 'B', 'C', 'D', 'E'];

/**
 * Lite and Basic hide the ageing view: the desktop hides Time Wise for MsSoftType L and B
 * (RP_LEDR.cs:4587, RP_LEDR.cs:4589 {{((Control)BtnTimeWise).Visible = false;}}). A stack without an edition gate is
 * the Lite default (D33).
 */
function ageingOffered(edition: string | null): boolean {
  const code = String(edition ?? '').toUpperCase();
  return code !== '' && code !== 'L' && code !== 'B';
}

/** The drill-down print buttons, visible only inside the detail drill-down (Esc hides them, RP_LEDR.cs:6024). */
const FINE_PRINTS: Array<{ kind: FinePrintKind; label: string; key: string }> = [
  // RP_LEDR.cs:2439 {{BtnGold.Text = "&Gold";}}
  { kind: 'gold-fine', label: 'Gold', key: 'KeyG' },
  // RP_LEDR.cs:2453 {{BtnSilver.Text = "&Silver";}}
  { kind: 'silver-fine', label: 'Silver', key: 'KeyS' },
  // RP_LEDR.cs:2425 {{BtnDelete.Text = "&JmaUdr";}}
  { kind: 'jama-udhar', label: 'JmaUdr', key: 'KeyJ' },
  // RP_LEDR.cs:2467 {{BtnJmaUdhar.Text = "&In Out";}}, relabelled "Ac Sale" for a Wh Sales company (:4593)
  { kind: 'in-out', label: 'In Out', key: 'KeyI' },
  // RP_LEDR.cs:2481 {{btnPurcRpt.Text = "&Ac Purc";}}
  { kind: 'ac-purc', label: 'Ac Purc', key: 'KeyA' },
];

const money = (n: number): string =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wt = (n: number): string =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** A balance as the grid reads it: the size with its Cr/Dr label, never a minus sign (RP_LEDR.cs:7038-7042). */
const side = (n: number): string => (n > 0 ? ' Cr' : n < 0 ? ' Dr' : '');
const balanceAmt = (n: number): string => `${money(Math.abs(n))}${side(n)}`;
const balanceWt = (n: number): string => `${wt(Math.abs(n))}${side(n)}`;

const tight = { marginBottom: 4 } as const;

export default function AccountLedgerPage() {
  const router = useRouter();
  const l = useAccountLedger();
  const { filters, setFilters, result, error, busy, message, defaults } = l;
  const needsAccount = filters.view === 'detail' || filters.view === 'voucher-summary';
  const views = ageingOffered(useEditionCode()) ? VIEWS : VIEWS.filter((v) => v.value !== 'ageing');
  // The print buttons show in both drill-downs: Back (voucher grid) and Back1 (detail), RP_LEDR.cs:10405-10430.
  const drilled =
    (result?.view === 'detail' || result?.view === 'voucher-summary') && !!result.account;
  const inDrill = result?.view === 'detail' || result?.view === 'voucher-summary';
  // A silver company shows its gold columns only when "Gold Col Show" is ticked (RP_LEDR.cs:4555-4558, :7005-7022).
  const silverCompany = defaults?.metalType === 'S';
  const hideGold = silverCompany && !filters.goldCol;

  // The Search box (tSearch, RP_LEDR.cs:5682-5778) holds the cursor whenever the summary has just been shown: on
  // open (:4597 CurActCtrl = tSearch), after Cancel and after Esc from a drill-down (G203).
  const [search, setSearch] = useState('');
  const [anySearch, setAnySearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearch = useRef(true);
  useEffect(() => {
    if (focusSearch.current && result?.view === 'summary') {
      focusSearch.current = false;
      searchRef.current?.focus();
    }
  }, [result]);
  /** :6076-6093: Up and Down move from a search box into the grid. Enter does nothing there (no KeyDown on tSearch). */
  const onSearchKey = (e: ReactKeyEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const row = document.querySelector<HTMLElement>(
      '[data-testid="ledger-summary-grid"] tbody tr[data-account]',
    );
    if (row) {
      e.preventDefault();
      row.focus();
    }
  };

  // Esc (desktop RP_LEDR.cs:5998-6095): from a drill-down return to the account summary; from the summary
  // leave the screen. A document listener so it works regardless of which control holds focus, matching the
  // desktop form-level key handler. A ref keeps the latest result/run without re-binding the listener.
  const escState = useRef({ result, run: l.run, back: router.back, finePrint: l.finePrint });
  escState.current = { result, run: l.run, back: router.back, finePrint: l.finePrint };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Alt+G / Alt+S / Alt+J: the desktop caption hot keys of the drill-down prints.
      if (e.altKey && !e.ctrlKey && !e.metaKey && escState.current.result?.view === 'detail') {
        const hit = FINE_PRINTS.find((f) => f.key === e.code);
        if (hit) {
          e.preventDefault();
          void escState.current.finePrint(hit.kind);
          return;
        }
      }
      // F1 puts the cursor in Search (:6003-6010) when it is not in a field that owns F1 (the account lookup).
      if (e.key === 'F1' && !e.defaultPrevented) {
        const el = document.activeElement;
        if (
          !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) &&
          searchRef.current
        ) {
          e.preventDefault();
          searchRef.current.focus();
        }
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // A lookup/dialog open marks itself; let it handle its own Esc first.
      if (document.querySelector('[data-lookup-open]')) return;
      const { result: r, run, back } = escState.current;
      if (r && (r.view === 'detail' || r.view === 'voucher-summary')) {
        e.preventDefault();
        focusSearch.current = true;
        void run({ view: 'summary', acCode: '' });
      } else {
        back();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /** DGV_DoubleClick (RP_LEDR.cs:10624-11119): the voucher of the row opens in its own screen. */
  const zoom = async (row: DetailRow) => {
    const address = await l.zoomAddress(row);
    if (address) router.push(address);
  };

  /** Enter in a text selector re-runs the summary, like the desktop's selector key handlers (:8139-8226, :9277, :9509). */
  const runOnEnter = (e: ReactKeyEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void l.run();
    }
  };

  const textSelector = (
    label: string,
    id: string,
    value: string,
    onChange: (v: string) => void,
    width: number,
    list?: string[],
  ) => (
    <div className="field" style={{ ...tight, minWidth: width, flex: '0 0 auto' }}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        list={list ? `${id}-list` : undefined}
        onChange={(e) => onChange(e.target.value.toUpperCase().replace(/'/g, ''))}
        onKeyDown={runOnEnter}
        style={{ width }}
      />
      {list && (
        <datalist id={`${id}-list`}>
          {list.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      )}
    </div>
  );

  const check = (label: string, checked: boolean, onChange: (v: boolean) => void, id: string) => (
    <div className="field" style={{ ...tight, alignSelf: 'end', flex: '0 0 auto', minWidth: 0 }}>
      <label htmlFor={id} style={{ textTransform: 'none', fontSize: 12, color: 'inherit' }}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />{' '}
        {label}
      </label>
    </div>
  );

  return (
    <div>
      <h1>Ledger Report</h1>
      <div className="panel" style={{ padding: 12, marginBottom: 8 }}>
        {filters.view === 'summary' && (
          <div className="row" style={{ gap: 8 }}>
            <div className="field" style={{ ...tight, flex: '0 0 auto' }}>
              <label htmlFor="al-search">Search</label>
              <input
                id="al-search"
                ref={searchRef}
                type="text"
                autoComplete="off"
                placeholder="Search Record"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={onSearchKey}
                style={{ width: 200 }}
              />
            </div>
            <div className="field" style={{ ...tight, flex: '0 0 auto' }}>
              <label htmlFor="al-any">Ac Or Mobile</label>
              <input
                id="al-any"
                type="text"
                autoComplete="off"
                placeholder="Ac Or Mobile Search"
                value={anySearch}
                onChange={(e) => setAnySearch(e.target.value)}
                onKeyDown={onSearchKey}
                style={{ width: 200 }}
              />
            </div>
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          <div className="field" style={tight}>
            <label htmlFor="al-view">Report</label>
            <select
              id="al-view"
              value={filters.view}
              onChange={(e) => setFilters({ view: e.target.value as AccountLedgerView })}
            >
              {views.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ ...tight, flex: 2 }}>
            <label>Account{needsAccount ? ' *' : ''}</label>
            {/* B141: tAcCode_KeyDown looks `AC_CODE = <typed>` up and opens the party help when it finds none, blank
                included (RP_LEDR.cs:8069-8104). */}
            <LookupPicker
              entity="accounts"
              value={filters.acCode}
              ariaLabel="Account"
              resolveTypedCode
              required
              onChange={(v) => setFilters({ acCode: v })}
              onPick={(r) => setFilters({ acCode: String(r.code) })}
            />
          </div>
          <div className="field" style={tight}>
            <label htmlFor="al-from">From</label>
            <input
              id="al-from"
              type="date"
              value={filters.fromDate}
              onChange={(e) => setFilters({ fromDate: e.target.value })}
            />
          </div>
          <div className="field" style={tight}>
            <label htmlFor="al-to">To</label>
            <input
              id="al-to"
              type="date"
              value={filters.toDate}
              onChange={(e) => setFilters({ toDate: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void l.run();
              }}
            />
          </div>
          {filters.view === 'ageing' && (
            <div className="field" style={tight}>
              <label htmlFor="al-fine">Fine</label>
              <select
                id="al-fine"
                value={filters.fineType}
                onChange={(e) => setFilters({ fineType: e.target.value as 'G' | 'S' })}
              >
                <option value="G">Gold</option>
                <option value="S">Silver</option>
              </select>
            </div>
          )}
          <div className="field" style={{ ...tight, alignSelf: 'end', flex: '0 0 auto' }}>
            <button
              type="button"
              className="primary"
              onClick={() => void l.run()}
              disabled={busy || l.defaultsState !== 'ready'}
            >
              {busy ? 'Running…' : 'Run'}
            </button>
          </div>
          <div className="field" style={{ ...tight, alignSelf: 'end', flex: '0 0 auto' }}>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                // CLEAR_DATA (RP_LEDR.cs:4601-4650): the search is cleared and the cursor goes back to it.
                setSearch('');
                setAnySearch('');
                focusSearch.current = true;
                l.cancel();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
        {filters.view === 'summary' && (
          <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
            <div className="field" style={{ ...tight, flex: '0 0 auto' }}>
              <label htmlFor="al-type">Type</label>
              <select
                id="al-type"
                value={filters.accountType}
                onChange={(e) => setFilters({ accountType: e.target.value })}
                onKeyDown={runOnEnter}
              >
                {AC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            {/* The desktop's selector order (U145): Type, City, Area, State, Ac Group, Khata, Ref by. */}
            {textSelector(
              'City',
              'al-city',
              filters.city,
              (v) => setFilters({ city: v }),
              110,
              defaults?.cities,
            )}
            {textSelector(
              'Area',
              'al-area',
              filters.area,
              (v) => setFilters({ area: v }),
              110,
              defaults?.areas,
            )}
            {textSelector(
              'State',
              'al-state',
              filters.state,
              (v) => setFilters({ state: v }),
              90,
              defaults?.states,
            )}
            <div className="field" style={{ ...tight, flex: '0 0 auto', width: 150 }}>
              <label>Ac Group</label>
              <LookupPicker
                entity="ac-groups"
                ariaLabel="Ac Group"
                value={filters.accountGroup}
                onChange={(v) => setFilters({ accountGroup: v })}
                onPick={(r) => setFilters({ accountGroup: String(r.code) })}
                advanceOnPick={false}
              />
            </div>
            {textSelector(
              'Khata',
              'al-khata',
              filters.khataNo,
              (v) => setFilters({ khataNo: v }),
              70,
            )}
            <div className="field" style={{ ...tight, flex: '0 0 auto', width: 150 }}>
              <label>Ref by</label>
              <LookupPicker
                entity="accounts"
                ariaLabel="Ref by"
                value={filters.refAccount}
                onChange={(v) => setFilters({ refAccount: v })}
                onPick={(r) => setFilters({ refAccount: String(r.code) })}
                advanceOnPick={false}
              />
            </div>
          </div>
        )}
        <div className="row" style={{ gap: 14 }}>
          {filters.view === 'summary' &&
            check(
              'With Zero Balance',
              filters.withZero,
              // chkZero_CheckedChanged / chkOpBal_CheckedChanged call AcSumm() (RP_LEDR.cs:8184-8187, :9460-9463).
              (v) => void l.run({ withZero: v }),
              'al-zero',
            )}
          {filters.view === 'summary' &&
            check(
              'Opning Balance',
              filters.openingOnly,
              (v) => void l.run({ openingOnly: v }),
              'al-opening',
            )}
          {filters.view !== 'ageing' &&
            check(
              'Vch Summ',
              filters.vchSummary,
              (v) => setFilters({ vchSummary: v }),
              'al-vchsumm',
            )}
          {silverCompany &&
            filters.view !== 'ageing' &&
            check(
              'Gold Col Show',
              filters.goldCol,
              (v) => setFilters({ goldCol: v }),
              'al-goldcol',
            )}
        </div>
        {result && (
          <div className="row" style={{ marginTop: 4, gap: 8 }}>
            <button type="button" className="ghost" onClick={l.print} disabled={!l.ranQuery}>
              Print
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => void l.pdf()}
              disabled={!l.ranQuery}
            >
              Download PDF
            </button>
            <button type="button" className="ghost" onClick={l.excel} disabled={!l.ranQuery}>
              Excel
            </button>
            <button type="button" className="ghost" onClick={l.csv} disabled={!l.ranQuery}>
              CSV
            </button>
            {drilled &&
              FINE_PRINTS.map((f) => (
                <button
                  key={f.kind}
                  type="button"
                  className="ghost"
                  aria-keyshortcuts={`Alt+${f.label[0]}`}
                  data-testid={`ledger-print-${f.kind}`}
                  onClick={() => void l.finePrint(f.kind)}
                >
                  {f.kind === 'in-out' && defaults?.workType === 'W' ? 'Ac Sale' : f.label}
                </button>
              ))}
          </div>
        )}
      </div>

      {l.defaultsState === 'failed' && (
        <div className="msg err" role="alert" data-testid="ledger-defaults-error">
          The report defaults could not be loaded, so Run is off until they are.{' '}
          <button type="button" className="ghost" onClick={l.retryDefaults}>
            Retry
          </button>
        </div>
      )}
      {error && (
        <div className="msg err" role="alert" data-testid="ledger-error">
          {error}
        </div>
      )}
      {!error && message && (
        <div className="msg" role="status">
          {message}
        </div>
      )}

      {result && result.account && (
        <div className="panel" style={{ padding: 10, marginBottom: 8 }}>
          {/* The drill-down header (RP_LEDR.cs:6660-6690): the name, "Ref By : " AC_REF_NAME, AC_ADD1 - AC_CITY, mobile. */}
          <div className="row" style={{ gap: 16 }} data-testid="ledger-drill-header">
            <strong>{result.account.acName ?? result.account.acCode}</strong>
            <span data-testid="ledger-drill-refby">Ref By : {result.account.refBy ?? ''}</span>
            <span data-testid="ledger-drill-address">
              {`${result.account.address ?? ''} - ${result.account.city ?? ''}`}
            </span>
            <span data-testid="ledger-drill-mobile">{result.account.mobile ?? ''}</span>
          </div>
          <div className="tiles" style={{ marginTop: 6, gap: 8 }}>
            <div className="tile" style={{ padding: 8 }} data-testid="tile-opening">
              <div className="muted">Opening Amt</div>
              <div className="big kpi">{balanceAmt(result.opening.amount)}</div>
            </div>
            <div className="tile" style={{ padding: 8 }} data-testid="tile-closing">
              <div className="muted">Closing Amt</div>
              <div className="big kpi">{balanceAmt(result.closing.amount)}</div>
            </div>
            <div className="tile" style={{ padding: 8 }} data-testid="tile-gold">
              <div className="muted">Closing Gold</div>
              <div className="big kpi">{balanceWt(result.closing.goldFine)}</div>
            </div>
            <div className="tile" style={{ padding: 8 }} data-testid="tile-silver">
              <div className="muted">Closing Silver</div>
              <div className="big kpi">{balanceWt(result.closing.silverFine)}</div>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="panel" style={{ overflow: 'auto', padding: 10 }}>
          <AccountLedgerGrid
            result={result}
            search={search}
            anySearch={anySearch}
            hideGold={inDrill && hideGold}
            silverWt3={defaults?.silverWt3 === true}
            onOpenAccount={(ac) => void l.openVoucherDetail(ac)}
            onZoom={(row) => void zoom(row)}
          />
        </div>
      )}
    </div>
  );
}
