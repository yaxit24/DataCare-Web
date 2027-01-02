'use client';
import { nextGridSort, sortGridRows, type GridSort } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyEvent } from 'react';
import { ApiError, get } from '../../../../lib/api';
import { LookupPicker } from '../../../../components/LookupPicker';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { isoToDesktop, parseDesktopDate } from './dateText';
import { isNumber, TagStockGrid } from './TagStockGrid';
import { codeHelp } from '../../../../components/CodeHelp';
import { CodeBox } from '../stock-report/CodeBox';
import {
  MnemonicCaption,
  mnemonicProps,
  useReportMnemonics,
} from '../../../../components/MnemonicCaption';
import { COUNTER_QUESTION, useTagStock } from './useTagStock';
import {
  IT_TYPES,
  type TagStockCheckKind,
  type TagStockFilters,
  type TagStockTab,
  type TagStockView,
} from './types';
import { todayLocal } from '../../../../lib/localDate';

/**
 * Report → Tag Stock: the desktop RP_TAG form (MDI_FORM.cs:8891-8900), "Tag Wise" and "Tag Summ".
 *
 * Nothing runs on open; each mode button runs its own query (RP_TAG.cs:3977-4325): In/Out read the dated rows,
 * Stock/Mrp the signed-movement balance as of To (From is ignored), Apr the pending approvals, All the movement
 * history. Footer sums cover every row of the report (the API has no row cap) and follow the search box.
 * Keys: Escape closes (RP_TAG.cs:3865), Down/Up on a selector moves to the grid (:3871), Enter in a date moves on
 * after the date mask check (DC_Main.cs:1641), Alt+letter runs the button whose caption carries it (&In Tag, &Out Tag,
 * &Stock Tag, &Mrp Tag, &Apr Pending, &All Tag, &Summ, &Print, &Excel, &Cancel, E&xit; NextDm RP_TAG.cs:2257-2605, U153).
 * tag Wt Change prints TagWtChangSplit for From..To, a page with no line in Lite (:10188-10241).
 * Print and Summ open the print window (RP_TAG.cs:8578, :8755); its layout is the web's table, not the Crystal template.
 * Counter asks "'Yes' Then Counter Wise Summ Report?" and prints the rows grouped by counter and product (:3254-3330).
 * Checks opens the data checks of the desktop's difference panel (:2827-2941) and Adjust (:9746), which repairs only what
 * is provably wrong; F1 in TagNo repairs one tag (:10669). A click on a column heading sorts the list and its files.
 * A double click on a Tag row opens its voucher (RP_TAG.cs:8917); Apr can add the other detail items (:4221).
 * There is no Location box: the desktop shows it only with MsLcBoxShow (RP_TAG.cs:3311, :3701), which is set for the
 * multi-location edition E at the head office (MS_OPNCOMP.cs:1417-1428), so Lite reports its own location (U128).
 */
/**
 * The check boxes of the difference panel (RP_TAG.cs:2827-2941), with their captions. "Present Sl And Stock Both" is not
 * offered: its click only clears the other boxes and lists nothing (:9859-9869).
 */
const CHECKS: Array<{ kind: TagStockCheckKind; label: string }> = [
  { kind: 'tag-id-diff', label: 'Tag Less But Tag Id Diff' },
  { kind: 'wt-diff', label: 'Tag Wt And Sl Wt Diff' },
  { kind: 'item-diff', label: 'Tag Sam But It Code Diff' },
  { kind: 'pcs-diff', label: 'Tag Pcs And Sl Pcs Diff' },
  { kind: 'duplicate', label: 'Duplicat Tag' },
  { kind: 'tag-not-in-detail', label: 'Tag Not In BarDetail' },
  { kind: 'zero-tag-id', label: 'Zero Tag Id' },
  { kind: 'tag-less-twice', label: 'Tag Less 2 Time' },
];
/** The checks BtnAdjust_Click repairs (RP_TAG.cs:9746-9857). */
const REPAIRED: readonly TagStockCheckKind[] = ['tag-id-diff', 'tag-not-in-detail'];

/**
 * The mode buttons in the desktop's order In, Out, Stock, Mrp, Apr Pending (then All Tag), with their captions'
 * access letters (NextDm RP_TAG.cs:2465-2605, U153). Alt+letter clicks the first button with that letter after the
 * focused control (components/MnemonicCaption.tsx), so Alt+A goes Apr Pending, then All Tag.
 */
const MODES: Array<{ tab: TagStockTab; caption: string }> = [
  { tab: 'in', caption: '&In Tag' },
  { tab: 'out', caption: '&Out Tag' },
  { tab: 'stock', caption: '&Stock Tag' },
  { tab: 'mrp', caption: '&Mrp Tag' },
  { tab: 'apr', caption: '&Apr Pending' },
];

/** The TagNo help (RP_TAG.cs:10713-10726). */
const TAG_HELP = codeHelp('stock-tags');

export default function TagStockPage() {
  const router = useRouter();
  const t = useTagStock();
  const { filters, setFilters, report, check, error } = t;
  const [selected, setSelected] = useState(0);
  const [checkSort, setCheckSort] = useState<GridSort | null>(null);
  const [checksOpen, setChecksOpen] = useState(false);
  const [activeCheck, setActiveCheck] = useState<TagStockCheckKind | ''>('');
  const [sizes, setSizes] = useState<string[]>([]);
  const [focusFrom, setFocusFrom] = useState(0);
  const grid = useRef<HTMLDivElement | null>(null);
  const fromRef = useRef<HTMLInputElement | null>(null);
  const toRef = useRef<HTMLInputElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  useReportMnemonics(filtersRef);
  const summ = filters.rptType === 'summ';

  useEffect(() => {
    let live = true;
    get<string[]>('/reports/tag-stock/sizes')
      .then((s) => live && setSizes(Array.isArray(s) ? s : []))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // Cancel returns the cursor to From once the cleared screen has rendered (RP_TAG.cs:3741).
  useEffect(() => {
    if (focusFrom > 0) fromRef.current?.focus();
  }, [focusFrom]);

  const { sort } = t;
  const rows = useMemo(() => {
    if (!report) return [];
    const q = filters.search.trim().toUpperCase();
    const found =
      !q || report.view !== 'tag'
        ? report.rows
        : report.rows.filter((r) =>
            String(r.tagNo ?? '')
              .toUpperCase()
              .includes(q),
          );
    return sortGridRows(found, sort, isNumber(report.columns.find((c) => c.key === sort?.key)));
  }, [report, filters.search, sort]);
  const checkRows = useMemo(
    () =>
      check
        ? sortGridRows(
            check.rows,
            checkSort,
            isNumber(check.columns.find((c) => c.key === checkSort?.key)),
          )
        : [],
    [check, checkSort],
  );

  const go = (tab: TagStockTab, view: TagStockView = 'tag') => {
    setSelected(0);
    void t.run(tab, summ && view === 'tag' ? 'item' : view);
  };
  const productStock = () => {
    setSelected(0);
    void t.run('stock', 'product');
  };
  const sixth = () => (summ ? productStock() : go('all'));
  const exit = () => router.back();
  /**
   * DGV_DoubleClick (RP_TAG.cs:8917-9140): the voucher of the row opens in its own screen. Nothing happens in Tag Summ
   * (:8920). A target the user may not open answers with the
   * desktop text "You Have No Rights..." (:8943).
   */
  const zoom = async (index: number) => {
    const row = rows[index];
    if (!row || summ || report?.view !== 'tag') return;
    // A tag of an earlier year has no opening voucher of this year on the web (RTG-034, desktop-adaptations.md).
    if (row.carried) return;
    await openVoucher(String(row.book ?? ''), String(row.vchNo ?? ''));
  };
  const openVoucher = async (book: string, vchNo: string) => {
    if (!book || !vchNo) return;
    try {
      const target = await get<{ path: string; query: Record<string, string> }>(
        `/reports/tag-stock/zoom?bookCode=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vchNo)}`,
      );
      const query = new URLSearchParams({ ...target.query, vchNo, coBook: book });
      router.push(`${target.path}?${query.toString()}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) t.setError('You Have No Rights...');
      else if (!(e instanceof ApiError && e.status === 404)) t.setError('failed');
    }
  };
  /**
   * BtnSumm_Click: in Tag Summ (cboRptType index 1) it prints the summary grid as TagItmSumm with no question
   * (RP_TAG.cs:8755-8790), the same page as Print (G122); otherwise "Product Wise Group Report" Yes prints
   * TagStkSummRpt and No TagStkItemSumRpt (:8847-8851).
   */
  const summPrint = () =>
    void t.exportAs(
      summ ? 'print' : window.confirm('Product Wise Group Report') ? 'summ-product' : 'summ-item',
      filters.search,
    );
  /** BtnDelete_Click (RP_TAG.cs:3254-3330): Yes prints CntrTagSumRpt, No CntrTagStkRpt. */
  const counterPrint = () =>
    void t.exportAs(window.confirm(COUNTER_QUESTION) ? 'counter-summ' : 'counter', filters.search);
  /** The double click in a check's list (RP_TAG.cs:10246-10300 for Tag Less 2 Time); an item-wise opening has no screen. */
  const zoomCheck = async (index: number) => {
    const row = checkRows[index];
    const vchNo = String(row?.vchNo ?? '');
    if (!vchNo) return;
    if (vchNo.length < 3)
      return t.setError('This Is a Item Wise Opening Stock Voucher You Cant Zoom ....');
    await openVoucher(String(row?.book ?? ''), vchNo);
  };
  /** BtnAdjust_Click (RP_TAG.cs:9746-9857). The desktop starts at once; the web asks first and names what it left. */
  const adjustCheck = async () => {
    if (!activeCheck || !REPAIRED.includes(activeCheck) || !check) return;
    if (!window.confirm(`Adjust ${check.rows.length} Tag Now?`)) return;
    const done = await t.adjust({ check: activeCheck });
    // RP_TAG.cs:9857 adds "Please First Data Refresh And Check": the desktop's Adjust leaves MAIN_STOCK to Data Refresh.
    // The web's Adjust changes the stock row with the voucher line (tagStockAdjust.ts), and Data Refresh left the web
    // (owner decision, 2 Jan 2027).
    if (done) window.alert('Tag Adjust Ok......');
  };
  /** F1 in TagNo (RP_TAG.cs:10669-10692). */
  const readjustTag = async () => {
    const tagNo = filters.tagNo.trim();
    if (!tagNo || !window.confirm('Re Adjust This Tag...')) return;
    if (await t.adjust({ tagNo })) window.alert('Tag Is Adjust...');
  };
  /** chkZeroId / chkDoubelTag (RP_TAG.cs:10165, :9638): one check at a time; clearing the box shows the report again. */
  const toggleCheck = (kind: TagStockCheckKind, on: boolean) => {
    setSelected(0);
    setCheckSort(null);
    if (on) {
      setActiveCheck(kind);
      void t.runCheck(kind);
    } else {
      setActiveCheck('');
      t.clearCheck();
    }
  };

  /** The date mask: a typed date is checked on Enter; a bad one is refused, reset and kept selected. */
  const dateKey =
    (field: 'from' | 'to', next: React.RefObject<HTMLInputElement | null>) =>
    (e: ReactKeyEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const parsed = parseDesktopDate(filters[field]);
      if ('error' in parsed) {
        t.setError(parsed.error);
        setFilters({ [field]: isoToDesktop(todayLocal()) } as Partial<TagStockFilters>);
        const input = e.currentTarget;
        // select() also takes the cursor: not from an operator who has gone on by then.
        setTimeout(() => document.activeElement === input && input.select(), 0);
        return;
      }
      t.setError('');
      next.current?.focus();
    };

  /** BtnCancel_Click = CLEAR_DATA (RP_TAG.cs:3668-3692). */
  const cancel = () => {
    t.reset();
    setActiveCheck('');
    setSelected(0);
    setFocusFrom((n) => n + 1);
  };
  const onScreenKey = (e: ScreenKeyEvent) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (document.querySelector('[data-lookup-open]')) return;
      e.preventDefault();
      exit();
    }
  };
  const bar: Array<{ caption: string; run: () => void }> = [
    { caption: 'tag Wt Change', run: () => void t.printWtChange() },
    { caption: '&Summ', run: summPrint },
    { caption: '&Print', run: () => void t.exportAs('print', filters.search) },
    ...(summ ? [] : [{ caption: 'Counter', run: counterPrint }]),
    { caption: '&Excel', run: () => void t.exportAs('xlsx', filters.search) },
    { caption: '&Cancel', run: cancel },
    { caption: 'E&xit', run: exit },
  ];
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKey);
  const onKeyDown = (e: ReactKeyEvent<HTMLDivElement>) => {
    onScreenKey(e);
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.defaultPrevented) {
      const el = e.target as HTMLElement;
      const textual = el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text';
      if (
        textual &&
        !document.querySelector('[data-lookup-open]') &&
        el.closest('[data-tag-stock-filters]')
      ) {
        e.preventDefault();
        grid.current?.focus();
      }
    }
  };

  const field = (label: string, id: string, node: React.ReactNode, wide = false) => (
    // The two date boxes keep their room beside Tag Search (U304).
    <div
      className="field"
      style={wide ? { flex: 2 } : id === 'ts-from' ? { flex: 'none' } : undefined}
    >
      <label htmlFor={id}>{label}</label>
      {node}
    </div>
  );

  return (
    <div className="desk-form desk-report" ref={screenRef} onKeyDown={onKeyDown}>
      <h1>Tag Stock</h1>
      <div className="panel tag-filters" data-tag-stock-filters ref={filtersRef}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {/* One "Date" caption before From and To (Label5, NextDm RP_TAG.cs:2662), U153; the boxes keep their names. */}
          {field(
            'Date',
            'ts-from',
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                id="ts-from"
                aria-label="From"
                ref={fromRef}
                type="text"
                inputMode="numeric"
                autoFocus
                value={filters.from}
                onChange={(e) => setFilters({ from: e.target.value })}
                onKeyDown={dateKey('from', toRef)}
                style={{ width: 110 }}
              />
              <input
                id="ts-to"
                aria-label="To"
                ref={toRef}
                type="text"
                inputMode="numeric"
                value={filters.to}
                onChange={(e) => setFilters({ to: e.target.value })}
                onKeyDown={dateKey('to', searchRef)}
                style={{ width: 110 }}
              />
            </div>,
          )}
          {field(
            'Tag Search',
            'ts-search',
            <input
              id="ts-search"
              aria-label="Search"
              ref={searchRef}
              type="text"
              value={filters.search}
              onChange={(e) =>
                setFilters({ search: e.target.value.toUpperCase().replace(/'/g, '') })
              }
              style={{ width: 120 }}
            />,
          )}
          {field(
            'It Type',
            'ts-ittype',
            <select
              id="ts-ittype"
              value={filters.itType}
              onChange={(e) => setFilters({ itType: e.target.value })}
            >
              {IT_TYPES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>,
          )}
          <div className="field">
            <label>ItCode</label>
            <LookupPicker
              entity="items"
              ariaLabel="Item"
              value={filters.itCode}
              onChange={(v) => setFilters({ itCode: v })}
              onPick={(r) => setFilters({ itCode: String(r.code) })}
              advanceOnPick={false}
            />
          </div>
          <div className="field">
            <label>PrCode</label>
            {/* tPrCode_KeyDown (RP_TAG.cs:9582-9616) has no blank guard: a code PRODUCT_MAST does not have, blank included, opens the help (B141). */}
            <LookupPicker
              entity="products"
              ariaLabel="Product"
              value={filters.prCode}
              onChange={(v) => setFilters({ prCode: v })}
              onPick={(r) => setFilters({ prCode: String(r.code) })}
              advanceOnPick={false}
              required
            />
          </div>
          {field(
            'TagNo',
            'ts-tagno',
            // U152, tTagNo_KeyDown (NextDm RP_TAG.cs:10697-10735): Enter looks the tag up in BAR_DETL of the company and
            // location; found runs BtnAll_Click (All, or the item summary "All" in Tag Summ), not found or blank opens the
            // tag help (TagNoL, DesignL, ItNameL, ItCodeL), whose pick fills the box.
            <CodeBox
              id="ts-tagno"
              entity="stock-tags"
              help={TAG_HELP}
              maxLength={15}
              value={filters.tagNo}
              onChange={(v) => setFilters({ tagNo: v.toUpperCase().replace(/'/g, '') })}
              onKnown={() => go('all')}
              onF1={() => void readjustTag()}
            />,
          )}
        </div>
        <div className="tag-buttons">
          {/* Not disabled while a report loads: the desktop runs each query in its click handler, so a key or click pressed
              meanwhile waits in the queue and runs. Here it runs at once and the last one pressed wins (useTagStock). */}
          {MODES.map((m) => (
            <button
              key={m.tab}
              type="button"
              className="ghost"
              onClick={() => go(m.tab)}
              {...mnemonicProps(m.caption)}
            >
              <MnemonicCaption caption={m.caption} />
            </button>
          ))}
          {/* "&All Tag", or "Product Stk" (no access letter) in Tag Summ (RP_TAG.cs:2605, :9693-9697). */}
          <button
            type="button"
            className="ghost"
            onClick={sixth}
            {...(summ ? {} : mnemonicProps('&All Tag'))}
          >
            {summ ? 'Product Stk' : <MnemonicCaption caption="&All Tag" />}
          </button>
        </div>
        <div className="toolbar voucher-actions">
          {/* CSV and Checks are the web's own; the bottom bar follows them in the desktop's order (PnlBotam, NextDm
              RP_TAG.cs:2230-2335, C7-tag-summ-desk.png): tag Wt Change, Summ, Print, Counter, Excel, Cancel, Exit (U153). */}
          <button
            type="button"
            className="ghost"
            onClick={() => void t.exportAs('csv', filters.search)}
          >
            CSV
          </button>
          <button
            type="button"
            className="ghost"
            aria-expanded={checksOpen}
            onClick={() => setChecksOpen((open) => !open)}
          >
            Checks
          </button>
          {bar.map(({ caption, run }) => (
            <button
              key={caption}
              type="button"
              className="ghost"
              onClick={run}
              {...mnemonicProps(caption)}
            >
              <MnemonicCaption caption={caption} />
            </button>
          ))}
        </div>
        {checksOpen && (
          <div
            className="row"
            style={{ marginTop: 8, flexWrap: 'wrap', gap: 16 }}
            data-testid="tag-stock-checks"
          >
            {CHECKS.map((c) => (
              <label key={c.kind}>
                <input
                  type="checkbox"
                  checked={activeCheck === c.kind}
                  onChange={(e) => toggleCheck(c.kind, e.target.checked)}
                />{' '}
                {c.label}
              </label>
            ))}
            <button
              type="button"
              className="ghost"
              disabled={!check || !activeCheck || !REPAIRED.includes(activeCheck)}
              onClick={() => void adjustCheck()}
            >
              Adjust
            </button>
          </div>
        )}
        <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          <div className="field">
            <label>Group</label>
            {/* tGrCode_KeyDown (RP_TAG.cs:9544-9580) has no blank guard: a code GROUP_MAST does not have, blank included, opens the help (B141). */}
            <LookupPicker
              entity="groups"
              ariaLabel="Group"
              value={filters.grCode}
              onChange={(v) => setFilters({ grCode: v })}
              onPick={(r) => setFilters({ grCode: String(r.code) })}
              advanceOnPick={false}
              required
            />
          </div>
          {field(
            'Size',
            'ts-size',
            <select
              id="ts-size"
              value={filters.size}
              onChange={(e) => setFilters({ size: e.target.value })}
            >
              <option value="" />
              {sizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>,
          )}
          <div className="field">
            <label>Book No</label>
            <LookupPicker
              entity="location-books" // RP_TAG.cs:9715: the books of the location
              ariaLabel="Book"
              resolveTypedCode
              value={filters.bookCode}
              onChange={(v) => setFilters({ bookCode: v })}
              onPick={(r) => setFilters({ bookCode: String(r.code) })}
              advanceOnPick={false}
            />
          </div>
          {field(
            'RptType',
            'ts-rpttype',
            <select
              id="ts-rpttype"
              value={filters.rptType}
              onChange={(e) => {
                setFilters({ rptType: e.target.value as 'tag' | 'summ' });
                t.clearGrid();
              }}
            >
              <option value="tag">Tag Wise</option>
              <option value="summ">Tag Summ</option>
            </select>,
          )}
        </div>
      </div>
      {error && (
        <div className="msg err" role="alert">
          {error}
        </div>
      )}
      {t.adjusted && (
        <div className="msg" role="status" data-testid="tag-stock-adjusted">
          <div>Adjusted: {t.adjusted.changed.length}</div>
          {t.adjusted.left.map((l) => (
            <div key={`${l.book}-${l.vchNo}-${l.tagNo}`}>
              Tag {l.tagNo} ({l.book} {l.vchNo}) left as it is: {l.reason}
            </div>
          ))}
        </div>
      )}
      {check && (
        <TagStockGrid
          columns={check.columns}
          rows={checkRows}
          selected={selected}
          onSelect={setSelected}
          onOpen={zoomCheck}
          sort={checkSort}
          onSort={(key) => setCheckSort((current) => nextGridSort(current, key))}
          gridRef={grid}
          testId="tag-stock-check-grid"
        />
      )}
      {report && !check && (
        <TagStockGrid
          columns={report.columns}
          rows={rows}
          selected={selected}
          onSelect={setSelected}
          onOpen={zoom}
          sort={sort}
          onSort={t.sortBy}
          gridRef={grid}
        />
      )}
    </div>
  );
}
