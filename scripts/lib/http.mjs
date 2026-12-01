import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

const names = [
  'content-security-policy',
  'strict-transport-security',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
  'x-frame-options',
];

async function getPage(baseURL, pathname, timeout = 120_000) {
  const response = await fetch(new URL(pathname, baseURL), {
    redirect: 'manual',
    signal: AbortSignal.timeout(timeout),
  });
  const body = await response.arrayBuffer();
  if (response.status !== 200) throw new Error(`GET ${pathname} returned HTTP ${response.status}`);
  return { headers: response.headers, body };
}

export async function waitForServer(baseURL, child) {
  const deadline = performance.now() + 120_000;
  let serverError;
  let lastError;
  const onError = (error) => { serverError = error; };
  child.on('error', onError);
  try {
    while (performance.now() < deadline) {
      if (serverError) throw serverError;
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`Next server exited with ${child.signalCode ?? `code ${child.exitCode}`}`);
      }
      try {
        await getPage(baseURL, '/', Math.max(1, Math.ceil(deadline - performance.now())));
        return;
      } catch (error) {
        lastError = error;
      }
      await delay(250);
    }
  } finally {
    child.off('error', onError);
  }
  throw new Error(`Timed out waiting for ${baseURL}: ${lastError?.message}`);
}

export function validateCsp(policy) {
  const directives = new Map();
  for (const directive of policy.split(';').map((part) => part.trim()).filter(Boolean)) {
    const [rawName, ...sources] = directive.split(/\s+/);
    const name = rawName.toLowerCase();
    if (directives.has(name)) throw new Error(`Duplicate CSP directive: ${name}`);
    directives.set(name, sources);
  }
  for (const [name, expected] of [
    ['default-src', "'self'"],
    ['connect-src', "'self'"],
    ['worker-src', "'self'"],
    ['frame-ancestors', "'none'"],
  ]) {
    const sources = directives.get(name);
    if (sources?.length !== 1 || sources[0] !== expected) {
      throw new Error(`CSP requires ${name} ${expected}`);
    }
  }
  const script = directives.get('script-src') ?? [];
  if (
    !script.some((source) => /^'nonce-[A-Za-z0-9+/_=-]+'$/.test(source)) ||
    !script.includes("'strict-dynamic'") ||
    script.some((source) => ["'unsafe-inline'", "'unsafe-eval'"].includes(source.toLowerCase()))
  ) {
    throw new Error('CSP requires nonce-based scripts and strict-dynamic');
  }
  return policy.replace(/'nonce-[^']+'/gi, "'nonce-<random>'");
}

export async function checkHeaders(baseURL, pages) {
  const policies = new Set();
  for (const path of pages) {
    const { headers } = await getPage(baseURL, path);
    const missing = names.filter((name) => !headers.get(name)?.trim());
    if (missing.length) throw new Error(`${path} is missing security headers: ${missing.join(', ')}`);
    try {
      policies.add(validateCsp(headers.get('content-security-policy')));
    } catch (error) {
      throw new Error(`${path}: ${error.message}`, { cause: error });
    }
  }
  if (policies.size !== 1) throw new Error('Served pages disagree on CSP');
  return { headers: Object.fromEntries(names.map((name) => [name, true])), csp: [...policies][0] };
}

export async function measureInitialJs(baseURL, listing) {
  const { body } = await getPage(baseURL, listing);
  const html = new TextDecoder().decode(body);
  // Match external script tags in the SSR document. Next escapes the HTML in its inline payload.
  // noModule scripts (Next's legacy polyfills, ~39 KB gz) are skipped: module-capable browsers
  // never download them, so they are not initial JS for any browser the budget targets.
  const urls = new Set(
    Array.from(html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"[^>]*>/gi))
      .filter(([tag]) => !/\snomodule\b/i.test(tag))
      .map(([, src]) => new URL(src.replaceAll('&amp;', '&'), baseURL).href),
  );
  if (!urls.size) throw new Error('The listing HTML did not contain external scripts');
  let bytes = 0;
  for (const url of urls) {
    if (new URL(url).origin !== new URL(baseURL).origin) throw new Error(`Unexpected script origin: ${url}`);
    const { body: script } = await getPage(baseURL, url);
    bytes += gzipSync(Buffer.from(script), { level: 9 }).length;
  }
  return bytes / 1024;
}
