'use client';
import { type ReactNode, type Ref, useEffect, useId, useRef, useState } from 'react';
import { useBusinessScope } from './BusinessScope';
import { formatDesktopDate } from '@datacare/core';
import { DesktopDateInput } from './DesktopDateInput';
import { ActionBar } from './ActionBar';
import {
  HEADER_BOX_ATTRIBUTE,
  HEADER_BOX_ORDER,
  HEADER_NEXT_ATTRIBUTE,
  isEntryField,
  isHeaderBox,
  nextHeaderStep,
  screenTargets,
  type HeaderBox,
} from '../lib/voucherHeaderFlow';

/**
 * Shared voucher chrome (mirrors the desktop voucher form): a header strip with Vch No / Date
 * (+ time + weekday) / Ref No / Employe / Bank / Vch Desc, and an action bar (◀ ▶ Print[copies]
 * Save Cancel Delete Exit). Every action + field is optional; a control renders only when its
 * handler is supplied. If `onSave` is omitted the Save button is a native submit (drop inside a
 * <form>). Print supports desktop-style Original/Duplicate/Triplicate copy selection.
 * Enter in the header follows the desktop (B121): Date → Ref No → the screen, Employe → Bank → Vch Desc → Save. A screen
 * whose first box after the header is not its first text box names it with `data-header-next`.
 */
export interface VoucherChromeProps {
  title?: string;
  vchNo?: string | number | null;
  /** The screen has its own voucher number box, as the desktop's one tVchNo. */
  hideVchNo?: boolean;
  date?: string; // yyyy-mm-dd
  onDateChange?: (d: string) => void;
  /** The voucher date input, so a screen can move to it (the desktop focuses mVchDate after DISPLAY_DATA). */
  dateInputRef?: Ref<HTMLInputElement>;
  showTime?: boolean;
  /** The stored time of a reopened voucher (HH:mm:ss), shown instead of the clock. */
  storedTime?: string;
  /** The screen's own day and time boxes beside the date (components/VoucherDayTime), instead of the short weekday. */
  dayTime?: ReactNode;
  refNo?: string;
  /** The desktop box's MaxLength (tBillNo, TR_PURC.cs:4571). */
  refNoMaxLength?: number;
  onRefNoChange?: (r: string) => void;
  employee?: string;
  onEmployeeChange?: (v: string) => void;
  bank?: string;
  onBankChange?: (v: string) => void;
  vchDesc?: string;
  onVchDescChange?: (v: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onPrint?: () => void;
  printCopies?: string[]; // e.g. ['Original','Duplicate','Triplicate']
  onPrintCopy?: (copy: string) => void;
  onSave?: () => void;
  onCancel?: () => void;
  onDelete?: () => void;
  onExit?: () => void;
  saving?: boolean;
  saveLabel?: string;
  /** Disable the header boxes only (a read-only voucher); the action bar below stays live (Delete answers its refusal). */
  lockHeader?: boolean;
  saveDisabled?: boolean;
  extra?: ReactNode;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function weekdayOf(d?: string): string {
  if (!d) return '';
  const dt = new Date(d + 'T00:00:00');
  return Number.isNaN(dt.getTime()) ? '' : WEEKDAYS[dt.getDay()];
}

export function VoucherChrome(props: VoucherChromeProps) {
  const wd = weekdayOf(props.date);
  const { coYear } = useBusinessScope();
  const dateId = useId();
  const chrome = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState('');
  const [copy, setCopy] = useState((props.printCopies && props.printCopies[0]) || 'Original');
  useEffect(() => {
    if (!props.showTime) return;
    const tick = () =>
      setNow(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [props.showTime]);

  /** The header box an input is (lib/voucherHeaderFlow.ts): the date by its id, the others by their attribute. */
  const boxOf = (element: Element | null): HeaderBox | null => {
    if (!element) return null;
    if (element.id === dateId) return 'date';
    const box = element.getAttribute(HEADER_BOX_ATTRIBUTE);
    return isHeaderBox(box) ? box : null;
  };
  const inputOf = (box: HeaderBox): HTMLInputElement | null => {
    const root = chrome.current;
    if (!root) return null;
    const marked = root.querySelector<HTMLInputElement>(
      `.voucher-header input[${HEADER_BOX_ATTRIBUTE}="${box}"]`,
    );
    return box === 'date'
      ? ((document.getElementById(dateId) as HTMLInputElement | null) ?? marked)
      : marked;
  };
  const focusFirst = (candidates: readonly (HTMLInputElement | HTMLTextAreaElement)[]) => {
    for (const next of candidates) {
      next.focus();
      if (document.activeElement !== next) continue;
      next.select();
      return;
    }
  };
  /**
   * B121: Enter moves on as the desktop does (lib/voucherHeaderFlow.ts): Date → Ref No → the screen (TR_SALE.cs:17136-17160,
   * :19450-19457), Employe → Bank → Vch Desc → Save (TR_REP_REC.cs:5496-5543). The screen starts at the box it names
   * with data-header-next, else at its first text box after the shell. Never onto the action bar through the DOM order.
   */
  const advanceFrom = (from: Element | null) => {
    const root = chrome.current;
    const box = boxOf(from);
    if (!root || !box) return;
    const editable = new Set<HeaderBox>(
      HEADER_BOX_ORDER.filter((name) => {
        const input = inputOf(name);
        return input ? isEntryField(input) : false;
      }),
    );
    const step = nextHeaderStep(box, editable);
    if (step === 'save') {
      root
        .querySelector<HTMLButtonElement>(
          '.voucher-actions button[data-mnemonic="save"]:not(:disabled)',
        )
        ?.focus();
      return;
    }
    if (step !== 'screen') {
      const input = inputOf(step);
      if (input) focusFirst([input]);
      return;
    }
    const scope = root.closest('form') ?? root.closest('main') ?? document.body;
    const following = (element: Element) =>
      !root.contains(element) &&
      Boolean(root.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
    const boxesIn = (container: ParentNode) =>
      Array.from(
        container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
      );
    const declared = Array.from(scope.querySelectorAll<HTMLElement>(`[${HEADER_NEXT_ATTRIBUTE}]`))
      .filter(following)
      .flatMap((element) =>
        element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
          ? [element]
          : boxesIn(element),
      );
    focusFirst(screenTargets(boxesIn(scope).filter(following), declared));
  };

  const Header = props.lockHeader ? 'fieldset' : 'div';

  const fld = (label: ReactNode, node: ReactNode) => (
    <div className="field">
      <label>{label}</label>
      {node}
    </div>
  );

  return (
    <div className="voucher-chrome" ref={chrome}>
      {props.title && <h1 className="voucher-title">{props.title}</h1>}
      <Header
        className="row voucher-header"
        disabled={props.lockHeader ? true : undefined}
        style={props.lockHeader ? { border: 0, padding: 0, margin: 0, minWidth: 0 } : undefined}
        onKeyDown={(event) => {
          // The date box runs SetDate on Enter itself (it prevents the default) and then calls onAdvance.
          if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing)
            return;
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (!(event.target instanceof HTMLInputElement)) return;
          // Enter in the header never saves the voucher: it moves on, as {TAB} does on the desktop.
          event.preventDefault();
          advanceFrom(event.target);
        }}
      >
        {props.onPrev && (
          <button type="button" className="ghost" onClick={props.onPrev} title="Previous">
            ◀
          </button>
        )}
        {props.onNext && (
          <button type="button" className="ghost" onClick={props.onNext} title="Next">
            ▶
          </button>
        )}
        {!props.hideVchNo &&
          fld(
            'Vch No',
            <input
              data-vch-no
              data-header-box="vchNo"
              value={props.vchNo != null ? String(props.vchNo) : ''}
              readOnly
              placeholder="auto"
              style={{ width: 90, background: 'var(--muted-bg,#f3f4f6)' }}
            />,
          )}
        {fld(
          <>
            Date {props.dayTime}
            {!props.dayTime && wd && (
              <span className="muted">
                ({wd}
                {props.showTime && (props.storedTime || now) ? ' ' + (props.storedTime || now) : ''}
                )
              </span>
            )}
          </>,
          props.onDateChange ? (
            <DesktopDateInput
              id={dateId}
              label="Date"
              bare
              value={props.date ?? ''}
              coYear={coYear}
              inputRef={props.dateInputRef}
              onChange={props.onDateChange}
              onAdvance={() => advanceFrom(document.getElementById(dateId))}
            />
          ) : (
            <input
              ref={props.dateInputRef}
              aria-label="Date"
              data-header-box="date"
              value={props.date ? formatDesktopDate(props.date) : ''}
              readOnly
              style={{ width: '13ch', fontFamily: 'monospace' }}
            />
          ),
        )}
        {fld(
          'Ref No',
          <input
            data-header-box="refNo"
            value={props.refNo ?? ''}
            maxLength={props.refNoMaxLength}
            onChange={(e) => props.onRefNoChange?.(e.target.value)}
            readOnly={!props.onRefNoChange}
            placeholder="reference"
            style={{ width: 110 }}
          />,
        )}
        {props.onEmployeeChange &&
          fld(
            'Employe',
            <input
              data-header-box="employee"
              value={props.employee ?? ''}
              onChange={(e) => props.onEmployeeChange?.(e.target.value)}
              placeholder="emp code"
              style={{ width: 100 }}
            />,
          )}
        {props.onBankChange &&
          fld(
            'Bank',
            <input
              data-header-box="bank"
              value={props.bank ?? ''}
              onChange={(e) => props.onBankChange?.(e.target.value)}
              placeholder="deposit bank"
              style={{ width: 120 }}
            />,
          )}
        {props.onVchDescChange &&
          fld(
            'Vch Desc',
            <input
              data-header-box="vchDesc"
              value={props.vchDesc ?? ''}
              onChange={(e) => props.onVchDescChange?.(e.target.value)}
              placeholder="narration"
              style={{ width: 200 }}
            />,
          )}
        {props.extra}
      </Header>
      <ActionBar
        print={
          props.printCopies && props.onPrintCopy ? (
            <>
              <select
                value={copy}
                onChange={(e) => setCopy(e.target.value)}
                title="Print copy"
                style={{ width: 110 }}
              >
                {props.printCopies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ghost"
                data-mnemonic="print"
                onClick={() => props.onPrintCopy?.(copy)}
              >
                <u>P</u>rint
              </button>
            </>
          ) : undefined
        }
        onPrint={props.printCopies ? undefined : props.onPrint}
        onSave={props.onSave}
        saveLabel={props.saveLabel}
        saveDisabled={props.saveDisabled}
        saving={props.saving}
        onCancel={props.onCancel}
        onDelete={props.onDelete}
        onExit={props.onExit}
      />
    </div>
  );
}

export default VoucherChrome;
