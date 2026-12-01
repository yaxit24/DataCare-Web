import { describe, expect, it } from 'vitest';
import { pickSource } from '../app/(app)/txn/ac-opbl/partyPick';

/**
 * Where the cursor goes after a party is chosen in Party Code (TR_AC_OPBL.cs tAcCode_KeyDown, :2959-3030).
 *
 * - Enter on a code that exists: DISPLAY_DATA, `SendKeys {tab}`, then `MSG.Col = 1; MSG.Row = 1`, the grid (:3015-3030).
 * - Enter on a code that is not found opens the help; a party chosen there is loaded (DISPLAY_DATA) and the cursor stays
 *   in Party Code (`tAcCode.Focus(); return;`, :3008-3014), the second Enter then enters the grid.
 * The web's lookup reports one `onPick` for both, so the page tells them apart by the text that was in the box.
 */
describe('Party Opening: a pick from the help list is not an Enter on an existing code', () => {
  it("a code typed in full is the desktop's Enter on an existing code, whatever its case or spaces", () => {
    expect(pickSource('E2EINT', 'E2EINT')).toBe('typed');
    expect(pickSource(' e2eint ', 'E2EINT')).toBe('typed');
    expect(pickSource('E2EINT', ' e2eint')).toBe('typed');
  });
  it('a pick from the list, after a part of the code or none, is the help list', () => {
    expect(pickSource('E2EIN', 'E2EINT')).toBe('help');
    expect(pickSource('E2E', 'E2EINT')).toBe('help');
    expect(pickSource('', 'E2EINT')).toBe('help');
    expect(pickSource('   ', 'E2EINT')).toBe('help');
  });
  it('another code in the box is a pick from the list too', () => {
    expect(pickSource('E2ELOC', 'E2EINT')).toBe('help');
  });
});
