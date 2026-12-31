import type { ComponentType } from 'react';
import { clearUnsavedEntry, hasUnsavedEntry, markUnsavedEntry } from './unsavedEntry';

/**
 * A half-made entry stays (O3, owner decision, 31 Dec). The desktop keeps every form open in its MDI window; here the whole
 * screen of a voucher menu is kept while another one is open, so no field can be forgotten, and shown again when its menu
 * is opened. It lives in the memory of the open page: nothing goes to the server or to the browser's storage.
 *
 * A screen that waits is taken OUT of the document and only its memory stays. So `document.querySelector`, `getElementById`,
 * a label's `htmlFor`, the focus, the shell's Alt keys and a key pressed on another screen can never meet it.
 */
export interface KeptMenu {
  /** The menu's address. One entry waits per menu. */
  href: string;
  label: string;
  /** The API address of its vouchers: a Save under it saves this screen's entry, another write (a new party) does not. */
  api: string;
}

export interface KeptScreen {
  key: number;
  menu: KeptMenu;
  Screen: ComponentType;
  /** The query it was opened with: a report's zoom names its voucher there. */
  search: string;
  /** It holds an entry and another screen is open. */
  waiting: boolean;
}

export interface KeptState {
  screens: readonly KeptScreen[];
  /** A report wants voucher `vchNo` in a screen that holds an entry. */
  question: { label: string; vchNo: string } | null;
  /** What became of a Save whose screen was left before the answer came. */
  notice: string;
}

/** The place of a screen in the page and the part of it that is taken out; not React's business. */
interface Nodes {
  place: HTMLElement | null;
  body: HTMLElement | null;
  /** Its windows that are drawn over the whole page, in an element of their own under the page's body. */
  windows: HTMLElement | null;
  focus: HTMLElement | null;
  scrolled: [Element, number, number][];
}

const EMPTY: KeptState = { screens: [], question: null, notice: '' };

export function createKeptScreens() {
  let state = EMPTY;
  let nextKey = 1;
  let shown: number | null = null;
  let asked: { menu: KeptMenu; Screen: ComponentType; search: string } | null = null;
  const nodes = new Map<number, Nodes>();
  const listeners = new Set<() => void>();

  const set = (change: Partial<KeptState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const nodesOf = (key: number): Nodes => {
    let found = nodes.get(key);
    if (!found)
      nodes.set(
        key,
        (found = { place: null, body: null, windows: null, focus: null, scrolled: [] }),
      );
    return found;
  };
  const drop = (key: number): KeptScreen[] => {
    nodes.get(key)?.body?.remove();
    nodes.get(key)?.windows?.remove();
    nodes.delete(key);
    return state.screens.filter((screen) => screen.key !== key);
  };
  const open = (
    screens: readonly KeptScreen[],
    menu: KeptMenu,
    Screen: ComponentType,
    search: string,
  ) => {
    const key = nextKey++;
    shown = key;
    set({ question: null, screens: [...screens, { key, menu, Screen, search, waiting: false }] });
  };
  const showAgain = (screen: KeptScreen) => {
    const { place, body, windows, focus, scrolled } = nodesOf(screen.key);
    if (place && body) place.append(body);
    if (windows) document.body.append(windows);
    for (const [element, top, left] of scrolled) {
      element.scrollTop = top;
      element.scrollLeft = left;
    }
    shown = screen.key;
    markUnsavedEntry();
    set({
      question: null,
      screens: state.screens.map((s) => (s === screen ? { ...s, waiting: false } : s)),
    });
    focus?.focus();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SCREEN_RETURNED));
  };
  const isIts = ({ menu }: KeptScreen, address: string): boolean => {
    const path = address.replace(/^[A-Z]+ /, '').split('?', 1)[0]!;
    return path === menu.api || path.startsWith(`${menu.api}/`);
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read: () => state,
    /** The holder hands over a screen's place and body once they are drawn. */
    place: (key: number, element: HTMLElement | null) => {
      if (element) nodesOf(key).place = element;
    },
    body: (key: number, element: HTMLElement | null) => {
      if (element) nodesOf(key).body = element;
    },
    windows: (key: number, element: HTMLElement) => {
      nodesOf(key).windows = element;
    },
    /** The menu was opened. */
    arrive(menu: KeptMenu, Screen: ComponentType, search: string) {
      if (state.notice) set({ notice: '' });
      const held = state.screens.find((screen) => screen.menu.href === menu.href);
      if (!held) return open(state.screens, menu, Screen, search);
      const named = new URLSearchParams(search);
      const vchNo = named.get('vchNo') ?? named.get('vch');
      if (!vchNo || search === held.search) return showAgain(held);
      asked = { menu, Screen, search };
      set({ question: { label: menu.label, vchNo } });
    },
    /** Yes: the entry that waits is given up for the voucher the report named. No leaves everything; the caller goes back. */
    openAsked() {
      if (!asked) return;
      const { menu, Screen, search } = asked;
      const held = state.screens.find((screen) => screen.menu.href === menu.href);
      asked = null;
      open(held ? drop(held.key) : state.screens, menu, Screen, search);
    },
    /** Another screen was opened: an entry that is not saved waits, any other screen closes. */
    leave(menu: KeptMenu) {
      asked = null;
      const screen = state.screens.find((s) => s.key === shown && s.menu.href === menu.href);
      if (!screen) {
        if (state.question) set({ question: null });
        return;
      }
      shown = null;
      if (!hasUnsavedEntry()) return set({ screens: drop(screen.key) });
      // The mark goes with the entry: the screen that opens next starts without one.
      clearUnsavedEntry();
      const its = nodesOf(screen.key);
      its.scrolled = its.body
        ? [...its.body.querySelectorAll('*')]
            .filter((element) => element.scrollTop || element.scrollLeft)
            .map((element) => [element, element.scrollTop, element.scrollLeft])
        : [];
      its.body?.remove();
      its.windows?.remove();
      set({ screens: state.screens.map((s) => (s === screen ? { ...s, waiting: true } : s)) });
    },
    /** The cursor's last box, for the way back: the click on the menu has already taken the focus. */
    focused(target: EventTarget | null) {
      if (shown === null || !(target instanceof HTMLElement)) return;
      const its = nodesOf(shown);
      if (its.body?.contains(target)) its.focus = target;
    },
    /** True when `target` is in the screen that is open. */
    inShown: (target: Node): boolean =>
      shown !== null && !!nodes.get(shown)?.body?.contains(target),
    isShown: (): boolean => shown !== null,
    /** The open screen, to say later whose request it was: Cash and Bank Received save under one address. */
    owner: (): number | null => shown,
    /** A picked code is an entry too, although nothing was typed. */
    noteEntry() {
      if (shown !== null) markUnsavedEntry();
    },
    /**
     * A Save, change or Delete that screen `owner` sent to `address` succeeded: its entry is saved. True when it was left
     * meanwhile: it closes, and the caller keeps the answer from the code that would print or close a form there.
     */
    saved(owner: number | null, address: string, answer: unknown): boolean {
      const screen = state.screens.find(({ key }) => key === owner);
      if (!screen || !isIts(screen, address)) return false;
      if (!screen.waiting) {
        clearUnsavedEntry();
        return false;
      }
      const vchNo = (answer as { vchNo?: unknown } | null)?.vchNo;
      set({
        notice: `${screen.menu.label}: the entry you left is ${address.startsWith('DELETE') ? 'deleted' : 'saved'}${vchNo ? ` — Voucher #${Number(vchNo)}` : ''}.`,
        screens: drop(screen.key),
      });
      return true;
    },
    /** The name of a Save in the ledger (lib/saveCommand.ts): two screens never share one. */
    saveName: (owner: number | null, address: string): string => `${owner ?? ''} ${address}`,
    /** The Save `name` belongs to a screen that waits, so its key stays. */
    keepsKeyOf: (name: string): boolean =>
      state.screens.some(({ key, waiting }) => waiting && name.startsWith(`${key} `)),
    closeNotice: () => set({ notice: '' }),
    /** Another company, year, data type or user, or the browser's own question answered: nothing waits any more. */
    clear() {
      for (const screen of state.screens) if (screen.waiting) drop(screen.key);
      set({ screens: state.screens.filter((screen) => !screen.waiting) });
    },
  };
}

/**
 * Where Exit of a form goes that was not opened by a report. Not `/`: that address lies outside the program's frame, which
 * would be taken down with every entry that waits in it.
 */
export const START_PAGE = '/dashboard';

/** A waiting screen is open again: what the server alone knows (the book's next number) is read anew. */
export const SCREEN_RETURNED = 'datacare:screen-returned';

export const keptScreens = createKeptScreens();

export const waitingMenus = (state: KeptState = keptScreens.read()): KeptMenu[] =>
  state.screens.filter((screen) => screen.waiting).map((screen) => screen.menu);

/** The entries that are lost when the page closes: those that wait, and the one on the open screen. */
export function unsavedLabels(kept = keptScreens): string[] {
  const { screens } = kept.read();
  const labels = screens.filter((screen) => screen.waiting).map(({ menu }) => menu.label);
  const open = screens.find(({ key }) => key === kept.owner());
  return hasUnsavedEntry() ? [...labels, open?.menu.label ?? 'the open screen'] : labels;
}

/** A sentence for the questions that close the page; blank when nothing would be lost. */
export function waitingWords(): string {
  const labels = unsavedLabels();
  return labels.length ? `Not saved yet: ${labels.join(', ')}. ` : '';
}

/** `what` ends the program: asks first when an entry is not saved. False: the operator stays. */
export function mayClosePage(what: string): boolean {
  const waits = waitingWords();
  return !waits || window.confirm(`${what} closes this page. ${waits}Continue?`);
}

/** Exit of a form that closes to the start page: its entry is given up, not kept. */
export function closeToHome(router: { push(href: string): void }): void {
  clearUnsavedEntry();
  router.push(START_PAGE);
}

/** The page closes on the operator's word: the browser asks nothing more. */
export function abandonEntries(): void {
  clearUnsavedEntry();
  keptScreens.clear();
}
