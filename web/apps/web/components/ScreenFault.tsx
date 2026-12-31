'use client';
import Link from 'next/link';
import { Component, useEffect, type ReactNode } from 'react';
import { START_PAGE } from '../lib/keptScreens';
import { clearUnsavedEntry } from '../lib/unsavedEntry';

type Fault = Error & { digest?: string };

/**
 * A screen failed. The message stands inside the program's frame, so the menu and the entries that wait in it (O3) stay;
 * `app/error.tsx` would take the frame down.
 */
export function ScreenFault({ error, reset }: { error: Fault; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div>
      <div className="msg err" role="alert">
        Something went wrong: {error.message || 'unexpected error'}
        {error.digest ? ` (ref ${error.digest})` : ''}
      </div>
      <div className="toolbar" style={{ marginTop: 12 }}>
        <button type="button" className="primary" onClick={reset}>
          Retry
        </button>
        <Link className="ghost" href={START_PAGE} style={{ marginLeft: 8 }}>
          Go home
        </Link>
      </div>
    </div>
  );
}

/** Around one kept screen: they are drawn beside the page, where `app/(app)/error.tsx` does not reach. */
export class ScreenFaultBoundary extends Component<
  { children: ReactNode },
  { error: Fault | null }
> {
  state = { error: null };
  static getDerivedStateFromError(error: Fault) {
    return { error };
  }
  /** Its boxes are gone, so there is no entry left to keep. */
  componentDidCatch() {
    clearUnsavedEntry();
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <ScreenFault error={error} reset={() => this.setState({ error: null })} />;
  }
}
