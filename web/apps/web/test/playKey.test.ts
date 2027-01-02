import { describe, expect, it } from 'vitest';
import { optionForKey } from '../lib/playKey';

/** U498: a key that waited for a look-up moves a closed list as Chrome does. */
describe('a key on a list', () => {
  const list = ['-', 'G', 'N', 'K', 'P', 'KA'].map((text) => ({ text, disabled: false }));
  const press = (now: number, key: string, before = '') => optionForKey(list, now, key, before);

  it('goes to the next option that begins with the letter', () => {
    expect(press(1, 'k')).toBe(3);
    expect(press(3, 'K')).toBe(5);
    expect(press(5, 'k')).toBe(3);
    expect(press(3, 'a', 'k')).toBe(5);
    expect(press(1, 'x')).toBe(null);
  });

  it('moves with arrows, Home and End, past an option that cannot be chosen', () => {
    expect([press(1, 'ArrowDown'), press(1, 'ArrowUp'), press(0, 'ArrowLeft')]).toEqual([2, 0, 0]);
    expect([press(2, 'Home'), press(2, 'End'), press(5, 'ArrowRight')]).toEqual([0, 5, 5]);
    const locked = list.map((option, i) => ({ ...option, disabled: i === 2 }));
    expect(optionForKey(locked, 1, 'ArrowDown')).toBe(3);
  });

  it('has no place for another key', () => {
    expect(press(1, 'Backspace')).toBe(null);
    expect(optionForKey([], -1, 'k')).toBe(null);
  });
});
