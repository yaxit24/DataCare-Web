/** The Print Menu a save opens over the cleared form (MS_PRINT; TR_SALE.cs:16079, TR_SALE_ORD.cs:9640). */
export const printMenu = (page) => page.getByRole('dialog', { name: 'Print Menu', exact: true });

/** Exit closes it without a print, so a case that goes on with the screen starts from the cleared form. */
export async function closePrintMenu(page) {
  const menu = printMenu(page);
  try {
    await menu.waitFor({ timeout: 5000 });
  } catch {
    return; // a user without the print right gets none
  }
  await menu.getByRole('button', { name: 'Exit', exact: true }).click();
  await menu.waitFor({ state: 'detached' });
}
