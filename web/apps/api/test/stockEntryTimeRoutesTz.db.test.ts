// B131 (WP-X3F) over HTTP with the API process in India Standard Time, as the Windows and Mac machines run. The
// suite pins TZ=UTC (vitest.config.ts), so this file moves the process before anything builds a Date; Node re-reads TZ.
process.env.TZ = 'Asia/Kolkata';
import { stockEntryTimeRoutesSuite } from './support/stockEntryTimeRoutesSuite.js';

stockEntryTimeRoutesSuite('stock-entry-routes-ist', 'stock-entry-other-ist', 'Asia/Kolkata');
