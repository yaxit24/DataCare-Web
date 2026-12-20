'use client';
import { useEffect, useRef, useState } from 'react';
import { del, get, getDownload, post, put, ApiError } from '../../../../lib/api';
import { usePrintGate } from '../../../../lib/formRights';
import {
  useBusinessScope,
  useRoundingPolicy,
  useEditionCode,
} from '../../../../components/BusinessScope';
import { companyFlag, useCompanySettings } from '../../../../lib/companySettings';
import { BookSelect, type ScopeBook } from '../../../../components/BookSelect';
import {
  EmployeeField,
  NarrationField,
  proposedTaxRow,
  TaxCodeField,
  useProposedEmployee,
  useTaxCodes,
} from '../../../../components/PurchaseVoucherHelps';
import { UserRequestDialog } from '../../../../components/PurchaseUserRequest';
import { userRequestOffered } from '../../../../lib/userRequestGate';
import { LookupPicker } from '../../../../components/LookupPicker';
import { TenderPanel, type Tender } from '../../../../components/TenderPanel';
import { VoucherList } from '../../../../components/VoucherList';
import { EntityImagePanel } from '../../../../components/EntityImagePanel';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import {
  ExtendedBodyCells,
  ExtendedHeaderCells,
  GridModeToggle,
} from '../../../../components/ExtendedGrid';
import {
  blank,
  cell,
  extendedLineFields,
  lineCommand,
  lineFromPurchase,
  lineFromView,
  linePreview,
  setLineCell,
  tagPickLabour,
  updateLine,
  type Line,
} from '../../../../lib/purchaseReturnForm';
import { todayLocal } from '../../../../lib/localDate';
import { billTotals, purchaseReturnRoundingPolicy } from '@datacare/core';
import { useVoucherZoom } from '../../../../lib/voucherZoom';
import { ActionBar } from '../../../../components/ActionBar';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useRouter } from 'next/navigation';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';

const n = (v: string) => Number(v || 0);
const r2 = (x: number) => Math.round((x + 1e-9) * 100) / 100;
const today = () => todayLocal();
const failure = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.body?.message || e.body?.error || e.message : fallback;

/** Books a purchase return can come from: TR_PURC and TR_PURC_HM purchase books. */
const ORIGINAL_PURCHASE_BOOKS = ['PURCHASE', 'TAG PURCHASE'];
/** B101: a new return proposes tax only on a tax-invoice book (TR_KR_ISU.cs:4563-4577, proposedTaxRow). */
/** TR_KR_ISU.cs:5371, :5388, :6910. */
const DELETE_QUESTION = 'Are You Sure To Delete This Voucher now?';
const DELETE_DONE = 'Delete Success.';
const IMPORT_QUESTION = 'All Item In This Voucher Import?';

export default function PurchaseReturnPage() {
  const router = useRouter();
  // G11: per-gram labour is on (net + ghat) unless the company sets LBR_WITH_GHT='N' (blank default Y).
  const companySettings = useCompanySettings();
  const labourWithGhat = companyFlag(companySettings, 'LBR_WITH_GHT', 'Y');
  const { coYear, lcCode } = useBusinessScope();
  const roundingPolicy = useRoundingPolicy();
  const [coBook, setCoBook] = useState('');
  // TR_KR_ISU reopens a saved voucher by number (tVchNo_KeyDown -> DISPLAY_DATA, :5709, :4612) and saves it
  // through the same handler as a new one; loadedVchNo is the voucher being edited ('' for a new one).
  const [voucherLookup, setVoucherLookup] = useState('');
  const [loadedVchNo, setLoadedVchNo] = useState('');
  const [savedVchNo, setSavedVchNo] = useState<number | undefined>();
  // N245 (D5): the version the loaded voucher was read with; an edit and a delete send it back.
  const [loadedVersion, setLoadedVersion] = useState('');
  const [vchDate, setVchDate] = useState(today);
  // Header fields the screen does not show but must send back unchanged on an edit.
  const [taxCode, setTaxCode] = useState('');
  // The original purchase this return reverses (Purc Bill, an optional help). B218: a tagged return may name none;
  // the writer then takes the tag from stock, otherwise from that voucher's own lines (resolvePurchaseReturnTags).
  const [origBook, setOrigBook] = useState('');
  const [origYear, setOrigYear] = useState(coYear);
  const [origVchNo, setOrigVchNo] = useState('');
  const [acCode, setAcCode] = useState('');
  const [acName, setAcName] = useState('');
  const [billNo, setBillNo] = useState('');
  // B247: no tax until the book is known: TR_KR_ISU fills the tax row (code 10) only on a 'T' book (TR_KR_ISU.cs:4505-4521);
  // any other book keeps it blank, so a return there totals its taxable amount.
  const [taxRatePct, setTaxRatePct] = useState('0');
  const [discountAmount, setDiscountAmount] = useState('');
  const [interState, setInterState] = useState(false);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [fullGrid, setFullGrid] = useState(false);
  // Desktop grids are keyboard-driven: arrows move between cells, Enter advances and
  // appends a row at the end, Ctrl/Cmd+D removes one (TR_SALE.cs:12250-12320).
  const handleGridKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => setLines((rows) => [...rows, blank()]),
    onRemoveRow: (row) => {
      setLines((rows) =>
        rows.length === 1 ? [blank()] : rows.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => {},
  });
  // The desktop's image buttons act on the CURRENT grid row, so the row that last held focus
  // owns the photograph. It persists after blur so clicking the panel does not clear it.
  const [imageRow, setImageRow] = useState(0);
  const [tender, setTender] = useState<Tender>({});
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');
  const [printDoc, setPrintDoc] = useState(''); // B122: the saved return's print (BtnPrint_Click)
  const printGate = usePrintGate('Purchase/Purchase Return', setErr); // TR_KR_ISU BtnPrint_Click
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
  const taxCodes = useTaxCodes('/purchase-returns');
  const taxCodesRef = useRef(taxCodes);
  taxCodesRef.current = taxCodes;
  function proposeTax(book: string) {
    const row = booksRef.current.find((b) => b.CO_BOOK === book);
    const proposed = proposedTaxRow(row?.BOOK_TYPE, book, taxCodesRef.current);
    setTaxCode(proposed.code);
    setTaxRatePct(proposed.pct);
  }
  useEffect(() => {
    if (!loadedVchNo && taxCodes.length && coBook) proposeTax(coBook);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxCodes]);
  const dateRef = useRef<HTMLInputElement>(null);
  const billNoRef = useRef<HTMLInputElement>(null);
  const supplierWrap = useRef<HTMLDivElement>(null);

  function chooseBook(code: string) {
    setCoBook(code);
    if (!loadedVchNo) proposeTax(code);
  }

  useProposedEmployee('/purchase-returns', freshKey, (code, name) => {
    if (loadedVchNo) return;
    setEmpCode(code);
    setEmpName(name);
  });

  // U14: F1 on the date of an opened voucher sends a user request (TR_KR_ISU.cs:5750-5757).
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
  }, [loadedVchNo, requestOffered]);

  const setLine = (i: number, k: Parameters<typeof setLineCell>[1], v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? setLineCell(l, k, v) : l)));
  const scopeQuery = () =>
    `coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}`;

  const returnRoundingPolicy = purchaseReturnRoundingPolicy(roundingPolicy);
  const previews = lines.map((line) => linePreview(line, roundingPolicy, labourWithGhat));
  const lineNet = previews.reduce((s, p) => s + p.net, 0);
  const previewTotals = billTotals(
    {
      lineNetTotal: lineNet,
      discountAmount: n(discountAmount),
      taxRatePct: n(taxRatePct),
      interState,
    },
    returnRoundingPolicy,
  );
  const taxable = previewTotals.taxable;
  const taxPrev = previewTotals.tax;
  const totalPrev = previewTotals.total;

  // B38: Voucher No holds the book's next number as its value, on open and after every save (CLEAR_DATA, TR_KR_ISU.cs).
  const next = useSaleNextNumber(coBook, loadedVchNo, savedVchNo, setVoucherLookup, 'PR_DATA');

  function newReturn() {
    next.reset('');
    setLoadedVchNo('');
    setLoadedVersion('');
    setVchDate(today());
    setOrigBook('');
    setOrigYear(coYear);
    setOrigVchNo('');
    setAcCode('');
    setAcName('');
    setBillNo('');
    proposeTax(coBook);
    setDiscountAmount('');
    setInterState(false);
    setLines([blank()]);
    setImageRow(0);
    setTender({});
    setResult(null);
    setPrintDoc('');
    setErr('');
    setNote('');
    setEmpCode('');
    setEmpName('');
    setVchDesc('');
    setFreshKey((k) => k + 1);
  }

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: (vchNo) => loadReturn(vchNo),
  });

  /** Hydrate every field the API returns, so an unchanged save writes the same rows. */
  async function loadReturn(requested = voucherLookup) {
    if (!coBook || !requested.trim()) {
      setErr('select the return book and enter a voucher number first');
      return;
    }
    if (next.isNext(requested.trim())) return; // Load on the book's next number is the new entry (B38)
    setErr('');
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
      setTaxCode(String(view.taxCode ?? ''));
      setOrigBook(String(view.origBook ?? ''));
      setOrigYear(String(view.origYear ?? '') || coYear);
      setOrigVchNo(String(view.origVchNo ?? ''));
      setAcCode(String(view.acCode ?? ''));
      setAcName(String(view.acName ?? ''));
      setBillNo(String(view.billNo ?? ''));
      setTaxRatePct(cell(view.taxRatePct) || '0');
      setDiscountAmount(cell(view.discountAmount));
      setInterState(!!view.interState);
      setEmpCode(String(view.empCode ?? ''));
      setEmpName('');
      setVchDesc(String(view.vchDesc ?? ''));
      setTender({
        cashAmt: cell(view.cashAmt),
        chequeAmt: cell(view.chequeAmt),
        cardAmt: cell(view.cardAmt),
        kasar: cell(view.kasar),
        bankAc: String(view.bankAc ?? ''),
      });
      const loaded: Line[] = (view.lines ?? []).map((line: Record<string, unknown>) =>
        lineFromView(line),
      );
      setLines(loaded.length ? loaded : [blank()]);
      setImageRow(0);
    } catch (e) {
      setErr(failure(e, 'load failed'));
    } finally {
      setBusy(false);
    }
  }

  async function removeLoadedReturn() {
    if (!loadedVchNo || !window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/purchase-returns/${encodeURIComponent(loadedVchNo)}?${scopeQuery()}&expectedVersion=${encodeURIComponent(loadedVersion)}`,
      );
      newReturn();
      setNote(DELETE_DONE);
    } catch (e) {
      setErr(failure(e, 'delete failed'));
    } finally {
      setBusy(false);
    }
  }

  // Import the original purchase (desktop tConsiNo_KeyDown, TR_KR_ISU.cs:6879-6987): the supplier is taken from it at
  // once (:6903-6909); only after "All Item In This Voucher Import?" is answered Yes are its lines put in the grid
  // with their tag instances (:6910-6981). The tax row is the return book's own, so it is not copied.
  async function importPurchase() {
    if (!origBook || !origVchNo.trim()) {
      setErr('select the original purchase book and voucher first');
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
      if (!window.confirm(IMPORT_QUESTION)) return;
      setBillNo(String(view.billNo ?? ''));
      const imported: Line[] = (view.lines ?? []).map((line: Record<string, unknown>) =>
        lineFromPurchase(line),
      );
      setLines(imported.length ? imported : [blank()]);
    } catch (e) {
      setErr(failure(e, 'import failed'));
    } finally {
      setBusy(false);
    }
  }

  async function printSaved(vchNo: string) {
    setPrintDoc('');
    if (!printGate.canPrint) {
      setErr('You Have No Print Rights.....');
      return;
    }
    try {
      const { blob } = await getDownload(
        `/purchase-returns/${encodeURIComponent(vchNo)}/print?${scopeQuery()}&format=html`,
      );
      setPrintDoc(await blob.text());
    } catch {
      setPrintDoc('');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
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
        taxRatePct: Number(taxRatePct),
        taxCode: taxCode || undefined,
        interState,
        discountAmount: discountAmount ? Number(discountAmount) : undefined,
        // A loaded line is sent back as loaded; a new line only with the cells the operator filled.
        lines: lines.filter((l) => l.loaded || (l.itCode && (l.netWt || l.rate))).map(lineCommand),
        cashAmt: n(String(tender.cashAmt ?? '')),
        chequeAmt: n(String(tender.chequeAmt ?? '')),
        cardAmt: n(String(tender.cardAmt ?? '')),
        upiAmt: n(String(tender.upiAmt ?? '')),
        kasar: n(String(tender.kasar ?? '')),
        cashAc: tender.cashAc || undefined,
        bankAc: tender.bankAc || undefined,
        kasarAc: tender.kasarAc || undefined,
        empCode: empCode.trim() || undefined,
        vchDesc: vchDesc.trim() || undefined,
        expectedVersion: loadedVchNo ? loadedVersion : undefined,
      };
      const saved = loadedVchNo
        ? await put<any>(`/purchase-returns/${encodeURIComponent(loadedVchNo)}`, body)
        : await post<any>('/purchase-returns', body);
      // B122, TR_KR_ISU.cs:5308-5309: after the save CLEAR_DATA, then BtnPrint_Click: the form starts the next
      // voucher and the saved return's print shows in the page.
      newReturn();
      next.clear(Number(saved.vchNo));
      setSavedVchNo(Number(saved.vchNo));
      setResult(saved);
      void printSaved(String(saved.vchNo).padStart(5, '0'));
    } catch (e) {
      setErr(failure(e, 'failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="desk-form">
      <h1>Purchase Return</h1>
      <form onSubmit={submit}>
        <div className="panel">
          <div className="row">
            <div className="field">
              <label>Book</label>
              <BookSelect
                value={coBook}
                onChange={chooseBook}
                onBooks={(rows) => {
                  booksRef.current = rows;
                }}
                mainBooks={['PURC RETURN']}
                preferred="PRT"
              />
            </div>
            <div className="field">
              <label>Voucher No</label>
              <input
                aria-label="Voucher No"
                value={voucherLookup}
                onChange={(e) => next.type(e.target.value)}
                onKeyDown={(e) => {
                  // tVchNo_KeyDown: Enter runs DISPLAY_DATA (a saved number loads), then {TAB} to the date (TR_KR_ISU.cs:5709-5733).
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  void loadReturn().then(() => dateRef.current?.focus());
                }}
              />
            </div>
            <button
              type="button"
              className="ghost"
              tabIndex={-1}
              disabled={busy}
              onClick={() => loadReturn()}
            >
              Load
            </button>
            {loadedVchNo && (
              <span className="msg ok" data-testid="purchase-return-loaded">
                Loaded #{loadedVchNo}
              </span>
            )}
            <div className="field">
              <label htmlFor="purchase-return-vch-date">Date</label>
              <DesktopDateInput
                bare
                id="purchase-return-vch-date"
                label="Voucher date"
                value={vchDate}
                coYear={coYear}
                inputRef={dateRef}
                onChange={setVchDate}
                // mVchDate_KeyDown: SetDate then {TAB} to Ref No (tBillNo, TabIndex 2; TR_KR_ISU.cs:5743-5762).
                onAdvance={() => billNoRef.current?.focus()}
              />
            </div>
            <div className="field">
              <label>Year</label>
              <input value={coYear} readOnly tabIndex={-1} />
            </div>
            <div className="field">
              <label>Bill No</label>
              <input
                ref={billNoRef}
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
              <label>Supplier (AC_CODE)</label>
              {/* tAcCode_KeyDown (TR_KR_ISU.cs:5863-5990): a code AC_MAST does not have, blank included, opens the party help (B141). */}
              <LookupPicker
                entity="accounts"
                ariaLabel="Supplier account"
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
                  if (r.AC_GST_TYPE) setInterState(String(r.AC_GST_TYPE) !== 'L');
                }}
              />
            </div>
            <div className="field">
              <label>Supplier Name</label>
              <input
                id="purchase-return-supplier-name"
                value={acName}
                onChange={(e) => setAcName(e.target.value)}
              />
            </div>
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
                onChange={setOrigBook}
                mainBooks={ORIGINAL_PURCHASE_BOOKS}
                required={false}
              />
            </div>
            <div className="field">
              <label>Orig Voucher</label>
              <input
                aria-label="Original purchase voucher"
                value={origVchNo}
                onChange={(e) => setOrigVchNo(e.target.value)}
                placeholder="00001"
                style={{ width: 90 }}
              />
            </div>
            {/* U105: the Import button sits beside the field, not inside its box, so the next field cannot paint
                over it at 1366x768 (TR_KR_ISU.cs:4479-4484 keeps tConsiNo and btnConsiNo apart). */}
            <button type="button" className="ghost" disabled={busy} onClick={importPurchase}>
              Import
            </button>
            <TaxCodeField
              rows={taxCodes}
              code={taxCode}
              onChange={(code, pct) => {
                setTaxCode(code);
                if (pct != null) setTaxRatePct(pct);
              }}
            />
            <div className="field">
              <label>Tax %</label>
              <input aria-label="Tax %" value={taxRatePct} readOnly />
            </div>
            <div className="field">
              <label>Discount ₹</label>
              <input value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} />
            </div>
            <div className="field">
              <label>Inter-state</label>
              <select
                value={interState ? 'y' : 'n'}
                onChange={(e) => setInterState(e.target.value === 'y')}
              >
                <option value="n">No (CGST+SGST)</option>
                <option value="y">Yes (IGST)</option>
              </select>
            </div>
            <EmployeeField
              empCode={empCode}
              empName={empName}
              onChange={(code, name) => {
                setEmpCode(code);
                setEmpName(name);
              }}
            />
            <NarrationField basePath="/purchase-returns" value={vchDesc} onChange={setVchDesc} />
          </div>
        </div>

        <div className="panel">
          <h2>Returned Items</h2>
          <GridModeToggle
            labels={{ full: 'All columns', compact: 'Main columns' }}
            full={fullGrid}
            setFull={setFullGrid}
            extendedCount={extendedLineFields.length}
            testId="purchase-return-grid-mode"
          />
          {/* U02: the item grid (TR_KR_ISU MSG) scrolls in its own box. */}
          <div className="desk-items">
            <table className="grid" onKeyDown={handleGridKey}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Tag</th>
                  <th className="num">Pcs</th>
                  <th className="num">Gross</th>
                  <th className="num">Net Wt</th>
                  <th className="num">Touch%</th>
                  <th className="num">Rate</th>
                  <th className="num">Making/g</th>
                  <th className="num">Fine</th>
                  <th className="num">Amount</th>
                  <ExtendedHeaderCells full={fullGrid} fields={extendedLineFields} />
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const c = previews[i] ?? linePreview(l, roundingPolicy, labourWithGhat);
                  return (
                    <tr key={i} onFocus={() => setImageRow(i)}>
                      <td>
                        <LookupPicker
                          entity="items"
                          value={l.itCode}
                          onChange={(v) => setLine(i, 'itCode', v)}
                          style={{ width: 80 }}
                        />
                      </td>
                      <td>
                        <LookupPicker
                          // B218: the tag help lists tags in stock (TR_KR_ISU.cs:3318-3330); no original purchase needed.
                          entity="available-tags"
                          ariaLabel={`TagNo line ${i + 1}`}
                          value={l.tagNo}
                          // A typed tag is a different instance: updateLine drops the old serial.
                          onChange={(v) => setLine(i, 'tagNo', v)}
                          style={{ width: 110 }}
                          onPick={(r) =>
                            setLines((ls) =>
                              ls.map((x, j) =>
                                j === i
                                  ? updateLine(x, {
                                      tagNo: String(r.code),
                                      vchSrno: Number(r.VCH_SRNO ?? 0) || undefined,
                                      itCode: String(r.IT_CODE || x.itCode),
                                      // B218 (review M1): a PURC RETURN tag pick fills the row from the tag's
                                      // karigar columns (TR_KR_ISU.cs:3398-3431): Pcs, Gr Wt, Design, Counter, Bag Wt,
                                      // Oth Wt KR_OTH_WT, Net KR_NET_WT, Touch KR_TOUCH, West KR_WEST_PRC, Fine KR_FINE,
                                      // Oth Amt KR_OTH_AMT, L Type LBR_TYPE, L Rate KR_LBR_RATE, L Amt KR_LBR_AMT. The rate
                                      // is not filled (column 24 is left to the operator). B232: a Purchase tag-grid tag
                                      // (KR_LBR_RATE 0) gives its LBR_RATE / LBR_AMT, as the Lite desktop shows.
                                      pcs: String(r.ITM_PCS ?? x.pcs),
                                      grossWt: String(r.ITM_GWT ?? x.grossWt),
                                      designNo: String(r.DESIGN_NO ?? ''),
                                      tblCode: String(r.TBL_CODE ?? ''),
                                      bagWt: cell(r.BAG_WT),
                                      lessWt: cell(r.KR_OTH_WT),
                                      netWt: String(r.KR_NET_WT ?? ''),
                                      touch: String(r.KR_TOUCH ?? ''),
                                      westPct: cell(r.KR_WEST_PRC),
                                      fineWt: String(r.KR_FINE ?? ''),
                                      otherAmount: cell(r.KR_OTH_AMT),
                                      lType: String(r.LBR_TYPE ?? '').trim(),
                                      ...tagPickLabour(r),
                                    })
                                  : x,
                              ),
                            )
                          }
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 44, textAlign: 'right' }}
                          value={l.pcs}
                          onChange={(e) => setLine(i, 'pcs', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 64, textAlign: 'right' }}
                          value={l.grossWt}
                          onChange={(e) => setLine(i, 'grossWt', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 64, textAlign: 'right' }}
                          value={l.netWt}
                          onChange={(e) => setLine(i, 'netWt', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 56, textAlign: 'right' }}
                          value={l.touch}
                          onChange={(e) => setLine(i, 'touch', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 72, textAlign: 'right' }}
                          value={l.rate}
                          onChange={(e) => setLine(i, 'rate', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 64, textAlign: 'right' }}
                          value={l.making}
                          onChange={(e) => setLine(i, 'making', e.target.value)}
                        />
                      </td>
                      <td className="num">{c.fine.toLocaleString('en-IN')}</td>
                      <td className="num">{c.net.toLocaleString('en-IN')}</td>
                      <ExtendedBodyCells
                        full={fullGrid}
                        fields={extendedLineFields}
                        line={l}
                        row={i}
                        baseColumns={9}
                        setValue={(row, key, value) => setLine(row, key, value)}
                      />
                      <td>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ActionBar
            lead={
              <>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setLines((ls) => [...ls, blank()])}
                >
                  + Add line
                </button>
                <span className="muted" style={{ marginRight: 16 }}>
                  Taxable ₹{taxable.toLocaleString('en-IN')} · Tax ₹
                  {taxPrev.toLocaleString('en-IN')} ·{' '}
                  <b>Total ₹{totalPrev.toLocaleString('en-IN')}</b>
                </span>
              </>
            }
            busy={busy}
            saving={busy}
            saveLabel={loadedVchNo ? `Update #${loadedVchNo}` : 'Save'}
            onPrint={loadedVchNo ? () => void printSaved(loadedVchNo) : undefined}
            onCancel={newReturn}
            onDelete={loadedVchNo ? removeLoadedReturn : undefined}
            onExit={() => router.back()}
          />
        </div>
        <TenderPanel
          total={totalPrev}
          value={tender}
          onChange={setTender}
          title="refund received from supplier now (blank = credit their account)"
        />
      </form>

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
        <div className="panel">
          <iframe
            title="Purchase Return print"
            data-testid="purchase-return-saved-print"
            srcDoc={printDoc}
            style={{ width: '100%', height: 360, border: '1px solid #ccc' }}
          />
        </div>
      )}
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
        entityType="TAG"
        entityKey={lines[imageRow]?.tagNo ?? ''}
        instance={imageRow + 1}
        label="Tag image"
        testId="purchase-return-image"
      />
    </div>
  );
}
