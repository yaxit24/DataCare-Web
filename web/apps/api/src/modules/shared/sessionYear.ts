/**
 * DAY-001: the desktop keeps one database for each year (MS_YEAR.cs:1403-1406), so no report of a closed year can see a
 * later year's voucher. The web keeps every year in one database: a reader that takes a history over the years ends it
 * with the session year. `param` is the placeholder of the session year; an empty one asks for every year. CO_YEAR is
 * 'yyyy-yyyy', so text order is year order, and a row of no year (legacy data) is kept.
 */
export const upToYear = (alias: string, param: string): string =>
  `(${param}::text='' OR coalesce(${alias}."CO_YEAR",'')<=${param}::text)`;
