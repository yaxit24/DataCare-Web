'use client';
import type { Ref } from 'react';
import { VOUCHER_ACTION_BAR, type VoucherAction } from '../../../../lib/voucherMnemonics';

/**
 * PnlBotam, the bottom panel of the Address form (MS_ADD_MAST.cs:2960-3018: Save, Cancel, Delete, Exit, Print in a
 * right-to-left flow, so Print Save Cancel Delete Exit from the left). The buttons come from the shell's one list,
 * `VOUCHER_ACTION_BAR` (order, captions, accelerator letters `&Print &Save &Cancel &Delete E&xit`), in the shell's bar,
 * fixed to the bottom of the work area: the fields above are taller than 768 px and the buttons below them sat out of sight
 * in the page's scroll area (U111). The Alt mnemonics are the shell's key handler's (`data-mnemonic`, `data-save-mnemonic`).
 */
const LOOK: Record<VoucherAction, string> = {
  print: 'ghost',
  save: 'primary',
  cancel: 'ghost',
  delete: 'danger',
  exit: 'ghost',
};

export function AddressActionBar({
  busy,
  saveRef,
  run,
}: {
  busy: boolean;
  saveRef: Ref<HTMLButtonElement>;
  /** What each button does on this screen. Exit stays enabled while a request runs, as it did. */
  run: Record<VoucherAction, () => void>;
}) {
  return (
    <div className="voucher-chrome" style={{ gridArea: 'buttons' }}>
      <div className="toolbar voucher-actions" role="toolbar" aria-label="Address master actions">
        {VOUCHER_ACTION_BAR.map(({ action, caption, key }) => {
          const at = caption.toLowerCase().indexOf(key.toLowerCase());
          return (
            <button
              key={action}
              ref={action === 'save' ? saveRef : undefined}
              type="button"
              className={LOOK[action]}
              data-mnemonic={action}
              data-save-mnemonic={action === 'save' ? '' : undefined}
              disabled={action !== 'exit' && busy}
              onClick={run[action]}
            >
              {caption.slice(0, at)}
              <u>{caption.charAt(at)}</u>
              {caption.slice(at + 1)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
