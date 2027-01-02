import { businessClockFamiliesSuite } from './support/businessClockFamiliesSuite.js';

// The process zone of the production servers (vitest.config.ts pins TZ=UTC).
businessClockFamiliesSuite('business-clock-utc');
