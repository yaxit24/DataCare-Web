'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBusinessScope } from '../../../../components/BusinessScope';
import {
  DesktopDateInput,
  type DesktopDateInputHandle,
} from '../../../../components/DesktopDateInput';
import { codeHelp } from '../../../../components/CodeHelp';
import { CodeBox } from './CodeBox';
import {
  MnemonicCaption,
  mnemonicProps,
  useReportMnemonics,
} from '../../../../components/MnemonicCaption';
import { ItemPicker, type PickerItem } from './ItemPicker';
import { get } from '../../../../lib/api';
import { openDocument } from '../../../../lib/openDocument';
import { MovementGrid, SummaryGrid } from './StockGrids';
import { NO_RIGHTS, useStockReport } from './useStockReport';
import { DIMENSIONS, ITEM_TYPES, type Dimension, type Filters } from './types';

/**
 * Report -> Stock Report: the desktop RP_STOCK form (MDI_FORM.cs:8881-8890), on its own route; Tag Stock
 * (RP_TAG) stays on /reports/tag-stock.
 *
 * A dimension button runs the summary (RP_STOCK.cs:5139-6088); a double click or Enter on a figure cell opens
 * the movements behind it (RP_STOCK.cs:2816) and Esc or Back returns (RP_STOCK.cs:3992). G, I and P run Group,
 * Item and Product (RP_STOCK.cs:3954-3987) when focus is not in a text box or drop-down, which takes the letter; Up and
 * Down go to the grid from any control but a drop-down (NextDm :3997-4000). Ticking Gross Wise Weight does not
 * refresh the grid (RP_STOCK.cs:5710). Print and Excel need the Print right.
 */
const TEXT_FILTERS: Array<[keyof Filters, string, string]> = [
  ['grCode', 'Gr Code', 'sr-gr'],
  ['prCode', 'Pr Code', 'sr-pr'],
  ['itCode', 'It Code', 'sr-it'],
  ['designNo', 'Design', 'sr-design'],
  ['safe', 'Safe', 'sr-safe'],
  ['tblCode', 'Counter', 'sr-counter'],
  ['tagNo', 'TagNo', 'sr-tag'],
  ['acCode', 'AcCode', 'sr-ac'],
];
/**
 * The code boxes that open a help on Enter (RP_STOCK.cs:5721-6179); TagNo has none. The Design help lists the designs of
 * MAIN_STOCK with their items, not a master (U149, NextDm RP_STOCK.cs:6167-6199).
 */
const HELP_ENTITY: Partial<
  Record<keyof Filters, { entity: string; help: ReturnType<typeof codeHelp> }>
> = {
  prCode: { entity: 'products', help: codeHelp('products') },
  grCode: { entity: 'groups', help: codeHelp('groups') },
  itCode: {
    entity: 'items',
    help: codeHelp('items', { spec: 'stock-items', order: ['IT_TYPE', 'name'] }),
  },
  designNo: { entity: 'stock-designs', help: codeHelp('stock-designs') },
  acCode: { entity: 'accounts', help: codeHelp('accounts') },
};
/** The boxes' MaxLength (RP_STOCK.cs:2591, :2607, :2667, :2718, :2734, :2750). */
const MAX_LENGTH: Partial<Record<keyof Filters, number>> = {
  grCode: 3,
  prCode: 2,
  itCode: 6,
  tagNo: 15,
  acCode: 15,
  designNo: 15,
};
/** U147: the buttons' captions with their access letters (NextDm RP_STOCK.cs:1964-2542, :2706). */
const DIMENSION_CAPTION: Record<Dimension, string> = {
  item: '&Item',
  product: '&Product',
  group: '&Group',
  design: '&Design',
  safe: '&Safe',
  counter: '&Counter',
  trading: 'T&rading',
  size: '&Size',
};
const KEY_DIMENSION: Record<string, Dimension> = { g: 'group', i: 'item', p: 'product' };

export default function StockReportPage() {
  const router = useRouter();
  const s = useStockReport();
  const { filters, setFilters, result, movements, error, message, busy } = s;
  const { coYear } = useBusinessScope();
  const fromDate = useRef<DesktopDateInputHandle>(null);
  const toDate = useRef<DesktopDateInputHandle>(null);
  const [search, setSearch] = useState('');
  /** The text the rows are narrowed by: a new run shows every row and leaves the text in the box (RP_STOCK.cs:4822). */
  const [found, setFound] = useState('');
  const [picker, setPicker] = useState<PickerItem[] | null>(null);
  const gridRef = useRef<HTMLTableElement | null>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const screen = useRef<HTMLDivElement | null>(null);
  /** BtnExit reads "E&xit" when the form opens and "&Exit" once a run or Cancel has set it (RP_STOCK.cs:1964, :3747, :5125). */
  const [exitCaption, setExitCaption] = useState('E&xit');
  useReportMnemonics(screen);

  const rows = useMemo(() => {
    if (!result) return [];
    const needle = found.trim().toLowerCase();
    return needle ? result.rows.filter((r) => r.name.toLowerCase().includes(needle)) : result.rows;
  }, [result, found]);

  /**
   * The form's KeyDown takes G, I and P, with Alt too, and puts the cursor on their button (RP_STOCK.cs:3954-3978); the
   * other Alt letters only click, and the cursor stays (U352).
   */
  const runDimension = (d: Dimension) => {
    setExitCaption('&Exit');
    setFound('');
    void s.run(d);
    // After the event: a letter pressed in a box still lands in that box before the button takes the cursor.
    if (d === 'group' || d === 'item' || d === 'product')
      setTimeout(() => buttons.current[d]?.focus());
  };
  // RP_STOCK.cs:3713: the open-time warning about a movement dated after today (a MsgBox; To is already its date).
  useEffect(() => {
    if (s.futureWarning) window.alert(s.futureWarning);
  }, [s.futureWarning]);
  const latest = useRef({ runDimension, back: s.back, open: false, exit: router.back });
  latest.current = {
    runDimension,
    back: s.back,
    open: movements !== null,
    exit: router.back,
  };

  // Form-level keys (RP_STOCK.cs:3954-4012). Esc: Back from a drill-down, else close the screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (document.querySelector('[data-lookup-open]')) return;
        e.preventDefault();
        if (latest.current.open) latest.current.back();
        else latest.current.exit();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const cell = gridRef.current?.querySelector<HTMLElement>('td[tabindex]');
        if (!cell || gridRef.current?.contains(target) || target?.tagName === 'SELECT') return;
        if (document.querySelector('[data-lookup-open]')) return;
        e.preventDefault();
        cell.focus();
        return;
      }
      const dim = KEY_DIMENSION[e.key.toLowerCase()];
      // RP_STOCK_KeyDown (RP_STOCK.cs:3959-3978); a help open over it takes its own keys. A letter typed into a text box is
      // text, as on the running desktop (U338); the date boxes take no letters.
      const typing =
        target instanceof HTMLInputElement && target.matches('[type="text"], :not([type])');
      if (typing && target.id !== 'sr-from' && target.id !== 'sr-to') return;
      if (dim && !document.querySelector('[data-lookup-open], [role="alertdialog"]')) {
        latest.current.runDimension(dim);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const print = async () => {
    // The Print right is checked first (RP_STOCK.cs:4024); the document is then built from the boxes as they stand.
    const from = fromDate.current?.commit();
    const to = from && toDate.current?.commit();
    if (!from || !to) return;
    const url = s.printUrl({ fromDate: from, toDate: to });
    if (await s.exportFile('csv')) openDocument(url);
  };
  const excel = async () => {
    // The grid on screen (RP_STOCK.cs:3247-3297): the movements while a drill-down is open, else the summary as searched.
    const blob = await s.exportFile(
      'xlsx',
      movements
        ? {
            grid: 'movements',
            key: movements.row.code,
            rowType: movements.row.itType,
            column: movements.column,
          }
        : found.trim()
          ? { name: found.trim() }
          : {},
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = movements ? 'stock-report-movements.xlsx' : 'stock-report.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** InOut (RP_STOCK.cs:5857): list the items of the chosen Item Type with tick boxes. */
  const openPicker = async () => {
    s.notify('');
    try {
      setPicker(
        await get<PickerItem[]>(
          `/reports/stock-report/item-ledger/items?itemType=${encodeURIComponent(filters.itemType.slice(0, 1))}`,
        ),
      );
    } catch {
      setPicker([]);
    }
  };
  /** Ok of the picker (RP_STOCK.cs:5927): nothing ticked answers the desktop text, otherwise the ledger prints. */
  const pickerOk = (codes: string[]) => {
    setPicker(null);
    if (codes.length === 0) {
      s.notify('Item Selection Not Done...');
      return;
    }
    const q = new URLSearchParams({
      items: codes.join(','),
      fromDate: filters.fromDate,
      toDate: filters.toDate,
    });
    openDocument(`/api/reports/stock-report/item-ledger.pdf?${q.toString()}`);
  };

  if (s.noRights)
    return (
      <div>
        <h1>Stock Report</h1>
        <div className="msg err" role="alert" data-testid="stock-no-rights">
          {NO_RIGHTS}
        </div>
      </div>
    );

  return (
    <div className="desk-form desk-report" aria-busy={busy}>
      <h1>Stock Report</h1>
      <div className="panel" ref={screen}>
        <div className="stock-filters">
          <div className="row">
            {/* One "Date" caption before From and To (Label2, NextDm RP_STOCK.cs:2566); the boxes keep their own names. */}
            <div className="field">
              <label htmlFor="sr-from">Date</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <DesktopDateInput
                  ref={fromDate}
                  id="sr-from"
                  label="From"
                  bare
                  coYear={coYear}
                  value={filters.fromDate}
                  // RP_STOCK.cs:3717, :4262: the cursor opens in From (U129).
                  autoFocus
                  onChange={(iso) => setFilters({ fromDate: iso })}
                  onAdvance={() => toDate.current?.focus()}
                />
                <DesktopDateInput
                  ref={toDate}
                  id="sr-to"
                  label="To"
                  bare
                  coYear={coYear}
                  value={filters.toDate}
                  onChange={(iso) => setFilters({ toDate: iso })}
                  onAdvance={() => document.getElementById('sr-search')?.focus()}
                />
              </div>
            </div>
            <div className="field">
              {/* Label4 "Item" and the search box's "Advance Search" prompt (RP_STOCK.cs:2618, :2118), U150. */}
              <label htmlFor="sr-search">Item</label>
              <input
                id="sr-search"
                data-sr-field
                value={search}
                placeholder="Advance Search"
                // A drill-down disables the search box until Back (RP_STOCK.cs:2832, :3983).
                disabled={movements !== null}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setFound(e.target.value);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="sr-ittype">Item Type</label>
              <select
                id="sr-ittype"
                data-sr-field
                value={filters.itemType}
                onChange={(e) => setFilters({ itemType: e.target.value })}
              >
                {ITEM_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sr-stype">Stock Type</label>
              <select
                id="sr-stype"
                data-sr-field
                value={filters.stockType}
                onChange={(e) => setFilters({ stockType: e.target.value as Filters['stockType'] })}
              >
                <option value="all">All</option>
                <option value="tag">Tag</option>
                <option value="item">Item</option>
              </select>
            </div>
            <div className="field report-check">
              <label>
                <input
                  type="checkbox"
                  checked={filters.gross}
                  onChange={(e) => s.setGross(e.target.checked)}
                />{' '}
                Gross Wise Weight
              </label>
            </div>
          </div>
          <div className="row">
            {TEXT_FILTERS.map(([key, label, id]) => (
              <div className="field" key={key}>
                <label htmlFor={id}>{label}</label>
                {key === 'safe' || key === 'tblCode' ? (
                  // U146: cboSafe and cboTable are drop-downs, a blank first (RP_STOCK.cs:3641-3677); Counter shows the
                  // TABLE_MAST name and filters its code (AryTableCode, :4313-4316).
                  <select
                    id={id}
                    data-sr-field
                    value={String(filters[key])}
                    style={{ width: 120 }}
                    onChange={(e) => setFilters({ [key]: e.target.value })}
                  >
                    <option value="" />
                    {key === 'safe'
                      ? s.safes.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))
                      : s.counters.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                  </select>
                ) : HELP_ENTITY[key] ? (
                  <CodeBox
                    id={id}
                    {...HELP_ENTITY[key]}
                    maxLength={MAX_LENGTH[key]}
                    value={String(filters[key])}
                    onChange={(v) => setFilters({ [key]: v })}
                    blankIsKnown={key === 'acCode'}
                    onKnown={key === 'acCode' ? () => runDimension('item') : undefined}
                  />
                ) : (
                  <input
                    id={id}
                    data-sr-field
                    value={String(filters[key])}
                    maxLength={MAX_LENGTH[key]}
                    style={{ width: 110 }}
                    onChange={(e) => setFilters({ [key]: e.target.value.toUpperCase() })}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="stock-buttons">
          {DIMENSIONS.map((d) => (
            <button
              key={d.value}
              type="button"
              className="ghost"
              ref={(el) => {
                buttons.current[d.value] = el;
              }}
              disabled={!s.ready}
              onClick={() => runDimension(d.value)}
              {...(d.value === 'safe' && s.itemLot
                ? {}
                : mnemonicProps(DIMENSION_CAPTION[d.value]))}
            >
              {/* "Item Lot" replaces "&Safe" at load, with no access letter (RP_STOCK.cs:3691). */}
              {d.value === 'safe' && s.itemLot ? (
                'Item Lot'
              ) : (
                <MnemonicCaption caption={DIMENSION_CAPTION[d.value]} />
              )}
            </button>
          ))}
        </div>
        <div className="toolbar voucher-actions">
          {/* The bottom bar: Print, Excel, Cancel, InOut, Exit (PnlBotam, RP_STOCK.cs:1939-2017), U150. Print and Excel
              work with no run (U148). */}
          <button type="button" className="ghost" onClick={() => void print()}>
            Print
          </button>
          <button type="button" className="ghost" onClick={() => void excel()}>
            Excel
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              // CLEAR_DATA ends in tSerchAll.Focus(); the search box is a DevExpress TextEdit, not a TextBox, so its text
              // stays (RP_STOCK.cs:3709-3751).
              setExitCaption('&Exit');
              setPicker(null); // PnlIt.Visible = false (:3746)
              void s.clear().then(() => document.getElementById('sr-search')?.focus());
            }}
            {...mnemonicProps('&Cancel')}
          >
            <MnemonicCaption caption="&Cancel" />
          </button>
          <button
            type="button"
            className="ghost"
            disabled={!s.ready}
            onClick={() => void openPicker()}
            {...mnemonicProps('&InOut')}
          >
            <MnemonicCaption caption="&InOut" />
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => (movements ? s.back() : router.back())}
            {...mnemonicProps(movements ? '&Back' : exitCaption)}
          >
            <MnemonicCaption caption={movements ? '&Back' : exitCaption} />
          </button>
        </div>
      </div>
      {picker && <ItemPicker items={picker} onOk={pickerOk} onCancel={() => setPicker(null)} />}
      {error && (
        <div className="msg err" role="alert" data-testid="stock-error">
          {error}
        </div>
      )}
      {message && (
        <div className="msg err" role="alert" data-testid="stock-message">
          {message}
        </div>
      )}
      {result && !movements && (
        <>
          {/* The desktop shows no title line over the grid (U150); the title is the print's. */}
          <SummaryGrid
            result={result}
            rows={rows}
            onDrill={s.drill}
            gridRef={gridRef}
            searching={found.trim() !== ''}
          />
        </>
      )}
      {movements && (
        <MovementGrid
          data={movements.data}
          lotCaption={s.dimension === 'safe'}
          onZoom={(row) => {
            void s.zoom(row).then((a) => {
              if (a?.action !== 'open') return;
              const q = new URLSearchParams({ vchNo: a.vchNo, coBook: a.coBook, lcCode: a.lcCode });
              if (a.mode) q.set('mode', a.mode);
              router.push(`${a.path}?${q.toString()}`);
            });
          }}
        />
      )}
    </div>
  );
}
