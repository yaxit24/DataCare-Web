/**
 * N49 (G24): the one check every database test makes before it touches a database.
 *
 * The implementation lives in `scripts/lib/isolated-database.mjs` so that the tests and the restore drill
 * (`scripts/restore-drill.mjs`) ask exactly the same question: a loopback host, the isolated port
 * (`PARITY_TEST_PORT`, never the application's 5433), the same database in the owner and runtime URLs (the one
 * `scripts/parity-test-env.mjs` created), and the runtime URL logging in as `app_user`.
 *
 * `test/globalSetup.ts` checks this once, together with the server's system identifier and the runtime role's
 * real flags, before it enables the database tests. Each database test also calls
 * `assertIsolatedTestDatabase()` in its setup, so a file run outside the suite cannot slip past.
 * `test/isolatedDatabase.test.ts` fails on a test that compares the port literally instead.
 */
export {
  DEFAULT_ISOLATED_DATABASE_PORT,
  assertIsolatedTestDatabase,
  isolatedDatabasePort,
  isolatedDatabaseProblems,
} from '../../../../scripts/lib/isolated-database.mjs';
