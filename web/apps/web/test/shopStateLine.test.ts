import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SHOP_STATE_WORDS } from '@datacare/core';
import { onlyBackup, ShopStateLine } from '../components/ShopStateLine';
import { NAV } from '../lib/nav';
import { editionNav } from '../lib/editionNav';
import { arrangeLiteMenu } from '../lib/menuArrangement';

// This runner compiles JSX to React.createElement (see bookSelect.test.ts).
(globalThis as { React?: typeof React }).React = React;

describe('the line and the menu of a shop in which not everything is open (S6)', () => {
  it('says nothing in a shop where everything is open', () => {
    expect(renderToStaticMarkup(createElement(ShopStateLine, {}))).toBe('');
  });

  it('says one line, with the way to the backup where only that is open', () => {
    for (const state of ['read_only', 'suspended', 'closed'] as const) {
      const html = renderToStaticMarkup(createElement(ShopStateLine, { state }));
      expect(html).toContain(SHOP_STATE_WORDS[state]);
      expect(html.includes('href="/backup"'), state).toBe(state !== 'read_only');
    }
  });

  it('leaves Data Backup of the Lite menu, and nothing else', () => {
    const lite = arrangeLiteMenu(editionNav(NAV, { code: 'L', beta: false }).groups);
    expect(onlyBackup(lite).flatMap((group) => group.items.map((item) => item.label))).toEqual([
      'Data Backup',
    ]);
  });
});
