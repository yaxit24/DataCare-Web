// B37 (WP-X3) balance-label cut-off, API process in India Standard Time, as the Windows and Mac machines run. The
// suite pins TZ=UTC (vitest.config.ts), so this file moves the process before anything builds a Date; Node re-reads
// TZ. The business wall clock is read through Intl in the business zone, so the cut-off is identical to the UTC run.
process.env.TZ = 'Asia/Kolkata';
import { accountBalanceCutoffSuite } from './support/accountBalanceCutoffSuite.js';

accountBalanceCutoffSuite('acct-bal-cutoff-ist', 'Asia/Kolkata');
