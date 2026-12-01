import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { percentile } from './lib/measure.mjs';

export async function measureInp(baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3105') {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      const latencies = new Map();
      const collect = (entries) => {
        for (const { interactionId, duration } of entries) {
          if (interactionId > 0 && duration > (latencies.get(interactionId) ?? 0)) {
            latencies.set(interactionId, duration);
          }
        }
      };
      const observer = new PerformanceObserver((list) => collect(list.getEntries()));
      observer.observe({ type: 'event', durationThreshold: 16 });
      window.readInteractionLatencies = () => {
        collect(observer.takeRecords());
        return [...latencies.values()];
      };
      // Wait for the worker to finish decoding its index before measuring input.
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args) {
        if (message?.type === 'init' && message.brand === 'fern-and-flint') {
          this.addEventListener('message', ({ data }) => {
            if (data.type === 'ready') window.prismSearchReady = true;
          }, { once: true });
        }
        return post.call(this, message, ...args);
      };
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const response = await page.goto('/fern-and-flint/c/packs');
    if (!response?.ok()) throw new Error(`Listing returned HTTP ${response?.status()}`);
    await page.waitForFunction(() => window.prismSearchReady === true);

    const count = page.locator('#results-title[aria-live="polite"]');
    const facet = page.getByRole('checkbox', { name: /^moss\b/ });
    const search = page.getByRole('searchbox', { name: 'Search this collection' });
    const sort = page.getByLabel('Sort by');
    let interactions = 0;
    async function interact(action) {
      const before = await count.textContent();
      await action();
      await page.waitForFunction(
        (previous) => document.getElementById('results-title')?.textContent !== previous,
        before,
      );
      if ((await count.textContent())?.startsWith('Could not')) throw new Error('Listing search failed');
      interactions++;
    }

    for (let i = 0; i < 10; i++) await interact(() => facet.click());
    await search.focus();
    for (const key of ['n', 'y', 'l', 'o', 'n', 'Backspace']) {
      await interact(() => search.press(key));
    }
    await sort.focus();
    for (const key of ['End', 'Home', 'End', 'Home']) {
      await interact(() => sort.press(key));
    }

    const latencies = await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return window.readInteractionLatencies();
    });
    if (!latencies.length) throw new Error('Event Timing reported no interactions at the 16 ms threshold');
    // For 20 scripted interactions the nearest-rank p98 is the maximum.
    const inpMsThrottled = percentile(latencies, 0.98);
    return { inpMsThrottled, interactions };
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await measureInp()));
}
