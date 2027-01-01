'use client';
import { useState } from 'react';
import { ApiError, getDownload } from '../lib/api';
import { SavedOverForm } from './SavedOverForm';

/** BtnPrint_Click's refusal when the user has no print right (TR_CONTRA.cs:2995-3004, TR_CASH.cs). */
export const PRINT_DENIED = 'You Have No Print Rights.....';

/**
 * The print of a TR_CONTRA voucher the Print Menu asks for, a Contra and a Fine Jv alike (TR_CONTRA.cs:2995-3096; a save
 * opens the menu too, :2897-2903): the print needs the print right and its preview is shown over the form.
 * `base` is the voucher family's route (`/contra`, `/fine-jv`): its HTML print of one voucher of the book.
 */
export function useVoucherPrint(base: string, coBook: string) {
  const [doc, setDoc] = useState('');
  const [note, setNote] = useState('');
  const clear = () => {
    setDoc('');
    setNote('');
  };
  /** `copies`: the ticked MS_PRINT boxes, "O", "D" and "T"; none shows the report with its own caption. */
  async function print(vchNo: string, copies = '') {
    clear();
    try {
      const { blob } = await getDownload(
        `${base}/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html${copies ? `&copies=${copies}` : ''}`,
      );
      setDoc(await blob.text());
    } catch (e) {
      setNote(e instanceof ApiError && e.status === 403 ? PRINT_DENIED : 'print failed');
    }
  }
  const deny = () => {
    setDoc('');
    setNote(PRINT_DENIED);
  };
  return { doc, note, print, clear, deny };
}

/**
 * The refusal of a voucher print (`useVoucherPrint`) or its preview, which opens over the form as the desktop's report
 * window does; under the form it was out of sight (B446).
 */
export function VoucherPrintPanel({
  title,
  print: { doc, note, clear },
}: {
  title: string;
  print: { doc: string; note: string; clear: () => void };
}) {
  return (
    <>
      {note && <div className="msg err">{note}</div>}
      {doc && (
        <SavedOverForm testId="voucher-print" wide onClose={clear}>
          <iframe
            title={title}
            srcDoc={doc}
            style={{ width: '100%', height: 420, border: '1px solid #ccc' }}
          />
        </SavedOverForm>
      )}
    </>
  );
}
