'use client';
import { APP_NAME } from '@datacare/core';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { downloadPdf, get } from '../../../../lib/api';
import { openDocument } from '../../../../lib/openDocument';
import {
  MnemonicCaption,
  mnemonicProps,
  useReportMnemonics,
} from '../../../../components/MnemonicCaption';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { LookupField, focusControl, type HelpRow } from '../../../../components/ReportLookupField';
import { codeHelp } from '../../../../components/CodeHelp';
import { ReportQuestion } from '../../../../components/ReportQuestion';
import { ListField } from './ListField';
import { OrderReportGrid } from './OrderReportGrid';
import { type OrderReportMode } from './types';
// DC_Main.SetDate, shared with the Approval Rpt caption of the same RP_ALL form.
import { setDate } from '../approval-report/types';
import { orderQuery, useOrderReport } from './useOrderReport';

/**
 * The six PanelOrder buttons of the Lite build in TabIndex order, captions verbatim incl. the space after & (NextDm
 * RP_ALL.cs:5150-5318; `C7-order-open-desk.png`). U154: `&Bill Wise Adjust` is btnOrdWithBill → OrdAdjBillWise
 * (:5240, :9659-9723); the Jun-2026 extra button is not in the Lite build. Rows as the desktop lays them out: three,
 * two, one (Location y 24 / 79 / 132).
 */
const BUTTON_ROWS: ReadonlyArray<ReadonlyArray<{ mode: OrderReportMode; caption: string }>> = [
  [
    { mode: 'report', caption: '&Order Report' },
    { mode: 'advance', caption: '&Order Advance' },
    { mode: 'adjust', caption: '&Order Adjust' },
  ],
  [
    { mode: 'with-bill', caption: '&Bill Wise Adjust' },
    { mode: 'pending', caption: '&Making Panding' },
  ],
  [{ mode: 'summary', caption: '& Making Summ' }],
];

/** cboItemTyp items for every caption but Scheme Report (RP_ALL.cs:7097-7104); the combo is dead here (D8). */
const ITEM_TYPES = [
  '',
  'Gold',
  'Silver',
  'Diamond',
  'Real Stone',
  'Emitation',
  'Other',
  'Platinum',
];

/** The helps of the code boxes; Pr Code's is by code (RP_ALL.cs:7411). */
const HELPS = {
  locations: codeHelp('locations'),
  books: codeHelp('location-books', { spec: 'books', order: ['name'] }),
  products: codeHelp('products', { spec: 'report-products', order: ['code'] }),
  groups: codeHelp('groups'),
  accounts: codeHelp('accounts'),
  customers: codeHelp('order-customers'),
};

export default function OrderReportPage() {
  const router = useRouter();
  const { lcCode, coYear } = useBusinessScope();
  const report = useOrderReport(lcCode);
  const { filters, setFilters } = report;
  const [validationError, setValidationError] = useState('');
  const [prompt, setPrompt] = useState(false);
  // The last PDF saved of the shown report.
  const [saved, setSaved] = useState({ of: '', line: '' });
  const locations = useRef<Promise<HelpRow[]> | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const summaryButton = useRef<HTMLButtonElement | null>(null);

  const onEscape = useCallback(
    (event: ScreenKeyEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      if (prompt) return; // Yes / No is answered, not closed
      router.back();
    },
    [router, prompt],
  );
  const screenRef = useScreenEscape<HTMLFormElement>(onEscape);
  // U127: Alt + a caption's underlined letter clicks that button (RP_ALL.cs:5360 "&Order Report", :4290 "E&xit").
  useReportMnemonics(screenRef);

  const runMode = useCallback(
    async (mode: OrderReportMode, onlySummary = false) => {
      const built = orderQuery(mode, filters, onlySummary, lcCode);
      if (built.error) {
        setValidationError(built.error);
        return;
      }
      setValidationError('');
      if (mode !== 'summary') setPrompt(false);
      await report.run(mode, onlySummary);
    },
    [filters, lcCode, report],
  );

  /**
   * From/To Enter (mFromDt/mToDt_KeyDown, RP_ALL.cs:7442-7470): DC_Main.SetDate completes a short or blank mask from
   * today and the session year or refuses it with the desktop message, and the form tabs on only when it accepts.
   */
  const onDateKey =
    (field: 'fromDate' | 'toDate', next: string) => (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const input = event.currentTarget;
      const outcome = setDate(filters[field], { coYear, today: new Date() });
      setFilters({ [field]: outcome.text });
      if (!outcome.ok) {
        setValidationError(outcome.message ?? '');
        requestAnimationFrame(() => input.select());
        return;
      }
      setValidationError('');
      focusControl(next === 'lc Code' && lcCode !== '00' ? 'Book' : next);
    };

  const loadBooks = useCallback(
    (term: string) =>
      get<HelpRow[]>(`/lookup/location-books?q=${encodeURIComponent(term)}&limit=20`),
    [],
  );
  const loadProducts = useCallback(
    (term: string) => get<HelpRow[]>(`/lookup/products?q=${encodeURIComponent(term)}&limit=20`),
    [],
  );
  const loadGroups = useCallback(
    (term: string) => get<HelpRow[]>(`/lookup/groups?q=${encodeURIComponent(term)}&limit=20`),
    [],
  );
  const loadAccounts = useCallback(
    (term: string) => get<HelpRow[]>(`/lookup/accounts?q=${encodeURIComponent(term)}&limit=20`),
    [],
  );
  const loadLocations = useCallback(async () => {
    locations.current ??= get<Array<{ LC_CODE: string; LC_NAME: string | null }>>(
      '/context/locations',
    )
      .then((rows) => rows.map((row) => ({ code: row.LC_CODE, name: row.LC_NAME ?? '' })))
      .catch((error: unknown) => {
        locations.current = null;
        throw error;
      });
    return locations.current;
  }, []);
  // Cust Name help lists the names stored on the orders in every mode (RP_ALL.cs:9693, D9).
  const loadCustomers = useCallback(
    (term: string) =>
      get<HelpRow[]>(`/lookup/order-customers?q=${encodeURIComponent(term)}&limit=50`),
    [],
  );
  // The City and Area combos load the distinct AC_MAST values once, when the form opens (RP_ALL.cs:7019, :7053),
  // every value (U156: help=Y, no LIMIT).
  useEffect(() => {
    let live = true;
    const distinct = (rows: Array<{ code: unknown }>) =>
      [...new Set(rows.map((row) => String(row.code ?? '').trim()).filter(Boolean))].sort();
    get<Array<{ code: unknown }>>('/lookup/cities?help=Y')
      .then((rows) => live && setCities(distinct(rows)))
      .catch(() => undefined);
    get<Array<{ code: unknown }>>('/lookup/areas?help=Y')
      .then((rows) => live && setAreas(distinct(rows)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const error = validationError || report.error;
  const exportPathCsv = report.exportPath('csv');
  const exportPathXlsx = report.exportPath('xlsx');
  const exportPathPdf = report.exportPath('pdf');

  return (
    <div className="desk-form desk-report">
      <h1>Order Report</h1>
      <form
        ref={screenRef}
        aria-label="Order Report"
        onKeyDown={onEscape}
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="panel">
          <div className="report-form">
            <div className="field">
              <label htmlFor="or-from">From</label>
              <input
                id="or-from"
                aria-label="From"
                value={filters.fromDate}
                autoFocus
                onChange={(event) => setFilters({ fromDate: event.target.value })}
                onKeyDown={onDateKey('fromDate', 'To')}
              />
            </div>
            <div className="field">
              <label htmlFor="or-to">To</label>
              <input
                id="or-to"
                aria-label="To"
                value={filters.toDate}
                onChange={(event) => setFilters({ toDate: event.target.value })}
                onKeyDown={onDateKey('toDate', 'lc Code')}
              />
            </div>
            <LookupField
              label="lc Code"
              help={HELPS.locations}
              value={filters.lcCode}
              disabled={lcCode !== '00'}
              onChange={(value) => setFilters({ lcCode: value })}
              load={loadLocations}
              maxLength={8}
              focusAfter="Book"
            />
            <LookupField
              label="Book"
              help={HELPS.books}
              value={filters.bookCode}
              onChange={(value) => setFilters({ bookCode: value })}
              load={loadBooks}
              maxLength={8}
              focusAfter="Pr Code"
            />
            {/* U157: Pr Code and Gr Code stay enabled on the Order caption (NextDm RP_ALL.cs:6645-6650 changes only the
                panel), with their helps; the Order handlers do not read them (:8380-8403). Book Enter tabs on to Pr Code. */}
            <LookupField
              label="Pr Code"
              help={HELPS.products}
              value={filters.prCode}
              onChange={(value) => setFilters({ prCode: value })}
              load={loadProducts}
              maxLength={8}
              focusAfter="Gr Code"
              focusEmpty="City"
            />
            <LookupField
              label="Gr Code"
              help={HELPS.groups}
              value={filters.grCode}
              onChange={(value) => setFilters({ grCode: value })}
              load={loadGroups}
              maxLength={8}
              focusAfter="Party Code"
              helpOnBlank
            />
            <LookupField
              label="Party Code"
              help={HELPS.accounts}
              value={filters.partyCode}
              onChange={(value) => setFilters({ partyCode: value })}
              load={loadAccounts}
              maxLength={8}
              focusAfter="Cust Name"
            />
            <LookupField
              label="Cust Name"
              help={HELPS.customers}
              value={filters.custName}
              onChange={(value) => setFilters({ custName: value })}
              load={loadCustomers}
              maxLength={50}
              focusAfter="City"
              showName={false}
            />
            <ListField
              label="City"
              value={filters.city}
              options={cities}
              onChange={(value) => setFilters({ city: value })}
            />
            <ListField
              label="Area"
              value={filters.area}
              options={areas}
              onChange={(value) => setFilters({ area: value })}
            />
            <div className="field" style={{ minWidth: 130 }}>
              <label htmlFor="or-item-type">Item Type</label>
              <select
                id="or-item-type"
                aria-label="Item Type"
                value={filters.itemType}
                onChange={(event) => setFilters({ itemType: event.target.value })}
              >
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div data-panel="order" style={{ marginTop: 10 }}>
            {BUTTON_ROWS.map((buttons, rowIndex) => (
              <div
                key={rowIndex}
                className="row"
                style={{ justifyContent: 'center', marginTop: rowIndex ? 6 : 0 }}
              >
                {buttons.map((button) => (
                  <button
                    key={button.mode}
                    type="button"
                    className="ghost"
                    {...mnemonicProps(button.caption)}
                    ref={button.mode === 'summary' ? summaryButton : undefined}
                    onClick={() => {
                      if (button.mode === 'summary') {
                        const built = orderQuery('summary', filters, false, lcCode);
                        setValidationError(built.error ?? '');
                        if (!built.error) setPrompt(true);
                      } else {
                        void runMode(button.mode);
                      }
                    }}
                  >
                    <MnemonicCaption caption={button.caption} />
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="toolbar voucher-actions">
            {/* Form-level buttons, outside PanelOrder: &Print, &Cancel, E&xit (RP_ALL.cs:4290, :4317). */}
            <button
              type="button"
              className="ghost"
              {...mnemonicProps('&Print')}
              onClick={() => exportPathPdf && openDocument(`/api${exportPathPdf}`)}
            >
              <u>P</u>rint
            </button>
            <button
              type="button"
              className="ghost"
              {...mnemonicProps('&Cancel')}
              onClick={() => {
                report.clear();
                setValidationError('');
                setPrompt(false);
                focusControl('From');
              }}
            >
              <u>C</u>ancel
            </button>
            <button
              type="button"
              className="ghost"
              {...mnemonicProps('E&xit')}
              onClick={() => router.back()}
            >
              E<u>x</u>it
            </button>
            <span className="spacer" />
            <button
              type="button"
              className="ghost"
              disabled={!exportPathCsv}
              onClick={() => exportPathCsv && openDocument(`/api${exportPathCsv}`)}
            >
              CSV
            </button>
            <button
              type="button"
              className="ghost"
              disabled={!exportPathXlsx}
              onClick={() => exportPathXlsx && openDocument(`/api${exportPathXlsx}`)}
            >
              XLSX
            </button>
            {/* G54: the same result as PDF, rendered on the server (RP_ALL.cs Crystal preview, D8). */}
            <button
              type="button"
              className="ghost"
              disabled={!exportPathPdf}
              onClick={() =>
                exportPathPdf &&
                void downloadPdf(exportPathPdf, 'order-report').then((line) =>
                  setSaved({ of: exportPathPdf, line }),
                )
              }
            >
              Download PDF
            </button>
          </div>
        </div>
        {error && (
          <div className="msg err" role="alert">
            {error}
          </div>
        )}
        {prompt && (
          <ReportQuestion
            label={APP_NAME}
            text="Only Design Summery Report.."
            answers={['Yes', 'No']}
            first="Yes"
            onAnswer={(choice) => {
              setPrompt(false);
              summaryButton.current?.focus();
              void runMode('summary', choice === 'Yes');
            }}
          />
        )}
      </form>
      {saved.line && saved.of === exportPathPdf && (
        <div className="msg" role="status">
          {saved.line}
        </div>
      )}
      {report.result && <OrderReportGrid report={report.result} />}
    </div>
  );
}
