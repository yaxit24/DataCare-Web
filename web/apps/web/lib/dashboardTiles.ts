import { isEditionCode, routeAvailability } from '@datacare/core';

/** The reports the dashboard's tiles read, by the page that serves each (their request goes to `/api` + the path). */
export const DASHBOARD_REPORTS = {
  sales: '/reports/sales-register',
  trialBalance: '/reports/trial-balance',
} as const;

/**
 * B388: whether the dashboard shows the tile of a report. Lite (and every edition) shows only what the running
 * edition has (`routeAvailability`, packages/core/src/editions.ts): a tile whose report the edition lacks is not drawn and
 * its report is never asked for (in a Lite company the Trial Balance tile was blank because its request got 403). Beta does
 * not bring a higher edition's report onto the dashboard. Without an edition gate (null) everything stays.
 */
export function dashboardOffers(path: string, editionCode: string | null): boolean {
  if (editionCode === null) return true;
  if (!isEditionCode(editionCode)) return false;
  return routeAvailability(path, { code: editionCode, beta: false }) === 'available';
}

/**
 * B388, "the lost first answer": a tile whose report could not be read says so in words instead of a blank '—' that
 * looks like no data (the Lite Trial Balance tile's 403 was swallowed that way). The server's own message when it gave
 * one (a refusal such as "You Have No Rights....."), else the status.
 */
export function tileFailure(error: unknown): string {
  const status = (error as { status?: unknown } | null)?.status;
  const body = (error as { body?: { message?: unknown } } | null)?.body;
  const said = typeof body?.message === 'string' ? body.message.trim() : '';
  if (said) return `Not read: ${said}`;
  return typeof status === 'number' ? `Not read (answer ${status})` : 'Not read: no answer';
}
