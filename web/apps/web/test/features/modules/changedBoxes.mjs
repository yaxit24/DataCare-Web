import { answered } from '../answered.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

/**
 * E9: the boxes of a voucher screen as an operator finds them, so that no box is left out because nobody thought of it.
 * Every visible box that can be typed in is changed once and, where it holds something, emptied once.
 */

/** The boxes on the screen now: a key that finds each again, what it holds and whether it takes a number. */
export const boxesOf = (page) =>
  page.evaluate(() => {
    for (const fold of document.querySelectorAll('main details')) fold.open = true;
    const seen = {};
    const text = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const out = [];
    for (const el of document.querySelectorAll('main input, main select, main textarea')) {
      if (el.disabled || el.readOnly || el.getAttribute('aria-readonly') === 'true') continue;
      if (['hidden', 'button', 'submit', 'file'].includes(el.type)) continue;
      if (!el.getClientRects().length || el.closest('[role="dialog"]')) continue;
      const cell = el.closest('[data-grid-row]');
      const name =
        el.getAttribute('aria-label') ||
        text(el.closest('.field')?.querySelector('label')) ||
        text(el.labels?.[0]) ||
        (cell ? `cell ${cell.dataset.gridRow}/${cell.dataset.gridColumn}` : '') ||
        el.placeholder ||
        el.id ||
        'box';
      seen[name] = (seen[name] ?? 0) + 1;
      const key = seen[name] > 1 ? `${name} #${seen[name]}` : name;
      el.dataset.e9 = key;
      const value = el.type === 'checkbox' ? String(el.checked) : el.value;
      out.push({
        key,
        kind: el.tagName === 'SELECT' ? 'list' : el.type === 'checkbox' ? 'tick' : el.type,
        value,
        max: el.maxLength > 0 ? el.maxLength : 0,
        number:
          el.inputMode === 'decimal' || el.inputMode === 'numeric' || /^-?\d*\.?\d+$/.test(value),
        others:
          el.tagName === 'SELECT'
            ? [...el.options].filter((o) => !o.disabled).map((o) => o.value)
            : [],
        code: el.getAttribute('role') === 'combobox' || /F1/.test(el.placeholder),
      });
    }
    return out;
  });

/** Types `value` in the box `key` and leaves it with Tab. */
export const setBox =
  ({ key, kind }, value) =>
  async (page) => {
    await boxesOf(page);
    const box = page.locator(`[data-e9=${JSON.stringify(key)}]`);
    if (kind === 'list') return box.selectOption(value);
    if (kind === 'tick') return box.setChecked(value);
    await box.fill(value);
    // By the keyboard: a box may be drawn anew once it holds a figure of the operator's own.
    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    await answered(page);
  };

/** The day before, in the way the box writes a date. */
export const dayBefore = (value) => {
  const ymd = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value);
  const dmy = /^(\d\d)([/-])(\d\d)[/-](\d{4})$/.exec(value);
  if (!ymd && !dmy) return undefined;
  const [y, m, d] = ymd ? ymd.slice(1) : [dmy[4], dmy[3], dmy[1]];
  const before = new Date(Date.UTC(+y, +m - 1, +d - 1)).toISOString().slice(0, 10).split('-');
  return ymd ? before.join('-') : before.reverse().join(dmy[2]);
};

/**
 * A second item of each metal, in the group of the first: another touch, wastage, labour and HSN. Here for a case only.
 * The names sort after the first items', because Item Opening lists every item by name (TR_ITM_OPBL.cs:1273).
 */
export const SECOND_ITEMS = [
  {
    ...{ code: 'GLD18', name: 'GOLD ORNAMENT 18K', type: 'G', group: ITEMS.gold.group },
    ...{ touch: 75, wastage: 2, labour: 120, hsn: '71131910' },
  },
  {
    ...{ code: 'SLV80', name: 'SILVER ORNAMENT 800', type: 'S', group: ITEMS.silver.group },
    ...{ touch: 80, wastage: 3, labour: 15, hsn: '71131110' },
  },
];
const METALS = [ITEMS.gold, ITEMS.silver].map((first) => [
  first.code,
  SECOND_ITEMS.find((item) => item.type === first.type).code,
]);
/**
 * The other codes for a box that takes one from a list: name of the change -> code. An item is changed to the other one of
 * the voucher's metal and to one of the other metal.
 */
function codesFor({ key, value }, boxes) {
  if (/^((Party|Supplier|Customer)( Code| account| \(AC_CODE\))?|Line 1 party)$/.test(key))
    return value === PARTIES.interState.code ? {} : { another: PARTIES.interState.code };
  const isItem = (name) => /^(ItCode|Item code|Item row|search items)\b/.test(name);
  if (!isItem(key)) return {};
  const metalOf = (code) => METALS.find((codes) => codes.includes(code));
  const inUse = boxes.find((box) => isItem(box.key) && metalOf(box.value))?.value;
  const own = metalOf(value) ?? metalOf(inUse) ?? METALS[0];
  const other = METALS.find((codes) => codes !== own);
  return { another: own.find((code) => code !== value), 'another type': other[0] };
}
/** Types a code in a box with a list and takes it from there. */
export async function takeCode(page, box, code) {
  await box.fill(code, { timeout: 5000 });
  const offered = box.locator('xpath=..').getByText(code, { exact: true }).first();
  await offered.waitFor({ timeout: 5000 });
  await box.press('Enter');
  await page.waitForTimeout(300);
}
const pickCode =
  ({ key }, code) =>
  async (page) => {
    await boxesOf(page);
    await takeCode(page, page.locator(`[data-e9=${JSON.stringify(key)}]`), code);
  };

/** Another value for a box, or undefined where only the screen's own case can give one (a code). */
function another({ key, kind, value, number, max, others, code }) {
  if (kind === 'tick') return value !== 'true';
  if (kind === 'list') return others.find((o) => o !== value && o !== '');
  const blankDate = kind === 'text' && /date$|date item/i.test(key) && !/\d/.test(value);
  if (blankDate) return businessToday().split('-').reverse().join('/');
  const day = dayBefore(value);
  if (day) return day;
  if (kind === 'date' || code) return undefined;
  if (number) {
    const next = String(Number(value || 1) + 1);
    return max && next.length > max ? '2' : next;
  }
  return 'E9 TEXT'.slice(0, max || 7);
}

/** One change for every box: another value, and empty where it holds one. `skip` is a pattern of keys with their own case. */
export async function changesOfScreen(page, skip = /^$/) {
  const changes = {};
  const left = [];
  const boxes = await boxesOf(page);
  for (const box of boxes) {
    if (skip.test(box.key)) continue;
    const value = another(box);
    const codes = Object.entries(codesFor(box, boxes));
    for (const [how, code] of codes)
      // A cell without a list (Item Opening) takes the code as it is typed.
      changes[`${box.key} ${how}`] = box.code ? pickCode(box, code) : setBox(box, code);
    if (codes.length) {
      // Its changes are the codes.
    } else if (value === undefined) left.push(box.key);
    else {
      changes[box.key] = setBox(box, value);
      if (['text', 'textarea', 'number'].includes(box.kind) && !box.value)
        changes[`${box.key} filled, then emptied`] = {
          first: setBox(box, value),
          change: setBox(box, ''),
        };
    }
    if (['text', 'textarea', 'number'].includes(box.kind) && box.value)
      changes[`${box.key} emptied`] = setBox(box, '');
  }
  return { changes, left };
}
