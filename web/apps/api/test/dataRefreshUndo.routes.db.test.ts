import { dataRefreshUndoRouteSuite } from './support/dataRefreshUndoSuite.js';

/** The Data Refresh repair, undo and check write sets over HTTP, with the API process in UTC (the suite default). */
dataRefreshUndoRouteSuite('refresh-undo-utc', 'refresh-undo-utc-oth');
