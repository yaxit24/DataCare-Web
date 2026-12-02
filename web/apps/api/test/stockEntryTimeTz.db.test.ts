// B131 (WP-X3F) with the API process in India Standard Time, as the Windows and Mac machines run. The suite pins
// TZ=UTC (vitest.config.ts), so this file moves the process before anything builds a Date; Node re-reads TZ.
process.env.TZ = 'Asia/Kolkata';
import { stockEntryTimeSuite } from './support/stockEntryTimeSuite.js';

stockEntryTimeSuite('stock-entry-time-ist', 'Asia/Kolkata');
