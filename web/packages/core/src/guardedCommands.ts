/**
 * The writes that carry an Idempotency-Key (N52, D18; docs/handbook/web/web-conditions.md). One table for both sides:
 * the API keeps a receipt for each of them and answers a repeated request from it, and the web client sends the key and
 * the same request again after an answer that never came.
 *
 * `status` is what the route answers on success. A create of a voucher, its change and its delete are all here: a lost
 * answer to any of them would otherwise save a second voucher, or tell the user that someone else changed it.
 */
export interface GuardedCommand {
  readonly method: 'POST' | 'PUT' | 'DELETE';
  /** The route's literal path as the API registers it (`:name` for a parameter). */
  readonly url: string;
  readonly status: number;
  /** The desktop menu(s) the route serves. */
  readonly menus: readonly string[];
}

const command = (
  method: GuardedCommand['method'],
  url: string,
  status: number,
  ...menus: string[]
): GuardedCommand => Object.freeze({ method, url, status, menus: Object.freeze(menus) });

/** A voucher or master with a create, and a change and a delete at `<one>/:<param>`. */
const family = (menus: string[], create: string, one = create, param = 'vchNo') => [
  command('POST', create, 201, ...menus),
  command('PUT', `${one}/:${param}`, 200, ...menus),
  command('DELETE', `${one}/:${param}`, 200, ...menus),
];

const RECEIPT = ['Transaction/Cash Received', 'Transaction/Bank Received'];
const PAYMENT = ['Transaction/Cash Payment', 'Transaction/Bank Payment'];

export const GUARDED_COMMANDS: readonly GuardedCommand[] = Object.freeze([
  // Owner decision 2B: the retail sale writes its linked URD purchase in the same transaction; a replayed save must
  // not post a second sale or a second purchase.
  ...family(['Transaction/Sales'], '/sales'),
  ...family(['Transaction/Wh Sales'], '/wholesale-sales'),
  ...family(['Transaction/Sales Order'], '/sales-orders'),
  ...family(['Transaction/Sales Return'], '/sales-returns'),
  ...family(['Transaction/Purchase'], '/purchases'),
  ...family(['Transaction/Purchase Rtn'], '/purchase-returns'),
  ...family(['Transaction/Approval Isu'], '/tour/issue', '/tour'),
  ...family(['Transaction/Approval Rtn'], '/tour/return'),
  ...family(['Transaction/Fine Jv Entry'], '/fine-jv'),
  ...family(['Transaction/Contra Entry'], '/contra'),
  ...family(RECEIPT, '/receipts'),
  ...family(RECEIPT, '/receipts/multi'),
  ...family(PAYMENT, '/payments'),
  ...family(PAYMENT, '/payments/multi'),
  // WP-02: Order Cancel (TR_SL_ORD_ADJ) refunds an advance; a replayed save must not refund it twice.
  ...family(['Other/Order Cancel'], '/order-cancel'),
  ...family(['Other/Stock Adjust'], '/stock/stock-adjust'),
  ...family(['Other/Tag Cancel'], '/stock/tag-cancel'),
  // WP-32: Tag Opening / Only Tag Entry (TR_TAG_OPBL) rewrites BAR_DATA/BAR_DETL/BAR_IDTL/MAIN_STOCK.
  ...family(['Master/Tag Opening', 'Transaction/Only Tag Entry'], '/stock/tag-opening'),
  command('PUT', '/stock/item-opening/type/:type', 200, 'Master/Item Opening'),
  command('DELETE', '/stock/item-opening/type/:type', 200, 'Master/Item Opening'),
  command('POST', '/ac-opbl', 200, 'Master/Party Opening'),
  command('DELETE', '/ac-opbl/:acCode', 200, 'Master/Party Opening'),
  command('POST', '/daily-rate', 201, 'Master/Daily Rate'),
  command('DELETE', '/daily-rate', 200, 'Master/Daily Rate'),
  ...family(['Master/Party'], '/masters/party-master', undefined, 'code'),
  ...family(['Master/Address'], '/masters/address-master', undefined, 'code'),
  ...family(['Master/Item'], '/masters/item-master', undefined, 'code'),
  // Exel Import of three masters: a retried import answers the first result instead of adding the sheet twice.
  command('POST', '/masters/party-master/excel-import', 200, 'Master/Party'),
  command('POST', '/masters/address-master/excel-import', 200, 'Master/Address'),
  command('POST', '/masters/item-master/excel-import', 200, 'Master/Item'),
  ...family(['Master/Group'], '/masters/group-master', undefined, 'code'),
  ...family(['Master/Product'], '/masters/product-master', undefined, 'code'),
  ...family(['Master/Tax'], '/masters/tax-master', undefined, 'code'),
  ...family(['Master/Employee'], '/masters/employee-master', undefined, 'code'),
  ...family(['Company/Books'], '/masters/books-master', undefined, 'code'),
  // Other → Data Import (UT_IMPORT Lite Soft): a retried import answers the first result instead of importing twice.
  command('POST', '/utilities/data-import/lite/apply', 200, 'Other/Data Import'),
]);

const matchers = GUARDED_COMMANDS.map((entry) => ({
  entry,
  parts: entry.url.split('/'),
  // A literal path wins over a parameter, as in the router: /tour/return/00001 is not /tour/:vchNo.
  literals: entry.url.split('/').filter((part) => !part.startsWith(':')).length,
})).sort((a, b) => b.literals - a.literals);

/** The guarded command a request belongs to, or undefined. `path` may carry a query. */
export function guardedCommandFor(method: string, path: string): GuardedCommand | undefined {
  const parts = path.split('?', 1)[0]!.split('/');
  return matchers.find(
    (m) =>
      m.entry.method === method.toUpperCase() &&
      m.parts.length === parts.length &&
      m.parts.every((part, i) => (part.startsWith(':') ? parts[i] !== '' : part === parts[i])),
  )?.entry;
}
