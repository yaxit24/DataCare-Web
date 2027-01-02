'use client';

import type { Dispatch, KeyboardEvent, ReactNode, RefObject, SetStateAction } from 'react';
import { Fragment, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  purchaseAmountType,
  purchaseBill,
  purchaseDefaultLabourType,
  purchaseGridTotals,
  round,
  type PurchaseGridColumn,
} from '@datacare/core';
import { get } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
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
/**
 * The Lite company's Column Setup of the item grid (COL_MAST 'PURC_AC') as the installer ships it: the columns it hides.
 * It holds until the company's own setup is read.
 */
const LITE_SETUP: PurchaseColumnSetup = Object.fromEntries(
  [
    ...[
      'COUNTER',
      'DESIGN',
      'LOTNO',
      'ITMLOT',
      'BAGWT',
      'PSWT',
      'GHT%',
      'GHTWT',
      'NETFINE',
      'CONRATE',
    ],
    ...['CON%', 'LBR%', 'ORATE', 'OFINE', 'MRP', 'COM%', 'COMAMT'],
  ].map((name) => [name, { caption: '', shown: false }]),
);
type LineCell = readonly [
  /** COL_MAST name: a row with N hides the column, any other leaves it on the grid (TR_PURC.cs:6266-6290). */
  name: string,
  field: keyof PurchaseLine,
  caption: string,
  width: number,
  label?: string,
];
/**
 * mSG_PR's cells in its column order, which is the Enter order (TR_PURC.cs:6065-6230): a hidden column is stepped over.
 * WthStk, RTyp, NetFine and LType are drawn on their own. The columns the desktop never opens (LossWt, LesTch%, the item's
 * rate type) have no cell; a stored line keeps their values.
 */
const CELLS_BEFORE_STOCK: readonly LineCell[] = [
  ['COUNTER', 'tblCode', 'Counter', 44],
  ['DESIGN', 'designNo', 'Design', 70],
  ['LOTNO', 'lotNo', 'Lot No', 70],
  ['ITMLOT', 'itmLot', 'Item Lot', 70],
];
const CELLS_TO_FINE: readonly LineCell[] = [
  ['BAGWT', 'bagWt', 'Bag Wt', 52],
  ['PCS', 'pcs', 'Pcs', 36],
  ['PSWT', 'psWt', 'Ps Wt', 52],
  ['GRWT', 'grossWt', 'Gross', 60],
  ['OTHWT', 'lessWt', 'Oth Wt', 52],
  ['NETWT', 'netWt', 'Net Wt', 60],
  ['GHT%', 'ghtPct', 'Ghat %', 44],
  ['GHTWT', 'ghtWt', 'Ghat Wt', 52],
  ['TOUCH', 'touch', 'Touch%', 48],
  ['WEST%', 'westPct', 'West %', 44],
  ['FINE', 'fineWt', 'Fine', 60, 'Fine Wt'],
];
const CELLS_TO_RATE: readonly LineCell[] = [
  ['CONRATE', 'convRate', 'Conv Rate', 60],
  ['CON%', 'convPct', 'Conv %', 44],
  ['RATE', 'rate', 'Rate', 64],
];
const CELLS_TO_LABOUR: readonly LineCell[] = [
  ['ITAMT', 'metalAmount', 'It Amt', 76, 'Metal Amt'],
  ['LBR%', 'labourPct', 'Labour %', 44],
];
const CELLS_TO_NET: readonly LineCell[] = [
  ['LRATE', 'making', 'L Rate', 56],
  ['LAMT', 'labourAmount', 'L Amt', 64],
  ['OTHAMT', 'otherAmount', 'Oth Amt', 56],
  ['ORATE', 'otherRate', 'Other Rate', 56],
  ['OFINE', 'otherFineWt', 'Other Fine', 56],
  ['MRP', 'mrp', 'MRP', 60],
  ['TOTAMT', 'totAmt', 'Tot Amt', 76],
  ['COM%', 'commissionPct', 'Comm %', 44],
  ['COMAMT', 'commissionAmount', 'Comm Amt', 60],
  ['TAXPRC', 'lineTaxPct', 'Tax %', 40, 'Line Tax %'],
];
/** MSG_PR_TOT's figures and their decimals (TR_PURC.cs:7501-7553). */
const TOTALLED: Partial<Record<keyof PurchaseLine, readonly [PurchaseGridColumn, number]>> = {
  pcs: ['pcs', 0],
  grossWt: ['grossWt', 3],
  lessWt: ['otherWt', 3],
  netWt: ['netWt', 3],
  ghtWt: ['ghtWt', 3],
  fineWt: ['fineWt', 3],
  metalAmount: ['itemAmount', 2],
  labourAmount: ['labourAmount', 2],
  otherAmount: ['otherAmount', 2],
  otherFineWt: ['otherFine', 3],
  totAmt: ['totalAmount', 2],
  commissionAmount: ['commissionAmount', 2],
};
/** NetFine, worked out each time a cell is left and never saved (TR_PURC.cs:7131-7138). */
export const purchaseNetFine = (g: PurchaseLine['grid']): number =>
  round(
    g.netWt !== 0 && g.touch !== 0
      ? ((g.netWt + g.ghtWt) * (g.touch + g.westPct - g.lessTouch)) / 100
      : g.netWt + g.ghtWt,
    3,
  );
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
  onGridKey,
  vchDate,
  itmType = '',
  acCode,
  book = '',
  columns = LITE_SETUP,
  lotLocked = false,
  onStones,
  entry,
}: {
  lines: PurchaseLine[];
  /** Counts the bills the form has held: an answer for another one is dropped (U498). */
  entry?: RefObject<number>;
  setLines: Dispatch<SetStateAction<PurchaseLine[]>>;
  setLine: (i: number, k: keyof PurchaseLine, v: string) => void;
  pricing: Pricing;
  /** The grid's keys: Enter on the last cell gives a new row, Ctrl+D removes one after its question. */
  onGridKey: (event: KeyboardEvent<HTMLElement>) => void;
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
  const { post } = useScreenApi();
  const { fineLocked, settingsReady, defaultLType, policy } = pricing;
  const [stock, setStock] = useState<{ code: string; gross: number; net: number } | null>(null);
  const [note, setNote] = useState('');
  const rateTyped = RATE_TYPE_BOOKS.includes(book.trim());
  const itemType = itmType.trim().toUpperCase();
  const itemPath =
    itemType && itemType !== 'A'
      ? `/lookup/items?itType=${encodeURIComponent(itemType)}`
      : undefined;
  /** A renamed column shows the company's caption (COL_NEW_NAME). */
  const caption = (name: string, fallback: string) => {
    const own = columns[name]?.caption.trim();
    return own && own.toUpperCase() !== name ? own : fallback;
  };
  const has = (name: string) => columns[name]?.shown !== false;
  const totals = purchaseGridTotals(lines.map((line) => line.grid)).sum;
  const netFine = lines.reduce((sum, line) => round(sum + purchaseNetFine(line.grid), 3), 0);

  /** U498: the row of the same bill with the item it was asked for, and nothing typed in the cell since. */
  const linesNow = useRef(lines);
  linesNow.current = lines;
  const still = (i: number, line: PurchaseLine, field: 'rate' | 'lotNo' | 'itmLot') => {
    const row = linesNow.current[i];
    return row?.itCode === line.itCode && row[field] === line[field];
  };
  /** The cursor left ItCode, or a code was picked: the item's defaults and its stock (TR_PURC.cs:6560-6700, :6757-6781). */
  async function takeItem(i: number, code: string) {
    const line = lines[i];
    const itCode = code.trim();
    if (!line || !itCode) return;
    const asked = {
      ...{ touch: line.touch, west: line.westPct, lotNo: line.lotNo, itmLot: line.itmLot },
    };
    const bill = entry?.current;
    try {
      const { item } = await itemInfo(vchDate, itCode, itemType);
      if (!item || bill !== entry?.current) return;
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
      if (still(i, line, 'rate') && item && item.dayRate > 0)
        setLine(i, 'rate', item.dayRate.toFixed(2));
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
      if (still(i, line, field)) setLine(i, field, lotNo);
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
  const heads = (cells: readonly LineCell[]) =>
    cells
      .filter(([name]) => has(name))
      .map(([name, , label]) => (
        <th key={name} className="num">
          {caption(name, label)}
        </th>
      ));
  const cellsOf = (cells: readonly LineCell[], l: PurchaseLine, i: number) =>
    cells
      .filter(([name]) => has(name))
      .map(([name, field, title, width, label = title]) => {
        const readOnly =
          (field === 'fineWt' && fineLocked) ||
          (lotLocked && (field === 'lotNo' || field === 'itmLot'));
        return (
          <td key={name} className="num">
            <input
              aria-label={`${label} row ${i + 1}`}
              data-cell={field}
              // A read-only cell still takes the cursor, as the desktop's entry box does.
              data-enter-stop
              style={{ width, textAlign: 'right' }}
              value={String(l[field] ?? '')}
              readOnly={readOnly}
              title={
                field === 'fineWt' && fineLocked
                  ? `${label} is locked by a company setting`
                  : undefined
              }
              onChange={(e) => setLine(i, field, e.target.value)}
            />
          </td>
        );
      });
  const totalsOf = (cells: readonly LineCell[]) =>
    cells
      .filter(([name]) => has(name))
      .map(([name, field]) => {
        const of = TOTALLED[field];
        return of ? <Fragment key={name}>{sum(totals[of[0]], of[1])}</Fragment> : <td key={name} />;
      });
  const sum = (value: number, digits: number, testid?: string) => (
    <td className="num" data-testid={testid}>
      {value ? value.toFixed(digits) : ''}
    </td>
  );
  return (
    <>
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h2 style={{ margin: 0 }}>Items</h2>
        {/* On the heading's line, so that a message does not push the form down (U02). */}
        <span className="muted" style={{ fontSize: 12 }} data-testid="purchase-item-stock">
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
              <th className="sr">Sr</th>
              <th>Item</th>
              <th>{caption('ITNAME', 'Name')}</th>
              {heads(CELLS_BEFORE_STOCK)}
              {/* B260: WthStk always shows; one letter, Y or N (:6886-6890). */}
              <th>{caption('WTHSTK', 'WthStk')}</th>
              {heads(CELLS_TO_FINE)}
              {has('NETFINE') && <th className="num">{caption('NETFINE', 'NetFine')}</th>}
              {heads(CELLS_TO_RATE)}
              {rateTyped && <th>RTyp</th>}
              {heads(CELLS_TO_LABOUR)}
              {has('LTYPE') && <th>{caption('LTYPE', 'L Type')}</th>}
              {heads(CELLS_TO_NET)}
              <th className="num">{caption('NETAMT', 'Amount')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="sr muted">{i + 1}</td>
                <td>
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
                </td>
                <td>
                  <span style={{ display: 'inline-flex', gap: 2 }}>
                    {/* ItName, filled from the item and open to typing (TR_PURC.cs:6596-6599, saved as IT_DESC :12700). */}
                    <input
                      aria-label={`Item Name row ${i + 1}`}
                      style={{ width: 110 }}
                      value={l.itDesc}
                      onChange={(e) => setLine(i, 'itDesc', e.target.value)}
                    />
                    {/* PUR-082: tags are given in the tag grid (TR_PURC.cs:8895-8898). A bill the web saved with a tag on
                        its line keeps it, and shows it here. */}
                    {l.tagNo && (
                      <span className="muted" data-testid={`purchase-line-tag-${i + 1}`}>
                        Tag {l.tagNo}
                      </span>
                    )}
                  </span>
                </td>
                {cellsOf(CELLS_BEFORE_STOCK, l, i)}
                <td>
                  <input
                    aria-label={`WthStk row ${i + 1}`}
                    style={{ width: 28, textAlign: 'center' }}
                    maxLength={1}
                    value={l.withStock}
                    onChange={(e) => setLine(i, 'withStock', e.target.value.toUpperCase())}
                  />
                </td>
                {cellsOf(CELLS_TO_FINE, l, i)}
                {has('NETFINE') && (
                  <td className="num">
                    {/* Worked out again when it is left, so typing in it changes nothing (TR_PURC.cs:7131-7138). */}
                    <input
                      aria-label={`NetFine row ${i + 1}`}
                      data-enter-stop
                      readOnly
                      style={{ width: 60, textAlign: 'right' }}
                      value={purchaseNetFine(l.grid) || ''}
                    />
                  </td>
                )}
                {cellsOf(CELLS_TO_RATE, l, i)}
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
                {cellsOf(CELLS_TO_LABOUR, l, i)}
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
                {cellsOf(CELLS_TO_NET, l, i)}
                <td className="num">
                  {/* The last cell: Enter on it gives the next row (TR_PURC.cs:6725-6746). */}
                  <span tabIndex={-1} data-enter-stop>
                    {settingsReady ? l.grid.netAmount.toLocaleString('en-IN') : '—'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          {/* MSG_PR_TOT (TR_PURC.cs:7501-7553). */}
          <tfoot>
            <tr data-testid="purchase-line-totals">
              <th colSpan={3}>Total</th>
              {totalsOf(CELLS_BEFORE_STOCK)}
              <td />
              {totalsOf(CELLS_TO_FINE)}
              {has('NETFINE') && sum(netFine, 3)}
              {totalsOf(CELLS_TO_RATE)}
              {rateTyped && <td />}
              {totalsOf(CELLS_TO_LABOUR)}
              {has('LTYPE') && <td />}
              {totalsOf(CELLS_TO_NET)}
              {sum(totals.netAmount, 2)}
            </tr>
          </tfoot>
        </table>
      </div>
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
      className="grid desk-vtable"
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
