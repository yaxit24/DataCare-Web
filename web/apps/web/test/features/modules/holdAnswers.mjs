// A server that answers late: the desktop reads synchronously, so a key pressed or a value typed while an answer is on
// its way must still count.
/** Hold every request `match` accepts until `release` is called. */
/** `inOrder`: the held answers reach the page in the order they were asked, one after the other. */
export async function hold(page, match, { inOrder = false } = {}) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let turn = gate;
  let count = 0;
  let first;
  const asked = new Promise((resolve) => (first = resolve));
  const accept = (url) => match(new URL(url.toString()));
  await page.route(accept, async (route) => {
    count += 1;
    first();
    if (!inOrder) {
      await gate;
      return route.continue().catch(() => {});
    }
    turn = turn.then(async () => route.fulfill({ response: await route.fetch() })).catch(() => {});
    return turn;
  });
  return {
    asked,
    count: () => count,
    async release() {
      release();
      await page.waitForLoadState('networkidle');
      // Two frames, so a late answer that was accepted would be on the screen.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
    },
    stop: () => {
      release();
      return page.unroute(accept);
    },
  };
}
