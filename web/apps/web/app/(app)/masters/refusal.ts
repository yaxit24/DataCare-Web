import { useEffect, useRef } from 'react';

/** The banner a master screen draws for a refusal or a result (the page's `msg` state). */
export type MasterMessage = { kind: 'ok' | 'err'; text: string } | null;

/** What the barrier reads of a key press. */
export interface RefusalKey {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  /** AltGr: Windows reports it as Ctrl+Alt while it types a character, so it is not a chord. */
  altGraph?: boolean;
  /** An input method is composing text (the key then reads `Process`). */
  isComposing?: boolean;
}

/** What the barrier reads of the element the key lands on (the parts of an element it needs, so a test can pass a plain object). */
export interface RefusalTarget {
  tagName?: string;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
  isContentEditable?: boolean;
}

/** `ignore`: nothing to answer. `dismiss`: clear the banner and let the key go on. `consume`: clear the banner and stop the key. */
export type RefusalKeyEffect = 'ignore' | 'dismiss' | 'consume';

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

/** Keys of an input method that is composing text; the character itself arrives with the composition. */
const COMPOSING_KEYS = new Set(['Process', 'Dead', 'Unidentified']);

/** The `<input type>` values that take typed characters. */
const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'tel',
  'url',
  'email',
  'password',
  'number',
  'date',
  'datetime-local',
  'month',
  'week',
  'time',
]);

/** Whether the element is a box that typing goes into (an input of a text-like type, a text area, an editable region). */
export function isTextEntry(target: RefusalTarget | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  return tag === 'INPUT' && (!target.type || TEXT_INPUT_TYPES.has(target.type));
}

/** Whether this key press puts a character into, or takes one out of, the box it lands on. */
function typesInto(key: RefusalKey, target: RefusalTarget | null | undefined): boolean {
  if (!isTextEntry(target) || target?.readOnly || target?.disabled) return false;
  return (
    key.key.length === 1 ||
    key.key === 'Backspace' ||
    key.key === 'Delete' ||
    key.isComposing === true ||
    COMPOSING_KEYS.has(key.key)
  );
}

/**
 * What the first key after a refusal does (U132).
 *
 * The desktop shows every master's refusal as a modal `MsgBox` ("Please Insert Group Name ...", "This Mobile No = ...",
 * MS_GROUP.cs:2094-2103, MS_ADD_MAST.cs:3867-3886, MS_ITEM.cs:3603-3611, MS_EMP.cs:1372-1388, MS_TAX.cs:1745-1754,
 * MS_PRODUCT.cs:2588-2603, MS_AUTO_ITEM.cs:3179-3183). A modal box takes the operator's key: OK closes it, and the form behind
 * it never sees that key, so the Esc that answers the Item name box does not also close the form (MS_ITEM.cs:3603-3611
 * against :3141-3150) and the Enter that answers it does not also move on.
 *
 * A web banner has no OK to press, so the first key is the OK: the banner goes and the key does nothing else (`consume`),
 * whether it is Enter, Tab, Escape, an arrow, an Alt, Ctrl or Meta chord (Alt+S does not save), or a letter that would act
 * where it lands (Space on a button, a letter on a list). One key goes on: a character typed into a text box the operator can
 * edit (`dismiss`), because that is the correction itself and the first digit of a corrected mobile or code must not be lost.
 * A modifier held down alone is not yet a key. A result ("Data Are Saved.") is not a refusal and stays until the screen changes it.
 */
export function refusalKeyEffect(
  message: MasterMessage,
  key: RefusalKey,
  target: RefusalTarget | null | undefined,
): RefusalKeyEffect {
  if (message?.kind !== 'err' || MODIFIER_KEYS.has(key.key)) return 'ignore';
  const chord = (key.ctrlKey || key.altKey || key.metaKey) && !key.altGraph;
  if (chord) return 'consume';
  return typesInto(key, target) ? 'dismiss' : 'consume';
}

/**
 * Puts the refusal barrier up while the banner shows a refusal. It listens on `window` in the capture phase, ahead of the
 * document-level Alt-mnemonic handler and the screen's own Escape and Enter handlers, which a React `onKeyDownCapture` on
 * the screen would run after.
 */
export function useRefusalBarrier(message: MasterMessage, dismiss: () => void): void {
  const latest = useRef({ message, dismiss });
  useEffect(() => {
    latest.current = { message, dismiss };
  });
  const refused = message?.kind === 'err';
  useEffect(() => {
    if (!refused) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const { message: current, dismiss: clear } = latest.current;
      const effect = refusalKeyEffect(
        current,
        {
          key: event.key,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
          altGraph: event.getModifierState('AltGraph'),
          isComposing: event.isComposing,
        },
        event.target as RefusalTarget | null,
      );
      if (effect === 'ignore') return;
      clear();
      if (effect === 'consume') {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [refused]);
}
