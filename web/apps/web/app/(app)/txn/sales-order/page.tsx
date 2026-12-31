'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import { closeToHome } from '../../../../lib/keptScreens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useNoFirstQuestion } from '../../../../components/useNoFirstQuestion';
import { ActionBar } from '../../../../components/ActionBar';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useIdempotencyKey } from '../../../../lib/idempotencyKey';
import { PartyPicker } from '../../../../components/LookupPicker';
import { BookSelect } from '../../../../components/BookSelect';
import { useBusinessScope, useEditionCode } from '../../../../components/BusinessScope';
import { userRequestOffered } from '../../../../lib/userRequestGate';
import { SalesOrderItemGrid } from '../../../../components/SalesOrderItemGrid';
import { SalesOrderRecentList } from '../../../../components/SalesOrderRecentList';
import { SalesOrderRowSpecs } from '../../../../components/SalesOrderRowSpecs';
import { SalesOrderRowStrip } from '../../../../components/SalesOrderRowStrip';
import {
  SalesOrderNewPicture,
  useNewOrderPictures,
} from '../../../../components/SalesOrderNewPicture';
import { renumberNotice } from '../../../../lib/voucherRenumber';
import { SalesOrderStones } from '../../../../components/SalesOrderStones';
import {
  blank,
  blankOrderHeader,
  hydrateSalesOrder,
  salesOrderPayload,
  salesOrderQuery,
  setSalesOrderCell,
  salesOrderLineNet,
  salesOrderRowKept,
  selectSalesOrderDesign,
  upiTotal,
  type Row,
  type UpiRow,
} from '../../../../lib/salesOrderForm';
import { SalesOrderUpiGrid } from '../../../../components/SalesOrderUpiGrid';
import { SalesOrderOldMetalGrid } from '../../../../components/SalesOrderOldMetalGrid';
import { oldMetalGridTotals, type OldMetalRow } from '../../../../lib/salesOrderOldMetal';
import { OrderImagePanel } from '../../../../components/OrderImagePanel';
import { useLinkedOldPurchase } from '../../../../components/LinkedOldPurchaseModal';
import {
  SalesOrderTotals,
  focusOrderCell,
  focusSave,
} from '../../../../components/SalesOrderTotals';
import {
  newRowDefaults,
  hiddenOrderColumns,
  isOrderCounter,
  NEW_ADDRESS_QUESTION,
  openingDetails,
  openingHeader,
  type OrderOpening,
  parseOrderColumns,
  parseOrderTaxes,
  type OrderColumn,
  type OrderTax,
  type OrderTaxes,
} from '../../../../lib/salesOrderEntry';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { VoucherHelp } from '../../../../components/VoucherHelp';
import { ContraStepButtons } from '../../../../components/ContraStepButtons';
import { VoucherList } from '../../../../components/VoucherList';
import { UserRequestDialog } from '../../../../components/UserRequestDialog';
import { useNumberAfterSave } from '../../../../lib/useNumberAfterSave';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { round, type SalesOrderDesignOption } from '@datacare/core';
import {
  applyOrderTagScan,
  orderDuplicateTag,
  priceOrderTagRow,
} from '../../../../lib/salesOrderTagScan';
import {
  applyOrderStoneTotals,
  leaveSalesOrderCell,
  walkHiddenOrderCells,
} from '../../../../lib/salesOrderRowCalc';
import { orderDayRate } from '../../../../lib/orderDayRate';
import { PartyBalance } from '../../../../components/PartyBalance';
import { SalesOrderDetails } from '../../../../components/SalesOrderDetails';
import { SalesOrderHeaderField } from '../../../../components/SalesOrderHeaderField';
import { useOrderEscape } from '../../../../lib/salesOrderEscape';
import { openDocument } from '../../../../lib/openDocument';
import { PrintMenu } from '../../../../components/WholesalePrintBar';
import { usePrintGate } from '../../../../lib/formRights';
import { confirmVoucherDelete, deleteFactsOf } from '../../../../lib/voucherRefusal';
import type { SaleTagScanCells } from '../../../../lib/saleTagScan';
import {
  SalesOrderDesignPicker,
  SalesOrderDesignPreview,
} from '../../../../components/SalesOrderDesignPicker';
import { VoucherDayTime } from '../../../../components/VoucherDayTime';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';

const NO_COLUMNS: OrderColumn[] = [];
const r2 = (x: number) => round(x, 2);
/** The row cells the grid shows (U222); the specifications section shows the others. */
const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** BtnExit, BtnPrint and BtnCancel (TR_SALE_ORD.cs:8890, :9787, :9937; SOR-164). */
const UPI_CHANGED = 'Please First Save Voucher... Because Upi Entery is Change In Upi Form...';

function SalesOrderPage() {
  const { del, post, postCommand, put } = useScreenApi();
  const router = useRouter();
  const noFirst = useNoFirstQuestion();
  const scope = useBusinessScope();
  const command = useIdempotencyKey();
  const [coBook, setCoBook] = useState('');
  const [labourPolicy, setLabourPolicy] = useState<{
    scope: string;
    includesGhat: boolean;
    rateDecimals: number;
    /** CO_SET.SL_AMT_TYPE: the weight the metal rate multiplies (N196, G205). */
    itemAmountType?: string;
    fiscalOpeningDate?: string;
    fiscalClosingDate?: string;
  } | null>(null);
  /** B210: the book's tax heads and a new order's tax; U222: a new row's LType (MsLbrType). */
  const [entryDefaults, setEntryDefaults] = useState<{
    scope: string;
    taxes: OrderTaxes | null;
    labourType: string;
    /** COL_MAST SALE_ORDER and TAG_IDTL: captions and hidden columns of the two grids. */
    columns: OrderColumn[];
    stoneColumns: OrderColumn[];
    upiTypes: string[];
    opening?: OrderOpening;
    tagLookup: boolean;
  } | null>(null);
  const entryDefaultsRef = useRef(entryDefaults);
  entryDefaultsRef.current = entryDefaults;
  const taxTouched = useRef(false);
  const orderDetails = useRef<HTMLDetailsElement>(null);
  const taxSelect = useRef<HTMLSelectElement>(null);
  /** CommPassAdd (TR_SALE_ORD.cs:5537-5558): a new row's LType is MsLbrType and its RtFix 'N'. */
  const newRow = useCallback((srNo: number): Row => {
    const row = blank(srNo);
    const labourType = entryDefaultsRef.current?.labourType;
    return newRowDefaults(row, labourType);
  }, []);
  const [f, setF] = useState(blankOrderHeader);
  const headerDirty = useRef(new Set<string>());
  const [selection, setSelected] = useState<{
    voucherNo: string;
    version: string;
    scope: string;
    blocked?: string;
    original: Record<string, any>;
  } | null>(null);
  const [voucherLookup, setVoucherLookup] = useState('');
  /** SOR-005: the number is read-only until a double click, and again after a clear (TR_SALE_ORD.cs:8388). */
  const [numberOpen, setNumberOpen] = useState(false);
  const pictures = useNewOrderPictures();
  const clearPictures = pictures.clear;
  const [listError, setListError] = useState('');
  const scopeQuery = salesOrderQuery(scope, coBook);
  const selected = selection?.scope === scopeQuery ? selection : null;
  /** The form holds a new order (no saved order loaded). */
  const freshRef = useRef(true);
  freshRef.current = !selection;
  const [editorScope, setEditorScope] = useState(scopeQuery);
  const editorCurrent = editorScope === scopeQuery;
  const scopeRef = useRef(scopeQuery);
  scopeRef.current = scopeQuery;
  const listRequest = useRef(0);
  const documentRequest = useRef(0);
  const [rows, setRenderedRows] = useState<Row[]>([blank(1)]);
  const parentSequence = useRef(1);
  const childSequences = useRef(new Map<string, number>());
  const appendRow = () => setRows((current) => [...current, newRow(++parentSequence.current)]);
  const rowsRef = useRef(rows);
  // Input/change/blur events can run before React paints the next row snapshot. Apply each
  // update to the latest queued rows so a cell commit cannot replace a neighbouring edit.
  const setRows = useCallback((update: Row[] | ((current: Row[]) => Row[])) => {
    const next = typeof update === 'function' ? update(rowsRef.current) : update;
    rowsRef.current = next;
    setRenderedRows(next);
  }, []);
  const [policyAttempt, setPolicyAttempt] = useState(0);
  const [policyError, setPolicyError] = useState<{ scope: string; message: string } | null>(null);
  const policyRequest = useRef(0);
  // P1-5: desktop grids are keyboard-first — arrows move, Enter advances and appends at the end,
  // Ctrl/Cmd+D removes a row (TR_SALE.cs:12250-12320).
  const handleGridKey = useGridKeyboard({
    rowCount: rows.length,
    onAppendRow: appendRow,
    onRemoveRow: (row) => removeRow(row),
    // U222: Esc leaves the grid for the totals panel, first stop the Tax row (C1-08).
    onEscape: () => taxSelect.current?.focus(),
  });
  // The desktop's image buttons act on the current grid row.
  const [imageRow, setImageRow] = useState(0);
  const designInputRefs = useRef(new Map<string, HTMLInputElement>());
  const designReturnFocus = useRef<HTMLInputElement | null>(null);
  const [designContext, setDesignContext] = useState<{
    scope: string;
    rowKey: string;
    itemCode: string;
  } | null>(null);
  const [designPreview, setDesignPreview] = useState<{
    scope: string;
    rowKey: string;
    itemCode: string;
    selection: SalesOrderDesignOption;
  } | null>(null);
  const currentDesignRow =
    designContext?.scope === scopeQuery
      ? rows.find(
          (row) => row.clientKey === designContext.rowKey && row.itCode === designContext.itemCode,
        )
      : undefined;
  function openDesign(index: number) {
    const row = rowsRef.current[index];
    if (
      !row ||
      !row.itCode ||
      busy ||
      !previewReady ||
      !editorCurrent ||
      scopeRef.current !== scopeQuery ||
      selected?.blocked
    )
      return;
    designReturnFocus.current = designInputRefs.current.get(row.clientKey) ?? null;
    setDesignContext({ scope: scopeQuery, rowKey: row.clientKey, itemCode: row.itCode });
  }
  function pickDesign(option: SalesOrderDesignOption) {
    if (
      !designContext ||
      !currentDesignRow ||
      !editorCurrent ||
      scopeRef.current !== designContext.scope ||
      busy ||
      !previewReady ||
      selected?.blocked
    )
      return;
    const currentRow = rowsRef.current.find(
      (row) => row.clientKey === designContext.rowKey && row.itCode === designContext.itemCode,
    );
    if (!currentRow) return;
    const existing = !!selected?.original.lines?.some(
      (line: any) => String(line.srNo) === currentRow.srNo,
    );
    setRows((current) =>
      current.map((row) =>
        row.clientKey === currentDesignRow.clientKey
          ? selectSalesOrderDesign(row, option, existing)
          : row,
      ),
    );
    setDesignPreview({ ...designContext, selection: option });
  }
  // Desktop SL_ORD_DATA header fields (TR_SALE_ORD:9120-9161).
  const [header, setHeader] = useState<Record<string, string>>({});
  // G206: the UPI grid (TR_SALE_ORD MSG_UPI); UPI Amt shows its total.
  const [upiRows, setUpiRows] = useState<UpiRow[]>([]);
  // G206: the old gold / old silver grid (TR_SALE_ORD MSG_OLD); Old Gold / Old Silver Amt show its totals.
  const [oldMetalRows, setOldMetalRows] = useState<OldMetalRow[]>([]);
  /** PnlUpi, and the old metal grid: both open from the totals grid. The number rises with each opening. */
  const [upiOpen, setUpiOpen] = useState(false);
  const [oldMetalOpened, setOldMetalOpened] = useState(0);
  const [orderList, setOrderList] = useState<{ scope: string; rows: Record<string, any>[] }>({
    scope: scopeQuery,
    rows: [],
  });
  const orders = orderList.scope === scopeQuery ? orderList.rows : [];
  const setOrders = useCallback(
    (items: Record<string, any>[]) => setOrderList({ scope: scopeQuery, rows: items }),
    [scopeQuery],
  );
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // BtnPrint_Click after every save (TR_SALE_ORD.cs:9634-9640), over the form as on Sales and Purchase (B122).
  const [printMenu, setPrintMenu] = useState('');
  const printGate = usePrintGate('Sales/Sales Order', (text) => setMsg({ kind: 'err', text }));
  const set = (k: keyof typeof f, v: string) => {
    headerDirty.current.add(k);
    setF((x) => ({ ...x, [k]: v }));
  };
  const setRow = (i: number, k: keyof Row, v: string) =>
    setRows((rs) => rs.map((r, j) => (j === i ? setSalesOrderCell(r, k, v) : r)));
  const priorLabourCell = useRef<Record<string, Row>>({});
  const itemColumns = (entryDefaults?.scope === scopeQuery && entryDefaults.columns) || NO_COLUMNS;
  const stoneColumns =
    (entryDefaults?.scope === scopeQuery && entryDefaults.stoneColumns) || NO_COLUMNS;
  /** The party's balance before the order's own time (LOpAmt, TR_SALE_ORD.cs:8629, :10476), credit positive. */
  const [partyCredit, setPartyCredit] = useState<number | null>(null);
  const orderTaxes = entryDefaults?.scope === scopeQuery ? entryDefaults.taxes : null;
  /** B210: a tax picked from the list sets its rate and its code (TR_SALE_ORD.cs:11023-11026). */
  const setTax = (tax: OrderTax) => {
    taxTouched.current = true;
    headerDirty.current.add('taxCode');
    setHeader((current) => ({ ...current, taxCode: tax.code }));
    set('taxRatePct', String(tax.pct));
  };
  /**
   * G06: on a T order book the Old Gold / Old Silver rows open the linked URD purchase 043 / 044 (TR_SALE_ORD.cs
   * :11158-11240), whose amount comes back into the order and its advance; the in-bill old metal grid is not used.
   */
  const taxInvoiceBook = !!orderTaxes?.taxInvoice;
  /** UPI Amt: the grid's total. SOR-164: OldUpiAmt is the saved one, 0 on a new order. */
  const upiAmount = upiRows.length ? r2(upiTotal(upiRows)) : Number(header.upiAmount) || 0;
  const upiChanged = () => {
    if (upiAmount === r2(Number(selected?.original.upiAmount) || 0)) return false;
    window.alert(UPI_CHANGED);
    return true;
  };
  const oldMetal = oldMetalGridTotals(oldMetalRows);
  const metalText = (grid: number, field: string) =>
    taxInvoiceBook ? (header[field] ?? '') : String(grid || '');
  const advanceRef = useRef<HTMLInputElement>(null);
  const linked = useLinkedOldPurchase(
    {
      enabled: taxInvoiceBook,
      acCode: f.acCode,
      acName: f.acName,
      vchDate: f.vchDate,
      coBook,
      vchNo: selected?.voucherNo ?? '',
      interState: false,
    },
    advanceRef,
  );
  const linkedRef = useRef(linked);
  linkedRef.current = linked;
  /** An order saved with old-metal amounts and no linked purchase left keeps them (salesOrderLinkedPurchase.ts). */
  const savedMetalKept = !!selected && !selected.original.linkedOldPurchases?.length;
  const linkedShown = taxInvoiceBook && (linked.amount !== 0 || !savedMetalKept);
  const metals = {
    goldFine: metalText(oldMetal.goldFine, 'oldGoldFine'),
    goldAmount: linkedShown
      ? String(linked.amounts.G || '')
      : metalText(oldMetal.goldAmount, 'oldGoldAmount'),
    silverFine: metalText(oldMetal.silverFine, 'oldSilverFine'),
    silverAmount: linkedShown
      ? String(linked.amounts.S || '')
      : metalText(oldMetal.silverAmount, 'oldSilverAmount'),
  };
  /** Enter on an old metal amount: the URD purchase on a T book (false: nothing to open), else the grid. */
  const openMetal = (metal: 'G' | 'S', typed: number): boolean => {
    if (taxInvoiceBook) return linked.openTyped(metal, typed);
    setOldMetalOpened((count) => count + 1);
    return true;
  };
  /** The settlement amounts that join the advance in Tot Adv Amt (:11368). */
  const otherAdvance = (() => {
    const metal = oldMetalRows.length ? oldMetalGridTotals(oldMetalRows) : null;
    const amount = (key: string) => Number(header[key]) || 0;
    return r2(
      amount('chequeAmount') +
        amount('cardAmount') +
        upiAmount +
        (taxInvoiceBook
          ? linked.amount !== 0 || !savedMetalKept
            ? linked.amount
            : amount('oldGoldAmount') + amount('oldSilverAmount')
          : // Any other book sums the grid, an empty one too (BILL_TOTAL, :11310-11333), as the save does.
            metal
            ? metal.goldAmount + metal.silverAmount
            : 0) +
        amount('schemeAmount'),
    );
  })();
  /**
   * B212 / B220: a picked or entered party code fills the name and the mobile from AC_MAST (tAcCode_KeyDown,
   * TR_SALE_ORD.cs:10505-10510); the save stores MOBILE = tMobile.Text (:9161).
   */
  const customerPicked = (row: { name?: unknown; code?: unknown; AC_MOBILE?: unknown }) => {
    set('acName', String(row.name ?? ''));
    // tAcCode_KeyDown ends on the grid's first cell, or on the name box only for the counter party 00020
    // (TR_SALE_ORD.cs:10527-10535).
    const box = customerWrap.current?.querySelector('input');
    if (box && document.activeElement === box)
      (isOrderCounter(row.code)
        ? document.getElementById('sales-order-customer-name')
        : document.querySelector<HTMLElement>('input[aria-label="Tag item 1"]')
      )?.focus();
    headerDirty.current.add('mobile');
    setHeader((current) => ({ ...current, mobile: String(row.AC_MOBILE ?? '').trim() }));
  };
  const setHeaderField = (key: string, value: string) => {
    headerDirty.current.add(key);
    setHeader((current) => ({ ...current, [key]: value }));
  };
  const focusLabour = (index: number) => {
    const row = rowsRef.current[index];
    if (row) priorLabourCell.current[row.clientKey] = row;
  };
  /** A cell leave: the row is worked out with its weights (lib/salesOrderRowCalc.ts). */
  const commitLabour = (index: number, field: keyof Row, next?: EventTarget | null) => {
    if (!labourPolicy || labourPolicy.scope !== scopeQuery) return;
    try {
      const row = rowsRef.current[index];
      if (!row) return;
      const previous = priorLabourCell.current[row.clientKey] ?? row;
      const toNet =
        next instanceof HTMLElement &&
        next.getAttribute('aria-label') === `Net weight item ${index + 1}`;
      const changed = leaveSalesOrderCell(previous, row, field, labourPolicy, toNet);
      priorLabourCell.current[row.clientKey] = changed;
      setRows((current) => current.map((line, i) => (i === index ? changed : line)));
    } catch (error) {
      setMsg({
        kind: 'err',
        text: error instanceof Error ? error.message : 'Invalid labour value',
      });
    }
  };
  /** The stones of a row changed: its LsWt, NetWt and OthAmt follow (TR_SALE_ORD.cs:5142-5166). */
  const setStones = (index: number, change: (row: Row) => Row, totals: boolean) => {
    try {
      const row = rowsRef.current[index];
      if (!row) return;
      let next = change(row);
      if (totals && labourPolicy?.scope === scopeQuery)
        next = applyOrderStoneTotals(next, labourPolicy);
      priorLabourCell.current[row.clientKey] = next;
      setRows((current) => current.map((line, i) => (i === index ? next : line)));
    } catch (error) {
      setMsg({ kind: 'err', text: errorText(error) });
    }
  };
  /** GrWt Enter goes to the row's stone grid (:7889-7899); a blank ItCode there comes back to LsWt (:4830-4840). */
  const openStones = (index: number) => {
    const panel = document.getElementById(`sales-order-stones-${index}`);
    if (panel instanceof HTMLDetailsElement) panel.open = true;
    const codes = panel?.querySelectorAll<HTMLInputElement>('input[aria-label^="ItCode row"]');
    codes?.[codes.length - 1]?.focus();
  };
  /** ItRate F1 on a blank rate: the day's rate of the item's group for a gram (:7374-7394). */
  const dayRate = async (index: number) => {
    const row = rowsRef.current[index];
    if (!row || Number(row.rate)) return;
    const rate = await orderDayRate(row.itCode, f.vchDate);
    if (rate == null) window.alert('Please Insert Rate In Rate Master...and Try....');
    else setRow(index, 'rate', rate);
  };
  const savedRow = (row: Row) =>
    !!selected?.original?.lines?.some((line: any) => String(line.srNo) === row.srNo);
  /** SOR-073: F1 in DelDate marks the saved row's design not issued, so it can be issued again (:7297-7303). */
  const reissueDesign = async (index: number) => {
    const row = rowsRef.current[index];
    if (!row || !window.confirm('This Design Re Isu For Ghat...?')) return;
    try {
      if (selected && savedRow(row))
        await post<{ previousVersion: string; version: string }>(
          `/sales-orders/${encodeURIComponent(selected.voucherNo)}/design-issue?${scopeQuery}`,
          { srNo: Number(row.srNo) },
        ).then(({ previousVersion, version }) =>
          setSelected((current) =>
            current?.version === previousVersion ? { ...current, version } : current,
          ),
        );
      window.alert('Design Re Isu Is UPdate...');
    } catch (error) {
      setMsg({ kind: 'err', text: errorText(error) });
    }
  };
  /** Ctrl+D or the row's button (:7235-7291). */
  const removeRow = (index: number) => {
    if (!window.confirm('This Row Record will Removed permantley ?')) return false;
    setRows((current) =>
      current.length === 1
        ? [newRow(++parentSequence.current)]
        : current.filter((_, i) => i !== index),
    );
    setMsg({ kind: 'ok', text: 'Please Save This Voucher Then Effect....' });
    return true;
  };

  /** U248: a picked tag fills its row from GET /sales/tag-scan (TR_SALE_ORD.cs:7490-7690), then the row is priced. */
  const scanTag = async (index: number, picked: Record<string, unknown>) => {
    const tagNo = String(picked.code ?? picked.TAG_NO ?? '');
    if (orderDuplicateTag(rowsRef.current, index, tagNo)) {
      window.alert('Duplicate Tag No');
      return;
    }
    const serial =
      picked.VCH_SRNO == null ? '' : `&vchSrno=${encodeURIComponent(String(picked.VCH_SRNO))}`;
    try {
      const scan = await get<SaleTagScanCells>(
        `/sales/tag-scan?tagNo=${encodeURIComponent(tagNo)}${serial}&vchDate=${encodeURIComponent(f.vchDate)}`,
      );
      const before = rowsRef.current[index];
      if (!before || !scan.found) return;
      // SOR-052: a saved row that takes a tag starts afresh but for the cells the tag does not fill (:7579-7690); the server
      // releases the old tag.
      const base: Row = savedRow(before)
        ? {
            ...newRow(Number(before.srNo)),
            clientKey: before.clientKey,
            srNo: before.srNo,
            oldSrNo: before.oldSrNo,
            itmColor: before.itmColor,
            rateFix: before.rateFix,
            taxPct: before.taxPct,
            remark: before.remark,
            orderDeliveryDate: before.orderDeliveryDate,
          }
        : before;
      priorLabourCell.current[before.clientKey] = base;
      let next = applyOrderTagScan(base, scan);
      if (labourPolicy && labourPolicy.scope === scopeQuery)
        next = walkHiddenOrderCells(
          priceOrderTagRow(base, next, labourPolicy),
          hiddenOrderColumns(itemColumns),
          labourPolicy,
        );
      childSequences.current.set(before.clientKey, next.components.length);
      setRows((current) => current.map((row, i) => (i === index ? next : row)));
    } catch (error) {
      setMsg({
        kind: 'err',
        text:
          error instanceof ApiError
            ? String(error.body?.message || error.body?.error || error.message)
            : 'The tag could not be read',
      });
    }
  };
  /** B221: the ItCode cell copies IT_TYPE and RATE_TYPE from ITEM_MAST (TR_SALE_ORD.cs:7796-7799). */
  const itemPicked = (index: number, item: Record<string, unknown>) => {
    const copy = (key: 'itType' | 'rateType', value: unknown) => {
      const text = String(value ?? '').trim();
      if (text) setRow(index, key, text);
    };
    copy('itType', item.IT_TYPE);
    copy('rateType', item.RATE_TYPE);
    commitLabour(index, 'rateType');
  };

  // The next-number hook is declared below this callback; its reset is read through a ref.
  const resetNextNumber = useRef<() => void>(() => undefined);
  const resetForm = useCallback(() => {
    documentRequest.current += 1;
    linkedRef.current.reset();
    setEditorScope(scopeQuery);
    parentSequence.current = 1;
    childSequences.current.clear();
    headerDirty.current.clear();
    setDesignContext(null);
    setDesignPreview(null);
    // B210: a new order opens with the book's tax (TAX FREE unless the book is a tax invoice, CLEAR_DATA :8462-8477).
    const defaults = entryDefaultsRef.current;
    const opening = defaults?.scope === scopeQuery ? defaults.taxes?.opening : undefined;
    taxTouched.current = false;
    const start = defaults?.scope === scopeQuery ? defaults.opening : undefined;
    setF(openingHeader({ ...blankOrderHeader(), taxRatePct: String(opening?.pct ?? 0) }, start));
    setHeader(openingDetails(opening ? { taxCode: opening.code } : {}, start));
    setUpiRows([]);
    setOldMetalRows([]);
    setUpiOpen(false);
    setOldMetalOpened(0);
    setNumberOpen(false);
    clearPictures();
    setRows([newRow(1)]);
    setSelected(null);
    resetNextNumber.current();
    setImageRow(0);
  }, [setRows, scopeQuery, newRow, clearPictures]);
  const lineNet = (r: Row) => {
    try {
      return salesOrderLineNet(r, labourPolicy ?? { includesGhat: true, rateDecimals: 2 });
    } catch {
      return 0;
    } // Invalid transient input is rejected when the form is submitted.
  };
  const total = r2(rows.reduce((sum, row) => sum + (salesOrderRowKept(row) ? lineNet(row) : 0), 0));
  /** The grid's Total row (TR_SALE_ORD.cs footer: Pcs, GrWt, LsWt, NetWt, ItAmt, LbrAmt, OthAmt, TotAmt). */
  const gridTotals = rows.reduce(
    (sum, row) => {
      const value = (text: string) => Number(text) || 0;
      if (!salesOrderRowKept(row)) return sum;
      return {
        pcs: sum.pcs + value(row.pcs),
        gross: sum.gross + value(row.grossWt),
        less: sum.less + value(row.lessWt),
        net: sum.net + value(row.netWt),
        metal: sum.metal + value(row.itemAmount),
        labour: sum.labour + value(row.labourAmount),
        other: sum.other + value(row.otherAmount),
        gridTotal: sum.gridTotal + value(row.lineTotalAmount),
      };
    },
    { pcs: 0, gross: 0, less: 0, net: 0, metal: 0, labour: 0, other: 0, gridTotal: 0 },
  );

  const load = useCallback(async () => {
    const request = ++listRequest.current;
    if (!coBook) {
      setOrders([]);
      return;
    }
    try {
      const result = await get<any[]>(`/sales-orders?${scopeQuery}`);
      if (request === listRequest.current && scopeRef.current === scopeQuery) {
        setOrders(result);
        setListError('');
      }
    } catch (error) {
      if (request === listRequest.current && scopeRef.current === scopeQuery) {
        setOrders([]);
        setListError(error instanceof Error ? error.message : 'Could not load sales orders');
      }
    }
  }, [coBook, scopeQuery, setOrders]);
  useEffect(() => {
    let cancelled = false;
    const request = ++policyRequest.current;
    setLabourPolicy(null);
    setPolicyError(null);
    if (coBook)
      void get<{
        labourIncludesGhat: boolean;
        labourRateDecimals: number;
        itemAmountType?: string;
        fiscalOpeningDate?: string;
        fiscalClosingDate?: string;
        taxes?: unknown;
        labourType?: string;
        columns?: unknown;
        stoneColumns?: unknown;
        upiTypes?: string[];
        opening?: OrderOpening;
        tagLookup?: boolean;
      }>(`/sales-orders/configuration?${scopeQuery}`)
        .then((configuration) => {
          if (cancelled || request !== policyRequest.current || scopeRef.current !== scopeQuery)
            return;
          const defaults = {
            scope: scopeQuery,
            taxes: parseOrderTaxes(configuration.taxes),
            labourType: String(configuration.labourType ?? ''),
            columns: parseOrderColumns(configuration.columns),
            stoneColumns: parseOrderColumns(configuration.stoneColumns),
            upiTypes: configuration.upiTypes ?? [],
            opening: configuration.opening,
            tagLookup: configuration.tagLookup !== false,
          };
          entryDefaultsRef.current = defaults;
          setEntryDefaults(defaults);
          // A new order still untouched takes the book's tax and the row's LType now (B210, U222).
          if (freshRef.current) {
            const opening = defaults.taxes?.opening;
            if (opening && !taxTouched.current) {
              setF((current) => ({ ...current, taxRatePct: String(opening.pct) }));
              setHeader((current) => ({ ...current, taxCode: opening.code }));
            }
            // CLEAR_DATA (:8447, :8491-8494): the counter party and, with EMP_AS_USER, the user's own employee.
            setF((current) => openingHeader(current, defaults.opening));
            setHeader((current) => openingDetails(current, defaults.opening));
            setRows((current) =>
              current.map((row) =>
                row.dirtyFields.length ? row : newRowDefaults(row, defaults.labourType),
              ),
            );
          }
          setLabourPolicy({
            scope: scopeQuery,
            includesGhat: configuration.labourIncludesGhat,
            rateDecimals: configuration.labourRateDecimals,
            itemAmountType: configuration.itemAmountType,
            fiscalOpeningDate: configuration.fiscalOpeningDate,
            fiscalClosingDate: configuration.fiscalClosingDate,
          });
        })
        .catch((error) => {
          if (!cancelled && request === policyRequest.current && scopeRef.current === scopeQuery)
            setPolicyError({ scope: scopeQuery, message: errorText(error) });
        });
    return () => {
      cancelled = true;
    };
  }, [coBook, scopeQuery, policyAttempt, setRows]);
  const previewReady = labourPolicy?.scope === scopeQuery;
  const configurationError = policyError?.scope === scopeQuery ? policyError.message : null;
  useEffect(() => {
    documentRequest.current += 1;
    resetForm();
    setBusy(false);
    setMsg(null);
    setOrders([]);
    setListError('');
    void load();
  }, [load, resetForm, setOrders]);

  async function openOrder(voucherNo: string) {
    if (!coBook || !voucherNo.trim()) return;
    const typed = numberOpen && voucherNo === voucherLookup;
    resetForm();
    const generation = documentRequest.current;
    setBusy(true);
    setMsg(null);
    try {
      const document = await get<any>(
        `/sales-orders/${encodeURIComponent(voucherNo.trim())}?${scopeQuery}`,
      );
      if (generation !== documentRequest.current || scopeRef.current !== scopeQuery) return;
      if (
        document.coCode !== scope.coCode ||
        document.lcCode !== scope.lcCode ||
        document.coYear !== scope.coYear ||
        document.coBook !== coBook
      )
        throw new Error(
          'The saved order does not match the selected company, branch, year and book.',
        );
      const hydrated = hydrateSalesOrder(document);
      parentSequence.current = Math.max(
        0,
        ...hydrated.rows.map((row: Row) => Number(row.srNo || 0)),
      );
      for (const row of hydrated.rows)
        childSequences.current.set(
          row.clientKey,
          Math.max(0, ...row.components.map((child) => Number(child.isrNo || 0))),
        );
      policyRequest.current += 1;
      setPolicyError(null);
      setLabourPolicy({
        scope: scopeQuery,
        includesGhat: document.labourIncludesGhat,
        rateDecimals: document.labourRateDecimals,
        itemAmountType:
          labourPolicy?.scope === scopeQuery ? labourPolicy.itemAmountType : undefined,
        fiscalOpeningDate:
          labourPolicy?.scope === scopeQuery ? labourPolicy.fiscalOpeningDate : undefined,
        fiscalClosingDate:
          labourPolicy?.scope === scopeQuery ? labourPolicy.fiscalClosingDate : undefined,
      });
      setF(hydrated.f);
      setHeader(hydrated.header);
      setUpiRows(hydrated.upiRows);
      setOldMetalRows(hydrated.oldMetalRows);
      setRows(hydrated.rows);
      setImageRow(0);
      setSelected({
        voucherNo: document.voucherNo,
        scope: scopeQuery,
        version: document.version,
        original: document,
        // B264: an issued, tagged, sold or adjusted order saves and deletes as on the desktop (TR_SALE_ORD.cs:8925, :9654).
        blocked: document.editBlockedReason,
      });
      setVoucherLookup(document.voucherNo);
      // G06: the linked purchases come back with the order (GET linkedOldPurchases, the reopen view).
      linkedRef.current.load({ ...document, vchDate: hydrated.f.vchDate });
    } catch (error) {
      if (generation !== documentRequest.current || scopeRef.current !== scopeQuery) return;
      // DISPLAY_DATA finds no order: a new one, under the number typed (SOR-005).
      if (typed && errorText(error).startsWith('sales order voucher not found')) {
        setNumberOpen(true);
        next.type(voucherNo.trim());
      } else setMsg({ kind: 'err', text: errorText(error) });
    } finally {
      // Enabled again at once: the caller moves the cursor into the form.
      if (generation === documentRequest.current && scopeRef.current === scopeQuery)
        flushSync(() => setBusy(false));
    }
  }

  // B38: the book's next number in the Order number box of a new order (TR_SALE_ORD.cs:8496-8507).
  // It is the box's value, not a grey hint: Enter or Load on it is the new entry (CLEAR_DATA writes tVchNo.Text).
  const next = useSaleNextNumber(
    coBook,
    selected ? selected.voucherNo : '',
    orders.length,
    setVoucherLookup,
    'SL_ORD_DATA',
  );
  // CLEAR_DATA writes the next number again (:8496-8507); a blank would stay when the book answers the same number.
  resetNextNumber.current = () => next.reset(selected ? '' : next.nextNo);
  // U14: the number box's F1 list, Up / Down and Enter (TR_SALE_ORD.cs:10295-10298, BtnF1_Click :10089-10117).
  const refNoRef = useRef<HTMLInputElement>(null);
  const customerWrap = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const backToNumber = useNumberAfterSave(numberRef, busy || !!printMenu);
  const [allKey, setAllKey] = useState(0);
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_ORD_DATA',
    book: coBook,
    value: voucherLookup,
    open: async (vchNo) => {
      if (!next.isNext(vchNo)) await openOrder(vchNo);
      return true;
    },
    fresh: () => {
      resetForm();
      setMsg(null);
    },
    zoom: setCoBook, // the Ledger Report's zoom: RP_LEDR.cs:10667, TR_SALE_ORD _Activated
  });
  /** SOR-233: opened from a report's zoom, the order goes back to the report after its save. */
  const fromReport = useRef(false);
  useEffect(() => {
    const zoom = new URLSearchParams(window.location.search);
    fromReport.current = !!zoom.get('vchNo') && !!zoom.get('coBook');
  }, []);
  const [userRequestOpen, setUserRequestOpen] = useState(false);
  // U14 / D33: the date F1 user request only where the edition has User Request (lib/userRequestGate.ts).
  const requestOffered = userRequestOffered(useEditionCode());

  function errorText(error: unknown) {
    return error instanceof ApiError
      ? error.body?.message || error.body?.error || error.message
      : error instanceof Error
        ? error.message
        : 'Sales order action failed';
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMsg(null);
    if (!coBook) {
      setMsg({ kind: 'err', text: 'Select a configured Sales Order book' });
      return;
    }
    if (!previewReady || !editorCurrent) {
      setMsg({
        kind: 'err',
        text: 'Load the selected book’s order calculation settings before saving.',
      });
      return;
    }
    if (selected?.blocked) {
      setMsg({ kind: 'err', text: selected.blocked });
      return;
    }
    if (!selected && !voucherLookup.trim()) {
      setMsg({ kind: 'err', text: 'Please Insert VchNo and try' }); // :9045-9049
      return;
    }
    if (selected && !selected.version) {
      setMsg({ kind: 'err', text: 'Reload this order before saving' });
      return;
    }
    setBusy(true);
    try {
      let payload = salesOrderPayload(
        f,
        header,
        rowsRef.current,
        selected?.version,
        selected?.original,
        [...headerDirty.current],
        upiRows,
        oldMetalRows,
      );
      // G06: sent only when the linked purchase was entered or changed (absent keeps the stored one).
      const linkedBody = taxInvoiceBook ? linkedRef.current.body() : undefined;
      if (linkedBody) payload = { ...payload, linkedOldPurchase: linkedBody } as typeof payload;
      const oldMetalOff = taxInvoiceBook ? linkedRef.current.offBody : undefined; // B366
      if (oldMetalOff) payload = { ...payload, oldMetalOff } as typeof payload;
      // Neither a row nor an advance: the desktop writes no order then (TR_SALE_ORD.cs:9089); the web says so.
      if (!payload.lines.length && !(Number(f.advanceAmount) || otherAdvance))
        throw new Error('Enter at least one item line');
      // SOR-005: a new order is saved under the number in the box; a taken one gets the next (salesOrder.ts).
      if (!selected) payload = { ...payload, vchNo: voucherLookup.trim() } as typeof payload;
      let result: any;
      for (;;) {
        try {
          result = selected
            ? await put(
                `/sales-orders/${encodeURIComponent(selected.voucherNo)}?${scopeQuery}`,
                payload,
              )
            : await postCommand<any>(`/sales-orders?${scopeQuery}`, payload, command.key);
          break;
        } catch (error) {
          // G07 (Q14): TR_SALE_ORD.cs:9017-9025 asks before saving an earlier-year order; Yes saves it. The same
          // Idempotency-Key is reused: a receipt is stored only for a successful command.
          if (
            !(error instanceof ApiError) ||
            error.body?.code !== 'prior-year-confirmation' ||
            (payload as { priorYearConfirmed?: boolean }).priorYearConfirmed
          )
            throw error;
          if (!window.confirm(String(error.body?.message ?? ''))) return;
          payload = { ...payload, priorYearConfirmed: true } as typeof payload;
        }
      }
      if (!selected) command.renew();
      if (scopeRef.current !== scopeQuery) return;
      const savedNo = String(result.vchNo).padStart(5, '0');
      const pictureError = await pictures.store(savedNo, scopeQuery, rowsRef.current);
      const notice = selected ? null : renumberNotice(voucherLookup, savedNo, 'changed');
      if (notice) window.alert(notice);
      if (pictureError) window.alert(pictureError);
      // The linked purchases' numbers come with the order; each new or changed one asks for its print.
      if (linkedBody)
        await linkedRef.current.saved(
          await get<any>(`/sales-orders/${savedNo}?${scopeQuery}`).catch(() => ({})),
          true,
        );
      if (scopeRef.current !== scopeQuery) return;
      if (fromReport.current) return router.back();
      resetForm();
      next.clear(Number(result.vchNo));
      setMsg({
        kind: 'ok',
        text: `Sales order #${result.vchNo} ${selected ? 'updated' : 'saved'} — total ₹${Number(result.total).toLocaleString('en-IN')}`,
      });
      backToNumber();
      printSaved(String(result.vchNo).padStart(5, '0'));
      await load();
    } catch (error) {
      if (scopeRef.current === scopeQuery) setMsg({ kind: 'err', text: errorText(error) });
    } finally {
      if (scopeRef.current === scopeQuery) setBusy(false);
    }
  }
  /** The Print Menu over the saved note (:9640, :9794; U322); without the print right the note stays and nothing opens. */
  const printSaved = (vchNo: string) => {
    if (printGate.canPrint) setPrintMenu(vchNo);
  };

  async function removeOrder() {
    if (
      !editorCurrent ||
      scopeRef.current !== scopeQuery ||
      !selected ||
      !selected.version ||
      // B377: an open UPI entry, then the delete right, refuse before the question (TR_SALE_ORD.cs:9663-9676).
      upiChanged() ||
      // B262: TR_SALE_ORD.cs:9696 asks this, then deletes the order even when a sale adjusted it (:9700-9745).
      // B393: the Lock Date and the order's own USER_DELETE come with its read; with the rights unknown the route decides.
      !confirmVoucherDelete(
        {
          canDelete: printGate.canDelete,
          rightsKnown: printGate.rightsKnown,
          vchDate: f.vchDate,
          ...deleteFactsOf(selected.original),
        },
        (text) => setMsg({ kind: 'err', text }),
      )
    )
      return;
    if (scopeRef.current !== scopeQuery || selected.scope !== scopeQuery) return;
    setBusy(true);
    setMsg(null);
    try {
      await del(`/sales-orders/${encodeURIComponent(selected.voucherNo)}?${scopeQuery}`, {
        expectedVersion: selected.version,
      });
      if (scopeRef.current !== scopeQuery) return;
      resetForm();
      setMsg({ kind: 'ok', text: 'Delete Success.' }); // TR_SALE_ORD.cs:9746
      await load();
    } catch (error) {
      if (scopeRef.current === scopeQuery) setMsg({ kind: 'err', text: errorText(error) });
    } finally {
      if (scopeRef.current === scopeQuery) setBusy(false);
    }
  }
  const savedImageRow = selected?.original.lines?.find(
    (line: any) => String(line.srNo) === rows[imageRow]?.srNo,
  );
  const savedImageCurrent =
    !!savedImageRow &&
    String(savedImageRow.designNo ?? '') === rows[imageRow]?.designNo &&
    String(savedImageRow.designImageId ?? '') === rows[imageRow]?.designImageId;
  const stripRow = Math.min(Math.max(imageRow, 0), rows.length - 1);
  const printHref = (voucherNo: string) =>
    `/api/sales/order-confirmation?${scopeQuery}&vchNo=${encodeURIComponent(voucherNo)}&format=html`;

  const screen = useOrderEscape(
    {
      totals: [
        ...[gridTotals.gross, gridTotals.net, gridTotals.labour, gridTotals.other],
        gridTotals.gridTotal,
      ],
      money: [
        ...[f.advanceAmount, header.chequeAmount, header.cardAmount, upiAmount],
        ...[metals.goldAmount, metals.silverAmount, header.schemeAmount, otherAdvance],
      ],
      ...{ upi: upiRows, oldMetal: oldMetalRows, rows },
    },
    selected?.original,
    () => (fromReport.current ? router.back() : closeToHome(router)),
  );

  return (
    <div {...screen} style={{ minWidth: 0, maxWidth: '100%' }} className="desk-form">
      <h1>Sales Order</h1>
      {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
      <div className="panel">
        <div className="row">
          <div className="field">
            <label>Book</label>
            <BookSelect
              askOnOpen
              key={`${scope.coCode}/${scope.lcCode}/${scope.coYear}`}
              value={coBook}
              onChange={setCoBook}
              mainBooks={['SALES ORDER']}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="sales-order-number">Vch No</label>
            <input
              id="sales-order-number"
              aria-label="Order number"
              data-testid="sales-order-image-lookup"
              data-initial-focus
              ref={numberRef}
              value={voucherLookup}
              readOnly={!numberOpen}
              onDoubleClick={() => setNumberOpen(true)}
              onChange={(event) => next.type(event.target.value)}
              onKeyDown={numberKeys.onKeyDown}
              disabled={busy}
            />
          </div>
          <VoucherNumberNote note={numberKeys.note} />
          <button
            type="button"
            onClick={() => {
              if (!next.isNext(voucherLookup)) void openOrder(voucherLookup);
            }}
            disabled={busy || !coBook || !voucherLookup.trim()}
          >
            Load order
          </button>
          <ContraStepButtons numberBox={numberRef} disabled={busy} list />
          <button
            type="button"
            className="ghost"
            title="Every order (F1 lists the open advances)"
            disabled={busy || !coBook}
            onClick={() => setAllKey((count) => count + 1)}
          >
            All
          </button>
        </div>
        {selected && (
          <div className="toolbar">
            <strong>Editing order #{selected.voucherNo}</strong>
          </div>
        )}
        {selected?.blocked && <p className="msg err">{selected.blocked}</p>}
      </div>
      {coBook &&
        !previewReady &&
        (configurationError ? (
          <div role="alert" className="msg err">
            Could not load order calculation settings: {configurationError}
            <button type="button" onClick={() => setPolicyAttempt((attempt) => attempt + 1)}>
              Retry order settings
            </button>
          </div>
        ) : (
          <p role="status">Loading order calculation settings…</p>
        ))}
      <form onSubmit={submit} aria-label="Sales Order editor" hidden={!editorCurrent}>
        <fieldset
          disabled={busy || !!selected?.blocked || !previewReady || !editorCurrent}
          style={{ border: 0, padding: 0, minWidth: 0 }}
        >
          <div className="panel">
            <div className="row">
              <div className="field">
                <label htmlFor="sales-order-date">Vch Date</label>
                <div
                  style={{ display: 'contents' }}
                  onKeyDown={(event) => {
                    // U14: F1 on the date of a saved order opens the user request (TR_SALE_ORD.cs:10326-10332).
                    if (event.key !== 'F1' || !selected || !requestOffered) return;
                    event.preventDefault();
                    setUserRequestOpen(true);
                  }}
                >
                  <DesktopDateInput
                    id="sales-order-date"
                    label="Order date"
                    bare
                    value={editorCurrent ? f.vchDate : ''}
                    coYear={scope.coYear}
                    inputRef={numberKeys.dateRef}
                    onChange={(iso) => set('vchDate', iso)}
                    // mVchDate_KeyDown: Enter runs SetDate then {TAB} (TR_SALE_ORD.cs:10334-10341) to Ref No (tBillNo, TabIndex 2).
                    onAdvance={() => refNoRef.current?.focus()}
                  />
                </div>
                <VoucherDayTime
                  date={editorCurrent ? f.vchDate : ''}
                  savedTime={String(selected?.original.vchTime ?? '')}
                  voucher={selected?.voucherNo ?? ''}
                  testId="sales-order"
                />
              </div>
              <div className="field">
                {/* tBillNo: Ref No sits between the date and the party, Enter is {TAB} (TR_SALE_ORD.cs:3293-3301, :11403-11411). */}
                <label htmlFor="sales-header-billNo">Ref No</label>
                <input
                  id="sales-header-billNo"
                  ref={refNoRef}
                  maxLength={20}
                  value={header.billNo ?? ''}
                  onChange={(e) => {
                    headerDirty.current.add('billNo');
                    setHeader((h) => ({ ...h, billNo: e.target.value }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    e.stopPropagation();
                    customerWrap.current?.querySelector('input')?.focus();
                  }}
                />
              </div>
              <div className="field" ref={customerWrap}>
                <label>Party Code</label>
                <PartyPicker
                  advanceOnPick={false}
                  ariaLabel="Customer account"
                  newAccountGroup="20" // TR_SALE_ORD.cs:10452-10458
                  value={f.acCode}
                  onChange={(v) => set('acCode', v)}
                  // B212, TR_SALE_ORD.cs:10505-10509: a code typed and entered is looked up, and a changed code
                  // replaces the name with the account's.
                  resolveTypedCode
                  onPick={customerPicked}
                />
              </div>
              <div className="field">
                <label htmlFor="sales-order-customer-name">Customer Name</label>
                <input
                  id="sales-order-customer-name"
                  maxLength={50}
                  value={f.acName}
                  onChange={(e) => set('acName', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    e.stopPropagation();
                    // tAcName_KeyDown (:11703-11738): on the counter party the question, then the address or the grid.
                    const toGrid = () =>
                      document
                        .querySelector<HTMLElement>('input[aria-label="Tag item 1"]')
                        ?.focus();
                    if (!isOrderCounter(f.acCode)) return toGrid();
                    void noFirst.ask(NEW_ADDRESS_QUESTION).then((yes) => {
                      if (!yes) return toGrid();
                      if (orderDetails.current) orderDetails.current.open = true;
                      document.getElementById('sales-header-address1')?.focus();
                    });
                  }}
                />
              </div>
            </div>
            <PartyBalance
              acCode={f.acCode}
              date={f.vchDate}
              time={String(selected?.original.vchTime ?? '').slice(0, 8)}
              onBalance={setPartyCredit}
            />
          </div>

          {/* The items over the whole width; below them the totals grid MSG2_TOTAL at the right and tEmpCode, tBankName, the
              two dates and tVchDesc at the left (TR_SALE_ORD.cs InitializeComponent; U483). */}
          <div className="panel desk-cols desk-order-body">
            <h2>Sales Order Items</h2>
            <SalesOrderItemGrid
              rows={editorCurrent ? rows : []}
              columns={itemColumns}
              ready={previewReady}
              total={total}
              totals={gridTotals}
              tagLookup={entryDefaults?.scope !== scopeQuery || entryDefaults.tagLookup}
              onKeyDown={handleGridKey}
              onRowFocus={setImageRow}
              onCell={setRow}
              onFocusCell={focusLabour}
              onLeave={commitLabour}
              onTagText={(i, tagNo) =>
                setRows((rs) => rs.map((row, j) => (j === i ? { ...row, tagNo } : row)))
              }
              onTagPick={(i, picked) => void scanTag(i, picked)}
              onItemPick={itemPicked}
              onDayRate={(i) => void dayRate(i)}
              onStones={openStones}
              designRef={(row, element) => {
                if (element) designInputRefs.current.set(row.clientKey, element);
                else designInputRefs.current.delete(row.clientKey);
              }}
              onDesign={openDesign}
              onRemark={() => focusOrderCell('sales-order-remark')}
              onReissue={(i) => void reissueDesign(i)}
            />
            <SalesOrderRowStrip
              index={stripRow}
              itCode={rows[stripRow]?.itCode ?? ''}
              remark={rows[stripRow]?.remark ?? ''}
              onRemark={(remark) => setRow(stripRow, 'remark', remark)}
            />
            <div className="desk-order-foot">
              <SalesOrderTotals
                taxes={orderTaxes}
                taxCode={header.taxCode ?? ''}
                taxPct={f.taxRatePct}
                lineNet={total}
                advance={f.advanceAmount}
                otherAdvance={otherAdvance}
                ready={previewReady}
                taxRef={taxSelect}
                onTax={setTax}
                onAdvance={(amount) => set('advanceAmount', amount)}
                advanceRef={advanceRef}
                hasItems={total !== 0}
                header={header}
                onHeader={setHeaderField}
                bankLocked={!!entryDefaults?.opening?.bankLocked}
                upiAmount={String(upiAmount || '')}
                onUpi={() => setUpiOpen(true)}
                metals={metals}
                metalGrid={!taxInvoiceBook}
                onMetal={openMetal}
                onRateCut={(rateCutRate, rateCutFine) => {
                  headerDirty.current.add('rateCutRate').add('rateCutFine');
                  setHeader((current) => ({ ...current, rateCutRate, rateCutFine }));
                }}
                opening={partyCredit}
              />
              <div className="desk-order-entry">
                <div className="field">
                  <label htmlFor="sales-header-empCode">Employee</label>
                  <SalesOrderHeaderField
                    id="sales-header-empCode"
                    field="empCode"
                    label="Employee"
                    value={String(header.empCode ?? '')}
                    coYear={scope.coYear}
                    onChange={(value) => setHeaderField('empCode', value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sales-header-bankName">Bank Name</label>
                  <input
                    id="sales-header-bankName"
                    maxLength={50}
                    value={header.bankName ?? ''}
                    onChange={(e) => setHeaderField('bankName', e.target.value)}
                  />
                </div>
                {(
                  [
                    ['deliveryDate', 'Del Date', 'Delivery Date'],
                    ['functionDate', 'Function Date', 'Function Date'],
                  ] as const
                ).map(([key, caption, label]) => (
                  <div className="field" key={key}>
                    <label htmlFor={`sales-header-${key}`}>{caption}</label>
                    <SalesOrderHeaderField
                      id={`sales-header-${key}`}
                      field={key}
                      label={label}
                      value={String(header[key] ?? '')}
                      coYear={scope.coYear}
                      onChange={(value) => setHeaderField(key, value)}
                    />
                  </div>
                ))}
                <div className="field">
                  <label htmlFor="sales-header-vchDesc">Vch Desc</label>
                  <input
                    id="sales-header-vchDesc"
                    aria-label="Description"
                    maxLength={250}
                    value={header.vchDesc ?? ''}
                    onChange={(e) => setHeaderField('vchDesc', e.target.value)}
                    onKeyDown={(e) => {
                      // Enter in the description goes to Save (:10547-10557).
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      focusSave(e.currentTarget);
                    }}
                  />
                </div>
                {editorCurrent && rows[stripRow] && !savedRow(rows[stripRow]!) && (
                  <SalesOrderNewPicture
                    index={stripRow}
                    named={!!(rows[stripRow]!.designNo.trim() || rows[stripRow]!.tagNo.trim())}
                    file={pictures.of(rows[stripRow]!.clientKey)}
                    onFile={(file) => pictures.put(rows[stripRow]!.clientKey, file)}
                  />
                )}
              </div>
            </div>
            {upiOpen && (
              <SalesOrderUpiGrid
                rows={upiRows}
                onChange={setUpiRows}
                disabled={busy}
                types={entryDefaults?.upiTypes ?? []}
                onClose={() => {
                  setUpiRows((all) => all.filter((row) => row.upiAc.trim() || Number(row.amount)));
                  setUpiOpen(false);
                  focusOrderCell('sales-order-advance');
                }}
              />
            )}
            {!taxInvoiceBook && (oldMetalOpened > 0 || oldMetalRows.length > 0) && (
              <SalesOrderOldMetalGrid
                rows={oldMetalRows}
                onChange={setOldMetalRows}
                vchDate={f.vchDate}
                disabled={busy}
                openSignal={oldMetalOpened}
                onLeave={() => focusOrderCell('sales-header-schemeAmount')}
              />
            )}
            {linked.node}
            <SalesOrderDetails
              header={header}
              coYear={scope.coYear}
              onField={setHeaderField}
              detailsRef={orderDetails}
            />
            {(editorCurrent ? rows : []).map((row, index) => (
              <details
                key={row.clientKey}
                id={`sales-order-stones-${index}`}
                style={{ marginTop: 8 }}
                onFocusCapture={() => setImageRow(index)}
              >
                <summary>Item {index + 1} specifications and components</summary>
                <SalesOrderRowSpecs
                  row={row}
                  index={index}
                  columns={itemColumns}
                  onCell={(field, value) => setRow(index, field, value)}
                  onFocusCell={() => focusLabour(index)}
                  onLeave={(field) => commitLabour(index, field)}
                />
                <SalesOrderStones
                  row={row}
                  index={index}
                  columns={stoneColumns}
                  nextSerial={() => {
                    const no = (childSequences.current.get(row.clientKey) ?? 0) + 1;
                    childSequences.current.set(row.clientKey, no);
                    return String(no);
                  }}
                  onChange={(change, totals) => setStones(index, change, totals)}
                />
              </details>
            ))}
          </div>
        </fieldset>
        {/* U04, U102: the screen's one action bar (TR_SALE_ORD.cs, the desktop's Print Save Cancel Delete Exit). */}
        <ActionBar
          busy={busy}
          saving={busy}
          saveDisabled={!coBook || !previewReady || !!selected?.blocked || !editorCurrent}
          saveLabel={selected ? 'Update' : 'Save'}
          onPrint={
            selected
              ? () => {
                  if (upiChanged()) return;
                  printGate.canPrint
                    ? setPrintMenu(selected.voucherNo)
                    : setMsg({ kind: 'err', text: 'You Have No Print Rights.....' });
                }
              : undefined
          }
          onCancel={() => {
            if (upiChanged()) return;
            resetForm();
            setMsg(null);
          }}
          onDelete={selected && !selected.blocked ? () => void removeOrder() : undefined}
          onExit={() => {
            if (!upiChanged()) closeToHome(router);
          }}
        />
      </form>

      {/* MS_PRINT: a sheet per ticked copy; View is the report without a caption (TR_SALE_ORD.cs:9794, :9899-9924; SOR-261). */}
      {noFirst.question}
      {printMenu && (
        <PrintMenu
          duplicate={false}
          onPrint={(copies) => openDocument(`${printHref(printMenu)}&copies=${copies}`)}
          onView={() => openDocument(printHref(printMenu))}
          onExit={() => setPrintMenu('')}
        />
      )}
      {/* BtnF1 lists the orders whose advance is still open, BtnAll every order (TR_SALE_ORD.cs:10054, :11673). */}
      {(['order', 'order-all'] as const).map((layout) => (
        <VoucherHelp
          key={layout}
          layout={layout}
          table="SL_ORD_DATA"
          book={coBook}
          openKey={layout === 'order' ? numberKeys.listKey : allKey}
          onOpen={(vchNo) => void openOrder(vchNo).then(() => numberKeys.dateRef.current?.focus())}
          onClose={() => numberRef.current?.focus()}
          onError={(text) => setMsg({ kind: 'err', text })}
        />
      ))}
      <VoucherList
        table="SL_ORD_DATA"
        book={coBook}
        onLoad={(vchNo) => void openOrder(vchNo)}
        printHref={printHref}
        reloadKey={orders.length}
      />
      <UserRequestDialog
        open={requestOffered && userRequestOpen && !!selected}
        coBook={coBook}
        vchNo={selected?.voucherNo ?? ''}
        acCode={f.acCode}
        onClose={() => setUserRequestOpen(false)}
      />
      <SalesOrderRecentList
        orders={orders}
        error={listError}
        busy={busy}
        onRefresh={coBook ? () => void load() : undefined}
        onOpen={(vchNo) => void openOrder(vchNo)}
        printHref={printHref}
      />
      {selected && (
        <div className="panel" data-testid="sales-order-saved-images">
          <label>
            Saved item{' '}
            <select
              data-testid="sales-order-image-parent"
              value={rows[imageRow]?.srNo ?? ''}
              onChange={(event) =>
                setImageRow(rows.findIndex((row) => row.srNo === event.target.value))
              }
            >
              {rows.map((row, index) => (
                <option key={row.clientKey} value={row.srNo}>
                  {row.srNo ?? index + 1} — {row.itCode} · {row.designNo || 'No design number'}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <SalesOrderDesignPicker
        open={!!currentDesignRow}
        scope={scope}
        coBook={coBook}
        itemCode={currentDesignRow?.itCode ?? ''}
        rowKey={currentDesignRow?.clientKey ?? ''}
        onSelect={pickDesign}
        onClose={() => setDesignContext(null)}
        returnFocusRef={designReturnFocus}
      />
      <SalesOrderDesignPreview
        scope={scope}
        coBook={coBook}
        itemCode={rows[imageRow]?.itCode ?? ''}
        rowKey={rows[imageRow]?.clientKey ?? ''}
        selection={
          designPreview?.scope === scopeQuery &&
          designPreview.rowKey === rows[imageRow]?.clientKey &&
          designPreview.itemCode === rows[imageRow]?.itCode &&
          designPreview.selection.designNo === rows[imageRow]?.designNo &&
          (designPreview.selection.designImageId ?? '') === rows[imageRow]?.designImageId
            ? designPreview.selection
            : null
        }
      />
      {selected && savedImageRow && !savedImageCurrent && (
        <p role="status" data-testid="sales-order-image-draft">
          Save and reload this order to use saved image actions for the changed design.
        </p>
      )}
      {savedImageRow && (
        <OrderImagePanel
          family="sales-orders"
          scope={scope}
          coBook={coBook}
          voucherNo={savedImageCurrent && selected?.scope === scopeQuery ? selected.voucherNo : ''}
          srNo={savedImageCurrent ? String(savedImageRow.srNo) : undefined}
          revision={selected?.version ?? ''}
          disabled={busy || !savedImageCurrent}
          testId="sales-order-image"
        />
      )}
    </div>
  );
}

export default keptScreen(
  { href: '/txn/sales-order', label: 'Sales Order', api: '/sales-orders' },
  SalesOrderPage,
);
