'use client';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { adjustAllWestage, money, type VoucherState } from '../lib/wholesaleVoucher';

/** The header West % box of the Wh Sales form (nWestPrc). */
export function WholesaleWestField({
  id,
  inputRef,
  value,
  editing,
  latest,
  setVoucher,
  onDone,
}: {
  id: string;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  /** A saved voucher is open. */
  editing: boolean;
  latest: RefObject<VoucherState>;
  setVoucher: Dispatch<SetStateAction<VoucherState>>;
  /** Enter moves on to the bill number. */
  onDone: () => void;
}) {
  const setWest = (westPct: string) =>
    setVoucher((v) => ({ ...v, header: { ...v.header, westPct } }));
  return (
    <>
      <label htmlFor={id}>West %</label>
      <input
        id={id}
        ref={inputRef}
        inputMode="decimal"
        maxLength={6}
        value={value}
        onChange={(event) => setWest(event.target.value)}
        onKeyDown={(event) => {
          // F1 on an opened voucher: "Update All Item Westage Adjust" (TR_WH_SALE.cs:17275-17334).
          if (event.key === 'F1') {
            event.preventDefault();
            if (!editing) return;
            const box = event.currentTarget.value;
            if (!window.confirm('Are You Sure To Update All Item Westage Adjust As Per West % ?'))
              return;
            const { lines, refused } = adjustAllWestage(latest.current.issued, box);
            for (let i = 0; i < refused; i++)
              window.alert('You Cant Adjust Negative West % Please Change West %...');
            setVoucher((v) => ({ ...v, issued: lines }));
            return;
          }
          // nWestPrc_KeyDown (TR_WH_SALE.cs:17335-17355): Enter formats the box "0.00", copies it into
          // the issue grid's last row and moves to Ref No — in add mode only; an opened voucher just moves.
          if (event.key !== 'Enter') return;
          event.preventDefault();
          const formatted = money(Number(event.currentTarget.value) || 0);
          setWest(formatted);
          if (!editing)
            setVoucher((v) => {
              const lines = v.issued.slice();
              lines[lines.length - 1] = { ...lines[lines.length - 1]!, westPct: formatted };
              return { ...v, issued: lines };
            });
          onDone();
        }}
        style={{ width: 64, textAlign: 'right' }}
      />
    </>
  );
}
