'use client';
import type { ReactNode, Ref } from 'react';
import type { VoucherAction } from '../../../../lib/voucherMnemonics';
import { MasterActionBar } from '../MasterActionBar';

/**
 * PnlBotam of the Address form (MS_ADD_MAST.cs:2960-3018: Save, Cancel, Delete, Exit, Print in a right-to-left flow, so Print
 * Save Cancel Delete Exit from the left): the masters' shared bar (`../MasterActionBar.tsx`), fixed to the bottom of the work
 * area because the fields above are taller than 768 px (U111).
 */
export function AddressActionBar({
  busy,
  saveRef,
  run,
  onPanelDoubleClick,
  children,
}: {
  busy: boolean;
  saveRef: Ref<HTMLButtonElement>;
  /** What each button does on this screen. Exit stays enabled while a request runs, as it did. */
  run: Record<VoucherAction, () => void>;
  /** PnlBotam_DoubleClick (:4663-4666) shows Exel Import. */
  onPanelDoubleClick: () => void;
  children?: ReactNode;
}) {
  return (
    <MasterActionBar
      label="Address master actions"
      busy={busy}
      saveRef={saveRef}
      run={run}
      onPanelDoubleClick={onPanelDoubleClick}
    >
      {children}
    </MasterActionBar>
  );
}
