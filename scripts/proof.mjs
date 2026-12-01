import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { measureInp } from './inp-run.mjs';
import { checkHeaders, measureInitialJs, waitForServer } from './lib/http.mjs';
import { measureLighthouse } from './lib/lighthouse.mjs';
import { run, start, stopServer } from './lib/process.mjs';
import { facetCountPropertyTests } from './lib/test-report.mjs';

const baseURL = 'http://localhost:3105';
const listing = '/fern-and-flint/c/packs';
const lighthousePages = ['/', listing, '/fern-and-flint/p/FF-0001-1'];
// Report paths come from the proof runner's own temporary directory.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const metric = (value, unit, method) => ({ value, unit, method });

async function step(label, action) {
  console.log(`[proof] ${label}`);
  try {
    return await action();
  } catch (error) {
    throw new Error(`${label}: ${error.message}`, { cause: error });
  }
}

async function unitTests(tmp, themes) {
  const output = `${tmp}/vitest.json`;
  await run(process.execPath, [
    'node_modules/vitest/vitest.mjs', 'run', '--coverage', '--testTimeout=60000',
    '--coverage.reporter=json-summary', `--coverage.reportsDirectory=${tmp}/coverage`,
    '--reporter=default', '--reporter=json', `--outputFile.json=${output}`,
  ]);
  const report = await readJson(output);
  const coverage = await readJson(`${tmp}/coverage/coverage-summary.json`);
  return {
    total: report.numTotalTests,
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    coverageLines: coverage.total.lines.pct,
    propertyCases: facetCountPropertyTests(report, themes),
  };
}

async function e2eTests(tmp) {
  const output = `${tmp}/playwright.json`;
  const { code } = await run(process.execPath, [
    'node_modules/@playwright/test/cli.js', 'test', '--reporter=line,json',
  ], {
    allowFailure: true,
    env: { ...process.env, PLAYWRIGHT_BASE_URL: baseURL, PLAYWRIGHT_JSON_OUTPUT_FILE: output },
  });
  const { stats, errors } = await readJson(output);
  const passed = stats.expected + stats.flaky;
  const failed = stats.unexpected;
  const total = passed + failed + stats.skipped;
  if (!total || errors?.length || (code !== 0 && !failed)) {
    throw new Error('Playwright exited without a complete test report');
  }
  return { total, passed, failed };
}

async function npmAudit() {
  const { stdout } = await run('npm', ['audit', '--omit=dev', '--json'], { capture: true, allowFailure: true });
  const audit = JSON.parse(stdout);
  const { high, critical } = audit.metadata?.vulnerabilities ?? {};
  if (![high, critical].every((count) => Number.isInteger(count) && count >= 0)) {
    throw new Error(audit.error?.summary ?? 'npm audit did not report high and critical counts');
  }
  return high + critical;
}

async function main() {
  const { stdout: hash } = await run('git', ['rev-parse', '--short=7', 'HEAD'], { capture: true });
  const { stdout: status } = await run('git', ['status', '--porcelain'], { capture: true });
  const commit = hash.trim();
  const themes = (await readdir('src/themes')).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5));
  await mkdir('proof/tmp', { recursive: true });
  const tmp = await mkdtemp('proof/tmp/run-');
  const unit = await step('Run Vitest and collect coverage and A5 cases', () => unitTests(tmp, themes));

  await mkdir('.data', { recursive: true });
  const database = await mkdtemp('.data/proof-');
  const env = {
    ...process.env,
    DATABASE_URL: '',
    PGLITE_DIR: database,
    NEXT_TELEMETRY_DISABLED: '1',
    DEMO_MODE: '1',
  };
  let server;
  let report;
  try {
    await step('Seed an isolated PGlite database', () => run('npm', ['run', 'seed'], { env }));
    await step('Build Next.js and the catalogue indexes', () => run('npm', ['run', 'build'], { env }));
    const { stdout } = await step('Benchmark 500 seeded filter queries', () =>
      run(process.execPath, ['--experimental-strip-types', 'scripts/bench-filter.mjs'], { capture: true }),
    );
    const { filterComputeP95Ms, skus, indexKbGz } = JSON.parse(stdout);
    await step('Start the production server', async () => {
      const existing = await fetch(baseURL, { signal: AbortSignal.timeout(1000) }).catch(() => undefined);
      if (existing) {
        await existing.body?.cancel();
        throw new Error(`${baseURL} is already serving HTTP`);
      }
      server = start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3105'], {
        env,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      await waitForServer(baseURL, server);
    });
    const e2e = await step('Run Playwright against the proof server', () => e2eTests(tmp));
    const lighthouse = await step('Run mobile Lighthouse five times per route', () =>
      measureLighthouse(baseURL, lighthousePages),
    );
    const headers = await step('Verify security headers and CSP', () =>
      checkHeaders(baseURL, [...lighthousePages, '/performance']),
    );
    const npmAuditHighCritical = await step('Run npm audit for production dependencies', npmAudit);
    const { inpMsThrottled, interactions } = await step('Measure Event Timing under 4× CPU throttle', () =>
      measureInp(baseURL),
    );
    const jsKbInitialGz = await step('Measure the listing’s initial gzipped JavaScript', () =>
      measureInitialJs(baseURL, listing),
    );
    const note = 'Local production build with seeded PGlite. Lighthouse 12.6.0 simulated mobile, median of five per route, with the worst page median per metric.' + (process.env.PROOF_CONTROL_NOTE ? ` ${process.env.PROOF_CONTROL_NOTE}` : '');
    report = {
      showcase: 'prism',
      version: 1,
      generatedAt: new Date().toISOString(),
      commit,
      environment: {
        node: process.version,
        os: `${os.type()} ${os.release()} ${os.arch()}`,
        cpu: os.cpus()[0]?.model ?? 'Unavailable',
        note: status.trim() ? `${note} The worktree had changes at the start of the run.` : note,
      },
      tests: {
        unit: unit.total,
        e2e: e2e.total,
        passed: unit.passed + e2e.passed,
        failed: unit.failed + e2e.failed,
        coverageLines: unit.coverageLines,
      },
      lighthouse,
      security: { ...headers, npmAuditHighCritical },
      domain: {
        skus: metric(skus, 'count', 'Sum of decoded SKU rows across all shipped brand indexes.'),
        filterComputeP95Ms: metric(filterComputeP95Ms, 'ms', 'Nearest-rank p95 of 500 seeded queries rotating through the shipped brand indexes. Timed only createEngine query calls under Node.'),
        inpMsThrottled: metric(inpMsThrottled, 'ms', `Maximum Event Timing duration per interaction ID, then p98 after ${interactions} scripted listing interactions with the worker ready and 4× CDP CPU throttling. Event Timing threshold 16 ms.`),
        indexKbGz: metric(indexKbGz, 'KiB', 'Largest shipped per-brand .idx.gz file measured on disk.'),
        listingLcpRunsMs: metric(lighthouse.lcpRuns[listing].join(', '), 'ms', 'Simulated-mobile LCP of each of the five Lighthouse runs on the listing page; the runs are not unimodal, so the median can move between them.'),
        listingLcpObservedMs: metric(Math.round(lighthouse.pages[listing].lcpObservedMs), 'ms', 'Median observed (unsimulated) LCP from the Lighthouse trace on the listing page, local machine.'),
        jsKbInitialGz: metric(jsKbInitialGz, 'KiB', 'Summed gzip level 9 sizes of unique external script tags in the listing HTML, excluding noModule legacy polyfills.'),
        facetCountPropertyTests: metric(unit.propertyCases, 'cases', 'Sum of the seeded case counts named in the passing Vitest A5 property tests for all brands.'),
        themes: metric(themes.length, 'count', 'Counted source theme JSON files in src/themes.'),
      },
    };
  } finally {
    try {
      if (server) await step('Stop the production server', () => stopServer(server));
    } finally {
      await rm(database, { recursive: true, force: true });
    }
  }

  await step('Write and validate proof/proof.json', async () => {
    const staged = `${tmp}/proof.json`;
    // The runner validates this generated file before writing the published proof.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    await writeFile(staged, `${JSON.stringify(report, null, 2)}\n`);
    await run(process.execPath, ['../_tools/validate-proof.mjs', staged]);
    await writeFile('proof/proof.json', `${JSON.stringify(report, null, 2)}\n`);
  });
  if (report.tests.failed) throw new Error(`${report.tests.failed} tests failed. See ${tmp} for reports.`);
}

try {
  await main();
} catch (error) {
  console.error(`[proof] ${error.message}`);
  process.exitCode = 1;
}
