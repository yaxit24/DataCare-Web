import { newIdempotencyKey } from './idempotencyKey';

/**
 * One token refresh at a time in the whole browser. The refresh token works once: two tabs that send the same one
 * together look like a stolen token, and the server ends the session in both. The Web Locks API makes the second tab wait
 * until the first one's answer has put the new cookie in place. A page without it (plain http) refreshes at once.
 */
let holding = false;

export function oneRefreshAtATime<T>(refresh: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  // This tab has the turn already: lib/api.ts keeps its own refreshes apart, one per page identity.
  if (!locks || holding) return refresh();
  holding = true;
  return locks.request('datacare-token-refresh', refresh).finally(() => {
    holding = false;
  });
}

/**
 * The number of the exchange under way (`x-refresh-attempt`). When its answer is lost, the browser still holds the old
 * refresh token; the server takes that token once more only from the page that sends the same number, within a minute.
 * It is kept for the tab (sessionStorage), because a reload is the usual way to lose an answer, and dropped as soon as
 * the API answers.
 */
const ATTEMPT = 'datacare-refresh-attempt';
let unstored: string | null = null;
const tabStore = (): Storage | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};

/** Ask for new tokens, one page at a time. A proxy's or a server's fault page (5xx) is no answer: the number stays. */
export function refreshTokens(headers: HeadersInit): Promise<Response> {
  return oneRefreshAtATime(async () => {
    const store = tabStore();
    const attempt = store?.getItem(ATTEMPT) ?? unstored ?? newIdempotencyKey();
    if (store) store.setItem(ATTEMPT, attempt);
    else unstored = attempt;
    const sent = new Headers(headers);
    sent.set('x-refresh-attempt', attempt);
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: sent,
      body: '{}',
    });
    if (response.status < 500) {
      store?.removeItem(ATTEMPT);
      unstored = null;
    }
    return response;
  });
}
