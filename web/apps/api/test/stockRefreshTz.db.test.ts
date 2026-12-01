// A non-UTC server: the suite pins TZ=UTC (vitest.config.ts), so this file moves the process to India Standard Time
// before anything builds a Date. Node re-reads TZ when it changes.
process.env.TZ = 'Asia/Kolkata';

import { stockRefreshSuite } from './support/stockRefreshSuite.js';

/** The same Stock check with the API process in Asia/Kolkata: no result may depend on the server's zone. */
stockRefreshSuite('stock-refresh-ist', 'stock-refresh-ist-other');
