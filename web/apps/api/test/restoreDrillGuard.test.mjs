import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isolatedDatabaseProblems } from '../../../scripts/lib/isolated-database.mjs';

/**
 * B12 review: the controlled restore drill deletes and replaces a company, so it may run only on the disposable
 * database scripts/parity-test-env.mjs creates. It asks the question the database tests ask, before it loads or
 * connects to anything, and every statement that changes rows names its tenant.
 */
const DRILL = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../scripts/restore-drill.mjs',
);
const SAFE = {
  PARITY_TEST_PORT: '55433',
  PARITY_TEST_DATABASE: 'datacare',
  DATABASE_URL: 'postgresql://app_user:runtime-secret@127.0.0.1:55433/datacare?schema=public',
  MIGRATE_DATABASE_URL: 'postgresql://datacare:owner-secret@127.0.0.1:55433/datacare?schema=public',
};
const drill = (env) =>
  spawnSync(process.execPath, [DRILL], {
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
    timeout: 20_000,
  });

describe('restore drill target guard', () => {
  it('accepts the isolated database and asks for its name', () => {
    expect(isolatedDatabaseProblems(SAFE, { requireDatabaseName: true })).toEqual([]);
    const { PARITY_TEST_DATABASE: _name, ...unnamed } = SAFE;
    expect(isolatedDatabaseProblems(unnamed)).toEqual([]);
    expect(isolatedDatabaseProblems(unnamed, { requireDatabaseName: true })).toEqual([
      'PARITY_TEST_DATABASE is not set (scripts/parity-test-env.mjs sets it)',
    ]);
  });

  const unsafe = [
    [
      'the application database port',
      {
        PARITY_TEST_PORT: '5433',
        DATABASE_URL: SAFE.DATABASE_URL.replace(':55433', ':5433'),
        MIGRATE_DATABASE_URL: SAFE.MIGRATE_DATABASE_URL.replace(':55433', ':5433'),
      },
    ],
    ['another host', { DATABASE_URL: SAFE.DATABASE_URL.replace('127.0.0.1', 'db.example.com') }],
    [
      'the owner login as the runtime login',
      { DATABASE_URL: SAFE.DATABASE_URL.replace('app_user', 'datacare') },
    ],
    [
      'a database that is not the one parity-test-env created',
      {
        DATABASE_URL: SAFE.DATABASE_URL.replace('55433/datacare', '55433/production'),
        MIGRATE_DATABASE_URL: SAFE.MIGRATE_DATABASE_URL.replace(
          '55433/datacare',
          '55433/production',
        ),
      },
    ],
    [
      'two different databases',
      { MIGRATE_DATABASE_URL: SAFE.MIGRATE_DATABASE_URL.replace('55433/datacare', '55433/other') },
    ],
    ['no owner URL', { MIGRATE_DATABASE_URL: '' }],
    ['no runtime URL', { DATABASE_URL: '' }],
    ['no database name from parity-test-env', { PARITY_TEST_DATABASE: '' }],
  ];
  it.each(unsafe)('refuses %s before it loads or connects to anything', (_name, change) => {
    const result = drill({ ...SAFE, ...change });
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('RESTORE_DRILL_REFUSED');
    expect(result.stdout).toBe('');
    // The refusal names the problem, never a credential.
    expect(result.stderr).not.toMatch(/runtime-secret|owner-secret/);
  });

  it('names the tenant in every statement that changes rows', () => {
    const source = readFileSync(DRILL, 'utf8');
    const statements = [...source.matchAll(/`((?:DELETE FROM|UPDATE)\s[^`]*)`/g)].map((m) => m[1]);
    expect(statements.length).toBeGreaterThanOrEqual(2);
    for (const statement of statements) expect(statement, statement).toMatch(/tenant_id\s*=\s*\$1/);
  });
});
