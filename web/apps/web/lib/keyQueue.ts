import { keptScreens } from './keptScreens';
import { pendingLookups } from './pendingLookups';
import { focusableAt, playKey, playPaste } from './playKey';

/**
 * Keys keep their order on an entry screen (U498).
 *
 * The desktop looks a code up inside the key's own handler (`MSG_KeyDownEdit`, TR_SALE.cs:12300-12690;
 * `tAcCode_KeyDown`, TR_PURC.cs:14619-14657): what is typed meanwhile waits in the window's message queue and goes to the
 * box the cursor is in afterwards. A quick typist or a scanner depends on it. Here the answer comes over the network, so
 * the next keys went into the code box, or into a box the answer then filled over.
 *
 * So when Enter or Tab starts a look-up, the keys that follow are held until that look-up is
 * answered and the cursor has moved, and then played in their order; a played key that starts a look-up holds the rest.
 *
 * - The wait ends with the answer, with Esc, or after 5 seconds without one. Without an answer, or with one that refuses, the held keys
 *   are dropped and the sign says so: they were meant for a cursor that did not get there. So are keys that would go into
 *   a help or message that opened.
 * - A click goes where it was made. With keys still held it takes its place behind them, as in the message queue; with none
 *   it ends the wait, and the answer fills its own row. Exit, and the buttons of a window, act at once.
 * - The browser's and the shell's chords (Ctrl, Cmd) and the F keys are not held; a paste is.
 * - Each key does in its box what the browser does with it (lib/playKey.ts): letters in a text box, the next option of a
 *   list, Space on a tick box. One that cannot be played ends the wait, and the sign says so: no key is lost in silence.
 *
 * A Save waits too, by mouse as well: it goes out when every look-up of its screen is answered and every held key played.
 * Cancel, Delete, Print or Exit pressed meanwhile takes it back, and so does a help that opened over a code nobody found.
 */

/** The screens where it is on, one after the other as each has been walked with late answers (lateAnswers.mjs). */
const SCREENS = ['/txn/sales'];
const SIGN_AFTER_MS = 300;
const GIVE_UP_MS = 5000;

const WORDS = {
  reading: 'Reading…',
  saving: 'Save waits for the look-up…',
  noAnswer:
    'The server has not answered yet. Keys typed after this box were not taken: type them again. Save waits for the answer.',
  late: 'The answer is here now. Keys typed while it was awaited were not taken: type them again.',
  refused: 'The look-up failed. Keys typed after this box were not taken.',
  notPlayed:
    'A key typed during the look-up does nothing in this box. It and the keys after it were not taken.',
  notSaved: 'A look-up failed, so nothing was saved. Check the figures, then press Save again.',
};

/** The sign at the box: what the screen waits for, or what became of the held keys. */
export interface WaitSign {
  text: string;
  /** What the operator has to know, not only see. */
  alert: boolean;
  top: number;
  left: number;
}

/** What the operator did meanwhile: a key, a paste, or a click on `press`. */
type Held = { key: KeyboardEventInit } | { paste: string } | { press: HTMLElement };

const WINDOWS = 'dialog[open], [role="dialog"], [role="alertdialog"]';
/** The keys that are held; any other (Insert, a lock or a volume key) goes its way. */
const HELD = /^(.|Enter|Tab|Backspace|Delete|Home|End|PageUp|PageDown|Arrow(Left|Right|Up|Down))$/u;

export function installKeyQueue(showSign: (sign: WaitSign | null) => void): () => void {
  const held: Held[] = [];
  let waiting = false;
  let playing = false;
  /** Each wait has a number: one that was ended finds another here. */
  let round = 0;
  let saving = 0;
  let signAt: Element | null = null;
  /** How often held keys were dropped: a Save that waited for them does not go. */
  let losses = 0;
  /** What the sign says now. */
  let signed = '';
  let signTimer: ReturnType<typeof setTimeout> | undefined;

  const entryScreen = (target: EventTarget | null) =>
    target instanceof Element &&
    SCREENS.includes(window.location.pathname) &&
    !!target.closest('main.content') &&
    !target.closest(WINDOWS);
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  /** The button that leaves the screen acts at once. */
  const leaves = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('button[data-mnemonic="exit"]');
  const windowCount = () => document.querySelectorAll(WINDOWS).length;

  function sign(text: string, alert = false): void {
    clearTimeout(signTimer);
    signed = text;
    const box = signAt?.isConnected ? signAt.getBoundingClientRect() : null;
    const left = Math.min(box?.left ?? 8, window.innerWidth - 340);
    showSign({ text, alert, top: (box?.bottom ?? 60) + 2, left: Math.max(left, 8) });
  }
  function signOff(): void {
    clearTimeout(signTimer);
    signed = '';
    showSign(null);
  }
  /** The rest of the held keys is dropped, and the sign at the box says so. */
  function giveUp(text: string, at: Element | null): void {
    if (held.length || text === WORDS.notPlayed) losses += 1;
    endWait();
    signAt = at;
    sign(text, true);
  }
  function signSoon(text: string): void {
    clearTimeout(signTimer);
    signTimer = setTimeout(() => sign(text), SIGN_AFTER_MS);
  }
  function endWait(): void {
    round += 1;
    waiting = false;
    held.length = 0;
  }

  /** Holds the keys until the questions asked after the first `since` are answered. */
  async function wait(since: number, at: Element | null): Promise<void> {
    if (waiting) return;
    waiting = true;
    const mine = ++round;
    const failed = pendingLookups.failed();
    const refused = pendingLookups.refused();
    const windows = windowCount();
    signAt = at;
    signSoon(WORDS.reading);
    // One answer may bring the next question: it is the silence that counts.
    let ended = pendingLookups.ended();
    let heard = Date.now();
    const late = setInterval(() => {
      if (mine !== round) return clearInterval(late);
      if (pendingLookups.ended() !== ended) {
        ended = pendingLookups.ended();
        heard = Date.now();
      }
      if (Date.now() - heard < GIVE_UP_MS) return;
      clearInterval(late);
      const lost = held.length > 0;
      giveUp(WORDS.noAnswer, at);
      const dropped = round;
      // The sign does not stay as it is when the answer has come after all.
      void pendingLookups.settled(keptScreens.owner(), since).then(() => {
        if (dropped !== round || signed !== WORDS.noAnswer) return;
        if (lost) sign(WORDS.late, true);
        else signOff();
      });
    }, 250);
    await pendingLookups.settled(keptScreens.owner(), since);
    clearInterval(late);
    if (mine !== round) return;
    waiting = false;
    signOff();
    // A no that let the cursor go on is an answer: a number no bill has opens the new one.
    const stopped = pendingLookups.refused() !== refused && document.activeElement === at;
    if (stopped || pendingLookups.failed() !== failed || windowCount() > windows) {
      const lost = held.length > 0 && windowCount() === windows;
      if (lost) giveUp(WORDS.refused, signAt);
      else endWait();
      return;
    }
    play();
  }

  function play(): void {
    while (held.length && !waiting) {
      const next = held.shift()!;
      if ('press' in next) {
        const box = focusableAt(next.press);
        const begun = pendingLookups.begun();
        playing = true;
        try {
          box?.focus();
          if (next.press.isConnected) next.press.click();
        } finally {
          playing = false;
        }
        return void wait(begun, next.press);
      }
      const at = (document.activeElement as HTMLElement | null) ?? document.body;
      const begun = pendingLookups.begun();
      let taken: boolean;
      playing = true;
      try {
        if ('paste' in next) taken = playPaste(at, next.paste);
        else {
          const options = { ...next.key, bubbles: true, cancelable: true };
          taken =
            !at.dispatchEvent(new KeyboardEvent('keydown', options)) ||
            document.activeElement !== at ||
            playKey(at, next.key);
          at.dispatchEvent(new KeyboardEvent('keyup', options));
        }
      } finally {
        playing = false;
      }
      if (!taken) return giveUp(WORDS.notPlayed, at);
      // A key that moves the cursor is a turn of its own, as in the message queue: the screen follows before the next one.
      const typed = 'paste' in next || next.key.key?.length === 1;
      if (pendingLookups.begun() !== begun || !typed) return void wait(begun, at);
    }
  }

  /** Asks, once, whether the last Enter or Tab began a look-up. */
  let watched: (() => void) | null = null;
  function askNow(): void {
    watched?.();
    watched = null;
  }
  /**
   * A look-up that starts while this key is handled, the leaving of its box included, holds the keys after it. The browser
   * hands over a key that is waiting before it runs a timer, so the next key, paste or
   * click asks first (a scanner sends its keys at once).
   */
  function watch(at: Element): void {
    if (waiting) return;
    const begun = pendingLookups.begun();
    const look = () => {
      if (pendingLookups.pending(keptScreens.owner(), begun)) void wait(begun, at);
    };
    watched = look;
    setTimeout(() => {
      if (watched === look) askNow();
    }, 0);
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (playing) return;
    askNow();
    if (event.key === 'Escape') {
      // With a message at the box and nothing awaited, Esc takes the message away and no more: it does not leave the form.
      if (waiting) endWait();
      else if (signed) stop(event);
      signOff();
      return;
    }
    if (event.isComposing || !HELD.test(event.key)) return;
    // AltGr is Ctrl and Alt at once, and types a letter.
    const letter = event.getModifierState('AltGraph') && event.key.length === 1;
    if ((event.ctrlKey || event.metaKey) && !letter) return;
    if (!entryScreen(event.target)) return;
    // Everything is answered and the cursor stands in another box already: the wait has done what it is for.
    const moved = event.target !== signAt && !pendingLookups.pending(keptScreens.owner());
    if (waiting && !held.length && moved) {
      endWait();
      signOff();
    }
    if (waiting) {
      const { key, code, location, repeat, shiftKey } = event;
      const altKey = event.altKey && !letter;
      held.push({ key: { key, code, location, repeat, shiftKey, altKey } });
      stop(event);
      return;
    }
    if (!saving) signOff();
    if (event.key === 'Enter' || event.key === 'Tab') watch(event.target as Element);
  };
  /** A paste keeps its place among the keys: into the box that is being read it would make another code of it. */
  const onPaste = (event: ClipboardEvent) => {
    if (!playing) askNow();
    if (!waiting || playing || !entryScreen(event.target)) return;
    held.push({ paste: event.clipboardData?.getData('text/plain') ?? '' });
    stop(event);
  };
  const onPress = (event: MouseEvent) => {
    if (!playing) askNow();
    if (!waiting || playing || !entryScreen(event.target) || leaves(event.target)) return;
    // Behind the held keys: the cursor stays until they are played.
    if (held.length) return stop(event);
    endWait();
    signOff();
  };

  let saveRound = 0;
  function takeSaveBack(): void {
    saveRound += 1;
    saving = 0;
  }
  /** Waits for the answers and the held keys, then presses Save again. */
  async function saveLater(button: Element | null, press: () => void): Promise<void> {
    const mine = ++saveRound;
    saving = mine;
    const owner = keptScreens.owner();
    const windows = windowCount();
    const withoutFigures = () => pendingLookups.failed() + pendingLookups.refused();
    const before = withoutFigures();
    const lost = losses;
    const saveSign = setTimeout(() => {
      if (mine !== saveRound) return;
      signAt = button;
      sign(WORDS.saving);
    }, SIGN_AFTER_MS);
    do await pendingLookups.settled(owner);
    while (waiting && mine === saveRound);
    clearTimeout(saveSign);
    if (mine !== saveRound) return;
    takeSaveBack();
    // The sign at the box says which keys were not taken: the bill is not what the operator typed.
    if (losses !== lost) return;
    signOff();
    if (keptScreens.owner() !== owner || windowCount() > windows) return;
    if (withoutFigures() !== before) {
      signAt = button;
      return sign(WORDS.notSaved, true);
    }
    press();
  }
  const waits = () => waiting || pendingLookups.pending(keptScreens.owner());
  const onSubmit = (event: SubmitEvent) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !entryScreen(form) || !waits()) return;
    stop(event);
    const by = event.submitter as HTMLButtonElement | null;
    void saveLater(by ?? form.querySelector('[data-save-mnemonic]'), () => {
      if (form.isConnected && !by?.disabled) form.requestSubmit(by);
    });
  };
  const onClick = (event: MouseEvent) => {
    if (!(event.target instanceof HTMLElement) || !entryScreen(event.target)) return;
    if (waiting && !playing && held.length && !leaves(event.target)) {
      held.push({ press: event.target });
      return stop(event);
    }
    const button = event.target.closest<HTMLButtonElement>('button[data-mnemonic]');
    if (!button) return;
    if (button.dataset.mnemonic !== 'save') {
      if (saving) signOff();
      return takeSaveBack();
    }
    // A submit button is waited for at the submit.
    if (button.type !== 'button' || !waits()) return;
    stop(event);
    void saveLater(button, () => {
      if (button.isConnected) button.click();
    });
  };

  window.addEventListener('submit', onSubmit, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('mousedown', onPress, true);
  window.addEventListener('paste', onPaste, true);
  return () => {
    endWait();
    takeSaveBack();
    signOff();
    window.removeEventListener('submit', onSubmit, true);
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('mousedown', onPress, true);
    window.removeEventListener('paste', onPaste, true);
  };
}
