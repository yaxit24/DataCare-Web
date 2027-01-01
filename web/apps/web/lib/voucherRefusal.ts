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
  /**
   * B393: false while the session's rights are not known (still loading, or the /me read failed). Then the right is not
   * checked here: the question is asked and the route decides, so one lost answer never shows an administrator
   * "You Have No Rights.....".
   */
  rightsKnown?: boolean;
  /**
   * The loaded voucher's own USER_DELETE flag (`UsDelete`, B393): the voucher reads return it as `userDelete`, the
   * override the delete route honours for a user without the form's right (G22). Read it with `deleteFactsOf`.
   */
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
    canDelete: facts.rightsKnown === false || facts.canDelete,
    userDelete: facts.userDelete === true,
  });
}

/** B393: the Lock Date and USER_DELETE a voucher read returns (`lockDate`, `userDelete`), for `DeleteFacts`. */
export function deleteFactsOf(view: unknown): { lockDate: string; userDelete: boolean } {
  const v = (view ?? {}) as { lockDate?: unknown; userDelete?: unknown };
  return {
    lockDate: typeof v.lockDate === 'string' ? v.lockDate : '',
    userDelete: v.userDelete === true,
  };
}

/**
 * The facts of a loaded voucher's Delete from the form's rights (`usePrintGate` or `useFormRights`), the date box and the
 * voucher read.
 */
export function deleteFactsFor(
  rights: { canDelete: boolean; rightsKnown?: boolean; known?: boolean },
  vchDate: string,
  view: unknown,
): DeleteFacts {
  return {
    canDelete: rights.canDelete,
    rightsKnown: rights.rightsKnown ?? rights.known,
    vchDate,
    ...deleteFactsOf(view),
  };
}

/** No voucher is loaded: nothing to check but the right. */
export const NO_DELETE_FACTS = { lockDate: '', userDelete: false } as const;

/**
 * U493 (decided by the Mac, 1 Jan 2027): the delete question of an order whose advance is in a bill names the bill and the
 * amount. The desktop asks the plain question (TR_SALE_ORD.cs:9696) and deletes; so does the web.
 */
export function orderDeleteQuestion(view: unknown): string {
  const bills = (view as { advanceInBills?: Array<{ bill: string; amount: number }> } | null)
    ?.advanceInBills;
  if (!bills?.length) return DELETE_QUESTION;
  const named = bills.map(
    (b) =>
      `${b.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in bill ${b.bill}`,
  );
  return `The advance of this order is used: ${named.join(', ')}.\n\n${DELETE_QUESTION}`;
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

/** The first step of a Sales Order's Delete, with the order's own question (U493). */
export const confirmOrderDelete = (
  facts: DeleteFacts,
  view: unknown,
  refuse: (message: string) => void,
): boolean => confirmVoucherDelete(facts, refuse, undefined, orderDeleteQuestion(view));
