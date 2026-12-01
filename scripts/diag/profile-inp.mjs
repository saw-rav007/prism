// Diagnostic: CPU profile (self time by function) of facet toggles + typing under 4x throttle.
import { chromium } from '@playwright/test';
const baseURL = process.argv[2] ?? 'http://localhost:3105';
const browser = await chromium.launch();
const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } });
await page.addInitScript(() => {
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...a) {
    if (m?.type === 'init') this.addEventListener('message', ({ data }) => { if (data.type === 'ready') window.prismSearchReady = true; });
    return post.call(this, m, ...a);
  };
});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.goto('/fern-and-flint/c/packs');
await page.waitForFunction(() => window.prismSearchReady === true);
await page.waitForTimeout(500);
// Input goes through page.mouse/page.keyboard (CDP Input events): locator.click() installs
// Playwright's hit-target check listener in the page, which Event Timing would count as page work.
const clickAt = async (locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('target not visible');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};
const count = page.locator('#results-title');
const facet = page.getByRole('checkbox', { name: /^moss\b/ });
const search = page.getByRole('searchbox', { name: 'Search this collection' });
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start');
for (let i = 0; i < Number(process.env.N ?? 6); i++) {
  const before = await count.textContent();
  if (i < 4) await clickAt(facet); else { await search.focus(); await page.keyboard.press(i === 4 ? 'n' : 'Backspace'); }
  await page.waitForFunction((p) => document.getElementById('results-title')?.textContent !== p, before);
  await page.waitForTimeout(200);
}
const { profile } = await cdp.send('Profiler.stop');
await browser.close();
const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
const self = new Map();
const dts = profile.timeDeltas;
profile.samples.forEach((id, i) => {
  const n = nodes.get(id); const f = n.callFrame;
  const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}:${f.columnNumber}`;
  self.set(key, (self.get(key) ?? 0) + (dts[i] ?? 0) / 1000);
});
const total = [...self.values()].reduce((a, b) => a + b, 0);
console.log(`total sampled ${total.toFixed(0)} ms`);
for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`${v.toFixed(1).padStart(8)} ms  ${k}`);
