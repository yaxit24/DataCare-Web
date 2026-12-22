/**
 * An entry that was typed and not saved, on a screen that writes (web-conditions.md, condition 8). The desktop has no
 * Back button, no reload and no tab to close; in a browser each of them drops the voucher without a word. The state is
 * one flag of the open page: typing sets it, a successful write and a new screen clear it.
 */
let unsaved = false;

/** The menus whose screens hold an entry; reports and dashboards only hold filters. */
export const holdsEntry = (pathname: string): boolean => /^\/(txn|masters)\//.test(pathname);

export const hasUnsavedEntry = (): boolean => unsaved;
export const markUnsavedEntry = (): void => {
  unsaved = true;
};
/** Saved, left, or the operator already agreed to leave (the company switch asks its own question). */
export const clearUnsavedEntry = (): void => {
  unsaved = false;
};

/** The part of `window.history` the Back guard uses. */
export interface BackHistory {
  state: unknown;
  pushState(state: unknown, unused: string, url?: string): void;
  back(): void;
  go(delta: number): void;
}

const MARK = 'datacareUnsavedGuard';
const marked = (state: unknown) => (state as Record<string, unknown> | null)?.[MARK] === true;

/**
 * The browser's Back on an unsaved entry. When typing starts, the page's own address is put on the history once more, so
 * the first Back only takes that copy away: the screen and the entry stay and `warn` says what a second Back does. The
 * program's own way out (Esc, Exit: `history.back()`) goes over the copy, as before.
 */
export function createBackGuard(history: BackHistory, warn: () => void) {
  const back = history.back.bind(history);
  let onTop = false;
  history.back = () => {
    clearUnsavedEntry();
    if (onTop) {
      onTop = false;
      history.go(-2);
    } else back();
  };
  return {
    /** Something was typed. */
    typed(url: string): void {
      markUnsavedEntry();
      if (onTop) return;
      history.pushState({ [MARK]: true }, '', url);
      onTop = true;
    },
    /** The browser moved in its history; `state` is where it is now. */
    moved(state: unknown): void {
      if (onTop) {
        onTop = false;
        // Nothing to lose any more: the copy was only in the way.
        if (hasUnsavedEntry()) warn();
        else back();
        return;
      }
      // Back from a later screen reached the copy: go on to the screen itself.
      if (marked(state)) back();
    },
    /** Another screen opened on top. */
    left(): void {
      onTop = false;
      clearUnsavedEntry();
    },
    dispose(): void {
      history.back = back;
    },
  };
}
