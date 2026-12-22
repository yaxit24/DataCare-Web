'use client';
import { useState } from 'react';
import { ApiError, getDownload } from '../lib/api';

/** BtnPrint_Click's refusal when the user has no print right (TR_CONTRA.cs:2995-3004, TR_CASH.cs). */
export const PRINT_DENIED = 'You Have No Print Rights.....';

/**
 * The voucher print a TR_CONTRA save starts at once (TR_CONTRA.cs:2897-2903 clears the form and calls BtnPrint_Click after
 * every save, a Contra and a Fine Jv alike): the print needs the print right and its preview is shown in the page.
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

/** The refusal or the preview of a voucher print (`useVoucherPrint`), under the form. */
export function VoucherPrintPanel({
  title,
  print: { doc, note },
}: {
  title: string;
  print: { doc: string; note: string };
}) {
  return (
    <>
      {note && <div className="msg err">{note}</div>}
      {doc && (
        <div className="panel">
          <iframe
            title={title}
            srcDoc={doc}
            style={{ width: '100%', height: 420, border: '1px solid #ccc' }}
          />
        </div>
      )}
    </>
  );
}
