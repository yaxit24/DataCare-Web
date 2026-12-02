import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The desktop's own schema, as captured from the real database (`project-memory/catalogs/realdb-schema-full.json`,
 * source "Next24r (authoritative real DB)": per column the type, length, nullability and `sys.default_constraints`
 * text). A test that needs "what the desktop's table holds for a column the form does not name" reads it here instead of
 * restating the value, so the expectation is the desktop's and not the web migration's or the web writer's.
 */
export interface DesktopColumn {
  col: string;
  type: string;
  len: number;
  prec: number;
  scale: number;
  nullable: boolean;
  identity: boolean;
  /** SQL Server's text of the default constraint, for example `((0))` or `('N')`; null when the column has none. */
  default: string | null;
}

const here = dirname(fileURLToPath(import.meta.url));
const CAPTURE = resolve(here, '../../../../../project-memory/catalogs/realdb-schema-full.json');

let tables: Record<string, { columns: DesktopColumn[] }> | undefined;
const capture = () =>
  (tables ??= (
    JSON.parse(readFileSync(CAPTURE, 'utf8')) as {
      tables: Record<string, { columns: DesktopColumn[] }>;
    }
  ).tables);

/** The columns of a desktop table, in the desktop's order. An unknown table is an error, not an empty list. */
export function desktopColumns(table: string): DesktopColumn[] {
  const found = capture()[table];
  if (!found) throw new Error(`${table} is not in the desktop schema capture`);
  return found.columns;
}

/**
 * The value of a default constraint: `((0))` is 0, `((31.1035))` is 31.1035, `('N')` is 'N', `('')` is ''. A column
 * without one is `undefined`. Any other shape (a function such as getdate()) is refused, so a test cannot skip a
 * default it does not understand.
 */
export function parseDesktopDefault(text: string | null): number | string | undefined {
  if (text === null) return undefined;
  const number = /^\(\((-?\d+(?:\.\d+)?)\)\)$/.exec(text);
  if (number) return Number(number[1]);
  const literal = /^\('((?:[^']|'')*)'\)$/.exec(text);
  if (literal) return literal[1]!.replace(/''/g, "'");
  throw new Error(`desktop default ${text} is not a number or a string literal`);
}

/** `{ column: default }` for every column of the table that has a default constraint on the desktop. */
export function desktopDefaults(table: string): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const column of desktopColumns(table)) {
    const value = parseDesktopDefault(column.default);
    if (value !== undefined) out[column.col] = value;
  }
  return out;
}
