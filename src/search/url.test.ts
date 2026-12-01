import { describe, expect, it } from 'vitest';
import { listingEntries, readListingParams } from '@/lib/catalogue/query';
import { rng } from './testing';
import { listingHref, listingSearchEntries, parseListingSearch } from './url';

// Next hands pages repeated keys as arrays and single keys as strings.
function asNextParams(params: URLSearchParams) {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    out[key] = all.length === 1 ? all[0]! : all;
  }
  return out;
}

const pool: Record<string, string[]> = {
  q: ['', 'bowl', '  Sol  ', 'x'.repeat(121), 'ripstop nylon', '%_'],
  sort: ['popular', 'price', 'price-desc', 'rating', 'random', ''],
  page: ['1', '2', '0', '01', '999999', '1000000', 'x'],
  colour: ['red', ' sage ', '', 'a'.repeat(81), 'é', 'clay'],
  material: ['stoneware', 'porcelain', '\u0001'],
  size: ['S', 'L', '16 cm'],
  min: ['10', '10.5', '10.55', '.5', '10.555', '-1', '21474836.47', '21474836.48', '99999999999', ''],
  max: ['20', '0', '12.00', 'abc'],
  stock: ['1', '0', 'true'],
  rating: ['3', '4', '5', '2', '4.5'],
};

describe('client URL parser matches the server parser', () => {
  it('agrees with readListingParams on 3,000 random query strings', () => {
    const r = rng(6);
    for (let i = 0; i < 3000; i++) {
      const params = new URLSearchParams();
      for (const [key, values] of Object.entries(pool)) {
        const times = r.next() < 0.6 ? 0 : r.next() < 0.85 ? 1 : 2 + r.int(2);
        for (let t = 0; t < times; t++) params.append(key, r.pick(values));
      }
      expect(parseListingSearch(params), params.toString()).toEqual(readListingParams(asNextParams(params)));
    }
  });

  it('serialises like listingEntries (plus page) and round-trips', () => {
    const r = rng(7);
    for (let i = 0; i < 500; i++) {
      const params = new URLSearchParams();
      for (const [key, values] of Object.entries(pool)) if (r.next() < 0.5) params.append(key, r.pick(values));
      const q = parseListingSearch(params);
      const entries = listingSearchEntries(q);
      expect(entries.filter(([k]) => k !== 'page')).toEqual(listingEntries(q));
      expect(parseListingSearch(new URLSearchParams(entries))).toEqual(q);
    }
    expect(listingHref('/paloma/c/vases', parseListingSearch(''))).toBe('/paloma/c/vases');
  });
});
