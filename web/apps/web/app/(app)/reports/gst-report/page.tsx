'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LookupPicker } from '../../../../components/LookupPicker';
import { useBusinessScope } from '../../../../components/BusinessScope';
import {
  DesktopDateInput,
  type DesktopDateInputHandle,
} from '../../../../components/DesktopDateInput';
import { GstReportGrid } from './GstReportGrid';
import { useGstReport, type GstPrintDoc } from './useGstReport';
import type { GstSection, GstView } from './types';

/**
 * Report → Gst Report, the non-UAE desktop RP_GST screen (MDI_FORM.cs:8951-8971).
 * RP_GST.cs:1637-1717 supplies the section order/defaults; :2640-3031 the GSTR-1 grid;
 * :3148-3477 GSTR-2; :3479-3817 the source-settled GSTR-3B rows; :3077-3146 CSV.
 * The Lite mission deliberately exposes the grid/outputs that the desktop registration flag hid.
 */
const SECTIONS: Array<{ value: GstSection; label: string }> = [
  { value: '', label: '' },
  { value: 'B2B', label: 'B2B - Bill to Bill' },
  { value: 'B2CL', label: 'B2CL - B2C Large' },
  { value: 'B2CS', label: 'B2CS - B2C Small' },
  { value: 'CDNR', label: 'CDNR - Credit/Debit Note' },
  { value: 'CDNUR', label: 'CDNUR - Credit/Debit Note Unregistered' },
  { value: 'EXP', label: 'EXP - Export' },
  { value: 'AT', label: 'AT - Tax liability on Advances' },
  { value: 'ATADJ', label: 'ATADJ - Advance Adjustments' },
  { value: 'EXEMP', label: 'EXEMP - Intra-State Supp to Unreg persons' },
  { value: 'HSN', label: 'HSN - Summary For HSN' },
  { value: 'DOCS', label: 'DOCS - Summary Of Issue Rec Bill' },
];

const code = (value: string): string => value.replaceAll("'", '').toUpperCase();

/** The statutory forms of Gstr_1.RPT, Gstr_2.RPT and GSTR_3.RPT (RP_GST.cs:1758, :1997, :2162). */
const PRINTS: Array<[GstPrintDoc, string]> = [
  ['gstr1', 'Gstr 1'],
  ['gstr2', 'Gstr 2'],
  ['gstr3', 'Gstr 3'],
];
/** The web's own lists on the screen, which Lite hides (RP_GST.cs:1649-1655). */
const GRIDS: Array<[GstView, string]> = [
  ['gstr1', 'Grid Gstr 1'],
  ['gstr2', 'Grid Gstr 2'],
  ['gstr3b', 'Grid Gstr 3'],
];

export default function GstReportPage() {
  const router = useRouter();
  const { coYear } = useBusinessScope();
  const report = useGstReport(coYear);
  const { filters, setFilters } = report;
  // tBookName and tAcName: the name of the code beside it (RP_GST.cs:1809-1814, :1873-1878).
  const [names, setNames] = useState({ book: '', party: '' });
  const fromDate = useRef<DesktopDateInputHandle>(null);
  const toDate = useRef<DesktopDateInputHandle>(null);
  // RP_GST runs Conversions.ToDate on both boxes; the web runs SetDate on them first and stops on a refusal.
  const dates = () => {
    const from = fromDate.current ? fromDate.current.commit() : filters.fromDate;
    if (!from) return null;
    const to = toDate.current ? toDate.current.commit() : filters.toDate;
    return to ? { fromDate: from, toDate: to } : null;
  };
  const runView = (view: GstView) => {
    const range = dates();
    if (range) void report.run(view, range);
  };
  const printForm = (doc: GstPrintDoc) => {
    const range = dates();
    if (range) void report.printDoc(doc, range);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[data-lookup-open]')) return;
      // A SetDate message box is modal: Esc does not close the form under it.
      if (document.querySelector('[role="alertdialog"]')) return;
      router.back();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [router]);

  return (
    <div className="desk-form desk-report">
      <h1>Gst Report</h1>
      <div className="panel">
        <div className="gst-form">
          <div className="field">
            <DesktopDateInput
              ref={fromDate}
              id="gst-from"
              label="From Date"
              coYear={coYear}
              value={filters.fromDate}
              autoFocus
              onChange={(iso) => setFilters({ fromDate: iso })}
              onAdvance={() => toDate.current?.focus()}
            />
          </div>
          <div className="field">
            <DesktopDateInput
              ref={toDate}
              id="gst-to"
              label="To Date"
              coYear={coYear}
              value={filters.toDate}
              onChange={(iso) => setFilters({ toDate: iso })}
              onAdvance={() => document.getElementById('gst-section')?.focus()}
            />
          </div>
          {/* Tab order (NextDm RP_GST.cs:1238, :1178, :1212, :1349): Section Type 2, Book 3, Party Code 4, Gstr 1 6; the
              dates are 1178/1179, so Enter in To Date wraps to Section Type. */}
          <div className="field" style={{ minWidth: 270 }}>
            <label htmlFor="gst-section">Section Type</label>
            <select
              id="gst-section"
              aria-label="Section Type"
              value={filters.section}
              onChange={(event) => setFilters({ section: event.target.value as GstSection })}
              onKeyDown={(event) => {
                // cboSectionType_KeyDown: Enter tabs on to Book (RP_GST.cs:1932-1938).
                if (event.key !== 'Enter') return;
                event.preventDefault();
                document.querySelector<HTMLInputElement>('input[aria-label="Book"]')?.focus();
              }}
            >
              {SECTIONS.map((section) => (
                <option key={section.value || 'blank'} value={section.value}>
                  {section.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: 150 }}>
            <label>Book</label>
            <LookupPicker
              entity="location-books"
              ariaLabel="Book"
              value={filters.bookCode}
              resolveTypedCode
              onChange={(value) => {
                setFilters({ bookCode: code(value) });
                setNames((now) => ({ ...now, book: '' }));
              }}
              onPick={(row) => {
                setFilters({ bookCode: String(row.code) });
                setNames((now) => ({ ...now, book: String(row.name ?? '') }));
              }}
            />
            {names.book && <span className="muted">{names.book}</span>}
          </div>
          <div
            className="field"
            style={{ minWidth: 190 }}
            onKeyDown={(event) => {
              // tAcCode_KeyDown tabs on (RP_GST.cs:1813-1818); tLcCode (TabIndex 5) is hidden in Lite, so the next stop
              // is Gstr 1 (TabIndex 6). The box resolves its code and runs its own move first; when the focus is
              // still in the box after that, it moves on to Gstr 1 (a help opened by an unknown code stays).
              if (event.key !== 'Enter' || event.ctrlKey || event.altKey) return;
              const input = event.target as HTMLElement;
              setTimeout(() => {
                if (document.activeElement !== input || document.querySelector('[role="dialog"]'))
                  return;
                document.getElementById('gst-run-gstr1')?.focus();
              }, 50);
            }}
          >
            <label>Party Code</label>
            <LookupPicker
              entity="accounts"
              ariaLabel="Party Code"
              value={filters.partyCode}
              resolveTypedCode
              onChange={(value) => {
                setFilters({ partyCode: code(value) });
                setNames((now) => ({ ...now, party: '' }));
              }}
              onPick={(row) => {
                setFilters({ partyCode: String(row.code) });
                setNames((now) => ({ ...now, party: String(row.name ?? '') }));
              }}
            />
            {names.party && <span className="muted">{names.party}</span>}
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {/* Lite: Gstr 1, 2 and 3 print their form at once (RP_GST.cs:2585-2598, :3087-3092, :3418-3424). */}
          {PRINTS.map(([doc, label]) => (
            <button
              key={doc}
              type="button"
              id={`gst-run-${doc}`}
              className={doc === 'gstr1' ? 'primary' : 'ghost'}
              disabled={report.printing !== null}
              onClick={() => printForm(doc)}
            >
              {report.printing === doc ? 'Printing…' : label}
            </button>
          ))}
          {GRIDS.map(([view, label]) => (
            <button key={view} type="button" className="ghost" onClick={() => runView(view)}>
              {report.busyView === view ? 'Running…' : label}
            </button>
          ))}
        </div>
        <div className="toolbar voucher-actions">
          <button type="button" className="ghost" disabled={!report.ranQuery} onClick={report.csv}>
            Csv Fil
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              const range = dates();
              if (range) report.workbook(range);
            }}
          >
            Gsrt1 Csv
          </button>
          <button
            type="button"
            className="ghost"
            disabled={!report.ranQuery}
            onClick={() => void report.pdf()}
          >
            Download PDF
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              report.clear();
              setNames({ book: '', party: '' });
              fromDate.current?.focus();
            }}
          >
            Cancel
          </button>
          <button type="button" className="ghost" onClick={() => router.back()}>
            Exit
          </button>
        </div>
      </div>

      {report.error && (
        <div className="msg err" role="alert" data-testid="gst-report-error">
          {report.error}
        </div>
      )}
      {!report.error && report.message && (
        <div className="msg" role="status">
          {report.message}
        </div>
      )}
      {report.report && <GstReportGrid report={report.report} />}
    </div>
  );
}
