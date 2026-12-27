/**
 * `1,000.00` in a number box. The screens read a box with `Number()`, which takes a grouped number for no number at all:
 * a rate pasted from a spreadsheet counted as 0 and the line was sold for nothing (B402). The desktop's `Val()` reads it as
 * 1. So the grouping never gets into the box: what is typed or pasted there is the plain number, and it is seen at once.
 */
const GROUPED = /^-?(\d{1,3}(,\d{2,3})*,\d{3}|\d+)(\.\d*)?$/;

/**
 * What goes into a number box instead of `text`; null leaves the text as it is. A comma typed on its own is dropped; a
 * pasted number loses its grouping, the blanks around it and the rupee sign.
 */
export function numberInsertion(text: string): string | null {
  if (text === ',') return '';
  const plain = text.replace(/^[\s₹]+|[\s]+$/g, '');
  if (!GROUPED.test(plain)) return null;
  const clean = plain.replaceAll(',', '');
  return clean === text ? null : clean;
}

const NUMBER_CAPTION =
  /[₹%]|(Wt|Amt|Amount|Rate|Pcs|Fine|Touch|Kasar)\b|\b(Round Off|Cash Paid|Adjustment|Days)\b/;

/** Whether the caption of a box (its label or name) is one of a number. */
export const isNumberCaption = (caption: string): boolean => NUMBER_CAPTION.test(caption);

/** A number box: one that says so, one that stands right as the figures of a grid do, or one with a number's caption. */
export function isNumberBox(box: HTMLInputElement): boolean {
  if (box.type !== 'text' && box.type !== 'number') return false;
  if (box.type === 'number' || box.inputMode === 'decimal' || box.inputMode === 'numeric')
    return true;
  if (getComputedStyle(box).textAlign === 'right') return true;
  const caption = box.closest('.field')?.querySelector('label')?.textContent ?? '';
  return isNumberCaption(caption) || isNumberCaption(box.getAttribute('aria-label') ?? '');
}
