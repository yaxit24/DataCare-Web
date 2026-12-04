'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fiscalYearDates, formatDesktopDate } from '@datacare/core';
import { get, post, ApiError } from '../../../../lib/api';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { switchSessionYear } from '../../../../lib/switchYear';

/** Year Create (desktop MS_YEAR, YEAR_MAST): create a financial year.
 *
 *  The closing date is the year's last day (MS_YEAR.cs:1035-1040 fills 01/04/yyyy – 31/03/yyyy+1), and every
 *  voucher is bounded by it, so this screen never clears or moves it. Period locking is Settings → lock
 *  date; year-end carry-forward is Utilities → Year-End Close.
 *
 *  The form opens as the desktop's does (MS_YEAR_Load → CLEAR_DATA → BtnCancel_Click, MS_YEAR.cs:883, :917-919,
 *  :993-1055): the financial year that contains today with its dates, the Start Month box hidden unless the company
 *  counts alternate years (:884-893), and the focus on the year code. The server works those values out (GET
 *  /years/defaults): today is the shop's day in the business time zone, not this browser's, and the alternate-year flag
 *  is the company's own setting, known before it has a year row. A year code that already exists shows its stored
 *  dates (DISPLAY_DATA, :899-915). The dates are typed in the desktop's masked boxes (SetDate on Enter). Unlike the
 *  desktop, which keeps the dates it opened with, they follow a typed year code until a date is typed
 *  (docs/handbook/web/desktop-adaptations.md). */
interface Year {
  coYear: string;
  opDate: string | null;
  clDate: string | null;
  yearMonth: string;
}
/** What the form opens with (GET /years/defaults). */
interface Opening {
  /** The company counts alternate years (MsAlterYear): the Start Month box is shown. */
  alternateYear: boolean;
  coYear: string;
  opDate: string;
  clDate: string;
  yearMonth: string;
}

const errorText = (e: unknown): string =>
  e instanceof ApiError
    ? e.body?.message || e.body?.detail || e.body?.error || e.message
    : e instanceof Error
      ? e.message
      : 'failed';

// The dates of a year that exists (DISPLAY_DATA, MS_YEAR.cs:899-915): the row of this year code and this start month.
const storedDates = (code: string, month: string, rows: Year[]) => {
  const stored = rows.find(
    (y) =>
      y.coYear === code.trim() &&
      y.yearMonth.padStart(2, '0') === month.trim().padStart(2, '0') &&
      y.opDate &&
      y.clDate,
  );
  return stored ? { opDate: stored.opDate!, clDate: stored.clDate! } : null;
};

export default function YearCreatePage() {
  const id = useId();
  const router = useRouter();
  const [years, setYears] = useState<Year[]>([]);
  const [coYear, setCoYear] = useState('');
  const [opDate, setOpDate] = useState('');
  const [clDate, setClDate] = useState('');
  const [yearMonth, setYearMonth] = useState('04');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdYear, setCreatedYear] = useState('');
  const scope = useBusinessScope();
  // The Start Month box exists only for a company that counts alternate years (MS_YEAR.cs:884-893).
  const [alternate, setAlternate] = useState(false);
  // A date the operator has typed is kept when the year code changes; the others follow the code. `opIso` is the
  // Opening Date box's latest value, read by the Enter that commits it before the next render.
  const typed = useRef({ op: false, cl: false, opIso: '' });
  // The form is drawn once it has the values it opens with, so nothing typed can be overwritten by them.
  const [ready, setReady] = useState(false);

  // Same selection call as the year box in the shell (components/Shell.tsx switchContext): the new year becomes the
  // session's year and the page reloads so every screen reads it.
  async function switchToYear(year: string) {
    setBusy(true);
    setMsg(null);
    try {
      await switchSessionYear({ coCode: scope.coCode, lcCode: scope.lcCode }, year);
      window.location.reload();
    } catch (e) {
      setMsg({ kind: 'err', text: errorText(e) });
      setBusy(false);
    }
  }
  const load = useCallback(async (): Promise<Year[]> => {
    try {
      const rows = await get<Year[]>('/years');
      setYears(rows);
      return rows;
    } catch (e) {
      setMsg({ kind: 'err', text: errorText(e) });
      return [];
    }
  }, []);

  // A typed year code shows its stored dates, else the ones the server would store for it (the same @datacare/core rule
  // as the preview below), for each date the operator has not typed.
  const followCode = (code: string, month: string) => {
    const derived = fiscalYearDates({ coYear: code, yearMonth: month });
    const dates =
      storedDates(code, month, years) ??
      (derived.error === undefined ? { opDate: derived.opDate, clDate: derived.clDate } : null);
    if (!dates) return;
    if (!typed.current.op) setOpDate(dates.opDate);
    if (!typed.current.cl) setClDate(dates.clDate);
  };

  // The values the form opens with and Cancel restores (CLEAR_DATA → BtnCancel_Click, MS_YEAR.cs:917-919, :993-1055): the
  // server works them out for the shop's today and the company's own setting; the year list answers beside them, so a year
  // that exists shows its stored dates (DISPLAY_DATA, :1051-1053). Nothing typed is kept.
  const openingValues = useCallback(
    () => Promise.all([load(), get<Opening>('/years/defaults').catch((e) => e as Error)]),
    [load],
  );
  const fillForm = useCallback((rows: Year[], start: Opening) => {
    const stored = storedDates(start.coYear, start.yearMonth, rows);
    typed.current = { op: false, cl: false, opIso: '' };
    setAlternate(start.alternateYear);
    setCoYear(start.coYear);
    setYearMonth(start.yearMonth);
    setOpDate(stored?.opDate ?? start.opDate);
    setClDate(stored?.clDate ?? start.clDate);
    setReady(true);
  }, []);

  useEffect(() => {
    let live = true;
    void openingValues().then(([rows, start]) => {
      if (!live) return;
      if (start instanceof Error) {
        setMsg({ kind: 'err', text: errorText(start) });
        return;
      }
      fillForm(rows, start);
    });
    return () => {
      live = false;
    };
  }, [openingValues, fillForm]);

  // Cancel (BtnCancel_Click, MS_YEAR.cs:993-1055, U245): the boxes go back to the opening values, worked out again, and
  // the focus to the year code. It saves nothing; a year just created keeps its Switch button.
  async function cancel() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const [rows, start] = await openingValues();
      if (start instanceof Error) setMsg({ kind: 'err', text: errorText(start) });
      else fillForm(rows, start);
    } finally {
      setBusy(false);
    }
    document.getElementById(`${id}-year`)?.focus();
  }

  // What the server will store when a date is left blank (the same @datacare/core rule the API applies).
  const preview = useMemo(
    () => fiscalYearDates({ coYear, opDate, clDate, yearMonth }),
    [coYear, opDate, clDate, yearMonth],
  );

  async function act(fn: () => Promise<string>) {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      setMsg({ kind: 'ok', text });
      await load();
    } catch (e) {
      setMsg({ kind: 'err', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  // Keys of MS_YEAR: Esc closes the form (MS_YEAR_KeyDown, MS_YEAR.cs:951-957); Enter on a field goes to the next one
  // (SendKeys "{tab}", :1069-1137), and on the year code only when it is not blank (:1083). The order is the tab order
  // Year Code 0, Start Month 1, Opening Date 2, Closing Date 3, then the buttons; the hidden Start Month box is skipped.
  // The two date boxes take their own Enter (SetDate, then on to the next box).
  const order = [
    `${id}-year`,
    ...(alternate ? [`${id}-month`] : []),
    `${id}-op`,
    `${id}-cl`,
    `${id}-create`,
  ];
  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      router.back();
      return;
    }
    const at = order.indexOf((event.target as HTMLElement | null)?.id ?? '');
    if (event.key !== 'Enter' || at < 0 || at === order.length - 1) return;
    if (at === 0 && !coYear.trim()) return;
    event.preventDefault();
    if (at === 0) followCode(coYear, yearMonth); // tYearCode_KeyDown → DISPLAY_DATA (MS_YEAR.cs:1083-1086)
    document.getElementById(order[at + 1]!)?.focus();
  };
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  return (
    <div ref={screenRef} onKeyDown={(event) => onScreenKeyDown(event as unknown as ScreenKeyEvent)}>
      <h1>
        Year Create <span className="muted">— financial year</span>
      </h1>
      <button
        disabled={busy}
        onClick={() =>
          act(async () => {
            await get('/years/print');
            return '';
          })
        }
      >
        Print
      </button>
      {msg && (
        <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>
          {msg.text}
        </div>
      )}
      {createdYear && createdYear !== scope.coYear && (
        // MS_YEAR.cs:1361-1397 ends with "Now ReOpen Sofware..." and the desktop must be reopened to work in the new
        // year. The web keeps the session in the old year until the operator switches (Q11 default).
        <div className="row" style={{ alignItems: 'center' }}>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => void switchToYear(createdYear)}
          >
            Switch to {createdYear}
          </button>
        </div>
      )}
      {ready && (
        <div className="panel">
          <h2>New year</h2>
          <div className="row">
            <div className="field">
              <label htmlFor={`${id}-year`}>Year (CO_YEAR)</label>
              <input
                id={`${id}-year`}
                value={coYear}
                onChange={(e) => {
                  setCoYear(e.target.value);
                  followCode(e.target.value, yearMonth);
                }}
                placeholder="e.g. 2027-2028"
                maxLength={9}
                autoFocus
              />
            </div>
            {alternate && (
              <div className="field">
                <label htmlFor={`${id}-month`}>Start Month</label>
                <input
                  id={`${id}-month`}
                  value={yearMonth}
                  onChange={(e) => {
                    setYearMonth(e.target.value);
                    followCode(coYear, e.target.value);
                  }}
                  inputMode="numeric"
                  maxLength={2}
                  style={{ width: 56 }}
                />
              </div>
            )}
            <div className="field">
              <DesktopDateInput
                id={`${id}-op`}
                label="Opening Date"
                coYear={scope.coYear}
                value={opDate}
                onChange={(iso) => {
                  typed.current.op = true;
                  typed.current.opIso = iso;
                  setOpDate(iso);
                }}
                // mOpDate_KeyDown (MS_YEAR.cs:1096-1115): an alternate-year company takes its start month from the date.
                onAdvance={() => {
                  if (alternate && typed.current.opIso)
                    setYearMonth(typed.current.opIso.slice(5, 7));
                  document.getElementById(`${id}-cl`)?.focus();
                }}
              />
            </div>
            <div className="field">
              <DesktopDateInput
                id={`${id}-cl`}
                label="Closing Date"
                coYear={scope.coYear}
                value={clDate}
                onChange={(iso) => {
                  typed.current.cl = true;
                  setClDate(iso);
                }}
                onAdvance={() => document.getElementById(`${id}-create`)?.focus()}
              />
            </div>
            <div className="field" style={{ alignSelf: 'end' }}>
              <button
                id={`${id}-create`}
                type="button"
                className="primary"
                disabled={busy || !coYear.trim() || !!preview.error}
                onClick={() =>
                  act(async () => {
                    await post<{ coYear: string; opDate: string; clDate: string }>('/years', {
                      coYear: coYear.trim(),
                      opDate: opDate || undefined,
                      clDate: clDate || undefined,
                      yearMonth,
                    });
                    setCreatedYear(coYear.trim());
                    return 'New Year are Created...Now ReOpen Sofware...';
                  })
                }
              >
                Create Year
              </button>
            </div>
          </div>
          {coYear.trim() && (
            <div className={preview.error ? 'msg err' : 'muted'} aria-live="polite">
              {preview.error ??
                `Opens ${formatDesktopDate(preview.opDate)}, closes ${formatDesktopDate(preview.clDate)}`}
            </div>
          )}
        </div>
      )}

      <div className="panel" style={{ overflow: 'auto' }}>
        <h2>{years.length} year(s)</h2>
        <table className="grid">
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Opening</th>
              <th scope="col">Closing</th>
              <th scope="col">Start Mo.</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.coYear}>
                <td>{y.coYear}</td>
                <td>{formatDesktopDate(y.opDate)}</td>
                <td>
                  {y.clDate ? (
                    formatDesktopDate(y.clDate)
                  ) : (
                    <span style={{ color: 'var(--err)' }}>
                      missing — vouchers cannot be posted in this year
                    </span>
                  )}
                </td>
                <td>{y.yearMonth}</td>
              </tr>
            ))}
            {years.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  No years.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* PnlBotam (MS_YEAR.cs:592-657): the desktop bar is Print, Save, Cancel, Delete, Exit, tab order Save, Cancel,
          Delete, Exit. Print stays above and Save is "Create Year" in the form, so Cancel and Exit follow it here, in the
          shell's bottom bar with its Alt+C and Alt+X (U04, U245). Delete is not offered (desktop-adaptations.md "Year
          Create Delete"). */}
      <div className="voucher-chrome">
        <div className="toolbar voucher-actions" role="toolbar" aria-label="Year Create actions">
          <button
            type="button"
            className="ghost"
            data-mnemonic="cancel"
            disabled={busy}
            onClick={() => void cancel()}
          >
            <u>C</u>ancel
          </button>
          {/* BtnExit_Click (:920-923) closes the form without a question, as Esc does (:951-957). */}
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
