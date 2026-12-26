/** The T-SQL of the inventory. Every statement is one SELECT that returns counts, widths or catalog names. */
import { InventoryError } from './safe-output.mjs';

const FORBIDDEN =
  /;|--|\/\*|\b(INSERT|UPDATE|DELETE|MERGE|INTO|EXEC|EXECUTE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|DENY|BACKUP|RESTORE|DBCC|KILL|SHUTDOWN|RECONFIGURE|USE|SET|OPENROWSET|OPENQUERY|OPENDATASOURCE|WAITFOR|DECLARE)\b/i;

/** The adapters are only ever called through this check. */
export function assertReadOnly(sql) {
  const bare = sql.replace(/\[[^\]]*\]/g, '[]').replace(/'[^']*'/g, "''");
  if (!/^SELECT\b/.test(bare) || FORBIDDEN.test(bare))
    throw new InventoryError('statement-not-read-only');
  return sql;
}

/** Identifiers come from our schema files, never from the database; the pattern check is a second guard. */
export function quote(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new InventoryError('statement-not-read-only');
  return `[${name}]`;
}
const from = (table) => `[dbo].${quote(table)}`;

const COLLATION = `CONVERT(varchar(128), DATABASEPROPERTYEX(DB_NAME(), 'Collation'))`;
export const SERVER_SQL = `SELECT CONVERT(int, PARSENAME(CONVERT(varchar(128), SERVERPROPERTY('ProductVersion')), 4)) AS majorVersion,
  (SELECT CONVERT(int, d.compatibility_level) FROM sys.databases AS d WHERE d.database_id = DB_ID()) AS compatibilityLevel,
  CONVERT(int, COLLATIONPROPERTY(${COLLATION}, 'CodePage')) AS codePage,
  CASE WHEN ${COLLATION} = 'SQL_Latin1_General_CP1_CI_AS' THEN 1 ELSE 0 END AS expectedCollation,
  CASE WHEN CONVERT(varchar(128), DATABASEPROPERTYEX(DB_NAME(), 'Updateability')) = 'READ_ONLY' THEN 1 ELSE 0 END AS isReadOnly`;

/** `maxLength` is in bytes; 0 means varchar(max). */
export const CATALOG_SQL = `SELECT SCHEMA_NAME(t.schema_id) AS schemaName, t.name AS tableName, c.name AS columnName,
  TYPE_NAME(c.system_type_id) AS typeName, CONVERT(int, CASE WHEN c.max_length < 0 THEN 0 ELSE c.max_length END) AS maxLength,
  CONVERT(int, c.precision) AS numericPrecision, CONVERT(int, c.scale) AS numericScale,
  CONVERT(int, c.is_nullable) AS isNullable, CONVERT(int, c.is_identity) AS isIdentity,
  CASE WHEN c.default_object_id <> 0 THEN 1 ELSE 0 END AS hasDefault,
  (SELECT COUNT(*) FROM sys.indexes AS i JOIN sys.index_columns AS ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    WHERE i.object_id = t.object_id AND i.is_primary_key = 1 AND ic.column_id = c.column_id) AS inPrimaryKey
  FROM sys.tables AS t JOIN sys.columns AS c ON c.object_id = t.object_id
  WHERE t.is_ms_shipped = 0 ORDER BY t.name, c.column_id`;

export const TABLE_ROWS_SQL = `SELECT SCHEMA_NAME(t.schema_id) AS schemaName, t.name AS tableName,
  (SELECT SUM(p.rows) FROM sys.partitions AS p WHERE p.object_id = t.object_id AND p.index_id IN (0, 1)) AS n
  FROM sys.tables AS t WHERE t.is_ms_shipped = 0`;

/** Rows per company, location and year; the codes are replaced by labels before anything is kept. */
export function scopeSql(table, scope) {
  const columns = scope.map(quote);
  const alias = { CO_CODE: 'co', LC_CODE: 'lc', CO_YEAR: 'yr' };
  const select = scope.map((c, i) => `${columns[i]} AS ${alias[c]}`);
  const group = scope.length ? ` GROUP BY ${columns.join(', ')}` : '';
  return `SELECT ${[...select, 'COUNT_BIG(*) AS n'].join(', ')} FROM ${from(table)}${group}`;
}

const countWhen = (condition) => `COUNT_BIG(CASE WHEN ${condition} THEN 1 END)`;

/**
 * Rows a rounding to `decimals` would change. The tolerance is the design's 1e-9 plus a few units of the double's own
 * precision: above about 8 million a double cannot hold two decimals closer than 1e-9, and without the second term
 * every large amount would be counted.
 */
export const roundingCount = (column, decimals) =>
  countWhen(
    `ABS(${quote(column)} - ROUND(${quote(column)}, ${Number(decimals)})) > 1E-9 + ABS(${quote(column)}) * 1E-15`,
  );
export const firstOf1900Count = (column) =>
  countWhen(`CONVERT(char(8), ${quote(column)}, 112) = '19000101'`);
export const trimmedCount = (column) =>
  countWhen(`DATALENGTH(${quote(column)}) <> DATALENGTH(RTRIM(${quote(column)}))`);
const characters = (column, type) => `DATALENGTH(${quote(column)})${/^n/.test(type) ? ' / 2' : ''}`;
export const longest = (column, type) => `MAX(${characters(column, type)})`;
export const longerThan = (column, type, width) =>
  countWhen(`${characters(column, type)} > ${Number(width)}`);
/** Rows where a column says something: not NULL, not blank, not zero. */
export const filledCount = (column, type) =>
  countWhen(
    /char$/.test(type)
      ? `LEN(${quote(column)}) > 0`
      : /^(float|real|int|smallint|tinyint|bigint|decimal|numeric|money)$/.test(type)
        ? `${quote(column)} <> 0`
        : `${quote(column)} IS NOT NULL`,
  );

/** Rows where a one-letter setting holds `letter`. */
export function letterCount(column, letter) {
  if (!/^[A-Z]$/.test(letter)) throw new InventoryError('statement-not-read-only');
  return countWhen(`${quote(column)} = '${letter}'`);
}

/** One scan of a table for up to a few hundred counters, returned as c0, c1 ... */
export const profileSql = (table, expressions) =>
  `SELECT ${expressions.map((e, i) => `${e} AS c${i}`).join(', ')} FROM ${from(table)}`;

/**
 * Distinct keys as stored and after upper(rtrim()). The comparison is made on bytes, so it does not depend on the
 * database collation, which itself ignores case and trailing blanks.
 */
export function keySql(table, columns) {
  const isText = (c) => /char$/.test(c.type);
  const size = (c) => (c.maxLength > 0 ? c.maxLength : 8000);
  const exact = columns.map((c) =>
    isText(c) ? `CAST(${quote(c.name)} AS varbinary(${size(c)}))` : quote(c.name),
  );
  const normal = columns.map((c) =>
    isText(c) ? `CAST(UPPER(RTRIM(${quote(c.name)})) AS varbinary(${size(c)}))` : quote(c.name),
  );
  const groups = (expressions) =>
    `(SELECT COUNT_BIG(*) FROM (SELECT 1 AS one FROM ${from(table)} GROUP BY ${expressions.join(', ')}) AS g)`;
  return `SELECT ${groups(exact)} AS exactKeys, ${groups(normal)} AS normalKeys`;
}
