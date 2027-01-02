'use client';
import { START_PAGE } from '../lib/keptScreens';
import { cashBankForms, cashGridTotals, toIsoDate } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { ActionBar } from './ActionBar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { closeToHome } from '../lib/keptScreens';
import { ApiError } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { financeMainBooks, initialFinanceMode } from '../lib/financeBooks';
import { BookSelect, type ScopeBook } from './BookSelect';
import { VoucherList } from './VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { LookupPicker, PartyPicker } from './LookupPicker';
import { EmployeeField } from './PurchaseVoucherHelps';
import { PartyBalance } from './PartyBalance';
import { RateTicker } from './RateTicker';
import { useGridKeyboard } from './GridKeyboard';
import { todayLocal } from '../lib/localDate';
import { useBusinessScope, useTenantFeature } from './BusinessScope';
import { DesktopDateInput } from './DesktopDateInput';
import { CashBankGrid, blankLine, mblank, type MLine } from './CashBankGrid';
import { VoucherLinesHelp, type CashBankF1Row } from './VoucherLinesHelp';
import { CashBankSettlementBoxes } from './CashBankSettlementBoxes';
import { CashBankBookBalance } from './CashBankBookBalance';
import { CashBankSaved, PrintButtons } from './CashBankSaved';
import { CashAmountInput } from './CashAmountInput';
import { PrintMenu } from './WholesalePrintBar';
import {
  companyFlag,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../lib/companySettings';
import { CompanySettingsAlert } from './CompanySettingsAlert';
import { closeZoomed, openedByZoom } from '../lib/voucherZoom';
import { renumberNotice } from '../lib/voucherRenumber';
import { ContraClockBoxes } from './ContraClock';
import { ContraStepButtons } from './ContraStepButtons';
import { useCashBankPrint } from '../lib/cashBankPrint';
import { useVoucherDelete } from '../lib/cashBankDelete';
import { useEmployeeBox } from '../lib/useEmployeeBox';
import { useCashBankEntryState } from '../lib/cashBankEntryState';
import { useKnownBook } from '../lib/useKnownBook';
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
  gridLinesBody,
  lineWithoutAccount,
  linesFromVoucher,
  numberAfterSave,
  payeeAfterPick,
  type SingleEntry,
} from '../lib/cashBankEntry';

export default function PaymentForm({ kind }: { kind: 'receipt' | 'payment' }) {
  const { del, get, postCommand, put } = useScreenApi();
  const router = useRouter();
  const ep = kind === 'receipt' ? '/receipts' : '/payments';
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
  const knownBook = useKnownBook(coBook);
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
  const [kasar, setKasar] = useState('');
  const employee = useEmployeeBox();
  const empCode = employee.code;
  const [cardCommissionPct, setCardCommissionPct] = useState('');
  const [bankName, setBankName] = useState('');
  const [upiId, setUpiId] = useState('');
  // The desktop has the grid only (TR_CASH.cs:1730-1828). The boxes of one party are the web's card and UPI receipt (D17).
  const webMode = mode === 'card' || mode === 'upi';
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
  const handleGridKey = useGridKeyboard({
    rowCount: mlines.length,
    // Kasar is the last stop of a row; Remark after it takes no Enter (TR_CASH.cs:2311-2327).
    columnCount: bankLayout ? 8 : 5, // Sr first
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
    notice?: string;
    emptied?: boolean;
  } | null>(null);
  const [f1, setF1] = useState<CashBankF1Row[] | null>(null);
  // G101: TR_CASH opens the Print Menu after every save (TR_CASH.cs:3098-3104, :3262; U350).
  const selectedMain = String(books.find((b) => b.CO_BOOK === coBook)?.MAIN_BOOK ?? '')
    .trim()
    .toUpperCase();
  // The right of the open menu: Cash Received, Bank Received, Cash Payment or Bank Payment (TR_CASH.cs:2378).
  const menuForm = cashBankForms(kind, selectedMain, mode)[0]!;
  // lblBook (TR_CASH.cs:3373): the desktop's name of the form, Cash or Bank by the menu it was opened from.
  const title = `${mode === 'cash' ? 'Cash' : 'Bank'} ${kind === 'receipt' ? 'Received' : 'Payment'}`;
  const print = useCashBankPrint(kind, menuForm);
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const settings = settingsState.values;
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedVch, setLoadedVch] = useState('');
  /** U498: counts the vouchers this form has held: a cleared form and an opened voucher are each another one. */
  const entryNo = useRef(0);
  /**
   * The voucher date box (mVchDate). A new voucher's Clearing Dt cells follow a change of it until the operator types
   * another date over them (CommPassAdd, TR_CASH.cs:1861-1868; mVchDate_KeyDown, :3503-3509; U241). A loaded voucher
   * keeps the dates it was saved with, as DISPLAY_DATA leaves the cells it refilled.
   */
  function changeVoucherDate(next: string) {
    if (!loadedVch) {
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
  // EMP_AS_USER (TR_CASH.cs:2669-2672): a new voucher opens with the user's own employee, once the answer is here.
  useEffect(() => {
    if (!loadedVch && entry.employee && !empCode) employee.show(entry.employee);
    // Later vouchers take it in clearScreen; a voucher opened meanwhile keeps the employee it was saved with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.employee]);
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
    // B394: rights not known (a lost /me answer): the question, and the save's route decides.
    if (loadedVch && deletion.rightsKnown && !deletion.canDelete)
      return window.alert(DELETE_RIGHTS_MESSAGE);
    if (!window.confirm(BLANK_ROW_QUESTION)) return;
    setMlines((rows) => rows.map((l, i) => (i === row ? mblank() : l)));
    window.alert(BLANK_ROW_DONE);
  }
  const voucherNoRef = useRef<HTMLInputElement>(null);
  // Voucher No: the screen's numbers (the next one, a loaded voucher) and the operator's; a late next-number answer never
  // replaces a typed number or an open voucher's (lib/voucherNoBox).
  const numberBox = useVoucherNoBox(voucherNoRef);
  // The box is read-only until a double click (tVchNo_DoubleClick, TR_CASH.cs:3428-3430) and again once a voucher is
  // shown (DISPLAY_DATA, :2837). Its keys (F1, Up, Down, Enter) work either way.
  const [numberOpen, setNumberOpen] = useState(false);
  // mDay is written when the form clears and when a voucher is shown, not when another date is typed (:2625, :2762).
  const [dayDate, setDayDate] = useState(() => vchDate);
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
   * (:2609-2619), the voucher date back to today (:2623), Employee blank or, with Employee as User, the user's own
   * (:2669-2673), no voucher open. Mode and Book are the menu's, so they stay. The blank row the grid reopens with
   * carries today in its Clearing Dt cell (CommPassAdd, TR_CASH.cs:1861-1868; U241).
   */
  function clearScreen() {
    entryNo.current += 1;
    for (const clear of [
      setPartyAc,
      setPartyName,
      setAmount,
      setKasar,
      setNarration,
      setBankName,
      setUpiId,
      setCardCommissionPct,
    ])
      clear('');
    employee.show(entry.employee);
    setDayDate(todayLocal());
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
    print.clearNote();
    setF1(null);
    setFocusTick((tick) => tick + 1);
  }

  async function loadVoucher(vchNo: string): Promise<boolean> {
    setErr('');
    setRes(null);
    const asked = (entryNo.current += 1);
    const book = coBook || (await knownBook());
    try {
      const d = await get<any>(
        `${ep}/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(book)}`,
      );
      if (asked !== entryNo.current) return false; // U498: cleared, or another voucher asked for, meanwhile
      setLoadedVch(vchNo);
      // TR_CASH DISPLAY_DATA refills the grid from every CASH_DATA row (TR_CASH.cs:2742-2834).
      const rows: any[] = Array.isArray(d.lines) ? d.lines : [];
      const savedDate = toIsoDate(d.vchDate ?? todayLocal());
      const savedMode = String(d.mode ?? 'cash');
      const grid = linesFromVoucher(rows, savedDate);
      if (grid.length) setMlines(grid);
      setActiveRow(0);
      // DISPLAY_DATA shows row 1's party balance in LOpAmt (TR_CASH.cs:2786-2804).
      setGridBalanceAc(grid[0]?.partyAc ?? '');
      setPartyAc(String(d.partyAc ?? d.acCode ?? ''));
      setPartyName(String(d.partyName ?? d.acName ?? ''));
      setAmount(amountCell(String(d.amount ?? d.recAmt ?? d.totAmt ?? '')));
      // The reader still tells a generic book's cheque voucher apart; it is a bank voucher with a Chq No.
      setMode(savedMode === 'cheque' ? 'bank' : savedMode);
      setBankAc(String(d.bankAc ?? ''));
      setBankName(String(d.bankName ?? ''));
      setLockDate(String(d.lockDate ?? ''));
      setUserDelete(d.userDelete === true);
      setHiddenNo(String(d.hiddenVoucherNo ?? ''));
      setNarration(String(rows[0]?.itDesc ?? d.description ?? ''));
      setKasar(amountCell(String(d.kasar ?? '')));
      employee.show(String(d.empCode ?? ''));
      setVchDate(savedDate);
      setDayDate(savedDate);
      setNumberOpen(false);
      // DISPLAY_DATA shows the clock the voucher was saved with (TR_CASH.cs:2763).
      entry.show(String(d.vchTime ?? ''));
      numberBox.show(vchNo);
      return true;
    } catch (e) {
      if (asked !== entryNo.current) return false;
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
  }, [numberKeys.listKey, coBook, ep, get]);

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
    void print.openMenu(coBook, String(vchNo).padStart(5, '0'));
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
    // B407: Save waits while the settings load and after a failed read (lib/companySettings).
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setErr(settingsBlock);
    setErr('');
    setRes(null);
    if (!coBook) {
      setErr('select the configured book first');
      return;
    }
    setBusy(true);
    try {
      if (!webMode) {
        const lines = gridLinesBody(mlines, bankLayout);
        // An opened voucher saved with nothing in its grid is removed, as TR_CASH.cs:2988-2990 leaves it. A row that
        // still misses its account is not nothing.
        const unfinished = lineWithoutAccount(mlines);
        if (!lines.length && (!loadedVch || unfinished)) {
          setErr(
            unfinished
              ? `Please Insert Party In Row ${unfinished} and try.....`
              : 'Please Insert Party and Amount and try.....',
          );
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
        const r: { vchNo: number; total?: number; emptied?: boolean } = loadedVch
          ? await put(`${ep}/multi/${encodeURIComponent(loadedVch)}`, multiBody)
          : await postCommand<{ vchNo: number; total?: number }>(
              `${ep}/multi`,
              multiBody,
              command.key,
            );
        if (r.emptied) {
          if (openedByZoom()) return closeZoomed(router);
          resetForm();
          return setRes({ ...r, coBook });
        }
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
        setRes({ ...r, coBook, notice: takenNotice(r.vchNo) });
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

  // The user's own employee is what a blank form opens with, not something entered.
  const typedEmp = empCode === entry.employee ? '' : empCode;
  const entered = entryHasText({ ...single, empCode: typedEmp }, mlines, vchDate);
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
      closeToHome(router);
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
    <EmployeeField
      empCode={empCode}
      empName={employee.name}
      maxLength={3}
      enterTo={saveRef} // the next box of the desktop's form ({tab}, TR_CASH.cs:3619-3623; U340)
      onChange={employee.set}
    />
  );

  return (
    <div className="desk-form desk-money">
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
          )}
        </h1>
        <div className="desk-strip" style={{ marginLeft: 'auto' }}>
          <RateTicker />
        </div>
        <CashBankBookBalance book={entry.book} />
      </div>
      <CompanySettingsAlert status={settingsState.status} />
      {webMode && (
        <PartyBalance acCode={partyAc} date={vchDate} time={loadedVch ? entry.time : ''} />
      )}
      <form className="panel" onSubmit={submit} onKeyDown={formKey}>
        <div className="row">
          <div className="field">
            <label>Vch No</label>
            <input
              aria-label="Voucher No"
              ref={voucherNoRef}
              // The form opens with the cursor here although the box is locked (TR_CASH.cs:2601, :3402).
              data-initial-focus
              value={voucherLookup}
              maxLength={8} // TR_CASH.cs:1359
              readOnly={!numberOpen}
              onDoubleClick={() => setNumberOpen(true)}
              onChange={(e) => numberBox.type(e.target.value)}
              onKeyDown={numberKeys.onKeyDown}
              // Blank until the number is read: a grey 00001 would name a number the voucher does not get.
              placeholder={nextNo}
              style={{ width: 90 }}
            />
            <VoucherNumberNote note={numberKeys.note} />
          </div>
          <div className="field">
            <label htmlFor={`${kind}-vch-date`}>Vch Date</label>
            <DesktopDateInput
              bare
              id={`${kind}-vch-date`}
              label="Voucher date"
              value={vchDate}
              coYear={coYear}
              inputRef={numberKeys.dateRef}
              onChange={changeVoucherDate}
              onAdvance={() => focusLabel(webMode ? 'Party account' : 'Line 1 party')}
            />
          </div>
          <ContraClockBoxes time={entry.time} date={dayDate} />
          {/* The desktop has no such box, the book decides (TR_CASH.cs:1743-1794). It is here for card and UPI only (D17). */}
          {cardUpiShown && (
            <div className="field">
              <label>Mode</label>
              <select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="cash">CASH</option>
                <option value="bank">BANK</option>
                <option value="card">CARD</option>
                <option value="upi">UPI</option>
              </select>
            </div>
          )}
          <div className="field">
            <label>Book</label>
            <BookSelect
              value={coBook}
              disabled={!!loadedVch}
              onChange={setCoBook}
              mainBooks={mainBooks}
              onBooks={setBooks}
            />
          </div>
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
          {webMode && (
            <>
              <div className="field">
                <label>Party Code</label>
                <PartyPicker
                  newAccountGroup="" // TR_CASH.cs:2254-2260
                  value={partyAc}
                  onChange={setPartyAc}
                  ariaLabel="Party account"
                  resolveTypedCode
                  onPick={(r) => {
                    setPartyName(String(r.name || ''));
                  }}
                />
              </div>
              <div className="field">
                <label>Party Name</label>
                <input value={partyName} readOnly tabIndex={-1} />
              </div>
              <div className="field" style={{ minWidth: 240 }}>
                <label>Narration</label>
                <input
                  aria-label="Narration"
                  value={narration}
                  maxLength={240}
                  onChange={(e) => setNarration(cashBankTyped(e.target.value))}
                />
              </div>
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
                  // A card or UPI receipt has one party, so there is no next row to go to.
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

        {!webMode && (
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
                voucherLabel="Print"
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
          onExit={() => closeToHome(router)}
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
        print={print}
        onClose={() => setRes(null)}
      />
      {f1 && (
        <VoucherLinesHelp
          form="cash"
          rows={f1}
          onPick={(vchNo) => {
            setF1(null);
            void loadVoucher(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus());
          }}
          onClose={() => {
            setF1(null);
            voucherNoRef.current?.focus();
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
