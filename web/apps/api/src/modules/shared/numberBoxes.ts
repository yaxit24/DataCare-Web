/**
 * The number boxes every voucher line shares. The screens send a word in one of them as 0, as the desktop's `Val()` reads
 * it; anything else that posts a voucher gets the box and the line named. Without this, `Number('abc')` went on as 0 or as
 * NaN, which saved a line without its weight or ended in a server fault.
 */
const NUMBER_BOXES: Record<string, string> = {
  pcs: 'Pcs',
  grossWt: 'GrWt',
  netWt: 'NetWt',
  lessWt: 'LsWt',
  fineWt: 'Fine',
  touch: 'Touch',
  rate: 'Rate',
  fineRate: 'Fine Rate',
  settleCrFine: 'Cr Fine',
  settleDrFine: 'Dr Fine',
  settleCrAmt: 'Cr Amt',
  settleDrAmt: 'Dr Amt',
  taxRatePct: 'Tax %',
  vchSrno: 'Tag serial',
};
const isNumber = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === 'number' ? Number.isFinite(value) : false) ||
  (typeof value === 'string' && Number.isFinite(Number(value.trim())));

/** The refusal for the first number box of a voucher that holds something else, or null. */
export function numberBoxRefusal(body: unknown): string | null {
  const inside = (value: unknown, where: string): string | null => {
    if (!value || typeof value !== 'object') return null;
    for (const [key, part] of Object.entries(value)) {
      if (Array.isArray(part)) {
        for (const [i, row] of part.entries()) {
          const found = inside(row, `, line ${i + 1}`);
          if (found) return found;
        }
      } else if (NUMBER_BOXES[key] && !isNumber(part)) {
        return `${NUMBER_BOXES[key]}${where}: "${String(part).slice(0, 20)}" is not a number. Nothing was saved.`;
      } else {
        const found = inside(part, where);
        if (found) return found;
      }
    }
    return null;
  };
  return inside(body, '');
}
