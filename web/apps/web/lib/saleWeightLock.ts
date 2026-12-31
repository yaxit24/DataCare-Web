import { saleRowTagged } from './saleLineEdit';

/**
 * B386, CO_SET_NEW.SL_NWT_LOCK on Sales and Sales Quotation (one desktop form, TR_SALE). Under 'Y' the cell editor of
 * GrWt, LsWt, NetWt (cols 12-14, TR_SALE.cs:9297-9306), Mrp (col 30, :9261-9268; five named registrations are
 * spared, which the web does not carry) and LDisc%, LDiscAmt (cols 31-32, :9269-9278) is read-only, but only on a row with a tag (`mSG[Row, 1] != ""`) and only for a user who is not an
 * administrator (`MCo_UserType != "A"`, LOGIN_CATG, MS_LOGIN.cs:569). Col 33 NtLbrAmt is locked as well; the web grid
 * has no such cell. Ctrl+I opens only cols 3 and 11 (:11814-11822), so these stay locked. Screen only: the desktop's
 * Save reads MsSlNwtLock nowhere, so a request with other figures is not refused.
 */
export const SALE_WEIGHT_LOCK_FIELDS = [
  'grossWt',
  'lessWt',
  'netWt',
  'mrp',
  'discountPct',
  'discountAmount',
] as const;
export type SaleWeightLockField = (typeof SALE_WEIGHT_LOCK_FIELDS)[number];
const LOCKABLE: ReadonlySet<string> = new Set(SALE_WEIGHT_LOCK_FIELDS);

/** The lock the form works with: the setting is on and the session is not an administrator's. */
export const saleWeightLockOn = (settingOn: boolean, isAdmin: boolean): boolean =>
  settingOn && !isAdmin;

/** Whether `field` of `row` is read-only under a lock that is `on` (see `saleWeightLockOn`). */
export const saleCellWeightLocked = (
  on: boolean,
  row: { tagNo?: string },
  field: string,
): boolean => on && LOCKABLE.has(field) && saleRowTagged(row);

/** The input attributes of a cell: read-only with the reason, or nothing. */
export function saleWeightLockProps(
  on: boolean,
  row: { tagNo?: string },
  field: string,
): { readOnly?: true; 'aria-readonly'?: true; title?: string } {
  return saleCellWeightLocked(on, row, field)
    ? {
        readOnly: true,
        'aria-readonly': true,
        title: 'Locked on a tagged row by company setting SL_NWT_LOCK',
      }
    : {};
}

/** The locked fields of a row, for a grid that takes a list (ExtendedBodyCells `readOnlyFields`). */
export const saleWeightLockedFields = (
  on: boolean,
  row: { tagNo?: string },
): readonly SaleWeightLockField[] => (on && saleRowTagged(row) ? SALE_WEIGHT_LOCK_FIELDS : []);
