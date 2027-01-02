'use client';
import { useRef, useState } from 'react';
import { settlementAmountEnter } from '../lib/saleSettlementEnter';
import { LookupPicker } from './LookupPicker';

/**
 * U210: a Sales settlement amount (Card, Cheque) with its account beside it, as the desktop totals grid rows 6 and 7
 * (TR_SALE.cs:18618-18650). Enter on a non-zero amount moves to the account and opens its help, which lists the row's account groups
 * (`GET /sales/settlement-accounts?form=sale`); a pick fills the code and shows the name. The save refuses a non-zero amount
 * with no account (:15034-15042). G506 (lib/saleSettlementEnter.ts): an account already there is kept, Enter on it finds
 * it and moves on; the help opens only for an empty account; once an account was taken, the next Enter on the amount goes
 * on to the next row, as the desktop's RowChang does.
 */
export function SaleSettlementAmount({
  label,
  kind,
  amount,
  onAmount,
  account,
  onAccount,
  accountLabel,
  locked = false,
  onSettled,
}: {
  label: string;
  /** 'scheme': row 11, AC_GR 04 (:18857-18871). */
  kind: 'card' | 'cheque' | 'scheme';
  amount: string;
  onAmount: (value: string) => void;
  account: string;
  onAccount: (code: string) => void;
  accountLabel: string;
  /** G205: ESTMATE_BANK_LOCK on a book that is not a tax invoice makes the amount read-only (TR_SALE.cs:18187-18194). */
  locked?: boolean;
  /** An account picked: the form moves the cursor on itself (the totals walk). */
  onSettled?: () => void;
}) {
  const [name, setName] = useState('');
  const [helpSignal, setHelpSignal] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  /** The desktop's RowChang (TR_SALE.cs:18415, :18423): an account was taken; the next Enter on the amount uses it up. */
  const taken = useRef(false);
  return (
    <>
      <div className="field">
        <label>{label}</label>
        <input
          aria-label={label}
          value={amount}
          maxLength={12} // :17952
          readOnly={locked}
          aria-readonly={locked || undefined}
          onChange={(e) => onAmount(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            const to = settlementAmountEnter({ amount, taken: taken.current, account });
            if (to === 'next') {
              // The totals walk moves on; RowChang is used up (:18692, :18748).
              taken.current = false;
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            wrap.current?.querySelector('input')?.focus();
            // U247: the account help opens right after the amount (TR_SALE.cs:18618-18650), but only for an empty
            // account (:18741, :18390); one already there stays, and Enter on it finds it (:18384-18423).
            if (to === 'help') {
              taken.current = false; // a flag left by an earlier bill is not this account's
              setHelpSignal((n) => n + 1);
            }
          }}
        />
      </div>
      <div className="field" ref={wrap}>
        <label>{accountLabel}</label>
        <LookupPicker
          entity="accounts"
          searchPath={`/sales/settlement-accounts?form=sale&kind=${kind === 'cheque' ? 'bank' : kind}`}
          ariaLabel={accountLabel}
          value={account}
          onChange={(code) => {
            onAccount(code);
            if (!code) setName('');
          }}
          advanceOnPick={!onSettled}
          onPick={(row) => {
            setName(row.name);
            taken.current = true;
            // A code looked up as the box is left moves nothing: the operator is already elsewhere.
            const active = document.activeElement;
            if (!active || active === document.body || wrap.current?.contains(active))
              onSettled?.();
          }}
          // B228: a typed code is taken only when it is an account (TR_SALE.cs:18618-18650); Enter on any other text
          // opens the help, and the save refuses a code that is no account (:15034-15045).
          resolveTypedCode
          openHelpSignal={helpSignal}
          style={{ width: 72 }}
        />
        {name && account ? <small data-testid={`sales-${kind}-account-name`}>{name}</small> : null}
      </div>
    </>
  );
}
