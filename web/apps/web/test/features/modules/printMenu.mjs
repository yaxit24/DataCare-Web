/** The Print Menu a save opens over the cleared form (MS_PRINT; TR_SALE.cs:16079, TR_SALE_ORD.cs:9640). */
export const printMenu = (page) => page.getByRole('dialog', { name: 'Print Menu', exact: true });

/**
 * Exit closes it without a print, so a case that goes on with the screen starts from the cleared form. `saved` is the
 * save's answer: read now, for a form a report opened leaves the page and takes the answer with it.
 */
export async function closePrintMenu(page, saved) {
  await saved?.body().catch(() => null);
  const menu = printMenu(page);
  // "Old Gold Purchase Print... ?" comes first; its answer closes the menu (oldPurchasePrint.mjs).
  const question = page.getByRole('alertdialog');
  try {
    await menu.or(question).first().waitFor({ timeout: 5000 });
  } catch {
    return; // a user without the print right gets none
  }
  if (await question.count()) return;
  await menu.getByRole('button', { name: 'Exit', exact: true }).click();
  await menu.waitFor({ state: 'detached' });
}

/** The cursor is in the number box again after the menu (CLEAR_DATA: TR_SALE.cs:14069, TR_SALE_ORD.cs:8521). */
export const cursorInNumber = (page) =>
  page.waitForFunction(() => document.activeElement?.hasAttribute('data-initial-focus'), null, {
    timeout: 5000,
  });

/** The menu's Print, for the report a form shows in the page. */
export async function printFromMenu(page) {
  const menu = printMenu(page);
  await menu.waitFor();
  await menu.getByRole('button', { name: 'Print', exact: true }).click();
  await menu.waitFor({ state: 'detached' });
}

/** The menu's Print, for the report a form opens in its own window: its address and its HTML. */
export async function printedFromMenu(page) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), printFromMenu(page)]);
  await popup.waitForURL((url) => url.pathname.startsWith('/api/')); // opened blank, then pointed at the print
  const url = popup.url();
  const html = await (await page.request.get(url)).text();
  await popup.close();
  return { url, html };
}
