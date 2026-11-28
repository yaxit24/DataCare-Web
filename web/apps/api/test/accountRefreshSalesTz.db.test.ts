process.env.TZ = 'Asia/Kolkata';
import { salesRefreshSuite } from './support/accountRefreshSalesSuite.js';
salesRefreshSuite('acct-refresh-sale-tz');
