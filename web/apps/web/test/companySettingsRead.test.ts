import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREEN_SETTING_IDS } from '@datacare/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return { ...actual, get: (path: string) => get(path) };
});

const {
  COMPANY_SETTINGS_FAILED,
  COMPANY_SETTINGS_LOADING,
  companySettingsSaveBlock,
  forgetCompanySettings,
  loadCompanySettings,
} = await import('../lib/companySettings');
const { CompanySettingsAlert } = await import('../components/CompanySettingsAlert');

(globalThis as { React?: typeof React }).React = React;

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(web, rel), 'utf8');

/**
 * B407: a failed read of `GET /settings` is not taken for "nothing is set". The hook tries once more; after that the
 * screen says so in words and its Save waits, as Purchase already did.
 */
describe('company settings read (B407)', () => {
  beforeEach(() => {
    get.mockReset();
    forgetCompanySettings();
  });

  it('tries once more after a failed read and answers the second answer', async () => {
    get
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ values: { 'CO_SET_NEW.SL_NWT_LOCK': 'Y' } });
    await expect(loadCompanySettings()).resolves.toEqual({ 'CO_SET_NEW.SL_NWT_LOCK': 'Y' });
    expect(get.mock.calls).toEqual([['/settings'], ['/settings']]);
  });

  it('fails after the second try and keeps nothing, so the next screen reads again', async () => {
    get.mockRejectedValue(new Error('forbidden'));
    await expect(loadCompanySettings()).rejects.toThrow('forbidden');
    expect(get).toHaveBeenCalledTimes(2);
    get.mockReset();
    get.mockResolvedValueOnce({ values: { 'CO_SET.EMP_CODE_MANDATORY': 'Y' } });
    await expect(loadCompanySettings()).resolves.toEqual({ 'CO_SET.EMP_CODE_MANDATORY': 'Y' });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('Save waits while the settings load and after they failed, with the reason in words', () => {
    expect(companySettingsSaveBlock({ status: 'ready' })).toBeNull();
    expect(companySettingsSaveBlock({ status: 'loading' })).toBe(COMPANY_SETTINGS_LOADING);
    expect(companySettingsSaveBlock({ status: 'error' })).toBe(COMPANY_SETTINGS_FAILED);
    expect(COMPANY_SETTINGS_FAILED).toBe(
      'Company settings could not be loaded. Reload this page before saving.',
    );
  });

  it('the screen shows the failure as an alert, and nothing otherwise', () => {
    const html = (status: 'ready' | 'loading' | 'error') =>
      renderToStaticMarkup(createElement(CompanySettingsAlert, { status }));
    expect(html('error')).toContain('role="alert"');
    expect(html('error')).toContain(COMPANY_SETTINGS_FAILED);
    expect(html('ready')).toBe('');
    expect(html('loading')).toBe('');
  });

<<<<<<< HEAD
  it.each([
=======
  /** Every Lite screen that saves and reads the company settings (lib/liteMenus.ts), plus Sales Quotation. */
  const HELD_SAVE = [
>>>>>>> agent/w3-o12-new-user-rights
    'app/(app)/txn/sales/page.tsx',
    'app/(app)/txn/sale-return/page.tsx',
    'app/(app)/txn/purchase-return/page.tsx',
    'app/(app)/txn/contra/page.tsx',
<<<<<<< HEAD
    'components/ApprovalVoucherForm.tsx',
  ])('%s reads the settings state, shows a failure and holds Save on it', (rel) => {
=======
    'components/ApprovalVoucherForm.tsx', // Approval Isu, Approval Rtn
    'components/WholesaleVoucherForm.tsx', // Wh Sales
    'app/(app)/txn/fine-jv/page.tsx',
    'app/(app)/txn/tag-opening/page.tsx', // Tag Opening, Only Tag Entry
    'components/TagCancelForm.tsx', // Tag Cancel, Stock Adjust
    'app/(app)/txn/order-cancel/page.tsx',
    'components/PaymentForm.tsx', // Cash / Bank Received and Payment
    'app/(app)/txn/sales-quotation/page.tsx',
  ];
  it.each(HELD_SAVE)('%s reads the settings state, shows a failure and holds Save on it', (rel) => {
>>>>>>> agent/w3-o12-new-user-rights
    const source = read(rel);
    expect(source).toContain('useCompanySettingsState()');
    expect(source).not.toMatch(/\buseCompanySettings\(\)/);
    expect(source).toContain('companySettingsSaveBlock(settingsState)');
    expect(source).toContain('<CompanySettingsAlert status={settingsState.status} />');
  });
<<<<<<< HEAD
=======

  it('Purchase holds its Save on the same state with its own words', () => {
    const form = read('components/PurchaseEntryForm.tsx');
    expect(form).toContain('useCompanySettingsState()');
    expect(read('app/(app)/txn/purchase/page.tsx')).toContain(
      'Purchase settings could not be loaded. Reload this page before saving.',
    );
  });

  it.each([
    'app/(app)/txn/sales-order/page.tsx',
    'app/(app)/txn/item-opening/page.tsx',
    'app/(app)/txn/ac-opbl/page.tsx',
    'app/(app)/txn/daily-rate/page.tsx',
    'app/(app)/txn/tag-print/page.tsx',
  ])('the other Lite screen that saves, %s, reads no company settings', (rel) => {
    expect(read(rel)).not.toMatch(/\buseCompanySettings(State)?\(\)/);
  });
>>>>>>> agent/w3-o12-new-user-rights
});

/** Every setting a screen or print reads must be one a user without the Utilities/Settings row is given. */
describe('screens read only the settings every user gets (B407)', () => {
  const files = (dir: string): string[] =>
    readdirSync(join(web, dir)).flatMap((name) => {
      const rel = join(dir, name);
      if (statSync(join(web, rel)).isDirectory()) return files(rel);
      return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [rel] : [];
    });
  // The Settings page reads the whole list on purpose; its user holds the right.
  const isSettingsPage = (rel: string) => rel.replace(/\\/g, '/').startsWith('app/(app)/settings/');
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  it('names no setting outside SCREEN_SETTING_IDS', () => {
    const allowed = new Set<string>(SCREEN_SETTING_IDS);
    const columns = new Map(SCREEN_SETTING_IDS.map((id) => [id.split('.')[1]!, id]));
    const problems: string[] = [];
    let seen = 0;
    for (const rel of ['app', 'lib', 'components'].flatMap(files)) {
      if (isSettingsPage(rel)) continue;
      const source = stripComments(read(rel));
      for (const m of source.matchAll(/['"`](CO_SET(?:_NEW)?\.[A-Z0-9_]+)['"`]/g)) {
        seen += 1;
        if (!allowed.has(m[1]!)) problems.push(`${relative(web, join(web, rel))}: ${m[1]}`);
      }
      for (const m of source.matchAll(
        /company(?:Flag|Setting)\([^,()]+,\s*['"]([A-Z0-9_]+)['"]/g,
      )) {
        seen += 1;
        if (!columns.has(m[1]!)) problems.push(`${relative(web, join(web, rel))}: ${m[1]}`);
      }
    }
    expect(seen).toBeGreaterThan(50);
    expect(problems).toEqual([]);
  });
});
