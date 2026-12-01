'use client';
import { type ReactNode, type Ref, useEffect, useId, useRef, useState } from 'react';
import { useBusinessScope } from './BusinessScope';
import { formatDesktopDate } from '@datacare/core';
import { DesktopDateInput } from './DesktopDateInput';
import { headerEnterTargets } from '../lib/voucherHeaderFlow';

/**
 * Shared voucher chrome (mirrors the desktop voucher form): a header strip with Vch No / Date
 * (+ time + weekday) / Ref No / Employe / Bank / Vch Desc, and an action bar (◀ ▶ Print[copies]
 * Save Cancel Delete Exit). Every action + field is optional; a control renders only when its
 * handler is supplied. If `onSave` is omitted the Save button is a native submit (drop inside a
 * <form>). Print supports desktop-style Original/Duplicate/Triplicate copy selection.
 * Enter in the header moves from box to box and then into the screen (B121), never onto the action bar.
 */
export interface VoucherChromeProps {
  title?: string;
  vchNo?: string | number | null;
  date?: string; // yyyy-mm-dd
  onDateChange?: (d: string) => void;
  /** The voucher date input, so a screen can move to it (the desktop focuses mVchDate after DISPLAY_DATA). */
  dateInputRef?: Ref<HTMLInputElement>;
  showTime?: boolean;
  refNo?: string;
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

  /**
   * B121: Enter moves on as the desktop's SendKeys "{TAB}" does (TR_SALE.cs:17136-17160, :19450-19457): to the next
   * header box, and from the last one into the screen, never onto the action bar (lib/voucherHeaderFlow.ts).
   */
  const advanceFrom = (from: HTMLElement | null) => {
    const root = chrome.current;
    if (!root || !(from instanceof HTMLInputElement)) return;
    const header = Array.from(root.querySelectorAll<HTMLInputElement>('.voucher-header input'));
    const scope = root.closest('form') ?? root.closest('main') ?? document.body;
    const after = Array.from(
      scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
    ).filter(
      (element) =>
        !root.contains(element) &&
        Boolean(root.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
    );
    for (const next of headerEnterTargets<HTMLInputElement | HTMLTextAreaElement>(
      header,
      after,
      from,
    )) {
      next.focus();
      if (document.activeElement !== next) continue;
      next.select();
      return;
    }
  };

  const fld = (label: ReactNode, node: ReactNode) => (
    <div className="field">
      <label>{label}</label>
      {node}
    </div>
  );

  return (
    <div className="voucher-chrome" ref={chrome}>
      {props.title && <h1 className="voucher-title">{props.title}</h1>}
      <div
        className="row voucher-header"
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
        {fld(
          'Vch No',
          <input
            data-vch-no
            value={props.vchNo != null ? String(props.vchNo) : ''}
            readOnly
            placeholder="auto"
            style={{ width: 90, background: 'var(--muted-bg,#f3f4f6)' }}
          />,
        )}
        {fld(
          <>
            Date{' '}
            {wd && (
              <span className="muted">
                ({wd}
                {props.showTime && now ? ' ' + now : ''})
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
              value={props.date ? formatDesktopDate(props.date) : ''}
              readOnly
              style={{ width: '13ch', fontFamily: 'monospace' }}
            />
          ),
        )}
        {fld(
          'Ref No',
          <input
            value={props.refNo ?? ''}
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
              value={props.vchDesc ?? ''}
              onChange={(e) => props.onVchDescChange?.(e.target.value)}
              placeholder="narration"
              style={{ width: 200 }}
            />,
          )}
        {props.extra}
      </div>
      <div className="toolbar voucher-actions" role="toolbar" aria-label="Voucher actions">
        <span className="spacer" />
        {props.printCopies && props.onPrintCopy && (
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
        )}
        {!props.printCopies && props.onPrint && (
          <button type="button" className="ghost" data-mnemonic="print" onClick={props.onPrint}>
            <u>P</u>rint
          </button>
        )}
        <button
          type={props.onSave ? 'button' : 'submit'}
          className="primary"
          data-save-mnemonic
          data-mnemonic="save"
          onClick={props.onSave}
          disabled={props.saving}
        >
          {props.saving ? 'Saving…' : (props.saveLabel ?? 'Save')}
        </button>
        {props.onCancel && (
          <button type="button" className="ghost" data-mnemonic="cancel" onClick={props.onCancel}>
            <u>C</u>ancel
          </button>
        )}
        {props.onDelete && (
          <button type="button" className="danger" data-mnemonic="delete" onClick={props.onDelete}>
            <u>D</u>elete
          </button>
        )}
        {props.onExit && (
          <button type="button" className="ghost" data-mnemonic="exit" onClick={props.onExit}>
            E<u>x</u>it
          </button>
        )}
      </div>
    </div>
  );
}

export default VoucherChrome;
