process.env.TZ = 'Asia/Kolkata';
import { salesOrderRefreshSuite } from './support/accountRefreshSalesOrderSuite.js';
salesOrderRefreshSuite('acct-refresh-so-tz');
