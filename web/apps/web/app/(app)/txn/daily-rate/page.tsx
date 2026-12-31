'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDesktopDate, recalcDailyRateGrid } from '@datacare/core';
import { get, post, del, ApiError } from '../../../../lib/api';
import { ActionBar } from '../../../../components/ActionBar';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { RateTicker } from '../../../../components/RateTicker';
import { DAILY_RATE_CHANGED } from '../../../../components/DailyRateLabels';
import { LookupPicker } from '../../../../components/LookupPicker';
import { openedForToday } from '../../../../components/DailyRateFirst';
import { nextRateBox, type RateBox } from '../../../../lib/dailyRateKeys';
import { useRouter } from 'next/navigation';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { todayLocal } from '../../../../lib/localDate';
import { useFormRights } from '../../../../lib/formRights';
import { confirmVoucherDelete } from '../../../../lib/voucherRefusal';
import { openDocument } from '../../../../lib/openDocument';
import { cellText, headerText, type RateColumn } from './dailyRateCells';

/**
 * Daily Rate (desktop MS_RATE, "Rate Master", MDI_FORM.cs:8564-8573). The grid lists the item groups that have a
 * touch; typing the Gold Rate 10gm and Silver Rate 1Kg and pressing Enter on the silver rate recomputes the gold and
 * silver rows whose metal rate changed (MS_RATE.cs:2314-2368). Every cell can then be overridden; Save stores the grid
 * as shown. Purchase and USD rates are shown only for a UAE company (MS_RATE.cs:1705-1715). Every figure reads `0.00`
 * (`dailyRateCells.ts`, U206): a cell holds the text as typed while the cursor is in it and is formatted when it leaves.
 */
type Row = {
  grCode: string;
  grName: string;
  grType: string;
  touch: number;
  taxPct: number;
  prTouch: number;
  rate: number;
  taxRate: number;
  prRate: number;
};
type Header = {
  goldRate: string;
  silverRate: string;
  prGoldRate: string;
  prSilverRate: string;
  goldOzRate: string;
  silverOzRate: string;
};
type Day = { date: string; mainUser: string; goldRate: number; silverRate: number };
const blankHeader: Header = {
  goldRate: '',
  silverRate: '',
  prGoldRate: '',
  prSilverRate: '',
  goldOzRate: '',
  silverOzRate: '',
};
const n = (v: string | number) => Number(v || 0);
const errText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.body?.message || e.body?.error || e.message : fallback;
const NO_RIGHTS = 'You Have No Rights.....'; // MS_RATE.cs:1886
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // MS_RATE.cs:1839
const DELETE_DAY_QUESTION = 'Are You Sure To Delete This Day Rate?'; // MS_RATE.cs:2103
/**
 * A save that fails with an exception: MS_RATE.cs:2024 shows "Error Found: " + the error text + "\rClick Ok to Exit."
 * A refusal the server words itself (a 4xx with the desktop's text) is shown as it is.
 */
const saveFailureText = (e: unknown) => {
  if (e instanceof ApiError && e.status === 403) return NO_RIGHTS;
  // A database fault answers 400 "invalid-data" with the database's own text (its Err().Description).
  if (e instanceof ApiError && e.body?.error === 'invalid-data')
    return `Error Found: ${e.body.detail ?? e.message}\nClick Ok to Exit.`;
  if (e instanceof ApiError && e.status < 500) return errText(e, 'failed');
  return `Error Found: ${errText(e, e instanceof Error ? e.message : 'failed')}\nClick Ok to Exit.`;
};

export default function DailyRatePage() {
  const { coYear } = useBusinessScope();
  const router = useRouter();
  const { canPrint, canDelete, known: rightsKnown } = useFormRights('Cash / Bank/Daily Rate');
  const saveButton = useRef<HTMLButtonElement>(null);
  const gridInputs = useRef(new Map<string, HTMLInputElement>());
  // MS_RATE.cs:2149-2161: the editor commits before Escape moves to Save; a second Escape closes.
  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    if (!busy) router.back();
  };
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);
  const [date, setDate] = useState(todayLocal());
  const [header, setHeader] = useState<Header>(blankHeader);
  const [loaded, setLoaded] = useState({
    goldRate: 0,
    silverRate: 0,
    prGoldRate: 0,
    prSilverRate: 0,
  });
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [exists, setExists] = useState(false);
  /** The version of the day that was read: a day someone else changed since is not overwritten. */
  const [version, setVersion] = useState('');
  const [foreign, setForeign] = useState(false);
  const [days, setDays] = useState<Day[] | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** The grid cell the cursor is in and the text it holds as typed (MS_RATE's TEXT_ENTRY); formatted on leaving it. */
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  /**
   * A day is being read. The desktop's DISPLAY_DATA (MS_RATE.cs:1752-1832) runs on the UI thread, so nothing typed can
   * land while it reads; here the read is asynchronous, so the rates, the employee and the grid are read-only until the
   * day arrives, otherwise its answer overwrote what the operator had typed meanwhile (a rate typed right after the
   * date was blanked and Enter on the silver rate priced only the silver rows).
   */
  const [loading, setLoading] = useState(true);
  // The day the screen shows; a load for an earlier date that answers late is dropped.
  const shown = useRef('');
  // CLEAR_DATA puts the date back to today without reading it: the day is read when the cursor leaves the date.
  const skipLoad = useRef<string | null>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  // MS_RATE.cs:1718, :1725: the form opens with the cursor in Vch Date (`CurActCtrl = mVchDate`; _Activated sets the active
  // control to it), as CLEAR_DATA leaves it after a save (:1749). The shell's own first-focus rule only takes a free focus,
  // and the sidebar link that opened the screen still holds it.
  useEffect(() => {
    dateInput.current?.focus();
  }, []);

  const load = useCallback(async (d: string) => {
    shown.current = d;
    setLoading(true);
    try {
      const r = await get<any>(`/daily-rate?date=${encodeURIComponent(d)}`);
      if (shown.current !== d) return;
      setLoading(false);
      // DISPLAY_DATA fills the boxes, 0.00 each, only for a day that has rows (:1759-1780).
      const saved = !!r.exists;
      const h = {
        goldRate: headerText(r.goldRate, saved),
        silverRate: headerText(r.silverRate, saved),
        prGoldRate: headerText(r.prGoldRate, saved),
        prSilverRate: headerText(r.prSilverRate, saved),
        goldOzRate: headerText(r.goldOzRate, saved),
        silverOzRate: headerText(r.silverOzRate, saved),
      };
      setHeader(h);
      setLoaded({
        goldRate: r.goldRate,
        silverRate: r.silverRate,
        prGoldRate: r.prGoldRate,
        prSilverRate: r.prSilverRate,
      });
      setEmpCode(r.empCode || '');
      setEmpName(r.empName || '');
      setExists(!!r.exists);
      setVersion(r.version ?? '');
      setForeign(!!r.foreignRates);
      setRows(r.groups ?? []);
    } catch (e) {
      if (shown.current !== d) return;
      setLoading(false);
      setRows([]);
      setMsg({
        kind: 'err',
        text:
          e instanceof ApiError && e.status === 403
            ? 'You Have No Rights.....' // MDI_FORM.cs:14395-14405
            : errText(e, 'failed to load'),
      });
    }
  }, []);
  useEffect(() => {
    if (skipLoad.current === date) {
      skipLoad.current = null;
      return;
    }
    skipLoad.current = null;
    if (!date) {
      // P1-04: a date still being typed is no day to read. An answer on its way is dropped, no grid stands under no date.
      shown.current = '';
      setLoading(false);
      setRows([]);
      return;
    }
    void load(date);
  }, [date, load]);

  /**
   * MS_RATE.cs:2007-2016: after "Data Are Saved." the desktop runs CLEAR_DATA (:1728-1749): every text box blank
   * (rates, employee), the grid cleared (MSG_CLEAR), Vch Date back to the system date, the old rates zero, a new
   * entry, and the cursor in Vch Date. The form that opened by itself for today's rate closes instead (:2008-2012,
   * components/DailyRateFirst.tsx).
   */
  function clearData() {
    shown.current = '';
    setLoading(false);
    const today = todayLocal();
    skipLoad.current = today === date ? null : today;
    setHeader(blankHeader);
    setLoaded({ goldRate: 0, silverRate: 0, prGoldRate: 0, prSilverRate: 0 });
    setEmpCode('');
    setEmpName('');
    setRows([]);
    setExists(false);
    setVersion('');
    setDays(null);
    setDate(today);
    dateInput.current?.focus();
  }

  const setCell = (i: number, key: keyof Row, value: string) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: n(value) } : r)));
  const setH = (key: keyof Header, value: string) => setHeader((h) => ({ ...h, [key]: value }));
  /** MS_RATE.cs:2314-2368 (and :2397-2458 for a UAE company): recompute the changed metals' rows. */
  function recalc() {
    const now = {
      goldRate: n(header.goldRate),
      silverRate: n(header.silverRate),
      prGoldRate: n(header.prGoldRate),
      prSilverRate: n(header.prSilverRate),
    };
    setRows((rs) => recalcDailyRateGrid(rs, now, loaded, { foreignRates: foreign }));
    setLoaded(now);
  }
  /** Moves the cursor once the keys' own state updates have drawn (the grid is repriced first). */
  const focusLater = (target: () => HTMLElement | null | undefined) =>
    setTimeout(() => {
      const element = target();
      element?.focus();
      if (element instanceof HTMLInputElement) element.select();
    }, 0);
  /**
   * B31, MS_RATE.cs:2303-2504: Enter formats the box and sends TAB to the next rate box (Gold Rate, Silver Rate, then the
   * purchase and USD boxes of a UAE company); the last box prices the grid and enters it at row 1, column 5 (the Rate10gm
   * cell, :2362-2366).
   */
  const enter = (key: RateBox) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    setH(key, n(header[key]).toFixed(2));
    const next = nextRateBox(key, foreign);
    if (next) {
      focusLater(() => document.getElementById(`daily-rate-${next}`));
      return;
    }
    recalc();
    focusLater(() => gridInputs.current.get('0:rate'));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      await post<{ date: string; saved: number }>('/daily-rate', {
        date,
        goldRate: n(header.goldRate),
        silverRate: n(header.silverRate),
        ...(foreign
          ? {
              prGoldRate: n(header.prGoldRate),
              prSilverRate: n(header.prSilverRate),
              goldOzRate: n(header.goldOzRate),
              silverOzRate: n(header.silverOzRate),
            }
          : {}),
        empCode: empCode.trim(),
        ...(version ? { expectedVersion: version } : {}),
        rows: rows.map((r) => ({
          grCode: r.grCode,
          touch: r.touch,
          taxPct: r.taxPct,
          rate: r.rate,
          taxRate: r.taxRate,
          prRate: r.prRate,
        })),
      });
      // MS_RATE.cs:2007: the desktop's own text, character for character.
      setMsg({ kind: 'ok', text: 'Data Are Saved.' });
      window.dispatchEvent(new Event(DAILY_RATE_CHANGED));
      if (openedForToday()) return router.replace('/dashboard');
      clearData();
    } catch (err) {
      setMsg({ kind: 'err', text: saveFailureText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function removeDay() {
    // B377: the delete right refuses before the question (MS_RATE.cs:2100-2103).
    const refuse = (text: string) => setMsg({ kind: 'err', text });
    if (!confirmVoucherDelete({ canDelete, rightsKnown }, refuse, undefined, DELETE_DAY_QUESTION))
      return;
    setBusy(true);
    try {
      await del(
        `/daily-rate?date=${encodeURIComponent(date)}&expectedVersion=${encodeURIComponent(version)}`,
      );
      // MS_RATE.cs:2107: only CLEAR_DATA, no message.
      setMsg(null);
      window.dispatchEvent(new Event(DAILY_RATE_CHANGED));
      clearData();
    } catch (err) {
      setMsg({ kind: 'err', text: errText(err, 'delete failed') });
    } finally {
      setBusy(false);
    }
  }

  async function openList() {
    try {
      setDays(await get<Day[]>('/daily-rate/dates'));
    } catch (err) {
      setMsg({ kind: 'err', text: errText(err, 'failed to list') });
    }
  }

  const rateInput = (key: RateBox, label: string) => (
    <div className="field">
      <label htmlFor={`daily-rate-${key}`}>{label}</label>
      <input
        id={`daily-rate-${key}`}
        value={header[key]}
        inputMode="decimal"
        maxLength={6} // MS_RATE.cs:1148, :1165, :1254-1311
        onChange={(e) => setH(key, e.target.value)}
        onKeyDown={enter(key)}
        readOnly={loading}
        style={{ width: 130, textAlign: 'right' }}
      />
    </div>
  );

  return (
    <div className="desk-form" ref={screenRef} onKeyDown={onScreenKeyDown}>
      <h1>Rate Master</h1>
      <RateTicker />
      {msg && (
        <div
          className={`msg ${msg.kind}`}
          role={msg.kind === 'err' ? 'alert' : undefined}
          style={{ whiteSpace: 'pre-line' }}
        >
          {msg.text}
        </div>
      )}
      <form className="panel rate-form" onSubmit={submit} aria-busy={loading}>
        <div className="row">
          <div className="field">
            <div
              style={{ display: 'contents' }}
              onBlur={() => {
                if (date && !rows.length && !busy) void load(date);
              }}
              onKeyDown={(e) => {
                if (e.key === 'F1' && !e.ctrlKey) {
                  e.preventDefault();
                  void openList();
                }
              }}
            >
              {/* B31, MS_RATE.cs:2286-2300: Enter reads the day (SetDate) and sends TAB, to the Gold Rate box; a date the
                  box cannot read keeps the cursor. */}
              <DesktopDateInput
                id="daily-rate-date"
                label="Vch Date"
                value={date}
                coYear={coYear}
                inputRef={dateInput}
                onChange={setDate}
                onAdvance={() => focusLater(() => document.getElementById('daily-rate-goldRate'))}
              />
            </div>
          </div>
          <div className="field">
            <label>&nbsp;</label>
            {/* BtnF1 is out of the desktop's tab sequence (TabIndex 1166): Tab and Enter pass over it. */}
            <button type="button" tabIndex={-1} onClick={() => void openList()}>
              F1
            </button>
          </div>
          {rateInput('goldRate', 'Gold Rate 10gm')}
          {foreign && rateInput('prGoldRate', 'Gold Purc 10gm')}
          {rateInput('silverRate', 'Silver Rate 1Kg')}
          {foreign && rateInput('prSilverRate', 'Silver Purc 1Kg')}
          {foreign && rateInput('goldOzRate', 'Gold USD Pr Oz')}
          {foreign && rateInput('silverOzRate', 'Silver USD Pr Oz')}
          <div className="field rate-employee">
            <label>Employee</label>
            <LookupPicker
              entity="employees"
              value={empCode}
              onChange={(code) => {
                setEmpCode(code);
                setEmpName('');
              }}
              onPick={(picked) => setEmpName(String(picked.name || ''))}
              ariaLabel="Employee"
              maxLength={3}
              resolveTypedCode
              readOnly={loading}
            />
            {empName && (
              <span className="muted" style={{ fontSize: 12 }}>
                {empName}
              </span>
            )}
          </div>
        </div>
        {days && (
          <div className="panel" aria-label="Saved days">
            <table className="grid">
              <thead>
                <tr>
                  <th>Vch Date</th>
                  <th>User</th>
                  <th className="num">Gold Rate 10gm</th>
                  <th className="num">Silver Rate 1Kg</th>
                  <th>
                    <span className="muted">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.date}>
                    <td>{formatDesktopDate(d.date)}</td>
                    <td>{d.mainUser}</td>
                    <td className="num">{d.goldRate.toFixed(2)}</td>
                    <td className="num">{d.silverRate.toFixed(2)}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => {
                          setDays(null);
                          setDate(d.date);
                        }}
                      >
                        Open {formatDesktopDate(d.date)}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <table className="grid" style={{ marginTop: 10 }}>
          <thead>
            <tr>
              <th>Sr.</th>
              <th>GrCode</th>
              <th>GrName</th>
              <th className="num">Touch</th>
              <th className="num">Tax%</th>
              <th className="num">Rate10gm</th>
              <th className="num">TaxRate</th>
              <th className="num">PrTouch</th>
              <th className="num">PrRate</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const cell = (key: RateColumn, label: string) => (
                <td className="num">
                  <input
                    ref={(input) => {
                      const id = `${i}:${key}`;
                      if (input) gridInputs.current.set(id, input);
                      else gridInputs.current.delete(id);
                    }}
                    onKeyDown={(e) => {
                      if (loading) return;
                      // MS_RATE.cs:2178-2259: Enter at columns 5/8 advances rows to column 5.
                      const keys: (keyof Row)[] = [
                        'touch',
                        'taxPct',
                        'rate',
                        'taxRate',
                        'prTouch',
                        'prRate',
                      ];
                      let row = i;
                      let column = keys.indexOf(key);
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        saveButton.current?.focus();
                        return;
                      }
                      if (e.key === 'Enter') {
                        if (key === 'rate' || key === 'prRate') {
                          if (i === rows.length - 1) {
                            e.preventDefault();
                            saveButton.current?.focus();
                            return;
                          }
                          row++;
                          column = 2;
                        } else column++;
                      } else if (e.key === 'ArrowRight') column++;
                      else if (e.key === 'ArrowLeft') column--;
                      else if (e.key === 'ArrowDown') row++;
                      else if (e.key === 'ArrowUp') row--;
                      else return;
                      e.preventDefault();
                      const input = gridInputs.current.get(
                        `${Math.max(0, Math.min(rows.length - 1, row))}:${keys[Math.max(0, Math.min(keys.length - 1, column))]}`,
                      );
                      input?.focus();
                      input?.select();
                    }}
                    aria-label={`${label} ${r.grCode}`}
                    value={editing?.id === `${i}:${key}` ? editing.text : cellText(r, key)}
                    inputMode="decimal"
                    // The cell takes the text it shows, so the keys that follow replace or extend it as typed.
                    onFocus={() => setEditing({ id: `${i}:${key}`, text: cellText(r, key) })}
                    onBlur={() =>
                      setEditing((current) => (current?.id === `${i}:${key}` ? null : current))
                    }
                    onChange={(e) => {
                      // MS_RATE.cs:1513-1530: purchase touch is displayed but never committed.
                      if (key === 'prTouch') return;
                      setEditing({ id: `${i}:${key}`, text: e.target.value });
                      setCell(i, key, e.target.value);
                    }}
                    readOnly={loading || key === 'prTouch'}
                    style={{ width: 100, textAlign: 'right' }}
                  />
                </td>
              );
              return (
                <tr key={r.grCode}>
                  <td className="c">{i + 1}</td>
                  <td>{r.grCode}</td>
                  <td>{r.grName}</td>
                  {cell('touch', 'Touch')}
                  {cell('taxPct', 'Tax%')}
                  {cell('rate', 'Rate10gm')}
                  {cell('taxRate', 'TaxRate')}
                  {cell('prTouch', 'PrTouch')}
                  {cell('prRate', 'PrRate')}
                </tr>
              );
            })}
          </tbody>
        </table>
        <ActionBar
          lead={
            <span className="muted">
              {rows.length} group(s) with a touch{exists ? ' · saved day' : ''}
            </span>
          }
          busy={busy}
          saving={busy}
          saveRef={saveButton}
          saveDisabled={loading || !rows.length}
          onPrint={() => {
            // BtnPrint_Click (MS_RATE.cs:1834-1865): without the Print right only the message; no rate is asked for.
            if (!canPrint) setMsg({ kind: 'err', text: NO_PRINT_RIGHTS });
            else openDocument(`/api/daily-rate/print?date=${encodeURIComponent(date)}&format=html`);
          }}
          onCancel={() => {
            // BtnCancel_Click = CLEAR_DATA (MS_RATE.cs:2116-2119): empty until the date is left.
            setMsg(null);
            clearData();
          }}
          onDelete={exists ? () => void removeDay() : undefined}
          onExit={() => router.back()}
        />
      </form>
    </div>
  );
}
