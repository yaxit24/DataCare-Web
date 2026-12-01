// B37/B41 (WP-X3) with the API process in UTC, as production servers run (the suite pins TZ=UTC, vitest.config.ts).
import { businessClockSuite } from './support/businessClockSuite.js';

businessClockSuite('business-clock-utc', 'UTC');
