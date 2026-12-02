'use client';
import Link from 'next/link';
import { openDocument } from '../lib/openDocument';
import { PRINT_COPIES, type CashBankPrint, type PrintCopy } from '../lib/cashBankPrint';

/** The print dialog's copy label: Plain, CUSTOMER COPY or ACCOUNT COPY (TR_CASH.cs:3283-3300). */
export function PrintCopySelect({
  value,
  onChange,
}: {
  value: PrintCopy;
  onChange: (copy: PrintCopy) => void;
}) {
  return (
    <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      Print copy
      <select
        aria-label="Print copy"
        value={value}
        onChange={(e) => onChange(e.target.value as (typeof PRINT_COPIES)[number])}
      >
        <option value="">Plain</option>
        <option value="CUSTOMER COPY">Customer copy</option>
        <option value="ACCOUNT COPY">Account copy</option>
      </select>
    </label>
  );
}

/** The voucher print link and, for a bank payment, its cheques (ChqPrint<book>, TR_CASH.cs:3641-3697). */
export function PrintButtons({
  book,
  vch,
  voucherLabel,
  cheques,
  print,
}: {
  book: string;
  vch: string;
  voucherLabel: string;
  cheques: boolean;
  print: CashBankPrint;
}) {
  return (
    <>
      <button
        type="button"
        className="ghost"
        onClick={() => openDocument(print.voucherHref(book, vch))}
      >
        {voucherLabel}
      </button>
      {cheques && (
        <button
          type="button"
          className="ghost"
          onClick={() => openDocument(print.chequesHref(book, vch))}
        >
          Print Cheques
        </button>
      )}
    </>
  );
}

/** What follows a save: the confirmation with its print links, and the voucher print TR_CASH starts at once (G101). */
export function CashBankSaved({
  res,
  title,
  cheques,
  chequeLink,
  print,
}: {
  res: { vchNo: number; total?: number; coBook: string } | null;
  title: string;
  cheques: boolean;
  /** The Cheque Print page for the cheque just saved, when the screen is in the cheque mode. */
  chequeLink?: string;
  print: CashBankPrint;
}) {
  return (
    <>
      {res && (
        <div className="panel">
          <div className="msg ok">
            Saved — Voucher #{res.vchNo}
            {res.total != null ? ` · total ₹${Number(res.total).toLocaleString('en-IN')}` : ''}
          </div>
          <div className="toolbar" style={{ marginTop: 6 }}>
            <PrintButtons
              book={res.coBook}
              vch={String(res.vchNo)}
              voucherLabel={`View ${title} Voucher`}
              cheques={cheques}
              print={print}
            />
            {chequeLink && (
              <Link className="ghost" href={chequeLink}>
                Cheque Print
              </Link>
            )}
          </div>
        </div>
      )}
      {print.printNote && <div className="msg err">{print.printNote}</div>}
      {print.printDoc && (
        <div className="panel">
          <iframe
            title={`${title} voucher print`}
            srcDoc={print.printDoc}
            style={{ width: '100%', height: 360, border: '1px solid #ccc' }}
          />
        </div>
      )}
    </>
  );
}
