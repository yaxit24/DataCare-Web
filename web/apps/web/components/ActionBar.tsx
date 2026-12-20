'use client';
import type { ReactNode, Ref } from 'react';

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
  onCancel?: () => void;
  onDelete?: () => void;
  deleteDisabled?: boolean;
  saveTestId?: string;
  deleteTestId?: string;
  cancelTestId?: string;
  onExit?: () => void;
  busy?: boolean;
  children?: ReactNode;
}

export function ActionBar(props: ActionBarProps) {
  const { busy } = props;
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
      {props.onCancel && (
        <button
          type="button"
          className="ghost"
          data-mnemonic="cancel"
          data-testid={props.cancelTestId}
          onClick={props.onCancel}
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
