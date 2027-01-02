import { dataRefreshUndoCommandSuite } from './support/dataRefreshUndoSuite.js';

/** The Data Refresh repair, undo and check write sets through the server command, with the API process in UTC (the suite default). */
dataRefreshUndoCommandSuite('refresh-undo-utc', 'refresh-undo-utc-oth');
