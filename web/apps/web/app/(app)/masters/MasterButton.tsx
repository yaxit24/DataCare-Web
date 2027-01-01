'use client';
import type { ButtonHTMLAttributes, Ref } from 'react';
import { VOUCHER_ACTION_BAR, type VoucherAction } from '../../../lib/voucherMnemonics';

const LOOK: Record<VoucherAction, string> = {
  print: 'ghost',
  save: 'primary',
  cancel: 'ghost',
  delete: 'danger',
  exit: 'ghost',
};

/**
 * One of the five buttons of a small master whose button row stands inside the form (Group, Tax, Employee, Product,
 * AutoItem, Books, User Create): the caption with its access letter underlined (`&Print &Save &Cancel &Delete E&xit`, the forms' resx;
 * MS_AUTO_ITEM.cs:1160-1213) and the attribute the shell's Alt+letter handler presses it by (GlobalFormKeys, B441). The
 * masters with the bar at the foot have `MasterActionBar`.
 */
export function MasterButton({
  action,
  buttonRef,
  ...rest
}: {
  action: VoucherAction;
  buttonRef?: Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { caption, key } = VOUCHER_ACTION_BAR.find((button) => button.action === action)!;
  const at = caption.toLowerCase().indexOf(key.toLowerCase());
  return (
    <button
      ref={buttonRef}
      type="button"
      className={LOOK[action]}
      data-mnemonic={action}
      data-save-mnemonic={action === 'save' ? '' : undefined}
      {...rest}
    >
      {caption.slice(0, at)}
      <u>{caption.charAt(at)}</u>
      {caption.slice(at + 1)}
    </button>
  );
}
