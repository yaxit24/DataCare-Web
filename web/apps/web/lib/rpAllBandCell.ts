import { round } from '@datacare/core';

/** The band a printed RP_ALL value sits in (api rpAll/types.ts RpAllBand). */
export type RpAllBand = 'row' | 'header' | 'footer' | 'grand';

/** The per-field print format a column carries from the server (api rpAll/types.ts RpAllColumn). */
export interface RpAllBandFormat {
  kind: string;
  zeroText?: Partial<Record<RpAllBand, string>>;
  shortYear?: boolean;
}

const PLACES: Record<string, number | undefined> = { money: 2, rate: 2, weight: 3, pcs: 0 };

/**
 * One cell in a band, as the api's formatColumn (rpAll/engine.ts) prints it: a zero shows the column's `zeroText` for
 * that band (U270, the Lite desktop prints `-` in those fields), a `shortYear` date prints dd/MM/yy; anything else goes
 * to the screen's own `base` formatter.
 */
export function bandCell(
  column: RpAllBandFormat,
  value: string | number | null | undefined,
  band: RpAllBand,
  base: (kind: never, value: string | number | null) => string,
): string {
  if (value === null || value === undefined || value === '') return '';
  if (column.kind === 'date' && column.shortYear) {
    const m = /^\d{2}(\d{2})-(\d{2})-(\d{2})/.exec(String(value));
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  const zero = column.zeroText?.[band];
  const places = PLACES[column.kind];
  if (zero !== undefined && places !== undefined && round(Number(value), places) === 0) return zero;
  return base(column.kind as never, value);
}
