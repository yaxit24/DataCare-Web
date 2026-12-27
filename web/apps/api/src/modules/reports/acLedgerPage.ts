import type { CashBankPrintFigures } from './cashBankOutput.js';
import { crystalPage, fieldsOf, headingOf } from './crystalPage.js';
import { dmy } from './ledgerFinePrints.js';
import { LIST_FORMS } from './listForms.js';

/**
 * The page of AcLedger.rpt. Section5 is the account; Section4 the opening in Debit (not above 0) and Credit (not below 0);
 * Section6 a line, not printed when its Debit and Credit are both 0, with IT_DESC below it (Section8) when it has one;
 * Section10 @BalDiff in Debit when it is not below 0, in Credit when it is not above 0, and as the balance with its side.
 */
export function acLedgerPage(input: {
  company: { name: string; address: string };
  title: string;
  account: string;
  figures: CashBankPrintFigures;
}): string {
  const { figures: fig, title } = input;
  const page = crystalPage(LIST_FORMS.AcLedger!, undefined, true);
  const op = fig.openingNet;
  const bal = fig.balDiff;
  const side = (v: number, dr: boolean, cr: boolean) => ({
    dr: dr ? Math.abs(v) : undefined,
    cr: cr ? Math.abs(v) : undefined,
  });
  const line = (name: string, values: Record<string, unknown>, kind = name) =>
    page.line(name, fieldsOf(values), { kind });
  const body = [
    line('account', { name: input.account }),
    line('opening', side(op, op <= 0, op >= 0)),
    ...fig.lines.flatMap((l) => [
      l.drAmt + l.crAmt === 0
        ? ''
        : line('line', {
            type: l.vchType,
            vchNo: l.vchNo,
            date: l.date ? dmy(l.date) : '',
            name: l.party,
            dr: l.drAmt,
            cr: l.crAmt,
            balance: l.balAmt,
            side: l.side,
          }),
      l.desc ? line('desc', { desc: l.desc }) : '',
    ]),
    line('total', { dr: fig.drTotal, cr: fig.crTotal }, 'transaction-total'),
    line('closing', {
      ...side(bal, bal >= 0, bal <= 0),
      balance: Math.abs(bal),
      side: bal < 0 ? 'Dr' : 'Cr',
    }),
  ];
  return page.html({
    title,
    heading: headingOf(input.company, title),
    body: body.join(''),
    template: 'AcLedger',
  });
}
