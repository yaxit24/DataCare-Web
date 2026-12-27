'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { get, del, ApiError } from '../../../../lib/api';
import { useVoucherZoom } from '../../../../lib/voucherZoom';
import { useBusinessScope, useRoundingPolicy } from '../../../../components/BusinessScope';
import { companyFlag, companySetting, useCompanySettings } from '../../../../lib/companySettings';
import { BookSelect } from '../../../../components/BookSelect';
import { VoucherList } from '../../../../components/VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import {
  blankHallmarkHeader,
  blankHallmarkLine as blank,
  hallmarkBillOutstanding,
  billTotals,
  extendedLineFields,
  hallmarkHeaderFromView,
  hallmarkLineFromView,
  hallmarkSaleCommand,
  type HallmarkHeader,
  type HallmarkLine as Line,
  type LoadedHallmarkSale,
} from '@datacare/core';
import { LookupPicker } from '../../../../components/LookupPicker';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { ActionBar } from '../../../../components/ActionBar';
import { SaleTaxField, useSaleTax } from '../../../../components/SaleTaxField';
import { SalePrintChoice, useOldMetalTodayRates } from '../../../../components/SaleResidualPanel';
import { SaleApprovalImport, useSaleApprovalNo } from '../../../../components/SaleApprovalImport';
import { useLinkedOldPurchase } from '../../../../components/LinkedOldPurchaseModal';
import { useFormRights } from '../../../../lib/formRights';
import { hallmarkGridUpi, hallmarkTenderBody } from './tenderBody';
import {
  oldGoldBody,
  ogRowsFromView,
  SaleOldGoldGrid,
  type OgRow,
} from '../../../../components/SaleOldGoldGrid';
import { oldGoldRowAmount } from '../../../../lib/lineRecalc';
import { todayLocal } from '../../../../lib/localDate';
import * as residualOf from '../../../../lib/saleResidual';
import { isInterStateType } from '../../../../lib/interState';
import { HallmarkItemsGrid, lineCalc } from './HallmarkItemsGrid';
import { HallmarkSettlement } from './HallmarkSettlement';
import { HallmarkTenderGrids } from './HallmarkTenderGrids';
import { approvalHallmarkLine } from './approvalLine';
import { HallmarkTaxField, hallmarkChargeOf, hallmarkTaxPct } from './hallmarkCharge';
import { useOrderAdvanceConfirm } from '../../../../components/OrderAdvanceConfirm';

interface Totals {
  net: number;
  total: number;
  [k: string]: number;
}

const n = (v: string) => Number(v || 0);
const r2 = (x: number) => Math.round((x + 1e-9) * 100) / 100;
const message = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.body?.message || e.body?.error || e.message : fallback;
/** Request fields of a hook that left some blank: a blank one must not override the loaded voucher's. */
const defined = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/**
 * Hallmark Sale (TR_SALE_HM, D14). A hallmark sale is an SL_DATA sale written by the shared `/sales` routes, so this
 * screen reuses the Sales Invoice's pieces for what TR_SALE_HM has in common with TR_SALE: the tax by code (B113), the
 * Apr No import, the linked URD purchase on a tax-invoice book and the in-bill exchange grid elsewhere (G15), and the
 * print choice with its rights gate (G17). The totals grid and its UPI / order grids are this form's own (G16, B17).
 */
export default function HallmarkSalePage() {
  // G11: per-gram labour is on (net + ghat) unless the company sets LBR_WITH_GHT='N' (blank default Y).
  const companySettings = useCompanySettings();
  const labourWithGhat = companyFlag(companySettings, 'LBR_WITH_GHT', 'Y');
  const { lcCode, coYear } = useBusinessScope();
  const router = useRouter();
  const partyField = useRef<HTMLDivElement>(null);
  const roundingPolicy = useRoundingPolicy();
  const [coBook, setCoBook] = useState('');
  const [bookTypes, setBookTypes] = useState<Record<string, string>>({});
  const [header, setHeader] = useState<HallmarkHeader>(blankHallmarkHeader);
  const set = (patch: Partial<HallmarkHeader>) => setHeader((h) => ({ ...h, ...patch }));
  const [vchDate, setVchDate] = useState(() => todayLocal());
  const [voucherLookup, setVoucherLookup] = useState('');
  const [loadedVchNo, setLoadedVchNo] = useState('');
  // N51 (D17): the version the loaded voucher was read with; sent on update and delete.
  const [loadedVersion, setLoadedVersion] = useState('');
  // Everything GET /sales/:vchNo returned, so an edit sends back what it does not display (G45).
  const [loaded, setLoaded] = useState<LoadedHallmarkSale | undefined>(undefined);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [ogRows, setOgRows] = useState<OgRow[]>([]);
  const [residual, setResidual] = useState(residualOf.emptySaleResidual);
  const [result, setResult] = useState<{ vchNo: number; totals: Totals } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const cashRef = useRef<HTMLInputElement>(null);
  const todayRates = useOldMetalTodayRates(vchDate);
  // B113: the bill tax travels by its TAX_MAST code (TR_SALE_HM.cs:10316-10328 opens a T book with MsTaxCode).
  const tax = useSaleTax({ coBook, coYear, lcCode }, !loadedVchNo, setErr);
  const apr = useSaleApprovalNo();
  // TR_SALE_HM.cs:11837-11841: Print checks the user's print right first (the Recent-voucher Print link too).
  const printRights = useFormRights('Sales/Sales Invoice');
  // Owner decision 3B (409 order-advance-confirm) and the create's Idempotency-Key (N52): the Sales Invoice save path.
  const orderAdvance = useOrderAdvanceConfirm();
  const hmTaxOn = companyFlag(companySettings, 'SALES_WITH_HMTAX', 'N');
  // G15: a T book's Old Gold / Old Silver rows open the Gold / Silver URD purchase (TR_SALE_HM.cs:13619-13676).
  const taxInvoiceBook = bookTypes[coBook] === 'T';
  const linked = useLinkedOldPurchase(
    {
      enabled: taxInvoiceBook,
      acCode: header.acCode,
      acName: header.acName,
      vchDate,
      coBook,
      vchNo: loadedVchNo,
      interState: header.interState,
    },
    cashRef,
  );

  const calcOptions = {
    roundingPolicy,
    labourWithGhat,
    saleAmountType: String(companySetting(companySettings, 'SL_AMT_TYPE') ?? ''),
  };
  const lineNet = lines.reduce((s, l) => s + lineCalc(l, calcOptions).net, 0);
  const previewTotals = billTotals(
    {
      lineNetTotal: lineNet,
      discountAmount: n(header.discountAmount),
      taxRatePct: n(tax.pct),
      interState: header.interState,
      exactTaxable: true, // TR_SALE.cs:18967, TR_SALE_HM.cs:13829
    },
    roundingPolicy,
  );
  // Hm Amt from the lines and Hm Tax by its own code (hallmarkCharge.tsx).
  const hmAmt = hallmarkChargeOf(lines, header.hallmarkAmount);
  const hmTaxPct = hmTaxOn ? hallmarkTaxPct(tax, header.hmTaxCode) : 0;
  const hmTax = roundingPolicy.roundTaxAmount((hmAmt * hmTaxPct) / 100);
  const total = r2(previewTotals.total + hmAmt + hmTax);
  // TR_SALE_HM.cs:13935-13950: the in-bill exchange rows add into Old Gold (G) or Old Silver (S).
  const metalSum = (m: 'G' | 'S') =>
    r2(ogRows.filter((o) => o.metal === m).reduce((s, o) => s + oldGoldRowAmount(o), 0));
  // The writer takes both sources on a T book: the linked URD purchases and any stored in-bill rows (SL_PR_DETL moved
  // over from another book), so the Os shown is the BILL_OS saved (TR_SALE_HM.cs:10449-10452, :10764-10789).
  const oldGold = r2((taxInvoiceBook ? linked.amount : 0) + metalSum('G'));
  const oldSilver = metalSum('S');
  const gridUpi = hallmarkGridUpi(residual);
  // The grid's total is UPI_AMT (MSG2_TOTAL[13, 1]); once its last row goes, so does the amount it carried.
  const hadUpiRows = useRef(false);
  useEffect(() => {
    const has = residual.upiRows.length > 0;
    if (hadUpiRows.current && !has) set({ upiAmt: '' });
    hadUpiRows.current = has;
  }, [residual.upiRows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const upiFromGrid = gridUpi != null;
  const upi = gridUpi != null ? gridUpi : n(header.upiAmt);
  const order = residualOf.sumRows(residual.orders);
  const outstanding = hallmarkBillOutstanding({
    total,
    upi,
    cheque: n(header.chequeAmt),
    card: n(header.cardAmt),
    order,
    oldGold,
    oldSilver,
    scheme: n(header.schemeAmount),
    cash: n(header.cashAmt),
    cashPaid: n(header.cashPaid),
    kasar: n(header.kasarAmount),
  });

  // TR_SALE_HM.cs:13953-13964 (as TR_SALE.cs:19125-19150): on a T book the cash party 00045 with linked old metal takes
  // the desktop's own cash figure, which the server also requires; what the operator had comes back after.
  const walkInCash = linked.walkInCash({
    ...{ total, advance: order, kasar: n(header.kasarAmount), upi },
    otherTenders: n(header.cardAmt) + n(header.chequeAmt) + n(header.schemeAmount),
    digits: companyFlag(companySettings, 'ALL_ROF_REMOVE', 'N') ? 2 : 0,
  });
  const cashBefore = useRef<{ cash: string; paid: string } | null>(null);
  useEffect(() => {
    if (walkInCash) {
      cashBefore.current ??= { cash: header.cashAmt, paid: header.cashPaid };
      set({
        cashAmt: String(walkInCash.cash),
        cashPaid: walkInCash.paid ? String(walkInCash.paid) : '',
      });
    } else if (cashBefore.current) {
      set({ cashAmt: cashBefore.current.cash, cashPaid: cashBefore.current.paid });
      cashBefore.current = null;
    }
  }, [walkInCash?.cash, walkInCash?.paid]); // eslint-disable-line react-hooks/exhaustive-deps

  // G108, TR_SALE_HM.cs (CLEAR_DATA) / TR_SALE.cs:14103-14114: a new bill's Employee is 001 unless the employee is
  // mandatory (then blank); with EMP_AS_USER it is the logged-in user's employee.
  const empAsUser = companyFlag(companySettings, 'EMP_AS_USER', 'N');
  const cashParty = useRef('WALKIN');
  const [userEmp, setUserEmp] = useState<string | null>(null);
  useEffect(() => {
    get<{ employee: { empCode: string } | null; cashParty?: string | null }>('/sales/entry-helps')
      .then((r) => {
        setUserEmp(r.employee?.empCode ?? '');
        // C13: the counter party under the code this company has.
        cashParty.current = r.cashParty ?? '';
        setHeader((h) => (h.acCode === 'WALKIN' ? { ...h, acCode: cashParty.current } : h));
      })
      .catch(() => setUserEmp(''));
  }, []);
  const defaultEmpCode = empAsUser
    ? (userEmp ?? '')
    : companyFlag(companySettings, 'EMP_CODE_MANDATORY', 'N')
      ? ''
      : '001';
  const empSettled = companySettings != null && (!empAsUser || userEmp != null);
  useEffect(() => {
    if (empSettled && !loadedVchNo)
      setHeader((h) => ({ ...h, empCode: h.empCode || defaultEmpCode }));
  }, [empSettled]); // eslint-disable-line react-hooks/exhaustive-deps

  function resetForm() {
    setLoadedVchNo('');
    setLoadedVersion('');
    setLoaded(undefined);
    setVoucherLookup('');
    setResult(null);
    setErr('');
    setHeader({
      ...blankHallmarkHeader(),
      acCode: cashParty.current,
      empCode: defaultEmpCode,
    });
    setVchDate(todayLocal());
    tax.reset();
    apr.reset();
    orderAdvance.load(null);
    linked.reset();
    cashBefore.current = null;
    setOgRows([]);
    hadUpiRows.current = false;
    setResidual(residualOf.emptySaleResidual());
    setLines([blank()]);
  }

  async function loadSale(vchOverride?: string): Promise<boolean> {
    if (!coBook) {
      setErr('select the hallmark sale book first');
      return false;
    }
    const lookup = (vchOverride ?? voucherLookup).trim();
    if (!lookup) return false;
    setBusy(true);
    setErr('');
    try {
      const view = await get<any>(
        `/sales/${encodeURIComponent(lookup)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}`,
      );
      setLoadedVchNo(String(view.voucherNo));
      setLoadedVersion(String(view.version ?? ''));
      setVoucherLookup(String(view.voucherNo));
      setResult(null);
      const loadedHeader = hallmarkHeaderFromView(view);
      setHeader(loadedHeader);
      setVchDate(String(view.vchDate ?? todayLocal()));
      tax.load(view);
      apr.load(view);
      orderAdvance.load(view);
      linked.load(view);
      cashBefore.current = null;
      setOgRows(ogRowsFromView(view));
      // A load is not the operator emptying the grid.
      hadUpiRows.current = (view.upiRows ?? []).length > 0;
      setResidual(residualOf.saleResidualFromView(view));
      setLoaded({ view, header: loadedHeader });
      const loadedLines: Line[] = (view.lines ?? []).map(hallmarkLineFromView);
      setLines(loadedLines.length ? loadedLines : [blank()]);
      return true;
    } catch (e) {
      setErr(message(e, 'load failed'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  // U14: the voucher number box's F1 / Up / Down / Enter (tVchNo_KeyDown, TR_SALE_HM.cs:12330-12352).
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) => loadSale(vchNo),
    fresh: resetForm,
  });
  // The Ledger / Cash Bank report's zoom (?vchNo=&coBook=): a SALES row opens this form when the company's
  // MsSalesWithHmTax is 'Y' (RP_LEDR.cs:10674-10682).
  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: (vchNo) => loadSale(vchNo),
  });

  async function removeLoadedSale() {
    if (!loadedVchNo || !window.confirm(`Delete hallmark sale ${loadedVchNo}?`)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/sales/${encodeURIComponent(loadedVchNo)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}&expectedVersion=${encodeURIComponent(loadedVersion)}`,
      );
      resetForm();
    } catch (e) {
      setErr(message(e, 'delete failed'));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setResult(null);
    setBusy(true);
    try {
      const linkedBody = taxInvoiceBook ? linked.body() : undefined;
      const body = hallmarkSaleCommand({
        scope: { coBook, coYear, lcCode },
        header: { ...header, taxCode: tax.code, taxRatePct: tax.pct },
        // A T book takes old metal through the linked purchase only (linkedOldPurchaseSale.ts).
        oldGold: oldGoldBody(ogRows),
        extra: defined({
          ...hallmarkTenderBody(
            residual,
            loadedVchNo ? ((loaded?.view.upiRows as unknown[] | undefined) ?? []).length : 0,
          ),
          ...apr.body(),
          linkedOldPurchase: linkedBody,
          // A blank Hm Tax is no hallmark tax (TR_SALE_HM.cs:13510-13514), not the bill's rate.
          hmTaxPct: hmTaxOn && !header.hmTaxCode && !loadedVchNo ? 0 : undefined,
          hmTaxCode: hmTaxOn ? header.hmTaxCode || undefined : undefined,
        }),
        lines,
        loaded: loadedVchNo ? loaded : undefined,
      });
      const saved = await orderAdvance.saveSale<any>(loadedVchNo, loadedVersion, body);
      if (!saved) return; // No: nothing saved, back at the order amount
      const savedNo = String(saved.vchNo).padStart(5, '0');
      setLoadedVchNo(savedNo);
      setVoucherLookup(savedNo);
      setLoadedVersion(String(saved.version ?? ''));
      await linked.saved(saved, !!linkedBody);
      setResult(saved);
    } catch (e) {
      setErr(message(e, 'failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="desk-form">
      <h1>
        Hallmark Sale <span className="muted">(HUID)</span>
      </h1>
      <form onSubmit={submit}>
        <div className="panel">
          <div className="row">
            <div className="field">
              <label>Book</label>
              <BookSelect
                value={coBook}
                onChange={setCoBook}
                preferred="HM"
                onBooks={(books) =>
                  setBookTypes(
                    Object.fromEntries(books.map((b) => [b.CO_BOOK, String(b.BOOK_TYPE ?? '')])),
                  )
                }
              />
            </div>
            {/* Its own width: Load / New / Delete must not slide under the next field at 1366x768. */}
            <div className="field" style={{ flex: '0 0 auto' }}>
              <label>Voucher</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  aria-label="Hallmark sale voucher"
                  value={voucherLookup}
                  onChange={(e) => setVoucherLookup(e.target.value)}
                  onKeyDown={numberKeys.onKeyDown}
                  placeholder="00001"
                  style={{ width: 90 }}
                />
                <button type="button" className="ghost" disabled={busy} onClick={() => loadSale()}>
                  Load
                </button>
                <button type="button" className="ghost" disabled={busy} onClick={resetForm}>
                  New
                </button>
              </div>
              <VoucherNumberNote note={numberKeys.note} />
              {loadedVchNo && <span className="muted">Editing #{loadedVchNo}</span>}
            </div>
            {/* mVchDate (TR_SALE_HM.cs:3333-3340, TabIndex 1): Enter runs SetDate and moves to the party code. */}
            <div className="field">
              <DesktopDateInput
                id="hallmark-vch-date"
                label="Vch Date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                onAdvance={() => partyField.current?.querySelector('input')?.focus()}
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
            <div className="field" ref={partyField}>
              <label>Party (AC_CODE)</label>
              <LookupPicker
                entity="accounts"
                value={header.acCode}
                resolveTypedCode
                onChange={(acCode) => set({ acCode })}
                onPick={(r) =>
                  set({
                    acName: String(r.name || ''),
                    ...(r.AC_GST_TYPE !== undefined
                      ? { interState: isInterStateType(r.AC_GST_TYPE) }
                      : {}),
                  })
                }
              />
            </div>
            <SaleApprovalImport
              {...{ apr, vchDate }}
              party={{
                setAcCode: (acCode) => set({ acCode }),
                setAcName: (acName) => set({ acName }),
                setInterState: (interState) => set({ interState }),
              }}
              blank={blank}
              onLines={(imported) => setLines(imported.map(approvalHallmarkLine))}
            />
            <div className="field">
              <label>Customer Name</label>
              <input value={header.acName} onChange={(e) => set({ acName: e.target.value })} />
            </div>
            <SaleTaxField tax={tax} />
            <div className="field">
              <label>Discount ₹</label>
              <input
                value={header.discountAmount}
                onChange={(e) => set({ discountAmount: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Hm Amt</label>
              <output data-testid="hallmark-hm-amt" style={{ display: 'block', minWidth: 80 }}>
                {hmAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </output>
            </div>
            {hmTaxOn && (
              <HallmarkTaxField
                tax={tax}
                code={header.hmTaxCode}
                onChange={(hmTaxCode) => set({ hmTaxCode })}
                amount={hmTax}
              />
            )}
            <div className="field">
              <label>Inter-state</label>
              <select
                value={header.interState ? 'y' : 'n'}
                onChange={(e) => set({ interState: e.target.value === 'y' })}
              >
                <option value="n">No (CGST+SGST)</option>
                <option value="y">Yes (IGST)</option>
              </select>
            </div>
          </div>
        </div>

        <HallmarkItemsGrid
          lines={lines}
          setLines={setLines}
          calcOptions={calcOptions}
          extendedFields={extendedLineFields}
        />

        <HallmarkSettlement
          header={header}
          set={set}
          cashRef={cashRef}
          figures={{ total, order, oldGold, oldSilver, upi, upiFromGrid, outstanding }}
          loadKey={loadedVersion}
          combinedOldMetal={taxInvoiceBook}
        />
        {linked.node}
        {/* A T book takes old metal through the linked purchase only; rows already stored stay visible. */}
        {(!taxInvoiceBook || ogRows.length > 0) && (
          <SaleOldGoldGrid rows={ogRows} setRows={setOgRows} todayRates={todayRates} rowButtons />
        )}
        {orderAdvance.node}
        <div className="panel">
          <HallmarkTenderGrids value={residual} onChange={setResidual} />
        </div>
        <div className="panel">
          <div className="toolbar">
            <span className="muted" style={{ marginRight: 16 }}>
              Taxable ₹{previewTotals.taxable.toLocaleString('en-IN')} · Tax ₹
              {previewTotals.tax.toLocaleString('en-IN')}
              {hmAmt > 0
                ? ` · HM ₹${hmAmt.toLocaleString('en-IN')}+tax ₹${hmTax.toLocaleString('en-IN')}`
                : ''}{' '}
              · <b>Total ₹{total.toLocaleString('en-IN')}</b>
            </span>
            <span className="spacer" />
          </div>
          {/* G17: the PRINT_MAST file, Set, the HuId Print box and the print right (TR_SALE_HM.cs:11837-11959). */}
          {/* Keyed by the voucher: CLEAR_DATA unchecks HuId Print on New and on every load (TR_SALE_HM.cs:10228). */}
          <SalePrintChoice
            key={loadedVchNo || 'new'}
            coBook={coBook}
            coYear={coYear}
            lcCode={lcCode}
            vchNo={loadedVchNo}
          />
        </div>
        {/* U102: the shared bar, one Save (Save / Update Hallmark Sale; TR_SALE_HM.cs:4877-4936 bar). */}
        <ActionBar
          saveLabel={loadedVchNo ? 'Update Hallmark Sale' : 'Save Hallmark Sale'}
          saving={busy}
          busy={busy}
          onCancel={resetForm}
          onDelete={() => void removeLoadedSale()}
          deleteDisabled={!loadedVchNo}
          onExit={() => router.back()}
        />
      </form>

      {err && <div className="msg err">{err}</div>}
      {result && (
        <div className="panel">
          <div className="msg ok">Saved — Voucher #{result.vchNo}</div>
          <div className="tiles">
            {Object.entries(result.totals ?? {}).map(([k, v]) => (
              <div className="tile" key={k}>
                <div className="muted">{k}</div>
                <div className="big kpi">{Number(v).toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {coBook && (
        <VoucherList
          canPrint={printRights.canPrint}
          table="SL_DATA"
          book={coBook}
          deleteBase="/sales"
          printHref={(v) =>
            `/api/sales/${encodeURIComponent(v)}/print?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}&format=html&copy=O`
          }
          onLoad={(v) => {
            setVoucherLookup(v);
            void loadSale(v);
          }}
          openKey={numberKeys.listKey}
          reloadKey={result?.vchNo}
        />
      )}
    </div>
  );
}
