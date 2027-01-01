'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyEvent } from 'react';
import { useBusinessScope, useEditionCode } from '../../../../components/BusinessScope';
import {
  DesktopDateInput,
  type DesktopDateInputHandle,
} from '../../../../components/DesktopDateInput';
import { LookupPicker } from '../../../../components/LookupPicker';
import { useAccountLedger, type FinePrintKind } from './useAccountLedger';
import { AccountLedgerGrid } from './AccountLedgerGrid';
import { narrowSummary, type LedgerSearch } from './ledgerSearch';
import { keepLedger, ledgerReturn } from './ledgerReturn';
import type { AccountLedgerView, DetailRow, SummaryRow } from './types';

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
  const { coYear } = useBusinessScope();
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
  // Each box keeps its own text; the one typed in last decides the rows (ledgerSearch.ts).
  const [typed, setTyped] = useState<Record<LedgerSearch['searchIn'], string>>(
    () => ledgerReturn()?.typed ?? { name: '', any: '' },
  );
  const type = (searchIn: LedgerSearch['searchIn'], search: string) => {
    setTyped((t) => ({ ...t, [searchIn]: search }));
    l.setFound({ searchIn, search });
    setCursor(null);
  };
  /** DGV_RowEnter (RP_LEDR.cs:9322-9430): the account under the cursor, the first of the list until it moves. */
  const [cursor, setCursor] = useState<SummaryRow | null>(null);
  useEffect(() => setCursor(null), [result]);
  const underCursor =
    result?.view === 'summary'
      ? (cursor ?? narrowSummary(result.rows as SummaryRow[], l.found)[0] ?? null)
      : null;
  const from = useRef<DesktopDateInputHandle>(null);
  const to = useRef<DesktopDateInputHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearch = useRef(true);
  useEffect(() => {
    if (focusSearch.current && result?.view === 'summary') {
      focusSearch.current = false;
      searchRef.current?.focus();
    }
    // Report Total Show = Y: the list stands on its last line (RP_LEDR.cs:5039, :7255-7260, :8052-8057).
    if (defaults?.lastLine && result && result.view !== 'ageing')
      [...document.querySelectorAll('[data-testid^="ledger-"][data-testid$="-grid"] tbody tr')]
        .at(-1)
        ?.scrollIntoView({ block: 'nearest' });
  }, [result, defaults?.lastLine]);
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
  const latest = {
    result,
    run: l.run,
    back: router.back,
    finePrint: l.finePrint,
    main: l.mainPrint,
  };
  const escState = useRef(latest);
  escState.current = latest;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Alt+G / Alt+S / Alt+J and Alt+M: the desktop caption hot keys, in both drill-downs (RP_LEDR.cs:2425-2481).
      const view = escState.current.result?.view;
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (view === 'detail' || view === 'voucher-summary')
      ) {
        const hit = FINE_PRINTS.find((f) => f.key === e.code);
        if (hit || e.code === 'KeyM') {
          e.preventDefault();
          if (hit) void escState.current.finePrint(hit.kind);
          else void escState.current.main();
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
      if (document.querySelector('[data-lookup-open], [role="alertdialog"]')) return;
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
    if (!address) return;
    keepLedger({ filters, found: l.found, typed });
    router.push(address);
  };

  /** Enter in a text selector re-runs the summary, like the desktop's selector key handlers (:8139-8226, :9277, :9509). */
  const runOnEnter = (e: ReactKeyEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void l.run();
    }
  };

  /** The codes last taken from the masters by the Ac Group, Khata and Ref by boxes. */
  const known = useRef<Partial<Record<'accountGroup' | 'khataNo' | 'refAccount', string>>>({});
  /**
   * Enter in an emptied Ac Group, Khata or Ref by box, or on a code already taken, runs the list (tAcGrCode_KeyDown,
   * RP_LEDR.cs:8139-8181; tRefAc_KeyDown, :9509-9543). Any other code is looked up by the box first.
   */
  const enterRuns = (key: 'accountGroup' | 'khataNo' | 'refAccount') => ({
    onKeyDownCapture: (e: ReactKeyEvent<HTMLElement>) => {
      if (e.key !== 'Enter' || document.querySelector('[role="dialog"]')) return;
      const value = filters[key].trim();
      if (value && value !== known.current[key]) return;
      e.preventDefault();
      e.stopPropagation();
      void l.run();
    },
  });
  const takeCode = (key: 'accountGroup' | 'khataNo' | 'refAccount', code: unknown, run = true) => {
    known.current[key] = String(code);
    if (run) void l.run({ [key]: String(code) });
    else setFilters({ [key]: String(code) });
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

  /** City and Area: a value of the list picked runs the summary (cboCity_DropDownClosed, RP_LEDR.cs:10614-10622). */
  const combo = (key: 'city' | 'area', value: string, list: string[] = []) =>
    value === '' || list.some((v) => v.toUpperCase() === value)
      ? void l.run({ [key]: value })
      : setFilters({ [key]: value });

  /**
   * Run: both dates are completed and checked first. With an account chosen on the Account Summary it opens that
   * account, as a double click on its row does (RP_LEDR.cs:6724-6736), for the dates on the screen.
   */
  const runDates = () => {
    const fromDate = from.current?.commit();
    const toDate = fromDate && to.current?.commit();
    if (!fromDate || !toDate) return;
    const opens = filters.view === 'summary' && filters.acCode.trim();
    void l.run({
      fromDate,
      toDate,
      ...(opens && { view: filters.vchSummary ? 'voucher-summary' : 'detail' }),
    });
  };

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
    <div className="desk-form desk-report">
      <h1>Ledger Report</h1>
      <div className="panel ledger-filters">
        {filters.view === 'summary' && (
          <div className="ledger-search">
            <div className="field" style={{ ...tight, flex: '0 0 auto' }}>
              <label htmlFor="al-search">Search</label>
              <input
                id="al-search"
                ref={searchRef}
                type="text"
                autoComplete="off"
                placeholder="Search Record"
                value={typed.name}
                onChange={(e) => type('name', e.target.value)}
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
                value={typed.any}
                onChange={(e) => type('any', e.target.value)}
                onKeyDown={onSearchKey}
                style={{ width: 200 }}
              />
            </div>
            {/* lblAdd1 = address - city, lblMobile = mobile  KhataNo - khata (RP_LEDR.cs:9379-9425). */}
            <div className="ledger-cursor" data-testid="ledger-cursor">
              {underCursor && (
                <>
                  <span>{`${underCursor.address ?? ''} - ${underCursor.city ?? ''}`}</span>
                  {'  '}
                  <span>
                    {`${underCursor.mobile ?? ''}${
                      underCursor.khataNo ? `  KhataNo - ${underCursor.khataNo}` : ''
                    }`}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          <div className="field" style={tight}>
            <label htmlFor="al-view">Report</label>
            <select
              id="al-view"
              value={filters.view}
              onChange={(e) => {
                const view = e.target.value as AccountLedgerView;
                // Back to the list of all accounts: Run opens an account only when one is chosen after this.
                setFilters(view === 'summary' ? { view, acCode: '' } : { view });
              }}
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
          {/* mFromDt_KeyDown and mToDt_KeyDown (RP_LEDR.cs:9465-9493): Enter completes a short date; From goes to To, To
              runs. */}
          <div className="field" style={tight}>
            <DesktopDateInput
              id="al-from"
              label="From"
              ref={from}
              value={filters.fromDate}
              coYear={coYear}
              onChange={(iso) => setFilters({ fromDate: iso })}
              onAdvance={() => to.current?.focus()}
            />
          </div>
          <div className="field" style={tight}>
            <DesktopDateInput
              id="al-to"
              label="To"
              ref={to}
              value={filters.toDate}
              coYear={coYear}
              onChange={(iso) => setFilters({ toDate: iso })}
              onAdvance={runDates}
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
              onClick={runDates}
              disabled={l.defaultsState !== 'ready'}
            >
              {busy ? 'Running…' : 'Run'}
            </button>
          </div>
        </div>
        {filters.view === 'summary' && (
          <div className="row ledger-selectors">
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
              (v) => combo('city', v, defaults?.cities),
              110,
              defaults?.cities,
            )}
            {textSelector(
              'Area',
              'al-area',
              filters.area,
              (v) => combo('area', v, defaults?.areas),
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
            <div
              className="field"
              style={{ ...tight, flex: '0 0 auto', width: 150 }}
              {...enterRuns('accountGroup')}
            >
              <label>Ac Group</label>
              <LookupPicker
                entity="ac-groups"
                ariaLabel="Ac Group"
                value={filters.accountGroup}
                onChange={(v) => setFilters({ accountGroup: v })}
                onPick={(r) => takeCode('accountGroup', r.code)}
                advanceOnPick={false}
              />
            </div>
            <div
              className="field"
              style={{ ...tight, flex: '0 0 auto', width: 90 }}
              {...enterRuns('khataNo')}
            >
              <label htmlFor="al-khata">Khata</label>
              <LookupPicker
                id="al-khata"
                entity="ledger-khata"
                ariaLabel="Khata"
                value={filters.khataNo}
                onChange={(v) => setFilters({ khataNo: v })}
                onPick={(r) => takeCode('khataNo', r.code)}
                advanceOnPick={false}
              />
            </div>
            <div
              className="field"
              style={{ ...tight, flex: '0 0 auto', width: 150 }}
              {...enterRuns('refAccount')}
            >
              <label>Ref by</label>
              {/* The help only fills this box; the next Enter runs (tRefAc_KeyDown, RP_LEDR.cs:9533-9543). */}
              <LookupPicker
                entity="ledger-refs"
                ariaLabel="Ref by"
                value={filters.refAccount}
                onChange={(v) => setFilters({ refAccount: v })}
                onPick={(r) => takeCode('refAccount', r.code)}
                onHelpPick={(r) => takeCode('refAccount', r.code, false)}
                advanceOnPick={false}
              />
            </div>
          </div>
        )}
        <div className="row ledger-checks">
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
        <div className="toolbar voucher-actions">
          {result && (
            <>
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
              {drilled && (
                <>
                  {/* BtnCancel reads "&Main" in a drill-down (RP_LEDR.cs:6644, :11648-11718). */}
                  <button
                    type="button"
                    className="ghost"
                    aria-keyshortcuts="Alt+M"
                    data-testid="ledger-main"
                    onClick={() => void l.mainPrint()}
                  >
                    Main
                  </button>
                  {/* BtnF1_Click (:9451-9458): the Party master on this account. */}
                  <button
                    type="button"
                    className="ghost"
                    data-testid="ledger-party"
                    title="Party master of this account"
                    onClick={() =>
                      router.push(
                        `/masters/party?code=${encodeURIComponent(result.account?.acCode ?? '')}`,
                      )
                    }
                  >
                    F1
                  </button>
                </>
              )}
            </>
          )}
          <button
            type="button"
            className="ghost"
            onClick={() => {
              // CLEAR_DATA (RP_LEDR.cs:4601-4650): the search is cleared and the cursor goes back to it.
              setTyped({ name: '', any: '' });
              focusSearch.current = true;
              l.cancel();
            }}
          >
            Cancel
          </button>
          <button type="button" className="ghost" onClick={() => router.back()}>
            Exit
          </button>
        </div>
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
            found={l.found}
            onRow={setCursor}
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
