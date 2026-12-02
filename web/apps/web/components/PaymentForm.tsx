'use client';
import { cashGridTotals, toIsoDate } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { postCommand, put, get, del, ApiError } from '../lib/api';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { financeMainBooks, initialFinanceMode } from '../lib/financeBooks';
import { BookSelect, type ScopeBook } from './BookSelect';
import { VoucherList } from './VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { neighbourPath, type NeighbourVoucher } from '../lib/voucherNumberKeys';
import { LookupPicker, PartyPicker } from './LookupPicker';
import { PartyBalance } from './PartyBalance';
import { RateTicker } from './RateTicker';
import { useGridKeyboard } from './GridKeyboard';
import { todayLocal } from '../lib/localDate';
import { useTenantFeature } from './BusinessScope';
import { CashBankGrid, mblank, type MLine } from './CashBankGrid';
import { CashBankF1List, type CashBankF1Row } from './CashBankF1List';
import { CashBankChequeBoxes } from './CashBankChequeBoxes';
import { CashBankBookBalance } from './CashBankBookBalance';
import { CashBankSaved, PrintButtons, PrintCopySelect } from './CashBankSaved';
import { VoucherClockBoxes } from './VoucherClockBoxes';
import { VoucherStepButtons } from './VoucherStepButtons';
import { useCashBankPrint } from '../lib/cashBankPrint';
import { useCashBankDelete } from '../lib/cashBankDelete';
import { useCashBankEntryState } from '../lib/cashBankEntryState';
import { focusLabel } from '../lib/gridFocus';
import {
  DELETE_QUESTION,
  DELETE_SUCCESS,
  amountEnterStays,
  buildSingleBody,
  cashBankTyped,
  escapeAction,
  gridLinesBody,
  hasBankCells,
  hasChequeCells,
  linesFromVoucher,
  numberAfterSave,
  payeeAfterPick,
} from '../lib/cashBankEntry';

export default function PaymentForm({ kind }: { kind: 'receipt' | 'payment' }) {
  const router = useRouter();
  const ep = kind === 'receipt' ? '/receipts' : '/payments';
  const title = kind === 'receipt' ? 'Receipt' : 'Payment';
  // N52: one key per draft; a retried save of the same draft replays instead of posting twice.
  const command = useIdempotencyKey();
  const [partyAc, setPartyAc] = useState('');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  // CARD/UPI are a web extension behind the tenant's plan flag (default on); off, the modes are the desktop TR_CASH
  // book's own cash or bank (TR_CASH.cs:1743-1797). A loaded voucher saved by card/UPI still shows its mode.
  const cardUpiFeature = useTenantFeature('cashBankCardUpi');
  const cardUpiShown = cardUpiFeature || mode === 'card' || mode === 'upi';
  // The configured book the voucher is numbered and posted in. The desktop fixes it before the form
  // opens (CurBookHelp by MAIN_BOOK). Without it every save was refused with HTTP 400
  // (PARITY-EVALUATION-2026-09-28 D1).
  const [coBook, setCoBook] = useState('');
  const [books, setBooks] = useState<ScopeBook[]>([]);
  // With both a desktop book of the menu's family and the generic web book on offer, the desktop book is the menu's
  // (MDI_FORM.cs:8052-8099 CurBookHelp by MAIN_BOOK). Runs after BookSelect's own pick, which leaves two books unpicked.
  const ownFamily = financeMainBooks(kind, mode)[0];
  useEffect(() => {
    if (!books.length || books.some((b) => b.CO_BOOK === coBook)) return;
    const own = books.find(
      (b) =>
        String(b.MAIN_BOOK ?? '')
          .trim()
          .toUpperCase() === ownFamily,
    );
    if (own) setCoBook(own.CO_BOOK);
  }, [books, coBook, ownFamily]);
  // TR_CASH saves the operator's voucher date (mVchDate, TR_CASH.cs:3021). The form had no date field,
  // so every receipt and payment was dated the moment it was saved.
  const [vchDate, setVchDate] = useState(() => todayLocal());
  const mainBooks = financeMainBooks(kind, mode);
  useEffect(() => {
    setMode(initialFinanceMode(window.location.search));
  }, []);
  const [bankAc, setBankAc] = useState('');
  const [chqNo, setChqNo] = useState('');
  // The bank layout's Clearing Dt and Charges cells of one party (TR_CASH.cs:1756-1771).
  const [clrDate, setClrDate] = useState('');
  const [charges, setCharges] = useState('');
  const [chqPrintName, setChqPrintName] = useState('');
  const [pan, setPan] = useState('');
  const [kasar, setKasar] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [cardCommissionPct, setCardCommissionPct] = useState('');
  const [bankName, setBankName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [multi, setMulti] = useState(false);
  const [mlines, setMlines] = useState<MLine[]>([mblank()]);
  // The grid row whose Chq Ac Name / Bank Name boxes are shown (TR_CASH MSG_RowColChange, :3718-3726).
  const [activeRow, setActiveRow] = useState(0);
  // The number the next save takes: the desktop shows it in the Voucher No box (CLEAR_DATA, B38).
  const [nextNo, setNextNo] = useState('');
  // CASH_DATA.IT_DESC of a single-party voucher: the row's Remark (TR_CASH.cs:3040, grid column 9).
  const [narration, setNarration] = useState('');
  // The bank book layout shows the cheque, clearing date and charges cells (TR_CASH.cs:1754-1772).
  const bankLayout = mode !== 'cash';
  // P1-5: mounted once here so both /txn/payment and /txn/receipt honour the keyboard contract.
  // Only the multi-line mode renders a grid; the single-party mode has no rows to navigate.
  const handleGridKey = useGridKeyboard({
    rowCount: mlines.length,
    onAppendRow: () => setMlines((rows) => [...rows, mblank()]),
    onRemoveRow: (row) => {
      setMlines((rows) =>
        rows.length === 1 ? [mblank()] : rows.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => leaveEntry(),
  });
  const [res, setRes] = useState<{
    vchNo: number;
    total?: number;
    coBook: string;
    chequeLink?: string;
  } | null>(null);
  const [f1, setF1] = useState<CashBankF1Row[] | null>(null);
  // G101: TR_CASH prints the voucher straight after every save (TR_CASH.cs:3098-3104); the print shows in the page.
  const print = useCashBankPrint(kind);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedVch, setLoadedVch] = useState('');
  // U202, U204: what CLEAR_DATA fills when the form opens and after every save, Delete and New (TR_CASH.cs:2605-2738): the
  // Time box (a create stores the clock the form shows, :3048) and the book balance label.
  const entry = useCashBankEntryState(ep, coBook, !!loadedVch);
  const saveRef = useRef<HTMLButtonElement>(null);
  const [voucherLookup, setVoucherLookup] = useState('');
  // What the voucher read carried for Delete, which checks them before it asks (TR_CASH.cs:3207-3215, U122): the company
  // Lock Date, and the voucher's own USER_DELETE = 'Y' (DISPLAY_DATA's UsDelete, :2765) that stands in for the right.
  const [lockDate, setLockDate] = useState('');
  const [userDelete, setUserDelete] = useState(false);
  const deletion = useCashBankDelete(kind, ep, coBook);
  const voucherNoRef = useRef<HTMLInputElement>(null);
  // Bumped when the cursor goes back to Voucher No, once the box has its new value (TR_CASH.cs:2738, U116).
  const [focusTick, setFocusTick] = useState(0);
  // Whether Voucher No holds a number the screen wrote (the next number, a loaded voucher) and not one that was typed.
  const numberWritten = useRef(false);
  function writeNumber(value: string) {
    numberWritten.current = true;
    setVoucherLookup(value);
  }
  // TR_CASH MSG_TOT_FILL (TR_CASH.cs:1832-1859): Σ Amount "0.00", Σ Kasar "0.000".
  const mTotals = cashGridTotals(
    mlines.map((l) => ({ account: l.partyAc, amount: l.amount, kasar: l.kasar })),
  );

  useEffect(() => {
    if (!coBook || loadedVch) return;
    let live = true;
    get<NeighbourVoucher>(neighbourPath('CASH_DATA', coBook, '', 'previous'))
      .then((a) => {
        if (live)
          setNextNo(a.action === 'open' ? String(Number(a.vchNo) + 1).padStart(5, '0') : '00001');
      })
      .catch(() => {
        if (live) setNextNo('');
      });
    return () => {
      live = false;
    };
  }, [coBook, loadedVch, res?.vchNo]);

  // CLEAR_DATA writes the next number into Voucher No and puts the cursor there (TR_CASH.cs:2674-2683, :2738). The
  // number stays selected, as when the cursor arrives in a box, so the operator can type over it.
  useEffect(() => {
    if (!loadedVch && nextNo) writeNumber(nextNo);
  }, [nextNo, loadedVch]);
  useLayoutEffect(() => {
    const box = voucherNoRef.current;
    if (numberWritten.current && box && document.activeElement === box) box.select();
  }, [voucherLookup]);
  useEffect(() => {
    if (!focusTick) return;
    voucherNoRef.current?.focus();
    voucherNoRef.current?.select();
  }, [focusTick]);

  /**
   * CLEAR_DATA (TR_CASH.cs:2605-2738), the one routine behind a save, Delete and New: every box of the entry blank
   * (:2609-2619), the voucher date back to today (:2623), Employee blank (:2669-2673), no voucher open. Mode and Book are
   * the menu's, so they stay.
   */
  function clearScreen() {
    for (const clear of [
      setPartyAc,
      setPartyName,
      setAmount,
      setKasar,
      setNarration,
      setChqNo,
      setClrDate,
      setCharges,
      setChqPrintName,
      setBankName,
      setPan,
      setUpiId,
      setCardCommissionPct,
      setEmpCode,
    ])
      clear('');
    setMlines([mblank()]);
    setActiveRow(0);
    setLoadedVch('');
    setLockDate('');
    setUserDelete(false);
    setVchDate(todayLocal());
    entry.restart();
  }

  function resetForm() {
    clearScreen();
    writeNumber(nextNo);
    setRes(null);
    setErr('');
    print.clearPrint();
    setF1(null);
    setFocusTick((tick) => tick + 1);
  }

  async function loadVoucher(vchNo: string): Promise<boolean> {
    setErr('');
    setRes(null);
    try {
      const d = await get<any>(
        `${ep}/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(coBook)}`,
      );
      setLoadedVch(vchNo);
      // TR_CASH DISPLAY_DATA refills the grid from every CASH_DATA row (TR_CASH.cs:2742-2834).
      const rows: any[] = Array.isArray(d.lines) ? d.lines : [];
      setMulti(rows.length > 1);
      const grid = linesFromVoucher(rows);
      if (grid.length) setMlines(grid);
      setActiveRow(0);
      setPartyAc(String(d.partyAc ?? d.acCode ?? ''));
      setPartyName(String(d.partyName ?? d.acName ?? ''));
      setAmount(String(d.amount ?? d.recAmt ?? d.totAmt ?? ''));
      setMode(String(d.mode ?? 'cash'));
      setBankAc(String(d.bankAc ?? ''));
      setChqNo(String(d.chqNo ?? ''));
      setClrDate(grid[0]?.clrDate ?? '');
      setCharges(grid[0]?.charges ?? '');
      setChqPrintName(String(d.chqPrintName ?? ''));
      setBankName(String(d.bankName ?? ''));
      setLockDate(String(d.lockDate ?? ''));
      setUserDelete(d.userDelete === true);
      setNarration(String(rows[0]?.itDesc ?? d.description ?? ''));
      setKasar(Number(d.kasar ?? 0) ? String(d.kasar) : '');
      setEmpCode(String(d.empCode ?? ''));
      setVchDate(toIsoDate(d.vchDate ?? todayLocal()));
      // DISPLAY_DATA shows the clock the voucher was saved with (TR_CASH.cs:2763).
      entry.show(String(d.vchTime ?? ''));
      writeNumber(vchNo);
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.error || e.message : 'failed to load');
      return false;
    }
  }

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (TR_CASH tVchNo_KeyDown).
  const numberKeys = useVoucherNumberKeys({
    // TR_CASH keeps receipts AND payments in CASH_DATA (TR_CASH.cs:3005); the list also shows a payment saved earlier.
    table: 'CASH_DATA',
    book: coBook,
    value: voucherLookup,
    // The number the next save takes is no saved voucher: DISPLAY_DATA finds none and moves on to the date
    // (TR_CASH.cs:2840-2844), so Enter on it is a new entry, not a "voucher not found".
    open: async (vchNo) => (Number(vchNo) === Number(nextNo) ? true : loadVoucher(vchNo)),
    fresh: resetForm,
  });

  // B107: F1 in the voucher number box opens the TR_CASH help, one line per CASH_DATA row (TR_CASH.cs:3406-3434).
  useEffect(() => {
    if (!numberKeys.listKey || !coBook) return;
    void get<CashBankF1Row[]>(`${ep}/list?coBook=${encodeURIComponent(coBook)}`)
      .then(setF1)
      .catch((e) => setErr(e instanceof ApiError ? e.body?.message || e.message : 'failed'));
  }, [numberKeys.listKey, coBook, ep]);

  async function removeVoucher() {
    if (!loadedVch) return;
    // TR_CASH.cs:3207-3215: the Lock Date, then the delete right, and only then the question.
    const refusal = deletion.refusal({ lockDate, vchDate, userDelete });
    if (refusal) return setErr(refusal);
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(`${ep}/${encodeURIComponent(loadedVch)}`, { coBook });
      // TR_CASH.cs:3224: "Delete Success." (a MsgBox) and then CLEAR_DATA (U213).
      window.alert(DELETE_SUCCESS);
      resetForm();
    } catch (e) {
      setErr(deletion.errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * After every save, a new voucher or an edit, the screen clears as CLEAR_DATA does (TR_CASH.cs:3092-3103): the next number
   * goes into Voucher No and takes the cursor (:2674-2683, :2738). The saved confirmation stays up.
   */
  function finishSave(vchNo: number) {
    const next = numberAfterSave({ vchNo, edited: !!loadedVch }, nextNo);
    clearScreen();
    setNextNo(next);
    writeNumber(next);
    setFocusTick((tick) => tick + 1);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setRes(null);
    if (!coBook) {
      setErr('select the configured book first');
      return;
    }
    setBusy(true);
    try {
      if (multi) {
        const lines = gridLinesBody(mlines, bankLayout);
        if (!lines.length) {
          setErr('add at least one line (party + amount)');
          return;
        }
        const multiBody = {
          coBook,
          vchDate,
          // A create stores the clock the form shows (TR_CASH.cs:3048); an edit keeps the clock it was saved with.
          vchTime: loadedVch ? undefined : entry.time || undefined,
          mode,
          bankAc: bankAc || undefined,
          empCode: empCode || undefined,
          lines,
        };
        // Save in edit mode rewrites the whole grid (TR_CASH.cs:2995-3069); a new voucher is a POST.
        const r = loadedVch
          ? await put<{ vchNo: number; total?: number }>(
              `${ep}/multi/${encodeURIComponent(loadedVch)}`,
              multiBody,
            )
          : await postCommand<{ vchNo: number; total?: number }>(
              `${ep}/multi`,
              multiBody,
              command.key,
            );
        if (!loadedVch) command.renew();
        setRes({ ...r, coBook });
        void print.printVoucher(coBook, String(r.vchNo).padStart(5, '0'));
        finishSave(r.vchNo);
      } else {
        const singleBody = buildSingleBody(
          { kind, coBook, vchDate, vchTime: loadedVch ? '' : entry.time, mode, bankAc, empCode },
          {
            partyAc,
            partyName,
            amount,
            kasar,
            narration,
            pan,
            chqNo,
            clrDate,
            charges,
            chqPrintName,
            bankName,
            cardCommissionPct,
            upiId,
          },
        );
        const r = loadedVch
          ? await put<{ vchNo: number; total?: number }>(
              `${ep}/${encodeURIComponent(loadedVch)}`,
              singleBody,
            )
          : await postCommand<{ vchNo: number; total?: number }>(ep, singleBody, command.key);
        if (!loadedVch) command.renew();
        // The "Cheque Print" link names the cheque just saved, so it is built before the boxes are cleared.
        const chequeLink = `/txn/cheque-print?payee=${encodeURIComponent((chqPrintName || partyName).trim())}&amount=${encodeURIComponent(String(amount || r.total || ''))}&chqNo=${encodeURIComponent(chqNo.trim())}&acPayee=true`;
        setRes({ ...r, coBook, chequeLink });
        void print.printVoucher(coBook, String(r.vchNo).padStart(5, '0'));
        finishSave(r.vchNo);
      }
    } catch (e) {
      // `detail` carries the database reason behind an `invalid-data` refusal (txn.ts run()).
      setErr(
        e instanceof ApiError
          ? e.body?.message || e.body?.detail || e.body?.error || e.message
          : 'failed',
      );
    } finally {
      setBusy(false);
    }
  }

  // B106: the desktop menu opens its own CASH/BANK book (MDI_FORM.cs:8052-8099) and posts to its slot 1
  // (Ac_Ledr.cs:565-610). A configured desktop book is chosen before the web's generic RECEIPT/PAYMENT book, and
  // only the generic book asks which bank account the money moves through.
  const selectedMain = String(books.find((b) => b.CO_BOOK === coBook)?.MAIN_BOOK ?? '')
    .trim()
    .toUpperCase();
  const desktopBook =
    selectedMain !== '' && selectedMain !== 'RECEIPT' && selectedMain !== 'PAYMENT';
  const bankNeeded = mode !== 'cash' && !desktopBook;
  // One party in the bank layout: Chq No, Clearing Dt, Charges and the Chq Ac Name and Bank Name boxes (TR_CASH.cs:1754-1772).
  const bankCells = !multi && hasBankCells(mode);
  const chequeCells = !multi && hasChequeCells(mode);

  /** Something is typed on the entry, a box of the one party or a cell of the grid (TR_CASH.cs:3229-3248). */
  const entered =
    [
      partyAc,
      partyName,
      amount,
      kasar,
      narration,
      chqNo,
      clrDate,
      charges,
      chqPrintName,
      bankName,
      pan,
      upiId,
      cardCommissionPct,
      empCode,
    ].some((v) => v.trim() !== '') ||
    mlines.some((l) =>
      [
        l.partyAc,
        l.partyName,
        l.amount,
        l.kasar,
        l.itDesc,
        l.chqNo,
        l.clrDate,
        l.charges,
        l.chqPrintName,
        l.bankName,
      ].some((v) => v.trim() !== ''),
    );

  /**
   * Esc (TR_CASH_KeyDown, TR_CASH.cs:3229-3248; U203): a form with nothing entered closes, otherwise the cursor goes to the
   * Employee box, the one box the Enter chain never visits.
   */
  function leaveEntry() {
    if (escapeAction({ entered, loaded: !!loadedVch }) === 'close') router.push('/');
    else focusLabel('Employee');
  }
  function formKey(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    leaveEntry();
  }
  /** Enter with no modifier: Ctrl/Cmd+Enter stays the app-wide save shortcut (KeyboardNav). */
  const bareEnter = (e: React.KeyboardEvent) =>
    e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;

  // The Employee box sits under the entry, where the desktop has it (TR_CASH.cs:1578-1599), and no Enter walk stops in it:
  // Esc goes there (U203).
  const employeeBox = (
    <div className="field">
      <label>Employee</label>
      <LookupPicker entity="employees" value={empCode} onChange={setEmpCode} ariaLabel="Employee" />
    </div>
  );

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <h1>
          {title}{' '}
          <label style={{ fontSize: 13, fontWeight: 400, marginLeft: 12 }}>
            <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />{' '}
            Multi-line
          </label>
        </h1>
        <CashBankBookBalance book={entry.book} />
      </div>
      <RateTicker />
      {!multi && <PartyBalance acCode={partyAc} />}
      <form className="panel" onSubmit={submit} onKeyDown={formKey}>
        <div className="row">
          <div className="field">
            <label>Voucher No</label>
            <input
              aria-label="Voucher No"
              ref={voucherNoRef}
              value={voucherLookup}
              onChange={(e) => {
                numberWritten.current = false;
                setVoucherLookup(e.target.value);
              }}
              onKeyDown={numberKeys.onKeyDown}
              placeholder={nextNo || '00001'}
              style={{ width: 90 }}
            />
            <VoucherNumberNote note={numberKeys.note} />
          </div>
          <div className="field">
            <label>Mode</label>
            <select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="cash">CASH</option>
              <option value="bank">BANK</option>
              {cardUpiShown && <option value="card">CARD</option>}
              {cardUpiShown && <option value="upi">UPI</option>}
              <option value="cheque">CHEQUE</option>
            </select>
          </div>
          <div className="field">
            <label>Book</label>
            <BookSelect
              value={coBook}
              onChange={setCoBook}
              mainBooks={mainBooks}
              onBooks={setBooks}
            />
          </div>
          <div className="field">
            <label>Date</label>
            <input
              type="date"
              aria-label="Voucher date"
              ref={numberKeys.dateRef}
              value={vchDate}
              onChange={(e) => setVchDate(e.target.value)}
              required
            />
          </div>
          <VoucherClockBoxes time={entry.time} date={vchDate} />
          {bankNeeded && (
            <div className="field">
              <label>Bank AC</label>
              <LookupPicker
                entity="accounts"
                value={bankAc}
                onChange={setBankAc}
                ariaLabel="Bank account"
              />
            </div>
          )}
          {!multi && (
            <>
              <div className="field">
                <label>Party (AC_CODE)</label>
                <PartyPicker
                  value={partyAc}
                  onChange={setPartyAc}
                  ariaLabel="Party account"
                  resolveTypedCode
                  onPick={(r) => {
                    const name = String(r.name || '');
                    setPartyName(name);
                    // TR_CASH.cs:2297-2300: a BANK PAY pick of the last row names the payee, every time (B118).
                    setChqPrintName(
                      payeeAfterPick({ kind, mainBook: selectedMain, mode }, name, chqPrintName),
                    );
                  }}
                />
              </div>
              {/* Ac Name is the account's name and never a stop of the Enter walk: AcCode goes straight to It Desc (TR_CASH.cs:2222-2302; U203). */}
              <div className="field">
                <label>Party Name</label>
                <input value={partyName} readOnly tabIndex={-1} />
              </div>
              {/* The Enter walk of the desktop: AcCode, It Desc, Bank Name, Chq Ac Name, Chq No, Clearing Dt, Amount, Charges,
                  Kasar (tItDesc_KeyDown, tbankName_KeyDown, tChqPrintName_KeyDown, TR_CASH.cs:3699-3797; U203). */}
              <div className="field" style={{ minWidth: 240 }}>
                <label>Narration</label>
                <input
                  aria-label="Narration"
                  value={narration}
                  onChange={(e) => setNarration(cashBankTyped(e.target.value))}
                />
              </div>
              {chequeCells && (
                <CashBankChequeBoxes
                  chqNo={chqNo}
                  onChqNo={setChqNo}
                  payee={chqPrintName}
                  onPayee={setChqPrintName}
                  bankName={bankName}
                  onBankName={setBankName}
                />
              )}
              {bankCells && (
                <>
                  <div className="field">
                    <label>Bank Name</label>
                    <input
                      aria-label="Bank Name"
                      value={bankName}
                      maxLength={50}
                      onChange={(e) => setBankName(cashBankTyped(e.target.value))}
                    />
                  </div>
                  <div className="field" style={{ minWidth: 260 }}>
                    <label>Chq Ac Name</label>
                    <input
                      aria-label="Chq Ac Name"
                      value={chqPrintName}
                      onChange={(e) => setChqPrintName(cashBankTyped(e.target.value))}
                      placeholder="name to print on cheque"
                    />
                  </div>
                  <div className="field">
                    <label>Cheque No</label>
                    <input
                      aria-label="Cheque No"
                      value={chqNo}
                      maxLength={10}
                      onChange={(e) => setChqNo(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Clearing Date</label>
                    <input
                      type="date"
                      aria-label="Clearing date"
                      value={clrDate}
                      onChange={(e) => setClrDate(e.target.value)}
                    />
                  </div>
                </>
              )}
              <div className="field">
                <label>Amount</label>
                <input
                  aria-label="Amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  // TEXT_ENTRY_KeyDown column 5 (TR_CASH.cs:2305-2310): Enter on an Amount of zero keeps the cursor here.
                  onKeyDown={(e) => {
                    if (bareEnter(e) && amountEnterStays(amount)) e.preventDefault();
                  }}
                  required={!multi}
                />
              </div>
              {bankCells && (
                <div className="field">
                  <label>Charges</label>
                  <input
                    aria-label="Charges"
                    value={charges}
                    onChange={(e) => setCharges(e.target.value)}
                  />
                </div>
              )}
              {kind === 'receipt' && mode === 'card' && (
                <>
                  <div className="field">
                    <label>Card commission %</label>
                    <input
                      value={cardCommissionPct}
                      onChange={(e) => setCardCommissionPct(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Acquiring bank</label>
                    <input
                      value={bankName}
                      onChange={(e) => setBankName(cashBankTyped(e.target.value))}
                    />
                  </div>
                </>
              )}
              {kind === 'receipt' && mode === 'upi' && (
                <>
                  <div className="field">
                    <label>UPI txn / VPA</label>
                    <input value={upiId} onChange={(e) => setUpiId(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>UPI handle</label>
                    <input
                      value={bankName}
                      onChange={(e) => setBankName(cashBankTyped(e.target.value))}
                    />
                  </div>
                </>
              )}
              <div className="field">
                <label>Kasar ₹ (write-off)</label>
                <input
                  aria-label="Kasar ₹ (write-off)"
                  value={kasar}
                  onChange={(e) => setKasar(e.target.value)}
                  // The last stop of one party: the desktop adds the next row here (TR_CASH.cs:2312-2326); the web goes on to Save.
                  onKeyDown={(e) => {
                    if (!bareEnter(e)) return;
                    e.preventDefault();
                    saveRef.current?.focus();
                  }}
                />
              </div>
              {employeeBox}
              <div className="field">
                <label>PAN (if &gt; cash limit)</label>
                <input aria-label="PAN" value={pan} onChange={(e) => setPan(e.target.value)} />
              </div>
            </>
          )}
        </div>

        {multi && (
          <>
            <CashBankGrid
              lines={mlines}
              setLines={setMlines}
              bank={bankLayout}
              totals={mTotals}
              activeRow={activeRow}
              onActiveRow={setActiveRow}
              onKeyDown={handleGridKey}
            />
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 8 }}
              onClick={() => setMlines((ls) => [...ls, mblank()])}
            >
              + Add line
            </button>
            <div className="row" style={{ marginTop: 8 }}>
              {employeeBox}
            </div>
          </>
        )}
        <div className="toolbar" style={{ marginTop: 10 }}>
          <VoucherStepButtons numberBox={voucherNoRef} disabled={busy} />
          <PrintCopySelect value={print.printCopy} onChange={print.setPrintCopy} />
          <span className="spacer" />
          {loadedVch && (
            <>
              <PrintButtons
                book={coBook}
                vch={loadedVch}
                voucherLabel="Print Voucher"
                cheques={kind === 'payment' && bankLayout}
                print={print}
              />
              <button type="button" onClick={resetForm} disabled={busy}>
                New
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => void removeVoucher()}
                disabled={busy}
              >
                Delete
              </button>
            </>
          )}
          <button className="primary" data-save-mnemonic ref={saveRef} disabled={busy || !coBook}>
            {busy ? 'Saving…' : loadedVch ? `Update #${loadedVch}` : `Save ${title}`}
          </button>
        </div>
      </form>
      {err && <div className="msg err">{err}</div>}
      <CashBankSaved
        res={res}
        title={title}
        cheques={kind === 'payment' && bankLayout}
        chequeLink={mode === 'cheque' ? res?.chequeLink : undefined}
        print={print}
      />
      {f1 && (
        <CashBankF1List
          rows={f1}
          onClose={() => setF1(null)}
          onLoad={(vchNo) => {
            setF1(null);
            void loadVoucher(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus());
          }}
        />
      )}
      {coBook && (
        <VoucherList
          table="CASH_DATA"
          book={coBook}
          deleteBase={ep}
          confirmDelete={deletion.confirmListDelete}
          onLoad={(vchNo) => void loadVoucher(vchNo)}
          printHref={(v) => print.voucherHref(coBook, v)}
          reloadKey={res?.vchNo}
        />
      )}
    </div>
  );
}
