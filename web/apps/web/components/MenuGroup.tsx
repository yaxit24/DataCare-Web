'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { keepFolded, readFolded } from '../lib/menuArrangement';

/** One group of the sidebar: its heading folds and unfolds it. */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const [folded, setFolded] = useState(false);
  // After the first paint: the server cannot know what this browser has folded.
  useEffect(() => setFolded(readFolded().includes(label)), [label]);
  return (
    <div>
      <button
        type="button"
        className="group"
        aria-expanded={!folded}
        tabIndex={-1}
        onClick={() => {
          const next = !folded;
          setFolded(next);
          keepFolded([...readFolded().filter((x) => x !== label), ...(next ? [label] : [])]);
        }}
      >
        {label}
      </button>
      {!folded && children}
    </div>
  );
}
