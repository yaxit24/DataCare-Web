'use client';
import { useEffect, useState } from 'react';
import { SCREEN_RETURNED } from './keptScreens';

/** Counts how often a waiting screen was opened again (lib/keptScreens.ts): what the server alone knows is read anew. */
export function useScreenReturns(): number {
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    const returned = () => setReturns((count) => count + 1);
    window.addEventListener(SCREEN_RETURNED, returned);
    return () => window.removeEventListener(SCREEN_RETURNED, returned);
  }, []);
  return returns;
}
