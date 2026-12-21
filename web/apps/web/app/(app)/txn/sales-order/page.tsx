'use client';
import { formatDesktopDate } from '@datacare/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ActionBar } from '../../../../components/ActionBar';
import { openDocument } from '../../../../lib/openDocument';
import { get, postCommand, put, del, ApiError } from '../../../../lib/api';
import { useIdempotencyKey } from '../../../../lib/idempotencyKey';
import { LookupPicker, PartyPicker } from '../../../../components/LookupPicker';
import { BookSelect } from '../../../../components/BookSelect';
import { useBusinessScope, useEditionCode } from '../../../../components/BusinessScope';
import { userRequestOffered } from '../../../../lib/userRequestGate';
import SubDetailGrid, {
  SUB_DETAIL_COLUMNS,
  type SubDetailField,
} from '../../../../components/SubDetailGrid';
import {
  blank,
  blankOrderHeader,
  extendedHeaderFields,
  extendedRowFields,
  hydrateSalesOrder,
  salesOrderPayload,
  salesOrderQuery,
  setSalesOrderCell,
  commitSalesOrderLabour,
  salesOrderLineNet,
  selectSalesOrderDesign,
  readonlyRowFields,
  readonlyHeaderFields,
  salesOrderTenderFields,
  upiTotal,
  type Row,
  type UpiRow,
} from '../../../../lib/salesOrderForm';
import { SalesOrderUpiGrid } from '../../../../components/SalesOrderUpiGrid';
import { SalesOrderOldMetalGrid } from '../../../../components/SalesOrderOldMetalGrid';
import { oldMetalGridTotals, type OldMetalRow } from '../../../../lib/salesOrderOldMetal';
import { OrderImagePanel } from '../../../../components/OrderImagePanel';
import { useLinkedOldPurchase } from '../../../../components/LinkedOldPurchaseModal';
import { SalesOrderTotals } from '../../../../components/SalesOrderTotals';
import { SalesOrderDeliveryCell } from '../../../../components/SalesOrderDeliveryCell';
import {
  newRowDefaults,
  parseOrderTaxes,
  type OrderTax,
  type OrderTaxes,
} from '../../../../lib/salesOrderEntry';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { VoucherList } from '../../../../components/VoucherList';
import { UserRequestDialog } from '../../../../components/UserRequestDialog';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { round, type SalesOrderDesignOption } from '@datacare/core';
import {
  applyOrderTagScan,
  orderDuplicateTag,
  priceOrderTagRow,
} from '../../../../lib/salesOrderTagScan';
import type { SaleTagScanCells } from '../../../../lib/saleTagScan';
import {
  SalesOrderDesignPicker,
  SalesOrderDesignPreview,
} from '../../../../components/SalesOrderDesignPicker';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';

const r2 = (x: number) => round(x, 2);
/** The row cells the grid shows (U222); the specifications section shows the others. */
const gridRowFields = new Set<string>([
  'itmSize',
  'lessWt',
  'rateFix',
  'labourType',
  'labourAmount',
  'otherAmount',
  'orderDeliveryDate',
]);
const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The header totals the old metal grid fills (BILL_TOTAL, `TR_SALE_ORD.cs:11345-11365`). */
const oldMetalTotalFields = {
  oldGoldAmount: 'goldAmount',
  oldSilverAmount: 'silverAmount',
  oldGoldFine: 'goldFine',
  oldSilverFine: 'silverFine',
} as const;

export default function SalesOrderPage() {
  const router = useRouter();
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
  } | null>(null);
  const entryDefaultsRef = useRef(entryDefaults);
  entryDefaultsRef.current = entryDefaults;
  const taxTouched = useRef(false);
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
    onRemoveRow: (row) => {
      setRows((current) =>
        current.length === 1
          ? [newRow(++parentSequence.current)]
          : current.filter((_, index) => index !== row),
      );
      return true;
    },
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
  const set = (k: keyof typeof f, v: string) => {
    headerDirty.current.add(k);
    setF((x) => ({ ...x, [k]: v }));
  };
  const setRow = (i: number, k: keyof Row, v: string) =>
    setRows((rs) => rs.map((r, j) => (j === i ? setSalesOrderCell(r, k, v) : r)));
  const priorLabourCell = useRef<Record<string, Row>>({});
  const orderTaxes = entryDefaults?.scope === scopeQuery ? entryDefaults.taxes : null;
  /** B210: a tax picked from the list sets its rate and its code (TR_SALE_ORD.cs:11023-11026). */
  const setTax = (tax: OrderTax) => {
    taxTouched.current = true;
    headerDirty.current.add('taxCode');
    setHeader((current) => ({ ...current, taxCode: tax.code }));
    set('taxRatePct', String(tax.pct));
  };
  /** The typed rate keeps the code, as the desktop's rate cell does. */
  const setTaxPct = (pct: string) => {
    taxTouched.current = true;
    set('taxRatePct', pct);
  };
  /**
   * G06: on a T order book the Old Gold / Old Silver rows open the linked URD purchase 043 / 044 (TR_SALE_ORD.cs
   * :11158-11240), whose amount comes back into the order and its advance; the in-bill old metal grid is not used.
   */
  const taxInvoiceBook = !!orderTaxes?.taxInvoice;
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
  /** The settlement amounts of the order details that join the advance in Tot Adv Amt (:11368). */
  const otherAdvance = (() => {
    const metal = oldMetalRows.length ? oldMetalGridTotals(oldMetalRows) : null;
    const amount = (key: string) => Number(header[key]) || 0;
    return r2(
      amount('chequeAmount') +
        amount('cardAmount') +
        (upiRows.length ? upiTotal(upiRows) : amount('upiAmount')) +
        (taxInvoiceBook
          ? linked.amount
          : metal
            ? metal.goldAmount + metal.silverAmount
            : amount('oldGoldAmount') + amount('oldSilverAmount')) +
        amount('schemeAmount'),
    );
  })();
  /**
   * B212 / B220: a picked or entered party code fills the name and the mobile from AC_MAST (tAcCode_KeyDown,
   * TR_SALE_ORD.cs:10505-10510); the save stores MOBILE = tMobile.Text (:9161).
   */
  const customerPicked = (row: { name?: unknown; code?: unknown; AC_MOBILE?: unknown }) => {
    set('acName', String(row.name ?? ''));
    // tAcCode_KeyDown ends on the grid's first cell, or on the name box only for the walk-in code 00020
    // (TR_SALE_ORD.cs:10527-10535).
    const box = customerWrap.current?.querySelector('input');
    if (box && document.activeElement === box)
      (String(row.code ?? '') === '00020'
        ? document.getElementById('sales-order-customer-name')
        : document.querySelector<HTMLElement>('input[aria-label="Tag item 1"]')
      )?.focus();
    headerDirty.current.add('mobile');
    setHeader((current) => ({ ...current, mobile: String(row.AC_MOBILE ?? '').trim() }));
  };
  const focusLabour = (index: number) => {
    const row = rowsRef.current[index];
    if (row) priorLabourCell.current[row.clientKey] = row;
  };
  const commitLabour = (index: number, field: keyof Row) => {
    if (!labourPolicy || labourPolicy.scope !== scopeQuery) return;
    try {
      const row = rowsRef.current[index];
      if (!row) return;
      const previous = priorLabourCell.current[row.clientKey] ?? row;
      setRows((current) => {
        const changed = commitSalesOrderLabour(previous, current[index]!, field, labourPolicy);
        priorLabourCell.current[row.clientKey] = changed;
        return current.map((row, i) => (i === index ? changed : row));
      });
    } catch (error) {
      setMsg({
        kind: 'err',
        text: error instanceof Error ? error.message : 'Invalid labour value',
      });
    }
  };

  /**
   * GrWt / LsWt leave: NetWt = GrWt - LsWt (TR_SALE_ORD.cs:6328), then the row is priced on the new net. Leaving
   * straight into the NetWt cell to type it leaves the cell to the operator.
   */
  const commitWeight = (index: number, field: keyof Row, next?: EventTarget | null) => {
    commitLabour(index, field);
    const row = rowsRef.current[index];
    if (!row || (!row.grossWt.trim() && !row.lessWt.trim())) return;
    // A cell that is not a number stays a draft (refused on save); it never rewrites NetWt.
    if (![row.grossWt, row.lessWt].every((cell) => Number.isFinite(Number(cell || 0)))) return;
    if (
      next instanceof HTMLElement &&
      next.getAttribute('aria-label') === `Net weight item ${index + 1}`
    )
      return;
    const net = (round((Number(row.grossWt) || 0) - (Number(row.lessWt) || 0), 3) || 0).toFixed(3);
    if (Number(net) === Number(row.netWt) && row.netWt.trim()) return;
    priorLabourCell.current[row.clientKey] = row;
    setRows((current) =>
      current.map((line, i) => (i === index ? setSalesOrderCell(line, 'netWt', net) : line)),
    );
    commitLabour(index, 'netWt');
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
      priorLabourCell.current[before.clientKey] = before;
      let next = applyOrderTagScan(before, scan);
      if (labourPolicy && labourPolicy.scope === scopeQuery)
        next = priceOrderTagRow(before, next, labourPolicy);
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
  };

  // The next-number hook is declared below this callback; its reset is read through a ref.
  const resetNextNumber = useRef<(value: string) => void>(() => undefined);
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
    setF({ ...blankOrderHeader(), taxRatePct: String(opening?.pct ?? 0) });
    setHeader(opening ? { taxCode: opening.code } : {});
    setUpiRows([]);
    setOldMetalRows([]);
    setRows([newRow(1)]);
    setSelected(null);
    resetNextNumber.current('');
    setImageRow(0);
  }, [setRows, scopeQuery, newRow]);
  const lineNet = (r: Row) => {
    try {
      return salesOrderLineNet(r, labourPolicy ?? { includesGhat: true, rateDecimals: 2 });
    } catch {
      return 0;
    } // Invalid transient input is rejected when the form is submitted.
  };
  const total = r2(rows.reduce((sum, row) => sum + (row.itCode.trim() ? lineNet(row) : 0), 0));
  /** The grid's Total row (TR_SALE_ORD.cs footer: Pcs, GrWt, LsWt, NetWt, ItAmt, LbrAmt, OthAmt, TotAmt). */
  const gridTotals = rows.reduce(
    (sum, row) => {
      const value = (text: string) => Number(text) || 0;
      if (!row.itCode.trim()) return sum;
      return {
        pcs: sum.pcs + value(row.pcs),
        gross: sum.gross + value(row.grossWt),
        less: sum.less + value(row.lessWt),
        net: sum.net + value(row.netWt),
        metal: sum.metal + value(row.itemAmount),
        labour: sum.labour + value(row.labourAmount),
        other: sum.other + value(row.otherAmount),
      };
    },
    { pcs: 0, gross: 0, less: 0, net: 0, metal: 0, labour: 0, other: 0 },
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
      }>(`/sales-orders/configuration?${scopeQuery}`)
        .then((configuration) => {
          if (cancelled || request !== policyRequest.current || scopeRef.current !== scopeQuery)
            return;
          const defaults = {
            scope: scopeQuery,
            taxes: parseOrderTaxes(configuration.taxes),
            labourType: String(configuration.labourType ?? ''),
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
            if (defaults.labourType)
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
        blocked:
          document.editBlockedReason ||
          (document.lines?.some((line: any) => line.consumed)
            ? 'This order has already been issued, tagged or delivered.'
            : undefined),
      });
      setVoucherLookup(document.voucherNo);
      // G06: the linked purchases come back with the order (GET linkedOldPurchases, the reopen view).
      linkedRef.current.load({ ...document, vchDate: hydrated.f.vchDate });
    } catch (error) {
      if (generation === documentRequest.current && scopeRef.current === scopeQuery)
        setMsg({ kind: 'err', text: errorText(error) });
    } finally {
      if (generation === documentRequest.current && scopeRef.current === scopeQuery) setBusy(false);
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
  resetNextNumber.current = next.reset;
  // U14: the number box's F1 list, Up / Down and Enter (TR_SALE_ORD.cs:10295-10298, BtnF1_Click :10089-10117).
  const refNoRef = useRef<HTMLInputElement>(null);
  const customerWrap = useRef<HTMLDivElement>(null);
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
      resetForm();
      next.clear(Number(result.vchNo));
      setMsg({
        kind: 'ok',
        text: `Sales order #${result.vchNo} ${selected ? 'updated' : 'saved'} — total ₹${Number(result.total).toLocaleString('en-IN')}`,
      });
      await load();
    } catch (error) {
      if (scopeRef.current === scopeQuery) setMsg({ kind: 'err', text: errorText(error) });
    } finally {
      if (scopeRef.current === scopeQuery) setBusy(false);
    }
  }

  async function removeOrder() {
    if (
      !editorCurrent ||
      scopeRef.current !== scopeQuery ||
      !selected ||
      !selected.version ||
      // B262: TR_SALE_ORD.cs:9696 asks this, then deletes the order even when a sale adjusted it (:9700-9745).
      !confirm('Are You Sure To Delete This Voucher now?')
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
  const printHref = (voucherNo: string) =>
    `/api/sales/order-confirmation?${scopeQuery}&vchNo=${encodeURIComponent(voucherNo)}&format=html`;

  return (
    <div style={{ minWidth: 0, maxWidth: '100%' }} className="desk-form">
      <h1>Sales Order</h1>
      {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
      <div className="panel">
        <div className="row">
          <div className="field">
            <label>Sales Order book</label>
            <BookSelect
              key={`${scope.coCode}/${scope.lcCode}/${scope.coYear}`}
              value={coBook}
              onChange={setCoBook}
              mainBooks={['SALES ORDER']}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="sales-order-number">Order number</label>
            <input
              id="sales-order-number"
              data-testid="sales-order-image-lookup"
              data-initial-focus
              value={voucherLookup}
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
          <div className="field">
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
                value={editorCurrent ? f.vchDate : ''}
                coYear={scope.coYear}
                inputRef={numberKeys.dateRef}
                onChange={(iso) => set('vchDate', iso)}
                // mVchDate_KeyDown: Enter runs SetDate then {TAB} (TR_SALE_ORD.cs:10334-10341) to Ref No (tBillNo, TabIndex 2).
                onAdvance={() => refNoRef.current?.focus()}
              />
            </div>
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
          <div className="panel">
            <div className="row">
              <div className="field" style={{ flex: 2 }} ref={customerWrap}>
                <label>Customer</label>
                <PartyPicker
                  advanceOnPick={false}
                  ariaLabel="Customer account"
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
                  value={f.acName}
                  onChange={(e) => set('acName', e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="panel">
            <h2>Sales Order Items</h2>
            {/* U222: the desktop grid's columns in its Enter order (TR_SALE_ORD.cs:7894-7900, l-so-grid-desk.png). */}
            {/* U02: the item grid (TR_SALE_ORD MSG) scrolls in its own box. */}
            <div className="desk-items">
              <table className="grid" onKeyDown={handleGridKey}>
                <thead>
                  <tr>
                    <th>TagNo</th>
                    <th>ItCode</th>
                    <th>Design</th>
                    <th>Size</th>
                    <th>Remark</th>
                    <th className="num">Pcs</th>
                    <th className="num">GrWt</th>
                    <th className="num">LsWt</th>
                    <th className="num">NetWt</th>
                    <th>RtFix</th>
                    <th className="num">ItRate</th>
                    <th className="num">ItAmt</th>
                    <th>LType</th>
                    <th className="num">LbrRate</th>
                    <th className="num">LbrAmt</th>
                    <th className="num">OthAmt</th>
                    <th>DelDate</th>
                    <th className="num">TotAmt</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {(editorCurrent ? rows : []).map((r, i) => {
                    const numberCell = (
                      field: keyof Row,
                      label: string,
                      width: number,
                      leave: (
                        index: number,
                        key: keyof Row,
                        next?: EventTarget | null,
                      ) => void = commitLabour,
                    ) => (
                      <td className="num">
                        <input
                          aria-label={`${label} item ${i + 1}`}
                          inputMode="decimal"
                          onFocus={() => focusLabour(i)}
                          onBlur={(event) => leave(i, field, event.relatedTarget)}
                          value={String(r[field] ?? '')}
                          onChange={(e) => setRow(i, field, e.target.value)}
                          style={{ width, textAlign: 'right' }}
                        />
                      </td>
                    );
                    const flagCell = (field: 'rateFix' | 'labourType', label: string) => (
                      <td>
                        <input
                          aria-label={`${label} item ${i + 1}`}
                          maxLength={1}
                          value={r[field]}
                          onChange={(e) => setRow(i, field, e.target.value.toUpperCase())}
                          style={{ width: 34, textAlign: 'center' }}
                        />
                      </td>
                    );
                    return (
                      <tr key={r.clientKey} onFocus={() => setImageRow(i)}>
                        <td>
                          {/* U248: the TagNo cell comes first (TR_SALE_ORD.cs:7490-7690); a saved row's tag is its identity. */}
                          <LookupPicker
                            entity="available-tags"
                            ariaLabel={`Tag item ${i + 1}`}
                            value={r.tagNo}
                            onChange={(v) =>
                              setRows((rs) =>
                                rs.map((row, j) => (j === i ? { ...row, tagNo: v } : row)),
                              )
                            }
                            onPick={(picked) => void scanTag(i, picked)}
                            readOnly={
                              !!selected?.original?.lines?.some(
                                (l: any) => String(l.srNo) === r.srNo,
                              )
                            }
                            resolveTypedCode
                            style={{ width: 100 }}
                          />
                        </td>
                        <td>
                          <LookupPicker
                            entity="items"
                            ariaLabel={`Item code ${i + 1}`}
                            value={r.itCode}
                            onChange={(v) => setRow(i, 'itCode', v)}
                            onPick={(item) => itemPicked(i, item)}
                            style={{ width: 90 }}
                          />
                        </td>
                        <td>
                          <input
                            aria-label={`Design item ${i + 1}`}
                            ref={(element) => {
                              if (element) designInputRefs.current.set(r.clientKey, element);
                              else designInputRefs.current.delete(r.clientKey);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'F1') {
                                event.preventDefault();
                                event.stopPropagation();
                                openDesign(i);
                              }
                            }}
                            value={r.designNo}
                            onChange={(e) => setRow(i, 'designNo', e.target.value)}
                            style={{ width: 70 }}
                          />
                          <button
                            type="button"
                            onClick={() => openDesign(i)}
                            disabled={!r.itCode}
                            aria-label={`Choose design item ${i + 1}`}
                            title="Choose design (F1)"
                          >
                            …
                          </button>
                        </td>
                        <td>
                          <input
                            aria-label={`Size item ${i + 1}`}
                            value={r.itmSize}
                            onChange={(e) => setRow(i, 'itmSize', e.target.value)}
                            style={{ width: 50 }}
                          />
                        </td>
                        <td>
                          <input
                            aria-label={`Remark item ${i + 1}`}
                            value={r.remark}
                            onChange={(e) => setRow(i, 'remark', e.target.value)}
                            style={{ width: 100 }}
                          />
                        </td>
                        {numberCell('pcs', 'Pieces', 44)}
                        {numberCell('grossWt', 'Gross weight', 64, commitWeight)}
                        {numberCell('lessWt', 'Less weight', 56, commitWeight)}
                        {numberCell('netWt', 'Net weight', 64)}
                        {flagCell('rateFix', 'Rate fix')}
                        {numberCell('rate', 'Rate', 70)}
                        <td className="num" aria-label={`Item amount item ${i + 1}`}>
                          {r.itCode.trim() && previewReady ? money(Number(r.itemAmount) || 0) : '—'}
                        </td>
                        {flagCell('labourType', 'Labour type')}
                        {numberCell('labourRate', 'Labour rate', 60)}
                        {numberCell('labourAmount', 'Labour amount', 70)}
                        {numberCell('otherAmount', 'Other amount', 60)}
                        <td>
                          <SalesOrderDeliveryCell
                            label={`Delivery date item ${i + 1}`}
                            value={r.orderDeliveryDate}
                            onChange={(iso) => setRow(i, 'orderDeliveryDate', iso)}
                          />
                        </td>
                        <td className="num" aria-label={`Total amount item ${i + 1}`}>
                          {r.itCode.trim() && previewReady ? money(lineNet(r)) : '—'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="danger"
                            aria-label={`Remove item ${i + 1}`}
                            onClick={() =>
                              setRows((rs) =>
                                rs.length > 1
                                  ? rs.filter((_, j) => j !== i)
                                  : [newRow(++parentSequence.current)],
                              )
                            }
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'right', fontWeight: 600 }}>
                      Total :
                    </td>
                    <td className="num">{gridTotals.pcs}</td>
                    <td className="num">{gridTotals.gross.toFixed(3)}</td>
                    <td className="num">{gridTotals.less.toFixed(3)}</td>
                    <td className="num">{gridTotals.net.toFixed(3)}</td>
                    <td></td>
                    <td></td>
                    <td className="num">{money(gridTotals.metal)}</td>
                    <td></td>
                    <td></td>
                    <td className="num">{money(gridTotals.labour)}</td>
                    <td className="num">{money(gridTotals.other)}</td>
                    <td></td>
                    <td className="num">
                      <b>{previewReady ? money(total) : 'Calculated on save'}</b>
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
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
              onTaxPct={setTaxPct}
              onAdvance={(amount) => set('advanceAmount', amount)}
              advanceRef={advanceRef}
            />
            {linked.node}
            <details style={{ marginTop: 8 }}>
              <summary>Order details</summary>
              <p className="muted">
                Read-only values are saved settlement values, shown for reference: rate-cut and
                allocations are not taken here. Scheme Amt joins the advance. UPI Amt is the total
                of the UPI rows below, and Old Gold / Old Silver Amt and Fine are the totals of the
                old metal rows.
              </p>
              <div className="row">
                {[...extendedHeaderFields, ...salesOrderTenderFields]
                  // B210: the tax code is the Tax row of the totals panel.
                  .filter(([key]) => key !== 'taxCode' && key !== 'billNo')
                  .map(([key, label]) => (
                    <div className="field" key={key}>
                      <label htmlFor={`sales-header-${key}`}>
                        {key === 'netAmount' ? 'Saved Net Amount' : label}
                        {readonlyHeaderFields.has(key) && (
                          <span aria-hidden="true" className="muted">
                            {' '}
                            · Read only
                          </span>
                        )}
                      </label>
                      <input
                        id={`sales-header-${key}`}
                        value={
                          key === 'upiAmount' && upiRows.length
                            ? String(upiTotal(upiRows) || '')
                            : oldMetalRows.length && key in oldMetalTotalFields
                              ? String(
                                  oldMetalGridTotals(oldMetalRows)[
                                    oldMetalTotalFields[key as keyof typeof oldMetalTotalFields]
                                  ] || '',
                                )
                              : (header[key] ?? '')
                        }
                        readOnly={readonlyHeaderFields.has(key)}
                        style={
                          readonlyHeaderFields.has(key)
                            ? {
                                backgroundColor: '#eef2f6',
                                color: '#374151',
                                borderStyle: 'dashed',
                                cursor: 'default',
                              }
                            : undefined
                        }
                        aria-description={
                          key === 'netAmount'
                            ? 'Saved calculated amount; update the item values to change the order.'
                            : key === 'upiAmount'
                              ? 'Total of the UPI rows below'
                              : key in oldMetalTotalFields
                                ? 'Total of the old metal rows below'
                                : readonlyHeaderFields.has(key)
                                  ? 'Saved value; settlement workflow is not available here'
                                  : undefined
                        }
                        onChange={(e) => {
                          headerDirty.current.add(key);
                          setHeader((h) => ({ ...h, [key]: e.target.value }));
                        }}
                      />
                    </div>
                  ))}
              </div>
              <SalesOrderUpiGrid rows={upiRows} onChange={setUpiRows} disabled={busy} />
              {!taxInvoiceBook && (
                <SalesOrderOldMetalGrid
                  rows={oldMetalRows}
                  onChange={setOldMetalRows}
                  disabled={busy}
                />
              )}
            </details>
            {(editorCurrent ? rows : []).map((row, index) => (
              <details
                key={row.clientKey}
                style={{ marginTop: 8 }}
                onFocusCapture={() => setImageRow(index)}
              >
                <summary>Item {index + 1} specifications and components</summary>
                <div className="row">
                  <div className="field">
                    <label htmlFor={`sales-line-${index}-touch`}>Touch</label>
                    <input
                      id={`sales-line-${index}-touch`}
                      aria-label={`Touch item ${index + 1}`}
                      value={row.touch}
                      onFocus={() => focusLabour(index)}
                      onBlur={() => commitLabour(index, 'touch')}
                      onChange={(e) => setRow(index, 'touch', e.target.value)}
                    />
                  </div>
                  {extendedRowFields
                    // U222: these are cells of the grid row now.
                    .filter(([key]) => !gridRowFields.has(key))
                    .map(([key, label]) => (
                      <div className="field" key={String(key)}>
                        <label htmlFor={`sales-line-${index}-${String(key)}`}>{label}</label>
                        {key === 'labourType' ? (
                          <select
                            id={`sales-line-${index}-${String(key)}`}
                            value={row.labourType}
                            onChange={(event) => setRow(index, key, event.target.value)}
                          >
                            <option value="">Net weight (default)</option>
                            <option value="N">Net weight</option>
                            <option value="G">Gross weight</option>
                            <option value="P">Pieces</option>
                            <option value="K">Kilograms</option>
                            {row.labourType && !['N', 'G', 'P', 'K'].includes(row.labourType) && (
                              <option value={row.labourType}>
                                {row.labourType} — saved default basis
                              </option>
                            )}
                          </select>
                        ) : (
                          <input
                            id={`sales-line-${index}-${String(key)}`}
                            value={String(row[key] ?? '')}
                            readOnly={readonlyRowFields.has(String(key))}
                            aria-description={
                              readonlyRowFields.has(String(key))
                                ? 'Saved source identity'
                                : undefined
                            }
                            onFocus={() => focusLabour(index)}
                            onBlur={() => commitLabour(index, key)}
                            onChange={(e) => setRow(index, key, e.target.value)}
                          />
                        )}
                      </div>
                    ))}
                </div>
                <SubDetailGrid
                  rows={row.components}
                  onRowsChange={(components) =>
                    setRows((current) =>
                      current.map((line, i) => {
                        if (i !== index) return line;
                        const componentDirty = { ...line.componentDirty };
                        const next = components.map((cell) => {
                          const child = cell as Row['components'][number];
                          if (child.isrNo) {
                            const previous = line.components.find(
                              (saved) => saved.isrNo === child.isrNo,
                            );
                            const dirty = Object.keys(SUB_DETAIL_COLUMNS).filter(
                              (key) =>
                                String((previous as any)?.[key] ?? '') !==
                                String((child as any)[key] ?? ''),
                            );
                            componentDirty[child.isrNo] = [
                              ...new Set([...(componentDirty[child.isrNo] ?? []), ...dirty]),
                            ];
                            return child;
                          }
                          if (
                            !Object.keys(SUB_DETAIL_COLUMNS).some((key) =>
                              String((child as any)[key] ?? '').trim(),
                            )
                          )
                            return child;
                          const no = (childSequences.current.get(line.clientKey) ?? 0) + 1;
                          childSequences.current.set(line.clientKey, no);
                          return { ...child, isrNo: String(no) };
                        });
                        return { ...line, components: next, componentDirty };
                      }),
                    )
                  }
                  columns={
                    Object.keys(SUB_DETAIL_COLUMNS).filter(
                      (field) =>
                        !['rtnPcs', 'rtnWt', 'brokPcs', 'brokWt', 'oldItmIsu'].includes(field),
                    ) as SubDetailField[]
                  }
                  parentLabel={`item ${index + 1}`}
                />
              </details>
            ))}
            <div className="toolbar" style={{ marginTop: 10 }}>
              <button type="button" className="ghost" onClick={appendRow}>
                + Add line
              </button>
            </div>
          </div>
        </fieldset>
        {/* U04, U102: the screen's one action bar (TR_SALE_ORD.cs, the desktop's Print Save Cancel Delete Exit). */}
        <ActionBar
          busy={busy}
          saving={busy}
          saveDisabled={!coBook || !previewReady || !!selected?.blocked || !editorCurrent}
          saveLabel={selected ? 'Update' : 'Save'}
          onPrint={selected ? () => openDocument(printHref(selected.voucherNo)) : undefined}
          onCancel={() => {
            resetForm();
            setMsg(null);
          }}
          onDelete={selected && !selected.blocked ? () => void removeOrder() : undefined}
          onExit={() => router.push('/')}
        />
      </form>

      <VoucherList
        table="SL_ORD_DATA"
        book={coBook}
        onLoad={(vchNo) => void openOrder(vchNo)}
        openKey={numberKeys.listKey}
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
      {/* U02: the web's own list of saved orders (the desktop lists them on F1, as VoucherList does) is shown on
          demand, so the form fits the window (desktop-adaptations.md). */}
      <details className="panel" style={{ overflow: 'auto' }}>
        <summary>
          <h2 style={{ display: 'inline' }}>Recent Sales Orders</h2>
        </summary>
        {listError && <p className="msg err">{listError}</p>}
        {coBook && (
          <button type="button" className="ghost" onClick={load} disabled={busy}>
            Refresh orders
          </button>
        )}
        <table className="grid">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Name</th>
              <th className="num">Total</th>
              <th className="num">Advance</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o, i) => (
              <tr key={i}>
                <td>{o.vchNo}</td>
                <td>{formatDesktopDate(o.vchDate)}</td>
                <td>{o.acCode}</td>
                <td>{o.acName}</td>
                <td className="num">{Number(o.total).toLocaleString('en-IN')}</td>
                <td className="num">{Number(o.advance).toLocaleString('en-IN')}</td>
                <td>
                  <button type="button" onClick={() => void openOrder(o.vchNo)} disabled={busy}>
                    Edit #{o.vchNo}
                  </button>{' '}
                  <a href={printHref(o.vchNo)} target="_blank" rel="noreferrer">
                    Print
                  </a>
                </td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No sales orders.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </details>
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
    </div>
  );
}
