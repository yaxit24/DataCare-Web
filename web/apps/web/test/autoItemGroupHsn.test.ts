import { describe, expect, it } from 'vitest';
import { hsnAfterGroupPick } from '../app/(app)/masters/auto-item/groupHsn';

/**
 * B139: an exact typed Group Code carries no HSN into AutoItem; a group chosen from the help does
 * (MS_AUTO_ITEM.cs:3452-3458 against :3474-3490).
 */
describe('AutoItem: the HSN a chosen group brings', () => {
  it("a code typed in full leaves the HSN box as it was, whatever the case or spaces", () => {
    expect(hsnAfterGroupPick('K3G', 'K3G', '711319', '')).toBe('');
    expect(hsnAfterGroupPick(' k3g ', 'K3G', '711319', '')).toBe('');
    // Without Clear the box still holds the earlier group's HSN, as on the desktop.
    expect(hsnAfterGroupPick('K3G', 'K3G', '711319', '7113')).toBe('7113');
  });
  it('a group chosen from the help list brings its HSN', () => {
    expect(hsnAfterGroupPick('K3', 'K3G', '711319', '')).toBe('711319');
    expect(hsnAfterGroupPick('', 'K3G', '711319', '')).toBe('711319');
    expect(hsnAfterGroupPick('GOLD', 'K3G', '711319', '7113')).toBe('711319');
  });
});
