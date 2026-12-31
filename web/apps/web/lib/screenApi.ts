'use client';
import { createContext, useContext, useMemo } from 'react';
import { requestsOf, type ScreenApi } from './api';

/** The key of the kept screen (lib/keptScreens.ts) that a form stands in; null outside of them. */
export const ScreenKey = createContext<number | null>(null);

/**
 * The requests of the screen this form stands in, also when it was left before they go out: Save may wait for a scan, a
 * question or a look-up first. Everything a kept screen writes goes through here (test/keptScreens.test.ts).
 */
export function useScreenApi(): ScreenApi {
  const key = useContext(ScreenKey);
  return useMemo(() => requestsOf(key), [key]);
}
