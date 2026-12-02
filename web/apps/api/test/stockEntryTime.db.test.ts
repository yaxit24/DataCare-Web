// B131 (WP-X3F) with the API process in UTC, as production servers run (the suite pins TZ=UTC, vitest.config.ts).
import { stockEntryTimeSuite } from './support/stockEntryTimeSuite.js';

stockEntryTimeSuite('stock-entry-time-utc', 'UTC');
