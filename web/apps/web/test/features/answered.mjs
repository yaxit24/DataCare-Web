/** The questions (GET /api) each page has open, for steps that set the cursor by script: see `answered`. */
const pages = new WeakMap();
const isLookup = (request) =>
  request.method() === 'GET' && new URL(request.url()).pathname.startsWith('/api/');
const pageOf = (request) => {
  try {
    return request.frame().page();
  } catch {
    return null;
  }
};

/** Called once for every browser context (harness.mjs). */
export function trackLookups(context) {
  const change = (request, how) => {
    const page = isLookup(request) && pageOf(request);
    if (!page) return;
    const seen = pages.get(page) ?? { open: new Set(), last: 0 };
    seen.open[how](request);
    seen.last = Date.now();
    pages.set(page, seen);
  };
  context.on('request', (request) => {
    // Another document: the questions of the one before end with it, and the browser does not always say so.
    // A window that is only opening has no page yet (`pageOf` is null then, and `frame()` would throw).
    const page = request.isNavigationRequest() ? pageOf(request) : null;
    if (page && request.frame() === page.mainFrame()) pages.delete(page);
    change(request, 'add');
  });
  context.on('requestfinished', (request) => change(request, 'delete'));
  context.on('requestfailed', (request) => change(request, 'delete'));
}

/**
 * Waits until every look-up of the page is answered and drawn. Keys an operator types while a code is looked up wait and go
 * where the cursor is afterwards, and a click waits behind them (U498, lib/keyQueue.ts). A case that sets the cursor by
 * script (`fill`, `focus`) overtakes its own held keys, which no operator can, so it waits here first.
 */
export async function answered(page) {
  await page.waitForTimeout(30);
  for (let i = 0; i < 600; i++) {
    const seen = pages.get(page);
    if (!seen || (!seen.open.size && Date.now() - seen.last > 80)) return;
    await page.waitForTimeout(20);
  }
  const open = [...pages.get(page).open].map((request) => new URL(request.url()).pathname);
  throw new Error(`not answered in 12 seconds: ${open.join(', ') || 'questions without an end'}`);
}
