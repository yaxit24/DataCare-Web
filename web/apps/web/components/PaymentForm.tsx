'use client';
import { cashBankForms, cashGridTotals, toIsoDate } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { ActionBar } from './ActionBar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { postCommand, put, get, del, ApiError } from '../lib/api';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { financeMainBooks, initialFinanceMode } from '../lib/financeBooks';
import { BookSelect, type ScopeBook } from './BookSelect';
import { VoucherList } from './VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { LookupPicker, PartyPicker } from './LookupPicker';
import { PartyBalance } from './PartyBalance';
import { RateTicker } from './RateTicker';
import { useGridKeyboard } from './GridKeyboard';
import { todayLocal } from '../lib/localDate';
import { useBusinessScope, useTenantFeature } from './BusinessScope';
import { DesktopDateInput } from './DesktopDateInput';
import { CashBankGrid, blankLine, mblank, type MLine } from './CashBankGrid';
import { CashBankF1List, type CashBankF1Row } from './CashBankF1List';
import { CashBankChequeBoxes } from './CashBankChequeBoxes';
import { CashBankSettlementBoxes } from './CashBankSettlementBoxes';
import { CashBankBookBalance } from './CashBankBookBalance';
import { CashBankSaved, PrintButtons } from './CashBankSaved';
import { CashAmountInput } from './CashAmountInput';
import { PrintMenu } from './WholesalePrintBar';
import { companyFlag, useCompanySettings } from '../lib/companySettings';
import { closeZoomed, openedByZoom } from '../lib/voucherZoom';
import { renumberNotice } from '../lib/voucherRenumber';
import { ContraClockBoxes } from './ContraClock';
import { ContraStepButtons } from './ContraStepButtons';
import { useCashBankPrint } from '../lib/cashBankPrint';
import { useVoucherDelete } from '../lib/cashBankDelete';
import { useCashBankEntryState } from '../lib/cashBankEntryState';
import { useNextVoucherNo } from '../lib/cashBankNextNumber';
import { useVoucherNoBox } from '../lib/voucherNoBox';
import { focusLabel } from '../lib/gridFocus';
import { plainEnter } from '../lib/contraKeys';
import {
  BLANK_ROW_DONE,
  BLANK_ROW_QUESTION,
  DELETE_QUESTION,
  DELETE_RIGHTS_MESSAGE,
  DELETE_SUCCESS,
  amountCell,
  amountEnterStays,
  buildSingleBody,
  cashBankTyped,
  entryHasText,
  escapeAction,
  followVoucherDate,
  kasarEnterTarget,
  gridLinesBody,
  hasBankCells,
  hasChequeCells,
  linesFromVoucher,
  numberAfterSave,
  payeeAfterPick,
  type SingleEntry,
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
  const { coYear } = useBusinessScope();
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
  // The bank layout's Clearing Dt and Charges cells of one party (TR_CASH.cs:1756-1771). The Clearing Dt holds the
  // voucher date until it is typed over: the desktop fills the cell when the row is appended (CommPassAdd,
  // TR_CASH.cs:1861-1868; U241), which for the one party the web's boxes stand for is the moment the screen opens.
  const [clrDate, setClrDate] = useState(() => vchDate);
  const [charges, setCharges] = useState('');
  const [chqPrintName, setChqPrintName] = useState('');
  const [pan, setPan] = useState('');
  const [kasar, setKasar] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [cardCommissionPct, setCardCommissionPct] = useState('');
  const [bankName, setBankName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [multi, setMulti] = useState(false);
  const [mlines, setMlines] = useState<MLine[]>(() => [blankLine(vchDate)]);
  // The grid row whose Chq Ac Name / Bank Name boxes are shown (TR_CASH MSG_RowColChange, :3718-3726).
  const [activeRow, setActiveRow] = useState(0);
  // U262: the party whose balance the grid's LOpAmt label shows (TR_CASH.cs:2275-2289, :2786-2804; blank after CLEAR_DATA :2664).
  const [gridBalanceAc, setGridBalanceAc] = useState('');
  // CASH_DATA.IT_DESC of a single-party voucher: the row's Remark (TR_CASH.cs:3040, grid column 9).
  const [narration, setNarration] = useState('');
  // The bank book layout shows the cheque, clearing date and charges cells (TR_CASH.cs:1754-1772).
  const bankLayout = mode !== 'cash';
  // A new grid row: CommPassAdd fills its Clearing Dt with the voucher date (TR_CASH.cs:1861-1868; U241).
  const newLine = () => blankLine(vchDate);
  // P1-5: mounted once here so both /txn/payment and /txn/receipt honour the keyboard contract.
  // Only the multi-line mode renders a grid; the single-party mode has no rows to navigate.
  const handleGridKey = useGridKeyboard({
    rowCount: mlines.length,
    onAppendRow: () => setMlines((rows) => [...rows, newLine()]),
    onRemoveRow: (row) => {
      blankRow(row);
      return false; // the row stays, and the cursor in it
    },
    onEscape: () => leaveEntry(),
  });
  const [res, setRes] = useState<{
    vchNo: number;
    total?: number;
    coBook: string;
    chequeLink?: string;
    notice?: string;
  } | null>(null);
  const [f1, setF1] = useState<CashBankF1Row[] | null>(null);
  // G101: TR_CASH prints the voucher straight after every save (TR_CASH.cs:3098-3104); the print shows in the page.
  const selectedMain = String(books.find((b) => b.CO_BOOK === coBook)?.MAIN_BOOK ?? '')
    .trim()
    .toUpperCase();
  // The right of the open menu: Cash Received, Bank Received, Cash Payment or Bank Payment (TR_CASH.cs:2378).
  const menuForm = cashBankForms(kind, selectedMain, mode)[0]!;
  const print = useCashBankPrint(kind, menuForm);
  const settings = useCompanySettings();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedVch, setLoadedVch] = useState('');
  /**
   * The voucher date box (mVchDate). A new voucher's Clearing Dt cells, the one party's and every grid row's, follow a
   * change of it until the operator types another date over them (CommPassAdd, TR_CASH.cs:1861-1868; mVchDate_KeyDown,
   * :3503-3509; U241). A loaded voucher keeps the dates it was saved with, as DISPLAY_DATA leaves the cells it refilled.
   */
  function changeVoucherDate(next: string) {
    if (!loadedVch) {
      setClrDate((held) => followVoucherDate(held, vchDate, next));
      setMlines((rows) =>
        rows.map((l) => ({ ...l, clrDate: followVoucherDate(l.clrDate, vchDate, next) })),
      );
    }
    setVchDate(next);
  }
  // The number the next save takes: the desktop shows it in the Voucher No box (CLEAR_DATA, B38).
  const [nextNo, setNextNo, rereadNextNo] = useNextVoucherNo(
    'CASH_DATA',
    coBook,
    loadedVch,
    res?.vchNo,
  );
  // U202, U204: what CLEAR_DATA fills on open and after every save, Delete and New (TR_CASH.cs:2605-2738): Time and balance.
  const entry = useCashBankEntryState(ep, coBook, !!loadedVch);
  const saveRef = useRef<HTMLButtonElement>(null);
  // What the voucher read carried for Delete, which checks them before it asks (TR_CASH.cs:3207-3215, U122): the company
  // Lock Date, and the voucher's own USER_DELETE = 'Y' (DISPLAY_DATA's UsDelete, :2765) that stands in for the right.
  const [lockDate, setLockDate] = useState('');
  const [userDelete, setUserDelete] = useState(false);
  const deletion = useVoucherDelete(menuForm, ep, coBook);
  // tHdVchNo, the voucher's hidden number, which a double click on the title shows (TR_CASH.cs:3626-3628).
  const [hiddenNo, setHiddenNo] = useState('');
  const [showHidden, setShowHidden] = useState(false);

  /**
   * Ctrl+D (TR_CASH.cs:2104-2126): on a saved voucher the delete right, then the question; the row's cells go blank, its
   * place and the numbers of the rows below it stay, and the change takes effect with the save.
   */
  function blankRow(row: number) {
    if (loadedVch && !deletion.canDelete) return window.alert(DELETE_RIGHTS_MESSAGE);
    if (!window.confirm(BLANK_ROW_QUESTION)) return;
    setMlines((rows) => rows.map((l, i) => (i === row ? mblank() : l)));
    window.alert(BLANK_ROW_DONE);
  }
  const voucherNoRef = useRef<HTMLInputElement>(null);
  // Voucher No: the screen's numbers (the next one, a loaded voucher) and the operator's; a late next-number answer never
  // replaces a typed number or an open voucher's (lib/voucherNoBox).
  const numberBox = useVoucherNoBox(voucherNoRef);
  const voucherLookup = numberBox.value;
  // Bumped when the cursor goes back to Voucher No, once the box has its new value (TR_CASH.cs:2738, U116).
  const [focusTick, setFocusTick] = useState(0);
  // The boxes of the one party as typed: Save sends them, and Esc asks whether anything is entered.
  const single: SingleEntry = {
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
  };
  // TR_CASH MSG_TOT_FILL (TR_CASH.cs:1832-1859): Σ Amount "0.00", Σ Kasar "0.000".
  const mTotals = cashGridTotals(
    mlines.map((l) => ({ account: l.partyAc, amount: l.amount, kasar: l.kasar })),
  );

  // CLEAR_DATA writes the next number into Voucher No and puts the cursor there (TR_CASH.cs:2674-2683, :2738). The
  // number stays selected, as when the cursor arrives in a box, so the operator can type over it. The answer is offered:
  // a number typed or a voucher opened while it was on its way stays.
  const { offer } = numberBox;
  useEffect(() => {
    if (!loadedVch && nextNo) offer(nextNo);
  }, [nextNo, loadedVch, offer]);
  useEffect(() => {
    if (!focusTick) return;
    voucherNoRef.current?.focus();
    voucherNoRef.current?.select();
  }, [focusTick]);

  /**
   * CLEAR_DATA (TR_CASH.cs:2605-2738), the one routine behind a save, Delete and New: every box of the entry blank
   * (:2609-2619), the voucher date back to today (:2623), Employee blank (:2669-2673), no voucher open. Mode and Book are
   * the menu's, so they stay. The blank row the grid reopens with carries today in its Clearing Dt cell, and the one
   * party's Clearing Dt follows the voucher date again (CommPassAdd, TR_CASH.cs:1861-1868; U241).
   */
  function clearScreen() {
    for (const clear of [
      setPartyAc,
      setPartyName,
      setAmount,
      setKasar,
      setNarration,
      setChqNo,
      setCharges,
      setChqPrintName,
      setBankName,
      setPan,
      setUpiId,
      setCardCommissionPct,
      setEmpCode,
    ])
      clear('');
    setClrDate(todayLocal());
    setMlines([blankLine(todayLocal())]);
    setActiveRow(0);
    setGridBalanceAc('');
    setLoadedVch('');
    setLockDate('');
    setUserDelete(false);
    setHiddenNo('');
    setVchDate(todayLocal());
    entry.restart();
  }

  function resetForm() {
    clearScreen();
    numberBox.write(nextNo);
    rereadNextNo(); // CLEAR_DATA takes MAX(VCH_NO) + 1 afresh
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
      const savedDate = toIsoDate(d.vchDate ?? todayLocal());
      const grid = linesFromVoucher(rows, d.mode === 'bank' ? savedDate : '');
      if (grid.length) setMlines(grid);
      setActiveRow(0);
      // DISPLAY_DATA shows row 1's party balance in LOpAmt (TR_CASH.cs:2786-2804).
      setGridBalanceAc(grid[0]?.partyAc ?? '');
      setPartyAc(String(d.partyAc ?? d.acCode ?? ''));
      setPartyName(String(d.partyName ?? d.acName ?? ''));
      setAmount(amountCell(String(d.amount ?? d.recAmt ?? d.totAmt ?? '')));
      setMode(String(d.mode ?? 'cash'));
      setBankAc(String(d.bankAc ?? ''));
      setChqNo(String(d.chqNo ?? ''));
      // DISPLAY_DATA refills the cell the voucher was saved with (TR_CASH.cs:2782-2826): its own value, which a change
      // of the voucher date of a loaded voucher does not rewrite (U241).
      setClrDate(grid[0]?.clrDate ?? '');
      setCharges(grid[0]?.charges ?? '');
      setChqPrintName(String(d.chqPrintName ?? ''));
      setBankName(String(d.bankName ?? ''));
      setLockDate(String(d.lockDate ?? ''));
      setUserDelete(d.userDelete === true);
      setHiddenNo(String(d.hiddenVoucherNo ?? ''));
      setNarration(String(rows[0]?.itDesc ?? d.description ?? ''));
      setKasar(amountCell(String(d.kasar ?? '')));
      setEmpCode(String(d.empCode ?? ''));
      setVchDate(savedDate);
      // DISPLAY_DATA shows the clock the voucher was saved with (TR_CASH.cs:2763).
      entry.show(String(d.vchTime ?? ''));
      numberBox.show(vchNo);
      return true;
    } catch (e) {
      const said =
        e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed to load';
      // DISPLAY_DATA finds no such voucher: a new entry, cursor in the date (TR_CASH.cs:2838-2843). The save still takes
      // the book's next number and says so when it is not the one shown (:2962-2973).
      if (/voucher not found/.test(String(said))) {
        if (loadedVch) clearScreen();
        return true;
      }
      setErr(said);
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
    zoom: setCoBook, // the Ledger Report's zoom: RP_LEDR.cs:10746-10773, TR_CASH.cs:3384-3392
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
    // TR_CASH.cs:3092-3096: a voucher a report's zoom opened closes the form after its save, without a print.
    if (openedByZoom()) return closeZoomed(router);
    void print.printVoucher(coBook, String(vchNo).padStart(5, '0'));
    const next = numberAfterSave({ vchNo, edited: !!loadedVch }, nextNo);
    clearScreen();
    setNextNo(next);
    numberBox.write(next);
    setFocusTick((tick) => tick + 1);
  }

  /** TR_CASH.cs:2962-2973: a new voucher that did not get the number shown says the one it got. */
  const takenNotice = (vchNo: number) =>
    (loadedVch ? null : renumberNotice(voucherLookup, String(vchNo), 'changed')) ?? undefined;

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
        setRes({ ...r, coBook, notice: takenNotice(r.vchNo) });
        finishSave(r.vchNo);
      } else {
        const singleBody = buildSingleBody(
          { kind, coBook, vchDate, vchTime: loadedVch ? '' : entry.time, mode, bankAc, empCode },
          single,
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
        setRes({ ...r, coBook, chequeLink, notice: takenNotice(r.vchNo) });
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
  const desktopBook = !['', 'RECEIPT', 'PAYMENT'].includes(selectedMain);
  const bankNeeded = mode !== 'cash' && !desktopBook;
  // One party in the bank layout: Chq No, Clearing Dt, Charges and the Chq Ac Name and Bank Name boxes (TR_CASH.cs:1754-1772).
  const bankCells = !multi && hasBankCells(mode);
  const chequeCells = !multi && hasChequeCells(mode);

  const entered = entryHasText({ ...single, empCode }, mlines, vchDate);
  // The form as it stood when the voucher was read (OldValTot = NewValTot, TR_CASH.cs:2833-2834): Esc closes while unchanged.
  const entrySig = JSON.stringify([single, empCode, mlines, vchDate, bankAc, mode]);
  const loadedSig = useRef('');
  useEffect(() => {
    loadedSig.current = entrySig;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedVch]);

  /**
   * Esc (TR_CASH_KeyDown, TR_CASH.cs:3229-3248; U203): a form with nothing entered closes, otherwise the cursor goes to the
   * Employee box, the one box the Enter chain never visits.
   */
  function leaveEntry() {
    if (
      escapeAction({ entered, loaded: !!loadedVch, edited: entrySig !== loadedSig.current }) ===
      'close'
    )
      router.push('/');
    else focusLabel('Employee');
  }
  function formKey(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    leaveEntry();
  }
  // Employee sits under the entry as on the desktop (TR_CASH.cs:1578-1599); no Enter walk stops in it, Esc goes there (U203).
  // B141: Enter on a blank or unknown code opens the employee help (tEmpCode_KeyDown, TR_CASH.cs:3599-3618), hence `required`.
  const employeeBox = (
    <div className="field">
      <label>Employee</label>
      <LookupPicker
        entity="employees"
        value={empCode}
        onChange={setEmpCode}
        ariaLabel="Employee"
        required
      />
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
          <span onDoubleClick={() => setShowHidden(true)}>{title}</span>
          {showHidden && hiddenNo && (
            <input
              aria-label="Hidden voucher No"
              value={hiddenNo}
              readOnly
              tabIndex={-1}
              style={{ width: 80, fontSize: 12, marginLeft: 8 }}
            />
          )}{' '}
          <label style={{ fontSize: 13, fontWeight: 400, marginLeft: 12 }}>
            <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />{' '}
            Multi-line
          </label>
        </h1>
        <CashBankBookBalance book={entry.book} />
      </div>
      <RateTicker />
      {!multi && (
        <PartyBalance acCode={partyAc} date={vchDate} time={loadedVch ? entry.time : ''} />
      )}
      <form className="panel" onSubmit={submit} onKeyDown={formKey}>
        <div className="row">
          <div className="field">
            <label>Voucher No</label>
            <input
              aria-label="Voucher No"
              ref={voucherNoRef}
              value={voucherLookup}
              onChange={(e) => numberBox.type(e.target.value)}
              onKeyDown={numberKeys.onKeyDown}
              // Blank until the number is read: a grey 00001 would name a number the voucher does not get.
              placeholder={nextNo}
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
            <label htmlFor={`${kind}-vch-date`}>Date</label>
            <DesktopDateInput
              bare
              id={`${kind}-vch-date`}
              label="Voucher date"
              value={vchDate}
              coYear={coYear}
              inputRef={numberKeys.dateRef}
              onChange={changeVoucherDate}
              onAdvance={() => focusLabel(multi ? 'Line 1 party' : 'Party account')}
            />
          </div>
          <ContraClockBoxes time={entry.time} date={vchDate} />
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
                  newAccountGroup="" // TR_CASH.cs:2254-2260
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
                  maxLength={240}
                  onChange={(e) => setNarration(cashBankTyped(e.target.value))}
                />
              </div>
              {(chequeCells || bankCells) && (
                <CashBankChequeBoxes
                  chqNo={chqNo}
                  onChqNo={setChqNo}
                  payee={chqPrintName}
                  onPayee={setChqPrintName}
                  bankName={bankName}
                  onBankName={setBankName}
                  bank={bankCells ? { clrDate, onClrDate: setClrDate } : undefined}
                />
              )}
              <div className="field">
                <label>Amount</label>
                <CashAmountInput
                  label="Amount"
                  value={amount}
                  onChange={setAmount}
                  // TEXT_ENTRY_KeyDown column 5 (TR_CASH.cs:2305-2310): Enter on an Amount of zero keeps the cursor here.
                  onKeyDown={(e) => {
                    if (plainEnter(e) && amountEnterStays(amount)) e.preventDefault();
                  }}
                />
              </div>
              {bankCells && (
                <div className="field">
                  <label>Charges</label>
                  <CashAmountInput label="Charges" value={charges} onChange={setCharges} />
                </div>
              )}
              <CashBankSettlementBoxes
                kind={kind}
                mode={mode}
                cardCommissionPct={cardCommissionPct}
                onCardCommissionPct={setCardCommissionPct}
                bankName={bankName}
                onBankName={setBankName}
                upiId={upiId}
                onUpiId={setUpiId}
              />
              <div className="field">
                <label>Kasar ₹ (write-off)</label>
                <CashAmountInput
                  label="Kasar ₹ (write-off)"
                  value={kasar}
                  onChange={setKasar}
                  // The desktop adds the next row here (TR_CASH.cs:2312-2326); the web goes on to Save, stopping at PAN only when it is needed.
                  onKeyDown={(e) => {
                    if (!plainEnter(e)) return;
                    e.preventDefault();
                    if (kasarEnterTarget({ mode, amount, pan }) === 'pan') focusLabel('PAN');
                    else saveRef.current?.focus();
                  }}
                />
              </div>
              <div className="field">
                <label>PAN (if &gt; cash limit)</label>
                <input
                  aria-label="PAN"
                  value={pan}
                  // U241: the desktop has no PAN box (it refuses the save over the cash limit), so it is not a tab
                  // stop; Kasar's Enter still reaches it when the limit asks for it (kasarEnterTarget).
                  tabIndex={-1}
                  onChange={(e) => setPan(e.target.value)}
                  onKeyDown={(e) => {
                    if (!plainEnter(e)) return;
                    e.preventDefault();
                    saveRef.current?.focus();
                  }}
                />
              </div>
              {employeeBox}
            </>
          )}
        </div>

        {multi && (
          <>
            <CashBankGrid
              lines={mlines}
              setLines={setMlines}
              payee={(name, current) =>
                payeeAfterPick({ kind, mainBook: selectedMain, mode }, name, current)
              }
              onBlankRow={blankRow}
              bank={bankLayout}
              totals={mTotals}
              activeRow={activeRow}
              onActiveRow={setActiveRow}
              onKeyDown={handleGridKey}
              balanceAc={gridBalanceAc}
              onBalanceAc={setGridBalanceAc}
              vchDate={vchDate}
              // As Contra and Order Cancel: a reopened voucher reads before its saved clock; a new one sends the date alone
              // and the server completes it with the business clock it will stamp (desktop-adaptations, Account balance label).
              vchTime={loadedVch ? entry.time : ''}
            />
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 8 }}
              onClick={() => setMlines((ls) => [...ls, newLine()])}
            >
              + Add line
            </button>
            <div className="row" style={{ marginTop: 8 }}>
              {employeeBox}
            </div>
          </>
        )}
        <ActionBar
          lead={<ContraStepButtons numberBox={voucherNoRef} disabled={busy} />}
          print={
            loadedVch ? (
              <PrintButtons
                book={coBook}
                vch={loadedVch}
                voucherLabel="Print Voucher"
                menu
                cheques={kind === 'payment' && bankLayout}
                print={print}
              />
            ) : undefined
          }
          busy={busy}
          saving={busy}
          saveDisabled={!coBook}
          saveRef={saveRef}
          saveLabel={loadedVch ? `Update #${loadedVch}` : 'Save'}
          onCancel={resetForm}
          onDelete={loadedVch ? () => void removeVoucher() : undefined}
          onExit={() => router.push('/')}
        />
      </form>
      {err && <div className="msg err">{err}</div>}
      {print.menu && (
        <PrintMenu
          duplicate={companyFlag(settings, 'DUP_PRINT', 'N')}
          onPrint={print.printCopies}
          onView={print.printCopies}
          onExit={print.closeMenu}
        />
      )}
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
