/**
 * Label print readiness (G29, WP-P5): the geometry that decides whether a tag label survives a real label printer. Pure
 * functions, no database and no markup.
 *
 * - Text: a value that fits its Crystal box prints at the file's font size; a longer one is set just small enough to fit.
 * - Barcode and QR: a thermal printer prints whole dots. Bars that fall between dots come out one dot too wide or too
 *   narrow and do not scan at 203 dpi, so every bar edge is placed on the printer's own dot grid.
 */

/** Code39 element patterns (9 elements/char: bar,space,… ; 'w'=wide 'n'=narrow). Scannable by any reader. */
export const CODE39: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '*': 'nwnnwnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
};

/** Helvetica / Helvetica-Bold AFM advance widths in 1/1000 em (Arial copies them), for the characters of a label. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const widths = (
  upper: number[],
  lower: number[],
  other: Record<string, number>,
): Record<string, number> => ({
  ...Object.fromEntries([...'0123456789'].map((d) => [d, 556])),
  ...Object.fromEntries([...LETTERS].map((c, i) => [c, upper[i]!])),
  ...Object.fromEntries([...LETTERS.toLowerCase()].map((c, i) => [c, lower[i]!])),
  ...other,
});
const ARIAL = widths(
  [
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667,
    611, 722, 667, 944, 667, 667, 611,
  ],
  [
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
    278, 556, 500, 722, 500, 500, 500,
  ],
  { '-': 333, '/': 278, '.': 278, ',': 278, ':': 278, ' ': 278, '(': 333, ')': 333, '&': 667 },
);
const ARIAL_BOLD = widths(
  [
    722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667,
    611, 722, 667, 944, 667, 667, 611,
  ],
  [
    556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
    333, 611, 556, 778, 556, 556, 500,
  ],
  { '-': 333, '/': 278, '.': 278, ',': 278, ':': 333, ' ': 278, '(': 333, ')': 333, '&': 722 },
);

/** The printed width of a text in ems; an unlisted character counts as a wide one. */
export function textEm(text: string, bold = false): number {
  const table = bold ? ARIAL_BOLD : ARIAL;
  return [...text].reduce((sum, ch) => sum + (table[ch] ?? 778), 0) / 1000;
}

/** At 3.5 pt a 203 dpi printer has 7 dots for a capital, the least that can be read: a longer text is cut, as on the desktop. */
export const MIN_FONT_PT = 3.5;

/**
 * U283: the font size that shows the whole text in `width` twips. The Crystal size when it fits (`ORG00014` at Arial 9 bold
 * is 45.5 of 48 pt, `WF-1-8-desk.png`), else just small enough, in tenths of a point.
 */
export function fitFontSize(text: string, size: number, bold: boolean, width: number): number {
  const em = textEm(text, bold);
  const room = (width / 20) * 0.97; // twips to points, a little room for the renderer's rounding
  if (em * size <= room) return size;
  return Math.max(MIN_FONT_PT, Math.floor((room / em) * 10) / 10);
}

/** The label printers sold are 203 dpi (8 dots/mm) or 300 dpi (12 dots/mm). 203 is the usual one and the default. */
export type LabelDpi = 203 | 300;
export const labelDpi = (raw: unknown): LabelDpi => (Number(raw) === 300 ? 300 : 203);

/** One dot in CSS pixels (1/96 inch). */
export const dotPx = (dpi: LabelDpi): number => 96 / dpi;
export const twipsToPx = (twips: number): number => twips / 15;

/** Characters Code 39 has; the desktop's tag numbers are upper case. */
export const code39Text = (tagNo: string): string =>
  `*${tagNo.toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '')}*`;

/**
 * The bars of `*TAG_NO*` in whole dots. The desktop draws them with the "Free 3 of 9 Extended" font at 17 pt, 0.407 pt a
 * module: 1.15 dots at 203 dpi, 1.70 at 300. The web takes the widest whole-dot module that fits the 1,575-twip box: the
 * narrow element as many dots as possible, then the wide one from 3 times it down to 2 times it (Code 39 allows 2 to 3).
 */
export function code39Dots(
  tagNo: string,
  boxTwips: number,
  dpi: LabelDpi,
): { bars: Array<[start: number, width: number]>; total: number; narrow: number; wide: number } {
  const text = code39Text(tagNo);
  const room = Math.floor((boxTwips * dpi) / 1440);
  // A character is 6 narrow and 3 wide elements and one narrow gap; the last gap is not printed.
  const totalOf = (n: number, w: number) => text.length * (7 * n + 3 * w) - n;
  let narrow = 1;
  let wide = 2;
  search: for (let n = 4; n >= 1; n -= 1)
    for (let w = 3 * n; w >= 2 * n; w -= 1)
      if (totalOf(n, w) <= room) {
        narrow = n;
        wide = w;
        break search;
      }
  const bars: Array<[number, number]> = [];
  let x = 0;
  for (const ch of text) {
    [...CODE39[ch]!].forEach((element, i) => {
      const w = element === 'w' ? wide : narrow;
      if (i % 2 === 0) bars.push([x, w]);
      x += w;
    });
    x += narrow;
  }
  return { bars, total: totalOf(narrow, wide), narrow, wide };
}

/**
 * How far each bar edge is drawn inside its dots. Some print paths fill every dot a shape touches and others only the dots
 * whose centre it covers; an edge exactly on a dot boundary gives one dot more or less by rounding error. A quarter dot
 * inside, both give the same dots.
 */
export const BAR_INSET_DOTS = 0.25;

/** The printer dot nearest to a position from the page's left (or top) edge, in twips. */
export const nearestDot = (twips: number, dpi: LabelDpi): number =>
  Math.floor((twips * dpi) / 1440 + 0.5);

/** The per-device position adjustment (mm, right and down positive), kept to one decimal and to 60 mm. */
export const MAX_SHIFT_MM = 60;
export function shiftMm(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  const kept = Math.min(MAX_SHIFT_MM, Math.max(-MAX_SHIFT_MM, value));
  return Number(kept.toFixed(1)) || 0;
}
export const mmToTwips = (mm: number): number => (mm * 1440) / 25.4;

/** Fill pages from the top, as Crystal does with sections kept together: a label that does not fit starts the next page. */
export function paginate<T extends { height: number }>(labels: T[], room: number): T[][] {
  const pages: T[][] = [];
  let used = 0;
  for (const label of labels) {
    if (!pages.length || used + label.height > room) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1]!.push(label);
    used += label.height;
  }
  return pages;
}
