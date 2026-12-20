import { stockRefreshApplySuite } from './support/stockRefreshApplySuite.js';

/** The Data Refresh Stock apply against the isolated database, with the API process in UTC (the suite default). */
stockRefreshApplySuite('stock-apply-utc', 'stock-apply-utc-other');
