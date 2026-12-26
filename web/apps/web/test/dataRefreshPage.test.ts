import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const page = source('app/(app)/utilities/data-refresh/page.tsx');
const compatibilityPage = source('app/(app)/utilities/data-repair/page.tsx');
// The six actions are registered in dataRefreshOps.ts, the two checks in their own modules (WP-D3F).
const operations = [
  '../api/src/modules/utilities/dataRefreshOps.ts',
  '../api/src/modules/utilities/stockRefreshOperation.ts',
  '../api/src/modules/utilities/oldFieldOperation.ts',
]
  .map(source)
  .join('\n');

describe('Data Refresh operator surface', () => {
  it('pins the six desktop captions in operator order', () => {
    const captions = [
      "'data-refresh-account': 'Account'",
      "'data-refresh-stock': 'Stock'",
      "'data-refresh-field-update': 'Field Update'",
      "'approval-reconcile': 'Approval Adj'",
      "'data-refresh-image-data': 'Image Data'",
      "'data-refresh-old-field': 'Old Field'",
    ];
    let cursor = -1;
    for (const caption of captions) {
      const next = page.indexOf(caption);
      expect(next, caption).toBeGreaterThan(cursor);
      cursor = next;
    }
  });

  it('shows two of the Ctrl+O buttons after the key only (DRF-042, DRF-044) and no other vendor control', () => {
    expect(page).toContain("const HIDDEN = ['serial-master', 'active-stock-type'] as const;");
    expect(page).toContain('...(hiddenShown ? HIDDEN : [])');
    expect(page).toContain('[hiddenShown, setHiddenShown] = useState(false)');
    for (const forbidden of [
      'Mfg Refresh',
      'Scheme Data',
      'Crm Data',
      'Problem Qry',
      'TagDiff Set',
      'All Tag Stock Delete',
      'Bar Idtl SrNo Update',
      'Sl Wt Diff Set',
      'OpBal Update',
    ]) {
      expect(page).not.toContain(forbidden);
    }
  });

  it('pins preview-only classifications and the exact Approval completion message', () => {
    for (const id of ['data-refresh-account', 'data-refresh-stock', 'data-refresh-old-field']) {
      const start = operations.indexOf(`id: '${id}'`);
      expect(start, id).toBeGreaterThan(-1);
      expect(operations.slice(start, start + 900), id).toContain('applyAvailable: false');
    }
    expect(operations).toContain("completionText: 'Approval Refersh Process Complete.'");
    // Image Data (D-REF-3 class b) verifies the committed schema and applies as a clean no-op.
    const image = operations.indexOf("id: 'data-refresh-image-data'");
    expect(image).toBeGreaterThan(-1);
    expect(operations.slice(image, image + 900)).toContain('applyAvailable: true');
    // Field Update runs its two class-a repairs (N247) from dataRefreshFieldUpdate.ts.
    expect(operations).toContain("import './dataRefreshFieldUpdate.js'");
    expect(operations).toContain("import './stockRefreshOperation.js'");
    expect(operations).toContain("import './oldFieldOperation.js'");
    expect(page).toContain('Preview only: {preview.blockedReason}');
  });

  it('shows the operator plain wording, with no source references or internal terms (U103)', () => {
    const screens = [
      page,
      source('app/(app)/utilities/data-refresh/AccountCheck.tsx'),
      source('app/(app)/utilities/data-refresh/StockCheck.tsx'),
      source('app/(app)/utilities/data-refresh/OldFieldCheck.tsx'),
      source('app/(app)/backup/page.tsx'),
    ];
    for (const withComments of screens) {
      // Comments are for maintainers; only what a screen can print is checked.
      const text = withComments.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(text).not.toMatch(/MS_UPDATE|Ac_Stock|Ac_Ledr|\.cs:\d|builder graph|AcRefresh/);
      expect(text).not.toMatch(/classification-pending|milestone|unproved|JSON company archive/i);
      // Table names may key the label maps; they are never shown as text.
      const shown = text
        .replace(/^\s*[A-Z_]+: '[^']*',?$/gm, '')
        .replace(/\[table\]|\.table\b/g, '');
      expect(shown).not.toMatch(/AC_DATA|ROJ_MEL_DATA|TAX_DATA|MAIN_STOCK|BAR_DETL/);
    }
    // The desktop evidence stays in the API payload; the screen never prints it.
    expect(page.match(/desktopSource/g)).toHaveLength(1); // the type of the API payload, never rendered
    expect(page).not.toMatch(/\{\s*(active|operation)[.?]*\.?desktopSource/);
    expect(page).not.toMatch(/<code>\{\s*(active|operation|sample)/);
    // What the operator reads in the operations themselves (descriptions, reasons and samples).
    const wording = operations.replace(/desktopSource: '[^']*'/g, '');
    expect(wording).not.toMatch(/builder graph|classification-pending|unproved|milestone item/i);
    expect(operations).toContain('Old Field only reports.');
  });

  it('gates every authority input and Apply control for preview-only results', () => {
    for (const input of [
      'id="reason"',
      'id="confirmation"',
      'id="operatorPassword"',
      'id="backupReference"',
    ]) {
      expect(page).not.toContain(input);
    }
    const authorityGate = compatibilityPage.indexOf('{preview.applyAvailable && (');
    const reasonInput = compatibilityPage.indexOf('id="reason"');
    const previewOnlyStatus = compatibilityPage.indexOf('{!preview.applyAvailable && (');
    expect(authorityGate).toBeGreaterThan(-1);
    expect(reasonInput).toBeGreaterThan(authorityGate);
    expect(reasonInput).toBeLessThan(previewOnlyStatus);
    expect(compatibilityPage).toContain('{preview.applyAvailable && !preview.clean && (');
  });

  it('moves focus through preview and completion without changing native tab order', () => {
    expect(page).toContain('ref={previewHeadingRef}');
    expect(page).toContain('tabIndex={-1}');
    expect(page).toContain('aria-live="polite"');
    expect(page).toContain('if (busy === null && preview) previewHeadingRef.current?.focus()');
    expect(page).toContain('operationRefs.current[operationId]?.focus()');
    expect(page).not.toContain('tabIndex={0}');
  });

  it('uses native buttons and an accessible progress/status surface', () => {
    expect(page).toContain('type="button"');
    expect(page).toContain('aria-label="Data refresh operations"');
    expect(page).toContain('aria-label="Data Refresh progress"');
    expect(page).toContain("role={message.kind === 'err' ? 'alert' : 'status'}");
  });
});
