// A non-UTC server: the suite pins TZ=UTC (vitest.config.ts), so this file moves the process to India Standard Time
// before anything builds a Date. Node re-reads TZ when it changes.
process.env.TZ = 'Asia/Kolkata';

import { stockRefreshAreasSuite } from './support/stockRefreshAreasSuite.js';
import { stockRefreshLiteSuite } from './support/stockRefreshLiteSuite.js';

/** The same Lite Stock check with the API process in Asia/Kolkata: no result may depend on the server's zone. */
stockRefreshLiteSuite('stock-refresh-lite-ist');
/** The hand-derived fixture for each area, in Asia/Kolkata. */
stockRefreshAreasSuite('stock-refresh-areas-ist');
