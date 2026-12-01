import { stockWriterSuite } from './support/stockRefreshWritersSuite.js';

/** The web sale and purchase writers against the desktop's stock builders, API process in UTC (the suite default). */
stockWriterSuite('stock-writer-utc');
