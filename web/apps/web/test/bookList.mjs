/**
 * The five bill screens open on the list of books when a company has several (CurBookHelp, DC_Main.cs:1541-1562). A
 * journey that chooses its book in the Book box answers the list with Esc, wherever it comes up.
 */
export async function answerBookList(page) {
  const list = page.getByTestId('book-list');
  await page.addLocatorHandler(list, () => page.keyboard.press('Escape'));
  return page;
}
