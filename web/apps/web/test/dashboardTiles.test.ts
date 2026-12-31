import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DASHBOARD_REPORTS, dashboardOffers, tileFailure } from '../lib/dashboardTiles';

const page = readFileSync(join(__dirname, '..', 'app/(app)/dashboard/page.tsx'), 'utf8');

describe('B388: the dashboard shows only what the edition has', () => {
  it('Lite has no Trial Balance tile; it keeps the Sales tiles', () => {
    expect(dashboardOffers(DASHBOARD_REPORTS.trialBalance, 'L')).toBe(false);
    expect(dashboardOffers(DASHBOARD_REPORTS.sales, 'L')).toBe(true);
    expect(dashboardOffers('/txn/sales', 'L')).toBe(true);
  });

  it('Standard and above keep the Trial Balance; no gate keeps everything', () => {
    expect(dashboardOffers(DASHBOARD_REPORTS.trialBalance, 'S')).toBe(true);
    expect(dashboardOffers(DASHBOARD_REPORTS.trialBalance, 'E')).toBe(true);
    expect(dashboardOffers(DASHBOARD_REPORTS.trialBalance, null)).toBe(true);
  });

  it('an unknown edition shows nothing it cannot classify', () => {
    expect(dashboardOffers(DASHBOARD_REPORTS.trialBalance, 'Z')).toBe(false);
  });

  it('asks for a report only when its tile is shown, and draws the tile only then', () => {
    expect(page).toContain('if (trialOn) {');
    expect(page).toContain('if (salesOn) {');
    expect(page).toContain('{trialOn && (');
    expect(page).not.toMatch(/get<any>\(`\/reports\/trial-balance/);
  });
});

describe('B388: a failed tile read is said, never a blank', () => {
  it('words the refusal the server gave, else the status', () => {
    expect(tileFailure({ status: 403, body: { message: 'You Have No Rights.....' } })).toBe(
      'Not read: You Have No Rights.....',
    );
    expect(tileFailure({ status: 403, body: { error: 'forbidden' } })).toBe(
      'Not read (answer 403)',
    );
    expect(tileFailure(new TypeError('Failed to fetch'))).toBe('Not read: no answer');
  });

  it('the dashboard catches each read into its tile instead of dropping it', () => {
    expect(page).toContain('setTbFailed(tileFailure(e));');
    expect(page).toContain('setSalesFailed(tileFailure(e));');
    expect(page).not.toContain('.catch(() => null)');
  });
});
