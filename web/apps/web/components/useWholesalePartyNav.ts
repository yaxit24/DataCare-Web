import { useRef, useState } from 'react';
import type { Dispatch, KeyboardEvent, SetStateAction } from 'react';
import { get } from '../lib/api';
import type { VoucherState } from '../lib/wholesaleVoucher';
import type { LookupRow } from './LookupPicker';

/**
 * The cursor from the Party box of the Wh Sales form (TR_WH_SALE; shared by Rate Cut, Wh Quotation and Tour Sales,
 * TR_TOUR_SALE.cs:12362), U221.
 *
 * `tAcCode_KeyDown` (TR_WH_SALE.cs:14559) looks the typed code up and fills the party; a found party that is the
 * walk-in account sends the cursor to the party name (`tAcName.Focus()`, :14683-14686), any other to the grid, row 1,
 * the first cell: the TagNo of issue line 1 (:14687-14703). `tAcName_KeyDown` (:15802-15833) takes the name on to the
 * same cell. Which account is the walk-in comes from the lookup row (`isWalkIn`, the server's), not from a code here.
 */
export function useWholesalePartyNav(
  testId: string,
  setVoucher: Dispatch<SetStateAction<VoucherState>>,
) {
  /** The issue grid: the table the cursor is sent into. */
  const issueTable = useRef<HTMLTableElement>(null);
  /** `OldAcCode` (TR_WH_SALE.cs:12200, :14620): the party the voucher was loaded with or last resolved. */
  const oldAcCode = useRef('');
  const focusIssueLine = () => {
    const cell =
      issueTable.current?.querySelector<HTMLInputElement>(
        'input[aria-label="TagNo Issue line 1"]',
      ) ?? issueTable.current?.querySelector<HTMLInputElement>('tbody tr input:not([readonly])');
    cell?.focus();
    cell?.select();
  };
  /** The account the lookup last marked as the walk-in (the server holds its codes). */
  const [walkIn, setWalkIn] = useState('');
  const onPick = (row: LookupRow) => {
    if (row.isWalkIn === true) setWalkIn(String(row.code ?? '').trim());
    // Choosing another party fills its name and mobile (TR_WH_SALE.cs:14618-14623); the party the voucher already
    // holds keeps what it stored, so a reopened bill is not renamed by passing through the box.
    const code = String(row.code ?? '');
    if (code !== oldAcCode.current) {
      oldAcCode.current = code;
      setVoucher((v) => ({
        ...v,
        header: {
          ...v.header,
          acCode: code,
          acName: String(row.name ?? ''),
          mobile: String(row.AC_MOBILE ?? '').trim() || v.header.mobile,
        },
      }));
    }
    // Only while the cursor is still in the Party box: a pick that lands after an awaited lookup, or the resolve of a
    // typed code on leaving the box, must not pull the cursor back from where the operator went.
    if (document.activeElement?.id !== `${testId}-party`) return;
    if (row.isWalkIn === true) document.getElementById(`${testId}-party-name`)?.focus();
    else {
      // The Oth Wt Less box, where it shows, comes before the grid (TR_WH_SALE.cs:14643-14645).
      const box = document.getElementById(`${testId}-oth-wt-less`);
      if (box) box.focus();
      else focusIssueLine();
    }
  };
  /** Enter in the party name asks "Creat New Addres ?" (`ask`, :15758-15850; WHS-030), then goes to the grid. */
  const onNameKeyDown = (event: KeyboardEvent<HTMLInputElement>, ask?: () => void) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (ask) ask();
    else focusIssueLine();
  };
  /** The party of an opened voucher; its name may be typed when the lookup marks it as the walk-in. */
  const setOldCode = (code: string) => {
    oldAcCode.current = code;
    if (!code.trim()) return;
    void get<LookupRow[]>(`/lookup/accounts?q=${encodeURIComponent(code.trim())}&limit=5`)
      .then((rows) => {
        const row = (rows ?? []).find((r) => String(r.code ?? '').trim() === code.trim());
        if (row?.isWalkIn === true) setWalkIn(code.trim());
      })
      .catch(() => {});
  };
  const oldCode = () => oldAcCode.current;
  /**
   * The name of an account other than the walk-in 00045 cannot be typed (`tAcName_GotFocus`, TR_WH_SALE.cs:15740-15752);
   * Tour Sales has its own form.
   */
  const nameLocked = (acCode: string): boolean => {
    const code = acCode.trim();
    return testId !== 'tour-sale' && !!code && code !== walkIn;
  };
  return { issueTable, focusIssueLine, nameLocked, onPick, onNameKeyDown, setOldCode, oldCode };
}
