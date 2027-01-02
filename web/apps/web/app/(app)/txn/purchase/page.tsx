'use client';

import { useEffect, useRef, useState } from 'react';
import { PurchaseSaleLink, PurchaseEntryFields } from '../../../../components/PurchaseSaleLink';
import { keptScreen } from '../../../../components/KeptScreens';
import { useRouter } from 'next/navigation';
import {
  purchaseCashPartyCash,
  purchaseGridTotals,
  PURCHASE_CASH_PARTY,
  vbVal,
} from '@datacare/core';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useFormRights, usePrintGate } from '../../../../lib/formRights';
import { deleteFactsOf, voucherDeleteRefusal } from '../../../../lib/voucherRefusal';
import { PrintMenu } from '../../../../components/WholesalePrintBar';
import { VoucherPrintMenuButton } from '../../../../components/VoucherPrintMenuButton';
import { useBusinessScope, useEditionCode } from '../../../../components/BusinessScope';
import { BookSelect, type ScopeBook } from '../../../../components/BookSelect';
import {
  EmployeeField,
  NarrationField,
  TaxCodeField,
  useBookTaxProposal,
  useProposedEmployee,
} from '../../../../components/PurchaseVoucherHelps';
import { UserRequestDialog } from '../../../../components/PurchaseUserRequest';
import { userRequestOffered } from '../../../../lib/userRequestGate';
import { PartyPicker } from '../../../../components/LookupPicker';
import { TenderPanel, type Tender } from '../../../../components/TenderPanel';
import { VoucherChrome } from '../../../../components/VoucherChrome';
import { VoucherList } from '../../../../components/VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { VoucherHelp } from '../../../../components/VoucherHelp';
import { ContraStepButtons } from '../../../../components/ContraStepButtons';
import { desktopGlobalFormKeyActions, FormKeyHints } from '../../../../components/FormKeys';
import { EntityImagePanel } from '../../../../components/EntityImagePanel';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { stoneRowFromApi, useSubDetail } from '../../../../components/SubDetailGrid';
import {
  capitalsAndNoApostrophe,
  PurchaseBalances,
  PurchaseStoneGrid,
} from '../../../../components/PurchasePanels';
import { useSaleWalkInAddress } from '../../../../components/SaleNewAddress';
import { applyStoneTotals } from '../../../../lib/purchaseGridLine';
import { companyFlag, useCompanySettingsState } from '../../../../lib/companySettings';
import {
  blankPurchaseLine as blank,
  PurchaseLineGrid,
  PurchaseTotalsPanel,
  purchaseDayRates,
  purchaseLineCounts,
  purchaseLineFromView,
  purchaseLineWithoutItem,
  REMOVE_ROW_QUESTION,
  type PurchaseColumnSetup,
  purchaseLinesBody,
  usePurchasePricing,
  type PurchaseLine as Line,
} from '../../../../components/PurchaseEntryForm';
import {
  blankTagRow,
  PurchaseTagGrid,
  regroupTagRows,
  tagRowsAfterLineRemoved,
  tagPhotoKey,
  tagRowsFromView,
  weightNotInStock,
  tagsBodyFor,
  withOpenTagRow,
  type PurchaseTagRow,
} from '../../../../components/PurchaseTagGrid';
import { todayLocal } from '../../../../lib/localDate';
import { carryPurchaseHeader } from '../../../../lib/purchaseCarry';
import HallmarkPurchasePage from '../purchase-hm/page';
import { openDocument } from '../../../../lib/openDocument';
import { useVoucherZoom } from '../../../../lib/voucherZoom';
import { useFormEscape } from '../../../../components/useFormEscape';
import { VoucherDayTime } from '../../../../components/VoucherDayTime';
import { BANK_HELP_PATH, CARD_HELP_PATH } from '../../../../lib/lookupHelp';
import { useKnownBook } from '../../../../lib/useKnownBook';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { isInterStateType } from '../../../../lib/interState';

const n = (v: string | number) => vbVal(v); // Val(cell.Text), B338
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
const editableString = (v: unknown) => (v == null ? '' : String(v));
/** TR_PURC.cs:13859, :13897. */
const DELETE_QUESTION = 'Are You Sure To Delete This Voucher now?';
const DELETE_DONE = 'Delete Success.';
/** The party a cash purchase is booked on, and its name (TR_PURC.cs:11590-11604). */
const CASH_PARTY_NAME = 'CASH PURCHASE A/C';
/** TR_PURC.cs:14860-14862 and :14922-14924: the tax master codes the TCS and the TDS help list. */
const isTcsCode = (code: string) => code === '20';
const isTdsCode = (code: string) =>
  !['01', '02', '10', '11', '12', '13', '14', '20'].includes(code);
/** U286: TR_PURC's refusal for a voucher whose tag is in a sale, shown before the Yes/No (NextDm TR_PURC.cs:13438-13442). */
const DELETE_TAG_SOLD = 'You Cant Delete This Voucher Because  Tag Use in Sales Transection....';

/**
 * WP-28 (D1, D2): the one `Purchase` entry opens the layout the company setting chooses, as the desktop does:
 * MDI_FORM.cs:7866 opens TR_PURC_HM when `MsPurcWithHmTax` is Y, else TR_PURC (MDI_FORM.cs:7884). A blank setting is
 * N (MS_OPNCOMP.cs:1114). The setting is read when the screen opens.
 */
/** The row's cell after GrWt: Oth Wt, or the next one the company shows. */
function focusAfterGross(line: number) {
  const row = document.querySelectorAll('[data-testid="purchase-line-grid"] tbody tr')[line];
  const cells = Array.from(row?.querySelectorAll<HTMLInputElement>('input:not([readonly])') ?? []);
  const gross = cells.findIndex((cell) => cell.getAttribute('data-cell') === 'grossWt');
  const next = cells[gross + 1];
  next?.focus();
  next?.select();
}

function PurchaseEntryPage() {
  const settings = useCompanySettingsState();
  if (settings.status === 'loading') return <div className="muted">Loading purchase settings…</div>;
  return settings.status === 'ready' && companyFlag(settings.values, 'PURC_WITH_HMTAX', 'N') ? (
    <HallmarkPurchasePage />
  ) : (
    <PlainPurchasePage />
  );
}

function PlainPurchasePage() {
  const { del, post, put } = useScreenApi();
  const { lcCode, coYear } = useBusinessScope();
  const router = useRouter();
  const formKeys = desktopGlobalFormKeyActions((href) => router.push(href));
  const [coBook, setCoBookState] = useState('');
  // B397: the book and the opened bill reach the tax proposal at the moment they are set (useBookTaxProposal).
  function setCoBook(code: string) {
    bookTax.showBook(code);
    setCoBookState(code);
  }
  const [vchDate, setVchDate] = useState(() => todayLocal());
  const [acCode, setAcCode] = useState('');
  const [acName, setAcName] = useState('');
  const [billNo, setBillNo] = useState('');
  const [taxRatePct, setTaxRatePct] = useState('3');
  // G01: tEmpCode (TR_PURC.cs:12083-12087, PR_DATA.EMP_CODE) and U14: tVchDesc with its F1 list (:14845-14870).
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [vchDesc, setVchDesc] = useState('');
  const [freshKey, setFreshKey] = useState(0);
  /** U498: counts the bills this form has held: a cleared form and an opened bill are each another one. */
  const entry = useRef(0);
  const [requestOpen, setRequestOpen] = useState(false);
  // U14 / D33: the date F1 user request only where the edition has User Request (lib/userRequestGate.ts).
  const requestOffered = userRequestOffered(useEditionCode());
  const [deleteNote, setDeleteNote] = useState('');
  const [discountAmount, setDiscountAmount] = useState('');
  const [interState, setInterState] = useState(false);
  const [urd, setUrd] = useState(false);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const knownBook = useKnownBook(coBook);
  const [books, setBooks] = useState<ScopeBook[]>([]);
  const book = books.find((b) => b.CO_BOOK === coBook);
  const itmType = String(book?.ITM_TYPE ?? '').trim();
  const isTaxBook =
    String(book?.BOOK_TYPE ?? '')
      .trim()
      .toUpperCase() === 'T';
  // The day's fine rates, which RTyp N works touch and fine back from (TR_PURC.cs:7372-7390).
  const [dayRates, setDayRates] = useState({ goldRate: 0, silverRate: 0 });
  useEffect(() => {
    let live = true;
    purchaseDayRates(vchDate)
      .then((r) => live && setDayRates({ goldRate: r.goldRate, silverRate: r.silverRate }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [vchDate]);
  const pricing = usePurchasePricing({ book: coBook, ...dayRates });
  const { settingsState, settingsReady, tdsOn } = pricing;
  // G200: the tag grid (TR_PURC MSG), one list for the voucher; each row belongs to the item line it was typed after.
  const [tagRows, setTagRows] = useState<PurchaseTagRow[]>(() => [blankTagRow(0, '')]);
  const [tagLine, setTagLine] = useState(0);
  // The desktop's image buttons act on the CURRENT tag-grid row, so the row that last held focus
  // owns the photograph. It persists after blur so clicking the panel does not clear it.
  const [tagAt, setTagAt] = useState(0);
  /** Esc from the item grid goes to the tag grid's open last row (TR_PURC.cs, `MSG` after `MSG_PR`). */
  function enterTagGrid() {
    setTagRows((rs) => withOpenTagRow(rs, tagLine, pricing.defaultLType));
    const focusLast = () =>
      document
        .querySelector<HTMLInputElement>(
          '[data-testid="purchase-tag-grid"] tbody tr:last-child td:nth-child(2) input',
        )
        ?.focus();
    // The open last row is already on screen: focus it now, so a key typed next lands in it. A new row is focused
    // once it is rendered.
    if (!tagRows.at(-1)?.itCode.trim()) focusLast();
    else setTimeout(focusLast);
  }
  // Desktop TR_PURC carries TWO sub-detail grids: MSG_IDTL (34 cols, tag side) and MSG_PR_IDTL
  // (25 cols, purchase side). `purchase.ts:133` already accepts `stones` per line and persists it
  // at `:953`; this page sent nothing, so the whole stone workflow was unreachable.
  const stones = useSubDetail(lines.length);
  // Desktop grids are keyboard-driven: arrows move between cells, Enter advances and
  // appends a row at the end, Ctrl/Cmd+D removes one (TR_SALE.cs:12250-12320).
  const handleGridKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => {
      setLines((rows) => [...rows, blank()]);
      stones.appendLine();
    },
    onRemoveRow: (row) => {
      if (!mayRemoveRow() || !window.confirm(REMOVE_ROW_QUESTION)) return false;
      setLines((rows) =>
        rows.length === 1 ? [blank()] : rows.filter((_, index) => index !== row),
      );
      stones.removeLine(row);
      setTagRows((rs) => tagRowsAfterLineRemoved(rs, row));
      return true;
    },
    onEscape: enterTagGrid,
  });
  const [tender, setTender] = useState<Tender>({});
  const [result, setResult] = useState<any>(null);
  const [voucherLookup, setVoucherLookup] = useState('');
  const [savedVch, setSavedVch] = useState<number | undefined>();
  const [loadedVchNo, setLoadedVchNoState] = useState('');
  function setLoadedVchNo(vchNo: string) {
    bookTax.showVoucher(vchNo);
    setLoadedVchNoState(vchNo);
  }
  const [loadedVersion, setLoadedVersion] = useState(''); // N51 (D17): sent on update and delete
  // WP-28 (D6): the stored voucher as read; every value this screen does not show is sent back on save.
  const [loadedView, setLoadedView] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState('');
  const printGate = usePrintGate('Purchase/Purchase Invoice', setErr); // TR_PURC.cs:13541-13548
  // Desktop purchase header fields (TR_PURC:12982-13056) — party contact, bank/cheque,
  // credit terms, discount, TDS/TCS and the posting-account overrides (TR_PURC has no hallmark charge, B243).
  const [address1, setAddress1] = useState('');
  const [address2, setAddress2] = useState('');
  const [address3, setAddress3] = useState('');
  const [city, setCity] = useState('');
  const [mobile, setMobile] = useState('');
  const [bankName, setBankName] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [cardAc, setCardAc] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [tcsCode, setTcsCode] = useState('');
  const [tdsCode, setTdsCode] = useState('');
  const [saleBillNo, setSaleBillNo] = useState('');
  const [saleBillBook, setSaleBillBook] = useState('');
  const [purchaseAc, setPurchaseAc] = useState('');
  const [taxAc, setTaxAc] = useState('');
  const [roundAc, setRoundAc] = useState('');
  const [creditDays, setCreditDays] = useState('');
  const [discountPct, setDiscountPct] = useState('');
  const [tcsPct, setTcsPct] = useState('');
  const [tdsPct, setTdsPct] = useState('');
  const [roundOff, setRoundOff] = useState(''); // PR_DATA.ROF_AMT, the typed row 4 (TR_PURC.cs:12600)
  const [tdsAmount, setTdsAmount] = useState('');
  const [rateUnfix, setRateUnfix] = useState(false);
  // chkRateUnFix is Visible = false in the designer and shown only for a UAE company (TR_PURC_HM.cs:3703, :6941-6944).
  const [rateUnfixOffered, setRateUnfixOffered] = useState(false);
  const [columns, setColumns] = useState<PurchaseColumnSetup>(); // COL_MAST PURC_AC (TR_PURC.cs:6266-6290)
  const [tagSetup, setTagSetup] = useState<Record<'tags' | 'stones', PurchaseColumnSetup>>();
  useEffect(() => {
    void get<{
      rateUnfixOffered?: boolean;
      columns?: PurchaseColumnSetup;
      tagColumns?: PurchaseColumnSetup;
      tagStoneColumns?: PurchaseColumnSetup;
      oldGoldWindowOnly?: boolean;
    }>('/purchases/entry-helps')
      .then((helps) => {
        // B389: a sale's right reads this for the sale's Old Gold window only; the Purchase menu still needs its View.
        if (helps.oldGoldWindowOnly) return setNoRights(true);
        setRateUnfixOffered(!!helps.rateUnfixOffered);
        setColumns(helps.columns);
        setTagSetup({ tags: helps.tagColumns ?? {}, stones: helps.tagStoneColumns ?? {} });
      })
      .catch((e) => {
        setRateUnfixOffered(false);
        setNoRights(e instanceof ApiError && e.status === 403);
      });
  }, []);
  const [noRights, setNoRights] = useState(false); // no FRM_VIEW: MDI_FORM.cs:6974-6980 opens no form
  const [busy, setBusy] = useState(false);
  const [printMenu, setPrintMenu] = useState(''); // the voucher the Print Menu is open for

  const setLine = pricing.lineSetter(setLines);
  const supplierRef = useRef<HTMLDivElement>(null);
  const [accountOffered, setAccountOffered] = useState(false);
  const supplierNameRef = useRef<HTMLInputElement>(null);
  const { canDelete, known: rightsKnown } = useFormRights('Purchase/Purchase Invoice');
  /** Ctrl+D on a saved bill needs the delete right (TR_PURC.cs:6398-6403, :5490-5495). */
  function mayRemoveRow(): boolean {
    if (!loadedVchNo || canDelete) return true;
    setErr('You Have No Rights.....');
    return false;
  }
  const cashParty = acCode.trim() === PURCHASE_CASH_PARTY;
  const toFirstItem = () =>
    setTimeout(() =>
      document
        .querySelector<HTMLInputElement>(
          '[data-testid="purchase-line-grid"] tbody tr:first-child td input',
        )
        ?.focus(),
    );
  // "Creat New Addres ?" after a seller's typed name (tAcName_KeyDown, TR_PURC.cs:15267-15310).
  const walkIn = useSaleWalkInAddress(
    { address1, address2, address3, city, mobile },
    {
      address1: setAddress1,
      address2: setAddress2,
      address3: setAddress3,
      city: setCity,
      mobile: setMobile,
    },
    toFirstItem,
  );
  const billInput = {
    lines,
    discountPct,
    discountAmount,
    taxRatePct,
    interState,
    tcsPct,
    roundOff,
    tdsPct,
    tdsAmount,
  };
  /**
   * B217, TR_PURC BILL_TOTAL (:15477-15490): Tax Amt is computed again only when the net amount changed
   * (`OldNetAmt != Net`). Typing only the discount keeps the tax; picking a tax row clears OldNetAmt (:15226-15299) and
   * a reopened voucher starts from its stored net and tax (:12151). `taxHold` is that OldNetAmt with its tax.
   */
  const [taxHold, setTaxHold] = useState<{
    net: number;
    tax: number;
    tcs: number;
    rate?: string;
    tcsRate?: string;
  } | null>(null);
  const liveBill = pricing.bill(billInput);
  // A different tax rate (a tax row picked, a new book's proposal) is a new tax row: computed again.
  const held =
    taxHold &&
    taxHold.net === liveBill.lineNet &&
    (taxHold.rate == null || taxHold.rate === taxRatePct) &&
    (taxHold.tcsRate == null || taxHold.tcsRate === tcsPct)
      ? taxHold
      : null;
  const billPreview = held
    ? pricing.bill({ ...billInput, taxAmount: held.tax, tcsAmount: held.tcs })
    : liveBill;
  useEffect(() => {
    if (!settingsReady || held) return;
    setTaxHold({
      net: liveBill.lineNet,
      tax: liveBill.taxPrev,
      tcs: liveBill.tcsAmount,
      rate: taxRatePct,
      tcsRate: tcsPct,
    });
  }, [
    settingsReady,
    held,
    liveBill.lineNet,
    liveBill.taxPrev,
    liveBill.tcsAmount,
    taxRatePct,
    tcsPct,
  ]);
  /** Tax Amt or Tcs Amt typed over (TR_PURC.cs:14636-14652): kept until the net or a rate changes. */
  const typeTotal = (key: 'tax' | 'tcs', value: number) =>
    setTaxHold({
      net: liveBill.lineNet,
      tax: billPreview.taxPrev,
      tcs: billPreview.tcsAmount,
      rate: taxRatePct,
      tcsRate: tcsPct,
      [key]: value,
    });
  const { tcsAmount, rofAmt, totalPrev } = billPreview;
  // A cash party's bill is paid in cash by itself (TR_PURC.cs:15087-15090).
  const cashPaid = cashParty
    ? purchaseCashPartyCash(billPreview, n(tender.kasar ?? ''))
    : n(tender.cashAmt ?? '');
  const outstanding =
    totalPrev -
    cashPaid -
    n(tender.chequeAmt ?? '') -
    n(tender.cardAmt ?? '') -
    n(tender.upiAmt ?? '') -
    n(tender.kasar ?? '');

  // Esc outside the grids and the totals closes the form while its figures are those it opened with (OldValTot,
  // NewValTot, TR_PURC.cs:13533-13535). The desktop compares the tag totals only; the web counts the item lines and the
  // money too, so that a typed row is not lost.
  const formEscape = useFormEscape({
    figures: [
      ...lines.flatMap(({ grid }) => [grid.grossWt, grid.netWt, grid.otherAmount, grid.netAmount]),
      ...tagRows.flatMap((r) => [n(r.grossWt), n(r.lbrAmt), n(r.otherAmount), n(r.mrp)]),
      ...[lines.filter((l) => l.itCode.trim()).length, totalPrev - outstanding],
    ],
    voucher: loadedVersion,
    close: () => {
      if (!result) return router.back();
      setResult(null);
    },
  });
  /** Esc on the totals or the settlement, one grid on the desktop (MSG2_TOTAL), goes to Employee (TR_PURC.cs:13527-13532). */
  function onFormKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const at = event.target as HTMLElement;
    if (
      event.key === 'Escape' &&
      !event.defaultPrevented &&
      at.getAttribute('aria-expanded') !== 'true' &&
      at.closest('[data-testid="purchase-totals"], [data-testid="tender-panel"]')
    ) {
      event.preventDefault();
      document.querySelector<HTMLInputElement>('.desk-form input[aria-label="Employee"]')?.focus();
      return;
    }
    formEscape.onKeyDown(event);
  }

  function newPurchase() {
    entry.current += 1;
    setTimeout(() => numberRef.current?.focus()); // CLEAR_DATA ends in Vch No (TR_PURC.cs:11727)
    setNumberOpen(false);
    setAccountOffered(false);
    setLoadedVchNo('');
    setLoadedVersion('');
    setLoadedView(null);
    next.reset(loadedVchNo ? '' : next.nextNo); // Cancel shows the next number (TR_PURC.cs:11702-11711)
    setResult(null);
    setErr('');
    setVchDate(todayLocal());
    setAcCode('');
    setAcName('');
    proposeParty(coBook);
    setBillNo('');
    bookTax.propose(); // the book shown now: a Cancel may finish after an await (B397)
    // CLEAR_DATA empties the whole footer (TR_PURC.cs:11511-11727): nothing of the last bill reaches the next supplier's.
    for (const clear of [
      ...[setAddress1, setAddress2, setAddress3, setCity, setMobile],
      ...[setBankName, setChequeNo, setCardAc, setTcsCode, setTcsPct],
      ...[setTdsCode, setTdsPct, setTdsAmount, setSaleBillNo, setSaleBillBook],
      ...[setPurchaseAc, setTaxAc, setRoundAc, setCreditDays, setDiscountPct],
    ])
      clear('');
    setRateUnfix(false);
    walkIn.reset();
    setDiscountAmount('');
    setInterState(false);
    setUrd(false);
    setTaxHold(null);
    setRoundOff('');
    setLines([blank()]);
    stones.load([[]]);
    setTagRows([blankTagRow(0, pricing.defaultLType)]);
    setTagAt(0);
    setTagLine(0);
    setTender({});
    setEmpCode('');
    setEmpName('');
    setVchDesc('');
    setFreshKey((k) => k + 1);
  }

  // B24: a new voucher on a book that is not a tax invoice proposes no tax (TR_PURC.cs:12017). BookSelect reports
  // its books before it picks one, so the ref holds them when the pick arrives.
  const booksRef = useRef<ScopeBook[]>([]);
  // B113: the tax row by code (TR_PURC.cs:15211); a new voucher proposes code 10 on a 'T' book (:12017-12058).
  // B397: always for the book on the screen (and again when the list answers late), never one a closure remembers.
  const bookTax = useBookTaxProposal('/purchases', booksRef, (proposed) => {
    setTaxCode(proposed.code);
    setTaxRatePct(proposed.pct);
  });
  const taxCodes = bookTax.taxCodes;
  /** The party a new bill starts with: 00050 on books 037 and 038, or on any under CASH_PURC_AC Y (TR_PURC.cs:11590-11604). */
  function proposeParty(code: string) {
    if (
      !['037', '038'].includes(code.trim()) &&
      !companyFlag(settingsState.values, 'CASH_PURC_AC', 'N')
    )
      return;
    setAcCode(PURCHASE_CASH_PARTY);
    setAcName(CASH_PARTY_NAME);
  }
  useEffect(() => {
    if (settingsReady && coBook && !loadedVchNo && !acCode) proposeParty(coBook);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady]);
  function chooseBook(code: string) {
    setCoBook(code);
    if (loadedVchNo) return;
    bookTax.propose();
    if (!acCode.trim() || cashParty) {
      setAcCode('');
      setAcName('');
      proposeParty(code);
    }
  }
  /**
   * What a picked party brings: its short name as KrCod of the first tag row (TR_PURC.cs:14296-14299), and code 25 when
   * it has TDS, on a new bill of a tax book (:14302-14318).
   */
  const partyAsked = useRef(0);
  async function takeParty(code: string) {
    if (!code || code === PURCHASE_CASH_PARTY) return;
    const asked = {
      bill: entry.current,
      krCode: tagRows[0]?.krCode,
      party: (partyAsked.current += 1),
    };
    const answer = await get<{ party: { acShort: string; withTds: boolean } | null }>(
      `/purchases/item-info?date=${encodeURIComponent(vchDate)}&acCode=${encodeURIComponent(code)}`,
    ).catch(() => null);
    // U498: another bill or party by now takes nothing of this one, a KrCod typed meanwhile stays.
    if (asked.bill !== entry.current || asked.party !== partyAsked.current) return;
    const short = answer?.party?.acShort;
    if (short)
      setTagRows((rs) =>
        rs.map((r, i) => (i === 0 && r.krCode === asked.krCode ? { ...r, krCode: short } : r)),
      );
    if (!tdsOn || loadedVchNo || !isTaxBook || ['043', '044'].includes(coBook.trim())) return;
    // B397: the answer came after an await; a book changed or a voucher opened meanwhile takes no TDS of this book.
    const shown = bookTax.shown();
    if (shown.book !== coBook || shown.loadedVchNo) return;
    const row = bookTax.codes().find((t) => t.code === '25');
    if (!answer?.party?.withTds || !row) return;
    setTdsCode(row.code);
    setTdsPct(String(row.pct));
    setTdsAmount('');
  }

  useProposedEmployee('/purchases', freshKey, (code, name) => {
    if (loadedVchNo) return;
    setEmpCode(code);
    setEmpName(name);
  });

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    // Opened from a report: the bill, then the cursor in the date (TR_PURC.cs:13705-13725).
    load: async (vchNo, book) => {
      if (await openPurchase(vchNo, book)) numberKeys.dateRef.current?.focus();
    },
  });

  async function loadPurchase() {
    await openPurchase(voucherLookup);
  }

  /** Open a saved purchase of the selected book; resolves whether it loaded. */
  async function openPurchase(requested: string, ofBook = coBook): Promise<boolean> {
    const vchNo = requested.trim();
    if (!vchNo) return false;
    const book = ofBook || (await knownBook());
    if (!book) return false;
    if (book === coBook && next.isNext(vchNo)) return true; // the book's next number is the new entry (B38)
    if (book !== coBook) setCoBook(book);
    const asked = (entry.current += 1);
    setBusy(true);
    setErr('');
    try {
      const view = await get<any>(
        `/purchases/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(book)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}`,
      );
      if (asked !== entry.current) return false; // U498: cleared, or another bill asked for, meanwhile
      setLoadedVchNo(String(view.voucherNo));
      setLoadedVersion(String(view.version ?? ''));
      setLoadedView(view);
      setVoucherLookup(String(view.voucherNo));
      setResult(null);
      setVchDate(String(view.vchDate));
      // WP-28 (G2): the header fields this screen shows, from the stored voucher.
      setAddress1(editableString(view.address1));
      setAddress2(editableString(view.address2));
      setAddress3(editableString(view.address3));
      setCity(editableString(view.city));
      setMobile(editableString(view.mobile));
      setBankName(editableString(view.bankName));
      setChequeNo(editableString(view.chequeNo));
      setCardAc(editableString(view.cardAc));
      setTaxCode(editableString(view.taxCode));
      setTcsCode(editableString(view.tcsCode));
      setTdsCode(editableString(view.tdsCode));
      setSaleBillNo(editableString(view.saleBillNo));
      setSaleBillBook(editableString(view.saleBillBook));
      setCreditDays(str(view.creditDays));
      setDiscountPct(str(view.discountPct));
      setTcsPct(str(view.tcsPct));
      setTdsPct(str(view.tdsPct));
      setRoundOff(str(view.roundOffAmount));
      setTdsAmount(str(view.tdsAmount));
      setRateUnfix(!!view.rateUnfix);
      setEmpCode(editableString(view.empCode));
      setEmpName('');
      setVchDesc(editableString(view.vchDesc));
      setDeleteNote('');
      setAcCode(String(view.acCode ?? ''));
      setAcName(String(view.acName ?? ''));
      setBillNo(String(view.billNo ?? ''));
      setTaxRatePct(str(view.taxRatePct) || '0');
      setDiscountAmount(str(view.discountAmount));
      setInterState(!!view.interState);
      // B217: OldNetAmt = the stored NET_AMT, so the saved Tax Amt stands until the net changes (TR_PURC.cs:12151).
      setTaxHold({
        net: Number(view.netAmount ?? 0),
        tax: Number(view.taxAmount ?? 0),
        tcs: Number(view.tcsAmount ?? 0),
        rate: str(view.taxRatePct) || '0',
        tcsRate: str(view.tcsPct),
      });
      walkIn.reset();
      setUrd(!!view.urd);
      setTender({
        cashAmt: str(view.cashAmt),
        chequeAmt: str(view.chequeAmt),
        cardAmt: str(view.cardAmt),
        upiAmt: str(view.upiAmt),
        hasUpi: Number(view.upiAmt || 0) !== 0,
        kasar: str(view.kasar),
        bankAc: String(view.bankAc ?? ''),
      });
      const loadedLines: Line[] = (view.lines ?? []).map(purchaseLineFromView);
      setLines(loadedLines.length ? loadedLines : [blank()]);
      setTagRows(tagRowsFromView(view.lines ?? [], pricing.defaultLType));
      setTagAt(0);
      // Repopulate the stone sub-detail per line. Without this the API returns the stones and the
      // screen still shows none, so an unchanged save posts an empty array and deletes them —
      // the reader fix alone does not close the loss, the round trip has to be closed at both ends.
      stones.load(
        (view.lines ?? []).map((line: any) =>
          (line.stones ?? []).map((stone: any) => stoneRowFromApi(stone)),
        ),
      );
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  // B38: Voucher No holds the book's next number as its value, on open and after every save (CLEAR_DATA writes tVchNo,
  // TR_PURC.cs; the Sales Invoice rule, lib/useSaleNextNumber.ts).
  const next = useSaleNextNumber(coBook, loadedVchNo, savedVch, setVoucherLookup, 'PR_DATA');

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (tVchNo_KeyDown, TR_PURC.cs:14407-14432).
  const numberRef = useRef<HTMLInputElement>(null);
  // The box is read-only until a double click (tVchNo_DoubleClick, TR_PURC.cs:13981-13984) and again once the form clears
  // or a voucher is shown (:11535, :12323). Its keys (F1, Up, Down, Enter) work either way.
  const [numberOpen, setNumberOpen] = useState(false);
  const [cameraRequest, setCameraRequest] = useState(0);
  useEffect(() => setNumberOpen(false), [loadedVchNo, savedVch]);
  const numberKeys = useVoucherNumberKeys({
    table: 'PR_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) => openPurchase(vchNo),
    fresh: newPurchase,
  });

  // U14: F1 on the date of an opened voucher sends a user request (TR_PURC.cs:14448-14455).
  const dateRef = numberKeys.dateRef;
  useEffect(() => {
    const input = dateRef.current;
    if (!input || !loadedVchNo || !requestOffered) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'F1') return;
      event.preventDefault();
      event.stopPropagation();
      setRequestOpen(true);
    };
    input.addEventListener('keydown', onKey);
    return () => input.removeEventListener('keydown', onKey);
  }, [dateRef, loadedVchNo, requestOffered]);

  async function removeLoadedPurchase() {
    if (!loadedVchNo) return;
    // B377: the Lock Date, then the delete right, refuse first, before the tag and link checks and the question
    // (TR_PURC.cs:13424-13431). B393: the bill's own USER_DELETE stands in for the right (UsDelete, read at :11850).
    const refused = voucherDeleteRefusal({
      canDelete,
      rightsKnown,
      vchDate,
      ...deleteFactsOf(loadedView),
    });
    if (refused) {
      setErr(refused);
      return;
    }
    // U286: the sold-tag check comes next, with no Yes/No (NextDm TR_PURC.cs:13434-13442); the API repeats it under lock.
    if (loadedView?.tagUsedInSale) {
      setErr(DELETE_TAG_SOLD);
      return;
    }
    // TR_PURC.cs:13849-13856: a sale-linked purchase is refused with the "You Cant Delete This Voucher Becouse ..." box
    // before "Are You Sure To Delete This Voucher now?" is asked; the API answers with that text.
    if (!loadedView?.linkedSale && !window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/purchases/${encodeURIComponent(loadedVchNo)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}&expectedVersion=${encodeURIComponent(loadedVersion)}`,
      );
      newPurchase();
      setDeleteNote(DELETE_DONE);
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  const billPath = (vchNo: string) =>
    `/purchases/invoice?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&vchNo=${encodeURIComponent(vchNo)}&format=html`;
  /** BtnPrint_Click: the print right (TR_PURC.cs:13541-13549), then the Print Menu (:13550; PUR-278). */
  function openPrintMenu(vchNo: string) {
    if (printGate.canPrint) setPrintMenu(vchNo);
    else setErr('You Have No Print Rights.....');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loadedView?.linkedSale) return;
    if (!settingsReady) {
      setErr(
        settingsState.status === 'error'
          ? 'Purchase settings could not be loaded. Reload this page before saving.'
          : 'Purchase settings are still loading. Wait before saving.',
      );
      return;
    }
    const orphan = lines.findIndex(purchaseLineWithoutItem);
    if (orphan >= 0) {
      setErr(`Item row ${orphan + 1} has figures but no item. Enter its item or remove the row.`);
      return;
    }
    setErr('');
    setResult(null);
    setBusy(true);
    try {
      const body = carryPurchaseHeader(loadedVchNo ? loadedView : null, {
        coBook,
        coYear,
        lcCode,
        acCode,
        acName: acName || undefined,
        billNo: billNo || undefined,
        rateUnfix: rateUnfix || undefined,
        address1: address1 || undefined,
        address2: address2 || undefined,
        address3: address3 || undefined,
        city: city || undefined,
        mobile: mobile || undefined,
        bankName: bankName || undefined,
        chequeNo: chequeNo || undefined,
        cardAc: cardAc || undefined,
        taxCode: taxCode || undefined,
        tcsCode: tcsCode || undefined,
        tdsCode: tdsCode || undefined,
        saleBillNo: saleBillNo || undefined,
        saleBillBook: saleBillBook || undefined,
        purchaseAc: purchaseAc || undefined,
        taxAc: taxAc || undefined,
        roundAc: roundAc || undefined,
        creditDays: creditDays ? n(creditDays) : undefined,
        discountPct: discountPct ? n(discountPct) : undefined,
        tcsPct: tcsPct ? n(tcsPct) : undefined,
        tcsAmount,
        tdsPct: tdsPct ? n(tdsPct) : undefined,
        roundOffAmount: rofAmt !== 0 ? rofAmt : undefined,
        tdsAmount: tdsOn ? billPreview.tds : tdsAmount ? n(tdsAmount) : undefined,
        // B243: this is TR_PURC (PURC_WITH_HMTAX N, MDI_FORM.cs:7866-7890), which has no hallmark charge, hallmark GST
        // or Hm Tax code (written only by TR_PURC_HM.cs:7853-7856). The keys stay so a stored value is not carried back.
        hmAmount: undefined,
        hmTaxPct: undefined,
        hmTaxCode: undefined,
        hmChargeAc: undefined,
        empCode: empCode.trim() || undefined,
        vchDesc: vchDesc.trim() || undefined,

        vchDate,
        urd,
        taxRatePct: Number(taxRatePct),
        interState,
        discountAmount: billPreview.discount || undefined,
        // B217: the Tax Amt the totals band shows.
        taxAmount: billPreview.taxPrev,
        lines: purchaseLinesBody(lines, stones.inputsFor, (i) =>
          tagsBodyFor(
            regroupTagRows(
              tagRows,
              lines.flatMap((l, j) => (purchaseLineCounts(l) ? [j] : [])),
            ),
            i,
          ),
        ),
        cashAmt: cashPaid,
        chequeAmt: Number(tender.chequeAmt || 0),
        cardAmt: Number(tender.cardAmt || 0),
        upiAmt: Number(tender.upiAmt || 0),
        kasar: Number(tender.kasar || 0),
        cashAc: tender.cashAc || undefined,
        bankAc: tender.bankAc || undefined,
        kasarAc: tender.kasarAc || undefined,
      });
      const saved = loadedVchNo
        ? await put<any>(`/purchases/${encodeURIComponent(loadedVchNo)}`, {
            ...body,
            expectedVersion: loadedVersion,
          })
        : await post<any>('/purchases', body);
      // B122, TR_PURC.cs:13368-13369: after the save CLEAR_DATA, then BtnPrint_Click. The form starts the next
      // voucher and the Print Menu opens for the saved bill (U350).
      newPurchase();
      next.clear(Number(saved.vchNo));
      setSavedVch(Number(saved.vchNo));
      setResult(saved);
      openPrintMenu(String(saved.vchNo).padStart(5, '0'));
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  if (noRights) return <div className="msg err">You Have No Rights.....</div>;
  return (
    <div
      className="desk-form"
      ref={formEscape.ref}
      onKeyDown={onFormKey}
      onInputCapture={capitalsAndNoApostrophe}
    >
      <FormKeyHints actions={formKeys} />
      {walkIn.question}
      <PurchaseSaleLink
        view={loadedView}
        book={coBook}
        voucher={loadedVchNo}
        version={loadedVersion}
        onClear={newPurchase}
      >
        <form onSubmit={submit}>
          <VoucherChrome
            title="Purchase"
            // PUR-005: one number box, Voucher No below (tVchNo, TR_PURC.cs:4178-4185).
            hideVchNo
            date={vchDate}
            onDateChange={setVchDate}
            // mDay and mTime (TR_PURC.cs:11513-11515, :11747-11748): the full day; the time the form was cleared, or the bill's.
            dayTime={
              <VoucherDayTime
                key={freshKey}
                date={vchDate}
                savedTime={String(loadedView?.vchTime ?? '')}
                voucher={loadedVchNo}
                testId="purchase"
              />
            }
            dateInputRef={numberKeys.dateRef}
            refNo={billNo}
            refNoMaxLength={20}
            onRefNoChange={setBillNo}
            // U102: the shell bar's Save is the screen's only Save (TR_PURC.cs BtnSave, Alt+S).
            lockHeader={!!loadedView?.linkedSale}
            saveDisabled={!!loadedView?.linkedSale}
            saving={busy}
            saveLabel={loadedVchNo ? 'Update Purchase' : 'Save'}
            // U253: Print, Save, Cancel, Delete, Exit (TR_PURC.cs, as TR_SALE.cs:4877-4936); Cancel is CLEAR_DATA.
            onCancel={newPurchase}
            onDelete={() => void removeLoadedPurchase()}
            onExit={() => router.back()}
            onPrint={() => loadedVchNo && openPrintMenu(loadedVchNo)}
          />
          <div className="panel">
            <div className="row">
              <div className="field">
                <label>Vch No</label>
                <input
                  ref={numberRef}
                  aria-label="Voucher No"
                  data-initial-focus
                  value={voucherLookup}
                  readOnly={!numberOpen}
                  onDoubleClick={() => setNumberOpen(true)}
                  onChange={(e) => next.type(e.target.value)}
                  onKeyDown={numberKeys.onKeyDown}
                />
              </div>
              <ContraStepButtons numberBox={numberRef} disabled={busy} list />
              <button type="button" className="ghost" disabled={busy} onClick={loadPurchase}>
                Load
              </button>
              <VoucherNumberNote note={numberKeys.note} />
              {loadedVchNo && (
                <span className="msg ok" data-testid="purchase-loaded">
                  Loaded #{loadedVchNo}
                </span>
              )}
              <div className="field">
                <label>Book</label>
                {/* TR_PURC opens on CurBookHelp("PURCHASE") (MDI_FORM.cs:7868); the writer refuses any other
                  MAIN_BOOK, so only purchase books are offered. */}
                <BookSelect
                  askOnOpen
                  value={coBook}
                  disabled={!!loadedVchNo}
                  onChange={chooseBook}
                  onBooks={(rows) => {
                    booksRef.current = rows;
                    setBooks(rows);
                  }}
                  preferred="PUR"
                  family="purchase"
                />
              </div>
              <div className="field">
                <label>Year</label>
                <input value={coYear} readOnly />
              </div>
              <div className="field">
                <label>Location</label>
                <input value={lcCode} readOnly />
              </div>
            </div>
          </div>
          <PurchaseEntryFields view={loadedView}>
            <div className="panel">
              <div className="row">
                {/* PUR-015: a double click in the supplier box shows Update, which opens the account (TR_PURC.cs:16389-16410). */}
                <div
                  className="field"
                  ref={supplierRef}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).matches('input'))
                      setAccountOffered((offered) => !offered);
                  }}
                >
                  <label>Party Code</label>
                  <PartyPicker
                    value={acCode}
                    // TR_PURC.cs:14245-14267: the books 043 and 044 make a customer, every other one a supplier.
                    newAccountGroup={['043', '044'].includes(coBook) ? '20' : '05'}
                    onChange={setAcCode}
                    resolveTypedCode
                    advanceOnPick={false}
                    onPick={(r) => {
                      // U219, tAcCode_KeyDown (TR_PURC.cs:14790-14798): Enter on the supplier goes to ItCode of line 1;
                      // the cash purchase party 00050 types its name first. A pick in the help keeps the code box.
                      if (
                        supplierRef.current?.contains(document.activeElement) &&
                        !document.activeElement?.closest('[role="dialog"]')
                      )
                        setTimeout(() =>
                          String(r.code ?? '') === '00050'
                            ? supplierNameRef.current?.focus()
                            : document
                                .querySelector<HTMLInputElement>(
                                  '[data-testid="purchase-line-grid"] tbody tr:first-child td input',
                                )
                                ?.focus(),
                        );
                      setAcName(String(r.name || ''));
                      void takeParty(String(r.code ?? ''));
                      if (r.AC_GST_TYPE !== undefined)
                        setInterState(isInterStateType(r.AC_GST_TYPE));
                    }}
                  />
                </div>
                {accountOffered && (
                  <button
                    type="button"
                    className="ghost"
                    style={{ alignSelf: 'flex-end' }}
                    onClick={() => {
                      setAccountOffered(false);
                      // A tab of its own keeps the bill, as the desktop's second window does.
                      window.open(
                        `/masters/party?code=${encodeURIComponent(acCode.trim())}`,
                        '_blank',
                      );
                    }}
                  >
                    Update
                  </button>
                )}
                <div className="field">
                  <label>Name</label>
                  <input
                    ref={supplierNameRef}
                    aria-label="Supplier Name"
                    value={acName}
                    // Only a cash seller's name is typed (TR_PURC.cs:15273-15277).
                    readOnly={!cashParty}
                    onChange={(e) => setAcName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      e.stopPropagation();
                      walkIn.ask();
                    }}
                  />
                </div>
              </div>
              <PurchaseBalances
                acCode={acCode}
                date={vchDate}
                time={loadedVchNo ? String(loadedView?.vchTime ?? '') : ''}
                outstanding={outstanding}
                fine={purchaseGridTotals(lines.map((l) => l.grid)).accountFine}
                itmType={itmType}
              />
              {walkIn.panel}
            </div>
            <div
              className="panel desk-cols desk-purchase"
              onFocus={(e) => {
                // The item line the cursor is on owns the tag rows typed next (TR_PURC's current MSG_PR row).
                const tr = (e.target as HTMLElement).closest(
                  '[data-testid="purchase-line-grid"] tbody tr',
                );
                if (tr?.parentElement)
                  setTagLine(Array.from(tr.parentElement.children).indexOf(tr));
              }}
            >
              <PurchaseLineGrid
                entry={entry}
                lines={lines}
                setLines={setLines}
                setLine={setLine}
                pricing={pricing}
                onGridKey={handleGridKey}
                vchDate={vchDate}
                itmType={itmType}
                acCode={acCode}
                book={coBook}
                columns={columns}
                lotLocked={!!loadedVchNo}
                // The stone grid takes the cursor in the ItCode of its last row (TR_PURC.cs:6698-6708).
                onStones={(i) => {
                  stones.setActiveLine(i);
                  setTimeout(() => {
                    const codes = document.querySelectorAll<HTMLInputElement>(
                      '[data-testid="purchase-line-stones"] input[aria-label^="ItCode row"]',
                    );
                    codes[codes.length - 1]?.focus();
                  });
                }}
              />
              <PurchaseTagGrid
                rows={tagRows}
                setRows={setTagRows}
                currentLine={tagLine}
                current={tagAt}
                setCurrent={setTagAt}
                lineItem={(line) => lines[line]?.itCode ?? ''}
                defaultLType={pricing.defaultLType}
                onImage={(row) => {
                  // The web gives a tag its serial at the save, and the photograph is kept under it.
                  if (tagPhotoKey(row).entityKey) setCameraRequest((n) => n + 1);
                  else setErr('Save the voucher first, then open it to photograph this tag.');
                }}
                vchDate={vchDate}
                columns={tagSetup?.tags}
                stoneColumns={tagSetup?.stones}
                onEscape={() =>
                  document.querySelector<HTMLInputElement>('input[aria-label="Disc Amt"]')?.focus()
                }
              />
              {weightNotInStock(lines, tagRows) > 0 && (
                <p className="muted" data-testid="purchase-not-in-stock">
                  {weightNotInStock(lines, tagRows).toFixed(3)} g of this purchase is not in stock
                </p>
              )}
              {/* Sub-detail for the line the operator last touched, mirroring the desktop's
              RowColChange filtering (TR_SALE.cs:16791-16876). A line selector is offered because
              the web grid has no notion of a "current row" the way MSFlexGrid does. */}
              <div className="row" style={{ marginTop: 8, alignItems: 'flex-end' }}>
                <div className="field">
                  <label>Stones for item line</label>
                  <select
                    value={stones.activeLine}
                    onChange={(e) => stones.setActiveLine(Number(e.target.value))}
                  >
                    {lines.map((l, i) => (
                      <option key={i} value={i}>
                        {i + 1}
                        {l.itCode ? ` — ${l.itCode}` : ''}
                        {l.tagNo ? ` / ${l.tagNo}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <span className="muted">{stones.totalRows} stone row(s) on this voucher</span>
                </div>
              </div>
              <PurchaseStoneGrid
                rows={stones.rowsFor(stones.activeLine)}
                onRows={(rows) => stones.setRowsFor(stones.activeLine, rows)}
                onTotals={(totals) =>
                  setLines((ls) =>
                    ls.map((l, j) =>
                      j === stones.activeLine ? applyStoneTotals(l, totals, pricing.policy) : l,
                    ),
                  )
                }
                parentLabel={`item line ${stones.activeLine + 1}`}
                onLeave={() => focusAfterGross(stones.activeLine)}
                canRemove={mayRemoveRow}
                columns={tagSetup?.stones}
              />
              {/* U02: one line, as the desktop's footer has no rows for it. */}
              <div className="desk-line">
                <details style={{ marginTop: 8 }}>
                  <summary>More header fields</summary>
                  <div className="row">
                    <div className="field">
                      <label>Inter-state</label>
                      <select
                        value={interState ? 'y' : 'n'}
                        onChange={(e) => {
                          setInterState(e.target.value === 'y');
                          setTaxHold(null);
                        }}
                      >
                        <option value="n">No (CGST+SGST)</option>
                        <option value="y">Yes (IGST)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>URD (no GST)</label>
                      <select
                        value={urd ? 'y' : 'n'}
                        onChange={(e) => setUrd(e.target.value === 'y')}
                      >
                        <option value="n">No</option>
                        <option value="y">Yes — unregistered dealer</option>
                      </select>
                    </div>
                    {rateUnfixOffered && (
                      <div className="field">
                        <label>Rate Unfixed</label>
                        <input
                          type="checkbox"
                          checked={rateUnfix}
                          onChange={(e) => setRateUnfix(e.target.checked)}
                        />
                      </div>
                    )}
                    <div className="field">
                      <label>Address 1</label>
                      <input value={address1} onChange={(e) => setAddress1(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Address 2</label>
                      <input value={address2} onChange={(e) => setAddress2(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Address 3</label>
                      <input value={address3} onChange={(e) => setAddress3(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>City</label>
                      <input value={city} onChange={(e) => setCity(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Mobile</label>
                      <input value={mobile} onChange={(e) => setMobile(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Cheque No</label>
                      <input value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>TCS Code</label>
                      <select
                        aria-label="TCS Code"
                        value={tcsCode}
                        onChange={(e) => {
                          const row = taxCodes.find((t) => t.code === e.target.value);
                          setTcsCode(e.target.value);
                          setTcsPct(row ? String(row.pct) : '');
                        }}
                      >
                        <option value="">(none)</option>
                        {tcsCode &&
                          !taxCodes.some((t) => isTcsCode(t.code) && t.code === tcsCode) && (
                            <option value={tcsCode}>{tcsCode}</option>
                          )}
                        {taxCodes
                          .filter((t) => isTcsCode(t.code))
                          .map((t) => (
                            <option key={t.code} value={t.code}>
                              {t.code} {t.name} ({t.pct}%)
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>TDS Code</label>
                      <select
                        aria-label="TDS Code"
                        value={tdsCode}
                        onChange={(e) => {
                          const row = taxCodes.find((t) => t.code === e.target.value);
                          setTdsCode(e.target.value);
                          setTdsPct(row ? String(row.pct) : '');
                          setTdsAmount('');
                        }}
                      >
                        <option value="">(none)</option>
                        {tdsCode &&
                          !taxCodes.some((t) => isTdsCode(t.code) && t.code === tdsCode) && (
                            <option value={tdsCode}>{tdsCode}</option>
                          )}
                        {taxCodes
                          .filter((t) => isTdsCode(t.code))
                          .map((t) => (
                            <option key={t.code} value={t.code}>
                              {t.code} {t.name} ({t.pct}%)
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Sale Bill No</label>
                      <input value={saleBillNo} onChange={(e) => setSaleBillNo(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Sale Bill Book</label>
                      <input
                        value={saleBillBook}
                        onChange={(e) => setSaleBillBook(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>Purchase A/c</label>
                      <input value={purchaseAc} onChange={(e) => setPurchaseAc(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Tax A/c</label>
                      <input value={taxAc} onChange={(e) => setTaxAc(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Round-off A/c</label>
                      <input value={roundAc} onChange={(e) => setRoundAc(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>TCS %</label>
                      <input value={tcsPct} onChange={(e) => setTcsPct(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>TDS %</label>
                      <input
                        value={tdsPct}
                        onChange={(e) => {
                          setTdsPct(e.target.value);
                          setTdsAmount(''); // worked out again when its % changes (TR_PURC.cs:15074-15080)
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>TDS Amt</label>
                      <input value={tdsAmount} onChange={(e) => setTdsAmount(e.target.value)} />
                    </div>
                  </div>
                </details>
                <div className="toolbar" style={{ marginTop: 10 }}>
                  <span className="spacer" />
                  {!settingsReady && (
                    <span className="muted" style={{ marginRight: 16 }}>
                      {settingsState.status === 'error'
                        ? 'Purchase totals unavailable because settings failed to load.'
                        : 'Loading purchase settings…'}
                    </span>
                  )}
                </div>
              </div>
              <div className="desk-right purchase-totals">
                <PurchaseTotalsPanel
                  bill={billPreview}
                  ready={settingsReady}
                  discountPct={discountPct}
                  onDiscountPctChange={setDiscountPct}
                  discountAmount={discountAmount}
                  onDiscountChange={setDiscountAmount}
                  onTaxTyped={(value) => typeTotal('tax', value)}
                  onTcsTyped={(value) => typeTotal('tcs', value)}
                  taxRatePct={taxRatePct}
                  taxField={
                    <TaxCodeField
                      rows={taxCodes}
                      code={taxCode}
                      onChange={(code, pct) => {
                        bookTax.touch(); // stays through a late tax list (B397)
                        setTaxCode(code);
                        if (pct != null) setTaxRatePct(pct);
                        // Picking a tax row computes the tax again (OldNetAmt = 0, TR_PURC.cs:15226-15299).
                        setTaxHold(null);
                      }}
                    />
                  }
                  roundOff={roundOff}
                  onRoundOffChange={setRoundOff}
                  tds={tdsOn ? { amount: tdsAmount, onChange: setTdsAmount } : null}
                />
                {/* The settlement rows (the desktop's Cheque/Card/Cash/Kasar/Os Amt, MSG2_TOTAL) go on in the
                  same list, at the right of the stones and the employee's boxes (U483). */}
                {settingsReady && (
                  <TenderPanel
                    total={totalPrev}
                    value={tender}
                    onChange={setTender}
                    title="pay the supplier now (blank = full on credit)"
                    cashRow={cashParty ? cashPaid.toFixed(2) : undefined}
                    // The Cheque row's bank and the Card row's account, each with its own groups (TR_PURC.cs:14748-14784).
                    bankPath={BANK_HELP_PATH}
                    card={{
                      value: cardAc,
                      onChange: setCardAc,
                      path: CARD_HELP_PATH,
                    }}
                    bankLocked={
                      !isTaxBook && companyFlag(settingsState.values, 'ESTMATE_BANK_LOCK', 'N')
                    }
                  />
                )}
              </div>
              {/* tEmpCode, tBankName, tCrDays, tVchDesc, then Save: after the totals, as on the desktop. */}
              <div className="row purchase-foot">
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
                  <input value={bankName} onChange={(e) => setBankName(e.target.value)} />
                </div>
                <div className="field">
                  <label>CrDys</label>
                  <input
                    aria-label="CrDys"
                    value={creditDays}
                    onChange={(e) => setCreditDays(e.target.value)}
                  />
                </div>
                {/* U314: the tags' BAR_DATA.VCH_DESC holds 100 (TR_PURC.cs:12912); a longer one stops the desktop's save. */}
                <NarrationField
                  basePath="/purchases"
                  value={vchDesc}
                  onChange={setVchDesc}
                  caption="Vch Desc"
                  maxLength={100}
                />
              </div>
            </div>
            {settingsState.status === 'error' && (
              <div className="msg err" role="alert" data-testid="purchase-settings-error">
                Purchase settings could not be loaded. Reload this page before saving.
              </div>
            )}
          </PurchaseEntryFields>
        </form>
      </PurchaseSaleLink>
      {err && <div className="msg err">{err}</div>}
      {deleteNote && (
        <div className="msg ok" data-testid="purchase-delete-done">
          {deleteNote}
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
          <div className="msg ok">Saved — Voucher #{result.vchNo}</div>
          <div className="toolbar">
            <VoucherPrintMenuButton
              label="View Purchase Bill"
              documentUrl={`/api${billPath(String(result.vchNo))}`}
              canPrint={printGate.canPrint}
              onDenied={setErr}
            />
          </div>
          {result.totals && (
            <div className="tiles">
              {Object.entries(result.totals).map(([k, v]) => (
                <div className="tile" key={k}>
                  <div className="muted">{k}</div>
                  <div className="big kpi">{Number(v).toLocaleString('en-IN')}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {printMenu && (
        <PrintMenu
          // G355: the Lite desktop Purchase never ticks Duplicate, whatever CO_SET.DUP_PRINT holds (TR_PURC.cs:13541-13551).
          duplicate={false}
          onPrint={(copies) => openDocument(`/api${billPath(printMenu)}&copies=${copies}`)}
          onExit={() => setPrintMenu('')}
        />
      )}
      <VoucherHelp
        layout="purchase"
        table="PR_DATA"
        book={coBook}
        openKey={numberKeys.listKey}
        onOpen={(vchNo) =>
          void openPurchase(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus())
        }
        onClose={() => numberRef.current?.focus()}
        onError={setErr}
      />
      <VoucherList
        table="PR_DATA"
        book={coBook}
        deleteBase={loadedView?.linkedSale ? undefined : '/purchases'}
        onLoad={(_vchNo, identity) => void openPurchase(identity.vchNo, identity.coBook)}
        printHref={(v) => `/api${billPath(v)}`}
        reloadKey={result?.vchNo}
        canPrint={printGate.canPrint}
      />
      {/* Desktop BtnImgS / BtnImgC / BtnImgD photograph the tag on the current grid row. */}
      <EntityImagePanel
        entityType="TAG"
        {...tagPhotoKey(tagRows[Math.min(tagAt, tagRows.length - 1)])}
        label="Tag image"
        cameraRequest={cameraRequest}
        testId="purchase-image"
      />
    </div>
  );
}

export default keptScreen(
  { href: '/txn/purchase', label: 'Purchase', api: '/purchases' },
  PurchaseEntryPage,
);
