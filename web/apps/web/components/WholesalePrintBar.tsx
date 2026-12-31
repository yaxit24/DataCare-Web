'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWindowHome } from './KeptScreens';
import { ApiError, get } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { openDocument } from '../lib/openDocument';
import { nextPrintMenuStop, PrintMenuButtons, usePrintMenuStart } from './PrintMenuButtons';

const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // TR_WH_SALE.cs:13660

/**
 * G14 (WP-P1): the Wh Sales print controls of TR_WH_SALE.
 *
 * - Print file (`cboPrintfile`): the book's PRINT_MAST files, the default selected (PrintVchSet, TR_WH_SALE.cs:11929-11990);
 *   Set makes the chosen file the default ("Print Report Default Set", BtnTagSet_Click :17401-17410).
 * - Print checks the print right (:13658-13661) and opens the Print Menu (MS_PRINT, :13667): Original ticked
 *   (MS_PRINT.cs:314), Duplicate ticked when CO_SET.DUP_PRINT = 'Y' (:389-396), Triplicate; &Print prints one copy per
 *   ticked box with its ORIGINAL / DUPLICATE / TRIPLICATE caption (TR_WH_SALE.cs:13822-13838), &View shows it once as
 *   ORIGINAL (:13841), E&xit prints nothing. The web prints the ticked copies as one document in a new window.
 * - WhSalesBill is the one file with a web layout. For any other file the bar says which layout prints instead, so the
 *   operator is not left with a different bill than the file name promised.
 * - Set and Print wait while the voucher form is busy (a save or a delete is running), as Print did before G14.
 */
export function WholesalePrintBar({
  endpoint = '/wholesale-sales',
  coBook,
  vchNo,
  savedNo = '',
  onSavedDone,
  canPrint,
  busy = false,
  pictures = null,
  onMessage,
}: {
  /** The Itm Img box of a company with WH_BILL_IMG = Y; Exit of the Print Menu clears it (:13633-13636). */
  pictures?: { on: boolean; clear: () => void } | null;
  /** Wh Sales or, on a RATE CUT book, Rate Cut (the same TR_WH_SALE print, WP-W1). */
  endpoint?: '/wholesale-sales' | '/rate-cut';
  coBook: string;
  /** The voucher that is open; without one the bar shows no controls. */
  vchNo: string;
  /** The voucher a save just wrote: the menu is open for it (:13439; U350). */
  savedNo?: string;
  onSavedDone?: () => void;
  canPrint: boolean;
  /** True while the form is saving or deleting. */
  busy?: boolean;
  /** A status line, or an error when `error` is set. */
  onMessage: (text: string, error?: boolean) => void;
}) {
  const { post } = useScreenApi();
  const [files, setFiles] = useState<string[]>(['']);
  const [file, setFile] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [noWebLayout, setNoWebLayout] = useState<string[]>([]);
  const [menu, setMenu] = useState(false);
  // HuId Prn (chkHuIdPrint, :13730-13733): cleared with the form, so with every other voucher (:11998).
  const [huid, setHuid] = useState(false);
  useEffect(() => setHuid(false), [vchNo]);
  const scope = `coBook=${encodeURIComponent(coBook)}`;
  useEffect(() => {
    if (!coBook) return;
    get<{ files: string[]; selected: string; duplicate: boolean; noWebLayout?: string[] }>(
      `${endpoint}/print-files?${scope}`,
    )
      .then((r) => {
        setFiles(r.files?.length ? r.files : ['']);
        setFile(r.selected ?? '');
        setDuplicate(Boolean(r.duplicate));
        setNoWebLayout(r.noWebLayout ?? []);
      })
      .catch(() => setFiles(['']));
  }, [scope, coBook, endpoint]);
  const open = (copies: string) =>
    openDocument(
      `/api${endpoint}/${encodeURIComponent(savedNo || vchNo)}/print?${scope}&file=${encodeURIComponent(file)}&copies=${copies}&format=html${huid ? '&huid=1' : ''}${pictures?.on ? '&pictures=1' : ''}`,
    );
  return (
    <>
      {vchNo ? (
        <>
          <select
            aria-label="Print file"
            title="Print file"
            value={file}
            onChange={(e) => setFile(e.target.value)}
          >
            {files.map((f) => (
              <option key={f || 'blank'} value={f}>
                {f}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() =>
              post<{ message: string }>(`${endpoint}/print-files/default?${scope}`, { file })
                .then((r) => onMessage(r.message))
                .catch((e) =>
                  onMessage(
                    e instanceof ApiError ? (e.body?.message ?? e.message) : 'failed',
                    true,
                  ),
                )
            }
          >
            Set
          </button>
          <button
            type="button"
            className="ghost"
            disabled={!vchNo || busy}
            onClick={() => (canPrint ? setMenu(true) : onMessage(NO_PRINT_RIGHTS, true))}
          >
            Print
          </button>
          <label>
            <input type="checkbox" checked={huid} onChange={(e) => setHuid(e.target.checked)} />{' '}
            HuId Prn
          </label>
          {file && noWebLayout.includes(file) && (
            <span role="status" data-testid="wh-print-layout-note" style={{ fontSize: 12 }}>
              No web layout for {file}: the WhSalesBill layout prints.
            </span>
          )}
        </>
      ) : null}
      {(menu || savedNo) && (
        <PrintMenu
          duplicate={duplicate}
          onPrint={(copies) => open(copies)}
          onExit={(printed) => {
            setMenu(false);
            onSavedDone?.();
            if (!printed) pictures?.clear();
          }}
        />
      )}
    </>
  );
}

/**
 * MS_PRINT: a small window without a title bar in the centre of the screen (StartPosition CenterScreen, 332 x 190), over
 * the form that opened it (`ShowDialog`): Original above Duplicate and Triplicate, then &View, &Print and E&xit
 * (MS_PRINT.cs:255-372). Until it closes, the mouse and Tab do not reach the form. Esc closes it as Exit does: the
 * desktop's window has no key for that (owner decision, 31 Dec).
 */
export function PrintMenu({
  duplicate,
  onPrint,
  onView,
  onExit,
}: {
  duplicate: boolean;
  /** The ticked copies as letters, O, D and T in that order ("OD"). */
  onPrint: (copies: string) => void;
  /** &View when the form shows the report without a copy caption (TR_CONTRA.cs:3089-3096); default: the Original. */
  onView?: () => void;
  /** `printed` after Print and View. */
  onExit: (printed?: boolean) => void;
}) {
  const [copies, setCopies] = useState({ O: true, D: duplicate, T: false });
  const start = usePrintMenuStart();
  // It leaves with a screen that waits (O3).
  const home = useWindowHome();
  const startButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // ShowDialog holds the cursor and gives it back to the form's box: a save puts its cursor in the cleared form while the
  // menu opens, so a box that takes it in that moment is the one to come back to.
  useEffect(() => {
    let back = document.activeElement;
    const opened = Date.now();
    const held = (event: FocusEvent) => {
      const box = event.target as Element;
      if (Date.now() - opened > 500 || panel.current?.contains(box)) return;
      back = box;
      startButton.current?.focus();
    };
    startButton.current?.focus();
    document.addEventListener('focusin', held);
    return () => {
      document.removeEventListener('focusin', held);
      if (back instanceof HTMLElement && back.isConnected) back.focus();
    };
  }, []);
  useEffect(() => startButton.current?.focus(), [start]);
  const box = (copy: 'O' | 'D' | 'T', label: string) => (
    <label>
      <input
        type="checkbox"
        data-print-stop={copy}
        checked={copies[copy]}
        onChange={(e) => setCopies((c) => ({ ...c, [copy]: e.target.checked }))}
      />{' '}
      {label}
    </label>
  );
  const ticked = (['O', 'D', 'T'] as const).filter((c) => copies[c]).join('');
  // Tab walks the desktop's TabIndex order, Exit, Print, View, Original, Duplicate, Triplicate (PRINT_MENU_TAB_ORDER).
  const tab = (e: React.KeyboardEvent) => {
    const from = (document.activeElement as HTMLElement | null)?.dataset?.printStop;
    e.preventDefault();
    panel.current
      ?.querySelector<HTMLElement>(`[data-print-stop="${nextPrintMenuStop(from, e.shiftKey)}"]`)
      ?.focus();
  };
  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,.35)',
        display: 'grid',
        placeItems: 'center',
      }}
      // A click beside the window does nothing and leaves the cursor where it is.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div
        ref={panel}
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label="Print Menu"
        style={{ width: 332, margin: 0, display: 'grid', gap: 14, justifyItems: 'center' }}
        onKeyDown={(e) => {
          if (e.key === 'Tab') tab(e);
          if (e.key !== 'Escape') return;
          e.preventDefault();
          onExit();
        }}
      >
        <h2 style={{ margin: 0 }}>Print Menu</h2>
        {box('O', 'Original')}
        <div style={{ display: 'flex', gap: 24 }}>
          {box('D', 'Duplicate')}
          {box('T', 'Triplicate')}
        </div>
        <PrintMenuButtons
          start={start}
          startRef={startButton}
          onPrint={() => {
            if (ticked) onPrint(ticked);
            onExit(true);
          }}
          onView={() => {
            if (onView) onView();
            else onPrint('O');
            onExit(true);
          }}
          onExit={() => onExit()}
        />
      </div>
    </div>,
    home,
  );
}
