/**
 * Who runs the service, as the law wants it named; the owner fills it in. There is no plan and no price: for now anybody can
 * create a shop and use it (owner decision, 2 Jan 2027). Payment comes later, and its plans and prices belong here then.
 */
export const OPERATOR: { name: string | null; address: string | null; email: string | null } = {
  name: null,
  address: null,
  email: null,
};

/** The day of the text of /terms and /privacy. Change it with the text: each sign-up keeps which one was accepted. */
export const TERMS_DATE = '2027-01-02';
