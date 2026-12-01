// Diagnostic (slice 8 INP pass): per-interaction Event Timing phases + Chrome trace breakdown
// under 4x CPU throttle on a production server. Not part of proof. Usage:
//   node scripts/diag/trace-inp.mjs [baseURL] [outDir]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const baseURL = process.argv[2] ?? 'http://localhost:3105';
const outDir = process.argv[3] ?? 'proof/tmp/trace';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } });
await page.addInitScript(() => {
  window.prismEvents = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.interactionId > 0) window.prismEvents.push({
        name: e.name, id: e.interactionId, start: e.startTime, duration: e.duration,
        inputDelay: e.processingStart - e.startTime,
        processing: e.processingEnd - e.processingStart,
        presentation: e.startTime + e.duration - e.processingEnd,
      });
    }
  }).observe({ type: 'event', durationThreshold: 0 });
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
const sort = page.getByLabel('Sort by');
const settle = async (before) => {
  await page.waitForFunction((p) => document.getElementById('results-title')?.textContent !== p, before);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(150);
};
const steps = [
  ['facet-on', () => clickAt(facet)], ['facet-off', () => clickAt(facet)],
  ['facet-on', () => clickAt(facet)], ['facet-off', () => clickAt(facet)],
  ['type-n', async () => { await search.focus(); await page.keyboard.press('n'); }],
  ['type-y', () => page.keyboard.press('y')], ['type-l', () => page.keyboard.press('l')], ['backspace', () => page.keyboard.press('Backspace')],
  ['backspace', () => page.keyboard.press('Backspace')], ['backspace', () => page.keyboard.press('Backspace')],
  ['sort-end', async () => { await sort.focus(); await page.keyboard.press('End'); }], ['sort-home', () => page.keyboard.press('Home')],
];

await browser.startTracing(page, {
  path: `${outDir}/trace.json`, screenshots: false,
  categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'blink.user_timing',
    'disabled-by-default-v8.cpu_profiler', 'latencyInfo', 'toplevel'],
});
const labels = [];
for (const [label, act] of steps) {
  const before = await count.textContent();
  const t = await page.evaluate(() => performance.now());
  await act();
  await settle(before);
  labels.push({ label, t });
}
await browser.stopTracing();
const events = await page.evaluate(() => window.prismEvents);
await browser.close();

// Interaction -> label by start time.
const byId = new Map();
for (const e of events) {
  const cur = byId.get(e.id);
  if (!cur || e.duration > cur.duration) byId.set(e.id, e);
}
const rows = [...byId.values()].sort((a, b) => a.start - b.start).map((e) => {
  const label = [...labels].reverse().find((l) => l.t <= e.start + 1)?.label ?? '?';
  return { label, event: e.name, duration: Math.round(e.duration), inputDelay: Math.round(e.inputDelay), processing: Math.round(e.processing), presentation: Math.round(e.presentation) };
});
console.table(rows);

// Trace breakdown: main-thread top-level task durations and event-name self totals.
const { readFile } = await import('node:fs/promises');
const raw = JSON.parse(await readFile(`${outDir}/trace.json`, 'utf8'));
const tev = raw.traceEvents ?? raw;
const main = tev.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
const mainEv = tev.filter((e) => main && e.pid === main.pid && e.tid === main.tid && e.ph === 'X' && e.dur);
const totals = {};
for (const e of mainEv) totals[e.name] = (totals[e.name] ?? 0) + e.dur / 1000;
const top = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([n, ms]) => `${n}: ${ms.toFixed(0)} ms`);
console.log('main-thread inclusive totals (nested events double-count):\n  ' + top.join('\n  '));
const long = mainEv.filter((e) => (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') && e.dur > 50_000)
  .map((e) => {
    const kids = mainEv.filter((k) => k !== e && k.ts >= e.ts && k.ts + k.dur <= e.ts + e.dur && ['FunctionCall', 'EventDispatch', 'UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Commit', 'TimerFire', 'FireAnimationFrame', 'v8.run', 'HitTest', 'ParseHTML', 'MajorGC', 'MinorGC', 'RunMicrotasks', 'Layerize'].includes(k.name));
    const agg = {};
    for (const k of kids) agg[k.name] = (agg[k.name] ?? 0) + k.dur / 1000;
    return { ms: Math.round(e.dur / 1000), parts: Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, v]) => `${n} ${v.toFixed(0)}`).join(', ') };
  });
console.log(`long tasks > 50 ms: ${long.length}`);
for (const l of long.slice(0, 20)) console.log(`  ${l.ms} ms  [${l.parts}]`);
await writeFile(`${outDir}/interactions.json`, JSON.stringify(rows, null, 2));
