// Diagnostic: CPU profile of exactly one facet click (CDP input, no locator work in the window).
// Usage: node scripts/diag/profile-one.mjs [warmClicks=0]
import { chromium } from '@playwright/test';
const warm = Number(process.argv[2] ?? 0);
const browser = await chromium.launch();
const page = await browser.newPage({ baseURL: 'http://localhost:3105', viewport: { width: 1280, height: 800 } });
await page.addInitScript(() => {
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...a) {
    if (m?.type === 'init') this.addEventListener('message', ({ data }) => { if (data.type === 'ready') window.prismSearchReady = true; });
    return post.call(this, m, ...a);
  };
  window.prismEvents = [];
  window.vt = 0;
  const start = Document.prototype.startViewTransition;
  Document.prototype.startViewTransition = function (a) { window.vt++; window.vtStack = new Error().stack; return start.call(this, a); };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.prismEvents.push([e.name, Math.round(e.duration), Math.round(e.processingStart - e.startTime), Math.round(e.processingEnd - e.processingStart)]); }).observe({ type: 'event', durationThreshold: 0 });
});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.goto('/fern-and-flint/c/packs');
await page.waitForFunction(() => window.prismSearchReady === true);
const box = await page.getByRole('checkbox', { name: /^moss\b/ }).boundingBox();
const x = box.x + box.width / 2, y = box.y + box.height / 2;
for (let i = 0; i < warm; i++) { await page.mouse.click(x, y); await page.waitForTimeout(800); }
await page.waitForTimeout(800);
await page.evaluate(() => { window.prismEvents = []; });
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
await cdp.send('Profiler.start');
await page.mouse.click(x, y);
await new Promise((r) => setTimeout(r, 1200));
const { profile } = await cdp.send('Profiler.stop');
console.log('vt', await page.evaluate(() => [window.vt, (window.vtStack || '').split(String.fromCharCode(10)).slice(0, 6).join(' | ')]));
console.log('events', JSON.stringify(await page.evaluate(() => window.prismEvents)));
await browser.close();
const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const self = new Map(), incl = new Map();
profile.samples.forEach((id, i) => {
  const dt = (profile.timeDeltas[i] ?? 0) / 1000;
  const key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.columnNumber}`;
  const n = nodes.get(id); self.set(key(n), (self.get(key(n)) ?? 0) + dt);
  const seen = new Set(); let cur = id;
  while (cur !== undefined) { const k = key(nodes.get(cur)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + dt); } cur = parent.get(cur); }
});
const show = (m, t) => { console.log(t); for (const [k, v] of [...m].filter(([k]) => !k.startsWith('(idle)') && !k.startsWith('(root)')).sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`${v.toFixed(1).padStart(8)}  ${k}`); };
show(self, 'SELF'); show(incl, 'INCLUSIVE');
