import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    prismReadPaints: () => { origin: number; fcp?: number; lcp?: number };
  }
}

test('the listing index request starts after first paint and listing LCP (A3)', async ({ page }) => {
  await page.addInitScript(() => {
    const candidates: PerformanceEntry[] = [];
    const observer = new PerformanceObserver((list) => candidates.push(...list.getEntries()));
    observer.observe({ type: 'largest-contentful-paint', buffered: true });
    window.prismReadPaints = () => {
      candidates.push(...observer.takeRecords());
      return {
        origin: performance.timeOrigin,
        fcp: performance.getEntriesByName('first-contentful-paint', 'paint')[0]?.startTime,
        lcp: candidates.at(-1)?.startTime,
      };
    };
  });

  const workerStarted = page.waitForEvent('worker');
  await page.goto('/fern-and-flint/c/packs');
  await expect(page.locator('.listing-grid [data-sku]').first()).toBeVisible();
  const worker = await workerStarted;
  const resourceName = new URL('/index/fern-and-flint.idx.gz', page.url()).href;
  // The worker's fetch appears in its own resource timeline. Translate both
  // timelines through their time origins without adding network or CPU throttling.
  const readIndexStart = () =>
    worker.evaluate((url) => {
      const resource = performance.getEntriesByName(url, 'resource')[0];
      return resource ? performance.timeOrigin + resource.startTime : null;
    }, resourceName);
  await expect.poll(readIndexStart, { timeout: 10_000 }).not.toBeNull();
  const indexEpoch = (await readIndexStart())!;
  const readPaints = () => page.evaluate(() => window.prismReadPaints());
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expect.poll(async () => (await readPaints()).lcp).toBeGreaterThan(0);
  const { origin, fcp, lcp } = await readPaints();
  const indexStart = indexEpoch - origin;
  console.log(`[A3] FCP ${fcp} ms, LCP ${lcp} ms, index request start ${indexStart.toFixed(2)} ms from navigation`);
  expect(fcp).toBeGreaterThan(0);
  expect(indexStart).toBeGreaterThan(fcp!);
  expect(indexStart).toBeGreaterThan(lcp!);
});
