'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { blank, extendedHeaderFields, saleLinesToSave, type Line } from './saleLine';
import { useSaleNoRate } from './useSaleNoRate';
import { useSaleDiscountPct } from '../../../../lib/useSaleDiscountPct';
import { useSalePrint } from './useSalePrint';
import { SaleBalances } from './SaleBalances';
import { SaleItemFacts } from './SaleItemFacts';
import { focusSaleTotals, SaleSettlementPanel } from './SaleSettlementPanel';
import { SaleVoucherNo } from './SaleVoucherNo';
import { useSaleEscape } from './useSaleEscape';
import { useSalePan } from './useSalePan';
import { useSaleRowHelps } from './useSaleRowHelps';
import { useWalkInCashSwap } from './useWalkInCashSwap';
import { saleTotalsHandlers } from './saleTotalsHandlers';
import { useRouter } from 'next/navigation';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useFormRights } from '../../../../lib/formRights';
import {
  NO_DELETE_FACTS,
  confirmVoucherDelete,
  deleteFactsOf,
} from '../../../../lib/voucherRefusal';
import { useBusinessScope, useRoundingPolicy } from '../../../../components/BusinessScope';
import { keptScreen } from '../../../../components/KeptScreens';
import { BookSelect } from '../../../../components/BookSelect';
import { SavedOverForm } from '../../../../components/SavedOverForm';
import { PartyPicker } from '../../../../components/LookupPicker';
import { SALE_PARTY_PATH, saleItemPath, saleTagPath } from '../../../../lib/lookupHelp';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { RateTicker } from '../../../../components/RateTicker';
import { VoucherChrome } from '../../../../components/VoucherChrome';
import { VoucherList, type VoucherIdentity } from '../../../../components/VoucherList';
import { VoucherDayTime } from '../../../../components/VoucherDayTime';
import { useVoucherNumberKeys } from '../../../../components/VoucherNumberKeys';
import { desktopGlobalFormKeyActions, FormKeyHints } from '../../../../components/FormKeys';
import {
  companyFlag,
  companySetting,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../../../../lib/companySettings';
import { CompanySettingsAlert } from '../../../../components/CompanySettingsAlert';
import {
  editSaleGridRow,
  recalcSaleGridRow,
  saleGridRowLabour,
  saleRowBasis,
} from '../../../../lib/lineRecalc';
import { withLessFromNet, withTypedItemAmount } from '../../../../lib/saleLineEdit';
import { saleWeightLockOn } from '../../../../lib/saleWeightLock';
import { useSessionAdmin } from '../../../../lib/sessionAdmin';
import type { SaleTagScanCells } from '../../../../lib/saleTagScan';
import {
  blankMrpPricedCells,
  saleKeptMrpTotals,
  type SaleRowSetup,
  saleRowWalk,
  saleRowsWithTag,
  saleTagOpensRow,
} from '../../../../lib/saleLiteMrp';
import { useNumberAfterSave } from '../../../../lib/useNumberAfterSave';
import { useKnownBook } from '../../../../lib/useKnownBook';
import { isMissingVoucher, useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import {
  derivedNetWt,
  SALE_GRID_COLUMNS,
  SALE_GRID_COLUMN,
  SaleItemsGrid,
} from '../../../../components/SaleItemsGrid';
import { billTotals, lineNet as lineNetAmount, walkInCashFigures, vbVal } from '@datacare/core';
import {
  oldGoldBody,
  oldGoldValue,
  ogRowsFromView,
  openOldGoldGrid,
  SaleOldGoldGrid,
  type OgRow,
} from '../../../../components/SaleOldGoldGrid';
import { useLinkedOldPurchase } from '../../../../components/LinkedOldPurchaseModal';
import { r2, saleBillTotal } from '../../../../lib/saleBillTotal';
import { SaleApprovalImport, useSaleApprovalNo } from '../../../../components/SaleApprovalImport';
import { todayLocal } from '../../../../lib/localDate';
import { openDocument } from '../../../../lib/openDocument';
import {
  SalePrintChoice,
  SaleResidualPanel,
  useOldMetalTodayRates,
} from '../../../../components/SaleResidualPanel';
import * as wp26 from '../../../../lib/saleResidual';
import { useOrderAdvanceConfirm } from '../../../../components/OrderAdvanceConfirm';
import {
  heldSaleTax,
  heldTaxOfView,
  heldTcsOfView,
  saleTcsKey,
  saleTaxKey,
  type HeldSaleTax,
} from '../../../../lib/saleHeldTax';
import { useSaleTax } from '../../../../components/SaleTaxField';
import {
  focusSaleGridCell,
  SaleItemRowExtras,
  useSaleItemRow,
} from '../../../../components/SaleItemRowExtras';
import { useSaleWalkInAddress } from '../../../../components/SaleNewAddress';
import { useSaleNameHelp } from '../../../../components/SaleNameHelp';
import {
  karigarNetAfterGross,
  saleStonesForSave,
  type SaleStone,
} from '../../../../lib/saleStones';
import {
  estimateBankLocked,
  saleCashParty,
  saleFreeNameAccount,
  saleDuplicateTag,
} from '../../../../lib/saleEntryRules';
import { saleRefusalBox } from '../../../../lib/saleRefusalFocus';
import { EMPLOYEE_ROW } from '../../../../lib/saleTotalsWalk';
import {
  commitSaleLineTotals,
  holdStoredLabour,
  holdTypedLabour,
  LABOUR_REPRICE_KEYS,
  saleLineTotalsBody,
  saleLineTotalsView,
  settleSaleLineTotals,
  type SaleLineTotalsRow,
  type TotalsCell,
} from '../../../../lib/saleLineTotals';
import { isInterStateType } from '../../../../lib/interState';

/** BOOK_DATA.MAIN_BOOK values the retail sale writer accepts (sales.ts, workflowPolicy.SALES). */
const SALE_MAIN_BOOKS = ['SALES'];

/** Voucher margin, returned only when the company shows bill profit. */
type SaleProfit = { total: number; lines: { basis: string; cost: number; profit: number }[] };

interface Totals {
  net: number;
  discount: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
}
const n = (v: string) => vbVal(v); // Val(cell.Text): letters or a lone "-" are 0 (B338)
/** A box this form shows (`shown`), or that a saved bill has a figure in. */
const storedOnly = (
  label: string,
  value: string,
  setter: (value: string) => void,
  shown: boolean,
): Array<[string, string, (value: string) => void, number]> =>
  shown || n(value) ? [[label, value, setter, 12]] : [];
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));

/** Another tag is another piece: the old one's serial goes, and the order line it was picked from (F1). */
const noTagLinks = (line: Line): Partial<Line> => ({
  vchSrno: undefined,
  ...(line.ordSrno ? { ordNo: '', ordYrcd: '', ordDbcd: '', ordSrno: undefined } : {}),
});

function SalesEntryPage() {
  const { del } = useScreenApi();
  const { lcCode, coYear } = useBusinessScope();
  const roundingPolicy = useRoundingPolicy();
  // Desktop posting-account overrides and hallmark/rate-unfix flags the API accepts.
  const [headerExtra, setHeaderExtra] = useState<Record<string, string>>({});
  const router = useRouter();
  const formKeys = desktopGlobalFormKeyActions((href) => router.push(href));
  const [coBook, setCoBook] = useState('');
  const knownBook = useKnownBook(coBook);
  const [bookTypes, setBookTypes] = useState<Record<string, string>>({}); // BOOK_DATA.BOOK_TYPE by book
  const [itemTypes, setItemTypes] = useState<Record<string, string>>({}); // BOOK_DATA.ITM_TYPE by book
  const [vchDate, setVchDate] = useState(() => todayLocal());
  const [refNo, setRefNo] = useState('');
  const [acCode, setAcCode] = useState('WALKIN');
  const [acName, setAcName] = useState('');
  const [discountAmount, setDiscountAmount] = useState('');
  const [interState, setInterState] = useState(false);
  const [cashAmt, setCashAmt] = useState('');
  const [cardAmt, setCardAmt] = useState('');
  const [upiAmt, setUpiAmt] = useState('');
  const [chequeAmt, setChequeAmt] = useState('');
  const [hmCharge, setHmCharge] = useState('');
  const [tcsPct, setTcsPct] = useState('');
  const [kasar, setKasar] = useState('');
  const [ordNo, setOrdNo] = useState('');
  const [ordAmt, setOrdAmt] = useState('');
  const [ordBook, setOrdBook] = useState(''); // G105: the picked order's book (TR_SALE.cs:7339-7343)
  const [crDays, setCrDays] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [discountPct, setDiscountPct] = useState('');
  const [tcsCode, setTcsCode] = useState('');
  const [tdsCode, setTdsCode] = useState('');
  const [tdsPct, setTdsPct] = useState('');
  const [roundOff, setRoundOff] = useState(''); // ROF_AMT, the typed row 4 (TR_SALE.cs:15051)
  const [cardAc, setCardAc] = useState('');
  const [bankAc, setBankAc] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [cardCommissionAmount, setCardCommissionAmount] = useState('');
  const [cashPaid, setCashPaid] = useState('');
  const [currentAdjustmentAmount, setCurrentAdjustmentAmount] = useState('');
  const [schemeAc, setSchemeAc] = useState('');
  const [schemeAmount, setSchemeAmount] = useState('');
  const [pointValue, setPointValue] = useState('');
  const [address1, setAddress1] = useState('');
  const [address2, setAddress2] = useState('');
  const [address3, setAddress3] = useState('');
  const [city, setCity] = useState('');
  const [mobile, setMobile] = useState('');
  const apr = useSaleApprovalNo(); // Apr No (TR_SALE.cs:14377-14379, :15310-15313)
  const [description, setDescription] = useState('');
  const [ornamentIssued, setOrnamentIssued] = useState(true);
  // Old-gold / old-silver EXCHANGE grid (metal taken in against the sale) — backend createSale.oldGold[]
  const [ogRows, setOgRows] = useState<OgRow[]>([]);
  const [residual, setResidual] = useState(wp26.emptySaleResidual);
  const todayRates = useOldMetalTodayRates(vchDate);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const linesNow = useRef(lines);
  linesNow.current = lines;
  /** Counts the bills this form has held: a cleared form and an opened bill are each another one. */
  const entryNo = useRef(0);
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companySettings = settingsState.values;
  // B386: SL_NWT_LOCK (blank 'N', MS_OPNCOMP.cs:1051-1053) locks a tagged row's weights for a non-administrator.
  const weightLock = saleWeightLockOn(
    companyFlag(companySettings, 'SL_NWT_LOCK', 'N'),
    useSessionAdmin(),
  );
  // G205: ESTMATE_BANK_LOCK (MS_OPNCOMP.cs:953, :1028-1030, blank = 'N').
  const bankLocked = estimateBankLocked(
    companyFlag(companySettings, 'ESTMATE_BANK_LOCK', 'N'),
    bookTypes[coBook],
  );

  // G108, TR_SALE.cs:14103-14114: a new bill's Employee is 001 unless the employee is mandatory (then blank); with
  // EMP_AS_USER it is the logged-in user's employee (EMP_MAST.USER_NAME, MS_OPNCOMP.cs:1438-1446), blank without one.
  const empAsUser = companyFlag(companySettings, 'EMP_AS_USER', 'N');
  const [userEmp, setUserEmp] = useState<string | null>(null);
  // B157, B265: COL_MAST 'SALES', APP_EDITION, SL_ROW_CHANGE
  const cashParty = useRef('WALKIN');
  const creditParty = useRef('WALKIN');
  const [rowWalk, setRowWalk] = useState(saleRowWalk({}));
  useEffect(() => {
    get<{ employee: { empCode: string } | null; cashParty?: string | null } & SaleRowSetup>(
      '/sales/entry-helps',
    )
      .then((r) => {
        setUserEmp(r.employee?.empCode ?? '');
        setRowWalk(saleRowWalk(r));
        // C13: the counter party a new bill opens with, under the code this company has.
        cashParty.current = r.cashParty ?? '';
        setAcCode((code) => (code === 'WALKIN' ? cashParty.current : code));
        if (creditParty.current === 'WALKIN') creditParty.current = cashParty.current;
      })
      .catch(() => setUserEmp(''));
  }, []);
  const lite = rowWalk.edition === 'L';
  const defaultEmpCode = empAsUser
    ? (userEmp ?? '')
    : companyFlag(companySettings, 'EMP_CODE_MANDATORY', 'N')
      ? ''
      : '001';
  // SAL-032, TR_SALE.cs:9091-9093: every new row opens with the user's employee under EMP_AS_USER.
  const newLine = (): Line => ({ ...blank(), employeeCode: empAsUser ? (userEmp ?? '') : '' });
  const settingsLoaded = companySettings != null && (!empAsUser || userEmp != null);
  useEffect(() => {
    if (settingsLoaded && !loadedVchNo) setEmpCode((code) => code || defaultEmpCode);
    if (settingsLoaded && !loadedVchNo && empAsUser)
      setLines((ls) => ls.map((l) => (l.employeeCode ? l : { ...l, employeeCode: userEmp ?? '' })));
    // Once, when the settings arrive; later bills take it in newSale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsLoaded]);
  // `billProfit` is present only when CO_SET_NEW.BILL_PROFIT is on, so its absence means "the shop does not
  // show margins" rather than "the margin is zero".
  const [result, setResult] = useState<{
    vchNo: number;
    totals: Totals;
    billProfit?: { total: number; lines: { basis: string; cost: number; profit: number }[] };
  } | null>(null);
  const [voucherLookup, setVoucherLookup] = useState('');
  const [loadedVchNo, setLoadedVchNo] = useState('');
  const [vchTime, setVchTime] = useState(''); // SAL-421, the stored VCH_TIME
  const [hiddenNo, setHiddenNo] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [loadedVersion, setLoadedVersion] = useState(''); // N51 (D17): sent on update and delete
  const [err, setErr] = useState('');
  // B100: the bill tax travels by its code; a new bill opens with the book's default and a list that cannot be read
  // says why in the page's message (components/SaleTaxField).
  const tax = useSaleTax({ coBook, coYear, lcCode }, !loadedVchNo, setErr);
  const taxRatePct = tax.pct;
  const [typedTax, setTypedTax] = useState<HeldSaleTax | null>(null);
  const [typedTcs, setTypedTcs] = useState<HeldSaleTax | null>(null);
  const orderAdvance = useOrderAdvanceConfirm(); // owner decision 3B
  const noRate = useSaleNoRate(); // G505: a gold or silver row whose group has no rate that day
  const { canDelete, known: rightsKnown } = useFormRights('Sales/Sales Invoice');
  // B393: the loaded bill's Lock Date and own USER_DELETE (the read returns them, as the delete route honours them).
  const [loadedFacts, setLoadedFacts] = useState<ReturnType<typeof deleteFactsOf>>(NO_DELETE_FACTS);
  // Ctrl+D (TR_SALE.cs:11827-11870): any row of an old bill needs the delete right; its row goes when the bill is saved.
  function removeRow(row: number): boolean {
    if (loadedVchNo && !canDelete) {
      window.alert('You Have No Rights.....');
      return false;
    }
    if (!window.confirm('This Row Record will Removed permantley ?')) return false;
    setLines((ls) => (ls.length === 1 ? [newLine()] : ls.filter((_, j) => j !== row)));
    setErr('Please Save This Voucher Then Effect....'); // also on a new bill (:11881)
    return true;
  }
  const [busy, setBusy] = useState(false);
  // B122: Print and the saved bill's print (BtnPrint_Click), useSalePrint.tsx.
  const billPrint = useSalePrint({ coBook, coYear, lcCode, loadedVchNo }, setErr);
  const { printGate } = billPrint;
  const cashRef = useRef<HTMLInputElement>(null);
  const partyFieldRef = useRef<HTMLDivElement>(null);
  const voucherNoRef = useRef<HTMLInputElement>(null);
  const backToNumber = useNumberAfterSave(voucherNoRef, busy || !!billPrint.menu);
  const customerNameRef = useRef<HTMLInputElement>(null);
  const handleItemGridKey = useGridKeyboard({
    rowCount: lines.length,
    columnCount: SALE_GRID_COLUMNS,
    onAppendRow: () => setLines((current) => [...current, newLine()]),
    onRemoveRow: (row) => removeRow(row),
    onEscape: () => focusSaleTotals(), // SAL-655, TR_SALE.cs:16215-16225
  });

  // Lbr% re-derives Making/g only when it changes (TR_SALE.cs:10999-11021).
  const editLine = (l: Line, k: keyof Line, v: string): Line => {
    let next = wp26.keepFine(editSaleGridRow(l, k, v, roundingPolicy), k);
    if (k === 'tagNo' && v !== l.tagNo) next = { ...next, ...noTagLinks(l) };
    if ((k === 'tagNo' || k === 'itCode') && v !== l[k]) next = { ...next, storedRow: undefined };
    // B434: another item brings its own product, or none (TR_SALE.cs:12697); the save takes it from the item.
    if (k === 'itCode' && v !== l.itCode) next = { ...next, prCode: '' };
    if (k === 'lbrType') next = { ...next, lbrTypeFromCompany: false }; // the operator's own column 25
    // U209: a labour-cell or weight edit, or a re-derived rate, prices LbrAmt from the rate again (TR_SALE.cs:10448,
    // :11135); a held amount from the Tot Amt / Tax% step is dropped (lib/saleLineTotals.ts).
    if (next.lbrHeld && (LABOUR_REPRICE_KEYS.has(String(k)) || next.making !== l.making))
      next = { ...next, lbrHeld: false, lbrAmt: '' };
    if (k === 'lbrAmt') next = holdTypedLabour(next, calc(next).preview, totalsContext(next));
    if (k === 'metalAmount')
      next = withTypedItemAmount(
        next,
        calc(next).preview,
        totalsContext(next).saleAmountType,
        roundingPolicy,
      );
    if (k === 'netWt') next = withLessFromNet(next);
    // U209, TR_SALE.cs:10440, :10482: a Gross or Ls Wt edit sets Net Wt = Gross - Ls Wt.
    const net = derivedNetWt(next, String(k));
    if (net !== undefined && net !== next.netWt)
      next = wp26.keepFine(editSaleGridRow(next, 'netWt', net, roundingPolicy), 'netWt');
    return blankMrpPricedCells(karigarNetAfterGross(next, l, k), rowWalk.hidden);
  };
  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? editLine(l, k, v) : l)));

  // U209: the Print Name box and the stone grid of the row the cursor is on (components/SaleItemRowExtras).
  const row = useSaleItemRow(lines, setLines, editLine, {
    ...{ vchDate, onError: setErr, lbrPctShown: !rowWalk.hidden.has('LBR%') },
  });
  // U240: the "Creat New Addres ?" question and the address panel (PanelAdd, TR_SALE.cs:5263-5279).
  const walkIn = useSaleWalkInAddress(
    { address1, address2, address3, city, mobile },
    {
      address1: setAddress1,
      address2: setAddress2,
      address3: setAddress3,
      city: setCity,
      mobile: setMobile,
    },
    () => window.requestAnimationFrame(() => focusSaleGridCell(0, SALE_GRID_COLUMN.tagNo)),
  );

  // U135: the Party Name box's F1 address help and mobile search (TR_SALE.cs:19484-19580).
  const nameHelp = useSaleNameHelp(
    acCode,
    { name: setAcName, address1: setAddress1, city: setCity, mobile: setMobile },
    () => customerNameRef.current?.focus(),
  );

  // B35/B36: a picked tag fills its row from GET /sales/tag-scan (TR_SALE.cs:12487-12640), priced from the day's rate.
  // U498: an answer that comes after the bill was cleared or another one opened, or after the row got another tag, is dropped.
  async function scanTag(
    i: number,
    picked: Record<string, unknown>,
    fromCell = false,
  ): Promise<boolean> {
    const tagNo = String(picked.code ?? picked.TAG_NO ?? '');
    const asked = entryNo.current;
    // U238, TR_SALE.cs:12431-12440: a tag already on another row of the bill is refused at once; the typed tag stays in
    // the cell and the row is not filled.
    if (saleDuplicateTag(lines, i, tagNo)) {
      window.alert('Duplicate Tag No');
      return false;
    }
    const serial =
      picked.VCH_SRNO == null ? '' : `&vchSrno=${encodeURIComponent(String(picked.VCH_SRNO))}`;
    try {
      const scan = await get<SaleTagScanCells>(
        `/sales/tag-scan?tagNo=${encodeURIComponent(tagNo)}${serial}&vchDate=${encodeURIComponent(vchDate)}`,
      );
      if (asked !== entryNo.current) return false;
      const holds = (linesNow.current[i]?.tagNo ?? '').trim().toUpperCase();
      if (fromCell && holds !== tagNo.trim().toUpperCase()) return false;
      // B265: under SL_ROW_CHANGE 'Y' a tag on the last row opens a new row, cursor in its TagNo (TR_SALE.cs:12716-12733).
      const opensRow = saleTagOpensRow(lines, i, rowWalk.rowChange);
      const walk = { ...rowWalk, opensRow, blank: newLine, policy: roundingPolicy };
      flushSync(() => setLines((ls) => saleRowsWithTag(ls, i, scan, walk)));
      const at = document.activeElement;
      const leftRow = at?.closest('[data-grid-row]')?.getAttribute('data-grid-row');
      if (opensRow && (!leftRow || leftRow === String(i)))
        focusSaleGridCell(i + 1, SALE_GRID_COLUMN.tagNo);
      return scan.found;
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      return false;
    }
  }
  // SAL-060, SAL-082, SAL-102: N and F1 in TagNo, F1 in Rate.
  const rowHelps = useSaleRowHelps({
    ...{ acCode, itType: itemTypes[coBook] ?? '', lines, scan: scanTag, setLine, onError: setErr },
    patchLine: (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))),
  });

  // B14 (TR_SALE.cs:13113-13130): leaving Lbr% below the item's weight band minimum shows the desktop's warning.
  async function warnMinLabour(l: Line) {
    if (!l.itCode) return;
    const q = `itCode=${encodeURIComponent(l.itCode)}&grossWt=${n(l.grossWt)}&labourPct=${n(l.lbrPct)}`;
    const answer = await get<{ message: string | null }>(`/sales/min-labour?${q}`).catch(
      () => null,
    );
    if (answer?.message) window.alert(answer.message);
  }

  // P5: the live line preview delegates to the shared recalculation kernel (lib/lineRecalc.ts), so the figures on
  // screen are the ones the server posts (fine 3dp with wastage, ghat in the labour base, the money kernel).
  const companyLabourType = String(companySetting(companySettings, 'LBR_TYPE') ?? '');
  const calc = (l: Line) => {
    // Lbr% rows follow TR_SALE.cs:11021/:11084-11127 and amounts the Sale line precision (:10343-10362).
    // B119: the Oth Amt cell is the OTH_AMT the save sends (TR_SALE.cs:11548 adds column 29 into the line amount).
    // B120: the row's LType, a new row's being the company LBR_TYPE (:9135).
    const row = { ...l, otherAmount: l.othAmt, lbrType: saleRowBasis(l, companyLabourType) };
    const r = recalcSaleGridRow(row, {
      roundingPolicy,
      labourBasis: companyLabourType,
      labourIncludesGhat: companyFlag(companySettings, 'LBR_WITH_GHT', 'Y'),
      // CO_SET.SL_AMT_TYPE: the basis a line without its own RtWith is priced on (blank = N).
      saleAmountType: String(companySetting(companySettings, 'SL_AMT_TYPE') ?? ''),
    });
    // G84: the line net the bill totals from is metal + GROSS labour + other, as the server composes it
    // (sales.ts calcLineNet, core lineNet). recalcLine.totalAmount instead nets the line discount and adds
    // the ghat amount, which the server stores on their own columns but never folds into the line total —
    // so a line with a discount or ghat amount would preview a total the server does not post.
    const parts = lineNetAmount({
      metal: r.metalAmount,
      labour: r.labourAmount,
      other: r.otherAmount,
    });
    const preview = {
      netWt: r.netWt,
      ghtWt: r.ghtWt,
      fineWt: r.fineWt,
      metal: r.metalAmount,
      labour: r.labourAmount,
    };
    // U209: cells 35 / 37; the bill totals column 37 (TR_SALE.cs:19192), the parts on a row without its own Tax%.
    const totals = saleLineTotalsView(l, preview, totalsContext(l));
    const mrp = saleKeptMrpTotals(l, rowWalk, roundingPolicy); // B265: a kept hidden Mrp prices the row
    if (mrp)
      return {
        fine: r.fineWt,
        metal: 0,
        mk: 0,
        labour: 0,
        net: mrp.netAmt,
        tot: mrp.totAmt,
        preview,
      };
    return {
      fine: r.fineWt,
      metal: r.metalAmount,
      mk: r.netLabourAmount,
      labour: r.labourAmount,
      net: Number(l.taxPct || 0) !== 0 ? totals.netAmt : parts,
      tot: Number(l.taxPct || 0) !== 0 ? totals.totAmt : parts,
      preview,
    };
  };
  const totalsContext = (l: Line) => ({
    policy: roundingPolicy,
    labourWithGhat: companyFlag(companySettings, 'LBR_WITH_GHT', 'Y'),
    labourRateGeneration: companyFlag(companySettings, 'LBR_RATE_GEN', 'N'),
    saleAmountType: String(companySetting(companySettings, 'SL_AMT_TYPE') ?? ''),
    lbrType: saleRowBasis(l, companyLabourType),
  });
  const { leaveTotalsCell, totalsDraft } = saleTotalsHandlers(
    setLines,
    (x) => calc(x).preview,
    totalsContext,
  );
  const lineNet = lines.reduce((s, l) => s + calc(l).net, 0);
  // G102: the item portion previews with the same arithmetic and company rounding policy the server posts.
  // SAL-497: a typed, or stored, tax stands until Net + Disc or the Tax % changes (lib/saleHeldTax).
  const taxKey = saleTaxKey(
    roundingPolicy.roundBillTotal(lineNet),
    n(discountAmount),
    n(taxRatePct),
  );
  const heldTax = heldSaleTax(typedTax, taxKey);
  const itemTotals = billTotals(
    {
      ...{ lineNetTotal: lineNet, discountAmount: n(discountAmount), interState },
      ...{ taxRatePct: n(taxRatePct), exactTaxable: true, taxAmount: heldTax }, // TR_SALE.cs:18967
    },
    roundingPolicy,
  );
  const labourTotal = lines.reduce((sum, l) => sum + calc(l).labour, 0);
  const pctDiscount = useSaleDiscountPct(
    { pct: discountPct, labourTotal, amount: discountAmount },
    setDiscountAmount,
  );
  const taxable = itemTotals.taxable;
  const taxPrev = itemTotals.tax;
  // Owner decision 2B: a T book's Old Gold / Silver rows are the linked URD purchase (TR_SALE.cs:18756-18847).
  const taxInvoiceBook = bookTypes[coBook] === 'T';
  const linked = useLinkedOldPurchase(
    { enabled: taxInvoiceBook, acCode, acName, vchDate, coBook, vchNo: loadedVchNo, interState },
    cashRef,
  );
  const oldGoldVal = r2(oldGoldValue(ogRows) + linked.amount);
  const oldMetalOf = (metal: 'G' | 'S') =>
    r2(oldGoldValue(ogRows.filter((o) => o.metal === metal)));
  const hmAmt = n(hmCharge);
  const tdsOn = companyFlag(companySettings, 'SL_TDS_TAX', 'N');
  const rofOn = !tdsOn && !headerExtra.rateUnfix; // row 4 is TDS under SL_TDS_TAX; an unfixed sale refuses it
  const tcsKey = saleTcsKey(taxKey, n(tcsPct));
  const heldTcs = heldSaleTax(typedTcs, tcsKey);
  const { total: totalPrev, ...bill } = saleBillTotal(
    itemTotals,
    hmAmt,
    [tdsPct, taxRatePct, tcsPct, rofOn ? roundOff : ''].map(n),
    tdsOn,
    roundingPolicy.roundBillTotal,
    heldTcs,
  );
  const kasarAmt = n(kasar);
  const paid = r2(n(cashAmt) + n(cardAmt) + n(upiAmt) + n(chequeAmt) + oldGoldVal);
  const balanceDue = wp26.saleOutstanding(
    {
      ...{ total: totalPrev, paid, kasar: kasarAmt, scheme: n(schemeAmount) },
      ...{ orderAdvance: n(ordAmt), creditNote: n(currentAdjustmentAmount), cashPaid: n(cashPaid) },
    },
    saleCashParty(acCode) && oldGoldVal > totalPrev,
  );
  // The cash party pays in full: Cash fills with what the other tenders leave (docs/handbook/web/desktop-adaptations.md).
  const cashInput = {
    otherTenders: n(cardAmt) + n(chequeAmt) + n(schemeAmount) + n(currentAdjustmentAmount),
    ...{ total: totalPrev, advance: n(ordAmt), kasar: kasarAmt, upi: n(upiAmt) },
    digits: companyFlag(companySettings, 'ALL_ROF_REMOVE', 'N') ? 2 : 0,
  } as const;
  const walkInCash =
    linked.walkInCash(cashInput) ??
    (saleCashParty(acCode) && !headerExtra.rateUnfix
      ? walkInCashFigures({ ...cashInput, oldAmount: oldGoldVal })
      : null);
  // TR_SALE.cs:19125-19150: the walk-in cash is the desktop's own figure; what the operator had comes back after.
  // A reopened sale's stored cash is grossed up by the old metal, so it comes back blank rather than restored.
  const { cashBefore, reopened } = useWalkInCashSwap(walkInCash, loadedVersion, {
    cashAmt,
    cashPaid,
    setCashAmt,
    setCashPaid,
  });

  /** SAL-460: TR_SALE stores no hallmark charge (:15131-15134); its accounts show with a stored one only. */
  const shownHeaderField = ([key]: [string, string]) =>
    key === 'rateUnfix' ? rowWalk.rateUnfixOffered : !key.startsWith('hm') || hmAmt !== 0;

  function newSale() {
    setVchTime('');
    setHiddenNo('');
    setShowHidden(false);
    pan.hide();
    row.setActiveRow(0);
    walkIn.reset();
    setLoadedVchNo('');
    setLoadedVersion('');
    setLoadedFacts(NO_DELETE_FACTS);
    // B38: back to the book's next number (written again by the effect when it is read anew).
    next.reset(loadedVchNo ? '' : nextNo);
    setResult(null);
    setErr('');
    setVchDate(todayLocal());
    setRefNo('');
    setAcCode(cashParty.current);
    creditParty.current = cashParty.current;
    setAcName('');
    tax.reset();
    setTypedTax(null);
    setTypedTcs(null);
    setDiscountAmount('');
    setInterState(false);
    setCashAmt('');
    setCardAmt('');
    setUpiAmt('');
    setChequeAmt('');
    setHmCharge('');
    setTcsPct('');
    setRoundOff('');
    setKasar('');
    setOrdNo('');
    setOrdAmt('');
    setOrdBook('');
    orderAdvance.load(null);
    setCrDays('');
    setEmpCode(defaultEmpCode);
    setDiscountPct('');
    [setTcsCode, setTdsCode, setTdsPct, setCardAc, setBankAc].forEach((set) => set(''));
    setChequeNo('');
    setBankName('');
    setCardCommissionAmount('');
    setCashPaid('');
    setCurrentAdjustmentAmount('');
    setSchemeAc('');
    setSchemeAmount('');
    setPointValue('');
    [setAddress1, setAddress2, setAddress3, setCity, setMobile].forEach((set) => set(''));
    apr.reset();
    setDescription('');
    setOrnamentIssued(true);
    setOgRows([]);
    linked.reset();
    cashBefore.current = null;
    setResidual(wp26.emptySaleResidual());
    setLines([newLine()]);
    entryNo.current += 1;
  }

  /** SAL-624, FormVchNo (TR_SALE.cs:16054-16058): the form opened from a report closes after the save, without printing. */
  const fromReport = useRef(false);
  // Zoom from a report (Reports > Sales Report): /txn/sales?vchNo=&coBook=&lcCode= opens that voucher.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const vchNo = q.get('vchNo');
    const book = q.get('coBook');
    if (!vchNo || !book) return;
    setVoucherLookup(vchNo);
    fromReport.current = true;
    // The bill, then the cursor in the date (TR_SALE.cs:13829-13836, :14679).
    void openSale({ coBook: book, coYear, lcCode: q.get('lcCode') || lcCode, vchNo }).then(
      (ok) => ok && numberKeys.dateRef.current?.focus(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadSale() {
    if (isNextNumber(voucherLookup)) return;
    await openSale({ coBook, coYear, lcCode, vchNo: voucherLookup });
  }

  /**
   * Open a voucher by its complete identity. The recent list passes the identity of the row clicked (N51),
   * so the page switches to that row's book before loading, instead of looking the number up in whichever
   * book happens to be selected.
   */
  async function openSale(
    of: Pick<VoucherIdentity, 'coBook' | 'coYear' | 'lcCode' | 'vchNo'>,
    typed = false,
  ): Promise<boolean> {
    const vchNo = of.vchNo.trim();
    if (!vchNo) return false;
    const identity = { ...of, coBook: of.coBook || (await knownBook()) };
    if (!identity.coBook) return false;
    if (identity.coBook !== coBook) setCoBook(identity.coBook);
    const asked = (entryNo.current += 1);
    setBusy(true);
    setErr('');
    try {
      const view = await get<any>(
        `/sales/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(identity.coBook)}&coYear=${encodeURIComponent(identity.coYear || coYear)}&lcCode=${encodeURIComponent(identity.lcCode || lcCode)}`,
      );
      if (asked !== entryNo.current) return false; // U498: cleared, or another bill asked for, meanwhile
      setLoadedVchNo(String(view.voucherNo));
      setLoadedVersion(String(view.version ?? ''));
      setLoadedFacts(deleteFactsOf(view));
      setVoucherLookup(String(view.voucherNo));
      setResult(null);
      setVchTime(String(view.vchTime ?? ''));
      setHiddenNo(String(view.hiddenVoucherNo ?? ''));
      setVchDate(String(view.vchDate));
      setRefNo(String(view.billNo ?? ''));
      setAcCode(String(view.acCode ?? ''));
      creditParty.current = String(view.acCode ?? '');
      setAcName(String(view.acName ?? ''));
      tax.load(view);
      setTypedTax(heldTaxOfView(view));
      setTypedTcs(heldTcsOfView(view));
      setDiscountAmount(str(view.discountAmount));
      setInterState(!!view.interState);
      setCashAmt(str(view.cashAmt));
      setCardAmt(str(view.cardAmt));
      setUpiAmt(str(view.upiAmt));
      setChequeAmt(str(view.chequeAmt));
      setHmCharge(str(view.hallmarkAmount));
      setTcsPct(str(view.tcsPct));
      setKasar(str(view.kasarAmount));
      setOrdNo(String(view.orderRef?.ordNo ?? ''));
      setOrdAmt(str(view.orderRef?.adjustAmt));
      setOrdBook(String(view.orderRef?.ordBook ?? ''));
      orderAdvance.load(view);
      setCrDays(str(view.crDays));
      setEmpCode(String(view.empCode ?? ''));
      setDiscountPct(str(view.discountPct));
      setTcsCode(String(view.tcsCode ?? ''));
      setTdsCode(String(view.tdsCode ?? ''));
      setTdsPct(str(view.tdsPct));
      setRoundOff(str(view.roundOffAmount));
      setCardAc(String(view.cardAc ?? ''));
      setBankAc(String(view.bankAc ?? ''));
      setChequeNo(String(view.chequeNo ?? ''));
      setBankName(String(view.bankName ?? ''));
      setCardCommissionAmount(str(view.cardCommissionAmount));
      setCashPaid(str(view.cashPaid));
      setCurrentAdjustmentAmount(str(view.currentAdjustmentAmount));
      setSchemeAc(String(view.schemeAc ?? ''));
      setSchemeAmount(str(view.schemeAmount));
      setPointValue(str(view.pointValue));
      setAddress1(String(view.address1 ?? ''));
      setAddress2(String(view.address2 ?? ''));
      setAddress3(String(view.address3 ?? ''));
      setCity(String(view.city ?? ''));
      setMobile(String(view.mobile ?? ''));
      apr.load(view);
      setDescription(String(view.description ?? ''));
      setOrnamentIssued(view.ornamentIssued !== false);
      setResidual(wp26.saleResidualFromView(view));
      setHeaderExtra(wp26.headerExtraFromView(view)); // rate unfix goes back on save (G82)
      setOgRows(ogRowsFromView(view));
      linked.load(view); // owner decision 2B: the linked URD purchases
      cashBefore.current = null;
      reopened.current = true;
      pctDiscount.loaded();
      const loadedLines = ((view.lines ?? []) as Array<{ labourAmount?: number }>).map((stored) => {
        const cells = { ...wp26.saleLineFromView(stored), savedRow: true, storedRow: true } as Line;
        const l = holdStoredLabour(cells, stored.labourAmount, calc(cells).preview);
        return settleSaleLineTotals(l, calc(l).preview);
      });
      setLines(loadedLines.length ? loadedLines : [newLine()]);
      noRate.loaded(loadedLines);
      return true;
    } catch (e) {
      // SAL-406, TR_SALE.cs:14681-14684: Enter on an unused number is a new bill, without a message.
      if (typed && isMissingVoucher(e)) {
        if (loadedVchNo) newSale();
        else next.reset(nextNo);
        return true;
      }
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (tVchNo_KeyDown, TR_SALE.cs:17068-17096).
  // B38: the book's next number as Voucher No's value (lib/useSaleNextNumber).
  const next = useSaleNextNumber(coBook, loadedVchNo, result?.vchNo, setVoucherLookup);
  const nextNo = next.nextNo;
  const isNextNumber = next.isNext;
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) =>
      isNextNumber(vchNo)
        ? Promise.resolve(true)
        : openSale({ coBook, coYear, lcCode, vchNo }, true),
    fresh: newSale,
  });

  async function removeLoadedSale() {
    // B377: the delete right refuses before the question (TR_SALE.cs:16124-16130); then U119, TR_SALE.cs:16299-16392: the
    // desktop's Yes/No, then "Delete Success." and CLEAR_DATA, Voucher No focused.
    const facts = { canDelete, rightsKnown, vchDate, ...loadedFacts };
    if (!loadedVchNo || !confirmVoucherDelete(facts, setErr)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/sales/${encodeURIComponent(loadedVchNo)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}&expectedVersion=${encodeURIComponent(loadedVersion)}`,
      );
      newSale();
      window.alert('Delete Success.');
      voucherNoRef.current?.focus();
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  const pan = useSalePan(acCode, setErr); // SAL-451
  const screenRef = useSaleEscape({
    figures: [
      ...lines.flatMap((l) => [n(l.grossWt), n(l.netWt), n(l.othAmt), calc(l).labour]),
      ...[totalPrev, r2(paid - linked.amount)], // the linked purchases load after the bill
    ],
    voucher: loadedVersion,
    close: () => {
      if (!result) return router.back();
      setResult(null);
    },
  });
  /** SAL-553: the cursor goes to the box the refusal is about, once the form is open again. */
  function refusedAt(message: string) {
    const box = saleRefusalBox(message, lines);
    if (!box) return;
    window.requestAnimationFrame(() => {
      if (box === 'party') partyFieldRef.current?.querySelector('input')?.focus();
      else if (box === 'employee') focusSaleTotals(EMPLOYEE_ROW);
      else focusSaleGridCell(box.tag, SALE_GRID_COLUMN.tagNo);
    });
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setErr(settingsBlock);
    setErr('');
    setResult(null);
    setBusy(true);
    try {
      const amountType = String(companySetting(companySettings, 'SL_AMT_TYPE') ?? '');
      const bill = { vchDate, rateUnfix: !!headerExtra.rateUnfix };
      if (!(await noRate.confirm(lines, { ...bill, amountType }))) return; // No: at the row's Rate
      const oldGold = oldGoldBody(ogRows);
      const linkedBody = linked.body();
      const body = {
        coBook,
        coYear,
        lcCode,
        acCode,
        acName: acName || undefined,
        vchDate,
        billNo: refNo || undefined,
        taxRatePct: Number(taxRatePct),
        taxAmount: heldTax,
        interState,
        // With a Disc% the amount goes as the screen shows it, 0 included: the server works out only one left out.
        discountAmount: discountAmount || n(discountPct) ? n(discountAmount) : undefined,
        discountPct: discountPct ? n(discountPct) : undefined,
        tcsCode: tcsCode || undefined,
        tdsCode: tdsCode || undefined,
        tdsPct: tdsPct ? n(tdsPct) : undefined,
        roundOffAmount: rofOn && n(roundOff) !== 0 ? n(roundOff) : undefined,
        hallmarkAmount: hmAmt > 0 ? hmAmt : undefined,
        tcsPct: n(tcsPct) > 0 ? n(tcsPct) : undefined,
        kasarAmount: kasarAmt > 0 ? kasarAmt : undefined,
        orderRef: ordNo.trim()
          ? {
              ordNo: ordNo.trim(),
              adjustAmt: n(ordAmt) > 0 ? n(ordAmt) : undefined,
              ordBook: ordBook || undefined,
            }
          : undefined,
        crDays: crDays ? Number(crDays) : undefined,
        empCode: empCode || undefined,
        cardAc: cardAc || undefined,
        bankAc: bankAc || undefined,
        chequeNo: chequeNo || undefined,
        bankName: bankName || undefined,
        cardCommissionAmount: cardCommissionAmount ? n(cardCommissionAmount) : undefined,
        cashPaid: (walkInCash ? walkInCash.paid : n(cashPaid)) || undefined,
        currentAdjustmentAmount: currentAdjustmentAmount ? n(currentAdjustmentAmount) : undefined,
        schemeAc: schemeAc || undefined,
        schemeAmount: schemeAmount ? n(schemeAmount) : undefined,
        pointValue: pointValue ? n(pointValue) : undefined,
        address1: address1 || undefined,
        address2: address2 || undefined,
        address3: address3 || undefined,
        city: city || undefined,
        mobile: mobile || undefined,
        ...apr.body(),
        description: description || undefined,
        ornamentIssued,
        cashAmt: (walkInCash ? walkInCash.cash : n(cashAmt)) || undefined,
        cardAmt: cardAmt ? n(cardAmt) : undefined,
        upiAmt: upiAmt ? n(upiAmt) : undefined,
        chequeAmt: chequeAmt ? n(chequeAmt) : undefined,
        oldGold: oldGold.length ? oldGold : undefined,
        linkedOldPurchase: linkedBody,
        oldMetalOff: linked.offBody,
        cashAc: headerExtra.cashAc || undefined,
        hmChargeAc: headerExtra.hmChargeAc || undefined,
        hmTaxPct: headerExtra.hmTaxPct ? Number(headerExtra.hmTaxPct) : undefined,
        kasarAc: headerExtra.kasarAc || undefined,
        oldGoldAc: headerExtra.oldGoldAc || undefined,
        rateUnfix: headerExtra.rateUnfix || undefined,
        roundAc: headerExtra.roundAc || undefined,
        salesAc: headerExtra.salesAc || undefined,
        taxAc: headerExtra.taxAc || undefined,
        taxCode: tax.code || undefined,
        tcsAc: headerExtra.tcsAc || undefined,
        tcsAmount: heldTcs,
        ...wp26.saleResidualBody(residual),
        lines: saleLinesToSave(lines, calc).map((l) => ({
          // U209: an edited stone grid goes as typed; a scanned tag's own rows the writer reads from BAR_IDTL.
          stones: l.stonesEdited
            ? saleStonesForSave(l.stones, l.vchSrno)
            : l.stonesFromTag && l.tagNo !== 'N' // a loose piece has no tag to read them by
              ? undefined
              : l.stones,
          // An emptied grid writes no stones, not the tag's own (TR_SALE.cs:15546-15600).
          stonesTyped: l.stonesEdited || undefined,
          itCode: l.itCode,
          tagNo: l.tagNo || undefined,
          vchSrno: l.vchSrno,
          pcs: n(l.pcs),
          grossWt: n(l.grossWt),
          netWt: n(l.netWt),
          touch: n(l.touch),
          rate: n(l.rate),
          designNo: l.designNo || undefined,
          itmSize: l.itmSize || undefined,
          lessWt: n(l.lessWt) || undefined,
          labourPct: n(l.lbrPct) || undefined,
          otherAmount: n(l.othAmt) || undefined,
          bagWt: n(l.bagWt) || undefined,
          tagGrossWt: n(l.tagGrossWt) || undefined,
          tagNetWt: n(l.tagNetWt) || undefined,
          ghtPct: n(l.ghtPct) || undefined,
          style: l.style || undefined,
          itemLot: l.itemLot || undefined,
          remark: l.remark || undefined,
          discountPct: n(l.discountPct) || undefined,
          discountAmount: n(l.discountAmount) || undefined,
          ghatAmount: n(l.ghatAmount) || undefined,
          // TR_SALE.cs:9161: a new line takes SL_AMT_TYPE as the company was opened (D4).
          rateWith:
            l.rateWith || String(companySetting(companySettings, 'SL_AMT_TYPE') ?? '') || undefined,
          rateType: l.rateType || undefined,
          tagCost: n(l.tagCost) || undefined,
          karigarNetWt: wp26.cell(l.karigarNetWt),
          karigarTouch: wp26.cell(l.karigarTouch),
          karigarWestPct: wp26.cell(l.karigarWestPct),
          karigarFine: wp26.cell(l.karigarFine),
          karigarName: l.karigarName || undefined,
          employeeCode: l.employeeCode || undefined,
          prCode: l.prCode || undefined,
          orderTagStockAdd: l.orderTagStockAdd || undefined,
          designImageId: l.designImageId || undefined,
          hallmarkId2: l.hallmarkId2 || undefined,
          hallmarkId3: l.hallmarkId3 || undefined,
          hallmarkId4: l.hallmarkId4 || undefined,
          hallmarkIdWt: n(l.hallmarkIdWt) || undefined,
          hallmarkId2Wt: n(l.hallmarkId2Wt) || undefined,
          hallmarkId3Wt: n(l.hallmarkId3Wt) || undefined,
          hallmarkId4Wt: n(l.hallmarkId4Wt) || undefined,
          // Ordinary sale other weight; return-only identifiers are not this writer's inputs.
          otherWt: n(l.otherWt) || undefined,
          ordNo: l.ordNo,
          ordYrcd: l.ordYrcd,
          ordDbcd: l.ordDbcd,
          ordSrno: l.ordSrno,
          isuNo: l.isuNo,
          isuYrcd: l.isuYrcd,
          isuDbcd: l.isuDbcd,
          isuSrno: l.isuSrno,
          // Desktop item-grid columns added to the detail panel; sent so they persist.
          westPct: n(l.westPct) || undefined,
          ghtWt: n(l.ghtWt) || undefined,
          fineWt: wp26.cell(l.fineWt),
          tblCode: l.tblCode || undefined,
          huid: l.huid || undefined,
          mrp: n(l.mrp) || undefined,
          storedRow: l.storedRow,
          metalAmount: wp26.cell(l.metalAmount),
          metal: l.metal === 'S' ? ('S' as const) : l.metal === 'G' ? ('G' as const) : undefined,
          ...saleGridRowLabour(l, companyLabourType),
          ...saleLineTotalsBody(l, calc(l).preview, totalsContext(l)),
        })),
      };
      type Saved = {
        vchNo: number;
        totals: Totals;
        billProfit?: SaleProfit;
        linkedOldPurchases?: [];
      };
      const saved = await orderAdvance.saveSale<Saved>(loadedVchNo, loadedVersion, body);
      if (!saved) return; // No: nothing saved, back at the order amount
      await linked.saved(saved, !!linkedBody);
      // B122, TR_SALE.cs:16263-16264: after the save CLEAR_DATA, then BtnPrint_Click. The form starts the next bill
      // (Voucher No shows the next number) and the Print Menu opens for the saved bill (U333).
      newSale();
      // The box holds the next number at once; the book is read again and refreshes it (lib/useSaleNextNumber).
      next.clear(saved.vchNo);
      const savedNo = String(saved.vchNo).padStart(5, '0');
      // SAL-546, TR_SALE.cs:14966-14977: another user took the number this bill showed.
      if (!loadedVchNo && nextNo && Number(nextNo) !== Number(saved.vchNo))
        window.alert(`Current Voucher No has been changd New Voucher No is '${savedNo}'`);
      if (fromReport.current) return router.back();
      setResult(saved);
      backToNumber();
      billPrint.printSaved(savedNo);
    } catch (e) {
      const message =
        e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed';
      setErr(message);
      pan.refused(message);
      refusedAt(message);
    } finally {
      setBusy(false);
    }
  }

  const foldedFields = [
    // SAL-460, SAL-461: no box of the Lite form; one that a saved bill has a figure in stays to be seen.
    ...storedOnly('Hallmark chg ₹', hmCharge, setHmCharge, false),
    ...storedOnly(
      ...(['Card Commission', cardCommissionAmount, setCardCommissionAmount] as const),
      !lite,
    ),
    ...storedOnly('Point Value', pointValue, setPointValue, !lite),
  ];

  return (
    <div className="desk-form" ref={screenRef.ref} onKeyDown={screenRef.onKeyDown}>
      <FormKeyHints actions={formKeys} />
      <div className="desk-strip">
        <RateTicker />
        <SaleBalances
          {...{ acCode, vchDate, coBook, vchNo: loadedVchNo }}
          bill={{
            ...{ billOs: balanceDue, orderAdvance: n(ordAmt) },
            creditNote: n(currentAdjustmentAmount),
          }}
        />
      </div>
      <form onSubmit={submit} className="desk-order desk-sale">
        <VoucherChrome
          title="Sales"
          // One number box (tVchNo), below.
          hideVchNo
          vchNo={loadedVchNo ? Number(loadedVchNo) : nextNo || (result?.vchNo ?? null)}
          date={vchDate}
          onDateChange={setVchDate}
          dateInputRef={numberKeys.dateRef}
          dayTime={
            <VoucherDayTime
              key={`${next.cleared}:${result?.vchNo}`}
              {...{ date: vchDate, savedTime: vchTime, voucher: loadedVchNo, testId: 'sales' }}
            />
          }
          // SAL-411: BtnFirst and BtnLast beside the number (TR_SALE.cs:16937-16994).
          onPrev={() => numberKeys.run('previous')}
          onNext={() => numberKeys.run('next')}
          refNo={refNo}
          onRefNoChange={setRefNo}
          saving={busy}
          // U102: the bar's Save is the screen's only one (TR_SALE.cs:4877-4936, one BtnSave).
          onExit={() => router.back()}
          // U253: Print, Save, Cancel, Delete, Exit (TR_SALE.cs:4877-4936); Cancel is CLEAR_DATA, Delete needs a loaded bill.
          onCancel={newSale}
          onDelete={() => void removeLoadedSale()}
          onPrint={billPrint.print}
        />
        <div className="panel desk-top">
          <div className="row">
            <SaleVoucherNo
              {...{ value: voucherLookup, onType: next.type, coBook, nextNo, onError: setErr }}
              keys={numberKeys}
              inputRef={voucherNoRef}
              open={(vchNo) => openSale({ coBook, coYear, lcCode, vchNo })}
            />
            <button type="button" className="ghost" disabled={busy} onClick={loadSale}>
              Load
            </button>
            {loadedVchNo && (
              <span className="msg ok" data-testid="sales-loaded">
                Loaded #{loadedVchNo}
              </span>
            )}
            <div className="field">
              {/* SAL-414, TR_SALE.cs:17721-17724: a double click shows HD_VCH_NO. */}
              <label onDoubleClick={() => setShowHidden(true)}>Book</label>
              {showHidden && (
                <input
                  aria-label="Hidden voucher no"
                  readOnly
                  value={hiddenNo}
                  style={{ width: 56 }}
                />
              )}
              {/* Desktop "Sales" opens with CurBookHelp("SALES") (MDI_FORM.cs:7918-7919), and the
                  writer refuses any other MAIN_BOOK, so only SALES books are offered. */}
              <BookSelect
                askOnOpen
                value={coBook}
                disabled={!!loadedVchNo}
                onChange={setCoBook}
                preferred="SAL"
                mainBooks={SALE_MAIN_BOOKS}
                onBooks={(books) => {
                  const by = (key: 'BOOK_TYPE' | 'ITM_TYPE') =>
                    Object.fromEntries(books.map((b) => [b.CO_BOOK, String(b[key] ?? '').trim()]));
                  setBookTypes(by('BOOK_TYPE'));
                  setItemTypes(by('ITM_TYPE'));
                }}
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
            <div className="field" ref={partyFieldRef}>
              <label>Party Code</label>
              <PartyPicker
                // B142: TR_SALE's own party help (PanNo, no loans-and-advances group outside Standard).
                searchPath={SALE_PARTY_PATH}
                newAccountGroup="20" // TR_SALE.cs:17508-17512
                value={acCode}
                onChange={setAcCode}
                resolveTypedCode
                advanceOnPick={false}
                onPick={(r) => {
                  // U118, TR_SALE.cs:17835-17843: from the party the cursor goes to the grid's first cell; a cash party
                  // (00045, 00040, 00100) types its name first.
                  // A pick in the party help keeps the cursor in the code box (:17746-17768); only Enter on a code moves on.
                  const inCodeBox = () =>
                    !!partyFieldRef.current?.contains(document.activeElement) &&
                    !document.activeElement?.closest('[role="dialog"]');
                  if (inCodeBox())
                    setTimeout(() => {
                      // The operator may have gone to another box meanwhile: the cursor is not taken from there.
                      if (!inCodeBox()) return;
                      if (saleFreeNameAccount(r.code)) customerNameRef.current?.focus();
                      else
                        document
                          .querySelector<HTMLInputElement>(
                            `[data-grid-row="0"][data-grid-column="${SALE_GRID_COLUMN.tagNo}"] input`,
                          )
                          ?.focus();
                    });
                  setAcName(String(r.name || ''));
                  // City and mobile only: the bill's address lines are the operator's (TR_SALE.cs:17553-17556).
                  setCity(String(r.AC_CITY ?? ''));
                  setMobile(String(r.AC_MOBILE ?? ''));
                  // The party's own type decides the split (TR_SALE.cs:17546-17551, :15109-15122), as on the server.
                  setInterState(isInterStateType(r.AC_GST_TYPE));
                  // TR_SALE.cs:17548-17553: another party brings its Cr Days; the same one again keeps what was typed.
                  if (creditParty.current !== String(r.code)) setCrDays(str(r.AC_CR_DAYS));
                  creditParty.current = String(r.code);
                }}
              />
            </div>
            <SaleApprovalImport
              {...{ apr, vchDate }}
              party={{ setAcCode, setAcName, setInterState }}
              blank={newLine}
              onLines={setLines}
            />
            <div className="field">
              <label>Customer Name</label>
              <input
                ref={customerNameRef}
                value={acName}
                maxLength={50}
                // SAL-438, tAcName_GotFocus (TR_SALE.cs:19239-19245): only a cash party's name is typed on the bill.
                readOnly={!saleFreeNameAccount(acCode)}
                onChange={nameHelp.onChange}
                onKeyDown={(e) => {
                  if (nameHelp.onKeyDown(e)) return;
                  // U240, tAcName_KeyDown (TR_SALE.cs:19573-19596): on a free-name party, Enter asks "Creat New Addres ?"
                  // (No by default); Yes opens the address panel on its first line, No goes to the first Tag cell.
                  if (e.key !== 'Enter' || !saleFreeNameAccount(acCode)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  walkIn.ask();
                }}
              />
            </div>
            {walkIn.question}
            {nameHelp.dialog}
            <div className="field">
              <label>Inter-state</label>
              <input readOnly value={interState ? 'Yes (IGST)' : 'No (CGST+SGST)'} />
            </div>
          </div>
        </div>

        {walkIn.panel}
        {/* U02: the desktop's footer (TR_SALE.cs InitializeComponent): its panels on the left, pnlTotal on the right. */}
        <div className="desk-split">
          <div className="desk-left">
            <SaleSettlementPanel
              figures={[
                ['Net Amt', lineNet],
                ['Disc Amt', n(discountAmount)],
                ['Tax Amt', taxPrev],
                ...(hmAmt ? ([['Hallmark Amt', hmAmt + bill.hmTax]] as [string, number][]) : []),
                ['Tcs Amt', bill.tcsAmt],
                tdsOn ? ['Tds Amt', bill.tdsAmt] : ['Rof Amt', n(roundOff)],
                ['Total Amt', totalPrev],
                ['Cheque Amt', n(chequeAmt)],
                ['Card Amt', n(cardAmt)],
                ['Crnt / Ord Amt', n(ordAmt), n(currentAdjustmentAmount)],
                ['Old Gold Amt', r2(oldMetalOf('G') + linked.amounts.G)],
                ['Old Silver Amt', r2(oldMetalOf('S') + linked.amounts.S)],
                ['Scheme Amt', n(schemeAmount)],
                ['Upi / Cash Amt', n(cashAmt), n(upiAmt)],
                ['Cash Paid Amt', n(cashPaid)],
                ['Kasar Amt', kasarAmt],
                ['Os Amt', balanceDue],
              ]}
              discountPct={[discountPct, setDiscountPct]}
              discountAmount={[discountAmount, setDiscountAmount]}
              tax={tax}
              taxAmount={[
                heldTax === undefined ? str(taxPrev) : (typedTax?.amount ?? ''),
                (amount) => setTypedTax({ key: taxKey, amount }),
              ]}
              tcs={{
                code: tcsCode,
                pick: (code, pct) => {
                  setTcsCode(code);
                  setTcsPct(pct);
                  setTypedTcs(null);
                },
                pct: [tcsPct, setTcsPct],
                amount: [
                  heldTcs === undefined ? str(bill.tcsAmt) : (typedTcs?.amount ?? ''),
                  (amount) => setTypedTcs({ key: tcsKey, amount }),
                ],
              }}
              tds={
                // SAL-461: row 4 is TDS under SL_TDS_TAX only (TR_SALE.cs:15049-15054), or on a bill that has one.
                tdsOn || tdsCode.trim() || n(tdsPct)
                  ? {
                      code: [tdsCode, setTdsCode],
                      pct: [tdsPct, setTdsPct],
                      amount: bill.tdsAmt,
                    }
                  : undefined
              }
              roundOff={rofOn ? [roundOff, setRoundOff] : undefined}
              cheque={[chequeAmt, setChequeAmt]}
              chequeAc={[bankAc, setBankAc]}
              chequeNo={[chequeNo, setChequeNo]}
              card={[cardAmt, setCardAmt]}
              cardAc={[cardAc, setCardAc]}
              bankLocked={bankLocked}
              order={{
                no: [ordNo, setOrdNo],
                amount: [ordAmt, setOrdAmt],
                onBook: setOrdBook,
                onError: setErr,
              }}
              creditNote={[currentAdjustmentAmount, setCurrentAdjustmentAmount]}
              old={{
                amounts: taxInvoiceBook
                  ? linked.amounts
                  : { G: oldMetalOf('G'), S: oldMetalOf('S') },
                open: (metal, typed) =>
                  taxInvoiceBook
                    ? linked.openTyped(metal, typed)
                    : typed !== 0 && openOldGoldGrid(),
              }}
              scheme={[schemeAmount, setSchemeAmount]}
              schemeAc={[schemeAc, setSchemeAc]}
              cash={[cashAmt, setCashAmt]}
              cashRef={cashRef}
              upi={upiAmt}
              cashPaid={[cashPaid, setCashPaid]}
              kasar={[kasar, setKasar]}
              employee={[empCode, setEmpCode]}
              bankName={[bankName, setBankName]}
              crDays={[crDays, setCrDays]}
              description={[description, setDescription]}
            >
              {foldedFields.length > 0 || !lite || !ornamentIssued ? (
                <details>
                  <summary>Settlement and invoice fields</summary>
                  <div className="row" style={{ marginTop: 10 }}>
                    {foldedFields.map(([label, value, setter, max]) => (
                      <div className="field" key={String(label)}>
                        <label>{String(label)}</label>
                        <input
                          value={String(value)}
                          maxLength={Number(max)}
                          onChange={(e) => (setter as (value: string) => void)(e.target.value)}
                        />
                      </div>
                    ))}
                    <div className="field">
                      <label>Bill Orna Isu</label>
                      <select
                        value={ornamentIssued ? 'y' : 'n'}
                        onChange={(e) => setOrnamentIssued(e.target.value === 'y')}
                      >
                        <option value="y">Yes</option>
                        <option value="n">No</option>
                      </select>
                    </div>
                  </div>
                </details>
              ) : null}
            </SaleSettlementPanel>

            {/* A T book takes old metal through the linked purchase only; rows moved over by a transfer stay visible. */}
            {(!taxInvoiceBook || ogRows.length > 0) && (
              <SaleOldGoldGrid
                rows={ogRows}
                setRows={setOgRows}
                todayRates={todayRates}
                vchDate={vchDate}
                onLeave={() => cashRef.current?.focus()}
              />
            )}

            {orderAdvance.node}
            {noRate.question}
            <SaleResidualPanel
              value={residual}
              notes={{ acCode, acName, coBook, vchNo: loadedVchNo }}
              upiTypes={rowWalk.upiTypes}
              onLeave={() => cashRef.current?.focus()}
              onChange={(next, t) => {
                setResidual(next);
                // The last row taken away leaves no total behind.
                if (next.upiRows.length || residual.upiRows.length) setUpiAmt(str(t.upi));
                if (next.creditNotes.length || residual.creditNotes.length)
                  setCurrentAdjustmentAmount(str(t.credit));
                if (next.orders.length || residual.orders.length) {
                  setOrdNo('');
                  setOrdAmt(str(t.advance));
                }
              }}
            />
            <SalePrintChoice {...{ coBook, coYear, lcCode }} onSetup={billPrint.onSetup} />
          </div>
          <div className="desk-right">{linked.node}</div>
        </div>

        <div className="panel desk-grid">
          <div className="toolbar" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Items</h2>
            <span className="spacer" />
          </div>
          {/* U209: the desktop grid's column and Enter order (components/SaleItemsGrid). */}
          <div className="desk-items">
            <SaleItemsGrid
              lines={lines}
              calc={calc}
              setLine={(i, key, value) => setLine(i, key, value)}
              onTotalsDraft={totalsDraft}
              onCellLeave={leaveTotalsCell}
              onTagPick={(i, r) => void scanTag(i, r, true)}
              onItemPick={row.itemPicked}
              onTaggedItemEnter={row.printNameEntered}
              itemPath={saleItemPath(itemTypes[coBook])}
              tagPath={saleTagPath(itemTypes[coBook])}
              onGrossEnter={row.grossEntered}
              onRowFocus={row.setActiveRow}
              onLbrPctBlur={(l) => void warnMinLabour(l)}
              weightLock={weightLock}
              hidden={rowWalk.hidden}
              captions={rowWalk.captions}
              companyLabourType={companyLabourType}
              edition={rowWalk.edition}
              setupRead={rowWalk.read === true}
              onAppendRow={() => setLines((current) => [...current, newLine()])}
              onKeyDown={handleItemGridKey}
              onKeyDownCapture={rowHelps.onKeyDownCapture}
            />
          </div>
          <SaleItemRowExtras
            lines={lines}
            row={row}
            onRemark={(i, value) => setLine(i, 'remark', value)}
            hiddenStoneColumns={rowWalk.hiddenStones}
            facts={<SaleItemFacts line={lines[row.activeRow]} vchDate={vchDate} />}
          />
          <details style={{ marginTop: 8 }}>
            <summary>Posting accounts and flags</summary>
            <div className="row">
              {extendedHeaderFields.filter(shownHeaderField).map(([key, label]) => (
                <div className="field" key={key}>
                  <label>{label}</label>
                  <input
                    value={headerExtra[key] ?? ''}
                    onChange={(e) => {
                      setHeaderExtra((h) => ({ ...h, [key]: e.target.value }));
                      // An unfixed bill has no metal amount, so the saved bill's tax no longer fits (B339).
                      if (key === 'rateUnfix') setTypedTax(null);
                    }}
                  />
                </div>
              ))}
            </div>
          </details>
          <div className="toolbar" style={{ marginTop: 10 }}>
            <span className="spacer" />
            <span className="muted" style={{ marginRight: 16 }}>
              Taxable ₹{taxable.toLocaleString('en-IN')} · Tax ₹{taxPrev.toLocaleString('en-IN')} ·{' '}
              <b>Total ₹{totalPrev.toLocaleString('en-IN')}</b>
            </span>
          </div>
        </div>
      </form>

      <CompanySettingsAlert status={settingsState.status} />
      {err && <div className="msg err">{err}</div>}
      {pan.node}
      {rowHelps.dialog}
      {billPrint.menu}
      {/* U02 (Win(2) round 4): the saved note opens over the form, under the Print Menu, so it never pushes the form
          below the window; Close takes it away. */}
      {result && (
        <SavedOverForm testId="sales-saved" onClose={() => setResult(null)}>
          <div>
            <div className="toolbar">
              <span className="msg ok">Saved — Voucher #{result.vchNo}</span>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  printGate.open(
                    `/api/sales/invoice?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&vchNo=${encodeURIComponent(String(result.vchNo))}`,
                  )
                }
              >
                View Invoice PDF
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  openDocument(
                    `/api/sales/quotation?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&vchNo=${encodeURIComponent(String(result.vchNo))}&format=html`,
                  )
                }
              >
                Estimate / Quotation
              </button>
            </div>
            <div className="tiles">
              {Object.entries(result.totals).map(([k, v]) => (
                <div className="tile" key={k}>
                  <div className="muted">{k}</div>
                  <div className="big kpi">{Number(v).toLocaleString('en-IN')}</div>
                </div>
              ))}
            </div>
            {result.billProfit && (
              <div className="tiles">
                <div className="tile" data-testid="sales-bill-profit">
                  <div className="muted">Bill profit</div>
                  <div className="big kpi">
                    {result.billProfit.total.toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                    })}
                  </div>
                  {/* A line whose cost basis is unknown contributes nothing, so it is called out rather than
                    quietly counted as pure margin. */}
                  {result.billProfit.lines.some((l) => l.basis === 'none') && (
                    <div className="muted">
                      {result.billProfit.lines.filter((l) => l.basis === 'none').length} line(s)
                      have no cost basis and are excluded
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </SavedOverForm>
      )}
      <VoucherList
        table="SL_DATA"
        book={coBook}
        onLoad={(_vchNo, identity) => void openSale(identity)}
        openKey={numberKeys.listKey}
        printHref={billPrint.href}
        reloadKey={result?.vchNo}
        canPrint={printGate.canPrint}
      />
    </div>
  );
}

export default keptScreen({ href: '/txn/sales', label: 'Sales', api: '/sales' }, SalesEntryPage);
