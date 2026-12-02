// B131 (WP-X3F) over HTTP with the API process in UTC, as production servers run (the suite pins TZ=UTC,
// vitest.config.ts).
import { stockEntryTimeRoutesSuite } from './support/stockEntryTimeRoutesSuite.js';

stockEntryTimeRoutesSuite('stock-entry-routes-utc', 'stock-entry-other-utc', 'UTC');
