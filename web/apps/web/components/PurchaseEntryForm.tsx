'use client';

import type { Dispatch, KeyboardEvent, ReactNode, SetStateAction } from 'react';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  purchaseAmountType,
  purchaseBill,
  purchaseDefaultLabourType,
  purchaseGridTotals,
} from '@datacare/core';
import { get, post } from '../lib/api';
import { TOUCH_UPDATE_MESSAGE } from '../lib/wholesaleLinks';
import { companyFlag, companySetting, useCompanySettingsState } from '../lib/companySettings';
import {
  applyPurchaseItem,
  editPurchaseLine,
  leavePurchaseCell,
  type PurchaseItemDefaults,
  type PurchaseLine,
  type PurchaseLinePolicy,
} from '../lib/purchaseGridLine';
import { useRoundingPolicy } from './BusinessScope';
import { ExtendedBodyCells, ExtendedHeaderCells, GridModeToggle } from './ExtendedGrid';
import { LookupPicker } from './LookupPicker';

export {
  blankPurchaseLine,
  purchaseLineCounts,
  purchaseLineFromView,
  purchaseLinesBody,
  purchaseLineWithoutItem,
  type PurchaseLine,
} from '../lib/purchaseGridLine';

/**
 * The Purchase entry grid (TR_PURC mSG_PR) and its totals, shared by the Purchase screen and the Sales screen's linked
 * old-gold purchase (owner decision 2B: a tax-invoice sale's Old Gold / Silver row opens TR_PURC on the URD book,
 * TR_SALE.cs:18756-18842). A line is worked out by lib/purchaseGridLine.ts and the bill by core's `purchaseBill`, which
 * the purchase writer uses too.
 */
/** U31: operator captions for the grid toggle, not the column count. */
export const PURCHASE_GRID_LABELS = { full: 'All columns', compact: 'Main columns' };
/** [field, caption, COL_MAST name]: the columns the Lite layout hides, and the web's own HuId of an untagged line. */
export const purchaseExtendedLineFields: Array<[keyof PurchaseLine, string, string]> = [
  ['huid', 'HuId', ''], // TR_PURC.cs:8741, tag grid column 8
  ['tblCode', 'Counter', 'COUNTER'],
  ['designNo', 'Design', 'DESIGN'],
  ['lotNo', 'Lot No', 'LOTNO'],
  ['itmLot', 'Item Lot', 'ITMLOT'],
  ['bagWt', 'Bag Wt', 'BAGWT'],
  ['psWt', 'Ps Wt', 'PSWT'],
  ['lossWt', 'Loss Wt', 'LOSSWT'],
  ['ghtPct', 'Ghat %', 'GHT%'],
  ['ghtWt', 'Ghat Wt', 'GHTWT'],
  ['labourPct', 'Labour %', 'LBR%'],
  ['lessTouch', 'Less Touch', 'LESTCH%'],
  ['convRate', 'Conv Rate', 'CONRATE'],
  ['convPct', 'Conv %', 'CON%'],
  ['otherRate', 'Other Rate', 'ORATE'],
  ['otherFineWt', 'Other Fine', 'OFINE'],
  ['mrp', 'MRP', 'MRP'],
  ['commissionPct', 'Comm %', 'COM%'],
  ['commissionAmount', 'Comm Amt', 'COMAMT'],
  ['rateType', 'Rate Type', ''], // the item's RATE_TYPE, hidden on the desktop
  ['fineCutPcs', 'Fine-cut Pcs', ''],
  ['fineCutGrossWt', 'Fine-cut Gross', ''],
  ['fineCutNetWt', 'Fine-cut Net', ''],
  ['fineCutFine', 'Fine-cut Fine', ''],
];
/** The books whose grid shows RTyp, old gold and old silver (TR_PURC.cs:6155-6169). */
export const RATE_TYPE_BOOKS = ['037', '038', '043', '044'];
export const RATE_TYPE_MESSAGE = 'Please Slelect Rate type = N - Net Wise Or F - Fine Wise';
export const REMOVE_ROW_QUESTION = 'This Row Record will Removed permantley ?';

/** COL_MAST of the PURC_AC grid by upper-cased COL_NAME (GET /purchases/entry-helps `columns`, TR_PURC.cs:6266-6290). */
export type PurchaseColumnSetup = Record<string, { caption: string; shown: boolean }>;

interface ItemInfo {
  item:
    (PurchaseItemDefaults & { dayRate: number; stockGrossWt: number; stockNetWt: number }) | null;
  goldRate: number;
  silverRate: number;
}
const itemInfo = (date: string, itCode = '', itmType = '') =>
  get<ItemInfo>(
    `/purchases/item-info?date=${encodeURIComponent(date)}${itCode ? `&itCode=${encodeURIComponent(itCode)}` : ''}${itmType ? `&itmType=${encodeURIComponent(itmType)}` : ''}`,
  );
/** The day's fine gold and silver rates, read for the old gold and old silver books (TR_PURC.cs:7452-7482). */
export const purchaseDayRates = (date: string) => itemInfo(date);

const n = (v: string) => Number(v || 0) || 0;

/**
 * The company settings the purchase arithmetic depends on, the line calculation and the bill preview: the same
 * figures the purchase writer posts (G102), so the shown total equals the saved total.
 */
export function usePurchasePricing(
  context: { book?: string; goldRate?: number; silverRate?: number } = {},
) {
  const roundingPolicy = useRoundingPolicy();
  /**
   * P4: `ITM_FINE_LOCK`, the desktop sets the fine cell's entry box read-only when this is on
   * (TR_PURC.cs:7145-7148, `TEXT_PR.ReadOnly = true`), so the computed fine cannot be overtyped.
   * There is nothing for the server to enforce: the value still posts, it just may not be retyped.
   * Blank default 'N' per MS_OPNCOMP.cs.
   */
  const settingsState = useCompanySettingsState();
  const companySettings = settingsState.values;
  const settingsReady = settingsState.status === 'ready';
  const fineLocked = settingsReady && companyFlag(companySettings, 'ITM_FINE_LOCK', 'N');
  // Row 4 is the round-off the operator types unless PR_TDS_TAX makes it TDS (TR_PURC.cs:15085); nothing else rounds.
  const tdsOn = companyFlag(companySettings, 'PR_TDS_TAX', 'N');
  // B205: a new line's L Type is MsLbrType = CO_SET.LBR_TYPE, blank -> G (TR_PURC.cs:6506; MS_OPNCOMP.cs:733-735).
  const defaultLType = purchaseDefaultLabourType(companySetting(companySettings, 'LBR_TYPE'));
  /** Decimals of a rate worked back from an amount: 0 to 3 (MS_OPNCOMP.cs:829-832, :1103-1106). */
  const places = (column: string, over: number) => {
    const value = Math.trunc(Number(companySetting(companySettings, column) ?? 0)) || 0;
    return value > 3 ? over : Math.max(value, 0);
  };
  const oldBook = RATE_TYPE_BOOKS.includes((context.book ?? '').trim());
  const policy: PurchaseLinePolicy = {
    amountType: purchaseAmountType(companySetting(companySettings, 'PR_AMT_TYPE')),
    rateDecimals: places('PR_RATE_ROF', 3),
    // ALL_ROF_REMOVE 'Y' keeps two decimals (MS_OPNCOMP.cs:1304-1309).
    labourDecimals: companyFlag(companySettings, 'ALL_ROF_REMOVE', 'N') ? 2 : places('LBR_ROF', 0),
    labourRateGeneration: companyFlag(companySettings, 'LBR_RATE_GEN', 'N'),
    oldPurchaseTouch: oldBook && companyFlag(companySettings, 'OLD_PURC_TOUCH', 'N'),
    goldRate: context.goldRate,
    silverRate: context.silverRate,
    lType: defaultLType,
  };

  /** Rows 0 to 5 of the purchase totals (TR_PURC BILL_TOTAL, :15060-15095). */
  const bill = (p: {
    lines: PurchaseLine[];
    discountPct?: string;
    discountAmount: string;
    taxRatePct: string;
    interState: boolean;
    tcsPct?: string;
    roundOff?: string;
    /** B217: the Tax and TCS amounts held since the net last changed (:15068-15074); absent, worked out. */
    taxAmount?: number;
    tcsAmount?: number;
    tdsPct?: string;
    tdsAmount?: string;
    /** TR_PURC_HM's Hm Amt and Hm Tax rows (MSG2_TOTAL 5 and 6, TR_PURC_HM.cs:9985-10023), added to the total. */
    hallmark?: { amount: number; taxPct: number };
  }) => {
    const b = purchaseBill(
      {
        lines: p.lines.map(({ grid }) => ({
          net: grid.netAmount,
          labour: grid.labourAmount,
          otherAmount: grid.otherAmount,
          otherRate: grid.otherRate,
        })),
        discountPct: n(p.discountPct ?? ''),
        discountAmount: n(p.discountAmount),
        taxRatePct: n(p.taxRatePct),
        taxAmount: p.taxAmount,
        interState: p.interState,
        tcsPct: n(p.tcsPct ?? ''),
        tcsAmount: p.tcsAmount,
        roundOff: n(p.roundOff ?? ''),
        tds: tdsOn
          ? {
              pct: n(p.tdsPct ?? ''),
              amount: (p.tdsAmount ?? '').trim() === '' ? undefined : n(p.tdsAmount!),
            }
          : null,
      },
      roundingPolicy,
    );
    const hm = p.hallmark?.amount ? p.hallmark : null;
    const hmTax = hm ? roundingPolicy.roundTaxAmount((hm.amount * hm.taxPct) / 100) : 0;
    return {
      ...b,
      lineNet: b.net,
      taxPrev: b.tax,
      tcsAmount: b.tcs,
      rofAmt: b.roundOff,
      hmTax,
      totalPrev: hm ? roundingPolicy.roundBillTotal(b.payable + hm.amount + hmTax) : b.payable,
    };
  };

  /** setLine for a grid held in `setLines`. */
  const lineSetter =
    (setLines: Dispatch<SetStateAction<PurchaseLine[]>>) =>
    (i: number, k: keyof PurchaseLine, v: string) =>
      setLines((ls) =>
        ls.map((line, j) => (j === i ? editPurchaseLine(line, k, v, policy) : line)),
      );

  return {
    settingsState,
    companySettings,
    settingsReady,
    fineLocked,
    tdsOn,
    defaultLType,
    policy,
    bill,
    lineSetter,
  };
}

type Pricing = ReturnType<typeof usePurchasePricing>;

/** The Items toolbar, the purchase line grid (TR_PURC mSG_PR) with its total row, and the item's stock under it. */
export function PurchaseLineGrid({
  lines,
  setLines,
  setLine,
  pricing,
  fullGrid,
  setFullGrid,
  testId,
  onGridKey,
  onRemoveLine,
  vchDate,
  itmType = '',
  acCode,
  book = '',
  columns = {},
  lotLocked = false,
  onStones,
}: {
  lines: PurchaseLine[];
  setLines: Dispatch<SetStateAction<PurchaseLine[]>>;
  setLine: (i: number, k: keyof PurchaseLine, v: string) => void;
  pricing: Pricing;
  fullGrid: boolean;
  setFullGrid: Dispatch<SetStateAction<boolean>>;
  testId: string;
  onGridKey: (event: KeyboardEvent<HTMLElement>) => void;
  onRemoveLine: (i: number) => void;
  /** The bill's date: the item's stock and the day's rate are read at it. */
  vchDate: string;
  /** The metal the book takes (FormItmType): blank or A for all. */
  itmType?: string;
  /** The bill's party, whose touch F1 keeps. */
  acCode: string;
  book?: string;
  columns?: PurchaseColumnSetup;
  /** LotNo and ItmLot are read-only on a saved bill (TR_PURC.cs:6870-6884). */
  lotLocked?: boolean;
  /** Enter in GrWt opens the stones of the row (TR_PURC.cs:6698-6708). */
  onStones?: (i: number) => void;
}) {
  const { fineLocked, settingsReady, defaultLType, policy } = pricing;
  const [stock, setStock] = useState<{ code: string; gross: number; net: number } | null>(null);
  const [note, setNote] = useState('');
  const rateTyped = RATE_TYPE_BOOKS.includes(book.trim());
  const itemType = itmType.trim().toUpperCase();
  const itemPath =
    itemType && itemType !== 'A'
      ? `/lookup/items?itType=${encodeURIComponent(itemType)}`
      : undefined;
  const setup = (name: string) => (name ? columns[name] : undefined);
  /** A renamed column shows the company's caption (COL_NEW_NAME). */
  const caption = (name: string, fallback: string) => {
    const row = setup(name);
    return row?.caption && row.caption.trim().toUpperCase() !== name ? row.caption : fallback;
  };
  /** A column the company hides leaves the main view; All columns still shows it. */
  const has = (name: string) => fullGrid || setup(name)?.shown !== false;
  const extra = purchaseExtendedLineFields.filter(([, , name]) => fullGrid || setup(name)?.shown);
  const extraCells = extra.map(
    ([key, label, name]): readonly [keyof PurchaseLine, string, string] => [
      key,
      caption(name, label),
      label,
    ],
  );
  const totals = purchaseGridTotals(lines.map((line) => line.grid)).sum;

  /** The cursor left ItCode, or a code was picked: the item's defaults and its stock (TR_PURC.cs:6560-6700, :6757-6781). */
  async function takeItem(i: number, code: string) {
    const line = lines[i];
    const itCode = code.trim();
    if (!line || !itCode) return;
    const asked = { touch: line.touch, west: line.westPct };
    try {
      const { item } = await itemInfo(vchDate, itCode, itemType);
      if (!item) return;
      setStock({ code: item.itCode, gross: item.stockGrossWt, net: item.stockNetWt });
      setLines((ls) =>
        ls.map((l, j) =>
          j === i ? applyPurchaseItem(l, item, asked, i === ls.length - 1, policy) : l,
        ),
      );
    } catch {
      // The save reads the item again; without its defaults the operator types the cells.
    }
  }
  /** F1 on an empty Rate cell: the item group's rate of the day (TR_PURC.cs:6438-6470). */
  async function dayRate(i: number) {
    const line = lines[i];
    if (!line?.itCode.trim() || line.grid.rate !== 0) return;
    try {
      const { item } = await itemInfo(vchDate, line.itCode.trim(), itemType);
      if (item && item.dayRate > 0) setLine(i, 'rate', item.dayRate.toFixed(2));
    } catch {
      setNote('The rate of the day could not be read');
    }
  }
  /** F1 in LotNo or ItmLot: the next lot of the item's product (TR_PURC.cs:6472-6479). */
  async function nextLot(i: number, field: 'lotNo' | 'itmLot') {
    const line = lines[i];
    if (!line?.itCode.trim() || lotLocked) return;
    const others = lines
      .filter((row, j) => j !== i && row[field].trim())
      .map((row) => ({ itCode: row.itCode.trim(), lot: row[field].trim() }));
    const query = new URLSearchParams({
      kind: field === 'lotNo' ? 'lot' : 'item',
      itCode: line.itCode.trim(),
      own: line[field].trim(),
      date: vchDate,
      others: JSON.stringify(others),
    });
    try {
      const { lotNo } = await get<{ lotNo: string }>(`/purchases/next-lot-no?${query}`);
      setLine(i, field, lotNo);
    } catch {
      setNote('The next lot number could not be read');
    }
  }
  /** F1 on Touch, West % or LRate keeps the cell as the party's default for the item (TR_PURC.cs:6481-6518). */
  async function keepTouch(i: number, field: 'touch' | 'westPct' | 'making') {
    const line = lines[i];
    if (!line) return;
    try {
      const { message } = await post<{ message: string }>('/purchases/touch', {
        acCode: acCode.trim(),
        itCode: line.itCode.trim(),
        column: { touch: 'touch', westPct: 'west', making: 'labour' }[field],
        value: n(line[field]),
        touch: n(line.touch),
      });
      setNote(message);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'The touch was not saved');
    }
  }
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const input = event.target as HTMLElement;
    const row = input.closest('tr');
    const i = row?.parentElement ? Array.from(row.parentElement.children).indexOf(row) : -1;
    const line = lines[i];
    const field = input.closest('[data-cell]')?.getAttribute('data-cell');
    if (line && event.key === 'F1' && field === 'rate') {
      event.preventDefault();
      void dayRate(i);
      return;
    }
    if (event.key === 'F1' && (field === 'lotNo' || field === 'itmLot')) {
      event.preventDefault();
      void nextLot(i, field);
      return;
    }
    if (event.key === 'F1' && (field === 'touch' || field === 'westPct' || field === 'making')) {
      event.preventDefault();
      void keepTouch(i, field);
      return;
    }
    if (line && event.key === 'Enter') {
      // GrWt cannot be passed at zero unless the item is per piece (TR_PURC.cs:6692-6696).
      if (
        field === 'grossWt' &&
        line.itCode.trim() &&
        line.grid.grossWt === 0 &&
        line.rateType !== 'P'
      ) {
        event.preventDefault();
        return;
      }
      if (field === 'urdRateType' && !/^[NF]$/.test(line.urdRateType || 'F')) {
        event.preventDefault();
        setNote(RATE_TYPE_MESSAGE);
        return;
      }
      setNote('');
      if (
        field === 'grossWt' &&
        onStones &&
        !(event.target as HTMLElement).closest('[role="dialog"]')
      ) {
        event.preventDefault();
        onStones(i);
        return;
      }
    }
    onGridKey(event);
  }
  const head = (name: string, label: string, num = true) =>
    has(name) && <th className={num ? 'num' : undefined}>{caption(name, label)}</th>;
  const sum = (value: number, digits: number, testid?: string) => (
    <td className="num" data-testid={testid}>
      {value ? value.toFixed(digits) : ''}
    </td>
  );
  return (
    <>
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h2 style={{ margin: 0 }}>Items</h2>
        <span className="spacer" />
        <GridModeToggle
          full={fullGrid}
          setFull={setFullGrid}
          extendedCount={purchaseExtendedLineFields.length}
          testId={testId}
          labels={PURCHASE_GRID_LABELS}
        />
      </div>
      {/* U02: MSG (TR_PURC.cs:4452, 1158x108) scrolls in its own box. */}
      <div className="desk-items">
        <table
          className="grid"
          data-testid="purchase-line-grid"
          onKeyDown={onKeyDown}
          // The desktop's LeaveCell: the cell shows the figure the row kept.
          onBlur={() => setLines((ls) => (ls.some((l) => l.cell) ? ls.map(leavePurchaseCell) : ls))}
        >
          <thead>
            <tr>
              <th>{`Item / ${caption('ITNAME', 'Name')}`}</th>
              <th>Tag</th>
              {/* B260: WthStk follows ItName in mSG_PR (col 7, NextDm TR_PURC.cs:6104); Counter, Design, LotNo and
                ItmLot are hidden in Lite. One letter, Y or N (:6886-6890). */}
              <th>{caption('WTHSTK', 'WthStk')}</th>
              {/* U220: the desktop row's cells in its Enter order (TR_PURC.cs:6540-6970): Pcs, GrWt, OthWt, NetWt, Touch,
                West%, Rate, Ltype, LRate, LAmt, OthAmt; then the result cells, open as on the desktop. */}
              {head('PCS', 'Pcs')}
              {head('GRWT', 'Gross')}
              {head('OTHWT', 'Oth Wt')}
              {head('NETWT', 'Net Wt')}
              {head('TOUCH', 'Touch%')}
              {head('WEST%', 'West %')}
              {head('RATE', 'Rate')}
              {head('LTYPE', 'L Type', false)}
              {head('LRATE', 'L Rate')}
              {head('LAMT', 'L Amt')}
              {head('OTHAMT', 'Oth Amt')}
              {rateTyped && <th>RTyp</th>}
              {head('FINE', 'Fine')}
              {head('ITAMT', 'It Amt')}
              {head('TOTAMT', 'Tot Amt')}
              {head('TAXPRC', 'Tax %')}
              <ExtendedHeaderCells full fields={extraCells} />
              <th className="num">{caption('NETAMT', 'Amount')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const numCell = (
                name: string,
                k: keyof PurchaseLine,
                width: number,
                label?: string,
                readOnly = false,
              ) =>
                has(name) && (
                  <td className="num">
                    <input
                      aria-label={label ? `${label} row ${i + 1}` : undefined}
                      data-cell={k}
                      style={{ width, textAlign: 'right' }}
                      value={String(l[k] ?? '')}
                      readOnly={readOnly}
                      title={readOnly ? `${label} is locked by a company setting` : undefined}
                      onChange={(e) => setLine(i, k, e.target.value)}
                    />
                  </td>
                );
              return (
                <tr key={i}>
                  <td>
                    <span style={{ display: 'inline-flex', gap: 2 }}>
                      <span onBlur={() => void takeItem(i, l.itCode)}>
                        <LookupPicker
                          entity="items"
                          searchPath={itemPath}
                          required
                          value={l.itCode}
                          onChange={(v) => setLine(i, 'itCode', v)}
                          onPick={(row) => void takeItem(i, String(row.code ?? ''))}
                          style={{ width: 80 }}
                        />
                      </span>
                      {/* ItName, filled from the item and open to typing (TR_PURC.cs:6596-6599, saved as IT_DESC :12700). */}
                      <input
                        aria-label={`Item Name row ${i + 1}`}
                        style={{ width: 110 }}
                        value={l.itDesc}
                        onChange={(e) => setLine(i, 'itDesc', e.target.value)}
                      />
                    </span>
                  </td>
                  <td>
                    {/*
                    B39: TR_PURC's TagNo cell takes a typed number, or a new one when left blank on a tag row
                    (NewTagNo, TR_PURC.cs:9302-9304); it has no help over existing tags, since a purchase creates the
                    tag. A sold or another item's tag is therefore never offered, and nothing overwrites the line.
                  */}
                    <input
                      aria-label={`Tag ${i + 1}`}
                      style={{ width: 110 }}
                      value={l.tagNo}
                      onChange={(e) => setLine(i, 'tagNo', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`WthStk row ${i + 1}`}
                      style={{ width: 28, textAlign: 'center' }}
                      maxLength={1}
                      value={l.withStock}
                      onChange={(e) => setLine(i, 'withStock', e.target.value.toUpperCase())}
                    />
                  </td>
                  {numCell('PCS', 'pcs', 36)}
                  {numCell('GRWT', 'grossWt', 60)}
                  {numCell('OTHWT', 'lessWt', 52, 'Oth Wt')}
                  {numCell('NETWT', 'netWt', 60)}
                  {numCell('TOUCH', 'touch', 48)}
                  {numCell('WEST%', 'westPct', 44, 'West %')}
                  {numCell('RATE', 'rate', 64)}
                  {has('LTYPE') && (
                    <td>
                      <input
                        aria-label={`L Type row ${i + 1}`}
                        style={{ width: 28, textAlign: 'center' }}
                        maxLength={1}
                        value={l.lType || defaultLType}
                        onChange={(e) => setLine(i, 'lType', e.target.value)}
                      />
                    </td>
                  )}
                  {numCell('LRATE', 'making', 56, 'L Rate')}
                  {numCell('LAMT', 'labourAmount', 64, 'L Amt')}
                  {numCell('OTHAMT', 'otherAmount', 56, 'Oth Amt')}
                  {rateTyped && (
                    <td>
                      {/* RTyp: F fine wise on a new row, N net wise (TR_PURC.cs:6329, :6711-6715). */}
                      <input
                        aria-label={`RTyp row ${i + 1}`}
                        data-cell="urdRateType"
                        style={{ width: 28, textAlign: 'center' }}
                        maxLength={1}
                        value={l.urdRateType || 'F'}
                        onChange={(e) => setLine(i, 'urdRateType', e.target.value)}
                      />
                    </td>
                  )}
                  {numCell('FINE', 'fineWt', 60, 'Fine Wt', fineLocked)}
                  {numCell('ITAMT', 'metalAmount', 76, 'Metal Amt')}
                  {numCell('TOTAMT', 'totAmt', 76, 'Tot Amt')}
                  {numCell('TAXPRC', 'lineTaxPct', 40, 'Line Tax %')}
                  <ExtendedBodyCells
                    full
                    fields={extraCells}
                    line={l}
                    row={i}
                    baseColumns={0}
                    setValue={(row, key, value) => setLine(row, key, value)}
                    cellProps={(_, column) => ({ 'data-cell': extraCells[column]?.[0] })}
                    readOnlyFields={lotLocked ? (['lotNo', 'itmLot'] as const) : undefined}
                  />
                  <td className="num">
                    {settingsReady ? l.grid.netAmount.toLocaleString('en-IN') : '—'}
                  </td>
                  <td>
                    <button type="button" className="danger" onClick={() => onRemoveLine(i)}>
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {/* MSG_PR_TOT (TR_PURC.cs:7501-7553). */}
          <tfoot>
            <tr data-testid="purchase-line-totals">
              <th colSpan={3}>Total</th>
              {has('PCS') && sum(totals.pcs, 0)}
              {has('GRWT') && sum(totals.grossWt, 3)}
              {has('OTHWT') && sum(totals.otherWt, 3)}
              {has('NETWT') && sum(totals.netWt, 3)}
              {has('TOUCH') && <td />}
              {has('WEST%') && <td />}
              {has('RATE') && <td />}
              {has('LTYPE') && <td />}
              {has('LRATE') && <td />}
              {has('LAMT') && sum(totals.labourAmount, 2)}
              {has('OTHAMT') && sum(totals.otherAmount, 2)}
              {rateTyped && <td />}
              {has('FINE') && sum(totals.fineWt, 3)}
              {has('ITAMT') && sum(totals.itemAmount, 2)}
              {has('TOTAMT') && sum(totals.totalAmount, 2)}
              {has('TAXPRC') && <td />}
              {extraCells.length > 0 && <td colSpan={extraCells.length} />}
              {sum(totals.netAmount, 2)}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="row muted" style={{ gap: 14, fontSize: 12 }}>
        <span data-testid="purchase-item-stock">
          {stock
            ? `Item Wt ${stock.code}: ${stock.gross.toFixed(3)} gross, ${stock.net.toFixed(3)} net`
            : 'Item Wt'}
        </span>
        {note && (
          <span className={note === TOUCH_UPDATE_MESSAGE ? 'msg ok' : 'msg err'} role="alert">
            {note}
          </span>
        )}
      </div>
    </>
  );
}

/** Compact mode's per-row panel of the columns the main view leaves out. */
export function PurchaseLineDetails({
  lines,
  fullGrid,
  setLine,
  columns = {},
  lotLocked = false,
}: {
  lines: PurchaseLine[];
  fullGrid: boolean;
  setLine: (i: number, k: keyof PurchaseLine, v: string) => void;
  columns?: PurchaseColumnSetup;
  lotLocked?: boolean;
}) {
  if (fullGrid) return null;
  const fields = purchaseExtendedLineFields.filter(([, , name]) => !(name && columns[name]?.shown));
  return (
    <>
      {lines.map((line, index) => (
        <details key={`purc-line-extra-${index}`} style={{ marginTop: 8 }}>
          <summary>Item row {index + 1}, more fields</summary>
          <div className="row">
            {fields.map(([key, label]) => (
              <div className="field" key={String(key)}>
                <label>{label}</label>
                <input
                  value={String(line[key] ?? '')}
                  readOnly={lotLocked && (key === 'lotNo' || key === 'itmLot')}
                  onChange={(e) => setLine(index, key, e.target.value)}
                />
              </div>
            ))}
          </div>
        </details>
      ))}
    </>
  );
}

const money = (v: number) =>
  v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** An amount cell the operator may type over (TR_PURC.cs:14636-14652): formatted until it takes the focus. */
function AmountCell({
  label,
  value,
  shown,
  onType,
  testId,
}: {
  label: string;
  value: number;
  shown: string;
  onType: (value: number) => void;
  testId: string;
}) {
  const fresh = useRef(false);
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      data-testid={testId}
      style={{ width: 90, textAlign: 'right' }}
      value={text ?? shown}
      onFocus={(e) => {
        // The plain figure stands in the box and is selected before the first key: a select left to a later moment lets a
        // quick key land behind the old figure. The mouse-up below must not take the selection away.
        const input = e.target;
        flushSync(() => setText(value ? String(value) : ''));
        input.select();
        fresh.current = true;
      }}
      onChange={(e) => {
        setText(e.target.value);
        onType(n(e.target.value));
      }}
      onMouseUp={(e) => {
        if (fresh.current) e.preventDefault();
        fresh.current = false;
      }}
      onBlur={() => setText(null)}
    />
  );
}

/**
 * U220: the totals panel beside the purchase grid (TR_PURC BILL_TOTAL rows, :15060-15090): Net Amt, Disc % and Disc Amt,
 * Tax Amt with the tax row and its rate, Tcs Amt, Rof Amt or Tds Amt and Total Amt, live as the lines change.
 */
export function PurchaseTotalsPanel({
  bill,
  ready,
  discountPct,
  onDiscountPctChange,
  discountAmount,
  onDiscountChange,
  taxField,
  taxRatePct,
  onTaxTyped,
  onTcsTyped,
  roundOff,
  onRoundOffChange,
  tds,
}: {
  bill: ReturnType<Pricing['bill']>;
  ready: boolean;
  discountPct: string;
  onDiscountPctChange: (value: string) => void;
  discountAmount: string;
  onDiscountChange: (value: string) => void;
  taxField: ReactNode;
  taxRatePct: string;
  onTaxTyped: (value: number) => void;
  onTcsTyped: (value: number) => void;
  roundOff: string;
  onRoundOffChange: (value: string) => void;
  /** Row 4 as TDS when PR_TDS_TAX is Y (TR_PURC.cs:15085): no typed round-off then. */
  tds: { amount: string; onChange: (value: string) => void } | null;
}) {
  const shown = (v: number) => (ready ? money(v) : '—');
  // A Disc % other than zero decides the amount (TR_PURC.cs:15064-15067).
  const byPct = n(discountPct) !== 0;
  // One band under the grid; in the desktop layout (desk-form) it is the label/value list MSG2_TOTAL beside the footer
  // panels (TR_PURC.cs:4581, 441x225).
  return (
    <table
      className="grid desk-vtable desk-right"
      data-testid="purchase-totals"
      style={{ marginTop: 6, width: 'auto' }}
    >
      <thead>
        <tr>
          <th className="num">Net Amt</th>
          <th className="num">Disc % / Amt</th>
          <th>Tax</th>
          <th className="num">Tax Amt</th>
          <th className="num">Tcs Amt</th>
          <th className="num">{tds ? 'Tds Amt' : 'Rof Amt'}</th>
          <th className="num">Total Amt</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="num" data-testid="purchase-total-net">
            {shown(bill.lineNet)}
          </td>
          <td className="num">
            <span style={{ display: 'inline-flex', gap: 4 }}>
              <input
                aria-label="Disc %"
                title="Of the labour total"
                style={{ width: 44, textAlign: 'right' }}
                value={discountPct}
                onChange={(e) => onDiscountPctChange(e.target.value)}
              />
              <input
                aria-label="Disc Amt"
                style={{ width: 90, textAlign: 'right' }}
                value={byPct ? (ready ? bill.discount.toFixed(2) : '') : discountAmount}
                readOnly={byPct}
                onChange={(e) => onDiscountChange(e.target.value)}
              />
            </span>
          </td>
          <td>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {taxField}
              <span className="muted" data-testid="purchase-total-tax-pct">
                {taxRatePct ? `${taxRatePct}%` : ''}
              </span>
            </span>
          </td>
          <td className="num">
            <AmountCell
              label="Tax Amt"
              testId="purchase-total-tax"
              value={bill.taxPrev}
              shown={shown(bill.taxPrev)}
              onType={onTaxTyped}
            />
          </td>
          <td className="num">
            <AmountCell
              label="Tcs Amt"
              testId="purchase-total-tcs"
              value={bill.tcsAmount}
              shown={shown(bill.tcsAmount)}
              onType={onTcsTyped}
            />
          </td>
          <td className="num">
            {tds ? (
              <input
                aria-label="Tds Amt"
                style={{ width: 80, textAlign: 'right' }}
                value={tds.amount !== '' ? tds.amount : bill.tds ? String(bill.tds) : ''}
                onChange={(e) => tds.onChange(e.target.value)}
              />
            ) : (
              <input
                aria-label="Rof Amt"
                style={{ width: 80, textAlign: 'right' }}
                value={roundOff}
                onChange={(e) => onRoundOffChange(e.target.value)}
              />
            )}
          </td>
          <td className="num" data-testid="purchase-total-amt">
            <b>{shown(bill.totalPrev)}</b>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
