'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  loadPageSession,
  getPageContextState,
  subscribePageContext,
  ApiError,
  PageContextError,
} from '../../lib/api';
import Shell, { type Session } from '../../components/Shell';
import { BusinessScopeProvider } from '../../components/BusinessScope';
import { KeyboardNav } from '../../components/KeyboardNav';
import { GlobalFormKeys } from '../../components/GlobalFormKeys';
import NumberTyping from '../../components/NumberTyping';
import { UnsavedEntryGuard } from '../../components/UnsavedEntryGuard';
import { setOpenYear } from '../../lib/localDate';
import { abandonEntries } from '../../lib/keptScreens';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [contextState, setContextState] = useState(getPageContextState);
  useEffect(() => subscribePageContext(setContextState), []);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('Cannot reach server.');
  const [reloadRequired, setReloadRequired] = useState(false);
  const [signInAgain, setSignInAgain] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await loadPageSession<Session>();
        if (cancelled) return;
        if (me.passwordResetRequired) {
          router.push('/password-change');
          return;
        }
        if (!me.coYear) {
          router.push('/select');
          return;
        }
        setOpenYear(me.year);
        setSession(me);
        setState('ready');
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) router.push('/login');
        else if (e instanceof ApiError && /^shop-/.test(e.body?.error ?? '')) {
          setLoadError(e.body.message);
          setSignInAgain(true);
          setState('error');
        } else {
          setLoadError(e instanceof PageContextError ? e.message : 'Cannot reach server.');
          setReloadRequired(e instanceof PageContextError);
          setState('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // After a new sign-in the page goes on in the new session (lib/api.ts); the company switch must name that one.
  const live = useMemo(
    () =>
      session && contextState.context ? { ...session, context: contextState.context } : session,
    [session, contextState.context],
  );

  if (state === 'loading')
    return (
      <div className="login-wrap">
        <div className="muted">Loading…</div>
      </div>
    );
  if (state === 'error' || !session || !live || !session.coYear)
    return (
      <div className="login-wrap">
        <div className="msg err" role="alert">
          <p>{loadError}</p>
          {reloadRequired && (
            <button onClick={() => window.location.reload()}>Reload current session</button>
          )}
          {signInAgain && <button onClick={() => window.location.assign('/login')}>Sign in</button>}
        </div>
      </div>
    );
  return (
    <BusinessScopeProvider
      scope={{ coCode: session.coCode, lcCode: session.lcCode, coYear: session.coYear }}
      roundingFlags={session.roundingFlags ?? null}
      editionCode={session.edition?.code ?? null}
      features={session.features}
    >
      <Shell session={live} contextStale={contextState.status === 'stale'}>
        {contextState.status === 'stale' && (
          <div className="msg err" role="alert" data-testid="context-stale-banner">
            <p>{contextState.message}</p>
            <button
              onClick={() => {
                abandonEntries();
                window.location.reload();
              }}
            >
              Reload after copying unsaved work
            </button>
          </div>
        )}
        <KeyboardNav />
        <GlobalFormKeys />
        <Suspense fallback={null}>
          <UnsavedEntryGuard />
          <NumberTyping />
        </Suspense>
        {children}
      </Shell>
    </BusinessScopeProvider>
  );
}
