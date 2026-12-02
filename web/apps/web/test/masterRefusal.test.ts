import { describe, expect, it } from 'vitest';
import { dismissesRefusal, dismissRefusalOnKey } from '../app/(app)/masters/refusal';

/**
 * U132: the desktop's master validations are modal MsgBox calls (MS_GROUP.cs:2094-2103, MS_ADD_MAST.cs:3867-3886,
 * MS_ITEM.cs:3603-3611, MS_EMP.cs:1372-1388, MS_TAX.cs:1745-1754, MS_PRODUCT.cs:2588-2603): once the operator has answered
 * and corrects the box, the message no longer occupies the form. A web banner goes with the operator's next key.
 */
const refusal = { kind: 'err', text: 'Please Insert Group Name ...' } as const;
const result = { kind: 'ok', text: 'Data Are Saved.' } as const;

describe('a refusal banner is dismissed by the next key', () => {
  it('Enter, Tab, a letter, an arrow, F1 and Escape dismiss a refusal', () => {
    for (const key of ['Enter', 'Tab', 'a', 'G', '5', 'ArrowDown', 'F1', 'Escape', 'Backspace'])
      expect(dismissesRefusal(refusal, key), key).toBe(true);
  });
  it('a modifier held down alone is not the operator going on (Alt+S is Alt, then S)', () => {
    for (const key of ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'])
      expect(dismissesRefusal(refusal, key), key).toBe(false);
  });
  it('a result stays, and with no message there is nothing to dismiss', () => {
    expect(dismissesRefusal(result, 'a')).toBe(false);
    expect(dismissesRefusal(null, 'a')).toBe(false);
  });
  it('the capture handler dismisses once per qualifying key and not for a modifier', () => {
    let dismissed = 0;
    const handler = dismissRefusalOnKey(refusal, () => (dismissed += 1));
    handler({ key: 'Alt' } as never);
    expect(dismissed).toBe(0);
    handler({ key: 'Enter' } as never);
    expect(dismissed).toBe(1);
  });
});
