'use client';
import { useLayoutEffect, useRef } from 'react';

/**
 * The desktop's question before an import (MsgBox style 4: Yes and No, Yes first). In the page, not `window.confirm`: a
 * browser opens the file box only shortly after a click, and the click on Yes is that click. Esc is No.
 */
export function ImportQuestion({
  question,
  onAnswer,
}: {
  question: string;
  onAnswer: (yes: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // A layout effect closes the dialog while it is still in the page, so the browser gives the focus back to the button.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="import-question"
      onKeyDown={(event) => {
        // The keys of the screen behind (Esc leaves it) rest while the question is open.
        event.stopPropagation();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onAnswer(false);
      }}
      onCancel={(event) => {
        event.preventDefault();
        onAnswer(false);
      }}
      style={{ maxWidth: 460, padding: 20, borderRadius: 8 }}
    >
      <p id="import-question">{question}</p>
      <div className="row">
        <button type="button" className="primary" autoFocus onClick={() => onAnswer(true)}>
          Yes
        </button>
        <button type="button" onClick={() => onAnswer(false)}>
          No
        </button>
      </div>
    </dialog>
  );
}
