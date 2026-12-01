// B37/B41 (WP-X3) with the API process in India Standard Time, as the Windows and Mac machines run. The suite pins
// TZ=UTC (vitest.config.ts), so this file moves the process before anything builds a Date; Node re-reads TZ.
process.env.TZ = 'Asia/Kolkata';
import { businessClockSuite } from './support/businessClockSuite.js';

businessClockSuite('business-clock-ist', 'Asia/Kolkata');
