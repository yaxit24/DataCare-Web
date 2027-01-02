'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import { useEffect, useRef, useState } from 'react';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { usePrintGate } from '../../../../lib/formRights';
import { confirmVoucherDelete, deleteFactsOf } from '../../../../lib/voucherRefusal';
import { useNoFirstQuestion } from '../../../../components/useNoFirstQuestion';
import { confirmNoRate, issuedNoRateLines } from '../../../../lib/noRateQuestion';
import { useBusinessScope, useRoundingPolicy } from '../../../../components/BusinessScope';
import {
  companyFlag,
  companySetting,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../../../../lib/companySettings';
import { CompanySettingsAlert } from '../../../../components/CompanySettingsAlert';
import { BookSelect } from '../../../../components/BookSelect';
import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import { HelpDialog } from '../../../../components/HelpDialog';
import { VoucherList } from '../../../../components/VoucherList';
import { SaleReturnTenders, type ReturnTender } from '../../../../components/SaleReturnTenders';
import { AcBalanceLabel } from '../../../../components/AcBalanceLabel';
import {
  focusReceivedCell,
  SaleReturnReceivedGrid,
} from '../../../../components/SaleReturnReceivedGrid';
import {
  BILL_LINE_HELP_COLUMNS,
  billLineHelpRow,
  SALE_BILL_HELP_COLUMNS,
  saleBillHelpRow,
  type BillLineHelpRow,
  type SaleBillRow,
} from '../../../../lib/saleReturnBills';
import {
  blankReceivedLine,
  importedLine,
  leaveReceivedCell,
  pickedBillLine,
  receivedLinePayload,
  returnLabourCode,
  savedReceivedLine,
  type ReceivedLine,
} from '../../../../lib/saleReturnReceived';
import { tenderOutstanding } from '../../../../components/TenderPanel';
import type { GridColumnSetup } from '../../../../lib/gridColumnSetup';
import { balanceLabel } from '../../../../lib/acBalance';
import { estimateBankLocked } from '../../../../lib/saleEntryRules';
import { useMasterName } from '../../../../lib/useMasterName';
import {
  isCashSaleParty,
  saleReturnRowSaved,
  type SaleReturnGridRules,
  vbVal,
} from '@datacare/core';
import { SaleReturnSavedPanel } from '../../../../components/SaleReturnSavedPanel';
import { saleReturnAmountType } from '../../../../lib/salesReturnCalculation';
import {
  blankIssuedLine,
  issuedLineCounts,
  issuedLineFromSaved,
  issuedLinePayload,
  issuedLinePreview,
  settlementPreview,
  type IssuedLine,
} from '../../../../lib/saleReturnIssued';
import { SaleReturnIssuedGrid } from '../../../../components/SaleReturnIssuedGrid';
import { SaleReturnAccountFigures } from '../../../../components/SaleReturnSettlementGrid';
import { openDocument } from '../../../../lib/openDocument';
import { closeZoomed, openedByZoom, useVoucherZoom } from '../../../../lib/voucherZoom';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { VoucherDayTime } from '../../../../components/VoucherDayTime';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { VoucherHelp } from '../../../../components/VoucherHelp';
import { ContraStepButtons } from '../../../../components/ContraStepButtons';
import { SaleReturnPrintMenu } from '../../../../components/SaleReturnPrintMenu';
import { SaleTaxField, useSaleTax } from '../../../../components/SaleTaxField';
import { takeSaleReturnParty } from '../../../../lib/saleReturnParty';
import { ActionBar } from '../../../../components/ActionBar';
import { useRouter } from 'next/navigation';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { renumberNotice } from '../../../../lib/voucherRenumber';
import { isInterStateType } from '../../../../lib/interState';

/** TR_SALE_RTN.cs:9969 CLEAR_DATA: `mVchDate.Text = MsSysDate`, the PC's own date (B40). */
const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // TR_SALE_RTN.cs:15174
/** B03: the return's own document reads SL_DETL_RTN (saleReturnBill.ts); /sales/credit-note reads sale lines. */
const returnPrintUrl = (coBook: string, coYear: string, vchNo: string, copy?: string) =>
  `/api/sales-returns/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&format=html${copy ? `&copy=${copy}` : ''}`;

const NO_RIGHTS = 'You Have No Rights.....'; // TR_SALE_RTN.cs:12188-12207, :14946-14950
const n = (v: unknown) => vbVal(v); // Val(cell.Text), B338
/** The parties whose name is typed: 00045 (TR_SALE_RTN.cs:16335-16343), WALKIN in a company the web provisioned. */
const typedName = isCashSaleParty;
/** The form turns letters into capitals and drops the apostrophe (KeyPress, TR_SALE_RTN.cs:10451-10462). */
const typed = (value: string) => value.toUpperCase().replaceAll("'", '');

function failure(e: unknown, fallback: string): string {
  if (!(e instanceof ApiError)) return fallback;
  return e.status === 403 ? NO_RIGHTS : e.body?.message || e.body?.error || fallback;
}

function SaleReturnPage() {
  const [mode, setMode] = useState<'new' | 'saved'>('new');
  const [metadataDirty, setMetadataDirty] = useState(false);
  return (
    <div style={{ minWidth: 0 }} className="desk-form">
      <div className="desk-titlebar">
        <h1>Sales Return</h1>
        <div className="toolbar" aria-label="Sales Return workspace">
          <button
            type="button"
            className="ghost"
            aria-pressed={mode === 'new'}
            disabled={mode === 'saved' && metadataDirty}
            onClick={() => setMode('new')}
          >
            New return
          </button>
          <button
            type="button"
            className="ghost"
            aria-pressed={mode === 'saved'}
            onClick={() => setMode('saved')}
          >
            Saved returns
          </button>
        </div>
      </div>
      {mode === 'saved' && <SaleReturnSavedPanel onDirtyChange={setMetadataDirty} />}
      <div hidden={mode !== 'new'}>
        <LegacySaleReturnForm />
      </div>
    </div>
  );
}

function LegacySaleReturnForm() {
  const { del, post, put } = useScreenApi();
  const router = useRouter();
  const noFirst = useNoFirstQuestion();
  const { coCode, coYear, lcCode } = useBusinessScope();
  const scopeQuery = new URLSearchParams({ coCode, lcCode, coYear }).toString();
  const roundingPolicy = useRoundingPolicy();
  // G11: per-gram labour is on (net + ghat) unless the company sets LBR_WITH_GHT='N' (blank default Y).
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companySettings = settingsState.values;
  const labourWithGhat = companyFlag(companySettings, 'LBR_WITH_GHT', 'Y');
  const amountType = saleReturnAmountType(companySetting(companySettings, 'SL_AMT_TYPE'));
  // CO_SET.LBR_TYPE: the LType a new row of the items-given grid starts with (G202).
  const companyLabourCode = returnLabourCode(companySetting(companySettings, 'LBR_TYPE'));
  // The defaults of both grids and the employee of the user (TR_SALE_RTN.cs:3734-3748, :5930-5945, :9978-9980).
  const [entry, setEntry] = useState<{
    employee: { empCode: string; empName: string } | null;
    givenColumns: GridColumnSetup[];
    receivedColumns: GridColumnSetup[];
  }>({ employee: null, givenColumns: [], receivedColumns: [] });
  const [setupRead, setSetupRead] = useState(false);
  const rules: SaleReturnGridRules = {
    amountType,
    fineShown: !entry.receivedColumns.some((c) => c.hidden && c.name.toUpperCase() === 'FINE'),
    labourWithGhat,
    labourRateFromAmount: companyFlag(companySettings, 'LBR_RATE_GEN', 'N'),
    policy: roundingPolicy,
  };
  const [coBook, setCoBook] = useState('');
  const [acCode, setAcCode] = useState('');
  const [acName, setAcName] = useState('');
  const [bookTypes, setBookTypes] = useState<Record<string, string>>({}); // BOOK_DATA.BOOK_TYPE by book
  const [billNo, setBillNo] = useState('');
  const [interState, setInterState] = useState(false);
  // The original sale's book, chosen from the configured SALES books (G05). It used to be a free-text box
  // defaulting to the literal 'SAL', which a desktop-shaped company does not have.
  const [origBook, setOrigBook] = useState('');
  const [origYear, setOrigYear] = useState(coYear);
  const [description, setDescription] = useState('');
  const [tender, setTender] = useState<ReturnTender>({});
  const newLine = () => blankReceivedLine(companyLabourCode);
  const [lines, setLines] = useState<ReceivedLine[]>(() => [blankReceivedLine()]);
  // G202: the items handed out on the same voucher (the desktop's top grid), netted against the returned lines.
  const [issued, setIssued] = useState<IssuedLine[]>(() => [blankIssuedLine()]);
  const [result, setResult] = useState<any>(null);
  // TR_SALE_RTN.cs:2647 "Employee" (tEmpCode), stored as EMP_CODE (:12877).
  const [empCode, setEmpCode] = useState('');
  const empName = useMasterName('employees', empCode);
  // WP-27: a saved return opened into this form is saved back as an edit (PUT with its version).
  const [openVch, setOpenVch] = useState('');
  const [savedVch, setSavedVch] = useState<number | undefined>();
  const [editing, setEditing] = useState<{
    vchNo: string;
    version: string;
    hdVchNo: string;
    /** B393: the Lock Date and the return's own USER_DELETE, as the read returns them. */
    facts: ReturnType<typeof deleteFactsOf>;
  } | null>(null);
  // lblBook_DoubleClick shows the hidden voucher number (TR_SALE_RTN.cs:15690-15694).
  const [hiddenShown, setHiddenShown] = useState(false);
  // Vch No is read-only until a double click (:16710-16715) and again once a voucher is shown or saved (:10426).
  const [numberOpen, setNumberOpen] = useState(false);
  // TR_SALE_RTN.cs:2345 "Vch Date"; CLEAR_DATA sets it to today (:9969, B40) and a reopened return keeps its stored
  // date (:10104, :12607).
  const [vchDate, setVchDate] = useState(today);
  const [err, setErr] = useState('');
  const printGate = usePrintGate('Sales/Sales Return', setErr); // TR_SALE_RTN.cs:15045-15052
  const [busy, setBusy] = useState(false);
  // LOpAmt of the party, and the stored time of a reopened voucher, before which it is read.
  const [opening, setOpening] = useState(0);
  const [savedTime, setSavedTime] = useState('');
  const [typedTax, setTypedTax] = useState<{ text: string; net: number; pct: number } | null>(null);
  // U20: the Print Menu shown after a save, for the voucher just saved.
  const [printMenu, setPrintMenu] = useState<string | null>(null);
  const partyField = useRef<HTMLDivElement>(null);
  const employeeField = useRef<HTMLDivElement>(null);
  const saveBar = useRef<HTMLDivElement>(null);
  // B211: a new return opens with GST code 10 only on a tax-invoice book, else with no tax (TR_SALE_RTN.cs:10017-10031);
  // the operator picks a tax by name from the list (:16195-16256). The code travels with the rate (B113).
  const tax = useSaleTax({ coBook, coYear, lcCode }, !editing, setErr, '/sales-returns/taxes');

  // B38: Vch No holds the book's next number as its value, on open and after every save (CLEAR_DATA, TR_SALE_RTN.cs:9955-9990).
  const next = useSaleNextNumber(coBook, editing?.vchNo ?? '', savedVch, setOpenVch, 'SL_DATA');

  // EMP_AS_USER: a new voucher opens with the logged-in user's employee (:9978-9980).
  const ownEmployee = companyFlag(companySettings, 'EMP_AS_USER', 'N')
    ? (entry.employee?.empCode ?? '')
    : '';
  useEffect(() => {
    if (!coYear) return;
    get<typeof entry>(`/sales-returns/entry-helps?${scopeQuery}`)
      .then((answer) => {
        setEntry(answer);
        setSetupRead(true);
      })
      .catch((e) => setErr(failure(e, 'the grid setup could not be read; open the form again')));
  }, [coYear, scopeQuery]);
  useEffect(() => {
    if (!setupRead || !companySettings || editing) return;
    setEmpCode((code) => code || ownEmployee);
    // The untouched first row takes the company's LType once the settings are read.
    setLines((rows) =>
      rows.length === 1 && !rows[0]!.itCode && !rows[0]!.netAmount
        ? [{ ...rows[0]!, labourCode: companyLabourCode || 'G' }]
        : rows,
    );
    // Once, when the settings arrive; resetForm does it for the vouchers after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupRead, companySettings]);

  /** TR_SALE_RTN CLEAR_DATA (:9955-9990): a blank new voucher dated today; the selected books stay. */
  function resetForm() {
    setAcCode('');
    setAcName('');
    setBillNo('');
    setOrigYear(coYear);
    setDescription('');
    tax.reset();
    setInterState(false);
    setTender({});
    setLines([newLine()]);
    setIssued([blankIssuedLine()]);
    setEmpCode(ownEmployee);
    next.reset(editing ? '' : next.nextNo); // CLEAR_DATA writes the next number again
    setEditing(null);
    setVchDate(today());
    setSavedTime('');
    setTypedTax(null);
  }

  // B261: the F1 help over the bill's unreturned lines, for one row of the Receive grid.
  const [billHelp, setBillHelp] = useState<{ row: number; rows: BillLineHelpRow[] } | null>(null);
  const [bills, setBills] = useState<SaleBillRow[] | null>(null);
  const billPath = (bill = { vchNo: billNo.trim(), coBook: origBook, year: origYear }) =>
    `/sales-returns/import?vchNo=${encodeURIComponent(bill.vchNo)}&coBook=${encodeURIComponent(bill.coBook)}&billYear=${encodeURIComponent(bill.year)}`;
  const billField = useRef<HTMLInputElement>(null);
  /** BtnIsuNo_Click (:16585-16604): the sales bills of every year; the pick gives the number, year and book. */
  async function openBillHelp() {
    try {
      setBills(
        (await get<{ rows: SaleBillRow[] }>(`/sales-returns/bills?${scopeQuery}`)).rows.map(
          saleBillHelpRow,
        ),
      );
    } catch (e) {
      setErr(failure(e, 'the sale bills could not be read'));
    }
  }
  /** The lines of the original bill not yet on a return of it (`remaining`, TR_SALE_RTN.cs:3876). */
  async function unreturnedBillLines(): Promise<any[]> {
    const d: any = await get(`${billPath()}&remaining=1`);
    return d.lines || [];
  }
  const fillRowFromBill = (row: number, sold: any) =>
    setLines((ls) => ls.map((x, j) => (j === row ? pickedBillLine(sold, rules) : x)));
  /**
   * B261, TR_SALE_RTN.cs:3872-3874: F1 in the item column (column 1) of the Receive grid, with the bill chosen and the cell
   * blank, lists the bill's unreturned lines; a pick fills the row from its sale line (:3901-3966). Elsewhere F1 is the
   * item help.
   */
  async function openBillLineHelp(row: number) {
    setErr('');
    try {
      setBillHelp({ row, rows: (await unreturnedBillLines()).map(billLineHelpRow) });
    } catch (e) {
      setErr(failure(e, 'bill lines could not be read'));
    }
  }
  /**
   * B261, W1-05: a tag typed in the Receive grid that is an unreturned line of the chosen bill fills the row from its sale
   * line, so a sold tag is never taken back at rate 0. Any other tag is text only, as on the desktop (:4545-4556).
   */
  async function tagTyped(row: number, tag: string) {
    if (!origBook || !billNo.trim() || !tag || tag === 'N') return;
    try {
      const sold = (await unreturnedBillLines()).find(
        (l) =>
          String(l.TAG_NO ?? '')
            .trim()
            .toUpperCase() === tag,
      );
      if (sold) fillRowFromBill(row, sold);
    } catch {
      // The bill could not be read: the tag stays as typed.
    }
  }

  // Import-from-bill: pull the original sale's customer + items so the return is a click away.
  // The whole-bill import is refused once the bill has a return (:16540), and its message points the operator to F1 in
  // RecCode, the list of the bill's lines not yet returned (:3882).
  async function importBill() {
    if (!origBook || !billNo.trim()) {
      setErr('select the original sale book and enter its bill no first');
      return;
    }
    setErr('');
    try {
      const d: any = await get(billPath());
      setAcCode(d.acCode || '');
      setAcName(d.acName || '');
      // B211: the import keeps the voucher's tax (tIsuNo_KeyDown, TR_SALE_RTN.cs:16521-16709).
      setInterState(!!d.interState);
      // :16429: the party stands either way; Yes brings the lines, and the cursor goes to the party box.
      if (window.confirm('All Sales Tag In This Voucher Import?')) {
        const ls: ReceivedLine[] = (d.lines || []).map(importedLine);
        setLines(ls.length ? ls : [newLine()]);
      }
      partyField.current?.querySelector('input')?.focus();
    } catch (e) {
      setErr(failure(e, 'import failed'));
      const reason = failure(e, '');
      if (reason === 'original bill not found')
        void openBillHelp(); // :16422-16425
      else if (reason.startsWith('This Sales Bill Is All ready Import'))
        await partyOfReturnedBill();
    }
  }
  /** :16413-16416: a bill already returned still gives its party, and the cursor goes to the party box. */
  async function partyOfReturnedBill() {
    try {
      const d: any = await get(`${billPath()}&remaining=1`);
      setAcCode(d.acCode || '');
      setAcName(d.acName || '');
      setInterState(!!d.interState);
      partyField.current?.querySelector('input')?.focus();
    } catch {
      // The import's own message stands.
    }
  }

  const fromBill = useRef(false);
  // SAL-150: opened from a bill (F1 on its credit note), the return has the bill's party and starts at the bill number
  // (TR_SALE_RTN.cs:15140-15155).
  useEffect(() => {
    const party = takeSaleReturnParty();
    if (!party) return;
    fromBill.current = true;
    setAcCode(party.acCode);
    setAcName(party.acName);
    void get<LookupRow[]>(`/lookup/accounts?q=${encodeURIComponent(party.acCode)}&limit=20`)
      .then((rows) => {
        const row = rows.find((r) => String(r.code).trim() === party.acCode.trim());
        if (row && row.AC_GST_TYPE !== undefined) setInterState(isInterStateType(row.AC_GST_TYPE));
        billField.current?.focus();
      })
      .catch((e) => setErr(failure(e, 'the party could not be read; pick it again')));
  }, []);

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: async (vchNo) => {
      setOpenVch(vchNo);
      if (await openSaved(vchNo)) numberKeys.dateRef.current?.focus(); // :15131-15140
    },
  });

  async function openSaved(requested?: string): Promise<boolean> {
    const vch = (requested ?? openVch).trim();
    if (!coBook || !vch) return false;
    if (next.isNext(vch)) return true; // Enter or Open on the book's next number is the new entry (B38)
    setErr('');
    setResult(null);
    setPrintMenu(null);
    try {
      const d: any = await get(
        `/sales-returns/${encodeURIComponent(vch)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}`,
      );
      setAcCode(d.acCode || '');
      setAcName(d.acName || '');
      setEmpCode(d.empCode || '');
      setVchDate(d.vchDate || '');
      setSavedTime(d.vchTime || '');
      setTypedTax(
        n(d.taxRatePct) !== 0
          ? { text: String(d.totals?.tax ?? 0), net: n(d.settlementNet), pct: n(d.taxRatePct) }
          : null,
      );
      setBillNo(d.origVchNo || '');
      setOrigYear(d.origYear || coYear);
      setDescription(d.description || '');
      // A free-standing return has no original book; keep the selector's own choice.
      if (d.origBook) setOrigBook(d.origBook);
      tax.load({ taxCode: d.taxCode, taxRatePct: d.taxRatePct });
      setInterState(!!d.interState);
      setTender({
        cashAmt: d.cashAmt || '',
        chequeAmt: d.chequeAmt || '',
        cardAmt: d.cardAmt || '',
        upiAmt: d.upiAmt || '',
        hasUpi: Number(d.upiAmt || 0) !== 0,
        kasar: d.kasar || '',
        bankAc: d.bankAc || '',
        cardAc: d.cardAc || '',
        chequeNo: d.chequeNo || '',
      });
      const ls: ReceivedLine[] = (d.lines || []).map(savedReceivedLine);
      setLines(ls.length ? ls : [newLine()]);
      // G202: the items given, reloaded into the top grid with their stored amounts (DISPLAY_DATA).
      const given: IssuedLine[] = (d.issuedLines || []).map(issuedLineFromSaved);
      setIssued(given.length ? given : [blankIssuedLine()]);
      setEditing({
        vchNo: String(d.voucherNo),
        version: String(d.version),
        hdVchNo: String(d.hdVchNo ?? ''),
        facts: deleteFactsOf(d),
      });
      setOpenVch(String(d.voucherNo));
      return true;
    } catch (e) {
      setEditing(null);
      const reason = failure(e, 'open failed');
      // DISPLAY_DATA finds no voucher: a new entry, cursor in the date (:10429-10432). The web gives it the next number.
      if (reason.startsWith('sales return voucher not found')) {
        resetForm();
        numberKeys.dateRef.current?.focus();
        return true;
      }
      setErr(reason);
      return false;
    }
  }

  // U14: the voucher number box's F1 (list), Up (next), Down (previous) and Enter (open), as tVchNo_KeyDown
  // (TR_SALE_RTN.cs:15485-15510, BtnF1_Click :15297, BtnLast_Click :15575, BtnFirst_Click :15546).
  const numberRef = useRef<HTMLInputElement>(null);
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_DATA',
    book: coBook,
    value: openVch,
    open: (vchNo) => openSaved(vchNo),
    fresh: resetForm,
  });

  const lineNet = lines.reduce((sum, line) => sum + n(line.netAmount), 0);
  // G202: a new row of the items-given grid starts with the company's LType (CO_SET.LBR_TYPE).
  const issuedLines = issued.map((line) =>
    line.labourCode ? line : { ...line, labourCode: companyLabourCode },
  );
  const issuedPreviews = issuedLines.map((line) =>
    issuedLinePreview(line, roundingPolicy, amountType, labourWithGhat),
  );
  // BILL_TOTAL (TR_SALE_RTN.cs:16381-16429): the two grids netted into Payment or Received, the writer's function.
  const totals = {
    issuedNet: issuedLines.reduce(
      (sum, line, index) => sum + (issuedLineCounts(line) ? issuedPreviews[index]!.net : 0),
      0,
    ),
    returnedNet: lineNet,
    taxRatePct: n(tax.pct),
    interState,
  };
  const worked = settlementPreview(totals, roundingPolicy);
  // The Sale Tax cell typed over (:15888-15894) stands until the net or the rate changes (OldNetAmt, OldTaxPrc).
  const taxAmount =
    worked.side === 'payment' &&
    typedTax &&
    typedTax.net === worked.net &&
    typedTax.pct === n(tax.pct)
      ? typedTax.text
      : undefined;
  const settlement =
    taxAmount === undefined
      ? worked
      : settlementPreview({ ...totals, taxAmount: n(taxAmount) }, roundingPolicy);

  const locked = estimateBankLocked(
    companyFlag(companySettings, 'ESTMATE_BANK_LOCK', 'N'),
    bookTypes[coBook],
  );
  const outstanding = tenderOutstanding(settlement.total, tender);
  const focusGiven = () =>
    document
      .querySelector<HTMLInputElement>('[data-testid="sale-return-issued"] tbody input')
      ?.focus();
  const focusEmployee = () => employeeField.current?.querySelector('input')?.focus();
  const focusTenders = () =>
    document
      .querySelector<HTMLInputElement>(
        '[data-testid="sale-return-tenders"] input:not([readonly]):not([aria-label="Tax Amt"]):not(.pair input)',
      )
      ?.focus();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setErr(settingsBlock);
    setErr('');
    setResult(null);
    setPrintMenu(null);
    if (!openVch.trim()) {
      setErr('Please Insert VchNo and try'); // :12210-12222
      document.getElementById('sale-return-vch-no')?.focus();
      return;
    }
    // B40: the desktop date box always holds a date (CLEAR_DATA :9969); a cleared or half-typed box is refused with
    // SetDate's own text (DC_Main.cs:1561-1683) instead of saving under another day.
    if (!vchDate) {
      setErr('Date Not Valid...');
      numberKeys.dateRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      // G505: an item given whose group has no rate that day asks once; No goes to that row's ItRate.
      const toRate = (row: number) =>
        setTimeout(() =>
          document
            .querySelector<HTMLInputElement>(`[aria-label="ItRate given row ${row + 1}"]`)
            ?.focus(),
        );
      const io = { read: (path: string) => get(path), ask: noFirst.ask, toRate };
      if (!(await confirmNoRate(issuedNoRateLines(issuedLines), {}, vchDate, io))) return;
      const body = {
        vchNo: openVch.trim(),
        coBook,
        coYear,
        acCode,
        empCode: empCode.trim() || undefined,
        acName: acName || undefined,
        vchDate,
        origVchNo: billNo || undefined,
        origBook: billNo ? origBook || undefined : undefined,
        origYear: billNo ? origYear.trim() || undefined : undefined,
        description: description.trim() || undefined,
        chequeNo: tender.chequeNo?.trim() || undefined,
        cardAc: tender.cardAc || undefined,
        taxRatePct: Number(tax.pct || 0),
        taxCode: tax.code || undefined,
        taxAmount: taxAmount === undefined ? undefined : n(taxAmount),
        interState,
        cashAmt: Number(tender.cashAmt || 0),
        chequeAmt: Number(tender.chequeAmt || 0),
        cardAmt: Number(tender.cardAmt || 0),
        upiAmt: Number(tender.upiAmt || 0),
        kasar: Number(tender.kasar || 0),
        bankAc: tender.bankAc || undefined,
        // :14255-14260: a row is saved with an item and a weight or an amount.
        lines: lines
          .filter((l) =>
            saleReturnRowSaved({
              itCode: l.itCode,
              netWt: n(l.netWt),
              netAmount: n(l.netAmount),
            }),
          )
          .map(receivedLinePayload),
        // G202: the items handed out on the same voucher (SL_DETL, ENTRY_TYPE 'C').
        issuedLines: issuedLines.flatMap((line, index) =>
          issuedLineCounts(line) ? [issuedLinePayload(line, issuedPreviews[index]!)] : [],
        ),
      };
      const saved: any = editing
        ? await put(`/sales-returns/${encodeURIComponent(editing.vchNo)}`, {
            ...body,
            expectedVersion: editing.version,
          })
        : await post('/sales-returns', body);
      // TR_SALE_RTN.cs:13612-13616: after a save the form is cleared and BtnPrint_Click runs: the print right first
      // (:15172-15176), then the Print Menu (U20).
      const notice = editing ? null : renumberNotice(openVch, String(saved.vchNo), 'changed');
      if (notice) window.alert(notice); // :12355
      if (openedByZoom()) return closeZoomed(router); // :13475: the form closes, without a print
      resetForm();
      next.clear(Number(saved.vchNo));
      setSavedVch(Number(saved.vchNo));
      setResult(saved);
      // MsOpenSlRtn (:13484-13500): a return opened from a bill asks first, and No closes it.
      if (fromBill.current && !(await noFirst.ask('Sales Return Print... ?')))
        return window.close();
      if (printGate.canPrint) setPrintMenu(String(saved.vchNo));
      else setErr(NO_PRINT_RIGHTS);
    } catch (e) {
      setErr(failure(e, 'failed'));
    } finally {
      setBusy(false);
    }
  }

  /** U254, TR_SALE_RTN.cs:15059-15112: the Yes/No, the delete (SRNO_MAST per issued row, :14959 area), "Delete Success.", CLEAR_DATA. */
  async function removeLoadedReturn() {
    // B377: the delete right refuses before the question (TR_SALE_RTN.cs:14941-14949).
    // B393: the return's own USER_DELETE stands in for the right; with the rights unknown the route decides.
    const facts = editing && {
      canDelete: printGate.canDelete,
      rightsKnown: printGate.rightsKnown,
      vchDate,
      ...editing.facts,
    };
    if (!facts || !confirmVoucherDelete(facts, setErr)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/sales-returns/${encodeURIComponent(editing.vchNo)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&expectedVersion=${encodeURIComponent(editing.version)}`,
      );
      resetForm();
      setResult(null);
      window.alert('Delete Success.');
      document.getElementById('sale-return-vch-no')?.focus();
    } catch (e) {
      setErr(failure(e, 'failed'));
    } finally {
      setBusy(false);
    }
  }

  // TR_SALE_RTN_KeyDown (:14984-15041): the grids and the totals take their own Esc; elsewhere Esc closes the form, but not
  // while its totals differ from the opened ones.
  const valueTotal = totals.issuedNet + totals.returnedNet + n(tender.kasar);
  const openedTotal = useRef(0);
  useEffect(() => {
    openedTotal.current = editing ? valueTotal : 0;
    setNumberOpen(false);
    // The totals of the voucher as it was opened, or 0 on a new one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, savedVch]);
  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey) return;
    if (document.querySelector('[role="dialog"],[data-lookup-open]')) return;
    if (Math.abs(valueTotal - openedTotal.current) >= 0.005) return;
    event.preventDefault();
    router.back();
  };
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  return (
    <div ref={screenRef} onKeyDown={onScreenKeyDown}>
      <CompanySettingsAlert status={settingsState.status} />
      {err && <div className="msg err">{err}</div>}
      {result && (
        <div className="panel">
          <div className="msg ok">
            {/* U256: the desktop shows no amount banner after a save (Print Menu only). */}
            Return saved — Voucher #{result.vchNo}
          </div>
          <div className="toolbar" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="ghost"
              onClick={() => printGate.open(returnPrintUrl(coBook, coYear, String(result.vchNo)))}
            >
              View Credit Note
            </button>
          </div>
        </div>
      )}
      {noFirst.question}
      {printMenu && (
        <SaleReturnPrintMenu
          duplicate={companyFlag(companySettings, 'DUP_PRINT', 'N')}
          onPrint={(copy) => printGate.open(returnPrintUrl(coBook, coYear, printMenu, copy))}
          onExit={() => {
            setPrintMenu(null);
            document.getElementById('sale-return-vch-no')?.focus();
          }}
        />
      )}
      <form onSubmit={submit}>
        {editing && <div className="msg">Editing return #{Number(editing.vchNo)}</div>}
        <div className="panel">
          <div className="row">
            <div className="field">
              <label onDoubleClick={() => setHiddenShown(true)}>Book</label>
              {hiddenShown && editing?.hdVchNo && (
                <small className="muted" data-testid="sale-return-hidden-no">
                  {editing.hdVchNo}
                </small>
              )}
              {/* CurBookHelp("SALES RETURNE") (MDI_FORM.cs:7969); the writer accepts only that MAIN_BOOK. */}
              <BookSelect
                askOnOpen
                value={coBook}
                disabled={!!editing}
                onChange={setCoBook}
                preferred="SRT"
                mainBooks={['SALES RETURNE']}
                onBooks={(books) =>
                  setBookTypes(
                    Object.fromEntries(books.map((b) => [b.CO_BOOK, String(b.BOOK_TYPE ?? '')])),
                  )
                }
              />
            </div>
            <div className="field">
              <label>Year</label>
              <input value={coYear} readOnly />
            </div>
            <div className="field">
              {/* TR_SALE_RTN.cs:2354 "Vch No"; the cursor starts here (CurActCtrl = tVchNo, :9946; U104). */}
              <label htmlFor="sale-return-vch-no">Vch No</label>
              <div style={{ display: 'flex', gap: 4, minWidth: 0 }}>
                <input
                  id="sale-return-vch-no"
                  ref={numberRef}
                  aria-label="Vch No"
                  data-initial-focus
                  value={openVch}
                  readOnly={!numberOpen}
                  onDoubleClick={() => setNumberOpen(true)}
                  onChange={(e) => next.type(e.target.value)}
                  onKeyDown={numberKeys.onKeyDown}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void openSaved()}
                  style={{ flex: 'none' }}
                >
                  Open
                </button>
                <ContraStepButtons numberBox={numberRef} list />
              </div>
              <VoucherNumberNote note={numberKeys.note} />
            </div>
            <div className="field">
              <DesktopDateInput
                id="sale-return-vch-date"
                label="Vch Date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                // mVchDate_KeyDown: Enter runs SetDate and moves to the party code (TR_SALE_RTN.cs:15530-15541).
                onAdvance={() => partyField.current?.querySelector('input')?.focus()}
              />
              <VoucherDayTime
                date={vchDate}
                savedTime={savedTime}
                voucher={savedTime}
                testId="sale-return"
              />
            </div>
            <div className="field" ref={partyField}>
              <label>Party Code</label>
              {/* tAcCode_KeyDown (TR_SALE_RTN.cs:15651-15748): a code AC_MAST does not have, blank included, opens the party help (B141). */}
              <LookupPicker
                entity="accounts"
                newAccountGroup="20" // TR_SALE_RTN.cs:15566-15572
                value={acCode}
                onChange={setAcCode}
                resolveTypedCode
                required
                advanceOnPick={false}
                onPick={(r) => {
                  // :15606-15621: on to the received items when the bill number is typed, else to the items given.
                  if (partyField.current?.querySelector('input') === document.activeElement) {
                    if (billNo.trim()) focusReceivedCell(0, 'itCode');
                    else focusGiven();
                  }
                  setAcName(String(r.name || ''));
                  if (r.AC_GST_TYPE !== undefined) setInterState(isInterStateType(r.AC_GST_TYPE));
                }}
              />
              {/* LOpAmt: the balance before this voucher (:15590-15605, :10119-10148). */}
              <AcBalanceLabel
                acCode={acCode}
                date={vchDate}
                time={savedTime}
                unit="amount"
                onBalance={setOpening}
              />
            </div>
            <div className="field">
              <label>Customer Name</label>
              {/* :16335-16385: typed for the walk-in party only; its Enter asks for a new address. */}
              <input
                aria-label="Customer Name"
                value={acName}
                maxLength={50}
                readOnly={!typedName(acCode)}
                onChange={(e) => setAcName(typed(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !typedName(acCode)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const next = e.currentTarget
                    .closest('.field')
                    ?.nextElementSibling?.querySelector<HTMLElement>('select, input');
                  void noFirst
                    .ask('Creat New Addres ?')
                    .then((yes) => (yes ? next?.focus() : focusGiven()));
                }}
              />
            </div>
            <div className="field">
              <label>Orig Book</label>
              {/* Not a required control: the desktop has no such check, an empty Save is refused with its own text first
                  (TR_SALE_RTN.cs:12398-12405, U100), never with the browser's bubble. */}
              <BookSelect
                value={origBook}
                onChange={setOrigBook}
                mainBooks={['SALES']}
                required={false}
              />
            </div>
            {/* The Import button needs room beside the bill number. */}
            <div className="field" style={{ minWidth: 340 }}>
              <label>Orig Bill No</label>
              {/* The input shrinks so Import stays inside this field; at its default width it spilled
                  under the next field (Tax %), which then took the click (G192). */}
              <div style={{ display: 'flex', gap: 4, minWidth: 0 }}>
                <input
                  ref={billField}
                  aria-label="Orig Bill No"
                  value={billNo}
                  onChange={(e) => setBillNo(typed(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                    // tIsuNo_KeyDown (:16398-16429): Enter imports the bill; an empty or unknown number opens the list.
                    if (e.key !== 'F1' && e.key !== 'Enter') return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === 'Enter' && origBook && billNo.trim()) void importBill();
                    else void openBillHelp();
                  }}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="ghost"
                  aria-label="Sale bill help"
                  title="List the sales bills (F1)"
                  onClick={() => void openBillHelp()}
                  style={{ flex: 'none' }}
                >
                  ...
                </button>
                <input
                  aria-label="Orig Bill Year"
                  value={origYear}
                  maxLength={9}
                  onChange={(e) => setOrigYear(e.target.value)}
                  style={{ flex: 'none', width: 78 }}
                />
                <button
                  type="button"
                  className="ghost"
                  onClick={() => importBill()}
                  style={{ flex: 'none' }}
                >
                  Import
                </button>
              </div>
            </div>
            <div className="field">
              <label>Inter-state</label>
              {/* From the party's AC_GST_TYPE (:15589); the desktop has no choice here. */}
              <input
                aria-label="Inter-state"
                value={interState ? 'Yes (IGST)' : 'No (CGST+SGST)'}
                readOnly
                tabIndex={-1}
                style={{ width: 132 }}
              />
            </div>
          </div>
        </div>

        {/* G202: the top grid of TR_SALE_RTN, the items handed out (saved to SL_DETL), above the "Receive Item" grid. */}
        <SaleReturnIssuedGrid
          lines={issuedLines}
          previews={issuedPreviews}
          onChange={setIssued}
          companyLabourCode={companyLabourCode}
          amountType={amountType}
          vchDate={vchDate}
          scopeQuery={scopeQuery}
          setup={entry.givenColumns}
          designFirst={companyFlag(companySettings, 'DESIGN_HELP', 'N')}
          onEscape={() => void focusReceivedCell(0, 'itCode')}
        />

        <div className="panel desk-return">
          <h2>Returned Items</h2>
          <SaleReturnReceivedGrid
            lines={lines}
            setLines={setLines}
            rules={rules}
            newLine={newLine}
            fresh={!editing}
            setup={entry.receivedColumns}
            onBillLineHelp={(row) => {
              if (!origBook || !billNo.trim()) return false;
              void openBillLineHelp(row);
              return true;
            }}
            onTagTyped={(row, tag) => void tagTyped(row, tag)}
            onEscape={focusTenders}
          />
          <div ref={saveBar}>
            <ActionBar
              lead={
                <span className="muted" style={{ marginRight: 16 }}>
                  {settlement.side === 'payment' ? 'Payment' : 'Received'} ₹
                  {settlement.net.toLocaleString('en-IN')} · Tax ₹
                  {settlement.tax.toLocaleString('en-IN')} ·{' '}
                  <b>Total ₹{settlement.total.toLocaleString('en-IN')}</b>
                </span>
              }
              busy={busy}
              saving={busy}
              onPrint={() => {
                // Nothing is saved to print yet; the desktop opens its Print Menu on an empty voucher.
                if (!editing) {
                  setErr('Save the return first, or open a saved one to print it.');
                  return;
                }
                if (printGate.canPrint) setPrintMenu(editing.vchNo);
                else setErr(NO_PRINT_RIGHTS);
              }}
              onCancel={resetForm}
              onDelete={() => void removeLoadedReturn()}
              onExit={() => router.back()}
            />
          </div>
        </div>
      </form>

      {/* The desktop's footer: the totals grid MSG2_TOTAL (541x185, :2671) at the right; tEmpCode, tVchDesc and the
          account figures at the left (U483). */}
      <div className="desk-split list-right" data-testid="sale-return-settlement">
        <div className="desk-right">
          {/* The tenders go to the active column of the totals grid (BILL_TOTAL clears the other, :16408-16429). */}
          <SaleReturnTenders
            settlement={settlement}
            taxBoxes={
              // No bill discount: the desktop's grid has none and the save writes DISC_AMT 0 (TR_SALE_RTN.cs:12627-12631).
              <SaleTaxField tax={tax} />
            }
            value={tender}
            onChange={setTender}
            locked={locked}
            taxAmount={taxAmount ?? (worked.tax ? worked.tax.toFixed(2) : '')}
            onTaxAmount={
              worked.side === 'payment' && n(tax.pct) !== 0
                ? (text) => setTypedTax({ text, net: worked.net, pct: n(tax.pct) })
                : undefined
            }
            onDone={focusEmployee}
            title={
              settlement.side === 'payment'
                ? 'Payment: refund to the customer now (blank = full credit note)'
                : 'Received: paid by the customer now (blank = outstanding)'
            }
          />
        </div>
        <div className="panel row return-foot">
          <div className="return-entry">
            <div className="field" ref={employeeField}>
              <label>Employee</label>
              {/* tEmpCode_KeyDown (TR_SALE_RTN.cs:15750): the employee help opens on a blank or unknown code (B141). */}
              <LookupPicker
                entity="employees"
                ariaLabel="Employee"
                value={empCode}
                onChange={setEmpCode}
                required
                // :15625-15660: Enter on a known code shows its name and goes on (Tab to Vch Desc); an unknown one opens the help.
                resolveTypedCode
              />
              <small className="muted" data-testid="sale-return-employee-name">
                {empName}
              </small>
            </div>
            {/* TR_SALE_RTN.cs:12784 VCH_DESC; Enter goes to Save (:15669-15672). */}
            <div className="field">
              <label htmlFor="sale-return-narration">Vch Desc</label>
              <input
                id="sale-return-narration"
                aria-label="Narration"
                value={description}
                maxLength={100}
                onChange={(e) => setDescription(typed(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  e.stopPropagation();
                  saveBar.current
                    ?.querySelector<HTMLButtonElement>('[data-save-mnemonic]')
                    ?.focus();
                }}
              />
            </div>
            {/* U502: an exchange on a tax book taxes the net only, as the desktop does; the clerk is told, nothing is held. */}
            {bookTypes[coBook]?.trim() === 'T' && issuedLines.some(issuedLineCounts) && (
              <small className="muted" role="note" data-testid="sale-return-new-piece-gst">
                No GST is charged on the new piece here. For a GST bill, save the return and make a
                new Sale.
              </small>
            )}
          </div>
          <SaleReturnAccountFigures
            settlement={settlement}
            closing={
              // LClAmt (:16306-16330): the opening plus what the shop still owes, less what the customer still owes.
              balanceLabel(
                Math.round(
                  (opening + (settlement.side === 'payment' ? outstanding : -outstanding)) * 100,
                ) / 100,
                'amount',
              )
            }
          />
        </div>
      </div>

      {billHelp && (
        <HelpDialog
          label="Sale bill line help"
          testId="sale-return-bill-line-help"
          startAtLast
          columns={BILL_LINE_HELP_COLUMNS}
          rows={billHelp.rows}
          rowKey={(row) => `${row.tagNo}/${row.vchSrno}`}
          onPick={(row) => {
            const at = billHelp.row;
            setBillHelp(null);
            fillRowFromBill(at, row.line);
            document.querySelector<HTMLInputElement>(`[aria-label="Item row ${at + 1}"]`)?.focus();
          }}
          onClose={() => {
            const at = billHelp.row;
            setBillHelp(null);
            document.querySelector<HTMLInputElement>(`[aria-label="Item row ${at + 1}"]`)?.focus();
          }}
        />
      )}

      {bills && (
        <HelpDialog
          label="Sale bill help"
          testId="sale-return-bill-help"
          startAtLast
          columns={SALE_BILL_HELP_COLUMNS}
          rows={bills}
          rowKey={(row) => `${row.coBook}/${row.year}/${row.vchNo}`}
          onPick={(row) => {
            setBills(null);
            setBillNo(String(row.vchNo).trim());
            setOrigYear(String(row.year).trim());
            setOrigBook(String(row.coBook).trim());
            billField.current?.focus();
          }}
          onClose={() => {
            setBills(null);
            billField.current?.focus();
          }}
        />
      )}

      <VoucherHelp
        layout="sales-return"
        table="SL_DATA"
        book={coBook}
        openKey={numberKeys.listKey}
        onOpen={(vchNo) =>
          void openSaved(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus())
        }
        onClose={() => numberRef.current?.focus()}
        onError={setErr}
      />
      <VoucherList
        table="SL_DATA"
        book={coBook}
        deleteBase="/sales-returns"
        printHref={(v) => returnPrintUrl(coBook, coYear, v)}
        onLoad={(v) => {
          setOpenVch(v);
          void openSaved(v).then((ok) => ok && numberKeys.dateRef.current?.focus());
        }}
        reloadKey={result?.vchNo}
        canPrint={printGate.canPrint}
      />
    </div>
  );
}

export default keptScreen(
  { href: '/txn/sale-return', label: 'Sales Return', api: '/sales-returns' },
  SaleReturnPage,
);
