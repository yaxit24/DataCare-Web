// B37 (WP-X3) balance-label cut-off, API process in UTC, as production servers run (the suite pins TZ=UTC,
// vitest.config.ts). The business wall clock is read through Intl in the business zone, so the cut-off is the same
// whatever zone the process runs in; this file proves it under UTC.
import { accountBalanceCutoffSuite } from './support/accountBalanceCutoffSuite.js';

accountBalanceCutoffSuite('acct-bal-cutoff-utc', 'UTC');
