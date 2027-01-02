'use client';
import { useCallback, useRef } from 'react';
import { keptScreens } from './keptScreens';
import { pendingLookups } from './pendingLookups';

/**
 * The book of an entry screen, once it is known (U498). The desktop has chosen it before the form opens (`CurBookHelp`,
 * MDI_FORM.cs:8052-8099); here the books are read after the screen stands, and a number typed and loaded before they came
 * did nothing at all. Gives '' when the books came and none is chosen.
 */
export function useKnownBook(coBook: string): () => Promise<string> {
  const now = useRef(coBook);
  now.current = coBook;
  return useCallback(async () => {
    if (!now.current) await pendingLookups.settled(keptScreens.owner());
    return now.current;
  }, []);
}
