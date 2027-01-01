'use client';
import type { MouseEvent, ReactNode, Ref } from 'react';
import { flushSync } from 'react-dom';
import { pickInitialFocus } from '../lib/initialFocus';

/**
 * The desktop's one action bar: Print, Save, Cancel, Delete, Exit with the access keys
 * `&Print &Save &Cancel &Delete E&xit` (TR_SALE.cs:4877-4936; the same captions on every voucher form). One bar at the
 * foot of the work area (U04, U102): a screen has exactly one Save, this bar's. `VoucherChrome` draws it for the
 * screens with the shared header; the screens with their own header use it directly.
 *
 * Alt+P/S/C/D/X press the `data-mnemonic` buttons (GlobalFormKeys). Every action renders only when its handler is
 * given. Without `onSave` the Save button is a native submit (put the bar inside the `<form>`). `lead` is the screen's
 * own controls that stay on the left of the bar (the voucher step buttons, "+ Add line"); `print` replaces the
 * single Print button where a screen prints more than one document.
 */
export interface ActionBarProps {
  lead?: ReactNode;
  print?: ReactNode;
  onPrint?: () => void;
  onSave?: () => void;
  saveLabel?: string;
  saveDisabled?: boolean;
  saveRef?: Ref<HTMLButtonElement>;
  saveId?: string;
  saving?: boolean;
  /** CLEAR_DATA; `false` when the screen refused to clear. */
  onCancel?: () => unknown;
  onDelete?: () => void;
  deleteDisabled?: boolean;
  saveTestId?: string;
  deleteTestId?: string;
  cancelTestId?: string;
  onExit?: () => void;
  busy?: boolean;
  children?: ReactNode;
}

/**
 * CLEAR_DATA ends with the cursor in the form's first box, Voucher No (`tVchNo.Focus()`, TR_SALE.cs:13989,
 * TR_SALE_RTN.cs:10007, TR_SALE_ORD.cs:8521, TR_WH_SALE.cs:12152, TR_TAG_OPBL.cs:10193), for Alt+C as for a click (B445).
 */
function cancelThenFirstBox(event: MouseEvent<HTMLButtonElement>, onCancel: () => unknown) {
  const screen = event.currentTarget.closest('.desk-form, main.content');
  // The cleared form is drawn first, since a box of the opened voucher may have been locked; and all of it within the
  // click, so the cursor is never taken from a box entered right after.
  let done: unknown;
  flushSync(() => {
    done = onCancel();
  });
  if (done === false || !screen?.isConnected) return;
  const first = pickInitialFocus((selector) => screen.querySelectorAll<HTMLInputElement>(selector));
  first?.focus();
  first?.select?.();
}

export function ActionBar(props: ActionBarProps) {
  const { busy, onCancel } = props;
  return (
    <div className="toolbar voucher-actions" role="toolbar" aria-label="Voucher actions">
      {props.lead}
      <span className="spacer" />
      {props.print}
      {!props.print && props.onPrint && (
        <button
          type="button"
          className="ghost"
          data-mnemonic="print"
          onClick={props.onPrint}
          disabled={busy}
        >
          <u>P</u>rint
        </button>
      )}
      <button
        type={props.onSave ? 'button' : 'submit'}
        className="primary"
        data-save-mnemonic
        data-mnemonic="save"
        id={props.saveId}
        data-testid={props.saveTestId}
        ref={props.saveRef}
        onClick={props.onSave}
        disabled={props.saving || props.saveDisabled}
      >
        {props.saving ? 'Saving…' : (props.saveLabel ?? 'Save')}
      </button>
      {onCancel && (
        <button
          type="button"
          className="ghost"
          data-mnemonic="cancel"
          data-testid={props.cancelTestId}
          onClick={(event) => cancelThenFirstBox(event, onCancel)}
          disabled={busy}
        >
          <u>C</u>ancel
        </button>
      )}
      {props.onDelete && (
        <button
          type="button"
          className="danger"
          data-mnemonic="delete"
          data-testid={props.deleteTestId}
          onClick={props.onDelete}
          disabled={busy || props.deleteDisabled}
        >
          <u>D</u>elete
        </button>
      )}
      {props.onExit && (
        <button type="button" className="ghost" data-mnemonic="exit" onClick={props.onExit}>
          E<u>x</u>it
        </button>
      )}
      {props.children}
    </div>
  );
}

export default ActionBar;
