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
