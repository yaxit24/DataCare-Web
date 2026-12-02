import { useState } from 'react';
import { ApiError, getDownload } from './api';

/** The copy label of a voucher print (TR_CASH.cs:3283-3300: MsPrintDup CUSTOMER COPY, MsPrintOg ACCOUNT COPY). */
export const PRINT_COPIES = ['', 'CUSTOMER COPY', 'ACCOUNT COPY'] as const;
export type PrintCopy = (typeof PRINT_COPIES)[number];

/**
 * The Cash/Bank voucher print: the links with the copy label the operator chose, the voucher's cheques
 * (ChqPrint<book>, TR_CASH.cs:3641-3697) and the in-page print TR_CASH starts straight after every save
 * (BtnPrint_Click, TR_CASH.cs:3098-3104; G101).
 */
export function useCashBankPrint(kind: 'receipt' | 'payment') {
  const [printCopy, setPrintCopy] = useState<PrintCopy>('');
  const [printDoc, setPrintDoc] = useState('');
  const [printNote, setPrintNote] = useState('');
  const voucherHref = (book: string, vch: string) =>
    `/api/finance/${kind}-voucher?coBook=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vch)}&format=html${
      printCopy ? `&copy=${encodeURIComponent(printCopy)}` : ''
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
  const clearPrint = () => {
    setPrintDoc('');
    setPrintNote('');
  };
  return {
    printCopy,
    setPrintCopy,
    printDoc,
    printNote,
    voucherHref,
    chequesHref,
    printVoucher,
    clearPrint,
  };
}

export type CashBankPrint = ReturnType<typeof useCashBankPrint>;
