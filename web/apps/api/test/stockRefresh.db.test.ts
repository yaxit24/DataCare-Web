import { stockRefreshSuite } from './support/stockRefreshSuite.js';

/** The Data Refresh Stock check against the isolated database, with the API process in UTC (the suite default). */
stockRefreshSuite('stock-refresh-utc', 'stock-refresh-utc-other');
