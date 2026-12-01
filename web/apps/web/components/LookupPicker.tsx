'use client';
import { useEffect, useRef, useState } from 'react';
import { get } from '../lib/api';
import { focusNext } from './focus';
import {
  exactCodeRow,
  isCurrentAnswer,
  lookupEnterAction,
  lookupF1Opens,
} from '../lib/lookupEnter';

/** U28: the narrowest the list gets, whatever the width of its box. */
const LIST_MIN_WIDTH = 360;

export interface LookupRow {
  code: string;
  name: string;
  [k: string]: unknown;
}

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
  required = false,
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
   * B32: the box needs a code. Enter on a blank code opens the list (the desktop opens MS_HELP for a code not found,
   * blank included, MS_ITEM.cs:3081-3110) and the next Enter picks its highlighted row. Without it, Enter on a blank
   * code closes the list and moves on: nothing is picked from a list the operator did not ask for.
   */
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [hi, setHi] = useState(0);
  /** U28: open the list leftwards when the box sits too near the right edge for the list's width. */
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
  /**
   * B32: the operator has the list in hand (opened it with F1 or with Enter on a mandatory blank box, or moved in it
   * with the arrows). Only then does Enter on a blank code pick from it; the list opened on focus is a preview.
   */
  const explicit = useRef(false);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function close() {
    explicit.current = false;
    setOpen(false);
  }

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
        setRows(r || []);
        setHi(0);
        placeList();
        setOpen(true);
      } catch {
        setRows([]);
      }
    }, 180);
  }
  /** The list is at least LIST_MIN_WIDTH wide; near the right edge of the window it opens to the left. */
  function placeList() {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || typeof window === 'undefined') return;
    setAlignRight(box.left + Math.max(box.width, LIST_MIN_WIDTH) > window.innerWidth - 8);
  }

  const pick = (r: LookupRow) => {
    picked.current = String(r.code);
    pickedFrom.current = String(value ?? '').trim();
    onChange(String(r.code));
    onPick?.(r);
    close();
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
    if (readOnly || !resolveTypedCode || !typed || !onPick || picked.current === typed) return;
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
      rowsFor.current = typed;
      setRows(r);
      setHi(0);
      placeList();
      setOpen(true);
    } catch {
      // An unreachable lookup leaves the typed value as it is; the save validates it.
    }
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
          // U113: a read-only box shows its code; it opens no list.
          if (openOnFocus && !readOnly && value !== undefined) search(value);
        }}
        onBlur={(e) => {
          // G94: the list closes when focus moves to another control (Tab, Enter-advance, a programmatic
          // focus); a click on a non-focusable area is handled by the document listener above. An open list
          // is an overlay to FormKeys, so a list left behind kept every F-key inert. A null relatedTarget
          // (the list's own scrollbar, another window) leaves it open.
          const next = e.relatedTarget;
          if (next instanceof Node && !boxRef.current?.contains(next)) {
            close();
            void resolveTyped();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'F1') {
            e.preventDefault();
            // U113: F1 does nothing on a read-only picker.
            if (!lookupF1Opens({ readOnly })) return;
            explicit.current = true;
            search(value ?? '');
            return;
          } // desktop F1-LOV: open lookup
          if (e.key === 'Enter') {
            const action = lookupEnterAction({
              open,
              rowCount: rows.length,
              rowsFor: rowsFor.current,
              value: String(value ?? ''),
              explicit: explicit.current,
              readOnly,
              required,
            });
            if (action === 'none') {
              // B32: a blank code picks nothing. The list closes now (also for the screens' own Enter handlers, which
              // skip a key aimed into an open lookup) and Enter goes on to the form.
              boxRef.current?.removeAttribute('data-lookup-open');
              if (open) close();
              return;
            }
            if (action === 'open-help') {
              e.preventDefault();
              explicit.current = true;
              search('');
              return;
            }
            if (action === 'resolve-typed' && (open || resolveTypedCode)) {
              e.preventDefault();
              void resolveEnter();
              return;
            }
          }
          if (!open) {
            if (e.key === 'Enter') void resolveTyped();
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            explicit.current = true;
            setHi((h) => Math.min(h + 1, rows.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            explicit.current = true;
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Enter' && rows[hi]) {
            e.preventDefault();
            pick(rows[hi]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
        style={{ width: '100%' }}
      />
      {open && rows.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 50,
            // U28: the desktop help is a wide dialog (MS_HELP's width is the sum of the call's ColWidth,
            // MS_HELP.cs:1262-1289); a list as narrow as a 66 px code box wrapped every name word by word.
            ...(alignRight ? { right: 0 } : { left: 0 }),
            minWidth: `max(100%, ${LIST_MIN_WIDTH}px)`,
            width: 'max-content',
            maxWidth: 'min(720px, 92vw)',
            top: '100%',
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
                whiteSpace: 'nowrap',
              }}
            >
              <span>
                <b>{String(r.code)}</b> {r.name ? `· ${r.name}` : ''}
              </span>
              <span className="muted" style={{ fontSize: 11 }}>
                {[r.AC_CITY, r.ITM_NWT && `${r.ITM_NWT}g`, r.ITM_RATE && `₹${r.ITM_RATE}`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
