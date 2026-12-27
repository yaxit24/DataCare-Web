/**
 * Decimals as text and BigInt, never as a JavaScript number. SQL Server's 17-digit text of a float (1.2345678901234501e+007)
 * is a decimal with an exponent; it is read exactly and rounded half away from zero, as SQL Server's ROUND and a cast in
 * Postgres do.
 */
import { InventoryError } from './safe-output.mjs';

/** Decimals kept of an exact value. More than any float with a meaning in an amount or a weight has. */
const EXACT = 40;
/** The design's canonical value: numeric(38,10). It takes the noise off a float (1.0049999999999999 is 1.005). */
const CANONICAL = 10;

const power = (n) => 10n ** BigInt(n);
const absolute = (n) => (n < 0n ? -n : n);

function divide(value, divisor) {
  const half = divisor / 2n;
  return value < 0n ? -((-value + half) / divisor) : (value + half) / divisor;
}

/** The value times 10^EXACT. */
export function parseExact(text) {
  const match = /^\s*([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?\s*$/i.exec(text);
  if (!match) throw new InventoryError('value-not-readable');
  const [, sign, whole, fraction = '', exponent = '0'] = match;
  const shift = EXACT - fraction.length + Number(exponent);
  // A double ends at 1e308; anything further is not a number SQL Server wrote.
  if (Math.abs(Number(exponent)) > 330) throw new InventoryError('value-not-readable');
  const digits = BigInt(whole + fraction);
  const value = shift >= 0 ? digits * power(shift) : divide(digits, power(-shift));
  return sign === '-' ? -value : value;
}

const rescale = (value, from, to) => divide(value, power(from - to));

export function format(value, scale) {
  const digits = absolute(value)
    .toString()
    .padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const text = scale ? `${whole}.${digits.slice(-scale)}` : whole;
  return value < 0n ? `-${text}` : text;
}

/** Without trailing zeros: 5, 12.5. */
export const plain = (text) =>
  text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;

/**
 * One value for a numeric column with `scale` decimals (null: as many as the canonical value has).
 * `changed` is true when the value itself has more decimals, not only a float's noise: more than 1e-9 plus 1e-15 of it.
 * `effect` is what the rounding adds, times 10^10.
 */
export function toNumeric(text, scale) {
  const exact = parseExact(text);
  const canonical = rescale(exact, EXACT, CANONICAL);
  if (scale === null)
    return { text: plain(format(canonical, CANONICAL)), changed: false, effect: 0n };
  const rounded = rescale(canonical, CANONICAL, scale);
  const residue = absolute(exact - rounded * power(EXACT - scale));
  const tolerance = power(EXACT - 9) + absolute(exact) / power(15);
  return {
    text: format(rounded, scale),
    changed: residue > tolerance,
    effect: rounded * power(CANONICAL - scale) - canonical,
  };
}
