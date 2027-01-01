'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import { closeToHome } from '../../../../lib/keptScreens';
import { toIsoDate, vbVal } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { ActionBar } from '../../../../components/ActionBar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useIdempotencyKey } from '../../../../lib/idempotencyKey';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { BookSelect } from '../../../../components/BookSelect';
import { VoucherList } from '../../../../components/VoucherList';
import { ContraStepButtons } from '../../../../components/ContraStepButtons';
import { useContraClock, ContraClockBoxes } from '../../../../components/ContraClock';
import { VoucherLinesHelp } from '../../../../components/VoucherLinesHelp';
import { readFineJvList, type FineJvF1Row } from '../../../../lib/fineJvList';
import { LookupPicker } from '../../../../components/LookupPicker';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { AcBalanceLabel } from '../../../../components/AcBalanceLabel';
import { useVoucherPrint, VoucherPrintPanel } from '../../../../components/VoucherPrintPanel';
import { todayLocal } from '../../../../lib/localDate';
import { focusLabel, focusLater, rowOfFocus } from '../../../../lib/gridFocus';
import { contraTyped, fineEnter, plainEnter, type FineColumn } from '../../../../lib/contraKeys';
import { DELETE_QUESTION, DELETE_SUCCESS, numberAfterSave } from '../../../../lib/cashBankEntry';
import { useVoucherDelete } from '../../../../lib/cashBankDelete';
import { fetchCanPrint } from '../../../../lib/formRights';
import { closeZoomed, openedByZoom } from '../../../../lib/voucherZoom';
import { renumberNotice } from '../../../../lib/voucherRenumber';
import { gridArrow } from '../../../../lib/gridArrow';
import {
  companyFlag,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../../../../lib/companySettings';
import { CompanySettingsAlert } from '../../../../components/CompanySettingsAlert';
import { PrintMenu } from '../../../../components/WholesalePrintBar';
import { useProposedEmployee } from '../../../../components/PurchaseVoucherHelps';
import { useNextVoucherNo } from '../../../../lib/cashBankNextNumber';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useVoucherNoBox } from '../../../../lib/voucherNoBox';

/** Desktop "Fine Jv Entry" opens TR_CONTRA with `CurBookHelp('FINE JV')` (MDI_FORM.cs:8360-8365). */
const FINE_JV_MAIN_BOOKS = ['FINE JV'];
const FORM = 'Cash / Bank/Fine JV (metal transfer)';

type Side = 'DR' | 'CR';
type Row = { crdr: Side; acCode: string; acName: string; itDesc: string; fine: string };
const blankRow = (crdr: Side): Row => ({ crdr, acCode: '', acName: '', itDesc: '', fine: '' });
const other = (side: Side): Side => (side === 'DR' ? 'CR' : 'DR');
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const f3 = (n: number) => r3(n).toFixed(3);
const NO_FACTS = { lockDate: '', userDelete: false, hiddenNo: '' };

/**
 * Fine Jv Entry (TR_CONTRA in FINE JV mode). The grid is the Contra grid with fine weights: row 1 is the main
 * account, DR by default, and a new row takes the other side (TR_CONTRA.cs:1530-1545). The CrFine and DrFine
 * columns show 0.000 (:1439-1446, :1509-1512) and their totals must agree before the server saves
 * (:2692-2697). Item Type (Gold/Silver) and Employee are the FINE JV header fields (:2329-2343, :1345).
 * Keys: Enter on Item Type enters grid row 1 (:3419-3429); only row 1's Cr/Dr is editable (:1625-1631); Enter walks CrFine
 * then DrFine through the read-only counterpart cell and, after the last row's DrFine, adds the next account row, and
 * DrFine of any other row goes straight to the next row's AcCode, past its read-only Cr/Dr (:2032-2068, :2061-2067; U243);
 * Esc leaves the cell and focuses Employee on a touched entry, and closes an untouched screen (:2974-2994; U243);
 * F1 in the voucher number box lists the book's vouchers with their summed CrFine and DrFine (:3135-3156); after every
 * save, an edit included, CLEAR_DATA runs — the next number in Vch No with the cursor, the software date again
 * (:2349-2418; U242). Every key typed in a description is upper-cased and the apostrophe refused (TR_CONTRA_KeyPress,
 * :2621-2633). The arrows move from cell to cell (:1842-1916) and Ctrl+D blanks a row (:1814-1828). A saved voucher is printed at once (:2897-2903, G101).
 */
function FineJvPage() {
  const { del, postCommand, put } = useScreenApi();
  const router = useRouter();
  const { lcCode, coYear } = useBusinessScope();
  const [coBook, setCoBook] = useState('');
  const [vchDate, setVchDate] = useState(todayLocal());
  const [metal, setMetal] = useState<'G' | 'S'>('G');
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [rows, setRows] = useState<Row[]>([blankRow('DR')]);
  // `updated`: the save was an edit of a voucher, which the cleared form no longer shows (CLEAR_DATA, U242).
  const [result, setResult] = useState<{ vchNo: number; updated?: boolean } | null>(null);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState('');
  const [loadedVch, setLoadedVch] = useState('');
  // What Delete checks before it asks (TR_CONTRA.cs:2951-2957) and the hidden number, from the voucher read.
  const [facts, setFacts] = useState(NO_FACTS);
  const deletion = useVoucherDelete(FORM, '/fine-jv', coBook);
  const [showHidden, setShowHidden] = useState(false);
  const [printMenu, setPrintMenu] = useState(''); // the voucher the Print Menu is open for
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const settings = settingsState.values;
  const vchNoRef = useRef<HTMLInputElement>(null); // the < and > buttons press Down and Up in it (U214)
  // Vch No: the screen's numbers (the next one, an opened voucher) and the operator's; a late next-number answer never
  // replaces a typed number or an open voucher's (lib/voucherNoBox).
  const numberBox = useVoucherNoBox(vchNoRef);
  const voucherLookup = numberBox.value;
  // The box is read-only until a double click (tVchNo_DoubleClick, TR_CONTRA.cs:3204-3206) and again once the form clears
  // (:2371) or a voucher is shown. Its keys (F1, Up, Down, Enter) work either way.
  const [numberOpen, setNumberOpen] = useState(false);
  // mDay is written when the form clears and when a voucher is shown, not when another date is typed (:2369, :2448).
  const [dayDate, setDayDate] = useState(() => vchDate);
  // U242: the number the next save takes, which CLEAR_DATA writes into Vch No as its value and focuses
  // (TR_CONTRA.cs:2396-2404, :2417). Blank until the first answer; while a voucher is open the box holds that voucher.
  const [nextNo, setNextNo, rereadNextNo] = useNextVoucherNo(
    'CONTRA_DATA',
    coBook,
    loadedVch,
    result?.vchNo,
  );
  // Bumped when the cursor goes to Vch No, once the box has its new value (CLEAR_DATA ends with tVchNo.Focus(),
  // TR_CONTRA.cs:2417; U242).
  const [focusTick, setFocusTick] = useState(0);
  // Esc leaves the grid and goes to Employee on a touched entry (TR_CONTRA_KeyDown, TR_CONTRA.cs:2974-2994; U243).
  const [touched, setTouched] = useState(false);
  const [f1, setF1] = useState<FineJvF1Row[] | null>(null);
  const command = useIdempotencyKey();
  // TR_CONTRA.BtnPrint_Click (:2995-3069): the print (FineJvBill) needs the print right; the preview is shown in the page.
  const voucherPrint = useVoucherPrint('/fine-jv', coBook);
  const { time, restart: restartClock, show: showClock } = useContraClock('/fine-jv/clock');
  // The grid row the cursor is on: its account's fine balance is the LOpAmt label (TR_CONTRA.cs:1975-2025).
  const [activeRow, setActiveRow] = useState(0);
  // LOpAmt: the money balance of the row the cursor comes to (MSG_RowColChange, TR_CONTRA.cs:3173-3191) and of row 1 of a
  // voucher just shown (:2478-2491); the fine once Enter took an account on that row (:1975-2023).
  const [fineRow, setFineRow] = useState<number | null>(null);
  const goToRow = (i: number) => {
    if (i !== activeRow) setFineRow(null);
    setActiveRow(i);
  };
  // G24: a reopened row 1 paired with rows on both sides shows Sum CrFine and Sum DrFine (TR_CONTRA.cs:2500-2513).
  const [bothSides, setBothSides] = useState(false);

  const n = (v: string) => vbVal(v); // Val(cell.Text), B338
  // CLEAR_DATA writes the next number into Vch No whenever it is known and no voucher is open (TR_CONTRA.cs:2396-2404;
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
  const sumOthers = (side: Side) =>
    r3(
      rows
        .slice(1)
        .filter((r) => r.crdr === side)
        .reduce((sum, r) => sum + n(r.fine), 0),
    );
  // The mirror records of a DR counter row carry Cr fine and those of a CR counter row carry Dr fine (:2800-2850).
  const rowOneCr = sumOthers('DR');
  const rowOneDr = sumOthers('CR');
  // Row 1 then follows the others: its own side holds the net, which is what a save sends.
  const shown: Row[] =
    bothSides && rows.length
      ? [
          {
            ...rows[0]!,
            crdr: rowOneDr - rowOneCr >= 0 ? 'DR' : 'CR',
            fine: f3(Math.abs(rowOneDr - rowOneCr)),
          },
          ...rows.slice(1),
        ]
      : rows;
  // A fine without an account counts in the totals (TR_CONTRA.cs:1505-1517), so it is sent too; the save refuses it.
  const filled = shown.filter((r) => n(r.fine) !== 0);
  const total = (side: Side) =>
    r3(shown.filter((r) => r.crdr === side).reduce((sum, r) => sum + n(r.fine), 0));
  // An opened voucher whose rows were all emptied is saved too: that removes it (TR_CONTRA.cs:2739-2740).
  const emptied = !!loadedVch && !shown.some((r) => n(r.fine) !== 0);
  const canSave = !!coBook && (filled.length >= 2 || emptied);
  const setRow = (i: number, patch: Partial<Row>) => {
    setTouched(true);
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  const addRow = () => setRows((rs) => [...rs, blankRow(other(rs[0]?.crdr ?? 'DR'))]);
  // U108: only row 1 chooses its side; every later row takes the other one and its Cr/Dr cell is read-only
  // (TR_CONTRA.cs:1538, :1625-1631).
  const setFirstSide = (side: Side) => {
    setTouched(true);
    setRows((rs) => rs.map((r, j) => ({ ...r, crdr: j === 0 ? side : other(side) })));
  };
  // A reopened voucher paired with rows on both sides keeps the sides it was saved with: the desktop's Save writes from
  // grid row 2 (TR_CONTRA.cs:2761), row 1 is only read back from the mirrors, so editing its side changes the cell and
  // nothing a save writes. Re-deriving the later rows, as for a new voucher, would turn that voucher inside out.
  const chooseRowOneSide = (side: Side) =>
    bothSides ? setRow(0, { crdr: side }) : setFirstSide(side);
  /**
   * U108: Enter in a fine cell (TR_CONTRA.cs:2032-2068). It walks CrFine then DrFine, so the counterpart cell is
   * traversed, and leaving DrFine adds the next account row and starts at its AcCode, or goes straight to the next
   * row's AcCode (U243: the desktop puts the cursor past the read-only Cr/Dr, :2061-2067, so a code typed without
   * looking lands in AcCode).
   */
  function fineKey(
    e: React.KeyboardEvent<HTMLInputElement>,
    i: number,
    column: FineColumn,
    shownValue?: number,
  ) {
    if (!plainEnter(e)) return;
    const action = fineEnter({
      side: rows[i]!.crdr,
      column,
      // A cell that shows a sum (row 1 of a reopened both-sides voucher) is judged by what it shows.
      value: shownValue ?? Number(rows[i]!.fine),
      lastRow: i === rows.length - 1,
    });
    // The shared Enter handler moves on to the next control, the DrFine cell.
    if (action === 'advance') return;
    e.preventDefault();
    if (action === 'stay') return;
    if (action === 'append') addRow();
    focusLater(`AcCode row ${i + 2}`);
  }
  /** Ctrl+D (TR_CONTRA.cs:1814-1828; FJV-039): ask, blank the row's cells, then say it takes effect on save. */
  function blankRowAt(i: number) {
    if (!window.confirm('This Row Record will Removed permantley ?')) return;
    setTouched(true);
    setRows((rs) => rs.map((r, j) => (j === i ? blankRow(r.crdr) : r)));
    window.alert('Please Save This Voucher Then Effect....');
  }

  // CLEAR_DATA puts the user's own employee in the box when Employee as User is on (TR_CONTRA.cs:2388-2391; FJV-016).
  const [blankForm, setBlankForm] = useState(0);
  useProposedEmployee('/fine-jv', blankForm, (code, name) => {
    if (loadedVch) return;
    setEmpCode((held) => held || code);
    setEmpName((held) => held || name);
  });

  /**
   * CLEAR_DATA (TR_CONTRA.cs:2349-2418), the one routine behind a save, Delete and New: every box blank, Vch Date back
   * to the software date (:2363-2365), Time now (:2367-2368), the grid blank, Employee blank, no voucher open. Save
   * keeps the banner and the notice; Delete and New clear those too. Item Type stays in all three: CLEAR_DATA empties
   * text and date boxes and leaves the combo boxes alone (:2355-2361; FJV-012), so silver vouchers follow each other.
   */
  function clearEntry() {
    setLoadedVch('');
    setVersion('');
    setFacts(NO_FACTS);
    setBlankForm((count) => count + 1);
    setRows([blankRow('DR')]); // Rows = 2, the heading and row 1 (:1417, :1467)
    setVchDate(todayLocal());
    setDayDate(todayLocal());
    setNumberOpen(false);
    setEmpCode('');
    setEmpName('');
    setBothSides(false);
    setActiveRow(0);
    setFineRow(null);
    setTouched(false);
    restartClock();
  }

  function resetForm() {
    clearEntry();
    numberBox.write(nextNo);
    rereadNextNo(); // CLEAR_DATA takes MAX(VCH_NO) + 1 afresh
    setResult(null);
    setErr('');
    voucherPrint.clear();
    setF1(null);
    setFocusTick((tick) => tick + 1);
  }

  async function loadFineJv(vchNo: string): Promise<boolean> {
    setErr('');
    setResult(null);
    setNotice('');
    voucherPrint.clear();
    try {
      const d = await get<any>(
        `/fine-jv/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(coBook)}`,
      );
      const no = String(d.voucherNo ?? vchNo);
      setLoadedVch(no);
      setVersion(d.version);
      setFacts({
        lockDate: String(d.lockDate ?? ''),
        userDelete: d.userDelete === true,
        hiddenNo: String(d.hiddenVoucherNo ?? ''),
      });
      numberBox.show(no);
      setRows(
        (d.lines ?? []).map((l: any) => ({
          crdr: String(l.crdr).toUpperCase() === 'CR' ? 'CR' : 'DR',
          acCode: String(l.acCode ?? ''),
          acName: String(l.acName ?? ''),
          itDesc: String(l.itDesc ?? ''),
          fine: f3(Number(l.fine ?? 0)),
        })),
      );
      setBothSides(Number(d.rowOneFine?.cr ?? 0) !== 0 && Number(d.rowOneFine?.dr ?? 0) !== 0);
      // The box shows the clock the voucher was saved with (:2447-2449), and the label reads the balance before it.
      showClock(String(d.vchTime ?? ''));
      setMetal(String(d.metal ?? 'G') === 'S' ? 'S' : 'G');
      setEmpCode(String(d.empCode ?? ''));
      setEmpName(String(d.empName ?? ''));
      const savedDate = toIsoDate(d.vchDate ?? todayLocal());
      setVchDate(savedDate);
      setDayDate(savedDate);
      setNumberOpen(false);
      setActiveRow(0);
      setFineRow(null);
      setF1(null);
      // DISPLAY_DATA sets OldValTot = NewValTot, so an unchanged voucher Esc-closes (TR_CONTRA.cs:2833-2835, :2978).
      setTouched(false);
      return true;
    } catch (e) {
      const said =
        e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed to load';
      // DISPLAY_DATA finds no such voucher: a new entry, cursor in the date (TR_CONTRA.cs:2599-2602; FJV-083). The save
      // still takes the book's next number and says so when it is not the one shown.
      if (/fine-jv voucher not found/.test(String(said))) {
        if (loadedVch) clearEntry();
        return true;
      }
      setErr(said);
      return false;
    }
  }

  // RP_LEDR.cs:10624-10644: the clicked ledger row's own CO_BOOK is installed as the voucher's book. The Ledger
  // Report opens a FINE JV row here with ?vch=<no>&book=<code>; select that book (BookSelect keeps it only if it is an
  // active FINE JV book) and then load the voucher.
  useEffect(() => {
    const book = new URLSearchParams(window.location.search).get('book')?.trim();
    if (book && /^[A-Za-z0-9]{1,3}$/.test(book)) setCoBook(book);
  }, []);
  const drilled = useRef(false);
  useEffect(() => {
    if (drilled.current || !coBook) return;
    const params = new URLSearchParams(window.location.search);
    const vch = params.get('vch');
    if (!vch || (params.get('book') && params.get('book') !== coBook)) return;
    drilled.current = true;
    void loadFineJv(vch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coBook]);

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (TR_CONTRA tVchNo_KeyDown).
  const numberKeys = useVoucherNumberKeys({
    table: 'CONTRA_DATA',
    book: coBook,
    value: voucherLookup,
    // The number the next save takes is no saved voucher: DISPLAY_DATA finds none and moves on to the date, so Enter
    // on it is a new entry, not a "voucher not found" (U242).
    open: async (vchNo) => (Number(vchNo) === Number(nextNo) ? true : loadFineJv(vchNo)),
    fresh: resetForm,
  });

  // B109: F1 (TR_CONTRA.BtnF1_Click, TR_CONTRA.cs:3135-3156) lists the book's vouchers with their summed CrFine and DrFine.
  useEffect(() => {
    if (!numberKeys.listKey || !coBook) return;
    void readFineJvList(get, coBook)
      .then(setF1)
      .catch((e) =>
        setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed'),
      );
  }, [numberKeys.listKey, coBook]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // B407: Save waits while the settings load and after a failed read (lib/companySettings).
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setErr(settingsBlock);
    setErr('');
    setResult(null);
    setNotice('');
    setBusy(true);
    try {
      const body = {
        ...(loadedVch ? { expectedVersion: version } : time ? { vchTime: time } : {}),
        coBook,
        coYear,
        lcCode,
        vchDate,
        metal,
        empCode: empCode.trim(),
        lines: shown.map((r) => ({
          crdr: r.crdr,
          acCode: r.acCode.trim(),
          ...(r.acName.trim() ? { acName: r.acName.slice(0, 50) } : {}),
          itDesc: r.itDesc,
          fine: r3(n(r.fine)),
        })),
      };
      const shownNo = loadedVch ? '' : voucherLookup;
      const saved = loadedVch
        ? await put<{ vchNo: number; emptied?: boolean }>(
            `/fine-jv/${encodeURIComponent(loadedVch)}`,
            body,
          )
        : await postCommand<{ vchNo: number; emptied?: boolean }>('/fine-jv', body, command.key);
      if (!loadedVch) command.renew();
      // FormVchNo: a voucher the Ledger Report opened closes the form after its save, without a print (:2891-2895;
      // FJV-066). That report names it in `vch`.
      if (openedByZoom() || new URLSearchParams(window.location.search).has('vch'))
        return closeZoomed(router);
      if (saved.emptied) {
        resetForm();
        return setNotice(`Voucher #${saved.vchNo} was saved without rows and is deleted`);
      }
      const savedNo = String(saved.vchNo).padStart(5, '0');
      setResult({ ...saved, updated: !!loadedVch });
      // TR_CONTRA.cs:2713-2724: another user took the number shown; the desktop's words, once saved (FJV-079).
      setNotice(renumberNotice(shownNo, savedNo, 'changed') ?? '');
      // CLEAR_DATA runs after every save, an edit included (TR_CONTRA.cs:2902, :2349-2418; U242): the book's next
      // number goes into Vch No as its value and takes the cursor (:2396-2404, :2417), the date is the software date
      // again, the grid blank. The banner stays; the print is G101.
      const next = numberAfterSave({ vchNo: saved.vchNo, edited: !!loadedVch }, nextNo);
      clearEntry();
      setNextNo(next);
      numberBox.write(next);
      setFocusTick((tick) => tick + 1);
      // G101: the save clears the form and calls BtnPrint_Click (TR_CONTRA.cs:2897-2903), a new voucher and an edit alike.
      await openPrintMenu(savedNo);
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

  async function removeVoucher() {
    if (!loadedVch) return;
    // TR_CONTRA.cs:2951-2959: the Lock Date, then the delete right, and only then the question (FJV-073).
    const refusal = deletion.refusal({ ...facts, vchDate });
    if (refusal) return setErr(refusal);
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/fine-jv/${encodeURIComponent(loadedVch)}?coBook=${encodeURIComponent(coBook)}&expectedVersion=${encodeURIComponent(version)}`,
      );
      resetForm();
      setNotice(DELETE_SUCCESS); // TR_CONTRA.cs:2969
    } catch (e) {
      setErr(deletion.errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /** BtnPrint_Click: the print right, then MS_PRINT (TR_CONTRA.cs:2995-3005; FJV-086). */
  async function openPrintMenu(vchNo: string) {
    if (await fetchCanPrint(FORM)) setPrintMenu(vchNo);
    else voucherPrint.deny();
  }

  /**
   * Esc (TR_CONTRA_KeyDown, TR_CONTRA.cs:2974-2994; U243): an untouched screen closes; otherwise the cell is left and
   * the cursor goes to the Employee box, the one box the Enter chain never visits. As on Contra, "untouched" is wider
   * than the desktop's totals test, so a half-typed entry is never lost (lib/cashBankEntry escapeAction's rule).
   */
  function formKey(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    if (!touched) closeToHome(router);
    else focusLabel('Employee');
  }

  return (
    <div className="desk-form desk-money">
      {/* lblBook_DoubleClick shows tHdVchNo, the hidden identity (TR_CONTRA.cs:3414; FJV-004). */}
      <h1 onDoubleClick={() => setShowHidden(true)}>
        Fine Jv Entry
        {showHidden && facts.hiddenNo && (
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
            <input aria-label="Hidden voucher No" value={facts.hiddenNo} readOnly tabIndex={-1} />
          </span>
        )}
      </h1>
      <CompanySettingsAlert status={settingsState.status} />
      <form onSubmit={submit} onKeyDown={formKey}>
        <div className="panel">
          <div className="row">
            <div className="field">
              <label htmlFor="fine-jv-vch-no">Vch No</label>
              <input
                id="fine-jv-vch-no"
                ref={vchNoRef}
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
              <DesktopDateInput
                id="fine-jv-date"
                label="Vch Date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onAdvance={() => document.getElementById('fine-jv-metal')?.focus()}
                onChange={(iso) => {
                  setTouched(true);
                  setVchDate(iso);
                }}
              />
            </div>
            <ContraClockBoxes time={time} date={dayDate} />
            <div className="field">
              <label htmlFor="fine-jv-metal">Item Type</label>
              <select
                id="fine-jv-metal"
                value={metal}
                onChange={(e) => {
                  setTouched(true);
                  setMetal(e.target.value === 'S' ? 'S' : 'G');
                }}
                onKeyDown={(e) => {
                  // U108: cboItemTyp_KeyDown (TR_CONTRA.cs:3419-3429) enters the grid at row 1, column 1.
                  if (!plainEnter(e)) return;
                  e.preventDefault();
                  focusLabel('Cr/Dr row 1');
                }}
              >
                <option value="G">Gold</option>
                <option value="S">Silver</option>
              </select>
            </div>
            <div className="field">
              <label>Book</label>
              <BookSelect
                value={coBook}
                disabled={!!loadedVch}
                onChange={setCoBook}
                preferred="FJV"
                mainBooks={FINE_JV_MAIN_BOOKS}
              />
            </div>
            <div className="field">
              <label htmlFor="fine-jv-year">Year</label>
              <input id="fine-jv-year" value={coYear} readOnly />
            </div>
            <div className="field">
              <label htmlFor="fine-jv-location">Location</label>
              <input id="fine-jv-location" value={lcCode} readOnly />
            </div>
          </div>
        </div>

        <div className="panel" style={{ overflow: 'auto' }}>
          <table className="grid desk-box">
            <thead>
              <tr>
                <th>Sr</th>
                <th>Cr/Dr</th>
                <th>AcCode</th>
                <th>Ac Name</th>
                <th>It Desc</th>
                <th className="num">CrFine</th>
                <th className="num">DrFine</th>
              </tr>
            </thead>
            <tbody
              onFocusCapture={(e) => rowOfFocus(e.target, goToRow)}
              onKeyDownCapture={(e) => {
                const cell = (e.target as HTMLElement).getAttribute('aria-label') ?? '';
                if (e.key === 'Enter' && cell.startsWith('AcCode row'))
                  rowOfFocus(e.target, setFineRow);
              }}
              onKeyDown={(e) => {
                // Ctrl+D blanks the row from any of its cells (TR_CONTRA.cs:1814-1828); the arrows walk the cells (:1842-1916).
                if (e.ctrlKey && e.key.toLowerCase() === 'd') {
                  e.preventDefault();
                  rowOfFocus(e.target, blankRowAt);
                } else gridArrow(e);
              }}
            >
              {rows.map((r, i) => {
                const derived = bothSides && i === 0;
                // The row's own fine cell takes the weight; the other is read-only, but the cursor still stops in it
                // (TR_CONTRA.cs:1633-1661), so Enter walks CrFine then DrFine in every row.
                const fineCell = (column: FineColumn) =>
                  r.crdr === (column === 'cr' ? 'CR' : 'DR') ? (
                    <input
                      aria-label={`Fine row ${i + 1}`}
                      value={r.fine}
                      inputMode="decimal"
                      placeholder="0.000"
                      maxLength={10} // TEXT_ENTRY.MaxLength (TR_CONTRA.cs:1634, :1649)
                      onChange={(e) => setRow(i, { fine: e.target.value })}
                      onBlur={() => r.fine && setRow(i, { fine: f3(n(r.fine)) })}
                      onKeyDown={(e) => fineKey(e, i, column)}
                      style={{ width: 110, textAlign: 'right' }}
                    />
                  ) : (
                    <input
                      aria-label={`${column === 'cr' ? 'CrFine' : 'DrFine'} row ${i + 1}`}
                      value="0.000"
                      readOnly
                      className="muted"
                      onKeyDown={(e) => fineKey(e, i, column)}
                      style={{ width: 110, textAlign: 'right' }}
                    />
                  );
                // Row 1 of a reopened both-sides voucher shows the two sums the desktop shows (TR_CONTRA.cs:2500-2517). They are
                // derived from the other rows, so the boxes are read-only, but the cursor stops in them as in every row.
                const derivedCell = (column: FineColumn) => {
                  const shownValue = column === 'cr' ? rowOneCr : rowOneDr;
                  return (
                    <input
                      aria-label={`${column === 'cr' ? 'CrFine' : 'DrFine'} row 1`}
                      value={f3(shownValue)}
                      readOnly
                      className="muted"
                      onKeyDown={(e) => fineKey(e, 0, column, shownValue)}
                      style={{ width: 110, textAlign: 'right' }}
                    />
                  );
                };
                return (
                  <tr key={i}>
                    <td className="c">{i + 1}</td>
                    <td>
                      {i === 0 ? (
                        <select
                          aria-label="Cr/Dr row 1"
                          value={r.crdr}
                          onChange={(e) => chooseRowOneSide(e.target.value === 'CR' ? 'CR' : 'DR')}
                          onKeyDown={(e) => {
                            // Cr/Dr is a cell of the desktop grid: Enter goes on to AcCode (:2070-2075).
                            if (!plainEnter(e)) return;
                            e.preventDefault();
                            focusLabel('AcCode row 1');
                          }}
                        >
                          <option value="DR">DR</option>
                          <option value="CR">CR</option>
                        </select>
                      ) : (
                        <input
                          aria-label={`Cr/Dr row ${i + 1}`}
                          value={r.crdr}
                          readOnly
                          style={{ width: 48 }}
                        />
                      )}
                    </td>
                    <td>
                      <LookupPicker
                        entity="accounts"
                        value={r.acCode}
                        onChange={(code) => setRow(i, { acCode: code, acName: '' })}
                        onPick={(picked) => {
                          setRow(i, { acName: String(picked.name || '') });
                          setFineRow(i);
                        }}
                        ariaLabel={`AcCode row ${i + 1}`}
                        placeholder="search accounts…"
                        newAccountGroup="" // TR_CONTRA.cs:1957-1963: the group is the operator's
                        required // Enter on a blank code opens the account help (TR_CONTRA.cs:1928-1971; FJV-028).
                        resolveTypedCode
                        style={{ width: 170 }}
                      />
                    </td>
                    <td>
                      {/* U264: Ac Name is a cell of the desktop grid, a stop of the Enter walk (Col + 1, TR_CONTRA.cs:2070-2075)
                          that the pick fills (:1974) and the operator may type over; Save writes it to CONTRA_DATA.AC_NAME
                          (:2783, :2835) and so to ROJ_MEL_DATA.AC_NAME (Ac_Rojmel.cs:342-344), as Contra's Name cell. */}
                      <input
                        aria-label={`Ac Name row ${i + 1}`}
                        value={r.acName}
                        maxLength={50}
                        onChange={(e) => setRow(i, { acName: contraTyped(e.target.value) })}
                        style={{ width: 200 }}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`It Desc row ${i + 1}`}
                        value={r.itDesc}
                        maxLength={150}
                        onChange={(e) => setRow(i, { itDesc: contraTyped(e.target.value) })}
                      />
                    </td>
                    <td className="num" data-cell={`cr-${i + 1}`}>
                      {derived ? derivedCell('cr') : fineCell('cr')}
                    </td>
                    <td className="num" data-cell={`dr-${i + 1}`}>
                      {derived ? derivedCell('dr') : fineCell('dr')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>
                  Total
                </td>
                <td className="num" aria-label="CrFine total">
                  {f3(total('CR'))}
                </td>
                <td className="num" aria-label="DrFine total">
                  {f3(total('DR'))}
                </td>
              </tr>
            </tfoot>
          </table>
          {/* tEmpCode and the account's balance stand under the grid (TR_CONTRA.cs; U483). */}
          <div className="row" style={{ marginTop: 8 }}>
            <div className="field">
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
            <div style={{ marginLeft: 'auto' }}>
              <AcBalanceLabel
                acCode={rows[activeRow]?.acCode ?? ''}
                date={vchDate}
                time={loadedVch ? time : ''}
                unit={fineRow !== activeRow ? 'amount' : metal === 'S' ? 'silver' : 'gold'}
              />
            </div>
          </div>
          <ActionBar
            lead={<ContraStepButtons numberBox={vchNoRef} disabled={busy} />}
            busy={busy}
            saving={busy}
            saveDisabled={!canSave}
            saveLabel={loadedVch ? `Update #${loadedVch}` : 'Save'}
            onPrint={loadedVch ? () => void openPrintMenu(loadedVch) : undefined}
            onCancel={resetForm}
            onDelete={loadedVch ? () => void removeVoucher() : undefined}
            onExit={() => closeToHome(router)}
          />
        </div>
      </form>

      {err && (
        <div className="msg err" role="alert">
          {err}
        </div>
      )}
      {notice && <div className="msg ok">{notice}</div>}
      {result && (
        <div className="panel">
          <div className="msg ok">
            {result.updated ? 'Updated' : 'Posted'} — Fine JV #{result.vchNo}
          </div>
        </div>
      )}
      {/* BtnPrint_Click opens MS_PRINT: a copy per ticked box, each with its caption (TR_CONTRA.cs:3005-3088; FJV-092). */}
      {printMenu && (
        <PrintMenu
          duplicate={companyFlag(settings, 'DUP_PRINT', 'N')}
          onPrint={(copies) => void voucherPrint.print(printMenu, copies)}
          onView={() => void voucherPrint.print(printMenu)}
          onExit={() => setPrintMenu('')}
        />
      )}
      <VoucherPrintPanel title="Fine Jv voucher print" print={voucherPrint} />
      {f1 && (
        <VoucherLinesHelp
          form="fine-jv"
          rows={f1}
          onPick={(vchNo) => {
            setF1(null);
            void loadFineJv(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus());
          }}
          onClose={() => {
            setF1(null);
            vchNoRef.current?.focus();
          }}
        />
      )}
      {coBook && (
        <VoucherList
          table="CONTRA_DATA"
          book={coBook}
          deleteBase="/fine-jv"
          confirmDelete={deletion.confirmListDelete}
          onLoad={(vchNo) => void loadFineJv(vchNo)}
          printHref={(v) =>
            `/api/fine-jv/${encodeURIComponent(v)}/print?coBook=${encodeURIComponent(coBook)}&format=html`
          }
          reloadKey={result?.vchNo}
        />
      )}
    </div>
  );
}

export default keptScreen(
  { href: '/txn/fine-jv', label: 'Fine Jv Entry', api: '/fine-jv' },
  FineJvPage,
);
