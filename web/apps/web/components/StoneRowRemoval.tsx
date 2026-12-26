'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Ctrl+D or × on a stone row (TR_TAG_CAN.cs:1991-2018, TR_TAG_OPBL.cs:4216-4249): the desktop asks "This Row Record will
 * Removed permantley ?" and, once the row is gone, says "Record is Deleted....". `ask` goes to the grid's
 * `confirmRemove`, `done` is called when the row is removed, and `boxes` is drawn by the form.
 */
export function useStoneRowRemoval(testId: string) {
  const [asked, setAsked] = useState<{ proceed: () => void } | null>(null);
  const [removed, setRemoved] = useState(false);
  const boxes = (
    <>
      {asked && (
        <StoneRowDialog
          testId={testId}
          text="This Row Record will Removed permantley ?"
          buttons={[
            [
              'Yes',
              () => {
                setAsked(null);
                asked.proceed();
              },
            ],
            ['No', () => setAsked(null)],
          ]}
          onClose={() => setAsked(null)}
        />
      )}
      {removed && (
        <StoneRowDialog
          testId={testId}
          text="Record is Deleted...."
          buttons={[['OK', () => setRemoved(false)]]}
          onClose={() => setRemoved(false)}
        />
      )}
    </>
  );
  return {
    ask: (proceed: () => void) => setAsked({ proceed }),
    done: () => setRemoved(true),
    boxes,
  };
}

/** A desktop MsgBox over the form (TR_TAG_CAN.cs:1991, :2014): the text and its buttons; Esc closes it like No / OK. */
function StoneRowDialog(props: {
  testId: string;
  text: string;
  buttons: Array<[string, () => void]>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="panel"
      aria-label={props.text}
      data-testid={props.testId}
      style={{ maxWidth: 420 }}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <p>{props.text}</p>
      {props.buttons.map(([label, run], index) => (
        <button key={label} type="button" autoFocus={index === 0} onClick={run}>
          {label}
        </button>
      ))}
    </dialog>
  );
}
