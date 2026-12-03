import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { queryBound, queryCompiled, UnsafeSqlTextError } from '../src/modules/security/sql.js';

/**
 * The reviewed executors for SQL the server composes at run time (engineering standards §5, N88). Every value travels
 * as a `$n` parameter; the text is SQL the server writes and identifiers through quoteIdent. `queryBound` runs one
 * statement; `queryCompiled`, for text compiled from a parsed statement (Old Field), also refuses any literal or
 * comment, so a compiler that splices a value fails instead of running it.
 */
const fakeTx = () => {
  const calls: Array<{ text: string; values: unknown[] }> = [];
  const tx = {
    $queryRawUnsafe: async (text: string, ...values: unknown[]) => {
      calls.push({ text, values });
      return [{ n: 1 }];
    },
  };
  return { tx: tx as any, calls };
};

describe('the reviewed SQL executors', () => {
  it('runs a bound statement with its values as parameters', async () => {
    const { tx, calls } = fakeTx();
    const rows = await queryBound<{ n: number }>(tx, 'SELECT $1::int AS n', [1]);
    expect(rows).toEqual([{ n: 1 }]);
    expect(calls).toEqual([{ text: 'SELECT $1::int AS n', values: [1] }]);
  });

  it('refuses a second statement', async () => {
    const { tx, calls } = fakeTx();
    await expect(queryBound(tx, 'SELECT 1; DELETE FROM "AC_DATA"', [])).rejects.toThrow(
      UnsafeSqlTextError,
    );
    expect(calls).toEqual([]);
  });

  it('refuses a literal or a comment in compiled text, and runs it otherwise', async () => {
    const { tx, calls } = fakeTx();
    for (const text of [
      `SELECT count(*) FROM "CASH_DATA" t WHERE t."VCH_TYPE"='CRC'`,
      'SELECT 1 -- comment',
      'SELECT /* comment */ 1',
    ])
      await expect(queryCompiled(tx, text, [])).rejects.toThrow(UnsafeSqlTextError);
    expect(calls).toEqual([]);
    await queryCompiled(tx, 'SELECT count(*) FROM "CASH_DATA" t WHERE t."VCH_TYPE"=$1::text', [
      'CRC',
    ]);
    expect(calls).toHaveLength(1);
  });

  it('is the only raw-SQL executor of the Stock check and of Old Field', () => {
    const dir = resolve(__dirname, '../src/modules/utilities');
    for (const file of [
      'oldFieldScan.ts',
      'oldFieldOperation.ts',
      'oldFieldClearing.ts',
      'stockRefresh.ts',
      'stockRefreshCorrections.ts',
      'stockRefreshOperation.ts',
    ]) {
      const source = readFileSync(resolve(dir, file), 'utf8');
      expect(source, file).not.toMatch(/\$(?:query|execute)RawUnsafe/);
      // A transaction is typed at every exported boundary.
      expect(source, file).not.toMatch(/export (?:async )?function \w+\(\s*tx: any/);
    }
  });
});
