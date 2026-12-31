import { DELETE_QUESTION, deleteRefusal } from './cashBankEntry';

/**
 * B377: what a voucher screen's Delete checks before it asks. Its refusal is the screen's `.msg.err` box, which the shell
 * pins to the top of the work area after a press of the bar's Delete or Print (lib/shellMessage.ts `isRefusalAction`).
 *
 * The desktop's BtnDelete_Click refuses with a box before "Are You Sure To Delete This Voucher now?" on every voucher form:
 * the Lock Date first, then the delete right (`UsDelete` the voucher's USER_DELETE, `UserDelete` the session's
 * USER_SET.FRM_DELETE), and only then the question (TR_SALE.cs:16124-16130, TR_PURC.cs:13424-13436, TR_SALE_RTN.cs:14941-14949,
 * TR_SALE_ORD.cs:9663-9676, TR_WH_SALE.cs:13515-13523, TR_CASH.cs:3207-3215). The route refuses again on the request.
 */
export interface DeleteFacts {
  /** The session's delete right for the form (lib/formRights). */
  canDelete: boolean;
  /** The loaded voucher's own USER_DELETE flag, where the read returns it. */
  userDelete?: boolean;
  /** The company's Lock Date and the voucher's date (yyyy-mm-dd), where the screen knows them. */
  lockDate?: string;
  vchDate?: string;
}

/** The refusal a Delete shows before any question, in the desktop's order, or null when it may ask. */
export function voucherDeleteRefusal(facts: DeleteFacts): string | null {
  return deleteRefusal({
    lockDate: facts.lockDate ?? '',
    vchDate: facts.vchDate ?? '',
    canDelete: facts.canDelete,
    userDelete: facts.userDelete === true,
  });
}

/**
 * The Delete's first step: a refusal goes to `refuse` and nothing is asked; otherwise the desktop's question is asked
 * (`ask`, window.confirm by default) and its answer returned.
 */
export function confirmVoucherDelete(
  facts: DeleteFacts,
  refuse: (message: string) => void,
  ask: (question: string) => boolean = (question) => window.confirm(question),
  question: string = DELETE_QUESTION,
): boolean {
  const refused = voucherDeleteRefusal(facts);
  if (refused) {
    refuse(refused);
    return false;
  }
  return ask(question);
}
