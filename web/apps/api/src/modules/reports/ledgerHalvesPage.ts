import {
  crystalPage,
  fieldsOf,
  headingOf,
  printed,
  type CrystalPage,
  type HalfLine,
} from './crystalPage.js';
import { LIST_FORMS } from './listForms.js';

/** The balances of the page: at the head of both halves, under them, and the account's own at the end. */
export interface HalvesBalances {
  opening: { amount: number; fine: number };
  /** The closing line under each half; the amount and weight that the layout has no field for are left out by it. */
  jma: { fine: number; amount: number };
  udr: { fine: number; amount: number };
  closing: { amount: number; fine: number };
}

const jamaUdhar = (v: number): string => (v > 0 ? 'Jama' : 'Udhar');

/** The heading of the ledgers with a Jama and an Udhar side: the opening stands on its own side, a zero on both. */
export function halvesHeading(
  r: { company: { name: string; address: string }; title: string; account: { acCode: string } },
  name: string,
): Record<string, string> {
  return { ...headingOf(r.company, r.title), acCode: r.account.acCode, name };
}

/**
 * The opening figures. `signed`: how the layout prints an Udhar opening, with its minus sign or (LedrInOut, whose stored
 * format is NotNegative) without.
 */
export function openingFields(
  opening: { amount: number; fine: number },
  signed: boolean,
): Record<string, number | undefined> {
  const udr = (v: number) => (v > 0 ? undefined : signed ? v : Math.abs(v));
  return {
    opFineJma: opening.fine < 0 ? undefined : opening.fine,
    opAmtJma: opening.amount < 0 ? undefined : opening.amount,
    opFineUdr: udr(opening.fine),
    opAmtUdr: udr(opening.amount),
  };
}

/** The end of the page: the closing line of both sides, then "Net Fine Balance" and "Closing Balance". */
export const closingFields = (b: HalvesBalances): Record<string, unknown> => ({
  fineJma: b.jma.fine,
  amtJma: b.jma.amount,
  fineUdr: b.udr.fine,
  amtUdr: b.udr.amount,
  clFine: Math.abs(b.closing.fine),
  clFineSide: jamaUdhar(b.closing.fine),
  clAmt: Math.abs(b.closing.amount),
  clAmtSide: jamaUdhar(b.closing.amount),
});

/** The band and values of one line of a half. */
export interface SideLine {
  /** `Item`, `Line` or `Total`: the end of the band's name in the layout. */
  band: 'Item' | 'Line' | 'Total';
  kind: string;
  values: Record<string, unknown>;
}

/**
 * A ledger of two halves, drawn from its Crystal file (U433). On the desktop each half is a report of its own and its
 * lines run down independently; here a line of the left half shares a row with one of the right, so that a page can end
 * between two rows. The lines of the Udr half are a hair higher in the files, which the rows take for both.
 */
export function halvesHtml(input: {
  report: string;
  title: string;
  heading: Record<string, string>;
  balances: HalvesBalances;
  signedOpening: boolean;
  jma: SideLine[];
  udr: SideLine[];
}): string {
  const page: CrystalPage = crystalPage(LIST_FORMS[input.report]!, undefined, true);
  const half = (side: 'Jma' | 'Udr', l: SideLine | undefined): HalfLine | undefined =>
    l && {
      band: `${side.toLowerCase()}${l.band}`,
      value: fieldsOf(l.values),
      half: side,
      kind: l.kind,
    };
  const rows = Array.from({ length: Math.max(input.jma.length, input.udr.length) }, (_, i) =>
    page.pair(half('Jma', input.jma[i]), half('Udr', input.udr[i])),
  );
  const opening = Object.fromEntries(
    Object.entries(openingFields(input.balances.opening, input.signedOpening)).map(([k, v]) => [
      k,
      v === undefined ? '' : printed(v, k.startsWith('opFine') ? '3' : '2'),
    ]),
  );
  const room = page.pair(undefined, undefined, 45);
  return page.html({
    title: input.title,
    heading: { ...input.heading, ...opening },
    body: `${room}${rows.join('')}${room}${page.line(
      'closing',
      fieldsOf(closingFields(input.balances)),
      { kind: 'closing' },
    )}`,
    template: input.report,
  });
}
