'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { get, getDownload, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { usePrintGate } from '../../../../lib/formRights';
import {
  useBusinessScope,
  useRoundingPolicy,
  useEditionCode,
} from '../../../../components/BusinessScope';
import { useNoFirstQuestion } from '../../../../components/useNoFirstQuestion';
import {
  companyFlag,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../../../../lib/companySettings';
import { CompanySettingsAlert } from '../../../../components/CompanySettingsAlert';
import { BookSelect, type ScopeBook } from '../../../../components/BookSelect';
import {
  EmployeeField,
  NarrationField,
  useBookTaxProposal,
  useProposedEmployee,
} from '../../../../components/PurchaseVoucherHelps';
import { UserRequestDialog } from '../../../../components/PurchaseUserRequest';
import { userRequestOffered } from '../../../../lib/userRequestGate';
import { LookupPicker } from '../../../../components/LookupPicker';
import { VoucherList } from '../../../../components/VoucherList';
import { EntityImagePanel } from '../../../../components/EntityImagePanel';
import {
  PurchaseReturnGrid,
  type ReturnColumnSetup,
} from '../../../../components/PurchaseReturnGrid';
import {
  blankReturnTotals,
  PurchaseReturnTotals,
  returnDiscount,
  returnOutstanding,
  type ReturnAccountOption,
  type ReturnTotals,
} from '../../../../components/PurchaseReturnTotals';
import {
  PurchaseBillHelp,
  ReturnBalances,
  ReturnItemStock,
  type ReturnPurchaseBill,
} from '../../../../components/PurchaseReturnHeader';
import { ContraStepButtons } from '../../../../components/ContraStepButtons';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { VoucherDayTime } from '../../../../components/VoucherDayTime';
import { VoucherHelp } from '../../../../components/VoucherHelp';
import { PrintMenu } from '../../../../components/WholesalePrintBar';
import {
  blank,
  cell,
  gridTotals,
  isSavedLine,
  lineCommand,
  lineFromView,
  linesFromPurchase,
  skippedRows,
  type Line,
} from '../../../../lib/purchaseReturnForm';
import { useVoucherDelete } from '../../../../lib/cashBankDelete';
import { renumberNotice } from '../../../../lib/voucherRenumber';
import { todayLocal } from '../../../../lib/localDate';
import { billTotals, purchaseReturnRoundingPolicy } from '@datacare/core';
import { closeZoomed, openedByZoom } from '../../../../lib/voucherZoom';
import { SavedOverForm } from '../../../../components/SavedOverForm';
import { ActionBar } from '../../../../components/ActionBar';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useRouter } from 'next/navigation';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { isInterStateType } from '../../../../lib/interState';

const n = (v: string) => Number(v) || 0;
const today = () => todayLocal();
const failure = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.body?.message || e.body?.error || e.message : fallback;

/** The Purc Bill help lists the books whose MAIN_BOOK is PURCHASE and no other (TR_KR_ISU.cs:6779). */
const ORIGINAL_PURCHASE_BOOKS = ['PURCHASE'];
/** The walk-in party, whose name and address are typed on the bill (:6582-6679). */
const WALK_IN = '00050';
const FORM = 'Purchase/Purchase Return';
const blankAddress = () => ({ add1: '', add2: '', add3: '', city: '', mobile: '' });
const noFacts = () => ({ lockDate: '', userDelete: false, hiddenNo: '', vchTime: '', vchDate: '' });
interface ReturnHelps {
  columns: ReturnColumnSetup[];
  chequeAccounts: ReturnAccountOption[];
  cardAccounts: ReturnAccountOption[];
  duplicatePrint: boolean;
  rowChange: boolean;
}
/** B101: a new return proposes tax only on a tax-invoice book (TR_KR_ISU.cs:4563-4577, proposedTaxRow). */
/** TR_KR_ISU.cs:5371, :5388, :6910. */
const DELETE_QUESTION = 'Are You Sure To Delete This Voucher now?';
const DELETE_DONE = 'Delete Success.';
const IMPORT_QUESTION = 'All Item In This Voucher Import?';

function PurchaseReturnPage() {
  const { del, post, put } = useScreenApi();
  const router = useRouter();
  const noFirst = useNoFirstQuestion();
  const add1Ref = useRef<HTMLInputElement>(null);
  const focusFirstTag = () =>
    document.querySelector<HTMLElement>('input[aria-label="TagNo line 1"]')?.focus();
  const settingsState = useCompanySettingsState();
  const companySettings = settingsState.values;
  const { coYear, lcCode } = useBusinessScope();
  const roundingPolicy = useRoundingPolicy();
  const [coBook, setCoBookState] = useState('');
  // B397: the book and the opened voucher reach the tax proposal at the moment they are set (useBookTaxProposal).
  function setCoBook(code: string) {
    bookTax.showBook(code);
    setCoBookState(code);
  }
  // TR_KR_ISU reopens a saved voucher by number (tVchNo_KeyDown -> DISPLAY_DATA, :5709, :4612) and saves it
  // through the same handler as a new one; loadedVchNo is the voucher being edited ('' for a new one).
  const [voucherLookup, setVoucherLookup] = useState('');
  const [loadedVchNo, setLoadedVchNoState] = useState('');
  function setLoadedVchNo(vchNo: string) {
    bookTax.showVoucher(vchNo);
    setLoadedVchNoState(vchNo);
  }
  const [savedVchNo, setSavedVchNo] = useState<number | undefined>();
  // N245 (D5): the version the loaded voucher was read with; an edit and a delete send it back.
  const [loadedVersion, setLoadedVersion] = useState('');
  const [vchDate, setVchDate] = useState(today);
  // The original purchase this return reverses (Purc Bill, an optional help). B218: a tagged return may name none;
  // the writer then takes the tag from stock, otherwise from that voucher's own lines (resolvePurchaseReturnTags).
  const [origBook, setOrigBook] = useState('');
  const [origYear, setOrigYear] = useState(coYear);
  const [origVchNo, setOrigVchNo] = useState('');
  const [acCode, setAcCode] = useState('');
  const [acName, setAcName] = useState('');
  const [billNo, setBillNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [address, setAddress] = useState(blankAddress);
  // B247: no tax until the book is known: TR_KR_ISU fills the tax row (code 10) only on a 'T' book (TR_KR_ISU.cs:4505-4521);
  // any other book keeps it blank, so a return there totals its taxable amount.
  const [totals, setTotals] = useState<ReturnTotals>(blankReturnTotals);
  const [interState, setInterState] = useState(false);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const settings = useMemo(
    () => ({
      itemRateDecimals: roundingPolicy.itemRateDecimals,
      labourRateFromNet: companyFlag(companySettings, 'LBR_RATE_GEN', 'N'),
    }),
    [roundingPolicy.itemRateDecimals, companySettings],
  );
  // What the loaded voucher's delete, hidden number and opening balance need (DISPLAY_DATA).
  const [facts, setFacts] = useState(noFacts);
  const [showHidden, setShowHidden] = useState(false);
  const [helps, setHelps] = useState<ReturnHelps | null>(null);
  const [bills, setBills] = useState<ReturnPurchaseBill[] | null>(null);
  const [printMenu, setPrintMenu] = useState('');
  useEffect(() => {
    let live = true;
    get<ReturnHelps>('/purchase-returns/entry-helps')
      .then((answer) => live && setHelps(answer))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  // The desktop's image buttons act on the CURRENT grid row, so the row that last held focus
  // owns the photograph. It persists after blur so clicking the panel does not clear it.
  const [imageRow, setImageRow] = useState(0);
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');
  const [printDoc, setPrintDoc] = useState(''); // the print the menu asked for
  const printGate = usePrintGate(FORM, setErr); // TR_KR_ISU BtnPrint_Click
  const deleting = useVoucherDelete(FORM, '/purchase-returns', coBook);
  const [busy, setBusy] = useState(false);
  // G05: tEmpCode (TR_KR_ISU.cs:4580-4584, :5112) and U14: tVchDesc with its F1 list (:5113, :6029-6060).
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [vchDesc, setVchDesc] = useState('');
  const [freshKey, setFreshKey] = useState(0);
  const [requestOpen, setRequestOpen] = useState(false);
  // U14 / D33: the date F1 user request only where the edition has User Request (lib/userRequestGate.ts).
  const requestOffered = userRequestOffered(useEditionCode());
  const [note, setNote] = useState('');
  const booksRef = useRef<ScopeBook[]>([]);
  // B113: the tax row by code (TR_KR_ISU.cs:6396); a new return proposes code 10 on a 'T' book (:4563-4577).
  // B397: always for the book on the screen, never one a closure remembers.
  const bookTax = useBookTaxProposal('/purchase-returns', booksRef, (proposed) =>
    setTotals((t) => ({ ...t, taxCode: proposed.code, taxRatePct: proposed.pct })),
  );
  const taxCodes = bookTax.taxCodes;
  const numberRef = useRef<HTMLInputElement>(null);
  const origVchRef = useRef<HTMLInputElement>(null);
  const billNoRef = useRef<HTMLInputElement>(null);
  const supplierWrap = useRef<HTMLDivElement>(null);

  function chooseBook(code: string) {
    setCoBook(code);
    setBooksRead((read) => ({ ...read, own: true }));
    bookTax.propose(); // nothing on an opened voucher
  }

  useProposedEmployee('/purchase-returns', freshKey, (code, name) => {
    if (loadedVchNo) return;
    setEmpCode(code);
    setEmpName(name);
  });

  // U14: F1 on the date of an opened voucher sends a user request (TR_KR_ISU.cs:5750-5757).
  useEffect(() => {
    const input = numberKeys.dateRef.current;
    if (!input || !loadedVchNo || !requestOffered) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'F1') return;
      event.preventDefault();
      event.stopPropagation();
      setRequestOpen(true);
    };
    input.addEventListener('keydown', onKey);
    return () => input.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedVchNo, requestOffered]);

  const scopeQuery = () =>
    `coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}`;

  const grid = gridTotals(lines);
  const discountAmount = returnDiscount(totals, grid.labourAmount);
  const bill = billTotals(
    {
      lineNetTotal: grid.netAmount,
      discountAmount: n(discountAmount),
      taxRatePct: n(totals.taxRatePct),
      interState,
      exactTaxable: true, // the tax is on net less discount as it stands (TR_KR_ISU.cs:6456)
    },
    purchaseReturnRoundingPolicy(roundingPolicy),
  );

  // B38: Voucher No holds the book's next number as its value, on open and after every save (CLEAR_DATA, TR_KR_ISU.cs).
  const next = useSaleNextNumber(coBook, loadedVchNo, savedVchNo, setVoucherLookup, 'PR_DATA');

  function newReturn() {
    setTimeout(() => numberRef.current?.focus()); // CLEAR_DATA ends in Vch No (TR_KR_ISU.cs:4551)
    waiting.current = null;
    next.reset(loadedVchNo ? '' : next.nextNo); // CLEAR_DATA writes the next number again
    setLoadedVchNo('');
    setLoadedVersion('');
    setVchDate(today());
    setOrigBook('');
    setOrigYear(coYear);
    setOrigVchNo('');
    setAcCode('');
    setAcName('');
    setBillNo('');
    setBankName('');
    setAddress(blankAddress());
    setTotals(blankReturnTotals());
    bookTax.propose(); // the book shown now: newReturn may run after an await (B397)
    setFacts(noFacts());
    setShowHidden(false);
    setInterState(false);
    setLines([blank()]);
    setImageRow(0);
    setResult(null);
    setPrintDoc('');
    setErr('');
    setNote('');
    setEmpCode('');
    setEmpName('');
    setVchDesc('');
    setFreshKey((k) => k + 1);
  }

  /** Hydrate every field the API returns, so an unchanged save writes the same rows. */
  async function loadReturn(requested = voucherLookup, byKey = false): Promise<boolean> {
    if (!coBook || !requested.trim()) {
      setErr('select the return book and enter a voucher number first');
      return false;
    }
    if (next.isNext(requested.trim())) return true; // Load on the book's next number is the new entry (B38)
    setErr('');
    setNote('');
    setBusy(true);
    try {
      const view = await get<any>(
        `/purchase-returns/${encodeURIComponent(requested.trim())}?${scopeQuery()}`,
      );
      setLoadedVchNo(String(view.voucherNo));
      setLoadedVersion(String(view.version ?? ''));
      setVoucherLookup(String(view.voucherNo));
      setResult(null);
      setVchDate(String(view.vchDate));
      setOrigBook(String(view.origBook ?? ''));
      setOrigYear(String(view.origYear ?? '') || coYear);
      setOrigVchNo(String(view.origVchNo ?? ''));
      setAcCode(String(view.acCode ?? ''));
      setAcName(String(view.acName ?? ''));
      setBillNo(String(view.billNo ?? ''));
      setBankName(String(view.bankName ?? ''));
      setAddress({
        add1: String(view.add1 ?? ''),
        add2: String(view.add2 ?? ''),
        add3: String(view.add3 ?? ''),
        city: String(view.city ?? ''),
        mobile: String(view.mobile ?? ''),
      });
      setTotals({
        discountPct: cell(view.discountPct),
        discountAmount: cell(view.discountAmount),
        taxCode: String(view.taxCode ?? ''),
        taxRatePct: cell(view.taxRatePct) || '0',
        roundOff: cell(view.roundOff),
        chequeAc: String(view.bankAc ?? ''),
        chequeNo: String(view.chequeNo ?? ''),
        chequeAmt: cell(view.chequeAmt),
        cardAc: String(view.cardAc ?? ''),
        cardAmt: cell(view.cardAmt),
        cashAmt: cell(view.cashAmt),
        kasar: cell(view.kasar),
      });
      setFacts({
        lockDate: String(view.lockDate ?? ''),
        userDelete: view.userDelete === true,
        hiddenNo: String(view.hiddenVoucherNo ?? ''),
        vchTime: String(view.vchTime ?? ''),
        vchDate: String(view.vchDate ?? ''),
      });
      setInterState(!!view.interState);
      setEmpCode(String(view.empCode ?? ''));
      setEmpName('');
      setVchDesc(String(view.vchDesc ?? ''));
      const loaded: Line[] = (view.lines ?? []).map((line: Record<string, unknown>) =>
        lineFromView(line),
      );
      setLines(loaded.length ? loaded : [blank()]);
      setImageRow(0);
      return true;
    } catch (e) {
      const said = failure(e, 'load failed');
      // DISPLAY_DATA finds no such voucher: the cursor goes to the date for a new entry (:4838-4843).
      if (byKey && /purchase return not found/.test(String(said))) {
        if (loadedVchNo) newReturn();
        return true;
      }
      setErr(said);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // tVchNo_KeyDown (:5637-5756): Enter opens the number, F1 lists, Up and Down step, as the "<" and ">" buttons do.
  const numberKeys = useVoucherNumberKeys({
    table: 'PR_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) => loadReturn(vchNo, true),
    fresh: newReturn,
    zoom: setCoBook,
  });

  // BtnDelete_Click (:5303-5313): the Lock Date, the delete right, and only then the question.
  async function removeLoadedReturn() {
    if (!loadedVchNo) return;
    const refused = deleting.refusal(facts);
    if (refused) {
      setErr(refused);
      return;
    }
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/purchase-returns/${encodeURIComponent(loadedVchNo)}?${scopeQuery()}&expectedVersion=${encodeURIComponent(loadedVersion)}`,
      );
      newReturn();
      setNote(DELETE_DONE);
    } catch (e) {
      setErr(deleting.errorText(e));
    } finally {
      setBusy(false);
    }
  }

  // The form opens before its two books and the settings are read; the desktop has them first. Enter, F1 or Import pressed
  // meanwhile waits for them: without the original book an Enter opened the help over the number just typed.
  const [booksRead, setBooksRead] = useState({ own: false, original: false });
  const ready = booksRead.own && booksRead.original && settingsState.status !== 'loading';
  const waiting = useRef<'bills' | 'import' | null>(null);
  function askPurchase(what: 'bills' | 'import') {
    if (!ready) waiting.current = what;
    else void (what === 'bills' ? openBills() : importPurchase());
  }
  useEffect(() => {
    const what = waiting.current;
    if (!ready || !what) return;
    waiting.current = null;
    askPurchase(what);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Import the original purchase (desktop tConsiNo_KeyDown, TR_KR_ISU.cs:6879-6987): the supplier is taken from it at
  // once (:6903-6909); only after "All Item In This Voucher Import?" is answered Yes are its lines put in the grid
  // with their tag instances (:6910-6981). The tax row is the return book's own, so it is not copied.
  // A number the help does not know opens it (:6826-6830).
  async function openBills() {
    setErr('');
    try {
      setBills(await get<ReturnPurchaseBill[]>(`/purchase-returns/purchase-bills?${scopeQuery()}`));
    } catch (e) {
      setErr(failure(e, 'purchase list failed'));
    }
  }
  async function importPurchase() {
    if (!origBook || !origVchNo.trim()) {
      await openBills();
      return;
    }
    setErr('');
    setBusy(true);
    try {
      const view = await get<any>(
        `/purchases/${encodeURIComponent(origVchNo.trim())}?coBook=${encodeURIComponent(origBook)}&coYear=${encodeURIComponent(origYear)}&lcCode=${encodeURIComponent(lcCode)}`,
      );
      setOrigVchNo(String(view.voucherNo));
      setAcCode(String(view.acCode ?? ''));
      setAcName(String(view.acName ?? ''));
      setInterState(!!view.interState);
      // Yes or No, the cursor ends in the party code (:6909, :6914; V15-02). The boxes are disabled until this ends.
      setTimeout(() => supplierWrap.current?.querySelector('input')?.focus());
      if (!window.confirm(IMPORT_QUESTION)) return;
      // Ref No stays as typed (:6808-6909).
      const imported = linesFromPurchase(view.lines ?? [], settings);
      setLines(imported.length ? imported : [blank()]);
    } catch (e) {
      const said = failure(e, 'import failed');
      if (/not found/.test(String(said))) await openBills();
      else setErr(said);
    } finally {
      setBusy(false);
    }
  }

  /** BtnPrint_Click: the print right, then the Print Menu (TR_KR_ISU.cs:5372-5385), after a save too (:5251; U350). */
  function openPrintMenu(vchNo: string) {
    setPrintDoc('');
    if (printGate.canPrint) setPrintMenu(vchNo);
    else setErr('You Have No Print Rights.....');
  }

  async function showPrint(vchNo: string, copies = '') {
    setPrintDoc('');
    try {
      const { blob } = await getDownload(
        `/purchase-returns/${encodeURIComponent(vchNo)}/print?${scopeQuery()}&format=html${copies ? `&copies=${copies}` : ''}`,
      );
      setPrintDoc(await blob.text());
    } catch {
      setPrintDoc('');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const settingsBlock = companySettingsSaveBlock(settingsState); // B407
    if (settingsBlock) return setErr(settingsBlock);
    const shownNo = voucherLookup;
    // :5090: a row without an item, or without a net weight and an amount, is not written; the screen says which.
    const skipped = skippedRows(lines);
    setErr('');
    setNote('');
    setResult(null);
    setBusy(true);
    try {
      const body = {
        coBook,
        coYear,
        vchDate,
        origBook: origVchNo.trim() ? origBook || undefined : undefined,
        origYear: origVchNo.trim() ? origYear || undefined : undefined,
        origVchNo: origVchNo.trim() || undefined,
        acCode,
        acName: acName || undefined,
        billNo: billNo || undefined,
        taxRatePct: n(totals.taxRatePct),
        taxCode: totals.taxCode || undefined,
        interState,
        discountPct: n(totals.discountPct),
        discountAmount: n(discountAmount),
        roundOff: n(totals.roundOff),
        lines: lines.filter(isSavedLine).map(lineCommand),
        cashAmt: n(totals.cashAmt),
        chequeAmt: n(totals.chequeAmt),
        cardAmt: n(totals.cardAmt),
        kasar: n(totals.kasar),
        bankAc: totals.chequeAc || undefined,
        cardAc: totals.cardAc || undefined,
        chequeNo: totals.chequeNo.trim() || undefined,
        bankName: bankName.trim() || undefined,
        ...address,
        empCode: empCode.trim() || undefined,
        vchDesc: vchDesc.trim() || undefined,
        expectedVersion: loadedVchNo ? loadedVersion : undefined,
      };
      const saved = loadedVchNo
        ? await put<any>(`/purchase-returns/${encodeURIComponent(loadedVchNo)}`, body)
        : await post<any>('/purchase-returns', body);
      // B122, TR_KR_ISU.cs:5308-5309: after the save CLEAR_DATA, then BtnPrint_Click: the form starts the next
      // voucher and the saved return's print shows in the page.
      const savedNo = String(saved.vchNo).padStart(5, '0');
      // A return opened by a report's zoom closes after its save, without a print (:5236-5240).
      if (openedByZoom()) return closeZoomed(router);
      const moved = loadedVchNo ? null : renumberNotice(shownNo, savedNo, 'changed');
      newReturn();
      const left = skipped.length
        ? `Row ${skipped.join(', ')} not saved: no item, or no weight and no amount`
        : '';
      setNote([moved, left].filter(Boolean).join(' · '));
      next.clear(Number(saved.vchNo));
      setSavedVchNo(Number(saved.vchNo));
      setResult(saved);
      openPrintMenu(savedNo);
    } catch (e) {
      setErr(failure(e, 'failed'));
    } finally {
      setBusy(false);
    }
  }

  const focusBox = (label: string) =>
    document.querySelector<HTMLElement>(`.desk-form [aria-label="${label}"]`)?.focus();
  // Esc (TR_KR_ISU_KeyDown, :5341-5367): the grid goes to the totals (useGridKeyboard), the totals to the employee, and
  // anywhere else the form closes. An open help list has used the key already.
  function escape(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const at = e.target as HTMLElement;
    if (at.closest('[data-lookup-open]')) return;
    e.preventDefault();
    if (at.closest('[data-testid="purchase-return-totals"]')) focusBox('Employee');
    else router.back();
  }
  const onRowLine = lines[imageRow];
  // The current row's picture: the design's own when the tag carries one, else the tag and its serial (:6684-6760).
  const designImage =
    onRowLine?.designNo && onRowLine.designImgId && onRowLine.designImgId !== 'N'
      ? onRowLine.designImgId
      : '';
  const walkIn = acCode.trim() === WALK_IN;

  return (
    <div className="desk-form desk-purcrtn">
      {/* lblBook_DoubleClick shows tHdVchNo, the hidden identity (:5986-5988). */}
      <h1 onDoubleClick={() => setShowHidden(true)}>Purchase Rtn</h1>
      {showHidden && facts.hiddenNo && (
        <input aria-label="Hidden voucher No" value={facts.hiddenNo} readOnly tabIndex={-1} />
      )}
      <form onSubmit={submit} onKeyDown={escape}>
        <div className="panel">
          <div className="row">
            <div className="field">
              <label>Book</label>
              <BookSelect
                askOnOpen
                value={coBook}
                disabled={!!loadedVchNo}
                onChange={chooseBook}
                onBooks={(rows) => {
                  booksRef.current = rows;
                  setBooksRead((read) => ({ ...read, own: true }));
                }}
                mainBooks={['PURC RETURN']}
                preferred="PRT"
              />
            </div>
            <div className="field">
              <label>Vch No</label>
              <input
                ref={numberRef}
                aria-label="Voucher No"
                value={voucherLookup}
                onChange={(e) => next.type(e.target.value)}
                onKeyDown={numberKeys.onKeyDown}
              />
              <ContraStepButtons numberBox={numberRef} disabled={busy} list />
              <VoucherNumberNote note={numberKeys.note} />
            </div>
            <button
              type="button"
              className="ghost"
              tabIndex={-1}
              disabled={busy}
              onClick={() => void loadReturn()}
            >
              Load
            </button>
            {loadedVchNo && (
              <span className="msg ok" data-testid="purchase-return-loaded">
                Loaded #{loadedVchNo}
              </span>
            )}
            <div className="field">
              <label htmlFor="purchase-return-vch-date">Vch Date</label>
              <DesktopDateInput
                bare
                id="purchase-return-vch-date"
                label="Voucher date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                // mVchDate_KeyDown: SetDate then {TAB} to Ref No (tBillNo, TabIndex 2; TR_KR_ISU.cs:5743-5762).
                onAdvance={() => billNoRef.current?.focus()}
              />
              <VoucherDayTime
                date={vchDate}
                savedTime={facts.vchTime}
                voucher={loadedVchNo}
                testId="purchase-return"
              />
            </div>
            <div className="field">
              <label>Year</label>
              <input value={coYear} readOnly tabIndex={-1} />
            </div>
            <div className="field">
              <label>Ref No</label>
              <input
                ref={billNoRef}
                maxLength={20}
                value={billNo}
                onChange={(e) => setBillNo(e.target.value)}
                onKeyDown={(e) => {
                  // tBillNo_KeyDown: Enter is {TAB} to the party code (TR_KR_ISU.cs:6633-6641).
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  supplierWrap.current?.querySelector('input')?.focus();
                }}
              />
            </div>
            <div className="field" ref={supplierWrap}>
              <label>Party Code</label>
              {/* tAcCode_KeyDown (TR_KR_ISU.cs:5863-5990): a code AC_MAST does not have, blank included, opens the party help (B141). */}
              <LookupPicker
                entity="accounts"
                ariaLabel="Supplier account"
                newAccountGroup="10" // TR_KR_ISU.cs:5832-5835
                value={acCode}
                onChange={setAcCode}
                resolveTypedCode
                required
                advanceOnPick={false}
                onPick={(r) => {
                  // tAcCode_KeyDown ends on the grid's TagNo cell, or on the name for the walk-in 00050 (TR_KR_ISU.cs:5984-5990).
                  const box = supplierWrap.current?.querySelector('input');
                  if (box && document.activeElement === box)
                    (String(r.code ?? '') === '00050'
                      ? document.getElementById('purchase-return-supplier-name')
                      : document.querySelector<HTMLElement>('input[aria-label="TagNo line 1"]')
                    )?.focus();
                  setAcName(String(r.name || ''));
                  setAddress({ ...blankAddress(), mobile: String(r.AC_MOBILE ?? '') });
                  if (r.AC_GST_TYPE !== undefined) setInterState(isInterStateType(r.AC_GST_TYPE));
                }}
              />
            </div>
            <div className="field">
              <label>Name</label>
              {/* Only the walk-in's name is typed (:6582-6600). */}
              <input
                id="purchase-return-supplier-name"
                value={acName}
                maxLength={50}
                readOnly={!walkIn}
                onChange={(e) => setAcName(e.target.value)}
                onKeyDown={(e) => {
                  // tAcName_KeyDown (:6600-6625): Yes goes to the address, No to the grid.
                  if (e.key !== 'Enter' || !walkIn) return;
                  e.preventDefault();
                  e.stopPropagation();
                  void noFirst
                    .ask('Creat New Addres ?')
                    .then((yes) => (yes ? add1Ref.current?.focus() : focusFirstTag()));
                }}
              />
            </div>
            {walkIn &&
              (
                [
                  ['add1', 'Add1'],
                  ['add2', 'Add2'],
                  ['add3', 'Add3'],
                  ['city', 'City'],
                  ['mobile', 'Mobile'],
                ] as const
              ).map(([key, label]) => (
                <div className="field" key={key}>
                  <label>{label}</label>
                  <input
                    ref={key === 'add1' ? add1Ref : undefined}
                    aria-label={label}
                    value={address[key]}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' || key !== 'mobile') return; // tMobile_KeyDown (:6671-6684)
                      e.preventDefault();
                      e.stopPropagation();
                      focusFirstTag();
                    }}
                    onChange={(e) => setAddress((a) => ({ ...a, [key]: e.target.value }))}
                  />
                </div>
              ))}
            <div className="field">
              <label>Orig Purchase Year</label>
              <input
                aria-label="Original purchase year"
                value={origYear}
                onChange={(e) => setOrigYear(e.target.value)}
                placeholder="2024-2025"
              />
            </div>
            <div className="field">
              <label>Orig Purchase Book</label>
              <BookSelect
                value={origBook}
                onChange={(code) => {
                  setOrigBook(code);
                  setBooksRead((read) => ({ ...read, original: true }));
                }}
                onBooks={() => setBooksRead((read) => ({ ...read, original: true }))}
                mainBooks={ORIGINAL_PURCHASE_BOOKS}
                required={false}
              />
            </div>
            <div className="field">
              <label>Orig Voucher</label>
              <input
                ref={origVchRef}
                aria-label="Original purchase voucher"
                value={origVchNo}
                onChange={(e) => setOrigVchNo(e.target.value)}
                onKeyDown={(e) => {
                  // btnConsiNo's help on F1, tConsiNo_KeyDown on Enter (:6772-6830).
                  if (e.key !== 'F1' && e.key !== 'Enter') return;
                  e.preventDefault();
                  askPurchase(e.key === 'F1' ? 'bills' : 'import');
                }}
                placeholder="00001"
                style={{ width: 90 }}
              />
            </div>
            {/* U105: the Import button sits beside the field, not inside its box, so the next field cannot paint
                over it at 1366x768 (TR_KR_ISU.cs:4479-4484 keeps tConsiNo and btnConsiNo apart). */}
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={() => askPurchase('import')}
            >
              Import
            </button>
            <div className="field">
              <label>Inter-state</label>
              {/* The supplier's own GST type decides (AcGstType, :5032-5047); the desktop has no box to change it. */}
              <input
                aria-label="Inter-state"
                value={interState ? 'IGST' : 'CGST+SGST'}
                readOnly
                tabIndex={-1}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 12.5 }}>
            <ReturnBalances
              acCode={acCode}
              date={vchDate}
              time={loadedVchNo && vchDate === facts.vchDate ? facts.vchTime : ''}
              outstanding={bill.net === 0 ? 0 : returnOutstanding(totals, bill.total)}
              gold={grid.unpricedGold}
              silver={grid.unpricedSilver}
            />
            <ReturnItemStock
              itCode={onRowLine?.itCode ?? ''}
              tagged={!!onRowLine?.tagNo}
              date={vchDate}
              scope={scopeQuery()}
            />
          </div>
        </div>

        <PurchaseReturnGrid
          lines={lines}
          setLines={setLines}
          settings={settings}
          columns={helps?.columns ?? []}
          rowChange={helps?.rowChange ?? false}
          onRow={setImageRow}
          onEscape={() => focusBox('Disc Amt')}
          onMessage={(message, bad) => {
            setErr(bad ? message : '');
            setNote(bad ? '' : message);
          }}
        />
        {/* MSG2_TOTAL at the right, then tEmpCode, tBankName and tVchDesc at the left (TR_KR_ISU.cs; U483). */}
        <div className="desk-split list-right">
          <div className="desk-right">
            <PurchaseReturnTotals
              value={totals}
              onChange={(next) => {
                // A tax the operator picks stays through a late tax list (B397).
                if (next.taxCode !== totals.taxCode || next.taxRatePct !== totals.taxRatePct)
                  bookTax.touch();
                setTotals(next);
              }}
              labour={grid.labourAmount}
              bill={bill}
              taxCodes={taxCodes}
              taxBook={booksRef.current.find((b) => b.CO_BOOK === coBook)?.BOOK_TYPE === 'T'}
              chequeAccounts={helps?.chequeAccounts ?? []}
              cardAccounts={helps?.cardAccounts ?? []}
              onDone={() => focusBox('Employee')}
            />
          </div>
          <div className="panel row purchase-foot">
            <EmployeeField
              empCode={empCode}
              empName={empName}
              onChange={(code, name) => {
                setEmpCode(code);
                setEmpName(name);
              }}
            />
            <div className="field">
              <label>Bank Name</label>
              <input
                aria-label="Bank Name"
                maxLength={50}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
            </div>
            <NarrationField
              basePath="/purchase-returns"
              value={vchDesc}
              onChange={setVchDesc}
              caption="Vch Desc"
              maxLength={230} // tVchDesc, TR_KR_ISU.cs:2556
            />
          </div>
        </div>
        <ActionBar
          busy={busy}
          saving={busy}
          saveLabel={loadedVchNo ? `Update #${loadedVchNo}` : 'Save'}
          onPrint={loadedVchNo ? () => openPrintMenu(loadedVchNo) : undefined}
          onCancel={newReturn}
          onDelete={loadedVchNo ? removeLoadedReturn : undefined}
          onExit={() => router.back()}
        />
      </form>

      {bills && (
        <PurchaseBillHelp
          rows={bills}
          onPick={(picked) => {
            setOrigVchNo(picked.vchNo);
            setOrigYear(picked.year);
            setOrigBook(picked.book);
            setBills(null);
            origVchRef.current?.focus();
          }}
          onClose={() => {
            setBills(null);
            origVchRef.current?.focus();
          }}
        />
      )}
      {noFirst.question}
      {printMenu && (
        <PrintMenu
          duplicate={helps?.duplicatePrint ?? false}
          onPrint={(copies) => void showPrint(printMenu, copies)}
          onExit={() => setPrintMenu('')}
        />
      )}
      <CompanySettingsAlert status={settingsState.status} />
      {err && <div className="msg err">{err}</div>}
      {note && (
        <div className="msg ok" data-testid="purchase-return-delete-done">
          {note}
        </div>
      )}
      <UserRequestDialog
        open={requestOpen && requestOffered}
        onClose={() => setRequestOpen(false)}
        coBook={coBook}
        vchNo={loadedVchNo}
        acCode={acCode}
      />
      {result && (
        <div className="panel">
          <div className="msg ok">
            Return saved — Voucher #{result.vchNo} · debited supplier ₹
            {Number(result.totals?.total ?? 0).toLocaleString('en-IN')}
          </div>
        </div>
      )}
      {printDoc && (
        // Over the form, as the desktop's report window; under it the print was out of sight (B446).
        <SavedOverForm testId="purchase-return-print" wide onClose={() => setPrintDoc('')}>
          <iframe
            title="Purchase Return print"
            data-testid="purchase-return-saved-print"
            srcDoc={printDoc}
            style={{ width: '100%', height: 420, border: '1px solid #ccc' }}
          />
        </SavedOverForm>
      )}
      <VoucherHelp
        layout="purchase-return"
        table="PR_DATA"
        book={coBook}
        openKey={numberKeys.listKey}
        onOpen={(vchNo) =>
          void loadReturn(vchNo, true).then((ok) => ok && numberKeys.dateRef.current?.focus())
        }
        onClose={() => numberRef.current?.focus()}
        onError={setErr}
      />
      <VoucherList
        table="PR_DATA"
        book={coBook}
        deleteBase="/purchase-returns"
        printHref={(v) =>
          `/api/purchase-returns/${encodeURIComponent(v)}/print?${scopeQuery()}&format=html`
        }
        onLoad={(v) => {
          setVoucherLookup(v);
          void loadReturn(v);
        }}
        reloadKey={result?.vchNo}
      />
      {/* Desktop BtnImgS / BtnImgC / BtnImgD photograph the tag on the current grid row. */}
      <EntityImagePanel
        entityType={designImage ? 'DESIGN' : 'TAG'}
        entityKey={designImage || (onRowLine?.tagNo ?? '')}
        instance={designImage ? 0 : (onRowLine?.vchSrno ?? 0)}
        disabled={!!designImage}
        label={designImage ? 'Design image' : 'Tag image'}
        testId="purchase-return-image"
      />
    </div>
  );
}

export default keptScreen(
  { href: '/txn/purchase-return', label: 'Purchase Rtn', api: '/purchase-returns' },
  PurchaseReturnPage,
);
