'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { LookupPicker } from '../../../../components/LookupPicker';
import {
  DesktopDateInput,
  type DesktopDateInputHandle,
} from '../../../../components/DesktopDateInput';
import { focusNext } from '../../../../components/focus';
import {
  MnemonicCaption,
  mnemonicProps,
  useReportMnemonics,
} from '../../../../components/MnemonicCaption';
import { PurchaseReportGrid } from './PurchaseReportGrid';
import { usePurchaseReport } from './usePurchaseReport';
import { ITEM_TYPES, PURCHASE_MODES, type PurchaseFilters } from './types';

/**
 * Report → Purchase Rpt: the desktop RP_ALL form in its "Purchase Rpt" caption (MDI_FORM.cs:8911-8920,
 * RP_ALL.cs:6704-6707 shows PanelPurc). A dedicated static route so it takes precedence over the generic `[report]`
 * page, which cannot grow and cannot express the seven RP_ALL templates.
 *
 * PanelPurc's seven buttons run their report on click, with no prompt (RP_ALL.cs:5021-5130, handlers :7946-8187,
 * :9615-9683, :11204-11274, :12112-12213, :12536-12606; U106). The bottom panel is the form's &Print, &Cancel and
 * E&xit (RP_ALL.cs:4284-4343): Cancel is CLEAR_DATA (:7208-7225, text boxes blank, combos kept), Exit closes.
 *
 * Keyboard (RP_ALL.cs:7242-7265, 7291-7562): Enter moves From, To, lc Code, Book, Pr Code, Gr Code, Party, City,
 * Area and Item Type in tab order; Enter on Item Type tabs on to the first report button (:7562-7569); F1 opens a
 * lookup's help; Esc closes the form; each button carries its caption's access key.
 */
type LookupKey = 'lcCode' | 'coBook' | 'prCode' | 'grCode' | 'acCode';
const LOOKUPS: ReadonlyArray<{
  id: string;
  label: string;
  entity: string;
  key: LookupKey;
}> = [
  { id: 'location', label: 'lc Code', entity: 'locations', key: 'lcCode' },
  { id: 'book', label: 'Book', entity: 'books', key: 'coBook' },
  { id: 'product', label: 'Pr Code', entity: 'products', key: 'prCode' },
  { id: 'group', label: 'Gr Code', entity: 'groups', key: 'grCode' },
  { id: 'party', label: 'Party Code', entity: 'accounts', key: 'acCode' },
];

const fieldId = (id: string) => `purchase-report-${id}`;

export default function PurchaseReportPage() {
  const router = useRouter();
  const scope = useBusinessScope();
  const r = usePurchaseReport(scope.lcCode);
  const { filters, setFilters, options, result, error } = r;
  const panelRef = useRef<HTMLDivElement>(null);
  const toDate = useRef<DesktopDateInputHandle>(null);
  // Cancel blanks the date masks (CLEAR_DATA); the boxes are drawn again so their text follows.
  const [cleared, setCleared] = useState(0);
  // Alt + a caption's underlined letter clicks the next button with it after the focus, in tab order (U127).
  useReportMnemonics(panelRef);

  // Esc closes the form (RP_ALL.cs:7257-7265) unless a lookup list is open: that list takes the Esc first.
  const back = useRef(router.back);
  back.current = router.back;
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[data-lookup-open]')) return;
      e.preventDefault();
      back.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /**
   * Enter walks the selectors in tab order at once, as the desktop's KeyDown moves on while its code lookup runs
   * (RP_ALL.cs:7291-7545); Enter on the last selector runs the report. A lookup box resolves its typed code in the
   * background (LookupPicker) and never moves the focus itself, so a slow answer cannot pull the focus back.
   */
  const onEnter = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return;
    const target = e.target as HTMLElement;
    if (target instanceof HTMLButtonElement) return;
    // The date boxes run SetDate on Enter themselves and move on only when it accepts (mFromDt/mToDt_KeyDown,
    // RP_ALL.cs:7442-7470).
    if (target.id === fieldId('from') || target.id === fieldId('to')) return;
    e.preventDefault();
    // tItCode_KeyDown: Enter on a blank Pr Code goes to City (RP_ALL.cs:7436-7439).
    if (target.id === fieldId('product') && !filters.prCode.trim()) {
      document.getElementById(fieldId('city'))?.focus();
      return;
    }
    // U157: Enter on a blank Gr Code opens the group help (GR_CODE = '' is not found, RP_ALL.cs:9188-9210); the box
    // keeps the focus while the help is up (LookupPicker `required`).
    if (target.id === fieldId('group') && !filters.grCode.trim()) return;
    if (target.id === fieldId('item-type')) {
      panelRef.current?.querySelector<HTMLButtonElement>('[data-panel="purc"] button')?.focus();
      return;
    }
    focusNext(target, panelRef.current ?? undefined);
  };

  const lookup = (spec: (typeof LOOKUPS)[number]) => (
    <div className="field" key={spec.id}>
      <label htmlFor={fieldId(spec.id)}>{spec.label}</label>
      {/* RP_ALL.cs:6660-6665: the location box is locked to the session's location outside head office (00). */}
      {spec.key === 'lcCode' && scope.lcCode !== '00' ? (
        <input id={fieldId(spec.id)} aria-label={spec.label} value={scope.lcCode} disabled />
      ) : (
        <LookupPicker
          id={fieldId(spec.id)}
          entity={spec.entity}
          ariaLabel={spec.label}
          value={filters[spec.key]}
          placeholder="F1"
          resolveTypedCode
          required={spec.id === 'group'}
          advanceOnPick={false}
          openOnFocus={false}
          onChange={(v) => setFilters({ [spec.key]: v.toUpperCase() } as Partial<PurchaseFilters>)}
          onPick={(row) => setFilters({ [spec.key]: String(row.code) } as Partial<PurchaseFilters>)}
        />
      )}
    </div>
  );
  const lookupOf = (id: string) => LOOKUPS.find((l) => l.id === id)!;

  const select = (
    id: string,
    label: string,
    key: 'city' | 'area',
    values: string[],
  ): React.ReactNode => (
    <div className="field">
      <label htmlFor={fieldId(id)}>{label}</label>
      {/* U157: cboCity / cboArea are editable combos (DropDown, RP_ALL.cs:6998-7055): pick a value or type one. */}
      <input
        id={fieldId(id)}
        list={`${fieldId(id)}-options`}
        value={filters[key]}
        onChange={(e) =>
          setFilters({ [key]: e.target.value.toUpperCase() } as Partial<PurchaseFilters>)
        }
      />
      <datalist id={`${fieldId(id)}-options`}>
        {values.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
    </div>
  );

  return (
    <div className="desk-form desk-report">
      <h1>Purchase Rpt</h1>
      <div className="panel" ref={panelRef} onKeyDown={onEnter}>
        <div className="report-form lookups">
          {/* The masked dd/MM/yyyy boxes with SetDate on Enter (U08; mFromDt/mToDt_KeyDown, RP_ALL.cs:7442-7470). */}
          <div className="field">
            <DesktopDateInput
              key={'from-' + cleared}
              id={fieldId('from')}
              label="From"
              coYear={scope.coYear}
              value={filters.fromDate}
              onChange={(iso) => setFilters({ fromDate: iso })}
              onAdvance={() => toDate.current?.focus()}
            />
          </div>
          <div className="field">
            <DesktopDateInput
              key={'to-' + cleared}
              ref={toDate}
              id={fieldId('to')}
              label="To"
              coYear={scope.coYear}
              value={filters.toDate}
              onChange={(iso) => setFilters({ toDate: iso })}
              onAdvance={() => {
                const next = document.getElementById(fieldId('to'));
                if (next) focusNext(next, panelRef.current ?? undefined);
              }}
            />
          </div>
          {lookup(lookupOf('location'))}
          {lookup(lookupOf('book'))}
          {lookup(lookupOf('product'))}
          {lookup(lookupOf('group'))}
          {lookup(lookupOf('party'))}
          {select('city', 'City', 'city', options.cities)}
          {select('area', 'Area', 'area', options.areas)}
          <div className="field">
            <label htmlFor={fieldId('item-type')}>Item Type</label>
            <select
              id={fieldId('item-type')}
              value={filters.itemType}
              onChange={(e) => setFilters({ itemType: e.target.value })}
            >
              {ITEM_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {/* PanelPurc (RP_ALL.cs:5021-5130): the seven buttons in tab order; a click runs that report. */}
        <div className="report-buttons" data-panel="purc">
          {PURCHASE_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className="ghost"
              {...mnemonicProps(m.caption)}
              aria-pressed={result?.mode === m.value}
              onClick={() => void r.run(m.value)}
            >
              <MnemonicCaption caption={m.caption} />
            </button>
          ))}
        </div>
        <div className="toolbar voucher-actions">
          {/* The bottom panel's &Print, &Cancel and E&xit (RP_ALL.cs:4284-4343). */}
          <button
            type="button"
            className="ghost"
            {...mnemonicProps('&Print')}
            onClick={r.print}
            disabled={!r.ranQuery}
          >
            <u>P</u>rint
          </button>
          <button
            type="button"
            className="ghost"
            {...mnemonicProps('&Cancel')}
            onClick={() => {
              r.clear();
              flushSync(() => setCleared((n) => n + 1));
              document.getElementById(fieldId('from'))?.focus();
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
            onClick={() => void r.pdf()}
            disabled={!r.ranQuery}
          >
            Download PDF
          </button>
          <button type="button" className="ghost" onClick={r.excel} disabled={!r.ranQuery}>
            Excel
          </button>
          <button type="button" className="ghost" onClick={r.csv} disabled={!r.ranQuery}>
            CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="msg err" role="alert" data-testid="purchase-report-error">
          {error}
        </div>
      )}
      {r.saved && (
        <div className="msg" role="status">
          {r.saved}
        </div>
      )}
      {result && result.ignoredFilters.length > 0 && (
        <div className="msg" role="status">
          {result.caption} does not use {result.ignoredFilters.join(', ')}; the desktop leaves
          {result.ignoredFilters.length > 1 ? ' them' : ' it'} out of this report too.
        </div>
      )}
      {result && (
        <div className="panel" style={{ overflow: 'auto' }}>
          <h2 style={{ marginTop: 0 }}>{result.title}</h2>
          <PurchaseReportGrid result={result} />
        </div>
      )}
    </div>
  );
}
