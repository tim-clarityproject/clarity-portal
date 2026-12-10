// A page change that an earlier one in flight can't abort (B458, cycle 34).
//
// A panel closed with Escape steps the history back a moment later (useDismissPanel), and a link pressed just before
// can still be loading. A page.goto made at once then meets "net::ERR_ABORTED" or "interrupted by another navigation":
// not the portal failing, the test racing its own last step (invoicing-0099, 0128 and 0139; t4-calendar's holiday part;
// c33-r2close). So:
//   1. before the goto, the page's own navigation is let finish (its document loaded, its address still for 250 ms);
//   2. a goto aborted by another navigation waits for that one to settle and is tried once more;
//   3. any other error, or a second abort, is thrown as it came: a real failure is never hidden.
// Each retry is said on the suite's output ("note: … retried"), so a flake that keeps coming back shows in the logs.

const ABORTED = /net::ERR_ABORTED|interrupted by another navigation/i;

export const isAbortedNavigation = (e) => ABORTED.test(String(e?.message || e));

/** Waits until the page's address has stayed the same for `still` ms (at most `limit` ms) and its document has loaded. */
export async function settleNavigation(page, { still = 250, limit = 3000 } = {}) {
  const end = Date.now() + limit;
  let last = page.url();
  let since = Date.now();
  while (Date.now() < end) {
    await page.waitForTimeout(50);
    const now = page.url();
    if (now !== last) { last = now; since = Date.now(); continue; }
    if (Date.now() - since >= still) break;
  }
  await page.waitForLoadState('domcontentloaded', { timeout: Math.max(1000, end - Date.now()) }).catch(() => {});
}

/** page.goto that waits out a navigation already in flight and retries once when one aborts it. */
export async function steadyGoto(page, url, options, goto = page.goto.bind(page)) {
  await settleNavigation(page, { still: 150, limit: 1500 });
  try {
    return await goto(url, options);
  } catch (e) {
    if (!isAbortedNavigation(e) || page.isClosed()) throw e;
    console.log(`note: page.goto ${url.replace(/^https?:\/\/[^/]+/, '')} was aborted by another navigation; retried once (B458)`);
    await settleNavigation(page);
    return goto(url, options);
  }
}

/** Makes page.goto steady on this page (idempotent). */
export function steadyNavigation(page) {
  if (page.__steadyGoto) return page;
  const goto = page.goto.bind(page);
  page.goto = (url, options) => steadyGoto(page, url, options, goto);
  page.__steadyGoto = true;
  return page;
}

/** Makes page.goto steady on every page a context opens, now and later. */
export function steadyContext(ctx) {
  for (const p of ctx.pages()) steadyNavigation(p);
  ctx.on('page', steadyNavigation);
  return ctx;
}
