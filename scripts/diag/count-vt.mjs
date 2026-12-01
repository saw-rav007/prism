// Diagnostic: count document.startViewTransition calls caused by listing facet toggles.
import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage({ baseURL: 'http://localhost:3105', viewport: { width: 1280, height: 800 } });
await page.addInitScript(() => {
  window.vt = [];
  const start = Document.prototype.startViewTransition;
  Document.prototype.startViewTransition = function (arg) {
    window.vt.push(typeof arg === 'object' ? JSON.stringify(arg.types ?? []) : 'fn');
    return start.call(this, arg);
  };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...a) {
    if (m?.type === 'init') this.addEventListener('message', ({ data }) => { if (data.type === 'ready') window.prismSearchReady = true; });
    return post.call(this, m, ...a);
  };
});
const cdp = await page.context().newCDPSession(page);
if (process.env.THROTTLE) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.goto('/fern-and-flint/c/packs');
await page.waitForFunction(() => window.prismSearchReady === true);
const box = await page.getByRole('checkbox', { name: /^moss\b/ }).boundingBox();
for (let i = 0; i < 4; i++) { await page.mouse.click(box.x + 5, box.y + box.height / 2); await page.waitForTimeout(600); }
console.log('listing toggles ->', await page.evaluate(() => window.vt));
await page.evaluate(() => { window.vt = []; });
await page.locator('.listing-grid article a').first().click();
await page.waitForURL(/\/p\//);
await page.waitForTimeout(800);
console.log('card -> product ->', await page.evaluate(() => window.vt));
await browser.close();
