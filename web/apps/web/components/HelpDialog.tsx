'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useCompanySettings, companySetting } from '../lib/companySettings';
import {
  helpColumnStep,
  helpCell,
  helpHeader,
  helpRowsChange,
  helpRowText,
  helpSearchMode,
  helpStrayInput,
  helpTypedText,
  type HelpStrayAction,
  type HelpStrayInput,
  searchHelp,
  type HelpColumn,
  type HelpSearchMode,
} from '../lib/msHelp';
import { voucherMnemonicOf } from '../lib/voucherMnemonics';

/** The current row, as the desktop grid's selection shows it (no stylesheet rule marks it). */
const CURRENT_CELL = { background: 'var(--accent)', color: 'var(--accent-ink)' } as const;
/** A help with more rows than this draws only the rows around the scroll position (the whole query can be large). */
const WINDOW_FROM = 300;
const OVERSCAN = 20;
/** The search boxes of the helps that are open, the newest last: only that one holds the cursor (U434). */
const openBoxes: HTMLInputElement[] = [];
/** A window a key can be pressed in (B395): its keys are its own. */
const OTHER_WINDOW = '[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog[open]';
/** A modal window that, when open beside a help, is over it: a Print Menu, a question, a sign-in window. */
const MODAL_WINDOW = '[role="alertdialog"],[aria-modal="true"],dialog[open]';
const pickKey = (e: globalThis.KeyboardEvent) => ({
  key: e.key,
  ctrlKey: e.ctrlKey,
  altKey: e.altKey,
  metaKey: e.metaKey,
  isComposing: e.isComposing,
  keyCode: e.keyCode,
});

/**
 * The desktop help dialog MS_HELP as one shared web dialog (X06, U27, U125): a modal over the form, not a table below it.
 *
 * - The grid shows the help's columns with the alias minus its type letter as the header; a ColWidth of 0 hides a
 *   column, any other width is its width (MS_HELP.cs:1262-1289). The first row is current on opening (HelpSelect = 1,
 *   :1243-1258), the first column is the search column (ColNumber = 0, :1026).
 * - Typing goes to the upper-cased search box (CharacterCasing Upper, :250) and searches the current column as the
 *   company's HELP_SERCH says (lib/msHelp.ts). Left and Right move to the previous / next column and clear the text,
 *   which shows every row again (:2162-2180 with :1354, U125); Up and Down move the current row.
 * - Enter takes the current row; with no rows it closes as "no pick" (HelpClose, :2196-2222). A double click takes the
 *   row too (:2037-2101). Esc closes without a pick (:2236-2238).
 * - It is modal, as ShowDialog is (e.g. TR_PURC.cs:14657): no key reaches the form behind it, the shell's Alt+P/S/C/D/X
 *   included; Tab, a click beside it and a focus moved by the page leave the cursor in its search box; only a pick or
 *   Esc closes it. A key pressed while the page held the cursor for a moment is the help's too (B395).
 * - New rows while it is open (a list read again after a save, B395) keep the search text, the search column and the
 *   current row (lib/msHelp.ts helpRowsChange); `initialText` and `startAtLast` apply to the first rows only.
 *
 * The dialog carries `data-lookup-open`, so the screens' own Enter and F-key handlers leave its keys alone.
 */
export function HelpDialog<T extends Record<string, unknown>>({
  label,
  columns,
  rows,
  onPick,
  onClose,
  rowKey,
  testId,
  initialText = '',
  startAtLast = false,
  search: ownSearch,
  onF1,
}: {
  /** The dialog's accessible name ("Party help"). */
  label: string;
  columns: HelpColumn[];
  rows: T[];
  onPick: (row: T) => void;
  onClose: () => void;
  /** The `data-code` of a row, for the screens and tests that address rows. */
  rowKey?: (row: T) => string;
  /** The `data-testid` of the grid body. */
  testId?: string;
  /**
   * The search text the help opens with (MS_HELP_Load puts DC_Main.MsMobileLen in tSearchText, MS_HELP.cs:972-979, so its
   * TextChanged searches the first column at once): the Sales Party Name mobile search.
   */
  initialText?: string;
  /** HelpSelect = 0 (MS_HELP.cs:1243-1258): the last row is current on opening, e.g. the newest voucher of a book. */
  startAtLast?: boolean;
  /** A list that is not MS_HELP and searches its own way, whatever HELP_SERCH says. */
  search?: HelpSearchMode;
  /** F1 in the help (MS_HELP_KeyDown, MS_HELP.cs:2240-2253: MsCreat, the help closes and the screen opens its master). */
  onF1?: () => void;
}) {
  const settings = useCompanySettings();
  const mode = ownSearch ?? helpSearchMode(companySetting(settings, 'HELP_SERCH'));
  const visible = useMemo(() => columns.filter((c) => c.width !== 0), [columns]);
  const [text, setText] = useState('');
  const [col, setCol] = useState(0);
  const [shown, setShown] = useState<T[]>(rows);
  const [current, setCurrent] = useState(0);
  const [rowHeight, setRowHeight] = useState(26);
  const [view, setView] = useState({ top: 0, height: 600 });
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  /** False once the first rows were shown: later rows keep what is typed (B395). */
  const opening = useRef(true);
  /** The grid as last drawn, for the rows that arrive while the help is open. */
  const grid = useRef({ shown, current, col, text });
  grid.current = { shown, current, col, text };
  /** The search text as last set: keys that come faster than the screen draws go on from it, in order (B395). */
  const typed = useRef(text);
  /** The handler of this render, for keys and pastes that reach the page behind the help (B395). */
  const stray = useRef<(event: globalThis.KeyboardEvent | ClipboardEvent) => void>(() => undefined);
  const windowed = shown.length > WINDOW_FROM;
  const first = windowed ? Math.max(0, Math.floor(view.top / rowHeight) - OVERSCAN) : 0;
  const last = windowed
    ? Math.min(shown.length, Math.ceil((view.top + view.height) / rowHeight) + OVERSCAN)
    : shown.length;

  // With the drawing itself, not after it: a letter typed in between would be overwritten by the text drawn before it.
  useLayoutEffect(() => {
    if (opening.current) {
      opening.current = false;
      setShown(rows);
      setCurrent(startAtLast ? Math.max(0, rows.length - 1) : 0);
      typed.current = '';
      setText('');
      if (initialText) search(initialText.toUpperCase(), 0);
      return;
    }
    // B395: the list was read again while the help is open; what the operator typed and where the cursor is stay.
    const was = grid.current;
    const next = helpRowsChange(
      rows,
      visible,
      { rows: was.shown, current: was.current, col: was.col, text: was.text },
      mode,
      rowKey ?? helpRowText<T>(visible),
    );
    setShown(next.rows);
    setCurrent(next.current);
    setCol(next.col);
    typed.current = next.text;
    setText(next.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only new rows start this; the rest is read as it is now
  }, [rows]);
  useEffect(() => {
    const box = searchRef.current;
    if (!box) return;
    openBoxes.push(box);
    box.focus();
    return () => {
      openBoxes.splice(openBoxes.indexOf(box), 1);
      // A help that opened over another one gives the cursor back to it.
      openBoxes.at(-1)?.focus();
    };
  }, []);
  /**
   * Modal (ShowDialog). The shell presses the screen's buttons for Alt+P/S/C/D/X from a document capture listener
   * (GlobalFormKeys); the window's capture phase runs first, so the mnemonic stops there. A focus that lands outside
   * the dialog while it is open (a page's own focus call) goes back to its search box once the page is done; when the
   * host closes the dialog the box is gone and nothing moves. A search that answers late can open a second help over the
   * first; without the check for the newest one the two took the cursor from each other without end (U434).
   */
  useEffect(() => {
    let alive = true;
    const onKey = (event: globalThis.KeyboardEvent) => {
      // A help left open on a screen that waits (lib/keptScreens.ts) is out of the page and holds no key.
      if (!dialogRef.current?.isConnected) return;
      if (voucherMnemonicOf(event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      stray.current(event);
    };
    const onPaste = (event: ClipboardEvent) => stray.current(event);
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!target || dialogRef.current?.contains(target)) return;
      setTimeout(() => {
        if (openBoxes.at(-1) !== searchRef.current) return;
        if (alive && !dialogRef.current?.contains(document.activeElement))
          searchRef.current?.focus();
      }, 0);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('paste', onPaste, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      alive = false;
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('paste', onPaste, true);
      document.removeEventListener('focusin', onFocus);
    };
  }, []);
  /** The height of a drawn row and of the grid's view, for the window over a large help. */
  useLayoutEffect(() => {
    const tr = bodyRef.current?.querySelector<HTMLTableRowElement>('tr[data-row]');
    const height = tr?.getBoundingClientRect().height ?? 0;
    if (height > 0 && Math.abs(height - rowHeight) > 0.5) setRowHeight(height);
    const box = scrollRef.current;
    if (box && box.clientHeight && box.clientHeight !== view.height)
      setView((v) => ({ ...v, height: box.clientHeight }));
  }, [shown, rowHeight, view.height]);
  /** The current row stays in view. */
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    if (!windowed) {
      bodyRef.current
        ?.querySelector(`tr[data-row="${current}"]`)
        ?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    const head = box.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    const top = current * rowHeight;
    const room = box.clientHeight - head;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + rowHeight > box.scrollTop + room) box.scrollTop = top + rowHeight - room;
  }, [current, shown, windowed, rowHeight]);

  /**
   * B395: a key or a paste that lands outside the dialog while this is the newest help (the page moved the cursor and the
   * focus guard has not brought it back yet) goes into the help, not into the form behind it: a digit typed then is not
   * lost and Enter takes the row it found. A key in another window over the help (a Print Menu, a question) is that
   * window's; shortcuts and input-method keys are not the help's (lib/msHelp.ts helpStrayInput). The key's own default
   * is stopped, so the box that gets the cursor back in the same moment does not type it a second time.
   */
  stray.current = (event) => {
    const dialog = dialogRef.current;
    const target = event.target instanceof Element ? event.target : null;
    const input: HelpStrayInput =
      event instanceof globalThis.KeyboardEvent
        ? { type: 'keydown', ...pickKey(event) }
        : { type: 'paste', text: event.clipboardData?.getData('text/plain') ?? '' };
    const action: HelpStrayAction = helpStrayInput(input, {
      shown: !!dialog?.isConnected,
      newest: openBoxes.at(-1) === searchRef.current,
      insideHelp: !!target && !!dialog?.contains(target),
      inOtherWindow: !!target?.closest(OTHER_WINDOW),
      otherWindowOpen: [...document.querySelectorAll(MODAL_WINDOW)].some(
        (w) => dialog && !w.contains(dialog) && !w.hasAttribute('data-lookup-open'),
      ),
    });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    searchRef.current?.focus();
    if (action.kind === 'text' || action.key === 'Backspace')
      search(helpTypedText(typed.current, action));
    else helpKey(action.key, () => undefined);
  };

  function search(next: string, column = col) {
    typed.current = next;
    setText(next);
    const result = searchHelp(rows, visible, column, next, mode);
    if (result.rows) setShown(result.rows);
    if (result.current !== null) setCurrent(result.current);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // The dialog is modal (ShowDialog): no key typed in it reaches the form behind it, such as a screen's Ctrl+E or a
    // grid's Ctrl+D and arrows.
    event.stopPropagation();
    helpKey(event.key, () => event.preventDefault());
  }

  /** The help's own keys (MSG_KeyDown and MS_HELP_KeyDown); `handled` stops the browser's default for them. */
  function helpKey(key: string, handled: () => void) {
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      handled();
      setCurrent((at) =>
        Math.max(0, Math.min(shown.length - 1, at + (key === 'ArrowDown' ? 1 : -1))),
      );
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      handled();
      const next = helpColumnStep(
        rows,
        visible,
        { rows: shown, current, col, text },
        key === 'ArrowLeft' ? -1 : 1,
        mode,
      );
      setShown(next.rows);
      setCurrent(next.current);
      setCol(next.col);
      typed.current = next.text;
      setText(next.text);
    } else if (key === 'Enter') {
      handled();
      const row = shown[current];
      if (row) onPick(row);
      else onClose();
    } else if (key === 'Escape') {
      handled();
      onClose();
    } else if (key === 'F1' && onF1) {
      handled();
      onF1();
    } else if (key === 'Tab' || /^F\d+$/.test(key)) {
      // The cursor stays in the help; the screen's F-keys are not the help's (the desktop dialog is modal).
      handled();
    }
  }

  const spacer = (height: number, at: string) =>
    height > 0 ? (
      <tr aria-hidden="true" data-spacer={at}>
        <td colSpan={visible.length} style={{ height, padding: 0, border: 0 }} />
      </tr>
    ) : null;

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      // A click beside the modal dialog does nothing and leaves the cursor where it is.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-lookup-open="true"
        className="panel"
        onKeyDown={onKeyDown}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          maxWidth: '92vw',
          maxHeight: '80vh',
          padding: 10,
        }}
      >
        <div
          ref={scrollRef}
          style={{ overflow: 'auto', flex: 1, minHeight: 0 }}
          onScroll={(e) =>
            windowed &&
            setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })
          }
        >
          <table className="grid" style={{ tableLayout: 'fixed', width: 'max-content' }}>
            <colgroup>
              {visible.map((c) => (
                <col key={c.key} style={c.width ? { width: c.width } : undefined} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {visible.map((c, i) => (
                  <th
                    key={c.key}
                    data-search-column={i === col ? 'true' : undefined}
                    style={i === col ? { textDecoration: 'underline' } : undefined}
                  >
                    {helpHeader(c.name)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={bodyRef} data-testid={testId} data-rows={shown.length}>
              {spacer(first * rowHeight, 'above')}
              {shown.slice(first, last).map((row, k) => {
                const i = first + k;
                return (
                  <tr
                    key={`${rowKey ? rowKey(row) : ''}-${i}`}
                    data-row={i}
                    data-code={rowKey ? rowKey(row) : undefined}
                    aria-selected={i === current}
                    className={i === current ? 'selected' : undefined}
                    onClick={() => {
                      setCurrent(i);
                      searchRef.current?.focus();
                    }}
                    onDoubleClick={() => onPick(row)}
                  >
                    {visible.map((c) => {
                      const { text: shownText, align } = helpCell(row, c);
                      return (
                        <td
                          key={c.key}
                          style={{
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            textAlign: align,
                            ...(i === current ? CURRENT_CELL : null),
                          }}
                        >
                          {shownText}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {spacer((shown.length - last) * rowHeight, 'below')}
            </tbody>
          </table>
        </div>
        {onF1 && (
          // Owner decision, 31 Dec: the desktop's F1 in the help has no sign on the screen; the button does the same.
          <button
            type="button"
            className="ghost"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onF1}
            style={{ alignSelf: 'flex-start' }}
          >
            New Account (F1)
          </button>
        )}
        <input
          ref={searchRef}
          aria-label="Help search"
          data-no-advance
          // Web adaptation, not desktop behaviour: a click on a row gives this box the focus back (the desktop's grid
          // click only changes the search column, MSG_Click, MS_HELP.cs:2394-2400) and the box keeps what was typed in
          // it, so the next key goes on from the text; every other box has its value selected for the key to replace
          // (U201, lib/selectOnFocus.ts).
          data-keep-caret
          value={text}
          onChange={(e) => search(e.target.value.toUpperCase())}
          style={{ width: '100%' }}
        />
      </div>
    </div>
  );
}
