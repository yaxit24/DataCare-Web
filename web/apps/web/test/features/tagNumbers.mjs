/**
 * Test data with chosen tag numbers. The Tag No cell of Tag Opening takes no typing, as on the desktop (TR_TAG_OPBL.cs:7640;
 * TOP-027), so a fixture that needs a known number sets it in the save the screen sends. The next save uses the numbers once.
 */
const wanted = new WeakMap();

export async function nextTagNumber(page, row, tagNo) {
  let numbers = wanted.get(page);
  if (!numbers) {
    numbers = new Map();
    wanted.set(page, numbers);
    await page.route(/\/api\/stock\/tag-opening(\/[^/?]+)?(\?|$)/, async (route) => {
      const request = route.request();
      if (!['POST', 'PUT'].includes(request.method()) || !numbers.size) return route.fallback();
      const body = request.postDataJSON();
      for (const [line, number] of numbers)
        if (body.lines?.[line - 1])
          body.lines[line - 1] = { ...body.lines[line - 1], tagNo: number, tagNoProposed: false };
      numbers.clear();
      return route.continue({ postData: JSON.stringify(body) });
    });
  }
  numbers.set(row, tagNo);
}
