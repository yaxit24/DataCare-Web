'use client';
import { useEffect, useRef, useState } from 'react';
import { get } from '../lib/api';
import { focusNext } from './focus';
import { HelpDialog } from './HelpDialog';
import type { HelpColumn } from '../lib/msHelp';
import {
  enterPickRow,
  exactCodeRow,
  isCurrentAnswer,
  pickerEnterAction,
  type BlankEnter,
} from '../lib/lookupEnter';

export interface LookupRow {
  code: string;
  name: string;
  [k: string]: unknown;
}

/** The F1 help of one lookup box: the desktop caller's MS_HELP title, columns and widths (X06). */
export interface LookupHelp {
  title: string;
  columns: HelpColumn[];
  /** HelpSelect = 1 selects the first row (the default here); 'last' is MS_HELP's own default. */
  initialRow?: 'first' | 'last';
}

/** The lookup routes cap a page at 50 rows (api modules/masters/lookup.ts). */
const HELP_LIMIT = 50;

/**
 * Type-ahead picker over a master (accounts/items/tags/...). Searches /api/lookup/:entity,
 * shows a dropdown, and on select fills the code + calls onPick(row) so the form can autofill
 * related fields (party name/GST-type, tag weight/rate, etc.) — mirrors the desktop F-key lookups.
 */
export function LookupPicker({
  entity,
  value,
  onChange,
  onPick,
  searchPath,
  placeholder,
  ariaLabel,
  style,
  advanceOnPick = true,
  resolveTypedCode = false,
  id,
  openOnFocus = true,
  readOnly = false,
  blankEnter = 'next',
  help,
}: {
  entity: string;
  value: string;
  onChange: (code: string) => void;
  onPick?: (row: LookupRow) => void;
  /** Optional workflow lookup endpoint; defaults to /lookup/:entity. */
  searchPath?: string;
  placeholder?: string;
  ariaLabel?: string;
  style?: React.CSSProperties;
  /** Workflows with asynchronous validation move focus after their own successful commit. */
  advanceOnPick?: boolean;
  /**
   * Resolve an exactly-typed code on Enter and on leave (desktop `tAcCode_KeyDown`), firing onPick. Opt-in:
   * only the voucher party/supplier fields want it. Grids that drive their own cell navigation and allocate
   * child rows from onPick (e.g. Design Book components) must not have an extra async resolve fire on a
   * programmatic blur, so they leave this off (G104, found 2026-10-26).
   */
  resolveTypedCode?: boolean;
  /** DOM id of the text box, for screens whose labels and tests address it. */
  id?: string;
  /**
   * Open the list when the box takes the focus (the default). The Report selectors turn it off: the desktop opens F1
   * help only on F1 or on an unknown code, so tabbing across blank selectors must not pop a list over the next one.
   */
  openOnFocus?: boolean;
  /** The box shows its value but takes no typing (a screen still reading the record it belongs to). */
  readOnly?: boolean;
  /**
   * B32: what Enter on a blank code does. 'next' (the default, an optional cell) closes the list and leaves Enter to
   * the form or grid; 'help' (a mandatory code) opens the help dialog, as the desktop's KeyDown does when the code
   * is not found (MS_ITEM.cs:3081-3110). Neither ever picks a row the operator did not choose.
   */
  blankEnter?: BlankEnter;
  /**
   * X06: the shared MS_HELP dialog for this box. Given, F1 opens it and an Enter on a code that matches nothing opens
   * it too (MS_ITEM.cs:3087-3099); without it F1 opens the type-ahead list as before.
   */
  help?: LookupHelp;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [hi, setHi] = useState(0);
  /** The operator moved the highlight with the arrow keys (pickerEnterAction `chosen`). */
  const chosen = useRef(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpRows, setHelpRows] = useState<LookupRow[]>([]);
  const [helpLoading, setHelpLoading] = useState(false);
  const helpTimer = useRef<any>(null);
  /** The focus coming back from the help must not reopen the type-ahead list over the box. */
  const skipFocusSearch = useRef(false);
  /** U28: the list is as wide as its rows need, opening leftwards when the box sits near the right edge. */
  const [alignRight, setAlignRight] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tmr = useRef<any>(null);
  /** The code last chosen from the list or resolved from typing, so a resolve never fires twice for it. */
  const picked = useRef<string | null>(null);
  /**
   * The text the box held when that code was chosen. A pick moves the focus on at once, so the leave-resolve runs with
   * the render's typed text, before the parent has shown the picked code: typing 'GST' and choosing 00085 from the list
   * then resolved 'GST' (an exact code too) on leave and replaced the choice (found in the 2026-11-01 Tax master run).
   */
  const pickedFrom = useRef<string | null>(null);
  /** G185: the text the shown rows were fetched for, and the latest typed text (an answer for older text is dropped). */
  const rowsFor = useRef<string | null>(null);
  const latest = useRef<string>(value ?? '');
  latest.current = value ?? '';

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function search(q: string) {
    clearTimeout(tmr.current);
    tmr.current = setTimeout(async () => {
      try {
        const base = searchPath || `/lookup/${entity}`;
        const separator = base.includes('?') ? '&' : '?';
        const r = (await get(
          `${base}${separator}q=${encodeURIComponent(q)}&limit=20`,
        )) as LookupRow[];
        // G94: the search still runs, but a reply that arrives after the operator has left the field opens
        // nothing — otherwise its list floats under another field, covering the controls below it.
        if (document.activeElement !== inputRef.current) return;
        // G185: a reply for older text (the operator kept typing) must not replace the current list.
        if (!isCurrentAnswer(q, latest.current)) return;
        rowsFor.current = q;
        chosen.current = false;
        setRows(r || []);
        setHi(0);
        setAlignRight(listNearRightEdge(boxRef.current));
        setOpen(true);
      } catch {
        setRows([]);
      }
    }, 180);
  }
  const pick = (r: LookupRow) => {
    picked.current = String(r.code);
    pickedFrom.current = String(value ?? '').trim();
    onChange(String(r.code));
    onPick?.(r);
    setOpen(false);
    // Enter-advance moves on from THIS box only. A pick that lands after an awaited lookup (resolveEnter) finds the
    // operator already in another cell; moving the focus then sent the keys being typed there into the cell after
    // this box (a Tag Opening weight typed into the 3-character counter cell, 2026-11-27 browser run).
    if (advanceOnPick && inputRef.current && document.activeElement === inputRef.current)
      focusNext(inputRef.current);
  };
  /**
   * The desktop resolves a typed code on Enter: `tAcCode_KeyDown` looks the exact code up in AC_MAST and fills
   * the party's details, opening F1 help only when nothing matches (`TR_PURC.cs:14619-14628`; `TR_SALE.cs:17340`
   * is the same). With `resolveTypedCode`, a typed value that matches one lookup code exactly is picked on Enter
   * before the list has opened and when the field is left for another control (Tab/click), so the screen's
   * `onPick` effects (name, inter-state, rates) run. Found in the 2026-10-26 browser run: a supplier typed and
   * tabbed past left the name blank and inter-state "No", and the purchase was refused.
   */
  async function resolveTyped(): Promise<void> {
    const typed = String(value ?? '').trim();
    if (!resolveTypedCode || !typed || !onPick || picked.current === typed) return;
    // The leave that follows a pick still sees the text the pick replaced; the pick stands.
    if (picked.current !== null && pickedFrom.current === typed) return;
    try {
      const base = searchPath || `/lookup/${entity}`;
      const separator = base.includes('?') ? '&' : '?';
      const r = (await get(
        `${base}${separator}q=${encodeURIComponent(typed)}&limit=20`,
      )) as LookupRow[];
      const exact = (r || []).find(
        (row) => String(row.code).trim().toUpperCase() === typed.toUpperCase(),
      );
      if (!exact) return;
      picked.current = String(exact.code);
      if (String(exact.code) !== value) onChange(String(exact.code));
      onPick(exact);
    } catch {
      // An unreachable lookup leaves the typed value as it is; the save validates it.
    }
  }

  /**
   * G185: Enter while the list is for other text, or before it arrived, looks the typed code up exactly, as the desktop
   * does (TR_PURC.cs:14619-14628): an exact code is picked, otherwise the list for the typed text opens.
   */
  async function resolveEnter(): Promise<void> {
    const typed = String(value ?? '');
    clearTimeout(tmr.current);
    try {
      const base = searchPath || `/lookup/${entity}`;
      const separator = base.includes('?') ? '&' : '?';
      const r = ((await get(`${base}${separator}q=${encodeURIComponent(typed.trim())}&limit=20`)) ||
        []) as LookupRow[];
      if (!isCurrentAnswer(typed, latest.current)) return;
      const exact = exactCodeRow(r, typed);
      if (exact) {
        pick(exact);
        return;
      }
      // Nothing matches: the desktop opens its help (MS_ITEM.cs:3087-3099); without one, the list for the text.
      if (help) {
        openHelp();
        return;
      }
      rowsFor.current = typed;
      chosen.current = false;
      setRows(r);
      setHi(0);
      setAlignRight(listNearRightEdge(boxRef.current));
      setOpen(true);
    } catch {
      // An unreachable lookup leaves the typed value as it is; the save validates it.
    }
  }

  const base = () => searchPath || `/lookup/${entity}`;
  function loadHelp(text: string, columnKey: string) {
    clearTimeout(helpTimer.current);
    // The server searches the code and the name; another column is filtered in the dialog over the unfiltered page.
    const q = columnKey === 'code' || columnKey === 'name' ? text.trim() : '';
    setHelpLoading(true);
    helpTimer.current = setTimeout(async () => {
      try {
        const separator = base().includes('?') ? '&' : '?';
        const r = (await get(
          `${base()}${separator}q=${encodeURIComponent(q)}&limit=${HELP_LIMIT}`,
        )) as LookupRow[];
        setHelpRows(r || []);
      } catch {
        setHelpRows([]);
      } finally {
        setHelpLoading(false);
      }
    }, 120);
  }
  function openHelp() {
    clearTimeout(tmr.current);
    setOpen(false);
    setHelpRows([]);
    setHelpOpen(true);
    loadHelp('', '');
  }
  function closeHelp() {
    clearTimeout(helpTimer.current);
    setHelpOpen(false);
    skipFocusSearch.current = true;
    inputRef.current?.focus();
    inputRef.current?.select();
  }
  /** A help pick fills the code and leaves the cursor on it, its text selected (MS_ITEM.cs:3101-3106). */
  function pickFromHelp(row: LookupRow) {
    picked.current = String(row.code);
    pickedFrom.current = String(value ?? '').trim();
    onChange(String(row.code));
    onPick?.(row);
    closeHelp();
  }

  return (
    <div
      ref={boxRef}
      data-lookup-open={open && rows.length > 0 ? 'true' : undefined}
      style={{ position: 'relative', ...style }}
    >
      <input
        ref={inputRef}
        id={id}
        value={value}
        aria-label={ariaLabel}
        readOnly={readOnly}
        placeholder={placeholder || `search ${entity}… (F1)`}
        onChange={(e) => {
          picked.current = null;
          onChange(e.target.value);
          search(e.target.value);
        }}
        onFocus={() => {
          if (skipFocusSearch.current) {
            skipFocusSearch.current = false;
            return;
          }
          if (openOnFocus && value !== undefined) search(value);
        }}
        onBlur={(e) => {
          // G94: the list closes when focus moves to another control (Tab, Enter-advance, a programmatic
          // focus); a click on a non-focusable area is handled by the document listener above. An open list
          // is an overlay to FormKeys, so a list left behind kept every F-key inert. A null relatedTarget
          // (the list's own scrollbar, another window) leaves it open.
          const next = e.relatedTarget;
          if (next instanceof Node && !boxRef.current?.contains(next)) {
            setOpen(false);
            void resolveTyped();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'F1') {
            e.preventDefault();
            if (help) openHelp();
            else search(value ?? '');
            return;
          } // desktop F1-LOV: open lookup
          if (e.key === 'Enter') {
            const action = pickerEnterAction({
              open,
              rowCount: rows.length,
              rowsFor: rowsFor.current,
              value: String(value ?? ''),
              chosen: chosen.current,
            });
            if (action === 'blank') {
              // B32: never a pick. The list closes; Enter opens the help or stays the form's (move on).
              clearTimeout(tmr.current);
              setOpen(false);
              if (blankEnter === 'help') {
                e.preventDefault();
                openHelp();
              }
              return;
            }
            if (action === 'resolve-typed') {
              if (open || resolveTypedCode) {
                e.preventDefault();
                void resolveEnter();
              }
              return;
            }
            const row = enterPickRow(rows, hi, String(value ?? ''), chosen.current);
            if (row) {
              e.preventDefault();
              pick(row);
            }
            return;
          }
          if (!open) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            chosen.current = true;
            setHi((h) => Math.min(h + 1, rows.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            chosen.current = true;
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
          }
        }}
        style={{ width: '100%' }}
      />
      {open && rows.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 50,
            ...(alignRight ? { right: 0 } : { left: 0 }),
            top: '100%',
            minWidth: '100%',
            width: 'max-content',
            maxWidth: LIST_MAX_WIDTH,
            maxHeight: 240,
            overflow: 'auto',
            background: 'var(--panel,#fff)',
            border: '1px solid var(--border,#ccc)',
            borderRadius: 6,
            boxShadow: '0 6px 20px rgba(0,0,0,.15)',
          }}
        >
          {rows.map((r, i) => (
            <div
              key={String(r.code) + i}
              onMouseDown={() => pick(r)}
              onMouseEnter={() => setHi(i)}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                background: i === hi ? 'var(--accent-bg,#eef)' : 'transparent',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <b>{String(r.code)}</b> {r.name ? `· ${r.name}` : ''}
              </span>
              <span className="muted" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                {[r.AC_CITY, r.ITM_NWT && `${r.ITM_NWT}g`, r.ITM_RATE && `₹${r.ITM_RATE}`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          ))}
        </div>
      )}
      {helpOpen && (
        <HelpDialog<LookupRow>
          title={help?.title ?? 'Help'}
          columns={help?.columns ?? DEFAULT_HELP_COLUMNS}
          initialRow={help?.initialRow ?? 'first'}
          rows={helpRows}
          loading={helpLoading}
          onSearch={loadHelp}
          onPick={pickFromHelp}
          onClose={closeHelp}
        />
      )}
    </div>
  );
}

/** A help with the lookup's own name and code, for a caller that names no columns. */
const DEFAULT_HELP_COLUMNS: HelpColumn[] = [
  { key: 'name', name: 'NameL', width: 300 },
  { key: 'code', name: 'CodeL', width: 100 },
];
/** U28: the widest the type-ahead list grows (the desktop help is a wide dialog; ColWidth 300 + 100 is common). */
const LIST_MAX_WIDTH = 460;

/** True when a list of the widest size opened from the box's left edge would run past the window's right edge. */
function listNearRightEdge(box: HTMLElement | null): boolean {
  if (!box || typeof window === 'undefined') return false;
  return box.getBoundingClientRect().left + LIST_MAX_WIDTH > window.innerWidth - 8;
}
