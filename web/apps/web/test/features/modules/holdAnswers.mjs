// A server that answers late: the desktop reads synchronously, so a key pressed or a value typed while an answer is on
// its way must still count.
/** Hold every request `match` accepts until `release` is called. */
export async function hold(page, match) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let count = 0;
  let first;
  const asked = new Promise((resolve) => (first = resolve));
  const accept = (url) => match(new URL(url.toString()));
  await page.route(accept, async (route) => {
    count += 1;
    first();
    await gate;
    return route.continue().catch(() => {});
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
