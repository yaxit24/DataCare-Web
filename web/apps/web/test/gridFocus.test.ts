import { describe, expect, it } from 'vitest';
import { focusLabel, focusLater, rowOfFocus, type FocusTarget } from '../lib/gridFocus';

/**
 * The grid helpers the Contra and Fine Jv screens share: which grid row a focused control sits in (for the account
 * balance label, TR_CONTRA.cs:1975-2025), and moving the focus to a control by its label (the desktop's cursor moves
 * from cell to cell, TR_CONTRA.cs:2032-2075). They take the document and the timer as parameters, defaulting to the
 * browser's, so these tests need no DOM.
 */
describe('rowOfFocus', () => {
  /** A table body of `n` rows; each row knows its parent, as `closest('tr')` and `parentElement.children` need. */
  const tableBody = (n: number) => {
    const body: { children: Array<{ parentElement: unknown }> } = { children: [] };
    for (let i = 0; i < n; i++) body.children.push({ parentElement: body });
    return body;
  };
  const controlIn = (row: unknown) => ({ closest: () => row }) as unknown as EventTarget;

  it('reports the zero-based index of the row holding the control', () => {
    const body = tableBody(3);
    for (const index of [0, 1, 2]) {
      let got = -1;
      rowOfFocus(controlIn(body.children[index]), (row) => (got = row));
      expect(got, `row ${index}`).toBe(index);
    }
  });

  it('looks for the row with closest("tr")', () => {
    const asked: string[] = [];
    rowOfFocus(
      { closest: (selector: string) => (asked.push(selector), null) } as unknown as EventTarget,
      () => undefined,
    );
    expect(asked).toEqual(['tr']);
  });

  it('reports nothing for a control outside any row', () => {
    let called = false;
    rowOfFocus(controlIn(null), () => (called = true));
    expect(called).toBe(false);
  });
});

describe('focusLabel', () => {
  const documentWith = (present: string[], log: string[]): FocusTarget => ({
    querySelector: (selector) => {
      const label = /aria-label="([^"]*)"/.exec(selector)?.[1] ?? '';
      return present.includes(label) ? { focus: () => log.push(label) } : null;
    },
  });

  it('moves the focus to the control with that label', () => {
    const log: string[] = [];
    focusLabel('Two', documentWith(['One', 'Two'], log));
    expect(log).toEqual(['Two']);
  });

  it('does nothing for a label that is not there', () => {
    const log: string[] = [];
    focusLabel('Missing', documentWith(['One'], log));
    expect(log).toEqual([]);
  });

  it('asks the document for exactly the aria-label it was given', () => {
    const seen: string[] = [];
    focusLabel('Cr/Dr row 1', { querySelector: (selector) => (seen.push(selector), null) });
    expect(seen).toEqual(['[aria-label="Cr/Dr row 1"]']);
  });
});

describe('focusLater', () => {
  it('waits for the render that creates the control: the focus moves when the timer fires, not at once', () => {
    const log: string[] = [];
    let fire: (() => void) | undefined;
    const doc: FocusTarget = { querySelector: () => ({ focus: () => log.push('focused') }) };
    focusLater('Later', doc, (callback) => (fire = callback));
    expect(log).toEqual([]);
    fire?.();
    expect(log).toEqual(['focused']);
  });
});
