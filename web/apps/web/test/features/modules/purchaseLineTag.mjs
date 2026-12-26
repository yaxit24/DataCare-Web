/**
 * Gives a line of the Purchase screen its tag, as the operator does: Esc from the item row goes to a new row of the tag grid
 * (TR_PURC.cs:13776-13791), which takes the item, the tag number and the weights. The item row itself has no tag cell
 * (PUR-082, :8895-8898).
 */
export async function tagPurchaseLine(page, line, { item, tag, gross, net, huid }) {
  const from = page
    .locator('[data-testid="purchase-line-grid"] tbody tr')
    .nth(line)
    .locator('[data-cell="grossWt"]');
  await from.focus();
  await from.press('Escape');
  const arrived = await page.waitForFunction(() => {
    const label = document.activeElement?.getAttribute('aria-label') ?? '';
    return label.startsWith('Tag ItCode row ') && label;
  });
  const row = Number((await arrived.jsonValue()).split(' ').pop());
  const cell = (label) =>
    page.getByTestId('purchase-tag-grid').getByLabel(`Tag ${label} row ${row}`, { exact: true });
  await cell('ItCode').fill(item);
  await cell('ItCode').press('Escape');
  await cell('TagNo').focus();
  // Leaving ItCode proposes the next number; the operator types over it.
  for (let i = 0; i < 30 && (await cell('TagNo').inputValue()) === ''; i++)
    await page.waitForTimeout(100);
  await cell('TagNo').fill(tag);
  await cell('GrWt').fill(gross);
  await cell('NetWt').fill(net);
  if (huid) await cell('HuId').fill(huid);
}
