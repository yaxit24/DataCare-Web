/** The item grid of Purchase Return (TR_KR_ISU MSG), by the desktop's column names; shared by the cases that type in it. */
export const returnGrid = (page) => page.getByTestId('purchase-return-grid');
export const returnCell = (page, row, column) =>
  returnGrid(page).getByLabel(`${column} line ${row + 1}`, { exact: true });

/**
 * Type one row in the grid's order. The item is entered with Enter, which reads its name and rate type (:3502-3571);
 * `making` is an L Rate on net weight (L Type N) unless the line names its L Type.
 */
export async function fillReturnLine(page, row, line) {
  const item = returnCell(page, row, 'ItCode');
  await item.fill(line.item);
  await item.press('Enter');
  await page.waitForFunction(
    (label) => document.querySelector(`input[aria-label="${label}"]`)?.value,
    `ItName line ${row + 1}`,
  );
  if (line.tag) {
    const tag = returnCell(page, row, 'TagNo');
    await tag.fill(line.tag);
    await tag.press('Escape');
  }
  for (const [column, value] of [
    ['Pcs', line.pcs],
    ['GrWt', line.gross],
    ['NetWt', line.net],
    ['Touch', line.touch],
    ['Rate', line.rate],
    ['Ltype', line.lType ?? (line.making === undefined ? undefined : 'N')],
    ['LRate', line.making],
    ['OthAmt', line.othAmt],
  ])
    if (value !== undefined) await returnCell(page, row, column).fill(value);
}
