/**
 * The drawing of the app's icon (owner decision, 31 Dec 2026). `components/BrandMark.tsx` draws it on the screens;
 * `app/icon.svg`, the browser tab's icon, is the small one: `test/brand.test.ts` compares it with this and says what to write there.
 * The small one, for 32 px and less, has thicker lines and a simpler curl.
 */
export const BRAND = {
  from: '#2458B0',
  to: '#112C66',
  gold: '#EDBE5A',
  white: '#fff',
  /** The two white strokes, the same in both sizes. */
  strokes: [
    'M38.5 27.5C37 30.5 34.6 33 31.5 34.6 38 34.8 42 37 42 41c0 3.6-3.2 5.8-7 5.8-2.4 0-4.6-.8-6.2-2.2',
    'M18.6 34.5C16.6 46.5 24 56.5 35 56.5c4.4 0 8.4-1.3 11.6-3.8',
  ],
  normal: {
    width: 5.2,
    arc: 'M19.2 24C20.8 15.6 26.8 9.2 33.8 9.2 39.6 9.2 42 14 39.2 17.2 37.2 19.4 33.8 18.6 33.4 16',
  },
  small: { width: 6.6, arc: 'M18.8 24C20.4 14.6 26.6 8.4 34 8.4 41 8.4 43.4 14.6 39 18.4' },
} as const;

/** The whole drawing; `gradient` is the id of its background, one of its own for each drawing in a page. */
export function brandSvg(kind: 'normal' | 'small', gradient = 'g'): string {
  const { width, arc } = BRAND[kind];
  const strokes = BRAND.strokes.map((d) => `<path stroke="${BRAND.white}" d="${d}"/>`).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="${gradient}" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${BRAND.from}"/><stop offset="1" stop-color="${BRAND.to}"/></linearGradient></defs>` +
    `<rect width="64" height="64" rx="15" fill="url(#${gradient})"/>` +
    `<g transform="translate(32 32) scale(.93) translate(-32.6 -33)" fill="none" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">` +
    `<path stroke="${BRAND.gold}" d="${arc}"/>${strokes}</g></svg>`
  );
}
