// Diagnostic: N Lighthouse (mobile, simulated, same method as proof) runs on one URL; prints LCP/FCP per run.
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { default: lighthouse } = await import(pathToFileURL(root + '/node_modules/lighthouse/core/index.js').href);
const { launch } = await import(pathToFileURL(root + '/node_modules/chrome-launcher/dist/index.js').href);
const [url, n = '8'] = process.argv.slice(2);
const chrome = await launch({ chromePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', chromeFlags: ['--headless=new', '--no-first-run', '--disable-gpu'] });
const rows = [];
for (let i = 0; i < Number(n); i++) {
  const r = (await lighthouse(url, { port: chrome.port, formFactor: 'mobile', throttlingMethod: 'simulate', logLevel: 'error', onlyCategories: ['performance'] })).lhr;
  const a = r.audits;
  const m = a.metrics.details.items[0];
  rows.push({ lcp: Math.round(a['largest-contentful-paint'].numericValue), fcp: Math.round(a['first-contentful-paint'].numericValue), lcpOpt: m.lcpOptimistic ? Math.round(m.lcpOptimistic) : undefined, tbt: Math.round(a['total-blocking-time'].numericValue), score: Math.round(r.categories.performance.score * 100) });
}
await chrome.kill();
const lcps = rows.map((r) => r.lcp).sort((a, b) => a - b);
console.log(JSON.stringify(rows.map((r) => `${r.lcp}/${r.fcp}`)), 'median', lcps[Math.floor(lcps.length / 2)]);
