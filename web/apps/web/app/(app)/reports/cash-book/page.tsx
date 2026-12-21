'use client';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useBusinessScope } from '../../../../components/BusinessScope';
import {
  DesktopDateInput,
  type DesktopDateInputHandle,
} from '../../../../components/DesktopDateInput';
import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import { CashBankGrid } from './CashBankGrid';
import { useCashBank } from './useCashBank';

/**
 * Report -> Cash Bank: the desktop RP_CASH_BANK form in its "Cash Bank" mode (MDI_FORM.cs:8941-8950), on its own route.
 * The form opens on today's date and the CASH ON HAND account with the grid already filled (RP_CASH_BANK.cs:3103-3123).
 * Enter on a date moves on (:4641-4671); Enter on Party Code or Book looks the code up, opens the help list for an
 * unknown one and fills the grid (:3613-3696, :4685-4735). Print is the AcLedger print; Excel and Cancel are the form's
 * &Excel and &Cancel, and Esc closes it (:3438).
 */
export default function CashBankReportPage() {
  const router = useRouter();
  const { coYear } = useBusinessScope();
  const cash = useCashBank();
  const { filters, setFilters, result } = cash;
  const toDate = useRef<DesktopDateInputHandle>(null);
  const fromDate = useRef<DesktopDateInputHandle>(null);
  const partyBox = useRef<HTMLDivElement>(null);

  // Esc closes the screen; an open lookup list takes the key first.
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

  // Alt+E is the Excel button's mnemonic (&Excel, :1223); Print, Cancel and Exit use the shared action-bar mnemonics.
  const excel = cash.exportFile;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== 'KeyE') return;
      event.preventDefault();
      void excel('xlsx');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [excel]);

  /**
   * Enter in Party Code is the desktop's trigger: tAcCode_KeyDown looks the code up and reads the grid for the boxes,
   * whether or not the code changed, and opens the help for a code it does not find (RP_CASH_BANK.cs:3613-3696). The
   * shared picker also resolves a typed code when the cursor merely leaves the box, which the desktop does not do. So a
   * pick that did not come from Enter and names the account the grid already shows reads nothing; the code the form
   * opened on arrives from the server and was never picked, so leaving it once would otherwise read the grid again.
   */
  const enterAsked = useRef(false);
  /** The Book code a help pick filled, read by the next Enter in the box (U159). */
  const helpPicked = useRef('');
  // The picker settles its lookup after the render that started it, so the account on show is read when the pick lands.
  const shownAccount = useRef('');
  shownAccount.current = result?.account?.acCode ?? '';
  const partyKeys = {
    onKeyDownCapture: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === 'Enter') enterAsked.current = true;
    },
    // The cursor left the box (its help, inside the box, keeps the Enter that opened it).
    onBlurCapture: (event: ReactFocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) enterAsked.current = false;
    },
  };
  const pickAccount = (row: LookupRow) => {
    const asked = enterAsked.current;
    enterAsked.current = false;
    if (!asked && String(row.code) === shownAccount.current) return;
    void cash.run({ acCode: String(row.code), acName: String(row.name) });
  };

  /** To Date accepted: the grid refills for both dates, then the cursor moves to Party Code. */
  const datesDone = () => {
    // A refused date keeps the cursor in its box under SetDate's message (DC_Main.RongDate, RP_CASH_BANK.cs:4641-4671).
    const from = fromDate.current?.commit();
    if (!from) return;
    const to = toDate.current?.commit();
    if (!to) return;
    void cash.run({ fromDate: from, toDate: to });
    partyBox.current?.querySelector('input')?.focus();
  };

  return (
    <div>
      <h1>Cash Bank</h1>
      <div className="panel" style={{ padding: '10px 14px', marginBottom: 10 }}>
        <div className="row" style={{ alignItems: 'end' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="cb-from">Date</label>
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <DesktopDateInput
                ref={fromDate}
                id="cb-from"
                label="From Date"
                bare
                autoFocus
                coYear={coYear}
                value={filters.fromDate}
                onChange={(iso) => iso && setFilters({ fromDate: iso })}
                onAdvance={() => toDate.current?.focus()}
              />
              <DesktopDateInput
                ref={toDate}
                id="cb-to"
                label="To Date"
                bare
                coYear={coYear}
                value={filters.toDate}
                onChange={(iso) => iso && setFilters({ toDate: iso })}
                onAdvance={datesDone}
              />
            </div>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="cb-party">Party Code</label>
            <div
              ref={partyBox}
              className="row"
              style={{ gap: 6, flexWrap: 'nowrap' }}
              {...partyKeys}
            >
              <LookupPicker
                id="cb-party"
                entity="accounts"
                searchPath="/reports/cash-book/accounts"
                ariaLabel="Party Code"
                placeholder="F1"
                value={filters.acCode}
                required
                resolveTypedCode
                openOnFocus={false}
                style={{ width: 110 }}
                onChange={(code) => setFilters({ acCode: code.toUpperCase() })}
                onPick={pickAccount}
              />
              <input
                aria-label="Party Name"
                value={filters.acName}
                readOnly
                tabIndex={-1}
                style={{ width: 260 }}
              />
            </div>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="cb-book">Book</label>
            <div
              className="row"
              style={{ gap: 6, flexWrap: 'nowrap' }}
              onKeyDownCapture={(event) => {
                // U159: Enter on the code a help pick filled reads the grid (tBookCode_KeyDown finds it, :4723-4729); the
                // picker does not look up a code it has just picked, so the screen reads here.
                if (event.key !== 'Enter' || !helpPicked.current) return;
                if ((event.target as HTMLElement).id !== 'cb-book') return;
                if (helpPicked.current !== filters.bookCode.trim()) return;
                helpPicked.current = '';
                void cash.run({ bookCode: filters.bookCode, bookName: filters.bookName });
              }}
            >
              <LookupPicker
                id="cb-book"
                entity="books"
                searchPath="/reports/cash-book/books"
                ariaLabel="Book"
                placeholder="F1"
                value={filters.bookCode}
                resolveTypedCode
                openOnFocus={false}
                style={{ width: 80 }}
                onChange={(code) => {
                  setFilters({ bookCode: code.toUpperCase() });
                  // Enter on a blank book clears the filter and refills (RP_CASH_BANK.cs:4725-4733).
                  if (!code.trim()) void cash.run({ bookCode: '', bookName: '' });
                }}
                onPick={(row) =>
                  void cash.run({ bookCode: String(row.code), bookName: String(row.name) })
                }
                // U159: a Book picked from the help fills Book and its name and refills nothing (RP_CASH_BANK.cs:4708-4721);
                // an exact typed code refills (:4723-4729).
                onHelpPick={(row) => {
                  helpPicked.current = String(row.code);
                  setFilters({ bookCode: String(row.code), bookName: String(row.name) });
                }}
              />
              <input
                aria-label="Book Name"
                value={filters.bookName}
                readOnly
                tabIndex={-1}
                style={{ width: 200 }}
              />
            </div>
          </div>
        </div>
      </div>

      {cash.error && (
        <div className="msg err" role="alert" data-testid="cash-bank-error">
          {cash.error}
        </div>
      )}
      {!cash.error && cash.message && (
        <div className="msg" role="status">
          {cash.message}
        </div>
      )}
      {result && (
        <CashBankGrid
          result={result}
          onZoom={(row) =>
            void cash.zoomAddress(row).then((address) => {
              if (address) router.push(address);
            })
          }
        />
      )}

      <div className="voucher-chrome">
        <div className="toolbar voucher-actions" role="toolbar" aria-label="Cash Bank actions">
          <span className="spacer" />
          <button
            type="button"
            className="ghost"
            data-mnemonic="print"
            disabled={!result}
            onClick={cash.print}
          >
            <u>P</u>rint
          </button>
          <button
            type="button"
            className="ghost"
            aria-keyshortcuts="Alt+E"
            disabled={!result}
            onClick={() => void cash.exportFile('xlsx')}
          >
            <u>E</u>xcel
          </button>
          <button
            type="button"
            className="ghost"
            disabled={!result}
            onClick={() => void cash.exportFile('csv')}
          >
            CSV
          </button>
          <button
            type="button"
            className="ghost"
            data-mnemonic="cancel"
            onClick={() => void cash.reset()}
          >
            <u>C</u>ancel
          </button>
          <button
            type="button"
            className="ghost"
            data-mnemonic="exit"
            onClick={() => router.back()}
          >
            E<u>x</u>it
          </button>
        </div>
      </div>
    </div>
  );
}
