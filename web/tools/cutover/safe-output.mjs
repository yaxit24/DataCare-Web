/**
 * What keeps a shop's data out of the inventory's output, which is posted in a public repository.
 *
 *  - Every value read from SQL Server passes `toCount` (a whole number or nothing) or is a catalog name.
 *  - A catalog name is printed only when our own schema files already contain it; others are only counted.
 *  - Company, location and year codes become C1, L1, Y1.
 *  - `assertTotalsOnly` checks the finished report again: a string that is not in the fixed vocabulary stops it.
 *  - Errors carry a fixed text and at most SQL Server's error number, never the driver's message, which can quote a
 *    value, a login or a server name.
 */

const MESSAGES = {
  usage:
    'usage: node tools/cutover/inventory.mjs inventory --db=<database name> --local-dir=<new folder outside any repository>',
  'argument-not-allowed':
    'an argument was not recognised (it is not repeated here). Connection details are read from environment variables only.',
  'database-not-named': 'name the database to read with --db=<database name>; there is no default',
  'system-database': 'the named database is a SQL Server system database',
  'database-name-invalid': 'the database name has characters this tool does not accept',
  'local-dir-missing': 'give --local-dir=<folder> for the files that must stay on this machine',
  'local-dir-in-repository':
    'the --local-dir folder is inside a git repository; choose one outside',
  'local-dir-has-results': 'the --local-dir folder already has inventory files; give a new folder',
  'local-dir-not-writable': 'the --local-dir folder could not be created or written',
  'environment-incomplete':
    'set CUTOVER_SOURCE_HOST, and for a SQL login CUTOVER_SOURCE_AUTH=sql with CUTOVER_SOURCE_USER and CUTOVER_SOURCE_PASSWORD',
  'environment-invalid': 'a CUTOVER_SOURCE_* variable has a value this tool does not accept',
  'windows-login-needs-windows':
    'the integrated Windows login works on Windows only; set CUTOVER_SOURCE_AUTH=sql elsewhere',
  'driver-missing': 'the mssql package is not installed; run pnpm install in web/',
  'connection-failed': 'SQL Server did not accept the connection',
  'query-failed': 'SQL Server refused a query',
  'statement-not-read-only': 'internal check: a statement that is not a plain SELECT was refused',
  'result-not-a-count':
    'internal check: a query result that should be a count is not one; nothing was printed',
  'report-not-totals-only':
    'internal check: the report holds something that is not a total or a known name; nothing was printed',
  'extract-usage':
    'usage: node tools/cutover/extract.mjs extract --db=<year database> --main=<main database> --co=<company code> --local-dir=<new folder outside any repository> [--leave-out-other-editions]',
  'company-code-invalid': 'give --co=<company code>, one or two letters or digits',
  'company-not-in-database': 'the main database has no such company',
  'collation-not-expected': 'the database has another collation than the one this tool can read',
  'not-a-year-database': 'the --db database is not a desktop year database',
  'not-a-main-database': 'the --main database is not a desktop main database',
  'check-usage':
    'usage: node tools/cutover/check.mjs check --from=<folder written by extract> [--accept-rounding]',
  'load-usage':
    'usage: node tools/cutover/load.mjs load --from=<folder written by extract> --tenant=<trial-...> [--accept-rounding], or: node tools/cutover/load.mjs open --tenant=<trial-...> --co=<company code> --login=<administrator> --password-file=<new file>, or: node tools/cutover/load.mjs clear --tenant=<trial-...>',
  'figures-usage':
    'usage: node tools/cutover/figures.mjs figures --db=<year database> --co=<company code> --local-dir=<new folder outside any repository>',
  'figures-not-complete': 'the folder holds no finished figures; run figures.mjs again',
  'figures-other-company': 'the figures and the extraction are of different companies',
  'compare-usage':
    'usage: node tools/cutover/compare.mjs compare --tenant=<trial-...> --from=<folder written by extract> --figures=<folder written by figures> --local-dir=<new folder outside any repository> [--accept-rounding]',
  'compare-failed': 'the web database refused the comparison',
  'screens-usage':
    'usage: node tools/cutover/screens.mjs screens --tenant=<trial-...> --figures=<folder written by figures> --local-dir=<new folder outside any repository>',
  'screens-failed': 'a report of the web could not be read for this company',
  'carry-usage':
    'usage: node tools/cutover/carry.mjs carry --previous=<figures of last year> --live=<figures of this year> --local-dir=<new folder outside any repository>',
  'more-than-one-year':
    'a folder of figures holds more than one year; the carry compares one with the next',
  'years-not-in-order': 'the --previous figures are not of a year before the --live ones',
  'login-not-found': 'the company has no administrator with this login name',
  'password-file': 'the password file exists already or could not be written',
  'target-not-a-trial':
    'only a trial can be loaded: a tenant named trial-... in a database on this machine. Production Migration load is unavailable in web parity containment (production-cutover-load)',
  'target-not-named':
    'set MIGRATE_DATABASE_URL (the owner role) and DATABASE_URL (the runtime role) of the web database',
  'target-role':
    'MIGRATE_DATABASE_URL must be a role that sees every tenant, DATABASE_URL one that does not',
  'target-not-empty':
    'this company already has rows in the tenant; clear the trial first or use another tenant',
  'extraction-not-ready': 'the extraction cannot be loaded as it is; run check.mjs on it',
  'load-failed': 'the web database refused the load; nothing was kept',
  'load-touched-others':
    'internal check: the load changed rows outside its company; nothing was kept',
  'load-count-differs': 'internal check: the web database does not hold the rows of the extraction',
  'extract-not-complete': 'the folder holds no finished extraction (extract.json is missing)',
  'extract-damaged': 'a file of the extraction is missing or is not the one that was written',
  'value-not-readable': 'a value is not of the type its column has',
  'rows-changed-while-reading':
    'a table changed while it was read; restore a copy nobody works in and start again',
  unexpected:
    'the tool stopped on an unexpected error; its text is withheld because it could quote data',
};

export class InventoryError extends Error {
  /** `details` may hold only `table` (a known name), `sqlError` (SQL Server's number) and `state` (Postgres' SQLSTATE). */
  constructor(code, details = {}) {
    const known = Object.hasOwn(MESSAGES, code) ? code : 'unexpected';
    const table = typeof details.table === 'string' ? ` [table ${details.table}]` : '';
    const number = Number.isSafeInteger(details.sqlError) ? ` [SQL error ${details.sqlError}]` : '';
    const state = /^[0-9A-Z]{5}$/.test(details.state ?? '') ? ` [Postgres ${details.state}]` : '';
    super(`${known}: ${MESSAGES[known]}${table}${number}${state}`);
    this.name = 'InventoryError';
    this.code = known;
    if (number) this.sqlError = details.sqlError;
    this.stack = `${this.name}: ${this.message}`;
  }
}

/** SQL Server's error number from any driver error, and nothing else of it. */
export function sqlErrorNumber(error) {
  const number = error?.number ?? error?.originalError?.info?.number;
  return Number.isSafeInteger(number) ? number : undefined;
}

/** A COUNT, MAX(DATALENGTH) or catalog number. Drivers return bigint as a string. */
export function toCount(value) {
  if (value === null || value === undefined) return 0;
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d{1,15}$/.test(value)
        ? Number(value)
        : NaN;
  if (!Number.isSafeInteger(number) || number < 0) throw new InventoryError('result-not-a-count');
  return number;
}

/** C1, C2 ... in ascending order of the codes, compared the way SQL Server compares them. */
export function createLabels(prefix, codes) {
  const normal = (code) =>
    String(code ?? '')
      .trimEnd()
      .toUpperCase();
  const ordered = [...new Set(codes.map(normal))].filter(Boolean).sort();
  const labels = new Map(ordered.map((code, index) => [code, `${prefix}${index + 1}`]));
  return (code) => labels.get(normal(code)) ?? `${prefix}-blank`;
}

const LABEL = /^[CLY](\d{1,4}|-blank)$/;

/** Throws unless every key and string of the report is in the vocabulary and every other value is a plain number. */
export function assertTotalsOnly(value, vocabulary) {
  if (typeof value === 'number' ? Number.isSafeInteger(value) : typeof value === 'boolean') return;
  if (typeof value === 'string') {
    if (vocabulary.has(value) || LABEL.test(value)) return;
  } else if (Array.isArray(value)) {
    for (const item of value) assertTotalsOnly(item, vocabulary);
    return;
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      assertTotalsOnly(key, vocabulary);
      assertTotalsOnly(item, vocabulary);
    }
    return;
  }
  throw new InventoryError('report-not-totals-only');
}
