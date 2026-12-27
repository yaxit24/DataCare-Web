/**
 * The Sales settlement fields. In Lite they are boxes on the screen; other editions keep some of them in a folded panel
 * (app/(app)/txn/sales/page.tsx, `lite`). Opens the panel where there is one.
 */
export async function openSettlement(page) {
  const fold = page.getByText('Settlement and invoice fields', { exact: true });
  if (await fold.count()) await fold.click();
}
