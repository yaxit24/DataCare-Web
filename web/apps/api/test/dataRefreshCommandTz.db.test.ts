// A non-UTC server: the suite pins TZ=UTC (vitest.config.ts), so this file moves the process to India Standard Time
// before anything builds a Date. Node re-reads TZ when it changes.
process.env.TZ = 'Asia/Kolkata';

import { dataRefreshUndoCommandSuite } from './support/dataRefreshUndoSuite.js';

/** The same write sets with the API process in Asia/Kolkata, where 1 December 2026 00:53 is still 30 November in UTC. */
dataRefreshUndoCommandSuite('refresh-undo-ist', 'refresh-undo-ist-oth');
