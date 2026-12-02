'use client';
import type { Dispatch, SetStateAction } from 'react';
import { fixed } from './itemModel';

export interface TagBoxes {
  lbrPrc: string;
  krTouch: string;
  krWestPrc: string;
}

/**
 * The Item Wise Tag Value Update panel a double click on the button bar shows (PnlBotam_DoubleClick MS_ITEM.cs:3922-3934,
 * :3936-4015): the labour %, karigar touch and karigar wastage % boxes, each shown as 0.00 when Enter leaves it, and the
 * Tag Value Update button. The update itself is the screen's (btnTagValUpdate_Click).
 */
export function ItemTagPanel({
  boxes,
  setBoxes,
  boxRef,
  focus,
  onUpdate,
}: {
  boxes: TagBoxes;
  setBoxes: Dispatch<SetStateAction<TagBoxes>>;
  boxRef: (key: string) => (el: HTMLElement | null) => void;
  focus: (key: string) => void;
  onUpdate: () => void;
}) {
  return (
    <section className="panel" aria-label="Item Wise Tag Value Update" style={{ marginTop: 10 }}>
      <h2 style={{ marginTop: 0 }}>Item Wise Tag Value Update</h2>
      {(
        [
          ['lbrPrc', 'Lbr %', 'krTouch'],
          ['krTouch', 'Kr Touch %', 'krWestPrc'],
          ['krWestPrc', 'Kr West  %', 'tagButton'],
        ] as const
      ).map(([key, caption, next]) => (
        <div key={key} className="row" style={{ alignItems: 'center', gap: 6, marginBottom: 5 }}>
          <label htmlFor={`item-tag-${key}`} style={{ width: 90 }}>
            {caption}
          </label>
          <input
            id={`item-tag-${key}`}
            ref={boxRef(`tag-${key}`)}
            value={boxes[key]}
            maxLength={6}
            inputMode="decimal"
            style={{ width: 90, textAlign: 'right' }}
            onChange={(e) => setBoxes((t) => ({ ...t, [key]: e.target.value }))}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              setBoxes((t) => ({ ...t, [key]: fixed(t[key], 2) }));
              focus(next === 'tagButton' ? 'tagButton' : `tag-${next}`);
            }}
          />
        </div>
      ))}
      <button type="button" ref={boxRef('tagButton')} className="ghost" onClick={onUpdate}>
        Tag Value Update
      </button>
    </section>
  );
}
