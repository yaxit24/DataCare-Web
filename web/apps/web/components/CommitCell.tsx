'use client';
import { useState } from 'react';

/**
 * A grid cell whose worked-out figure may be typed over. Typing stays in the box; the figure is taken on leaving the cell
 * (Enter moves on, as in the desktop grid), so the row is not worked out again at every key. Esc puts the figure back.
 */
export function CommitCell({
  ariaLabel,
  testId,
  value,
  onCommit,
}: {
  ariaLabel: string;
  testId: string;
  value: string;
  onCommit: (text: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      aria-label={ariaLabel}
      data-testid={testId}
      inputMode="decimal"
      maxLength={12}
      value={typed ?? value}
      onChange={(event) => setTyped(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setTyped(null);
      }}
      onBlur={() => {
        if (typed !== null && typed !== value) onCommit(typed);
        setTyped(null);
      }}
      style={{ width: 88, textAlign: 'right' }}
    />
  );
}
