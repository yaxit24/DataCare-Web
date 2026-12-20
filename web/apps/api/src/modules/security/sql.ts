import type { Tx } from '@datacare/db';

/**
 * SQL identity safety. The codebase always passes VALUES as parameterized `$n` placeholders; only
 * identifiers (table/column names — internal constants) are interpolated. This is the canonical
 * sanitizer used to quote those identifiers, defending against injection even if an identifier ever
 * derived from input (e.g. /masters/:name). Strips everything except [A-Za-z0-9_] then double-quotes.
 */

export class UnsafeIdentifierError extends Error {
  constructor(public ident: string) {
    super(`unsafe SQL identifier: ${ident}`);
    this.name = 'UnsafeIdentifierError';
  }
}

/** True if the identifier contains only safe characters (no quoting needed to be safe). */
export function isSafeIdent(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

/** Sanitize + double-quote an identifier (strips any injection payload). */
export function quoteIdent(name: string): string {
  const clean = String(name).replace(/[^A-Za-z0-9_]/g, '');
  if (!clean) throw new UnsafeIdentifierError(name);
  return `"${clean}"`;
}

/** Strict variant: reject (don't silently strip) an unsafe identifier — for input-derived names. */
export function assertSafeIdent(name: string): string {
  if (!isSafeIdent(name)) throw new UnsafeIdentifierError(name);
  return name;
}

// ---- The reviewed raw-SQL executors ----------------------------------------------------------------------------------
// Standards §5 (N88): SQL the server composes at run time runs through these two functions only. Every value travels
// as a `$n` parameter; the text holds SQL the server writes and identifiers through `quoteIdent`.

/** SQL text that is not what the caller promised: a second statement, or a literal or a comment in compiled text. */
export class UnsafeSqlTextError extends Error {
  constructor(reason: string) {
    super(`unsafe SQL text: ${reason}`);
    this.name = 'UnsafeSqlTextError';
  }
}

const checkOne = (text: string): void => {
  if (text.includes(';')) throw new UnsafeSqlTextError('more than one statement');
};

/** Run one statement of server-written text with its values bound. */
export async function queryBound<T = Record<string, unknown>>(
  tx: Tx,
  text: string,
  values: readonly unknown[] = [],
): Promise<T[]> {
  checkOne(text);
  return (await tx.$queryRawUnsafe(text, ...values)) as T[];
}

/** Run one write statement of server-written text with its values bound; the count of rows it changed. */
export async function executeBound(
  tx: Tx,
  text: string,
  values: readonly unknown[] = [],
): Promise<number> {
  checkOne(text);
  return (await tx.$executeRawUnsafe(text, ...values)) as number;
}

/**
 * Run text compiled from a parsed statement (Old Field). Besides one statement, it refuses any quote or comment
 * outside a quoted identifier, so a compiler that splices a value instead of binding it fails rather than runs it.
 */
export async function queryCompiled<T = Record<string, unknown>>(
  tx: Tx,
  text: string,
  values: readonly unknown[] = [],
): Promise<T[]> {
  const bare = text.replace(/"[^"]*"/g, '""');
  if (/'|--|\/\*/.test(bare)) throw new UnsafeSqlTextError('a literal or a comment');
  return queryBound<T>(tx, text, values);
}

/** The write twin of `queryCompiled`: one compiled Old Field statement with its values bound; the rows it changed. */
export async function executeCompiled(
  tx: Tx,
  text: string,
  values: readonly unknown[] = [],
): Promise<number> {
  const bare = text.replace(/"[^"]*"/g, '""');
  if (/'|--|\/\*/.test(bare)) throw new UnsafeSqlTextError('a literal or a comment');
  return executeBound(tx, text, values);
}
