'use client';
import { ApiError, get } from './api';
import { DELETE_QUESTION, DELETE_RIGHTS_MESSAGE } from './cashBankEntry';
import { voucherDeleteRefusal } from './voucherRefusal';
import { useFormRights } from './formRights';
import type { VoucherIdentity } from '../components/VoucherList';

/**
 * The Cash/Bank Delete in the desktop's order (TR_CASH.cs:3207-3215): the Lock Date, then the delete right, and only then
 * "Are You Sure To Delete This Voucher now?". The loaded voucher's own facts come from the voucher read (the Lock Date and
 * the voucher's USER_DELETE flag, as DISPLAY_DATA loads them, :2765-2766); the right is the session's USER_SET.FRM_DELETE
 * for the form (`UserDelete`, :2384), each of the four menus under its own. The route decides again on the request: this only says the desktop's words first.
 *
 * On any form whose delete reads these three facts; Contra Entry: TR_CONTRA.cs:2951-2959. */
export function useVoucherDelete(form: string, endpoint: string, book: string) {
  const { canDelete, known: rightsKnown } = useFormRights(form);

  /**
   * What a delete shows for a voucher whose facts are known, or null when it may go on to the question. B394 (as B393 on
   * the six voucher screens): while the rights are not known (a lost /me answer) the right is not checked: the question
   * is asked and the route decides.
   */
  const refusal = (voucher: { lockDate: string; vchDate: string; userDelete: boolean }) =>
    voucherDeleteRefusal({ ...voucher, canDelete, rightsKnown });

  /** What the screen shows for a delete the route refused: the desktop's text, never an error class name. */
  const errorText = (e: unknown): string => {
    if (!(e instanceof ApiError)) return 'delete failed';
    if (e.status === 403 && e.body?.error === 'forbidden') return DELETE_RIGHTS_MESSAGE;
    return e.body?.message || e.body?.error || e.message;
  };

  /**
   * The Recent vouchers' Delete. The list shows no voucher contents, so the voucher is read first and the same checks run
   * before anything is asked. Resolves true when the operator confirmed, or the text to show instead ('' when they said no).
   */
  const confirmListDelete = async (row: VoucherIdentity): Promise<true | string> => {
    let voucher: Record<string, unknown>;
    try {
      voucher = await get<Record<string, unknown>>(
        `${endpoint}/${encodeURIComponent(row.vchNo)}?coBook=${encodeURIComponent(row.coBook || book)}`,
      );
    } catch (e) {
      return errorText(e);
    }
    const refused = refusal({
      lockDate: String(voucher.lockDate ?? ''),
      vchDate: String(voucher.vchDate ?? ''),
      userDelete: voucher.userDelete === true,
    });
    if (refused) return refused;
    return window.confirm(DELETE_QUESTION) ? true : '';
  };

  return { canDelete, rightsKnown, refusal, errorText, confirmListDelete };
}
