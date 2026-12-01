import { expect, it } from 'vitest';
import { validateCsp } from '../../scripts/lib/http.mjs';
import { median, percentile } from '../../scripts/lib/measure.mjs';
import { facetCountPropertyTests } from '../../scripts/lib/test-report.mjs';

it('takes the median without modifying the recorded samples', () => {
  const samples = [8, 2, 7, 3, 10];
  expect(median(samples)).toBe(7);
  expect(median(samples.slice(0, 4))).toBe(5);
  expect(samples).toEqual([8, 2, 7, 3, 10]);
});

it('uses nearest rank for filter p95 and 20-interaction p98', () => {
  const samples = Array.from({ length: 20 }, (_, i) => i + 1).reverse();
  expect(percentile(samples, 0.95)).toBe(19);
  expect(percentile(samples, 0.98)).toBe(20);
});

it('normalizes CSP nonces and rejects a weak or duplicate script directive', () => {
  const policy =
    "default-src 'self'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; script-src 'self' 'nonce-Abc123=' 'strict-dynamic'";
  expect(validateCsp(policy)).toBe(policy.replace('Abc123=', '<random>'));
  expect(() => validateCsp(`${policy} 'unsafe-inline'`)).toThrow(/nonce-based scripts/);
  expect(() => validateCsp(`script-src 'unsafe-inline'; ${policy}`)).toThrow(/Duplicate CSP directive/);
});

it('sums the completed A5 cases for each brand and rejects incomplete reports', () => {
  const cases = (title: string, status = 'passed') => ({
    ancestorTitles: ['query engine vs naive filter (A5 property test)'],
    title,
    status,
  });
  const assertionResults = [
    cases('fern-and-flint: 8 random queries match exactly'),
    cases('paloma: 9 random queries match exactly'),
    cases('nocturne: 10 random queries match exactly', 'failed'),
  ];
  const report = { testResults: [{ assertionResults }] };
  expect(facetCountPropertyTests(report, ['fern-and-flint', 'paloma'])).toBe(17);
  expect(() => facetCountPropertyTests(report, ['fern-and-flint', 'paloma', 'nocturne'])).toThrow(/every brand/);
});
