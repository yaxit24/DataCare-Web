'use client';
import type { MouseEvent, ReactNode, Ref } from 'react';
import { VOUCHER_ACTION_BAR, type VoucherAction } from '../../../lib/voucherMnemonics';

/**
 * PnlBotam, the bottom panel of a master form (Address MS_ADD_MAST.cs:2960-3018, Party MS_ACCT.cs:5175-5185 and :5551, Item
 * MS_ITEM.cs:2268-2273): Print, Save, Cancel, Delete and Exit in a right-to-left flow, so Print Save Cancel Delete Exit from
 * the left. The buttons come from the shell's one list, `VOUCHER_ACTION_BAR` (order, captions, accelerator letters
 * `&Print &Save &Cancel &Delete E&xit`), in the shell's bar, fixed to the bottom of the work area: the fields above are taller
 * than 768 px and the buttons below them sat out of sight in the page's scroll area (U111, U131, U205, U208). The Alt
 * mnemonics are the shell's key handler's (`data-mnemonic`, `data-save-mnemonic`).
 */
const LOOK: Record<VoucherAction, string> = {
  print: 'ghost',
  save: 'primary',
  cancel: 'ghost',
  delete: 'danger',
  exit: 'ghost',
};

export function MasterActionBar({
  label,
  busy,
  saveRef,
  run,
  testId,
  onPanelDoubleClick,
  children,
}: {
  /** The toolbar's accessible name, for example "Party master actions". */
  label: string;
  busy: boolean;
  saveRef: Ref<HTMLButtonElement>;
  /** What each button does on this screen. Exit stays enabled while a request runs, as it did. */
  run: Record<VoucherAction, () => void>;
  testId?: string;
  /** A double click on the panel itself, not on one of its buttons (the Item master's PnlBotam_DoubleClick). */
  onPanelDoubleClick?: () => void;
  /** A button the panel shows on demand (Exel Import), at its left end: the flow is right to left. */
  children?: ReactNode;
}) {
  return (
    <div className="voucher-chrome" style={{ gridArea: 'buttons' }}>
      <div
        className="toolbar voucher-actions"
        role="toolbar"
        aria-label={label}
        data-testid={testId}
        onDoubleClick={
          onPanelDoubleClick
            ? (event: MouseEvent<HTMLDivElement>) => {
                if (event.target === event.currentTarget) onPanelDoubleClick();
              }
            : undefined
        }
      >
        {children}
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
