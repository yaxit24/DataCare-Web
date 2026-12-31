'use client';
import { memo, useEffect, useInsertionEffect, useRef, useState } from 'react';
import { ApiError, get } from '../lib/api';
import { keptScreens } from '../lib/keptScreens';
import { focusNext } from './focus';
import { NewAccountDialog } from './NewAccountDialog';
import { HelpDialog } from './HelpDialog';
import {
  exactCodeRow,
  isCurrentAnswer,
  lookupEnterAction,
  lookupF1Opens,
  resolvesTypedCode,
  rowForEnter,
  severalCodeRows,
} from '../lib/lookupEnter';
import {
  LOOKUP_HELP_QUERY,
  lookupHelp,
  type LookupHelp,
  TAG_BY_ITEM_PATH,
} from '../lib/lookupHelp';

/** U28: the narrowest the list gets, whatever the width of its box. */
const LIST_MIN_WIDTH = 360;

/** The alert under the box: what could not be done and the reason the server (or the network) gave. */
function failureText(what: string, error: unknown): string {
  const reason =
    error instanceof ApiError
      ? String(error.body?.message || error.body?.error || error.message)
      : String((error as Error)?.message ?? error);
  return `${what}: ${reason}`;
}

export interface LookupRow {
  code: string;
  name: string;
  [k: string]: unknown;
}

export interface LookupPickerProps {
  entity: string;
  value: string;
  onChange: (code: string) => void;
  onPick?: (row: LookupRow) => void;
  /**
   * A row taken from the MS_HELP dialog, when the screen does something else than for a resolved code (Cash Bank's Book
   * help only fills the boxes, RP_CASH_BANK.cs:4708-4721; U159). Defaults to onPick.
   */
  onHelpPick?: (row: LookupRow) => void;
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
  /**
   * SAL-059: a typed code that several rows have opens the help over them. Always so for a tag number on two pieces in
   * stock: every tag cell of the desktop asks which (TR_SALE.cs:12311, TR_KR_ISU.cs:3369, TR_SALE_RTN.cs:8655,
   * TR_WH_SALE.cs:10580, TR_TAG_CAN.cs:3939, TR_TAG_SPLIT.cs:8384, TR_APR_ISU.cs:5010).
   */
  asksWhichRow?: boolean;
  /** DOM id of the text box, for screens whose labels and tests address it. */
  id?: string;
  /**
   * Open the type-ahead list when the box takes the focus. Off by default (U200): the desktop's code box shows nothing
   * until F1 or an Enter on a code that is not found (`tPrCode_KeyDown`, MS_ITEM.cs:3081-3116); the list opens when a key
   * is typed and F1 opens the help.
   */
  openOnFocus?: boolean;
  /** The box shows its value but takes no typing (a screen still reading the record it belongs to). */
  readOnly?: boolean;
  /** The desktop cell's MaxLength. */
  maxLength?: number;
  /**
   * B32, B127: the box needs a code. Enter on a blank code opens the help (the desktop opens MS_HELP for a code not
   * found, blank included: MS_ITEM.cs:3081-3110, TR_PURC.cs:14619-14657), whose Enter takes its current row. Without
   * it, Enter on a blank code closes the list and moves on: nothing is picked from a list the operator did not ask for.
   */
  required?: boolean;
  /**
   * U247: a screen that moves the cursor into this box and wants the help open at once (the desktop opens the account help
   * right after the Card / Cheque amount, TR_SALE.cs:18618-18650) raises this number after focusing the box.
   */
  openHelpSignal?: number;
  /**
   * F1 in the help makes a new account (MsCreat, MS_HELP.cs:2240-2253) in this account group; '' leaves the group to the
   * operator. Without it F1 in the help does nothing.
   */
  newAccountGroup?: string;
  /**
   * The box keeps whatever is typed: only F1 asks for its help, and Enter moves on without looking the text up (a tag
   * row's Design and KrCod, TR_PURC.cs:9918-10016).
   */
  freeText?: boolean;
}

/**
 * Type-ahead picker over a master (accounts/items/tags/...). Searches /api/lookup/:entity,
 * shows a dropdown, and on select fills the code + calls onPick(row) so the form can autofill
 * related fields (party name/GST-type, tag weight/rate, etc.) — mirrors the desktop F-key lookups.
 *
 * U200: nothing opens when the box takes the focus; the list opens on typing, the help on F1 or an unknown code. U201: the
 * box that takes the focus has its code selected (lib/selectOnFocus.ts, `tAcCode.SelectAll()`, TR_SALE.cs:17337, :17415).
 *
 * U125: F1, Enter on a blank code in a `required` box and Enter on a code that is not found open the desktop help
 * MS_HELP (HelpDialog, modal) over every row of the box's help query, with the desktop help's columns
 * (lib/lookupHelp.ts). A pick fills the code and leaves the cursor in the box, as the desktop's help does
 * (`tAcCode.Focus()`, TR_PURC.cs:14686-14702; `tPrCode.SelectAll()`, MS_ITEM.cs:3101-3108); the next Enter goes on with
 * the code found.
 */
const LookupBox = memo(function LookupBox({
  entity,
  value,
  onChange,
  onPick,
  onHelpPick,
  searchPath,
  placeholder,
  ariaLabel,
  style,
  advanceOnPick = true,
  resolveTypedCode = false,
  asksWhichRow = entity === 'available-tags',
  id,
  openOnFocus = false,
  readOnly = false,
  maxLength,
  required = false,
  openHelpSignal = 0,
  newAccountGroup,
  freeText = false,
}: LookupPickerProps) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [hi, setHi] = useState(0);
  /** U28: open the list leftwards when the box sits too near the right edge for the list's width. */
  const [alignRight, setAlignRight] = useState(false);
  /** U125: the open help (MS_HELP) and its rows. */
  const [help, setHelp] = useState<LookupHelp<LookupRow> | null>(null);
  /** The help's F1: the new-account window is up. */
  const [creating, setCreating] = useState(false);
  /** U125, T1: the help or an Enter's lookup could not be read; shown until a help opens, typing, Esc or leaving. */
  const [lookupError, setLookupError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  /**
   * U02: inside a grid's own scroll box (`.desk-items`, the desktop form layout) an absolute list would be cut off by
   * the box, so it is drawn fixed under the input instead, and follows it while anything scrolls.
   */
  const [fixedAt, setFixedAt] = useState<{
    top: number;
    left: number;
    right: number;
    width: number;
  } | null>(null);
  const listShown = open && rows.length > 0;
  useEffect(() => {
    const input = inputRef.current;
    if (!listShown || !input?.closest('.desk-items')) {
      setFixedAt(null);
      return;
    }
    const place = () => {
      const r = input.getBoundingClientRect();
      setFixedAt({
        top: r.bottom,
        left: r.left,
        right: window.innerWidth - r.right,
        width: r.width,
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [listShown]);
  const inputRef = useRef<HTMLInputElement>(null);
  const tmr = useRef<any>(null);
  /** The help is open or its rows are on the way: the type-ahead stays shut meanwhile. */
  const helpWanted = useRef(false);
  /** The next focus is the help handing the cursor back: it opens no type-ahead over the picked code. */
  const quietFocus = useRef(false);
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
   * B32: the operator has the list in hand (moved in it with the arrows). Only then does Enter on a blank code pick
   * from it; the list left under a box the operator typed in and emptied is a preview.
   */
  const explicit = useRef(false);
  /**
   * U200: the operator typed and the list for that text has not arrived. The list no longer opens on focus, so Enter right
   * after the last key (a scanner, a quick typist) finds nothing open and must still look the typed code up exactly.
   */
  const awaitingList = useRef(false);
  /**
   * S1: the generation of the lookups asked of the server. Esc, the next exact lookup, the help and the box going away
   * advance it; an answer for an older generation is dropped (no list, no pick, no help). The desktop reads synchronously
   * (TR_TAG_OPBL.cs:8095-8157) and Esc closes MS_HELP (MS_HELP.cs:2230-2239), so no Esc meets a lookup on its way there.
   */
  const lookupNo = useRef(0);
  /** T1: the lookup Enter started could not be answered; the next Enter asks again. */
  const lookupFailed = useRef(false);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  // A box that goes away (its row removed, its screen left) takes its lookups with it: no pick lands in a row it left.
  useEffect(
    () => () => {
      lookupNo.current += 1;
      clearTimeout(tmr.current);
    },
    [],
  );

  function close() {
    // The debounced type-ahead request is left alone: tabbing away right after the last key must still send it (its reply
    // opens nothing once the box has lost the focus, G94). Pick, Esc, Enter and the help cancel it themselves.
    explicit.current = false;
    awaitingList.current = false;
    setOpen(false);
  }

  function search(q: string) {
    clearTimeout(tmr.current);
    const mine = lookupNo.current;
    tmr.current = setTimeout(async () => {
      if (helpWanted.current) return;
      try {
        const base = searchPath || `/lookup/${entity}`;
        const separator = base.includes('?') ? '&' : '?';
        const r = (await get(
          `${base}${separator}q=${encodeURIComponent(q)}&limit=20`,
        )) as LookupRow[];
        // S1: Esc (or the next exact lookup) came while the reply was on its way.
        if (mine !== lookupNo.current) return;
        // G94: the search still runs, but a reply that arrives after the operator has left the field opens
        // nothing — otherwise its list floats under another field, covering the controls below it.
        if (document.activeElement !== inputRef.current || helpWanted.current) return;
        // G185: a reply for older text (the operator kept typing) must not replace the current list.
        if (!isCurrentAnswer(q, latest.current)) return;
        rowsFor.current = q;
        awaitingList.current = false;
        setRows(r || []);
        setHi(0);
        placeList();
        setOpen(true);
      } catch {
        if (mine !== lookupNo.current) return;
        awaitingList.current = false;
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
    clearTimeout(tmr.current);
    onChange(String(r.code));
    onPick?.(r);
    keptScreens.noteEntry();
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
      if (!exact || askWhichRow(r, typed)) return;
      picked.current = String(exact.code);
      if (String(exact.code) !== value) onChange(String(exact.code));
      onPick(exact);
    } catch {
      // An unreachable lookup leaves the typed value as it is; the save validates it.
    }
  }

  /**
   * G185: Enter while the list is for other text, or before it arrived, looks the typed code up exactly, as the desktop
   * does (TR_PURC.cs:14619-14628): an exact code is picked, otherwise the help opens (U125). Esc while the answer is on
   * its way dismisses it (S1); a lookup the server cannot answer is reported under the box and asked again by the next
   * Enter (T1).
   */
  async function resolveEnter(): Promise<void> {
    const typed = String(value ?? '');
    clearTimeout(tmr.current);
    const mine = ++lookupNo.current;
    lookupFailed.current = false;
    setLookupError(null);
    try {
      const base = searchPath || `/lookup/${entity}`;
      const separator = base.includes('?') ? '&' : '?';
      const r = ((await get(`${base}${separator}q=${encodeURIComponent(typed.trim())}&limit=20`)) ||
        []) as LookupRow[];
      if (mine !== lookupNo.current || !isCurrentAnswer(typed, latest.current)) return;
      if (askWhichRow(r, typed)) return;
      const exact = exactCodeRow(r, typed);
      if (exact) {
        pick(exact);
        return;
      }
      // A code that is not found opens the help, as every desktop code box does (TR_PURC.cs:14628-14657,
      // MS_STK_LIMIT.cs:1326-1337, MS_ITEM.cs:3090-3100), U125.
      void openHelp();
    } catch (error) {
      if (mine !== lookupNo.current) return;
      awaitingList.current = false;
      lookupFailed.current = true;
      setLookupError(failureText('The code could not be looked up', error));
    }
  }

  /** Opens the help over the rows that share the typed code; false when there is nothing to ask. */
  function askWhichRow(found: LookupRow[] | null, typed: string): boolean {
    const several = asksWhichRow ? severalCodeRows(found ?? [], typed) : [];
    if (!several.length) return false;
    lookupNo.current += 1;
    close();
    helpWanted.current = true;
    // The pieces of one tag number are listed with the item before the design in every form, whatever DESIGN_HELP says.
    const path = entity === 'available-tags' ? TAG_BY_ITEM_PATH : searchPath;
    setHelp(lookupHelp(entity, path, several));
    return true;
  }

  /**
   * U125: F1, Enter on a blank code in a required box, or Enter on a code that is not found opens MS_HELP over every
   * row of the box's help query (`help=Y`; the desktop help lists its whole query, TR_PURC.cs:14632-14657). The
   * type-ahead closes and stays shut while the help is up. Rows that cannot be read leave a message under the box.
   */
  async function openHelp(): Promise<void> {
    clearTimeout(tmr.current);
    lookupNo.current += 1;
    close();
    helpWanted.current = true;
    try {
      const base = searchPath || `/lookup/${entity}`;
      const separator = base.includes('?') ? '&' : '?';
      const r = ((await get(`${base}${separator}${LOOKUP_HELP_QUERY}`)) || []) as LookupRow[];
      setLookupError(null);
      // G94: rows that arrive after the operator has left the box (or typed on) open nothing.
      if (!helpWanted.current || document.activeElement !== inputRef.current) {
        helpWanted.current = false;
        return;
      }
      setHelp(lookupHelp(entity, searchPath, r));
    } catch (error) {
      helpWanted.current = false;
      setLookupError(failureText('The help could not be read', error));
    }
  }
  /**
   * The help closes. After a pick or Esc the cursor is back in the box with its code selected (`tAcCode.Focus()`,
   * TR_PURC.cs:14702; `tPrCode.SelectAll()`, MS_ITEM.cs:3108), unless the screen's pick moved it on. The cursor goes back
   * before the dialog leaves, so it is never on the page in between; a click on the backdrop moves the focus after its
   * mousedown handler, so the hand-back runs once more after it.
   */
  useEffect(() => {
    if (openHelpSignal > 0 && !readOnly) void openHelp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openHelpSignal]);
  function endHelp(refocus: boolean): void {
    helpWanted.current = false;
    if (refocus) {
      giveCursorBack();
      // The second hand-back (after a backdrop click's own focus move) must not select over what the operator has typed
      // in the meantime: a key typed between the two would be replaced by the next one (found as a lost first character
      // in the lookup-focus run, 2026-12-04). Typed text wins; the desktop never overwrites it.
      const held = inputRef.current?.value;
      setTimeout(() => {
        if (inputRef.current?.value === held) giveCursorBack();
      }, 0);
    }
    setHelp(null);
  }
  function giveCursorBack(): void {
    const input = inputRef.current;
    const at = document.activeElement;
    if (!input) return;
    if (at && at !== document.body && at !== input && !boxRef.current?.contains(at)) return;
    if (at !== input) {
      quietFocus.current = true;
      input.focus();
    }
    input.select();
  }
  /** MS_HELP's Enter or double click: the box takes the row's code and the screen fills from the row. */
  function pickFromHelp(row: LookupRow): void {
    picked.current = String(row.code);
    pickedFrom.current = String(value ?? '').trim();
    onChange(String(row.code));
    (onHelpPick ?? onPick)?.(row);
    endHelp(true);
  }
  /**
   * The new account is saved: its code and name are in the box and the cursor is back in it (the forms' Activated, e.g.
   * TR_PURC.cs:13744-13757). The screen gets the whole lookup row, so its GST type fills what a pick of it would.
   */
  async function takeNewAccount(account: { code: string; name: string }): Promise<void> {
    setCreating(false);
    picked.current = account.code;
    pickedFrom.current = String(value ?? '').trim();
    onChange(account.code);
    giveCursorBack();
    let row: LookupRow = account;
    try {
      const found = ((await get(
        `/lookup/${entity}?q=${encodeURIComponent(account.code)}&limit=20`,
      )) || []) as LookupRow[];
      row = exactCodeRow(found, account.code) ?? account;
    } catch {
      // The account is saved; without the row the code and name stand.
    }
    if (picked.current === account.code) (onHelpPick ?? onPick)?.(row);
  }
  /**
   * B127: Enter on a blank optional box moves on, as the desktop's SendKeys {tab} does (UT_TAG_PRINT.cs:5477-5480;
   * TR_PURC.cs:10925-10930 for a grid cell). The form (KeyboardNav), the grid or the screen usually moves the cursor;
   * a box outside a form on a screen without an Enter handler of its own moves it itself.
   */
  function moveOnUnlessTaken(event: globalThis.KeyboardEvent): void {
    const input = inputRef.current;
    setTimeout(() => {
      if (!input || event.defaultPrevented || document.activeElement !== input) return;
      focusNext(input);
    }, 0);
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
        maxLength={maxLength}
        placeholder={placeholder || `search ${entity}… (F1)`}
        onChange={(e) => {
          picked.current = null;
          // Typing starts a new list at its first row: an earlier arrow key no longer holds for it (B140).
          explicit.current = false;
          awaitingList.current = !freeText;
          lookupFailed.current = false;
          setLookupError(null);
          onChange(e.target.value);
          if (!freeText) search(e.target.value);
        }}
        onFocus={() => {
          // The box is taken up afresh: an alert about an earlier lookup is gone.
          lookupFailed.current = false;
          setLookupError(null);
          // The help handing the cursor back, or a help still open: no type-ahead over the box.
          if (quietFocus.current) {
            quietFocus.current = false;
            return;
          }
          if (helpWanted.current) return;
          awaitingList.current = false;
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
            lookupFailed.current = false;
            setLookupError(null);
            void resolveTyped();
          }
        }}
        onKeyDown={(e) => {
          // U125: a key in the box while its help is up (the cursor came back to the box): Esc closes the help, F1
          // keeps it, any other key closes it and goes on as typed in the box.
          if (helpWanted.current) {
            if (e.key === 'Escape' || e.key === 'F1') {
              e.preventDefault();
              if (e.key === 'Escape') endHelp(true);
              return;
            }
            endHelp(false);
          }
          if (e.key === 'Escape') {
            // S1: Esc closes the list and also dismisses what is on its way: the list that has not arrived, the exact
            // lookup Enter started, the alert about one that failed. Esc is left to the screen when nothing was open.
            lookupNo.current += 1;
            clearTimeout(tmr.current);
            awaitingList.current = false;
            lookupFailed.current = false;
            setLookupError(null);
            if (open) {
              e.preventDefault();
              close();
            }
            return;
          }
          if (e.key === 'F1') {
            // Ctrl+F1 (Daily Rate) and Cmd+F1 are the shell's; plain F1 never opens the browser's own help.
            if (e.ctrlKey || e.metaKey) return;
            e.preventDefault();
            // U113: F1 does nothing on a read-only picker.
            if (!lookupF1Opens({ readOnly, altKey: e.altKey, shiftKey: e.shiftKey })) return;
            // A screen that takes F1 itself stops it: the Employee master's F1 creates an account
            // (MS_HELP.cs:2240-2253, MS_EMP.cs:1659-1665). Otherwise F1 opens MS_HELP (U125).
            setTimeout(() => {
              if (!e.isPropagationStopped()) void openHelp();
            }, 0);
            return;
          } // desktop F1-LOV: open the help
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
              // skip a key aimed into an open lookup) and Enter goes on to the form (B127: or the box moves on).
              boxRef.current?.removeAttribute('data-lookup-open');
              clearTimeout(tmr.current);
              if (open) close();
              moveOnUnlessTaken(e.nativeEvent);
              return;
            }
            if (action === 'open-help') {
              e.preventDefault();
              void openHelp();
              return;
            }
            if (
              action === 'resolve-typed' &&
              resolvesTypedCode({
                open,
                resolveTypedCode,
                // A lookup that failed is asked again (T1), so the box does not walk on with a code nobody looked up.
                awaitingList: awaitingList.current || lookupFailed.current,
              })
            ) {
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
            const chosen = explicit.current || hi > 0;
            if (!chosen && askWhichRow(rows, String(value ?? ''))) return;
            // B140: the code that was typed, when the operator has not moved off the list's first row.
            const row = rowForEnter({
              rows,
              highlighted: hi,
              explicit: explicit.current,
              typed: String(value ?? ''),
            });
            // P1-07: neither the typed code nor a chosen row: the help, never the first row that contains the text.
            if (row) pick(row);
            else void openHelp();
          }
        }}
        style={{ width: '100%' }}
      />
      {open && rows.length > 0 && (
        <div
          style={{
            position: fixedAt ? 'fixed' : 'absolute',
            zIndex: 50,
            // U28: the desktop help is a wide dialog (MS_HELP's width is the sum of the call's ColWidth,
            // MS_HELP.cs:1262-1289); a list as narrow as a 66 px code box wrapped every name word by word.
            ...(fixedAt
              ? alignRight
                ? { right: fixedAt.right }
                : { left: fixedAt.left }
              : alignRight
                ? { right: 0 }
                : { left: 0 }),
            minWidth: `max(${fixedAt ? `${fixedAt.width}px` : '100%'}, ${LIST_MIN_WIDTH}px)`,
            width: 'max-content',
            maxWidth: 'min(720px, 92vw)',
            top: fixedAt ? fixedAt.top : '100%',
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
      {lookupError && (
        <div
          role="alert"
          className="msg err"
          data-testid="lookup-help-error"
          style={{
            position: 'absolute',
            zIndex: 50,
            top: '100%',
            left: 0,
            whiteSpace: 'nowrap',
            margin: 0,
            padding: '4px 8px',
          }}
        >
          {lookupError}
        </div>
      )}
      {help && (
        // The help is modal (HelpDialog keeps the cursor and the keys); a click in it never reaches a <label> around
        // the box, which would hand the click to the box.
        <div onClick={(e) => e.preventDefault()}>
          <HelpDialog
            label={`${ariaLabel || help.title} help`}
            testId="lookup-help"
            columns={help.columns}
            rows={help.rows}
            rowKey={(row) => String(row.code)}
            onPick={pickFromHelp}
            onClose={() => endHelp(true)}
            onF1={
              newAccountGroup === undefined
                ? undefined
                : () => {
                    endHelp(false);
                    setCreating(true);
                  }
            }
          />
        </div>
      )}
      {creating && (
        <div onClick={(e) => e.preventDefault()}>
          <NewAccountDialog
            group={newAccountGroup}
            onCreated={(account) => void takeNewAccount(account)}
            onClose={() => {
              setCreating(false);
              giveCursorBack();
            }}
          />
        </div>
      )}
    </div>
  );
}, sameBox);

/** The same box as drawn before: every value is equal, the style by its entries. */
export function sameBox(a: LookupPickerProps, b: LookupPickerProps): boolean {
  const equal = (x: object, y: object): boolean => {
    const keys = Object.keys(x);
    return (
      keys.length === Object.keys(y).length &&
      keys.every((key) => Object.is(x[key as keyof typeof x], y[key as keyof typeof y]))
    );
  };
  const { style: styleA = {}, ...restA } = a;
  const { style: styleB = {}, ...restB } = b;
  return equal(restA, restB) && equal(styleA, styleB);
}

/**
 * Z8: a voucher of 60 lines has 120 of these boxes and more, and a key in one cell drew them all again. The screens hand
 * over new functions at every key, so the box is given lasting ones that call the newest, and is drawn again only when a
 * value of its own changed.
 */
export function LookupPicker(props: LookupPickerProps) {
  const newest = useRef(props);
  useInsertionEffect(() => {
    newest.current = props;
  });
  const [lasting] = useState(() => ({
    onChange: (code: string) => newest.current.onChange(code),
    onPick: (row: LookupRow) => newest.current.onPick?.(row),
    onHelpPick: (row: LookupRow) => newest.current.onHelpPick?.(row),
  }));
  return (
    <LookupBox
      {...props}
      onChange={lasting.onChange}
      onPick={props.onPick && lasting.onPick}
      onHelpPick={props.onHelpPick && lasting.onHelpPick}
    />
  );
}

type CodeBoxProps = Omit<LookupPickerProps, 'entity' | 'required'>;

/**
 * B127: the voucher party box. Its desktop handler looks the typed code up and opens the party help for a code that is
 * not found, blank included, so a blank Enter opens the help: Purchase tAcCode_KeyDown (TR_PURC.cs:14619-14657), Sales
 * (TR_SALE.cs:17695-17732), Sales Order (TR_SALE_ORD.cs:10447-10482) and Cash/Bank AcCode (TR_CASH.cs:2216-2249).
 */
export function PartyPicker(props: CodeBoxProps) {
  return <LookupPicker {...props} entity="accounts" required />;
}

/** B127: the voucher grid's ItCode; a blank code opens the item help (TEXT_ENTRY_KeyDown col 2, TR_PURC.cs:10457-10473). */
export function ItemPicker(props: CodeBoxProps) {
  return <LookupPicker {...props} entity="items" required />;
}
