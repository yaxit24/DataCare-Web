import { useState } from 'react';
import { ApiError, getDownload } from './api';
import { fetchCanPrint } from './formRights';
import { openDocument } from './openDocument';

/**
 * The Cash/Bank voucher print: the Print Menu with a copy per ticked box, each with its caption (MS_PRINT,
 * TR_CASH.cs:3262, :3330-3348), the voucher's cheques (ChqPrint<book>, :3641-3697) and the in-page print TR_CASH starts straight after every save
 * (BtnPrint_Click, TR_CASH.cs:3098-3104; G101).
 */
export function useCashBankPrint(kind: 'receipt' | 'payment') {
  /** The voucher the Print Menu is open for. */
  const [menu, setMenu] = useState<{ book: string; vch: string } | null>(null);
  const [printDoc, setPrintDoc] = useState('');
  const [printNote, setPrintNote] = useState('');
  /** `copies`: the ticked boxes, "O", "D" and "T"; none shows the report with its own caption. */
  const voucherHref = (book: string, vch: string, copies = '') =>
    `/api/finance/${kind}-voucher?coBook=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vch)}&format=html${
      copies ? `&copies=${copies}` : ''
    }`;
  const chequesHref = (book: string, vch: string) =>
    `/api/finance/cheque-print?coBook=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vch)}`;

  /** BtnPrint_Click after a save (TR_CASH.cs:3103, :3251-3256): needs the print right ("You Have No Print Rights....."). */
  async function printVoucher(book: string, vch: string) {
    setPrintDoc('');
    setPrintNote('');
    try {
      const { blob } = await getDownload(voucherHref(book, vch).replace(/^\/api/, ''));
      setPrintDoc(await blob.text());
    } catch (e) {
      setPrintNote(
        e instanceof ApiError && e.status === 403
          ? 'You Have No Print Rights.....'
          : 'print failed',
      );
    }
  }
  /** BtnPrint_Click: the print right first, then MS_PRINT (TR_CASH.cs:3251-3266). */
  async function openMenu(book: string, vch: string) {
    setPrintNote('');
    const form = kind === 'receipt' ? 'Cash / Bank/Receipt' : 'Cash / Bank/Payment';
    if (await fetchCanPrint(form)) setMenu({ book, vch });
    else setPrintNote('You Have No Print Rights.....');
  }
  const printCopies = (copies = '') => {
    if (menu) openDocument(voucherHref(menu.book, menu.vch, copies));
  };
  const clearPrint = () => {
    setPrintDoc('');
    setPrintNote('');
  };
  return {
    menu,
    openMenu,
    closeMenu: () => setMenu(null),
    printCopies,
    printDoc,
    printNote,
    voucherHref,
    chequesHref,
    printVoucher,
    clearPrint,
  };
}

export type CashBankPrint = ReturnType<typeof useCashBankPrint>;
