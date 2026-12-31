import { describe, expect, it } from 'vitest';
import { LITE_NAV } from '../lib/liteMenus';
import { arrangeLiteMenu } from '../lib/menuArrangement';

describe('the Lite menu as the web shows it (owner decision, 31 Dec)', () => {
  const shown = arrangeLiteMenu(LITE_NAV);
  it('puts the groups in working order', () => {
    expect(shown.map((group) => group.label)).toEqual([
      'Company',
      'Master',
      'Transaction',
      'Other',
      'Report',
    ]);
  });
  it('keeps every menu with its caption, address and right', () => {
    const facts = (groups: typeof shown) =>
      groups
        .flatMap((group) =>
          group.items.map((i) =>
            [i.label, i.href, i.form ?? `${group.label}/${i.label}`].join('|'),
          ),
        )
        .sort();
    expect(facts(shown)).toEqual(facts(LITE_NAV));
  });
  it('ends Transaction with the approval entries', () => {
    const items = shown.find((group) => group.label === 'Transaction')!.items;
    expect(items.slice(-3).map((item) => item.label)).toEqual([
      'Approval Isu',
      'Approval Rtn',
      'Fine Jv Entry',
    ]);
  });
});
