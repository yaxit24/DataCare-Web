import { stockRefreshAreasSuite } from './support/stockRefreshAreasSuite.js';
import { stockRefreshLiteSuite } from './support/stockRefreshLiteSuite.js';

/** The Stock check of every Lite voucher type against the isolated database, API process in UTC (the suite default). */
stockRefreshLiteSuite('stock-refresh-lite-utc');
/** A hand-derived fixture for each area other than Sales and Purchase, in UTC. */
stockRefreshAreasSuite('stock-refresh-areas-utc');
