'use client';
import { round, toIsoDate } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { ActionBar } from '../../../../components/ActionBar';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { post, put, get, del, ApiError } from '../../../../lib/api';
import { BookSelect } from '../../../../components/BookSelect';
import { LookupPicker } from '../../../../components/LookupPicker';
import { VoucherList } from '../../../../components/VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { ContraStepButtons } from '../../../../components/ContraStepButtons';
import { useContraClock, ContraClockBoxes } from '../../../../components/ContraClock';
import { AcBalanceLabel } from '../../../../components/AcBalanceLabel';
import { useVoucherPrint, VoucherPrintPanel } from '../../../../components/VoucherPrintPanel';
import { todayLocal } from '../../../../lib/localDate';
import { focusLabel, rowOfFocus } from '../../../../lib/gridFocus';
import { contraTyped, fineEnter, plainEnter, type FineColumn } from '../../../../lib/contraKeys';
import { DELETE_QUESTION, DELETE_SUCCESS, numberAfterSave } from '../../../../lib/cashBankEntry';
import { fetchCanPrint } from '../../../../lib/formRights';
import { useVoucherDelete } from '../../../../lib/cashBankDelete';
import { closeZoomed, openedByZoom } from '../../../../lib/voucherZoom';
import { renumberNotice } from '../../../../lib/voucherRenumber';
import { gridArrow } from '../../../../lib/gridArrow';
import { companyFlag, useCompanySettings } from '../../../../lib/companySettings';
import { PrintMenu } from '../../../../components/WholesalePrintBar';
import { useProposedEmployee } from '../../../../components/PurchaseVoucherHelps';
import { useNextVoucherNo } from '../../../../lib/cashBankNextNumber';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useVoucherNoBox } from '../../../../lib/voucherNoBox';

/** Desktop "Contra Entry" opens with `CurBookHelp("CONTRA")` (MDI_FORM.cs:8100-8111). */
const CONTRA_MAIN_BOOKS = ['CONTRA'];

type Side = 'DR' | 'CR';
type Row = { acCode: string; acName: string; itDesc: string; amount: string };
type F1Row = {
  vchNo: string;
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  crAmt: number;
  drAmt: number;
};
const blankRow = (): Row => ({ acCode: '', acName: '', itDesc: '', amount: '' });
const opposite = (side: Side): Side => (side === 'DR' ? 'CR' : 'DR');
/** Row 1 holds its own side (DR by default); every later row takes the other one (TR_CONTRA.cs:1538, :1630). */
const sideOf = (first: Side, index: number): Side => (index === 0 ? first : opposite(first));

/**
 * Contra Entry (TR_CONTRA): a grid of accounts. Row 1 is the main account, DR by default; every later row takes the
 * other side and its side cell is read-only (TR_CONTRA.cs:1530-1545, :1630). The CrAmt cell of a DR row and the DrAmt
 * cell of a CR row are read-only (:1643-1661). The totals row sums both columns as "0.00" (:1516); the server refuses
 * unequal totals with the desktop message (:2694), and the screen says nothing before. Time and Day are read-only boxes the cursor never visits (:1126-1143; U212).
 * Keys: Enter in the date enters grid row 1, column 1 (:3247-3281) and Enter there goes on to AcCode (:2032-2075; U212),
 * Enter in the amount of the last row adds a row (:2055), Ctrl+D blanks a row after asking (:1814), Esc closes an
 * untouched screen or goes to the employee box (:2978), F1 in the voucher number box lists the book (:3135), < and >
 * open the previous and the next voucher (:3283-3342; U214). A saved voucher is printed at once (:2902), and CLEAR_DATA
 * follows every save, an edit included, every Delete and Cancel: the next number stands in Voucher No with the cursor,
 * the date is the software date again (:2349-2418; U242). Every key typed
 * in a name or narration is upper-cased and the apostrophe refused (TR_CONTRA_KeyPress, :2621-2633; U107). The arrows
 * move from cell to cell (:1842-1916). A save of a voucher the Ledger Report's zoom opened closes the screen without a
 * print (:2891-2895).
 */
export default function ContraPage() {
  const { coYear } = useBusinessScope();
  const router = useRouter();
  const [coBook, setCoBook] = useState('');
  const [firstSide, setFirstSide] = useState<Side>('DR');
  const [rows, setRows] = useState<Row[]>([blankRow()]);
  const [vchDate, setVchDate] = useState(todayLocal());
  const { time, restart: restartClock, show: showClock } = useContraClock('/contra/clock');
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  // `updated`: the save was an edit of a voucher, which the cleared form no longer shows (CLEAR_DATA, U242).
  const [res, setRes] = useState<{
    vchNo: number;
    updated?: boolean;
    notice?: string;
    emptied?: boolean;
  } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [loadedVch, setLoadedVch] = useState('');
  const [version, setVersion] = useState('');
  // What Delete checks before it asks (TR_CONTRA.cs:2951-2957), from the voucher read.
  const [facts, setFacts] = useState({ lockDate: '', userDelete: false, hiddenNo: '' });
  const deletion = useVoucherDelete('Cash / Bank/Contra', '/contra', coBook);
  const [showHidden, setShowHidden] = useState(false);
  const [printMenu, setPrintMenu] = useState(false);
  const settings = useCompanySettings();
  const vchNoRef = useRef<HTMLInputElement>(null); // the < and > buttons press Down and Up in it (U214)
  // Voucher No: the screen's numbers (the next one, an opened voucher) and the operator's; a late next-number answer never
  // replaces a typed number or an open voucher's (lib/voucherNoBox).
  const numberBox = useVoucherNoBox(vchNoRef);
  const voucherLookup = numberBox.value;
  // The box is read-only until a double click (tVchNo_DoubleClick, TR_CONTRA.cs:3204-3206) and again once the form clears
  // (:2371) or a voucher is shown. Its keys (F1, Up, Down, Enter) work either way.
  const [numberOpen, setNumberOpen] = useState(false);
  // mDay is written when the form clears and when a voucher is shown, not when another date is typed (:2369, :2448).
  const [dayDate, setDayDate] = useState(() => vchDate);
  // U242: the number the next save takes, which CLEAR_DATA writes into Voucher No as its value and focuses
  // (TR_CONTRA.cs:2396-2404, :2417). Blank until the first answer; while a voucher is open the box holds that voucher.
  const [nextNo, setNextNo, rereadNextNo] = useNextVoucherNo(
    'CONTRA_DATA',
    coBook,
    loadedVch,
    res?.vchNo,
  );
  // Bumped when the cursor goes to Voucher No, once the box has its new value (CLEAR_DATA ends with tVchNo.Focus(),
  // TR_CONTRA.cs:2417; U242).
  const [focusTick, setFocusTick] = useState(0);
  // CLEAR_DATA writes the next number into Voucher No whenever it is known and no voucher is open (TR_CONTRA.cs:2396-2404;
  // U242). The number stays selected, as when the cursor arrives in a box, so the operator can type over it.
  // The answer is offered: a number typed or a voucher opened while it was on its way stays.
  const { offer } = numberBox;
  useEffect(() => {
    if (!loadedVch && nextNo) offer(nextNo);
  }, [nextNo, loadedVch, offer]);
  useEffect(() => {
    if (!focusTick) return;
    vchNoRef.current?.focus();
    vchNoRef.current?.select();
  }, [focusTick]);
  const [f1, setF1] = useState<F1Row[] | null>(null);
  // The grid row the cursor is on: its account's balance is the LOpAmt label (TR_CONTRA.cs:1975-2025).
  const [activeRow, setActiveRow] = useState(0);
  // TR_CONTRA.BtnPrint_Click (:2995-3004): the print needs the print right; the preview is shown in the page.
  const voucherPrint = useVoucherPrint('/contra', coBook);
  const n = (v: string) => Number(v || 0);
  const cell = (v: string) => round(n(v), 2);
  const total = (side: Side) =>
    round(
      rows.reduce((sum, r, i) => (sideOf(firstSide, i) === side ? sum + cell(r.amount) : sum), 0),
      2,
    );
  const setRow = (i: number, patch: Partial<Row>) => {
    setTouched(true);
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  const addRow = () => setRows((rs) => [...rs, blankRow()]);

  // CLEAR_DATA puts the user's own employee in the box when Employee as User is on (TR_CONTRA.cs:2388-2391).
  const [blankForm, setBlankForm] = useState(0);
  useProposedEmployee('/contra', blankForm, (code, name) => {
    if (loadedVch) return;
    setEmpCode((held) => held || code);
    setEmpName((held) => held || name);
  });

  /** Ctrl+D (TR_CONTRA.cs:1814-1828): ask, blank the row's cells, then say it takes effect on save. */
  function blankRowAt(i: number) {
    if (!window.confirm('This Row Record will Removed permantley ?')) return;
    setRow(i, blankRow());
    window.alert('Please Save This Voucher Then Effect....');
  }

  /**
   * CLEAR_DATA (TR_CONTRA.cs:2349-2418), the one routine behind a save, Delete and Cancel: every box blank, Vch Date
   * back to the software date (:2363-2365), Time now (:2367-2368), the grid blank, Employee blank, no voucher open.
   * Save keeps the banner and the print; Delete and Cancel clear those too.
   */
  function clearEntry() {
    setLoadedVch('');
    setFacts({ lockDate: '', userDelete: false, hiddenNo: '' });
    setBlankForm((n) => n + 1);
    setVersion('');
    setFirstSide('DR');
    setRows([blankRow()]); // Rows = 2, the heading and row 1 (:1417, :1467)
    setEmpCode('');
    setEmpName('');
    setVchDate(todayLocal());
    setDayDate(todayLocal());
    setNumberOpen(false);
    restartClock();
    setTouched(false);
    setActiveRow(0);
  }

  function resetForm() {
    clearEntry();
    numberBox.write(nextNo);
    rereadNextNo(); // CLEAR_DATA takes MAX(VCH_NO) + 1 afresh
    setRes(null);
    setErr('');
    voucherPrint.clear();
    setFocusTick((tick) => tick + 1);
  }

  async function loadContra(vchNo: string): Promise<boolean> {
    setErr('');
    setRes(null);
    voucherPrint.clear();
    try {
      const d = await get<any>(
        `/contra/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(coBook)}`,
      );
      setLoadedVch(String(d.voucherNo ?? vchNo));
      numberBox.show(String(d.voucherNo ?? vchNo));
      setVersion(String(d.version ?? ''));
      setFacts({
        lockDate: String(d.lockDate ?? ''),
        userDelete: d.userDelete === true,
        hiddenNo: String(d.hiddenVoucherNo ?? ''),
      });
      const lines: any[] = d.lines ?? [];
      setFirstSide(String(lines[0]?.crdr).toUpperCase() === 'CR' ? 'CR' : 'DR');
      setRows(
        lines.map((l: any) => ({
          acCode: String(l.acCode ?? ''),
          acName: String(l.acName ?? ''),
          itDesc: String(l.itDesc ?? ''),
          amount: Number(l.amount ?? 0).toFixed(2),
        })),
      );
      setEmpCode(String(d.empCode ?? ''));
      setEmpName('');
      const savedDate = toIsoDate(d.vchDate ?? todayLocal());
      setVchDate(savedDate);
      setDayDate(savedDate);
      setNumberOpen(false);
      setActiveRow(0);
      // The box shows the clock the voucher was saved with (:2447-2449), and the label reads the balance before it.
      showClock(String(d.vchTime ?? ''));
      setTouched(false);
      setF1(null);
      return true;
    } catch (e) {
      const said =
        e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed to load';
      // DISPLAY_DATA finds no such voucher: a new entry, cursor in the date (TR_CONTRA.cs:2599-2602). The save still
      // takes the book's next number and says so when it is not the one shown.
      if (/contra voucher not found/.test(String(said))) {
        if (loadedVch) clearEntry();
        return true;
      }
      setErr(said);
      return false;
    }
  }

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (TR_CONTRA tVchNo_KeyDown).
  const numberKeys = useVoucherNumberKeys({
    table: 'CONTRA_DATA',
    book: coBook,
    value: voucherLookup,
    // The number the next save takes is no saved voucher: DISPLAY_DATA finds none and moves on to the date, so Enter
    // on it is a new entry, not a "voucher not found" (U242).
    open: async (vchNo) => (Number(vchNo) === Number(nextNo) ? true : loadContra(vchNo)),
    fresh: resetForm,
    zoom: setCoBook, // the Ledger Report's zoom: RP_LEDR.cs:10781, TR_CONTRA.cs:3113-3120
  });

  // F1 (TR_CONTRA.BtnF1_Click, TR_CONTRA.cs:3135): the book's vouchers, one line per voucher, account and description.
  useEffect(() => {
    if (!numberKeys.listKey || !coBook) return;
    void get<F1Row[]>(`/contra/list?coBook=${encodeURIComponent(coBook)}`)
      .then(setF1)
      .catch((e) =>
        setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed'),
      );
  }, [numberKeys.listKey, coBook]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setRes(null);
    if (!coBook) {
      setErr('select the configured contra book first');
      return;
    }
    setBusy(true);
    try {
      // The whole grid goes up in screen order: row 1 is positional and blank later rows are skipped by the server.
      const payload = {
        coBook,
        vchDate,
        empCode: empCode.trim() || undefined,
        // A create stores the clock its form opened with (VCH_TIME = date + mTime, :2800-2801); an edit keeps the saved one.
        ...(loadedVch ? { expectedVersion: version } : time ? { vchTime: time } : {}),
        lines: rows.map((r, i) => ({
          crdr: sideOf(firstSide, i),
          acCode: r.acCode.trim(),
          acName: r.acName.slice(0, 50) || undefined,
          itDesc: r.itDesc || undefined,
          amount: n(r.amount),
        })),
      };
      const shown = loadedVch ? '' : voucherLookup;
      const saved = loadedVch
        ? await put<{ vchNo: number; version?: string; emptied?: boolean }>(
            `/contra/${encodeURIComponent(loadedVch)}`,
            payload,
          )
        : await post<{ vchNo: number; emptied?: boolean }>('/contra', payload);
      // FormVchNo: a voucher the Ledger Report opened closes the form after its save, without a print (:2891-2895).
      if (openedByZoom()) return closeZoomed(router);
      // An opened voucher saved with both totals 0 is gone (:2739-2740): there is nothing to print. A new one was not
      // written, and the form clears without a word (U329).
      if (saved.emptied) {
        resetForm();
        if (!loadedVch) return;
        return setRes(saved);
      }
      const savedNo = String(saved.vchNo).padStart(5, '0');
      // TR_CONTRA.cs:2713-2724: another user took the number shown; the desktop's words, once saved.
      const notice = renumberNotice(shown, savedNo, 'changed') ?? undefined;
      setRes({ ...saved, updated: !!loadedVch, notice });
      // CLEAR_DATA runs after every save, an edit included (TR_CONTRA.cs:2902, :2349-2418; U242): the book's next
      // number goes into Voucher No as its value and takes the cursor (:2396-2404, :2417), the date is the software
      // date again, the grid is blank. The banner stays and the print follows.
      const next = numberAfterSave({ vchNo: saved.vchNo, edited: !!loadedVch }, nextNo);
      clearEntry();
      setNextNo(next);
      numberBox.write(next);
      setFocusTick((tick) => tick + 1);
      await voucherPrint.print(savedNo); // TR_CONTRA.cs:2902
    } catch (e) {
      setErr(
        e instanceof ApiError
          ? e.body?.message || e.body?.detail || e.body?.error || e.message
          : 'failed',
      );
    } finally {
      setBusy(false);
    }
  }

  /** BtnPrint_Click: the print right, then MS_PRINT (TR_CONTRA.cs:2995-3005). */
  async function openPrintMenu() {
    if (await fetchCanPrint('Cash / Bank/Contra')) setPrintMenu(true);
    else voucherPrint.deny();
  }

  async function removeContra() {
    if (!loadedVch) return;
    // TR_CONTRA.cs:2951-2959: the Lock Date, then the delete right, and only then the question.
    const refusal = deletion.refusal({ ...facts, vchDate });
    if (refusal) return setErr(refusal);
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/contra/${encodeURIComponent(loadedVch)}?coBook=${encodeURIComponent(coBook)}&expectedVersion=${encodeURIComponent(version)}`,
      );
      resetForm();
      window.alert(DELETE_SUCCESS); // TR_CONTRA.cs:2969
    } catch (e) {
      setErr(deletion.errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Enter in an amount cell (TEXT_ENTRY_KeyDown, TR_CONTRA.cs:2032-2068), the same rule as Fine Jv's fine cells (lib/contraKeys
   * fineEnter): every row walks CrAmt then DrAmt, the other side's cell being a read-only 0.00 the cursor still stops in (U264);
   * the row's own cell holding zero keeps the focus (:2033-2043); DrAmt of the last row adds a row (:2044-2060) and DrAmt
   * of another row goes to the next row's account (:2061-2067).
   */
  function amountKey(e: React.KeyboardEvent<HTMLInputElement>, i: number, column: FineColumn) {
    if (!plainEnter(e)) return;
    e.preventDefault();
    const side = sideOf(firstSide, i);
    const action = fineEnter({
      side,
      column,
      value: n(rows[i]!.amount),
      lastRow: i === rows.length - 1,
    });
    if (action === 'stay') return;
    if (action === 'advance') {
      // On to DrAmt of the same row: the row's own amount (a DR row) or the read-only 0.00 (a CR row).
      focusLabel(side === 'DR' ? `Amount row ${i + 1}` : `DrAmt row ${i + 1}`);
      return;
    }
    if (action === 'append') addRow();
    window.setTimeout(() => focusLabel(`Account row ${i + 2}`), 0);
  }

  /** Esc (TR_CONTRA.cs:2978-2991): an untouched screen closes; otherwise commit the cell and go to the employee box. */
  function formKey(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (!touched) router.push('/');
    else focusLabel('Employee');
  }

  return (
    <div>
      {/* lblBook_DoubleClick shows tHdVchNo, the hidden identity (TR_CONTRA.cs:3414). */}
      <h1 onDoubleClick={() => setShowHidden(true)}>
        Contra Entry
        {showHidden && facts.hiddenNo && (
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
            <input aria-label="Hidden voucher No" value={facts.hiddenNo} readOnly tabIndex={-1} />
          </span>
        )}
      </h1>
      <form onSubmit={submit} onKeyDown={formKey}>
        <div className="panel">
          <div className="row">
            <div className="field">
              <label>Voucher No</label>
              <input
                ref={vchNoRef}
                aria-label="Voucher No"
                value={voucherLookup}
                // The form opens with the cursor here although the box is locked (TR_CONTRA.cs:2417).
                data-initial-focus
                readOnly={!numberOpen}
                onDoubleClick={() => setNumberOpen(true)}
                onChange={(e) => numberBox.type(e.target.value)}
                onKeyDown={numberKeys.onKeyDown}
                placeholder={nextNo || '00001'}
                style={{ width: 90 }}
              />
              <VoucherNumberNote note={numberKeys.note} />
            </div>
            <div className="field">
              <label>Book</label>
              <BookSelect value={coBook} onChange={setCoBook} mainBooks={CONTRA_MAIN_BOOKS} />
            </div>
            <div className="field">
              {/* mVchDate_KeyDown (TR_CONTRA.cs:3247-3281; U212): Enter completes the date (SetDate) and then enters grid
                  row 1, column 1, the Cr/Dr cell. Day, Time and Employee are not on the way (Esc goes to Employee). A
                  date the box cannot read keeps the cursor here (DC_Main.SetDate sets RongDate, :3267-3269). */}
              <label htmlFor="contra-vch-date">Date</label>
              <DesktopDateInput
                bare
                id="contra-vch-date"
                label="Voucher date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={(iso) => {
                  setTouched(true);
                  setVchDate(iso);
                }}
                onAdvance={() => focusLabel('Dr/Cr row 1')}
              />
            </div>
            <ContraClockBoxes time={time} date={dayDate} />
            <div className="field" style={{ flex: 2 }}>
              <label>Employee</label>
              <LookupPicker
                entity="employees"
                value={empCode}
                onChange={(code) => {
                  setTouched(true);
                  setEmpCode(code);
                  setEmpName('');
                }}
                onPick={(picked) => setEmpName(String(picked.name || ''))}
                ariaLabel="Employee"
                placeholder="search employees…"
                resolveTypedCode
                required
              />
              {empName && (
                <span className="muted" style={{ fontSize: 12 }}>
                  {empName}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="panel" style={{ overflow: 'auto' }}>
          <div style={{ marginBottom: 6 }}>
            <AcBalanceLabel
              acCode={rows[activeRow]?.acCode ?? ''}
              date={vchDate}
              time={loadedVch ? time : ''}
              unit="amount"
            />
          </div>
          <table className="grid">
            <thead>
              <tr>
                <th>Sr</th>
                <th>Cr/Dr</th>
                <th>AcCode</th>
                <th>Ac Name</th>
                <th>It Desc</th>
                <th className="num">CrAmt</th>
                <th className="num">DrAmt</th>
                <th></th>
              </tr>
            </thead>
            <tbody
              onFocusCapture={(e) => rowOfFocus(e.target, setActiveRow)}
              onKeyDown={(e) => {
                // Ctrl+D blanks the row from any of its cells (TR_CONTRA.cs:1814-1828).
                if (e.ctrlKey && e.key.toLowerCase() === 'd') {
                  e.preventDefault();
                  rowOfFocus(e.target, blankRowAt);
                } else gridArrow(e);
              }}
            >
              {rows.map((r, i) => {
                const side = sideOf(firstSide, i);
                const ownColumn: FineColumn = side === 'CR' ? 'cr' : 'dr';
                const amountInput = (
                  <input
                    aria-label={`Amount row ${i + 1}`}
                    value={r.amount}
                    inputMode="decimal"
                    maxLength={10}
                    onChange={(e) => setRow(i, { amount: e.target.value })}
                    onBlur={() =>
                      r.amount !== '' && Number.isFinite(n(r.amount))
                        ? setRow(i, { amount: cell(r.amount).toFixed(2) })
                        : undefined
                    }
                    onKeyDown={(e) => amountKey(e, i, ownColumn)}
                    style={{ width: 120, textAlign: 'right' }}
                  />
                );
                // The other side's cell: read-only 0.00, but a stop of the Enter walk (TR_CONTRA.cs:1643-1661, :2070-2075; U264).
                const zeroCell = (column: FineColumn) => (
                  <input
                    aria-label={`${column === 'cr' ? 'CrAmt' : 'DrAmt'} row ${i + 1}`}
                    value="0.00"
                    readOnly
                    className="muted"
                    onKeyDown={(e) => amountKey(e, i, column)}
                    style={{ width: 120, textAlign: 'right' }}
                  />
                );
                return (
                  <tr key={i}>
                    <td className="c">{i + 1}</td>
                    <td>
                      {i === 0 ? (
                        <select
                          aria-label="Dr/Cr row 1"
                          value={firstSide}
                          onChange={(e) => {
                            setTouched(true);
                            setFirstSide(e.target.value === 'CR' ? 'CR' : 'DR');
                          }}
                          onKeyDown={(e) => {
                            // Cr/Dr is a cell of the desktop grid: Enter goes on to AcCode (TR_CONTRA.cs:2032-2075; U212).
                            if (!plainEnter(e)) return;
                            e.preventDefault();
                            focusLabel('Account row 1');
                          }}
                        >
                          <option value="DR">DR</option>
                          <option value="CR">CR</option>
                        </select>
                      ) : (
                        <input
                          aria-label={`Dr/Cr row ${i + 1}`}
                          value={side}
                          readOnly
                          style={{ width: 48 }}
                        />
                      )}
                    </td>
                    <td>
                      <LookupPicker
                        entity="accounts"
                        newAccountGroup="" // TR_CONTRA.cs:1957-1963: the group is the operator's
                        value={r.acCode}
                        onChange={(v) => setRow(i, { acCode: v })}
                        onPick={(picked) => setRow(i, { acName: String(picked.name || '') })}
                        ariaLabel={`Account row ${i + 1}`}
                        required
                        style={{ width: 180 }}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Name row ${i + 1}`}
                        value={r.acName}
                        maxLength={50}
                        onChange={(e) => setRow(i, { acName: contraTyped(e.target.value) })}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Narration row ${i + 1}`}
                        value={r.itDesc}
                        maxLength={150}
                        onChange={(e) => setRow(i, { itDesc: contraTyped(e.target.value) })}
                      />
                    </td>
                    <td className="num" data-cell={`cr-${i + 1}`}>
                      {side === 'CR' ? amountInput : zeroCell('cr')}
                    </td>
                    <td className="num" data-cell={`dr-${i + 1}`}>
                      {side === 'DR' ? amountInput : zeroCell('dr')}
                    </td>
                    <td>
                      {rows.length > 2 && (
                        <button
                          type="button"
                          className="ghost"
                          aria-label={`Remove row ${i + 1}`}
                          onClick={() => blankRowAt(i)}
                        >
                          ×
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>
                  Total :
                </td>
                <td className="num" style={{ fontWeight: 600 }}>
                  <span aria-label="Total CrAmt">{total('CR').toFixed(2)}</span>
                </td>
                <td className="num" style={{ fontWeight: 600 }}>
                  <span aria-label="Total DrAmt">{total('DR').toFixed(2)}</span>
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
          <ActionBar
            lead={
              <>
                <ContraStepButtons numberBox={vchNoRef} disabled={busy} />
                <button type="button" className="ghost" onClick={addRow}>
                  + Add line
                </button>
              </>
            }
            busy={busy}
            saving={busy}
            saveDisabled={!coBook}
            saveLabel={loadedVch ? `Update #${loadedVch}` : 'Save'}
            onPrint={loadedVch ? () => void openPrintMenu() : undefined}
            onCancel={resetForm}
            onDelete={loadedVch ? () => void removeContra() : undefined}
            onExit={() => router.push('/')}
          />
        </div>
      </form>
      {err && <div className="msg err">{err}</div>}
      {res && (
        <div className="panel">
          <div className="msg ok">
            {res.emptied
              ? `Voucher #${res.vchNo} was saved without rows and is deleted`
              : `Contra ${res.updated ? 'updated' : 'posted'} — Voucher #${res.vchNo}`}
          </div>
          {res.notice && <div className="msg">{res.notice}</div>}
        </div>
      )}
      {/* BtnPrint_Click opens MS_PRINT: a copy per ticked box, each with its caption (TR_CONTRA.cs:3005-3088). */}
      {printMenu && (
        <PrintMenu
          duplicate={companyFlag(settings, 'DUP_PRINT', 'N')}
          onPrint={(copies) => void voucherPrint.print(loadedVch, copies)}
          onView={() => void voucherPrint.print(loadedVch)}
          onExit={() => setPrintMenu(false)}
        />
      )}
      <VoucherPrintPanel title="Contra voucher print" print={voucherPrint} />
      {f1 && (
        <div className="panel" data-f1-list style={{ overflow: 'auto' }}>
          <table className="grid">
            <thead>
              <tr>
                <th>Vch No</th>
                <th>Vch Date</th>
                <th>Party Name</th>
                <th>Vch Desc</th>
                <th>User</th>
                <th className="num">CrAmt</th>
                <th className="num">DrAmt</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {f1.map((r, i) => (
                <tr key={`${r.vchNo}-${i}`}>
                  <td>{r.vchNo}</td>
                  <td>{r.vchDate}</td>
                  <td>{r.partyName}</td>
                  <td>{r.vchDesc}</td>
                  <td>{r.user}</td>
                  <td className="num">{r.crAmt.toFixed(2)}</td>
                  <td className="num">{r.drAmt.toFixed(2)}</td>
                  <td>
                    <button type="button" onClick={() => void loadContra(r.vchNo)}>
                      Load
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {coBook && (
        <VoucherList
          table="CONTRA_DATA"
          book={coBook}
          onLoad={(vchNo) => void loadContra(vchNo)}
          printHref={(v) =>
            `/api/contra/${encodeURIComponent(v)}/print?coBook=${encodeURIComponent(coBook)}&format=html`
          }
          reloadKey={res?.vchNo}
        />
      )}
    </div>
  );
}
