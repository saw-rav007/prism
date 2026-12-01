import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { brands } from '@/lib/catalogue/brands';
import { createEngine } from './engine';
import { decodeIndex, encodeIndex } from './index-format';
import { catalogueRows, naiveSearch, randomQuery, rng } from './testing';
import type { SearchQuery } from './types';

// A5: facet counts (and totals, pages, order) always equal a naive filter over the dataset.
export const PROPERTY_CASES_PER_BRAND = 400;

const rows = catalogueRows();
const byBrand = Object.fromEntries(brands.map((b) => [b, rows.filter((r) => r.brand === b)]));
const engines = Object.fromEntries(
  brands.map((b) => [b, createEngine(decodeIndex(encodeIndex(b, byBrand[b]!)))]),
);

describe('index format', () => {
  it('round-trips every column and is deterministic regardless of input order', () => {
    for (const b of brands) {
      const a = encodeIndex(b, byBrand[b]!);
      const shuffled = [...byBrand[b]!].reverse();
      expect(encodeIndex(b, shuffled)).toEqual(a);
      const idx = decodeIndex(a);
      expect(idx.count).toBe(byBrand[b]!.length);
      const bySku = new Map(byBrand[b]!.map((r) => [r.sku, r]));
      for (let i = 0; i < idx.count; i++) {
        const r = bySku.get(idx.sku[i]!)!;
        expect(idx.title[i]).toBe(r.title);
        expect(idx.price[i]).toBe(r.priceCents);
        expect(idx.stock[i]).toBe(r.stock);
        expect(idx.rating[i]).toBe(r.ratingTenths);
        expect(idx.dicts.colour[idx.colour[i]!]).toBe(r.colour);
      }
    }
  });

  it('decodes from an unaligned Uint8Array view', () => {
    const bytes = encodeIndex('paloma', byBrand.paloma!);
    const padded = new Uint8Array(bytes.length + 1);
    padded.set(bytes, 1);
    expect(decodeIndex(padded.subarray(1)).count).toBe(byBrand.paloma!.length);
  });

  it('rejects corrupt input', () => {
    expect(() => decodeIndex(new Uint8Array(16))).toThrow(/not a Prism index/);
    const bytes = encodeIndex('paloma', byBrand.paloma!);
    expect(() => decodeIndex(bytes.subarray(0, 200))).toThrow();
    expect(() => encodeIndex('paloma', [{ ...byBrand.paloma![0]!, title: 'a\nb' }])).toThrow(/newline/);
    expect(() => encodeIndex('paloma', byBrand.nocturne!)).toThrow(/not paloma/);
  });

  it('stays within the 150 KB gz budget per brand', () => {
    for (const b of brands) expect(gzipSync(encodeIndex(b, byBrand[b]!), { level: 9 }).length / 1024).toBeLessThan(150);
  });
});

describe('query engine vs naive filter (A5 property test)', () => {
  for (const b of brands) {
    it(`${b}: ${PROPERTY_CASES_PER_BRAND} random queries match exactly`, () => {
      const r = rng(0x5eed + b.length);
      for (let i = 0; i < PROPERTY_CASES_PER_BRAND; i++) {
        const q = randomQuery(byBrand[b]!, r);
        expect(engines[b]!.query(q), JSON.stringify(q)).toEqual(naiveSearch(byBrand[b]!, q));
      }
    });
  }

  it('handles edge cases: empty category, unknown facet values, page past the end, min > max', () => {
    const base: SearchQuery = {
      category: 'vases',
      q: '',
      colour: [],
      material: [],
      size: [],
      min: undefined,
      max: undefined,
      stock: false,
      rating: undefined,
      sort: 'popular',
      page: 1,
    };
    const e = engines.paloma!;
    const all = e.query(base);
    expect(all.total).toBe(byBrand.paloma!.filter((r) => r.category === 'vases').length);
    expect(all.items).toHaveLength(24);
    expect(e.query({ ...base, category: 'nope' }).total).toBe(0);
    expect(e.query({ ...base, colour: ['nope'] }).total).toBe(0);
    expect(e.query({ ...base, colour: ['nope'] }).facets.colour.some((c) => c.count > 0)).toBe(true); // own facet ignored
    expect(e.query({ ...base, page: 9999 }).items).toEqual([]);
    expect(e.query({ ...base, min: 5000, max: 100 }).total).toBe(0);
  });

  it('computes a query over the largest brand in well under 50 ms (smoke, not the proof number)', () => {
    const r = rng(42);
    const ff = byBrand['fern-and-flint']!;
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      const q = randomQuery(ff, r);
      const t = performance.now();
      engines['fern-and-flint']!.query(q);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.95)]!).toBeLessThan(50);
  });
});
