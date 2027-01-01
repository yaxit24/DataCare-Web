'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import { toIsoDate } from '@datacare/core';
import { useRouter } from 'next/navigation';
import { ActionBar } from '../../../../components/ActionBar';
import { openDocument } from '../../../../lib/openDocument';
import { flushSync } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useIdempotencyKey } from '../../../../lib/idempotencyKey';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { BookSelect } from '../../../../components/BookSelect';
import { LookupPicker } from '../../../../components/LookupPicker';
import { VoucherList } from '../../../../components/VoucherList';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import {
  OrderCancelGridRow,
  f2,
  n,
  paidOf,
  r2,
  type Row,
} from '../../../../components/OrderCancelGridRow';
import {
  OrderCancelOrderHelp,
  OrderCancelTagGrid,
  isBlankTag,
  isTagOf,
  tagBody,
  type OrderTag,
  type OrderTagHelpRow,
  type PendingOrder,
} from '../../../../components/OrderCancelOrderHelp';
import { useOrderAdvanceConfirm } from '../../../../components/OrderAdvanceConfirm';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { AcBalanceLabel } from '../../../../components/AcBalanceLabel';
import { VoucherLinesHelp, type OrderCancelF1Row } from '../../../../components/VoucherLinesHelp';
import { todayLocal } from '../../../../lib/localDate';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { resolveGridKey } from '../../../../components/GridKeyboard';
import { SaleReturnPrintMenu } from '../../../../components/SaleReturnPrintMenu';
import { useVoucherDelete } from '../../../../lib/cashBankDelete';
import { DELETE_QUESTION } from '../../../../lib/cashBankEntry';
import {
  companyFlag,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../../../../lib/companySettings';
import { CompanySettingsAlert } from '../../../../components/CompanySettingsAlert';
import { usePrintGate } from '../../../../lib/formRights';
import { atTextEnd, atTextStart } from '../../../../lib/gridCaret';
import { renumberNotice } from '../../../../lib/voucherRenumber';
import { closeZoomed, openedByZoom } from '../../../../lib/voucherZoom';

/** Desktop "Order Cancel" opens TR_SL_ORD_ADJ with `CurBookHelp('ORDER CANCEL')` (MDI_FORM.cs:8628-8639). */
const ORDER_CANCEL_MAIN_BOOKS = ['ORDER CANCEL'];

/** The desktop form's name in the user rights (MDI_FORM.cs:8628-8639). */
const FORM = 'Order Cancel';
/** The cells of a grid row in the order the arrow keys walk them (MSG columns 1-10). */
const COLUMNS = [
  'ord',
  'ac',
  'name',
  'desc',
  'ordamt',
  'adj',
  'kasar',
  'paid',
  'paidac',
  'paidname',
];

const weekday = (iso: string) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long' }) : '';
const clock = () => new Date().toTimeString().slice(0, 8);
/** The grid row (0-based) a focused control sits in, for the balance label. */
function rowOfFocus(target: EventTarget, set: (row: number) => void) {
  const tr = (target as HTMLElement).closest('tr');
  const body = tr?.parentElement;
  if (tr && body) set(Array.prototype.indexOf.call(body.children, tr));
}
const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError
    ? e.body?.message || e.body?.detail || e.body?.error || e.message
    : fallback;

/**
 * Order Cancel (TR_SL_ORD_ADJ). One voucher cancels the open advance of any number of orders. The grid is the
 * desktop's MSG: Sr, OrdNo, AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt, PaidAmt, PaiidAc, Paid Ac Name
 * (MSG_CLEAR, TR_SL_ORD_ADJ.cs:2140-2218). Enter on a blank OrdNo opens the pending-order help (:2499-2526); picking one
 * fills the party and puts the open advance in OrdAmt, AdjAmt and PaidAmt (:2542-2560). PaidAmt is AdjAmt - KsarAmt
 * (:2447); a new row's PaiidAc is the book's cash account (:2255-2263). The tag grid below lists the tags the picked
 * orders hold; Save puts them back in stock.
 */
/** `emptied`: an opened voucher was saved with every row taken off and is deleted. */
type SaveAnswer = { vchNo: number; emptied?: boolean };

function OrderCancelPage() {
  const { del, postCommand, put } = useScreenApi();
  const router = useRouter();
  const { lcCode, coYear } = useBusinessScope();
  const [coBook, setCoBook] = useState('');
  const [vchDate, setVchDate] = useState(todayLocal());
  const [vchTime, setVchTime] = useState(clock());
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [defaults, setDefaults] = useState<{
    paidAc: string;
    paidAcName: string;
    employee?: { empCode: string; empName: string } | null;
  }>({ paidAc: '', paidAcName: '' });
  const blankRow = useCallback(
    (): Row => ({
      ordNo: '',
      ordYear: '',
      ordBook: '',
      acCode: '',
      acName: '',
      itDesc: '',
      ordAmt: '',
      openAmt: 0,
      adjAmt: '',
      kasarAmt: '',
      paidAc: defaults.paidAc,
      paidAcName: defaults.paidAcName,
    }),
    [defaults],
  );
  const [rows, setRows] = useState<Row[]>([]);
  const [tags, setTags] = useState<OrderTag[]>([]);
  const [pending, setPending] = useState<PendingOrder[]>([]);
  const [helpRow, setHelpRow] = useState<number | null>(null);
  const [f1, setF1] = useState<OrderCancelF1Row[] | null>(null);
  // The grid row the cursor is on: its customer's balance is the LOpAmt label (TR_SL_ORD_ADJ.cs:2674, :3917).
  const [activeRow, setActiveRow] = useState(0);
  const [loadedVch, setLoadedVch] = useState('');
  const [version, setVersion] = useState('');
  const [voucherLookup, setVoucherLookup] = useState('');
  const [savedVch, setSavedVch] = useState('');
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [openedTotal, setOpenedTotal] = useState(0);
  // What Delete checks before it asks (:3733-3741), and the hidden number (lblBook_DoubleClick, :4146-4149).
  const [saved, setSaved] = useState({ lockDate: '', userDelete: false, hiddenNo: '' });
  const [showHidden, setShowHidden] = useState(false);
  const [printMenu, setPrintMenu] = useState('');
  const deletes = useVoucherDelete(FORM, '/order-cancel', coBook);
  const printGate = usePrintGate(FORM, setErr);
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companyValues = settingsState.values;
  const grid = useRef<HTMLTableSectionElement | null>(null);
  const loadedRef = useRef('');
  loadedRef.current = loadedVch;
  // N52: one Idempotency-Key per draft, so a replayed save answers the first one instead of refunding twice.
  const command = useIdempotencyKey();
  // Owner decision 3B: another party's account on an order asks first.
  const advance = useOrderAdvanceConfirm();

  const bookQuery = `coBook=${encodeURIComponent(coBook)}`;
  const totals = {
    ord: r2(rows.reduce((s, r) => s + n(r.ordAmt), 0)),
    adj: r2(rows.reduce((s, r) => s + n(r.adjAmt), 0)),
    kasar: r2(rows.reduce((s, r) => s + n(r.kasarAmt), 0)),
    paid: r2(rows.reduce((s, r) => s + paidOf(r), 0)),
  };
  // A row with an account and amounts but no order goes to the server too, which says why it cannot be saved.
  const filled = rows.filter(
    (r) =>
      r.ordNo.trim() ||
      (r.acCode.trim() && (n(r.ordAmt) !== 0 || n(r.adjAmt) !== 0 || n(r.kasarAmt) !== 0)),
  );
  // Tags alone are a voucher too (:3589-3671), and an opened voucher saved with nothing left is deleted (:3506-3671).
  const canSave =
    !!coBook && (filled.length > 0 || tags.some((t) => !isBlankTag(t)) || !!loadedVch);

  useEffect(() => {
    if (!coBook) return;
    get<typeof defaults>(`/order-cancel/defaults?${bookQuery}`)
      .then((d) => {
        setDefaults(d);
        // EMP_AS_USER (:3152-3156): a new voucher opens with the user's own employee.
        if (d.employee && !loadedRef.current) {
          setEmpCode((code) => code || d.employee!.empCode);
          setEmpName((name) => name || d.employee!.empName);
        }
      })
      .catch(() => setDefaults({ paidAc: '', paidAcName: '' }));
  }, [coBook, bookQuery]);
  useEffect(() => {
    // A row the operator has not touched takes the book's refund account once it is known.
    setRows((rs) =>
      rs.length
        ? rs.map((r) =>
            !r.ordNo && !r.paidAc
              ? { ...r, paidAc: defaults.paidAc, paidAcName: defaults.paidAcName }
              : r,
          )
        : [blankRow()],
    );
  }, [blankRow, defaults]);

  const cell = (row: number, column: string) =>
    grid.current?.querySelector<HTMLInputElement>(`[data-cell="${column}-${row}"]`) ?? null;
  const focusCell = (row: number, column: string) =>
    // The row may only appear in the next render (a new last row), so look again for a short while.
    (function attempt(left: number) {
      const found = cell(row, column);
      // A read-only stop (U263) is the cell itself.
      const el = found?.matches('input') ? found : (found?.querySelector('input') ?? found);
      if (!el && left > 0) return void setTimeout(() => attempt(left - 1), 20);
      el?.focus();
      el?.select?.();
    })(10);
  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  /** The cursor in Vch No with the number selected; an open print choice keeps it until it closes (:3683). */
  const focusNumber = () => {
    if (document.querySelector('[role="dialog"]')) return;
    const box = document.getElementById('order-cancel-vch-no') as HTMLInputElement | null;
    box?.focus();
    box?.select();
  };

  function resetForm() {
    setLoadedVch('');
    setVersion('');
    next.reset(loadedVch ? '' : next.nextNo); // CLEAR_DATA writes the next number again
    setRows([blankRow()]);
    setTags([]);
    setVchDate(todayLocal());
    setVchTime(clock());
    setActiveRow(0);
    setF1(null);
    setEmpCode(defaults.employee?.empCode ?? '');
    setEmpName(defaults.employee?.empName ?? '');
    setShowHidden(false);
    setHelpRow(null);
    setErr('');
    setOpenedTotal(0);
    // CLEAR_DATA ends in tVchNo.Focus() (TR_SL_ORD_ADJ.cs:3181): after a save, Delete or New the cursor is in Vch No; the
    // next number is selected when it lands (useSaleNextNumber).
    requestAnimationFrame(focusNumber);
  }

  async function openHelp(i: number) {
    setErr('');
    try {
      setPending(await get<PendingOrder[]>(`/order-cancel/pending-orders?${bookQuery}`));
      setHelpRow(i);
    } catch (e) {
      setErr(errorText(e, 'failed to load the pending orders'));
    }
  }

  function pickOrder(order: PendingOrder) {
    const i = helpRow ?? 0;
    // Drawn at once, so that the cursor finds the party's code in its cell and a typed one replaces it.
    flushSync(() => {
      // :2542-2560: OrdAmt, AdjAmt and (when blank) PaidAmt take the advance still open.
      setRows((rs) =>
        rs.map((r, j) =>
          j === i
            ? {
                ...r,
                ordNo: order.ordNo,
                ordYear: order.ordYear,
                ordBook: order.ordBook,
                acCode: order.acCode,
                acName: order.acName,
                ordAmt: f2(order.openAmt),
                openAmt: order.openAmt,
                adjAmt: f2(order.openAmt),
                kasarAmt: r.kasarAmt || '0.00',
              }
            : r,
        ),
      );
      setTags((ts) => {
        const others = ts.filter((t) => !isTagOf(t, order));
        return [...others, ...order.tags].map((t, k) => ({ ...t, srNo: k + 1 }));
      });
      setHelpRow(null);
    });
    // Case 1 of TEXT_ENTRY_KeyDown breaks to Col + 1 (TR_SL_ORD_ADJ.cs:2774-2779): the cursor goes on to AcCode.
    focusCell(i, 'ac');
  }

  function nextRow(i: number) {
    if (i === rows.length - 1) setRows((rs) => [...rs, blankRow()]);
    focusCell(i + 1, 'ord');
  }

  function removeRow(i: number) {
    // The desktop's grid row prompt (TR_SL_ORD_ADJ.cs:1841).
    if (!window.confirm('This Row Record will Removed permantley ?')) return;
    const gone = rows[i];
    setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [blankRow()]));
    if (gone?.ordNo && !rows.some((r, j) => j !== i && r.ordNo === gone.ordNo))
      setTags((ts) => ts.filter((t) => !isTagOf(t, gone)).map((t, k) => ({ ...t, srNo: k + 1 })));
  }

  /**
   * TEXT_ENTRY_KeyDown (:2481-2850): Enter walks every cell, OrdNo, AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt,
   * PaidAmt, PaiidAc, Paid Ac Name, then the next row's OrdNo (U263; Col + 1 at :2774-2779, the next row at :2740-2758).
   */
  function onCellKey(e: React.KeyboardEvent, i: number, column: string) {
    // The account picker took the key itself (it picked from its open list).
    if (e.defaultPrevented) return;
    if (e.ctrlKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      removeRow(i);
      return;
    }
    if (e.key === 'F1' && column === 'ord') {
      e.preventDefault();
      void openHelp(i);
      return;
    }
    if (e.key.startsWith('Arrow')) {
      // :2777-2842: the arrows walk the cells; inside a text the caret goes to its end first.
      const move = resolveGridKey({
        key: e.key,
        row: i,
        column: COLUMNS.indexOf(column),
        rowCount: rows.length,
        columnCount: COLUMNS.length,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        atHorizontalStart: atTextStart(e.target),
        atHorizontalEnd: atTextEnd(e.target),
      });
      if (move.type !== 'move') return;
      e.preventDefault();
      focusCell(move.row, COLUMNS[move.column]!);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const row = rows[i]!;
    if (column === 'ord') {
      if (!row.ordYear) void openHelp(i);
      else focusCell(i, 'ac');
    } else if (column === 'ac') focusCell(i, 'name');
    else if (column === 'name') focusCell(i, 'desc');
    else if (column === 'desc') focusCell(i, 'ordamt');
    else if (column === 'ordamt') focusCell(i, 'adj');
    // :2733 — Enter on a zero AdjAmt stays in the cell.
    else if (column === 'adj') {
      if (n(row.adjAmt) !== 0) focusCell(i, 'kasar');
    } else if (column === 'kasar') focusCell(i, 'paid');
    else if (column === 'paid') focusCell(i, 'paidac');
    else if (column === 'paidac') focusCell(i, 'paidname');
    else if (column === 'paidname') nextRow(i);
  }

  async function loadVoucher(vchNo: string): Promise<boolean> {
    setErr('');
    setNotice('');
    setSavedVch('');
    try {
      const d = await get<any>(`/order-cancel/${encodeURIComponent(vchNo)}?${bookQuery}`);
      const no = String(d.voucherNo ?? vchNo);
      setLoadedVch(no);
      setVoucherLookup(no);
      setVersion(String(d.version ?? ''));
      setSaved({
        lockDate: String(d.lockDate ?? ''),
        userDelete: d.userDelete === true,
        hiddenNo: String(d.hiddenVoucherNo ?? ''),
      });
      const loaded: Row[] = (d.rows ?? []).map((r: any) => ({
        ordNo: String(r.ordNo ?? ''),
        ordYear: String(r.ordYear ?? ''),
        ordBook: String(r.ordBook ?? ''),
        acCode: String(r.acCode ?? ''),
        acName: String(r.acName ?? ''),
        itDesc: String(r.itDesc ?? ''),
        ordAmt: f2(n(r.ordAmt)),
        openAmt: n(r.ordAmt),
        adjAmt: f2(n(r.adjAmt)),
        kasarAmt: f2(n(r.kasarAmt)),
        paidAc: String(r.paidAc ?? ''),
        paidAcName: String(r.paidAcName ?? ''),
      }));
      setRows(loaded.length ? loaded : [blankRow()]);
      setTags(d.tags ?? []);
      setEmpCode(String(d.empCode ?? ''));
      setEmpName(String(d.empName ?? ''));
      setVchDate(toIsoDate(d.vchDate ?? todayLocal()));
      // The label reads the balance before the saved entry time, not before now.
      if (d.vchTime) setVchTime(String(d.vchTime));
      setF1(null);
      setOpenedTotal(r2(loaded.reduce((s, r) => s + n(r.ordAmt) + n(r.adjAmt), 0)));
      return true;
    } catch (e) {
      setErr(errorText(e, 'failed to load'));
      return false;
    }
  }

  // B38: Vch No holds the book's next number, on open and after every save (CLEAR_DATA, TR_SL_ORD_ADJ.cs).
  const next = useSaleNextNumber(
    coBook,
    loadedVch,
    Number(savedVch) || undefined,
    setVoucherLookup,
    'SL_ORD_ADJ',
  );
  // tVchNo_KeyDown (:3951-3977): F1 lists the vouchers, Up/Down step through them, Enter opens one.
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_ORD_ADJ',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) => (next.isNext(vchNo) ? Promise.resolve(true) : loadVoucher(vchNo)),
    fresh: resetForm,
    zoom: setCoBook, // the Ledger Report's zoom: RP_LEDR.cs:10809, TR_SL_ORD_ADJ.cs:3863-3871
  });

  // F1 in the voucher number box (TR_SL_ORD_ADJ.BtnF1_Click): the book's vouchers with party, description, user and amounts.
  useEffect(() => {
    if (!numberKeys.listKey || !coBook) return;
    void get<OrderCancelF1Row[]>(`/order-cancel/list?${bookQuery}`)
      .then(setF1)
      .catch((e) => setErr(errorText(e, 'failed')));
  }, [numberKeys.listKey, coBook, bookQuery]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // B407: Save waits while the settings load and after a failed read (lib/companySettings).
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setErr(settingsBlock);
    setErr('');
    setNotice('');
    setSavedVch('');
    setBusy(true);
    try {
      const draft = {
        coBook,
        coYear,
        lcCode,
        vchDate,
        empCode: empCode.trim(),
        ...(loadedVch ? { expectedVersion: version } : {}),
        rows: filled.map((r) => ({
          ordNo: r.ordNo.trim(),
          ...(r.ordYear ? { ordYear: r.ordYear } : {}),
          ...(r.ordBook ? { ordBook: r.ordBook } : {}),
          // The cells as they stand, and what the operator saw as open: an AdjAmt above it is taken only while that holds.
          ...(r.ordYear || r.acCode
            ? {
                acCode: r.acCode.trim(),
                acName: r.acName.trim(),
                ordAmt: r2(n(r.ordAmt)),
                openAmt: r2(r.openAmt),
              }
            : {}),
          adjAmt: r2(n(r.adjAmt)),
          kasarAmt: r2(n(r.kasarAmt)),
          paidAmt: paidOf(r),
          paidAc: r.paidAc.trim(),
          itDesc: r.itDesc,
        })),
        // G123: the tag grid as it stands; Save writes only these rows (TR_SL_ORD_ADJ.cs:3610-3652).
        tags: tags.filter((t) => !isBlankTag(t)).map(tagBody),
      };
      let askedOrder = '';
      const send = (body: typeof draft) =>
        loadedVch
          ? put<SaveAnswer>(`/order-cancel/${encodeURIComponent(loadedVch)}`, body)
          : postCommand<SaveAnswer>('/order-cancel', body, command.key);
      const answer = await advance.save(async (ack) => {
        try {
          return await send({ ...draft, ...ack });
        } catch (e) {
          if (e instanceof ApiError) askedOrder = String(e.body?.details?.rows?.[0]?.ordNo ?? '');
          throw e;
        }
      });
      if (!answer) {
        // No: nothing is saved and the cursor is on the account that is not the order's.
        const asked = rows.findIndex((r) => Number(r.ordNo) === Number(askedOrder));
        setTimeout(() => focusCell(Math.max(asked, 0), 'ac'), 0);
        return;
      }
      if (!loadedVch) command.renew();
      const no = String(answer.vchNo).padStart(5, '0');
      // Opened from a report, the form closes after the save (:3672-3677).
      if (openedByZoom()) return closeZoomed(router);
      const renumbered = loadedVch ? null : renumberNotice(voucherLookup, no, 'changed');
      const tagsOnly = !filled.length;
      resetForm();
      next.clear(answer.vchNo);
      if (answer.emptied) {
        setNotice(`Order Cancel #${answer.vchNo} was saved without rows and is deleted.`);
        return;
      }
      setNotice(
        `${loadedVch ? 'Updated' : 'Posted'} — Order Cancel #${answer.vchNo}${renumbered ? `. ${renumbered}` : ''}`,
      );
      // OrderCancelVch prints the order rows (:3812); a voucher of tags alone has nothing to print.
      if (tagsOnly) return;
      setSavedVch(no);
      // BtnPrint_Click after the save (:3683, :3794-3848).
      if (printGate.canPrint) setPrintMenu(no);
      else setErr('You Have No Print Rights.....');
    } catch (e) {
      setErr(errorText(e, 'failed'));
    } finally {
      setBusy(false);
    }
  }

  async function removeVoucher() {
    // BtnDelete_Click: the lock date and the right first (:3733-3741), then the question, then the result (:3753).
    if (!loadedVch) return;
    const refused = deletes.refusal({ ...saved, vchDate });
    if (refused) return setErr(refused);
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setErr('');
    try {
      await del(`/order-cancel/${encodeURIComponent(loadedVch)}?${bookQuery}`, {
        expectedVersion: version,
      });
      resetForm();
      setNotice('Delete Success.');
    } catch (e) {
      setErr(deletes.errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * TR_SL_ORD_ADJ_KeyDown (:3758-3790): Esc goes from the order grid to the last row of the tag grid, from there to
   * Employee, and closes the form when the totals are what it opened with.
   */
  function onScreenKeyDown(event: ScreenKeyEvent) {
    if (event.defaultPrevented || event.key !== 'Escape') return;
    const target = event.target as HTMLElement;
    if (target.closest?.('[data-lookup-open="true"]')) return;
    if (target.closest?.('[data-cell]')) {
      event.preventDefault();
      document.getElementById(`order-cancel-tag-${tags.length}`)?.focus();
      return;
    }
    if (target.closest?.('[data-tag-cell]')) {
      event.preventDefault();
      document.getElementById('order-cancel-emp')?.querySelector('input')?.focus();
      return;
    }
    if (r2(totals.ord + totals.adj) === openedTotal) {
      event.preventDefault();
      router.back();
    }
  }
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);
  const printHref = (v: string) =>
    `/api/order-cancel/${encodeURIComponent(v)}/print?${bookQuery}&format=html`;

  return (
    <div className="desk-form desk-ordcan" ref={screenRef} onKeyDown={onScreenKeyDown}>
      <h1 onDoubleClick={() => setShowHidden(true)}>Order Cancel</h1>
      <CompanySettingsAlert status={settingsState.status} />
      {showHidden && saved.hiddenNo && loadedVch && (
        <span className="muted">Hidden No {saved.hiddenNo}</span>
      )}
      <form onSubmit={submit}>
        {advance.node}
        <div className="panel">
          <div className="row">
            <div className="field">
              <label htmlFor="order-cancel-vch-no">Vch No</label>
              <input
                id="order-cancel-vch-no"
                value={voucherLookup}
                onChange={(e) => next.type(e.target.value)}
                onKeyDown={numberKeys.onKeyDown}
                style={{ width: 90 }}
              />
              <VoucherNumberNote note={numberKeys.note} />
            </div>
            <div className="field">
              <label>Book</label>
              <BookSelect
                value={coBook}
                disabled={!!loadedVch}
                onChange={setCoBook}
                preferred="ORC"
                mainBooks={ORDER_CANCEL_MAIN_BOOKS}
              />
            </div>
            <div className="field">
              <DesktopDateInput
                id="order-cancel-date"
                label="Vch Date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                onAdvance={() => focusCell(0, 'ord')}
              />
            </div>
            <div className="field">
              <label htmlFor="order-cancel-time">Time</label>
              <input id="order-cancel-time" value={vchTime} readOnly style={{ width: 90 }} />
            </div>
            <div className="field">
              <label htmlFor="order-cancel-day">Day</label>
              <input
                id="order-cancel-day"
                value={weekday(vchDate)}
                readOnly
                style={{ width: 110 }}
              />
            </div>
          </div>
        </div>

        <div className="panel" style={{ overflow: 'auto' }}>
          <div style={{ marginBottom: 6 }}>
            <AcBalanceLabel
              acCode={rows[activeRow]?.acCode ?? ''}
              date={vchDate}
              time={loadedVch ? vchTime : ''}
              unit="amount"
            />
          </div>
          <table className="grid" aria-label="Orders to cancel">
            <thead style={{ whiteSpace: 'nowrap' }}>
              <tr>
                <th>Sr</th>
                <th>OrdNo</th>
                <th>AcCode</th>
                <th>Ac Name</th>
                <th>It Desc</th>
                <th className="num">OrdAmt</th>
                <th className="num">AdjAmt</th>
                <th className="num">KsarAmt</th>
                <th className="num">PaidAmt</th>
                <th>PaiidAc</th>
                <th>Paid Ac Name</th>
              </tr>
            </thead>
            <tbody ref={grid} onFocusCapture={(e) => rowOfFocus(e.target, setActiveRow)}>
              {rows.map((r, i) => (
                <OrderCancelGridRow
                  key={i}
                  row={r}
                  index={i}
                  setRow={setRow}
                  onCellKey={onCellKey}
                />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}></td>
                <td style={{ fontWeight: 600 }}>Total :</td>
                <td></td>
                <td className="num" aria-label="OrdAmt total">
                  {f2(totals.ord)}
                </td>
                <td className="num" aria-label="AdjAmt total">
                  {f2(totals.adj)}
                </td>
                <td className="num" aria-label="KsarAmt total">
                  {f2(totals.kasar)}
                </td>
                <td className="num" aria-label="PaidAmt total">
                  {f2(totals.paid)}
                </td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {helpRow !== null && (
          <OrderCancelOrderHelp
            orders={pending.filter(
              (o) =>
                !rows.some(
                  (r, j) => j !== helpRow && r.ordNo === o.ordNo && r.ordBook === o.ordBook,
                ),
            )}
            onPick={pickOrder}
            onClose={() => {
              setHelpRow(null);
              focusCell(helpRow, 'ord');
            }}
          />
        )}

        <OrderCancelTagGrid
          tags={tags}
          onChange={setTags}
          loadHelp={() => get<OrderTagHelpRow[]>(`/order-cancel/order-tags?${bookQuery}`)}
          onMessage={(text) => (text.startsWith('Please Save') ? setNotice(text) : setErr(text))}
        />

        <div className="panel">
          <div className="row">
            <div className="field" style={{ flex: 2 }} id="order-cancel-emp">
              <label>Employee</label>
              <LookupPicker
                entity="employees"
                value={empCode}
                onChange={(code) => {
                  setEmpCode(code);
                  setEmpName('');
                }}
                onPick={(picked) => setEmpName(String(picked.name || ''))}
                ariaLabel="Employee"
                placeholder="search employees…"
                maxLength={3} // U303: TR_SL_ORD_ADJ.cs:1396
                resolveTypedCode
                required
              />
              {empName && (
                <span className="muted" style={{ fontSize: 12 }}>
                  {empName}
                </span>
              )}
            </div>
          </div>
          <ActionBar
            lead={
              <>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void openHelp(rows.length - 1)}
                >
                  Pending orders (F1)
                </button>
              </>
            }
            busy={busy}
            saving={busy}
            saveDisabled={!canSave}
            saveLabel={loadedVch ? `Update #${loadedVch}` : 'Save'}
            onPrint={
              loadedVch && filled.length ? () => openDocument(printHref(loadedVch)) : undefined
            }
            onCancel={resetForm}
            onDelete={loadedVch ? () => void removeVoucher() : undefined}
            onExit={() => router.back()}
          />
        </div>
      </form>

      {err && (
        <div className="msg err" role="alert">
          {err}
        </div>
      )}
      {notice && (
        <div className="msg ok" role="status">
          {notice}
          {savedVch && (
            <>
              {' '}
              <a href={printHref(savedVch)} target="_blank" rel="noreferrer">
                Print
              </a>
            </>
          )}
        </div>
      )}
      {printMenu && (
        <SaleReturnPrintMenu
          duplicate={companyFlag(companyValues, 'DUP_PRINT', 'N')}
          onPrint={(copy) =>
            printGate.open(`${printHref(printMenu)}${copy ? `&copy=${copy}` : ''}`)
          }
          onExit={() => {
            setPrintMenu('');
            requestAnimationFrame(focusNumber);
          }}
        />
      )}
      {f1 && (
        <VoucherLinesHelp
          form="order-cancel"
          rows={f1}
          onPick={(vchNo) => {
            setF1(null);
            void loadVoucher(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus());
          }}
          onClose={() => {
            setF1(null);
            focusNumber();
          }}
        />
      )}
      {coBook && (
        <VoucherList
          table="SL_ORD_ADJ"
          book={coBook}
          onLoad={(vchNo) => void loadVoucher(vchNo)}
          printHref={printHref}
          reloadKey={notice}
        />
      )}
    </div>
  );
}

export default keptScreen(
  { href: '/txn/order-cancel', label: 'Order Cancel', api: '/order-cancel' },
  OrderCancelPage,
);
