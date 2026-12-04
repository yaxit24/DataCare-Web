'use client';

import {
  ExtendedBodyCells,
  ExtendedHeaderCells,
  extendedGridColumnCount,
  GridModeToggle,
} from '../../../../components/ExtendedGrid';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { del, get, getDownload, ApiError } from '../../../../lib/api';
import { usePrintGate } from '../../../../lib/formRights';
import { useBusinessScope, useRoundingPolicy } from '../../../../components/BusinessScope';
import { BookSelect } from '../../../../components/BookSelect';
import { LookupPicker, PartyPicker } from '../../../../components/LookupPicker';
import { SALE_PARTY_PATH } from '../../../../lib/lookupHelp';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { RateTicker } from '../../../../components/RateTicker';
import { PartyBalance } from '../../../../components/PartyBalance';
import { VoucherChrome } from '../../../../components/VoucherChrome';
import { VoucherList, type VoucherIdentity } from '../../../../components/VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { desktopGlobalFormKeyActions, FormKeyHints } from '../../../../components/FormKeys';
import { companyFlag, useCompanySettings, companySetting } from '../../../../lib/companySettings';
import {
  editSaleGridRow,
  recalcSaleGridRow,
  saleGridRowLabour,
  saleRowBasis,
} from '../../../../lib/lineRecalc';
import { applySaleTagScan, type SaleTagScanCells } from '../../../../lib/saleTagScan';
import { useNextVoucherNo } from '../../../../lib/useNextVoucherNo';
import { SaleSettlementAmount } from '../../../../components/SaleSettlementAmount';
import { SaleOrderAdvanceField } from '../../../../components/SaleOrderAdvanceField';
import {
  derivedNetWt,
  SALE_GRID_BASE_COLUMNS,
  SALE_GRID_COLUMN,
  SaleItemsGrid,
} from '../../../../components/SaleItemsGrid';
import { billTotals, lineNet as lineNetAmount } from '@datacare/core';
import {
  oldGoldBody,
  oldGoldValue,
  ogRowsFromView,
  SaleOldGoldGrid,
  type OgRow,
} from '../../../../components/SaleOldGoldGrid';
import { useLinkedOldPurchase } from '../../../../components/LinkedOldPurchaseModal';
import { r2, saleBillTotal } from '../../../../lib/saleBillTotal';
import { SaleTdsAmount } from '../../../../components/SaleTdsAmount';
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
import { SaleTaxField, useSaleTax } from '../../../../components/SaleTaxField';
import { focusSaleStoneCell, SaleStoneGrid } from '../../../../components/SaleStoneGrid';
import { SaleAddressPanel, SaleNewAddressQuestion } from '../../../../components/SaleNewAddress';
import { saleStonesForSave, saleStoneTotals, type SaleStone } from '../../../../lib/saleStones';
import {
  estimateBankLocked,
  saleFreeNameAccount,
  saleDuplicateTag,
} from '../../../../lib/saleEntryRules';

/** BOOK_DATA.MAIN_BOOK values the retail sale writer accepts (sales.ts, workflowPolicy.SALES). */
const SALE_MAIN_BOOKS = ['SALES'];

interface Line {
  stones?: SaleStone[]; // WP-26: SL_IDTL stone rows carried back unchanged; U209: the stone grid's rows
  stonesFromTag?: boolean; // the scanned tag's BAR_IDTL rows, which the writer reads itself unless edited
  stonesEdited?: boolean; // the operator typed in the stone grid: the save sends the grid (TR_SALE.cs:15546-15600)
  itCode: string;
  tagNo: string;
  vchSrno?: number;
  labourType?: 'per_gram' | 'per_piece' | 'percentage' | 'fixed';
  labourRate?: number;
  labourFixed?: number;
  ordNo?: string;
  ordYrcd?: string;
  ordDbcd?: string;
  ordSrno?: number;
  isuNo?: string;
  isuYrcd?: string;
  isuDbcd?: string;
  isuSrno?: number;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  making: string;
  designNo: string;
  itmSize: string;
  lessWt: string;
  lbrPct: string;
  lbrPctApplied?: string; // column 83 (TR_SALE.cs:10999-11021)
  lbrType: string; // column 25 LType, G / N / K / P (G107, B120)
  lbrTypeFromCompany?: boolean; // false: a stored, imported or chosen cell, blank included (lineRecalc.ts)
  lbrAmt: string; // column 27 LbrAmt, a fixed labour amount when Making/g is blank (G107)
  othAmt: string;
  bagWt: string;
  tagGrossWt: string;
  tagNetWt: string;
  ghtPct: string;
  style: string;
  itemLot: string;
  remark: string;
  discountPct: string;
  ghatAmount: string;
  rateWith: string;
  rateType: string;
  tagCost: string;
  karigarNetWt: string;
  karigarTouch: string;
  karigarWestPct: string;
  karigarFine: string;
  karigarName: string;
  employeeCode: string;
  prCode: string;
  // Desktop item-grid columns the API accepts that had no control: without them the operator
  // cannot enter wastage, ghat weight, HUID, counter, MRP or an explicit fine/amount override.
  westPct: string;
  ghtWt: string;
  fineWt: string;
  labourPct: string;
  tblCode: string;
  huid: string;
  mrp: string;
  otherAmount: string;
  discountAmount: string;
  metalAmount: string;
  metal: string;
  orderTagStockAdd: string;
  designImageId: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  otherWt: string;
}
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
const blank = (): Line => ({
  otherWt: '',
  itCode: '', // desktop grids start empty; a demo default posts to the wrong item
  tagNo: '',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '',
  making: '',
  designNo: '',
  itmSize: '',
  lessWt: '',
  lbrPct: '',
  lbrType: '',
  lbrAmt: '',
  othAmt: '',
  bagWt: '',
  westPct: '',
  ghtWt: '',
  fineWt: '',
  labourPct: '',
  tblCode: '',
  huid: '',
  mrp: '',
  otherAmount: '',
  discountAmount: '',
  metalAmount: '',
  metal: '',
  tagGrossWt: '',
  tagNetWt: '',
  ghtPct: '',
  style: '',
  itemLot: '',
  remark: '',
  discountPct: '',
  ghatAmount: '',
  rateWith: '',
  rateType: '',
  tagCost: '',
  karigarNetWt: '',
  karigarTouch: '',
  karigarWestPct: '',
  karigarFine: '',
  karigarName: '',
  employeeCode: '',
  prCode: '',
  orderTagStockAdd: '',
  designImageId: '',
  hallmarkId2: '',
  hallmarkId3: '',
  hallmarkId4: '',
  hallmarkIdWt: '',
  hallmarkId2Wt: '',
  hallmarkId3Wt: '',
  hallmarkId4Wt: '',
});
const n = (v: string) => Number(v || 0);
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
/**
 * P7 dead cells removed, found by scripts/check-dead-cells.mjs.
 *
 * Nine columns were rendered here that the sales writer never reads, so every value an operator typed
 * into them was silently discarded — and the depth metric counted all nine as parity. Five have NO
 * SL_DETL COLUMN AT ALL despite the interface carrying a column comment (ITM_MARGIN, TAG_LBR_PRC,
 * TAG_LBR_RATE, TAG_LBR_AMT, TAG_OTH_AMT), verified against information_schema. `tagSrNo` and
 * `tagType` are server-assigned, `margin` is deliberately server-derived (sales.ts:1866 notes a
 * client-supplied cost would let the margin be manipulated), and `dataTransfer` and
 * `lineDiscountAmount` are read by nothing.
 *
 * The same nine were removed from hallmark-sale earlier; this page was never re-checked, which is why
 * the audit is now a script rather than a habit.
 */
/** TR_SALE:8976/8978 hides the saved ordinal and item-type cells.
 * OLD_SRNO and IT_TYPE remain server-owned; expose neither as a discarded operator edit.
 * The supported metal input below still undergoes the server's ITEM_MAST validation. */
const extendedLineFields: Array<[keyof Line, string]> = [
  ['otherWt', 'Other Wt'],

  ['bagWt', 'Bag Wt'],
  ['tagGrossWt', 'Tag Gross Wt'],
  ['tagNetWt', 'Tag Net Wt'],
  ['ghtPct', 'Ghat %'],
  ['style', 'Style'],
  ['itemLot', 'Item Lot'],
  ['remark', 'Remark'],
  ['discountPct', 'Line Disc %'],
  ['ghatAmount', 'Ghat Amt'],
  ['rateWith', 'Rate With'],
  ['rateType', 'Rate Type'],
  ['tagCost', 'Tag Cost'],
  ['karigarNetWt', 'Karigar Net Wt'],
  ['karigarTouch', 'Karigar Touch'],
  ['karigarWestPct', 'Karigar West %'],
  ['karigarFine', 'Karigar Fine'],
  ['karigarName', 'Karigar'],
  ['employeeCode', 'Line Employee'],
  ['prCode', 'PR Code'],
  ['orderTagStockAdd', 'Order Tag Stock Add'],
  ['designImageId', 'Design Image ID'],
  ['hallmarkId2', 'Hallmark ID 2'],
  ['hallmarkId3', 'Hallmark ID 3'],
  ['hallmarkId4', 'Hallmark ID 4'],
  ['hallmarkIdWt', 'Hallmark ID Wt'],
  ['hallmarkId2Wt', 'Hallmark ID 2 Wt'],
  ['hallmarkId3Wt', 'Hallmark ID 3 Wt'],
  ['hallmarkId4Wt', 'Hallmark ID 4 Wt'],
  ['westPct', 'Wastage %'],
  ['ghtWt', 'Ghat Wt'],
  ['fineWt', 'Fine Wt (override)'],
  ['labourPct', 'Labour % (alt)'],
  ['tblCode', 'Counter'],
  ['mrp', 'MRP'],
  ['otherAmount', 'Other Amt (alt)'],
  ['discountAmount', 'Disc Amt (alt)'],
  ['metalAmount', 'Metal Amt (override)'],
  ['metal', 'Metal (G/S)'],
];
const extendedHeaderFields: Array<[string, string]> = [
  ['cashAc', 'Cash Ac'],
  ['hmChargeAc', 'Hm Charge Ac'],
  ['hmTaxPct', 'Hm Tax Pct'],
  ['kasarAc', 'Kasar Ac'],
  ['oldGoldAc', 'Old Gold Ac'],
  ['rateUnfix', 'Rate Unfix'],
  ['roundAc', 'Round Ac'],
  ['salesAc', 'Sales Ac'],
  ['taxAc', 'Tax Ac'],
  ['tcsAc', 'Tcs Ac'],
  ['tcsAmount', 'Tcs Amount'],
];
const gridCell = (row: number, column: number) => ({
  'data-grid-row': row,
  'data-grid-column': column,
});

export default function SalesEntryPage() {
  const { lcCode, coYear } = useBusinessScope();
  const roundingPolicy = useRoundingPolicy();
  // Desktop posting-account overrides and hallmark/rate-unfix flags the API accepts.
  const [headerExtra, setHeaderExtra] = useState<Record<string, string>>({});
  const router = useRouter();
  const formKeys = desktopGlobalFormKeyActions((href) => router.push(href));
  const [coBook, setCoBook] = useState('');
  const [bookTypes, setBookTypes] = useState<Record<string, string>>({}); // BOOK_DATA.BOOK_TYPE by book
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
  /**
   * P4: `SL_NWT_LOCK` — the desktop makes the sale's net-weight cell read-only when set, so the
   * operator cannot retype a figure the tag or the gross/less computation produced
   * (the same idiom as TR_PURC.cs:7145-7148 `TEXT_PR.ReadOnly = true` for the fine cell).
   * Blank default is 'N' per MS_OPNCOMP.cs, i.e. unlocked.
   */
  const companySettings = useCompanySettings();
  const netWeightLocked = companyFlag(companySettings, 'SL_NWT_LOCK', 'N');
  // G205: ESTMATE_BANK_LOCK (MS_OPNCOMP.cs:953, :1028-1030, blank = 'N').
  const bankLocked = estimateBankLocked(
    companyFlag(companySettings, 'ESTMATE_BANK_LOCK', 'N'),
    bookTypes[coBook],
  );
  // U240: the "Creat New Addres ?" question and the address panel (PanelAdd, TR_SALE.cs:5263-5279).
  const [addressAsk, setAddressAsk] = useState(false);
  const [addressOpen, setAddressOpen] = useState(false);
  const focusFirstTag = () =>
    window.requestAnimationFrame(() => focusGridCell(0, SALE_GRID_COLUMN.tagNo));
  // G108, TR_SALE.cs:14103-14114: a new bill's Employee is 001 unless the employee is mandatory (then blank); with
  // EMP_AS_USER it is the logged-in user's employee (EMP_MAST.USER_NAME, MS_OPNCOMP.cs:1438-1446), blank without one.
  const empAsUser = companyFlag(companySettings, 'EMP_AS_USER', 'N');
  const [userEmp, setUserEmp] = useState<string | null>(null);
  useEffect(() => {
    get<{ employee: { empCode: string } | null }>('/sales/entry-helps')
      .then((r) => setUserEmp(r.employee?.empCode ?? ''))
      .catch(() => setUserEmp(''));
  }, []);
  const defaultEmpCode = empAsUser
    ? (userEmp ?? '')
    : companyFlag(companySettings, 'EMP_CODE_MANDATORY', 'N')
      ? ''
      : '001';
  const settingsLoaded = companySettings != null && (!empAsUser || userEmp != null);
  useEffect(() => {
    if (settingsLoaded && !loadedVchNo) setEmpCode((code) => code || defaultEmpCode);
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
  const [loadedVersion, setLoadedVersion] = useState(''); // N51 (D17): sent on update and delete
  const [err, setErr] = useState('');
  // B100: the bill tax travels by its code; a new bill opens with the book's default and a list that cannot be read
  // says why in the page's message (components/SaleTaxField).
  const tax = useSaleTax({ coBook, coYear, lcCode }, !loadedVchNo, setErr);
  const taxRatePct = tax.pct;
  const orderAdvance = useOrderAdvanceConfirm(); // owner decision 3B
  const printGate = usePrintGate('Sales/Sales Invoice', setErr); // TR_SALE.cs:16248-16254
  const [busy, setBusy] = useState(false);
  const [printDoc, setPrintDoc] = useState(''); // B122: the saved bill's print (BtnPrint_Click)
  const cashRef = useRef<HTMLInputElement>(null);
  const partyFieldRef = useRef<HTMLDivElement>(null);
  const voucherNoRef = useRef<HTMLInputElement>(null);
  const customerNameRef = useRef<HTMLInputElement>(null);
  // Desktop parity: TR_SALE's main item grid (MSG) exposes every operator-typed field as a grid
  // COLUMN, so an operator tabs across ~30 cells per line. Full grid mode promotes the same fields
  // from the per-row panel into real cells; compact stays the default for narrow screens.
  const [fullGrid, setFullGrid] = useState(false);
  const baseItemColumns = SALE_GRID_BASE_COLUMNS;
  const handleItemGridKey = useGridKeyboard({
    rowCount: lines.length,
    columnCount: extendedGridColumnCount(fullGrid, baseItemColumns, extendedLineFields.length),
    onAppendRow: () => setLines((current) => [...current, blank()]),
    onRemoveRow: (row) => {
      if (!window.confirm('Remove this item row?')) return false;
      setLines((current) =>
        current.length === 1 ? [blank()] : current.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => cashRef.current?.focus(),
  });

  // Lbr% re-derives Making/g only when it changes (TR_SALE.cs:10999-11021).
  const editLine = (l: Line, k: keyof Line, v: string): Line => {
    let next = wp26.keepFine(editSaleGridRow(l, k, v, roundingPolicy), k);
    if (k === 'lbrType') next = { ...next, lbrTypeFromCompany: false }; // the operator's own column 25
    // U209, TR_SALE.cs:10440, :10482: a Gross or Ls Wt edit sets Net Wt = Gross - Ls Wt.
    const net = derivedNetWt(next, String(k));
    if (net !== undefined && net !== next.netWt)
      next = wp26.keepFine(editSaleGridRow(next, 'netWt', net, roundingPolicy), 'netWt');
    return next;
  };
  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? editLine(l, k, v) : l)));

  // U209: the row the cursor is on; the Print Name box and the stone grid show that row.
  const [activeRow, setActiveRow] = useState(0);
  const printNameRef = useRef<HTMLInputElement>(null);
  const focusGridCell = (row: number, column: number): boolean => {
    const el = document.querySelector<HTMLInputElement>(
      `[data-grid-row="${row}"][data-grid-column="${column}"] input:not([readonly]), [data-grid-row="${row}"][data-grid-column="${column}"] select`,
    );
    if (!el) return false;
    el.focus();
    if (el instanceof HTMLInputElement) el.select();
    return true;
  };
  // U209, TR_SALE.cs:12959-12968: an item found in the Item cell fills a blank Print Name with its name and the cursor
  // goes to the Print Name box. A pick that lands after the operator left the cell moves nothing.
  const itemPicked = (i: number, picked: Record<string, unknown>) => {
    const name = String(picked.name ?? '');
    setLines((ls) => ls.map((l, j) => (j === i && !l.remark ? { ...l, remark: name } : l)));
    const active = document.activeElement;
    if (active?.closest(`[data-grid-row="${i}"][data-grid-column="${SALE_GRID_COLUMN.itCode}"]`)) {
      setActiveRow(i);
      window.requestAnimationFrame(() => {
        printNameRef.current?.focus();
        printNameRef.current?.select();
      });
    }
  };
  // U209, CommPassTotal_Idtl (TR_SALE.cs:8610-8640): the stone rows' totals write Ls Wt / Net Wt, KrNwt and Oth Amt.
  const applyStones = (i: number, stones: SaleStone[]) =>
    setLines((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;
        let next: Line = { ...l, stones, stonesEdited: true };
        const totals = saleStoneTotals(stones, l.grossWt);
        if (totals.lessWt !== undefined) next = editLine(next, 'lessWt', totals.lessWt);
        if (totals.karigarNetWt !== undefined)
          next = { ...next, karigarNetWt: totals.karigarNetWt };
        if (totals.othAmt !== undefined) next = editLine(next, 'othAmt', totals.othAmt);
        return next;
      }),
    );

  // B35/B36: a picked tag fills its row from GET /sales/tag-scan (TR_SALE.cs:12487-12640), priced from the day's rate.
  async function scanTag(i: number, picked: Record<string, unknown>) {
    const tagNo = String(picked.code ?? picked.TAG_NO ?? '');
    // U238, TR_SALE.cs:12431-12440: a tag already on another row of the bill is refused at once.
    if (saleDuplicateTag(lines, i, tagNo)) {
      window.alert('Duplicate Tag No');
      setLines((ls) => ls.map((x, j) => (j === i ? { ...x, tagNo: '' } : x)));
      return;
    }
    const serial =
      picked.VCH_SRNO == null ? '' : `&vchSrno=${encodeURIComponent(String(picked.VCH_SRNO))}`;
    try {
      const scan = await get<SaleTagScanCells>(
        `/sales/tag-scan?tagNo=${encodeURIComponent(tagNo)}${serial}&vchDate=${encodeURIComponent(vchDate)}`,
      );
      // U209: the tag's own stone rows show in the stone grid (TR_SALE.cs:12683-12712).
      setLines((ls) =>
        ls.map((x, j) =>
          j === i
            ? {
                ...applySaleTagScan(x, scan, roundingPolicy),
                stones: (scan.stones ?? []) as SaleStone[],
                stonesFromTag: true,
                stonesEdited: false,
              }
            : x,
        ),
      );
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    }
  }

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
    const net = lineNetAmount({
      metal: r.metalAmount,
      labour: r.labourAmount,
      other: r.otherAmount,
    });
    return {
      fine: r.fineWt,
      metal: r.metalAmount,
      mk: r.netLabourAmount,
      labour: r.labourAmount,
      net,
    };
  };
  const lineNet = lines.reduce((s, l) => s + calc(l).net, 0);
  // G102: the item portion previews with the same arithmetic and company rounding policy the server posts.
  const itemTotals = billTotals(
    {
      lineNetTotal: lineNet,
      discountAmount: n(discountAmount),
      taxRatePct: n(taxRatePct),
      interState,
    },
    roundingPolicy,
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
  const hmAmt = n(hmCharge);
  const tdsOn = companyFlag(companySettings, 'SL_TDS_TAX', 'N');
  const rofOn = !tdsOn && !headerExtra.rateUnfix; // row 4 is TDS under SL_TDS_TAX; an unfixed sale refuses it
  const { total: totalPrev, ...bill } = saleBillTotal(
    itemTotals,
    hmAmt,
    [tdsPct, taxRatePct, tcsPct, rofOn ? roundOff : ''].map(n),
    tdsOn,
    roundingPolicy.roundBillTotal,
  );
  const kasarAmt = n(kasar);
  const paid = r2(n(cashAmt) + n(cardAmt) + n(upiAmt) + n(chequeAmt) + oldGoldVal);
  const balanceDue = r2(totalPrev - paid - kasarAmt - n(ordAmt) - n(currentAdjustmentAmount)); // TR_SALE.cs:19390
  const walkInCash = linked.walkInCash({
    ...{ total: totalPrev, advance: n(ordAmt), kasar: kasarAmt, upi: n(upiAmt) },
    digits: companyFlag(companySettings, 'ALL_ROF_REMOVE', 'N') ? 2 : 0,
  });
  // TR_SALE.cs:19125-19150: the walk-in cash is the desktop's own figure; what the operator had comes back after.
  // A reopened sale's stored cash is grossed up by the old metal, so it comes back blank rather than restored.
  const cashBefore = useRef<{ cash: string; paid: string } | null>(null);
  const reopened = useRef(false);
  useEffect(() => {
    const fresh = reopened.current;
    reopened.current = false;
    if (walkInCash) {
      cashBefore.current ??= fresh ? { cash: '', paid: '' } : { cash: cashAmt, paid: cashPaid };
      setCashAmt(String(walkInCash.cash));
      setCashPaid(walkInCash.paid ? String(walkInCash.paid) : '');
    } else if (cashBefore.current) {
      setCashAmt(cashBefore.current.cash);
      setCashPaid(cashBefore.current.paid);
      cashBefore.current = null;
    }
  }, [walkInCash?.cash, walkInCash?.paid, loadedVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  function newSale() {
    setPrintDoc('');
    setActiveRow(0);
    setAddressAsk(false);
    setAddressOpen(false);
    setLoadedVchNo('');
    setLoadedVersion('');
    // B38: back to the book's next number (written again by the effect when it is read anew).
    setVoucherLookup(loadedVchNo ? '' : nextNo);
    setResult(null);
    setErr('');
    setVchDate(todayLocal());
    setRefNo('');
    setAcCode('WALKIN');
    setAcName('');
    tax.reset();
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
    setTcsCode('');
    setTdsCode('');
    setTdsPct('');
    setCardAc('');
    setBankAc('');
    setChequeNo('');
    setBankName('');
    setCardCommissionAmount('');
    setCashPaid('');
    setCurrentAdjustmentAmount('');
    setSchemeAc('');
    setSchemeAmount('');
    setPointValue('');
    setAddress1('');
    setAddress2('');
    setAddress3('');
    setCity('');
    setMobile('');
    apr.reset();
    setDescription('');
    setOrnamentIssued(true);
    setOgRows([]);
    linked.reset();
    cashBefore.current = null;
    setResidual(wp26.emptySaleResidual());
    setLines([blank()]);
  }

  // Zoom from a report (Reports > Sales Report): /txn/sales?vchNo=&coBook=&lcCode= opens that voucher.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const vchNo = q.get('vchNo');
    const book = q.get('coBook');
    if (!vchNo || !book) return;
    setVoucherLookup(vchNo);
    void openSale({ coBook: book, coYear, lcCode: q.get('lcCode') || lcCode, vchNo });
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
    identity: Pick<VoucherIdentity, 'coBook' | 'coYear' | 'lcCode' | 'vchNo'>,
  ): Promise<boolean> {
    const vchNo = identity.vchNo.trim();
    if (!vchNo || !identity.coBook) return false;
    if (identity.coBook !== coBook) setCoBook(identity.coBook);
    setBusy(true);
    setErr('');
    try {
      const view = await get<any>(
        `/sales/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(identity.coBook)}&coYear=${encodeURIComponent(identity.coYear || coYear)}&lcCode=${encodeURIComponent(identity.lcCode || lcCode)}`,
      );
      setLoadedVchNo(String(view.voucherNo));
      setLoadedVersion(String(view.version ?? ''));
      setVoucherLookup(String(view.voucherNo));
      setResult(null);
      setVchDate(String(view.vchDate));
      setRefNo(String(view.billNo ?? ''));
      setAcCode(String(view.acCode ?? ''));
      setAcName(String(view.acName ?? ''));
      tax.load(view);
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
      const loadedLines = (view.lines ?? []).map(wp26.saleLineFromView) as Line[];
      setLines(loadedLines.length ? loadedLines : [blank()]);
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (tVchNo_KeyDown, TR_SALE.cs:17068-17096).
  // B38: the book's next number in the Voucher No box of a new entry (TR_SALE.cs:14197-14208).
  const readNext = useNextVoucherNo('SL_DATA', coBook, !!loadedVchNo, result?.vchNo);
  // Right after a save the hook still holds the number that save took until it reads the book again.
  const nextNo = readNext && !(result && Number(readNext) === Number(result.vchNo)) ? readNext : '';
  // B38: CLEAR_DATA writes that number INTO Voucher No (tVchNo.Text, TR_SALE.cs:14197-14208), on open and after every save,
  // New and Delete; a number the operator typed stays.
  const writtenNo = useRef('');
  useEffect(() => {
    if (loadedVchNo || !nextNo) return;
    setVoucherLookup((current) =>
      current.trim() === '' || current === writtenNo.current ? nextNo : current,
    );
    writtenNo.current = nextNo;
  }, [nextNo, loadedVchNo]);
  // The next number is no saved bill: Enter on it is the new entry (DISPLAY_DATA finds none and moves on).
  const isNextNumber = (vchNo: string) =>
    !loadedVchNo && !!nextNo && Number(vchNo) === Number(nextNo);
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) =>
      isNextNumber(vchNo) ? Promise.resolve(true) : openSale({ coBook, coYear, lcCode, vchNo }),
    fresh: newSale,
  });

  /** BtnPrint_Click after a save: needs the print right ("You Have No Print Rights....."). */
  async function printSaved(vchNo: string) {
    setPrintDoc('');
    if (!printGate.canPrint) {
      setErr('You Have No Print Rights.....');
      return;
    }
    try {
      const { blob } = await getDownload(
        `/sales/invoice?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&vchNo=${encodeURIComponent(vchNo)}&format=html&copy=O`,
      );
      setPrintDoc(await blob.text());
    } catch {
      setPrintDoc('');
    }
  }

  async function removeLoadedSale() {
    // U119, TR_SALE.cs:16299-16392: the desktop's Yes/No, then "Delete Success." and CLEAR_DATA, Voucher No focused.
    if (!loadedVchNo || !window.confirm('Are You Sure To Delete This Voucher now?')) return;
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setResult(null);
    setBusy(true);
    try {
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
        interState,
        discountAmount: discountAmount ? Number(discountAmount) : undefined,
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
        cashPaid: cashPaid ? n(cashPaid) : undefined,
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
        cashAmt: cashAmt ? n(cashAmt) : undefined,
        cardAmt: cardAmt ? n(cardAmt) : undefined,
        upiAmt: upiAmt ? n(upiAmt) : undefined,
        chequeAmt: chequeAmt ? n(chequeAmt) : undefined,
        oldGold: oldGold.length ? oldGold : undefined,
        linkedOldPurchase: linkedBody,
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
        tcsAmount: headerExtra.tcsAmount || undefined,
        ...wp26.saleResidualBody(residual),
        lines: lines
          .filter((l) => l.itCode && (l.netWt || l.rate))
          .map((l) => ({
            // U209: an edited stone grid goes as typed; a scanned tag's own rows the writer reads from BAR_IDTL.
            stones: l.stonesEdited
              ? saleStonesForSave(l.stones, l.vchSrno)
              : l.stonesFromTag
                ? undefined
                : l.stones,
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
              l.rateWith ||
              String(companySetting(companySettings, 'SL_AMT_TYPE') ?? '') ||
              undefined,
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
            metalAmount: wp26.cell(l.metalAmount),
            metal: l.metal === 'S' ? ('S' as const) : l.metal === 'G' ? ('G' as const) : undefined,
            ...saleGridRowLabour(l, companyLabourType),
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
      linked.saved(saved, !!linkedBody);
      // B122, TR_SALE.cs:16263-16264: after the save CLEAR_DATA, then BtnPrint_Click. The form starts the next bill
      // (Voucher No shows the next number) and the saved bill's print shows in the page.
      newSale();
      // The next number arrives when the book is read again (the effect above writes it into the empty box).
      setVoucherLookup('');
      writtenNo.current = '';
      setResult(saved);
      void printSaved(String(saved.vchNo).padStart(5, '0'));
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <FormKeyHints actions={formKeys} />
      <RateTicker />
      <PartyBalance acCode={acCode} />
      <form onSubmit={submit}>
        <VoucherChrome
          title="Sales Invoice"
          vchNo={loadedVchNo ? Number(loadedVchNo) : nextNo || (result?.vchNo ?? null)}
          date={vchDate}
          onDateChange={setVchDate}
          dateInputRef={numberKeys.dateRef}
          refNo={refNo}
          onRefNoChange={setRefNo}
          saving={busy}
          // U102: the bar's Save is the screen's only one (TR_SALE.cs:4877-4936, one BtnSave).
          saveLabel={loadedVchNo ? 'Update Invoice' : 'Save Invoice'}
          onExit={() => router.back()}
          onPrint={
            loadedVchNo
              ? () =>
                  printGate.open(
                    `/api/sales/invoice?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&vchNo=${encodeURIComponent(loadedVchNo)}&format=html&copy=O`,
                  )
              : undefined
          }
        />
        <div className="panel">
          <div className="row">
            <div className="field">
              <label>Voucher No</label>
              <input
                ref={voucherNoRef}
                aria-label="Voucher No"
                value={voucherLookup}
                onChange={(e) => setVoucherLookup(e.target.value)}
                onKeyDown={numberKeys.onKeyDown}
                placeholder={nextNo || '00001'}
              />
            </div>
            <button type="button" className="ghost" disabled={busy} onClick={loadSale}>
              Load
            </button>
            <VoucherNumberNote note={numberKeys.note} />
            {loadedVchNo && (
              <span className="msg ok" data-testid="sales-loaded">
                Loaded #{loadedVchNo}
              </span>
            )}
            {loadedVchNo && (
              <button type="button" className="danger" disabled={busy} onClick={removeLoadedSale}>
                Delete
              </button>
            )}
            <button type="button" className="ghost" disabled={busy} onClick={newSale}>
              New
            </button>
            <div className="field">
              <label>Book</label>
              {/* Desktop "Sales" opens with CurBookHelp("SALES") (MDI_FORM.cs:7918-7919), and the
                  writer refuses any other MAIN_BOOK, so only SALES books are offered. */}
              <BookSelect
                value={coBook}
                onChange={setCoBook}
                preferred="SAL"
                mainBooks={SALE_MAIN_BOOKS}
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
              <label>Location</label>
              <input value={lcCode} readOnly />
            </div>
            <div className="field" ref={partyFieldRef}>
              <label>Party (AC_CODE)</label>
              <PartyPicker
                // B142: TR_SALE's own party help (PanNo, no loans-and-advances group outside Standard).
                searchPath={SALE_PARTY_PATH}
                value={acCode}
                onChange={setAcCode}
                resolveTypedCode
                advanceOnPick={false}
                onPick={(r) => {
                  // U118, TR_SALE.cs:17835-17843: from the party the cursor goes to the grid's first cell; a cash party
                  // (00045, 00040, 00100) types its name first.
                  // A pick in the party help keeps the cursor in the code box (:17746-17768); only Enter on a code moves on.
                  if (
                    partyFieldRef.current?.contains(document.activeElement) &&
                    !document.activeElement?.closest('[role="dialog"]')
                  )
                    setTimeout(() =>
                      saleFreeNameAccount(r.code)
                        ? customerNameRef.current?.focus()
                        : document
                            .querySelector<HTMLInputElement>(
                              `[data-grid-row="0"][data-grid-column="${SALE_GRID_COLUMN.tagNo}"] input`,
                            )
                            ?.focus(),
                    );
                  setAcName(String(r.name || ''));
                  setAddress1(String(r.AC_ADD1 ?? ''));
                  setAddress2(String(r.AC_ADD2 ?? ''));
                  setAddress3(String(r.AC_ADD3 ?? ''));
                  setCity(String(r.AC_CITY ?? ''));
                  setMobile(String(r.AC_MOBILE ?? ''));
                  if (r.AC_GST_TYPE) setInterState(String(r.AC_GST_TYPE) !== 'L');
                }}
              />
            </div>
            <SaleApprovalImport
              apr={apr}
              party={{ setAcCode, setAcName, setInterState }}
              blank={blank}
              onLines={setLines}
            />
            <div className="field">
              <label>Customer Name</label>
              <input
                ref={customerNameRef}
                value={acName}
                onChange={(e) => setAcName(e.target.value)}
                onKeyDown={(e) => {
                  // U240, tAcName_KeyDown (TR_SALE.cs:19573-19596): on a free-name party, Enter asks "Creat New Addres ?"
                  // (No by default); Yes opens the address panel on its first line, No goes to the first Tag cell.
                  if (e.key !== 'Enter' || !saleFreeNameAccount(acCode)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setAddressAsk(true);
                }}
              />
            </div>
            <SaleNewAddressQuestion
              open={addressAsk}
              onAnswer={(yes) => {
                setAddressAsk(false);
                if (yes) setAddressOpen(true);
                else focusFirstTag();
              }}
            />
            <SaleTaxField tax={tax} />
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
          </div>
        </div>

        <SaleAddressPanel
          open={addressOpen}
          value={{ address1, address2, address3, city, mobile }}
          onChange={(key, value) =>
            ({
              address1: setAddress1,
              address2: setAddress2,
              address3: setAddress3,
              city: setCity,
              mobile: setMobile,
            })[key](value)
          }
          onDone={() => {
            setAddressOpen(false);
            focusFirstTag();
          }}
        />
        <div className="panel">
          <h2>Settlement</h2>
          <div className="row">
            <div className="field">
              <label>Cash ₹</label>
              <input
                ref={cashRef}
                data-testid="sales-cash"
                value={cashAmt}
                onChange={(e) => setCashAmt(e.target.value)}
              />
            </div>
            <SaleSettlementAmount
              label="Card ₹"
              kind="card"
              amount={cardAmt}
              onAmount={setCardAmt}
              account={cardAc}
              onAccount={setCardAc}
              accountLabel="Card A/c"
              locked={bankLocked}
            />
            <div className="field">
              <label>UPI ₹</label>
              <input value={upiAmt} onChange={(e) => setUpiAmt(e.target.value)} />
            </div>
            <SaleSettlementAmount
              label="Cheque ₹"
              kind="cheque"
              amount={chequeAmt}
              onAmount={setChequeAmt}
              account={bankAc}
              onAccount={setBankAc}
              accountLabel="Cheque Bank A/c"
              locked={bankLocked}
            />
            <div className="field">
              <label>Hallmark chg ₹</label>
              <input value={hmCharge} onChange={(e) => setHmCharge(e.target.value)} />
            </div>
            <div className="field">
              <label>TCS %</label>
              <input value={tcsPct} onChange={(e) => setTcsPct(e.target.value)} />
            </div>
            <div className="field">
              <label>Kasar ₹</label>
              <input value={kasar} onChange={(e) => setKasar(e.target.value)} />
            </div>
            <SaleOrderAdvanceField
              ordNo={ordNo}
              ordAmt={ordAmt}
              onOrdNo={setOrdNo}
              onOrdAmt={setOrdAmt}
              onOrdBook={setOrdBook}
              onError={setErr}
            />
            <div className="field">
              <label>CR Days</label>
              <input
                value={crDays}
                onChange={(e) => setCrDays(e.target.value)}
                placeholder="credit days"
              />
            </div>
            <div className="field">
              <label>Employee</label>
              {/* tEmpCode_KeyDown (TR_SALE.cs:17877-17920): a code EMP_MAST does not have, blank included, opens the employee help (B141). */}
              <LookupPicker
                entity="employees"
                value={empCode}
                onChange={setEmpCode}
                ariaLabel="Employee"
                required
              />
            </div>
          </div>
        </div>

        <div className="panel">
          <details>
            <summary>Desktop settlement and invoice fields</summary>
            <div className="row" style={{ marginTop: 10 }}>
              {[
                ['Discount %', discountPct, setDiscountPct],
                ['TCS Code', tcsCode, setTcsCode],
                ['TDS Code', tdsCode, setTdsCode],
                ['TDS %', tdsPct, setTdsPct],
                ...(rofOn ? [['Round Off', roundOff, setRoundOff]] : []),
                ['Cheque No', chequeNo, setChequeNo],
                ['Bank Name', bankName, setBankName],
                ['Card Commission', cardCommissionAmount, setCardCommissionAmount],
                ['Cash Paid', cashPaid, setCashPaid],
                ['Current Adjustment', currentAdjustmentAmount, setCurrentAdjustmentAmount],
                ['Scheme A/c', schemeAc, setSchemeAc],
                ['Scheme Amount', schemeAmount, setSchemeAmount],
                ['Point Value', pointValue, setPointValue],
                ['Address 1', address1, setAddress1],
                ['Address 2', address2, setAddress2],
                ['Address 3', address3, setAddress3],
                ['City', city, setCity],
                ['Mobile', mobile, setMobile],
                ['Description', description, setDescription],
              ].map(([label, value, setter]) => (
                <div className="field" key={String(label)}>
                  <label>{String(label)}</label>
                  <input
                    value={String(value)}
                    onChange={(e) => (setter as (value: string) => void)(e.target.value)}
                  />
                </div>
              ))}
              <SaleTdsAmount amount={bill.tdsAmt} />
              <div className="field">
                <label>Ornament Issued</label>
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
        </div>

        {/* A T book takes old metal through the linked purchase only; rows moved over by a transfer stay visible. */}
        {(!taxInvoiceBook || ogRows.length > 0) && (
          <SaleOldGoldGrid rows={ogRows} setRows={setOgRows} todayRates={todayRates} />
        )}

        {orderAdvance.node}
        <SaleResidualPanel
          value={residual}
          onChange={(next, t) => {
            setResidual(next);
            if (next.upiRows.length) setUpiAmt(String(t.upi));
            if (next.creditNotes.length) setCurrentAdjustmentAmount(String(t.credit));
            if (next.orders.length) {
              setOrdNo('');
              setOrdAmt(String(t.advance));
            }
          }}
        />
        <SalePrintChoice coBook={coBook} coYear={coYear} lcCode={lcCode} vchNo={loadedVchNo} />
        <div className="panel">
          <h2>Totals</h2>
          <div className="tiles">
            {[
              ['Net', lineNet],
              ['Discount', n(discountAmount)],
              ['Taxable', taxable],
              [`Tax ${taxRatePct}%`, taxPrev],
              ['Hallmark', hmAmt + bill.hmTax],
              ['TCS', bill.tcsAmt],
              ['Total', totalPrev],
              ['Cash', n(cashAmt)],
              ['Card', n(cardAmt)],
              ['UPI', n(upiAmt)],
              ['Cheque', n(chequeAmt)],
              ['Old Gold/Silver', oldGoldVal],
              ['Kasar', kasarAmt],
              ['Balance Due', balanceDue],
            ].map(([k, v]) => (
              <div className="tile" key={String(k)}>
                <div className="muted">{k}</div>
                <div
                  className="big kpi"
                  style={
                    k === 'Balance Due'
                      ? { color: Number(v) > 0 ? 'var(--err)' : 'var(--ok)' }
                      : undefined
                  }
                >
                  {Number(v).toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
          {linked.node}
        </div>

        <div className="panel" style={{ overflow: 'auto' }}>
          <div className="toolbar" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Items</h2>
            <span className="spacer" />
            <GridModeToggle
              full={fullGrid}
              setFull={setFullGrid}
              extendedCount={extendedLineFields.length}
              testId="sales-grid-mode"
            />
          </div>
          {/* U209: the desktop grid's column and Enter order (components/SaleItemsGrid). */}
          <SaleItemsGrid
            lines={lines}
            calc={calc}
            setLine={(i, key, value) => setLine(i, key, value)}
            onRemove={(i) => setLines((ls) => ls.filter((_, j) => j !== i))}
            onTagPick={(i, r) => void scanTag(i, r)}
            onItemPick={itemPicked}
            onGrossEnter={(i) => {
              setActiveRow(i);
              const at = lines[i]?.stones?.length ?? 0;
              window.requestAnimationFrame(() => focusSaleStoneCell(at));
            }}
            onRowFocus={setActiveRow}
            onLbrPctBlur={(l) => void warnMinLabour(l)}
            netWeightLocked={netWeightLocked}
            companyLabourType={companyLabourType}
            extendedHeader={<ExtendedHeaderCells full={fullGrid} fields={extendedLineFields} />}
            extendedBody={(l, i) => (
              <ExtendedBodyCells
                full={fullGrid}
                fields={extendedLineFields}
                line={l}
                row={i}
                baseColumns={baseItemColumns}
                setValue={(row, key, value) => setLine(row, key, value)}
                cellProps={gridCell}
              />
            )}
            columnCount={extendedGridColumnCount(
              fullGrid,
              baseItemColumns,
              extendedLineFields.length,
            )}
            onAppendRow={() => setLines((current) => [...current, blank()])}
            onKeyDown={handleItemGridKey}
          />
          {/* U209: the Print Name box under the grid (tItDesc, column 75 = ITM_REMARK, TR_SALE.cs:19656-19665). */}
          <div className="row" style={{ marginTop: 6 }}>
            <div className="field">
              <label htmlFor="sales-print-name">Print Name</label>
              <input
                id="sales-print-name"
                ref={printNameRef}
                aria-label="Print Name"
                style={{ width: 260 }}
                value={lines[activeRow]?.remark ?? ''}
                onChange={(e) => setLine(activeRow, 'remark', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  focusGridCell(activeRow, SALE_GRID_COLUMN.designNo);
                }}
              />
            </div>
          </div>
          {lines[activeRow] ? (
            <SaleStoneGrid
              line={activeRow + 1}
              stones={lines[activeRow]?.stones ?? []}
              onChange={(stones) => applyStones(activeRow, stones)}
              onExit={() =>
                focusGridCell(activeRow, SALE_GRID_COLUMN.netWt) ||
                focusGridCell(activeRow, SALE_GRID_COLUMN.rate)
              }
            />
          ) : null}
          <details style={{ marginTop: 8 }}>
            <summary>Desktop posting accounts and flags</summary>
            <div className="row">
              {extendedHeaderFields.map(([key, label]) => (
                <div className="field" key={key}>
                  <label>{label}</label>
                  <input
                    value={headerExtra[key] ?? ''}
                    onChange={(e) => setHeaderExtra((h) => ({ ...h, [key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
          </details>
          {!fullGrid &&
            lines.map((line, index) => (
              <details key={`line-extra-${index}`} style={{ marginTop: 8 }}>
                <summary>Item row {index + 1} desktop fields</summary>
                <div className="row">
                  {extendedLineFields.map(([key, label]) => (
                    <div className="field" key={String(key)}>
                      <label>{label}</label>
                      <input
                        value={String(line[key] ?? '')}
                        onChange={(e) => setLine(index, key, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </details>
            ))}
          <div className="toolbar" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="ghost"
              onClick={() => setLines((ls) => [...ls, blank()])}
            >
              + Add line
            </button>
            <span className="spacer" />
            <span className="muted" style={{ marginRight: 16 }}>
              Taxable ₹{taxable.toLocaleString('en-IN')} · Tax ₹{taxPrev.toLocaleString('en-IN')} ·{' '}
              <b>Total ₹{totalPrev.toLocaleString('en-IN')}</b>
            </span>
          </div>
        </div>
      </form>

      {err && <div className="msg err">{err}</div>}
      {result && (
        <div className="panel">
          <div className="msg ok">Saved — Voucher #{result.vchNo}</div>
          <div className="toolbar">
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
                    {result.billProfit.lines.filter((l) => l.basis === 'none').length} line(s) have
                    no cost basis and are excluded
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {printDoc && (
        <div className="panel">
          <iframe
            title="Sales Invoice print"
            data-testid="sales-saved-print"
            srcDoc={printDoc}
            style={{ width: '100%', height: 360, border: '1px solid #ccc' }}
          />
        </div>
      )}
      <VoucherList
        table="SL_DATA"
        book={coBook}
        deleteBase="/sales"
        onLoad={(_vchNo, identity) => void openSale(identity)}
        openKey={numberKeys.listKey}
        printHref={(v) =>
          `/api/sales/invoice?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&vchNo=${encodeURIComponent(v)}&format=html&copy=O`
        }
        reloadKey={result?.vchNo}
        canPrint={printGate.canPrint}
      />
    </div>
  );
}
