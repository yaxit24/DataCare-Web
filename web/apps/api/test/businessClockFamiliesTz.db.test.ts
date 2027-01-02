// A server east of UTC: move the process to India Standard Time before anything builds a Date.
process.env.TZ = 'Asia/Kolkata';
import { businessClockFamiliesSuite } from './support/businessClockFamiliesSuite.js';

businessClockFamiliesSuite('business-clock-ist');
