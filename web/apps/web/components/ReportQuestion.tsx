'use client';

/**
 * A message box of a report form: its question in the middle of the screen over the form, which takes nothing until it is
 * answered (Interaction.MsgBox, for example RP_ALL.cs:7584). Esc answers OK; a Yes / No box takes no Esc, as in Windows.
 */
export function ReportQuestion({
  role = 'dialog',
  label,
  text,
  answers,
  first,
  onAnswer,
}: {
  role?: 'dialog' | 'alertdialog';
  label: string;
  text: string;
  answers: readonly string[];
  /** The button that has the cursor, the MsgBox's default. */
  first: string;
  onAnswer: (answer: string) => void;
}) {
  return (
    <div
      // A click beside the box leaves the cursor on its button.
      onMouseDown={(event) => event.target === event.currentTarget && event.preventDefault()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,.35)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <div
        className="panel"
        role={role}
        aria-modal="true"
        aria-label={label}
        style={{ minWidth: 320, margin: 0, boxShadow: '0 4px 24px rgba(0,0,0,.35)' }}
        onKeyDown={(event) => {
          const key = event.key.toLowerCase();
          const typed = answers.length > 1 && answers.find((a) => a[0]?.toLowerCase() === key);
          if (typed) onAnswer(typed);
          else if (key === 'arrowleft' || key === 'arrowright' || key === 'tab')
            event.currentTarget.querySelector<HTMLButtonElement>('button:not(:focus)')?.focus();
          else if (key === 'escape') {
            if (answers.length === 1) onAnswer(answers[0]!);
          } else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <p style={{ margin: '0 0 12px' }}>{text}</p>
        <div className="row" style={{ gap: 8 }}>
          {answers.map((answer) => (
            <button
              key={answer}
              type="button"
              autoFocus={answer === first}
              onClick={() => onAnswer(answer)}
            >
              {answer}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
