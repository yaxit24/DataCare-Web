import { describe, expect, it } from 'vitest';
import { settingsEnterWalks } from '../lib/settingsEnter';

const key = (over: Partial<Parameters<typeof settingsEnterWalks>[0]> = {}) => ({
  key: 'Enter',
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  target: { tagName: 'INPUT' },
  ...over,
});

describe('Company / Settings: Enter walks, it does not save (G349)', () => {
  it('a plain Enter in a box or a list goes to the next box', () => {
    expect(settingsEnterWalks(key())).toBe(true);
    expect(settingsEnterWalks(key({ target: { tagName: 'select' } }))).toBe(true);
  });
  it('Enter on the Save button stays the button press', () => {
    expect(settingsEnterWalks(key({ target: { tagName: 'BUTTON' } }))).toBe(false);
  });
  it('other keys and chords are not the walk', () => {
    expect(settingsEnterWalks(key({ key: 'Tab' }))).toBe(false);
    expect(settingsEnterWalks(key({ altKey: true }))).toBe(false);
    expect(settingsEnterWalks(key({ shiftKey: true }))).toBe(false);
    expect(settingsEnterWalks(key({ target: null }))).toBe(false);
  });
});
