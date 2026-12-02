import type { KeyboardEvent } from 'react';

/** The banner a master screen draws for a refusal or a result (the page's `msg` state). */
export type MasterMessage = { kind: 'ok' | 'err'; text: string } | null;

/** Keys that only hold a modifier down: they are not the operator going on. */
const MODIFIER_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'CapsLock',
  'NumLock',
]);

/**
 * A refusal is dismissed by the next key the operator presses (U132).
 *
 * The desktop shows every master's refusal as a modal `MsgBox` ("Please Insert Group Name ...", "This Mobile No = ...",
 * MS_GROUP.cs:2094-2103, MS_ADD_MAST.cs:3867-3886, MS_ITEM.cs:3603-3611, MS_EMP.cs:1372-1388, MS_TAX.cs:1745-1754,
 * MS_PRODUCT.cs:2588-2603). The operator presses OK, the message is gone, and the cursor is back in the box to correct.
 * A web banner has no OK to press, so it stayed on the screen while the focus moved on through boxes that were valid.
 * The first key after a refusal (Enter, Tab, a letter, an arrow) is the operator's OK: the banner goes, and whatever that
 * key triggers can draw a new one. A result ("Data Are Saved.") is not a refusal and stays until the screen changes it.
 */
export function dismissesRefusal(message: MasterMessage, key: string): boolean {
  return message?.kind === 'err' && !MODIFIER_KEYS.has(key);
}

/** The screen's `onKeyDownCapture`: the capture phase runs before the box's own handler, which may then refuse again. */
export function dismissRefusalOnKey(message: MasterMessage, dismiss: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (dismissesRefusal(message, event.key)) dismiss();
  };
}
