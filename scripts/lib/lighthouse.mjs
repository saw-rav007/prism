import { median } from './measure.mjs';

const runs = 5;

function readMetrics(lhr) {
  const metrics = {
    performance: lhr.categories.performance?.score,
    accessibility: lhr.categories.accessibility?.score,
    bestPractices: lhr.categories['best-practices']?.score,
    seo: lhr.categories.seo?.score,
    lcpMs: lhr.audits['largest-contentful-paint']?.numericValue,
    cls: lhr.audits['cumulative-layout-shift']?.numericValue,
    tbtMs: lhr.audits['total-blocking-time']?.numericValue,
  };
  // Observed (unsimulated) LCP from the trace; informational, not part of the score.
  const observedLcp = lhr.audits.metrics?.details?.items?.[0]?.observedLargestContentfulPaint;

  for (const [metric, value] of Object.entries(metrics)) {
    if (!Number.isFinite(value)) throw new Error(`Lighthouse did not report ${metric}`);
  }
  if (Number.isFinite(observedLcp)) metrics.lcpObservedMs = observedLcp;
  for (const category of ['performance', 'accessibility', 'bestPractices', 'seo']) {
    metrics[category] = Math.round(metrics[category] * 100);
  }
  return metrics;
}

export async function measureLighthouse(baseURL, pages) {
  const { default: lighthouse } = await import('lighthouse');
  const { launch } = await import('chrome-launcher');
  const chromePath = process.env.CHROME_PATH ??
    (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined);
  const medians = {};
  const lcpRuns = {};

  for (const page of pages) {
    const chrome = await launch({
      chromePath,
      chromeFlags: ['--headless=new', '--no-first-run', '--disable-gpu'],
    });
    try {
      const samples = [];
      for (let run = 1; run <= runs; run++) {
        console.log(`  ${page} ${run}/${runs}`);
        let report;
        for (let attempt = 1; attempt <= 3; attempt++) {
          const result = await lighthouse(new URL(page, baseURL).href, {
            port: chrome.port,
            formFactor: 'mobile',
            throttlingMethod: 'simulate',
            logLevel: 'error',
          });
          report = result?.lhr;
          if (report && !report.runtimeError) break;
          if (attempt < 3) console.log(`  retrying (${report?.runtimeError?.code ?? 'no result'})`);
        }
        if (!report || report.runtimeError) {
          throw new Error(report?.runtimeError?.message ?? 'Lighthouse returned no result');
        }
        samples.push(readMetrics(report));
      }
      const pageMedian = Object.fromEntries(
        Object.keys(samples[0]).map((metric) => [metric, median(samples.map((sample) => sample[metric]))]),
      );
      console.log(`  ${page} medians ${JSON.stringify(pageMedian)}`);
      medians[page] = pageMedian;
      lcpRuns[page] = samples.map((sample) => Math.round(sample.lcpMs));
    } catch (error) {
      throw new Error(`${page}: ${error.message}`, { cause: error });
    } finally {
      await chrome.kill();
    }
  }

  const pageMetrics = Object.values(medians);
  const lowest = (key) => Math.round(Math.min(...pageMetrics.map((metrics) => metrics[key])));
  const highest = (key) => Math.max(...pageMetrics.map((metrics) => metrics[key]));
  return {
    runs,
    pages: medians,
    lcpRuns,
    mobile: {
      performance: lowest('performance'),
      accessibility: lowest('accessibility'),
      bestPractices: lowest('bestPractices'),
      seo: lowest('seo'),
      lcpMs: highest('lcpMs'),
      cls: highest('cls'),
      tbtMs: highest('tbtMs'),
    },
  };
}
