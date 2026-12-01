// A non-UTC server: the suite pins TZ=UTC (vitest.config.ts), so this file moves the process to India Standard Time
// before anything builds a Date. Node re-reads TZ when it changes.
process.env.TZ = 'Asia/Kolkata';

import { stockWriterSuite } from './support/stockRefreshWritersSuite.js';

/** The same writers with the API process in Asia/Kolkata: the stored times must not move with the server's zone. */
stockWriterSuite('stock-writer-ist');
