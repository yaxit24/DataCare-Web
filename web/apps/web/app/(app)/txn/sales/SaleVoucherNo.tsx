'use client';
import { useState, type KeyboardEvent, type RefObject } from 'react';
import { ApiError, get } from '../../../../lib/api';
import type { HelpColumn, HelpName } from '../../../../lib/msHelp';
import { HelpDialog } from '../../../../components/HelpDialog';
import {
  VoucherNumberNote,
  type useVoucherNumberKeys,
} from '../../../../components/VoucherNumberKeys';

type Bill = Record<string, string>;
const column = (key: string, name: HelpName, width: number): HelpColumn => ({ key, name, width });
/** SAL-408 (TR_SALE.cs:16534-16556), and the Ctrl+V list of differing names (SAL-413, :16874-16893). */
const BILLS = [
  ...[column('vchNo', 'VchNoL', 80), column('vchDate', 'VchDateL', 105)],
  ...[column('refNo', 'RefNoL', 100), column('partyName', 'PartyNameL', 275)],
  ...[column('vchDesc', 'VchDescL', 200), column('refBy', 'RefByL', 200)],
  ...[column('user', 'UserL', 100), column('billAmt', 'BillAmtR', 110)],
];
const DIFFERING = [
  ...[column('vchNo', 'VchNoL', 100), column('vchDate', 'VchDateL', 120)],
  ...[column('masterAc', 'MasterAcL', 100), column('masterName', 'AcMastNameL', 300)],
  ...[column('partyName', 'PartyNameL', 300), column('billAmt', 'BillAmtR', 150)],
];

/**
 * The Sales Voucher No box: read-only until a double click, again after every clear and open (SAL-404, :4814, :14678,
 * :16834), its keys as before (components/VoucherNumberKeys), F1 the list of every bill of the book and year (SAL-409,
 * :16525-16559) and Ctrl+V the bills whose party name is not the master's (SAL-413, :16870-16898).
 */
export function SaleVoucherNo({
  value,
  onType,
  open,
  keys,
  inputRef,
  coBook,
  nextNo,
  onError,
}: {
  value: string;
  onType: (value: string) => void;
  open: (vchNo: string) => Promise<boolean>;
  keys: ReturnType<typeof useVoucherNumberKeys>;
  inputRef: RefObject<HTMLInputElement | null>;
  coBook: string;
  nextNo: string;
  onError: (message: string) => void;
}) {
  const [unlocked, setUnlocked] = useState(false);
  const [help, setHelp] = useState<{ differs: boolean; bills: Bill[] } | null>(null);
  const list = async (differs: boolean) => {
    try {
      const query = new URLSearchParams({ coBook, ...(differs ? { differs: 'Y' } : {}) });
      setHelp({ differs, bills: await get<Bill[]>(`/sales/bills?${query}`) });
    } catch (e) {
      onError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    }
  };
  const close = () => {
    setHelp(null);
    inputRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const chord = event.altKey || event.metaKey || event.shiftKey;
    const names = event.ctrlKey && event.key.toLowerCase() === 'v';
    if (chord || (!names && (event.key !== 'F1' || event.ctrlKey))) {
      if (event.key === 'Enter') setUnlocked(false); // DISPLAY_DATA locks it again (:14678)
      return keys.onKeyDown(event);
    }
    event.preventDefault();
    event.stopPropagation();
    void list(names);
  };
  return (
    <>
      <div className="field">
        <label>Vch No</label>
        <input
          ref={inputRef}
          aria-label="Voucher No"
          // The cursor opens here although the box is locked (CurActCtrl = tVchNo, TR_SALE.cs:13989).
          data-initial-focus
          value={value}
          readOnly={!unlocked}
          onDoubleClick={() => setUnlocked(true)}
          onBlur={() => setUnlocked(false)}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={nextNo || '00001'}
        />
      </div>
      <VoucherNumberNote note={keys.note} />
      {help && (
        <HelpDialog
          label={help.differs ? 'Bills with another party name' : 'Sales bills'}
          testId="sales-bills"
          startAtLast
          columns={help.differs ? DIFFERING : BILLS}
          rows={help.bills}
          rowKey={(bill) => bill.vchNo ?? ''}
          onClose={close}
          onPick={(bill) => {
            setHelp(null);
            void open(bill.vchNo ?? '').then((opened) => {
              if (opened) keys.dateRef.current?.focus();
            });
          }}
        />
      )}
    </>
  );
}
