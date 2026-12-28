'use client';
import { openDocument } from '../lib/openDocument';
import type { CashBankPrint } from '../lib/cashBankPrint';
import { SavedOverForm } from './SavedOverForm';

/** The voucher print link and, for a bank payment, its cheques (ChqPrint<book>, TR_CASH.cs:3641-3697). */
export function PrintButtons({
  book,
  vch,
  voucherLabel,
  menu = false,
  cheques,
  print,
}: {
  book: string;
  vch: string;
  voucherLabel: string;
  /** The form's Print button: MS_PRINT with its copies. Without it the button shows the report at once. */
  menu?: boolean;
  cheques: boolean;
  print: CashBankPrint;
}) {
  return (
    <>
      <button
        type="button"
        className="ghost"
        data-mnemonic={menu ? 'print' : undefined} // &Print (TR_CASH.cs:1393)
        onClick={() =>
          menu ? void print.openMenu(book, vch) : openDocument(print.voucherHref(book, vch))
        }
      >
        {voucherLabel}
      </button>
      {cheques && (
        <button
          type="button"
          className="ghost"
          accessKey="h" // C&hq Print (TR_CASH.cs:1476)
          onClick={() => openDocument(print.chequesHref(book, vch))}
        >
          Print Cheques
        </button>
      )}
    </>
  );
}

/** What follows a save: the confirmation with its print links. */
export function CashBankSaved({
  res,
  title,
  cheques,
  print,
  onClose,
}: {
  res: {
    vchNo: number;
    total?: number;
    coBook: string;
    notice?: string;
    /** An opened voucher was saved with nothing in its grid and is deleted: there is nothing to print. */
    emptied?: boolean;
  } | null;
  title: string;
  cheques: boolean;
  print: CashBankPrint;
  onClose: () => void;
}) {
  return (
    <>
      {res?.emptied && (
        <SavedOverForm testId="cash-saved" onClose={onClose}>
          <div className="msg ok">Voucher #{res.vchNo} was saved without rows and is deleted</div>
        </SavedOverForm>
      )}
      {res && !res.emptied && (
        <SavedOverForm testId="cash-saved" onClose={onClose}>
          <div className="msg ok">
            Saved — Voucher #{res.vchNo}
            {res.total != null ? ` · total ₹${Number(res.total).toLocaleString('en-IN')}` : ''}
          </div>
          {res.notice && <div className="msg">{res.notice}</div>}
          <div className="toolbar" style={{ marginTop: 6 }}>
            <PrintButtons
              book={res.coBook}
              vch={String(res.vchNo)}
              voucherLabel={`View ${title} Voucher`}
              cheques={cheques}
              print={print}
            />
          </div>
        </SavedOverForm>
      )}
      {print.printNote && <div className="msg err">{print.printNote}</div>}
    </>
  );
}
