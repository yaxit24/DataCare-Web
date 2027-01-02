import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PARITY_CONTAINMENT_CODE,
  parityContainmentMessage,
  parityContainmentOperations,
  parityContainmentProblem,
  parityContainmentRule,
} from '../containment.mjs';

const expectedOperations = ['production-cutover-load', 'tag-weight-difference'] as const;

/** Released with their own evidence (N18/N19, WP-C3); they must never silently return to the registry. */
const dischargedOperations = [
  'tag-opening-update',
  'tag-transfer',
  'tag-cancel',
  'tag-split',
  'logical-restore',
] as const;

describe('WP-01 parity containment policy', () => {
  it('fails closed for every reviewed unsafe mutation with no environment bypass', () => {
    process.env.PARITY_UNSAFE_MUTATIONS = '*';
    try {
      expect(parityContainmentOperations).toEqual(expectedOperations);
      for (const operation of expectedOperations) {
        const rule = parityContainmentRule(operation);
        expect(rule).toMatchObject({ operation, blocked: true, workPackage: 'WP-01' });
        expect(rule.reason).not.toHaveLength(0);
        expect(rule.safeAlternative).not.toHaveLength(0);
        expect(rule.exitGate).not.toHaveLength(0);
      }
    } finally {
      delete process.env.PARITY_UNSAFE_MUTATIONS;
    }
  });

  it('returns a stable non-retryable HTTP problem without exposing an override', () => {
    const problem = parityContainmentProblem('tag-weight-difference');
    expect(problem).toEqual({
      statusCode: 503,
      body: {
        error: 'parity-containment',
        code: PARITY_CONTAINMENT_CODE,
        operation: 'tag-weight-difference',
        message: parityContainmentMessage('tag-weight-difference'),
        reason: parityContainmentRule('tag-weight-difference').reason,
        safeAlternative: parityContainmentRule('tag-weight-difference').safeAlternative,
        exitGate: parityContainmentRule('tag-weight-difference').exitGate,
        workPackage: 'WP-01',
        retryable: false,
      },
    });
    expect(Object.isFrozen(problem)).toBe(true);
    expect(Object.isFrozen(problem?.body)).toBe(true);
  });

  it('rejects unknown operation names instead of silently allowing them', () => {
    expect(() => parityContainmentRule('unknown' as never)).toThrow(
      'Unknown parity containment operation',
    );
  });

  it('keeps discharged operations out of the registry, and cites their evidence', () => {
    for (const operation of dischargedOperations) {
      expect(parityContainmentOperations).not.toContain(operation);
      expect(() => parityContainmentRule(operation as never)).toThrow(
        'Unknown parity containment operation',
      );
    }
    const registry = readFileSync(resolve(process.cwd(), 'containment.mjs'), 'utf8');
    expect(registry).toContain('DISCHARGED — `tag-cancel` and `tag-transfer`');
    expect(registry).toContain('implementation-2026-09-29-n18/contract.md');
    expect(registry).toContain('DISCHARGED — `tag-split`');
    expect(registry).toContain('implementation-2026-09-30-n19/contract.md');
    // B12 (WP-C3): the restore is released against the gate it named, with its evidence cited.
    expect(registry).toContain('DISCHARGED — `logical-restore`');
    expect(registry).toContain('apps/api/test/backupRestoreRoute.db.test.ts');
    expect(registry).toContain('docs/handbook/web/data-backup.md');
  });

  it('keeps the restore-drill CLI on the isolated database only, with no containment guard left', () => {
    // B12 (WP-C3): the drill ran against the isolated database as the controlled-drill evidence that released the
    // restore. It no longer asks the registry for a refusal, and it asks the isolated-database question (the one the
    // database tests ask) before it loads the database client or the API build.
    const script = readFileSync(resolve(process.cwd(), '../../scripts/restore-drill.mjs'), 'utf8');
    expect(script).not.toContain("parityContainmentProblem('logical-restore')");
    expect(script).not.toContain('containment.mjs');
    expect(script).toContain('RESTORE_DRILL_REFUSED');
    const guard = script.indexOf('isolatedDatabaseProblems(process.env');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(script.indexOf("await import('../packages/db/dist/index.js')"));
    expect(guard).toBeLessThan(
      script.indexOf("await import('../apps/api/dist/modules/ops/backup.js')"),
    );
    expect(guard).toBeLessThan(script.indexOf('const prisma = new PrismaClient'));
  });
});
