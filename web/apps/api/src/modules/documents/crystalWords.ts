import { round } from '@datacare/core';

const ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Crystal `ToWords(x, 0)`: the whole number in English words, thousand/million grouping. */
export function crystalToWords(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return 'zero';
  const below100 = (k: number) =>
    k < 20 ? ONES[k]! : `${TENS[Math.floor(k / 10)]}${k % 10 ? `-${ONES[k % 10]}` : ''}`;
  const below1000 = (k: number) =>
    k >= 100
      ? `${ONES[Math.floor(k / 100)]} hundred${k % 100 ? ` ${below100(k % 100)}` : ''}`
      : below100(k);
  const scales: Array<[number, string]> = [
    [1e9, 'billion'],
    [1e6, 'million'],
    [1e3, 'thousand'],
  ];
  let rest = n;
  const parts: string[] = [];
  for (const [size, name] of scales) {
    const count = Math.floor(rest / size);
    if (count) parts.push(`${below1000(count)} ${name}`);
    rest %= size;
  }
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/**
 * `@WordRuppes` of the GST bills (SalesBillA4.xml:741, PurcBillA4Gst.xml:591): "Rupees :", crores, lakhs, the rest and the
 * paise, in capitals. The formula keeps the count of the crores when no lakh follows (2,00,50,000 reads TWO CRORES TWO
 * LAKHS); the web says the amount.
 */
export function rupeesLine(amount: number): string {
  const paise = Math.max(0, round(amount * 100, 0)); // the formula tests every part with > 0
  let rest = Math.floor(paise / 100);
  let line = 'Rupees :';
  const crores = Math.floor(rest / 10000000);
  if (crores) line += ` ${crystalToWords(crores)} crore${crores > 1 ? 's' : ''}`;
  rest %= 10000000;
  const lakhs = Math.floor(rest / 100000);
  if (lakhs) line += ` ${crystalToWords(lakhs)} lakhs`;
  rest %= 100000;
  if (rest > 0) line += ` ${crystalToWords(rest)}`;
  if (paise % 100 > 0) line += ` and ${crystalToWords(paise % 100)} paisa`;
  return `${line} only`.toUpperCase();
}
