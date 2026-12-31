'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  memo,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from 'react';
import { ScreenFaultBoundary } from './ScreenFault';
import { ScreenKey } from '../lib/screenApi';
import { keptScreens, type KeptMenu, type KeptScreen } from '../lib/keptScreens';

export const useKeptState = () =>
  useSyncExternalStore(keptScreens.subscribe, keptScreens.read, keptScreens.read);

/** The page of a voucher menu whose half-made entry stays (O3): the screen itself is drawn by `KeptScreens` in the shell. */
export function keptScreen(
  of: KeptMenu | ((search: URLSearchParams) => KeptMenu),
  Screen: ComponentType,
) {
  // Two menus can share a page (Cash and Bank Received): the address says which one is open, and going from one to the
  // other does not open the page anew.
  const menuOf = typeof of === 'function' ? of : () => of;
  function Menu() {
    const { href } = menuOf(new URLSearchParams(useSearchParams()?.toString()));
    useLayoutEffect(() => {
      const menu = menuOf(new URLSearchParams(window.location.search));
      keptScreens.arrive(menu, Screen, window.location.search);
      return () => keptScreens.leave(menu);
    }, [href]);
    return null;
  }
  return function KeptScreenPage() {
    return (
      <Suspense fallback={null}>
        <Menu />
      </Suspense>
    );
  };
}

/** Where a screen draws a window over the whole page (createPortal): it goes away and comes back with the screen. */
const WindowsOf = createContext<HTMLElement | null>(null);
export const useWindowHome = (): HTMLElement => useContext(WindowsOf) ?? document.body;

/** Boxes of their own would change the page's layout. */
const NO_BOX = { display: 'contents' } as const;

/**
 * One screen. The outer element keeps its place in the page; the inner one, with the screen in it, is taken out of the
 * document while the screen waits (lib/keptScreens.ts). React goes on keeping its state there.
 */
const Frame = memo(function Frame({ screen }: { screen: KeptScreen }) {
  const { key, Screen } = screen;
  const [windows] = useState(() => document.createElement('div'));
  useLayoutEffect(() => {
    document.body.append(windows);
    keptScreens.windows(key, windows);
    return () => windows.remove();
  }, [key, windows]);
  return (
    <div style={NO_BOX} ref={(element) => keptScreens.place(key, element)}>
      <div style={NO_BOX} ref={(element) => keptScreens.body(key, element)}>
        <ScreenKey.Provider value={key}>
          <WindowsOf.Provider value={windows}>
            <ScreenFaultBoundary>
              <Suspense fallback={null}>
                <Screen />
              </Suspense>
            </ScreenFaultBoundary>
          </WindowsOf.Provider>
        </ScreenKey.Provider>
      </div>
    </div>
  );
});

export function KeptScreens() {
  const { screens, question, notice } = useKeptState();
  useEffect(() => {
    const focused = (event: FocusEvent) => keptScreens.focused(event.target);
    document.addEventListener('focusin', focused);
    return () => {
      document.removeEventListener('focusin', focused);
      // The program's frame was left (login, Open Company): React's memory of the entries is gone, so none is shown as one.
      keptScreens.clear();
    };
  }, []);
  return (
    <>
      {notice && (
        <div className="msg ok" role="status" data-testid="left-entry-notice">
          {notice}{' '}
          <button type="button" onClick={keptScreens.closeNotice}>
            OK
          </button>
        </div>
      )}
      {question && <LeaveQuestion {...question} />}
      {screens.map((screen) => (
        <Frame key={screen.key} screen={screen} />
      ))}
    </>
  );
}

/** Starts on No, as the desktop's questions about losing something do; Esc is No. */
function LeaveQuestion({ label, vchNo }: { label: string; vchNo: string }) {
  const router = useRouter();
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => no.current?.focus(), []);
  const text = `An entry in ${label} is not saved. Leave it and open voucher ${vchNo}?`;
  return (
    <div
      className="panel"
      role="alertdialog"
      aria-modal="true"
      aria-label={text}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        router.back();
      }}
    >
      <p>{text}</p>
      <div className="row">
        <button type="button" onClick={keptScreens.openAsked}>
          Yes
        </button>
        <button type="button" ref={no} onClick={() => router.back()}>
          No
        </button>
      </div>
    </div>
  );
}
