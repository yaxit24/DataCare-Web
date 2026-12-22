// A report button pressed while an earlier report is loading. The desktop runs each query in the button's click handler
// (RP_TAG.cs, RP_ALL.cs, RP_HUID.cs, RP_LEDR.cs: no background worker, no button switched off), so the second key or
// click waits in the message queue and runs. The web runs it at once and the last one pressed is the one shown.
import assert from 'node:assert/strict';

/**
 * Hold the answer of the report `first` asks for, press `second` while it loads, and let the held answer land after the
 * second one. Returns the second request's address and body. Nothing here waits longer than the ordinary time limit.
 */
export async function pressWhileLoading(page, path, first, second) {
  const isReport = (url) => new URL(url).pathname === `/api${path}`;
  const match = (url) => isReport(url.toString());
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let held;
  const holding = new Promise((resolve) => (held = resolve));
  let asked = 0;
  await page.route(match, async (route) => {
    asked += 1;
    if (asked > 1) return route.continue();
    held(route.request());
    await gate;
    // A failed case has taken the route away already.
    return route.continue().catch(() => {});
  });
  try {
    await first();
    const early = await holding;
    const [answer] = await Promise.all([
      page.waitForResponse((r) => isReport(r.url()) && r.request() !== early),
      second(),
    ]);
    assert.equal(answer.status(), 200);
    const body = await answer.json();
    const late = page.waitForResponse((r) => r.request() === early);
    release();
    await (await late).finished();
    // Two frames, so a wrongly accepted late answer would be on the screen.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    assert.equal(asked, 2, 'one request for each press');
    return { url: new URL(answer.url()), body, early: new URL(early.url()) };
  } finally {
    release();
    await page.unroute(match);
  }
}
