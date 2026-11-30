import { SAVE_MNEMONIC_ATTRIBUTE, type ButtonLike, type KeyLike } from './saveMnemonic';

/**
 * The desktop voucher action bar: Print, Save, Cancel, Delete, Exit with the Alt mnemonics
 * `&Print &Save &Cancel &Delete E&xit` (TR_SALE.cs:4877-4936; the same captions on every voucher form).
 *
 * A button opts in with `data-mnemonic="print|save|cancel|delete|exit"`; the shell's key handler presses the
 * first such button that is enabled and on screen. Save keeps answering to the older `data-save-mnemonic`
 * attribute (G171, G200). The physical key (`code`) is matched, because Option+S on a Mac types another character.
 */
export type VoucherAction = 'print' | 'save' | 'cancel' | 'delete' | 'exit';

export const MNEMONIC_ATTRIBUTE = 'data-mnemonic';

/** Bar order and captions, with the accelerator letter underlined by the bar. */
export const VOUCHER_ACTION_BAR: readonly {
  action: VoucherAction;
  caption: string;
  key: string;
}[] = [
  { action: 'print', caption: 'Print', key: 'P' },
  { action: 'save', caption: 'Save', key: 'S' },
  { action: 'cancel', caption: 'Cancel', key: 'C' },
  { action: 'delete', caption: 'Delete', key: 'D' },
  { action: 'exit', caption: 'Exit', key: 'X' },
];

const BY_CODE: Record<string, VoucherAction> = {
  KeyP: 'print',
  KeyS: 'save',
  KeyC: 'cancel',
  KeyD: 'delete',
  KeyX: 'exit',
};
const BY_LETTER: Record<string, VoucherAction> = {
  p: 'print',
  s: 'save',
  c: 'cancel',
  d: 'delete',
  x: 'exit',
};

/** Alt plus one of P, S, C, D, X and nothing else: no Ctrl, Meta or Shift, and not an auto-repeat. */
export function voucherMnemonicOf(event: KeyLike): VoucherAction | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat)
    return null;
  if (event.code) return BY_CODE[event.code] ?? null;
  return BY_LETTER[(event.key ?? '').toLowerCase()] ?? null;
}

type Root = { querySelectorAll(selector: string): ArrayLike<ButtonLike> };

/** The first button for the action that is enabled and rendered (a hidden one has no client rects). */
export function findMnemonicButton(root: Root, action: VoucherAction): ButtonLike | null {
  const selector =
    action === 'save'
      ? `button[${MNEMONIC_ATTRIBUTE}="save"], button[${SAVE_MNEMONIC_ATTRIBUTE}]`
      : `button[${MNEMONIC_ATTRIBUTE}="${action}"]`;
  const found = Array.from(root.querySelectorAll(selector));
  return found.find((button) => !button.disabled && button.getClientRects().length > 0) ?? null;
}
