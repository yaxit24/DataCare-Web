import assert from 'node:assert/strict';

/** What the proof cases of Purchase Return, Sales Order and Sales Return share. */
export const HELP = '[role="dialog"][data-lookup-open]';
/** The voucher screens' party help (AcNameL, AcCodeL, GroupL, AreaL, AddressL, CityL, MobileL), as the heads show it. */
export const PARTY_HEADS = ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'];

const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
export const weekday = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
export const shownDate = (iso) => iso.split('-').reverse().join('/');
export const exec = (ctx, sql, ...params) =>
  ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
export const box = (page, name) => page.getByLabel(name, { exact: true });
export const value = (page, name) => box(page, name).inputValue();
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const wide = (page) => page.setViewportSize({ width: 1366, height: 768 });

/** Waits until `read` answers `want`, then checks it. */
export async function becomes(page, read, want, what) {
  let got = await read();
  for (let i = 0; i < 80 && got !== want; i++) {
    await page.waitForTimeout(100);
    got = await read();
  }
  assert.equal(got, want, what);
}

/** The name of the control the cursor is in: its aria-label, its caption, or its text. */
export const focused = (page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    const caption =
      (at?.id && document.querySelector(`label[for="${at.id}"]`)?.textContent) ||
      at?.closest('.field')?.querySelector('label')?.textContent;
    return (at?.getAttribute('aria-label') ?? caption ?? at?.textContent ?? '').trim();
  });
export const reaches = (page, name, what) => becomes(page, () => focused(page), name, what);
export const press = async (page, key, name, what) => {
  await page.keyboard.press(key);
  await reaches(page, name, what ?? `${key} goes to ${name}`);
};

/** Answers every dialog of the page and keeps the texts; `answer` decides yes or no. */
export function dialogs(page, answer = () => true) {
  const seen = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    seen.push(dialog.message());
    void (answer(dialog.message()) ? dialog.accept() : dialog.dismiss());
  });
  return seen;
}

/** Set columns of the one row `where` names (its only parameter is the tenant), run, and put them back. */
export async function having(ctx, table, where, values, run) {
  const names = Object.keys(values);
  const scope = `tenant_id=$1 AND "CO_CODE"='01'${where ? ` AND ${where}` : ''}`;
  const before = await ctx.rows(
    `SELECT ${names.map((n) => `"${n}"`).join(',')} FROM "${table}" WHERE ${scope}`,
  );
  assert.equal(before.length, 1, `one ${table} row for ${where || 'the company'}`);
  const write = (row) =>
    exec(
      ctx,
      `UPDATE "${table}" SET ${names.map((n, i) => `"${n}"=$${i + 2}`).join(',')} WHERE ${scope}`,
      ...names.map((n) => row[n]),
    );
  await write(values);
  try {
    return await run();
  } finally {
    await write(before[0]);
  }
}

/** The tag row of BAR_DETL and MAIN_STOCK that approvalHelpers.seedApprovalTag wrote. */
export async function dropTag(ctx, tag) {
  for (const table of ['MAIN_STOCK', 'BAR_IDTL', 'BAR_DETL'])
    await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "TAG_NO"=$2`, tag);
}

/** Types more than the box takes and reads what stands in it: the length a keyboard can reach. */
export async function typedLength(page, cell, length, text = 'ABCDEFGHIJ') {
  await cell.fill('');
  await cell.pressSequentially(
    text.repeat(Math.ceil((length + 2) / text.length)).slice(0, length + 2),
  );
  return (await cell.inputValue()).length;
}
