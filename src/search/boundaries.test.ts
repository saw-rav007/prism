// Small fixed catalogues around 32-bit word boundaries, with heavy ties, plus the review
// regressions (header overflow, unaligned Buffer views, ASCII policy, worker-boundary validation).
import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { decodeIndex, encodeIndex } from './index-format';
import { naiveSearch, randomQuery, rng } from './testing';
import { MAX_TERMS, searchTerms, type IndexRow, type SearchQuery } from './types';
import { parseSearchQuery } from './validate';

function fixture(n: number): IndexRow[] {
  const cats = ['bowls', 'cups'];
  const colours = ['red', 'blue', 'green'];
  return Array.from({ length: n }, (_, i) => ({
    brand: 'paloma',
    category: cats[i % 2]!,
    title: `Item ${String(i).padStart(3, '0')} Bowl`,
    // Non-monotonic SKUs so row order != insertion order.
    sku: `PA-${String((i * 37) % 997).padStart(3, '0')}-${i}`,
    priceCents: 1000 + (i % 3) * 500, // many ties
    stock: i % 4 === 0 ? 0 : 3,
    colour: colours[i % 3]!,
    material: i % 5 === 0 ? 'porcelain' : 'stoneware',
    size: i % 2 === 0 ? 'S' : 'L',
    ratingTenths: i % 6 === 0 ? 0 : 30 + (i % 3) * 10,
    popularity: (i % 4) * 10, // many ties
  }));
}

const base: SearchQuery = {
  category: 'bowls',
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

describe('word boundaries and ties', () => {
  for (const n of [0, 1, 2, 31, 32, 33, 63, 64, 65, 66, 97, 130]) {
    it(`n=${n}: engine equals naive filter on 150 random queries and every page`, () => {
      const rows = fixture(n);
      const engine = createEngine(decodeIndex(encodeIndex('paloma', rows)));
      const r = rng(n + 1);
      for (let i = 0; i < 150; i++) {
        const q = n ? randomQuery(rows, r) : base;
        expect(engine.query(q), JSON.stringify(q)).toEqual(naiveSearch(rows, q));
      }
      for (const sort of ['popular', 'price', 'price-desc', 'rating'] as const) {
        for (let page = 1; page <= 4; page++) {
          const q = { ...base, sort, page, category: 'cups' };
          expect(engine.query(q)).toEqual(naiveSearch(rows, q));
        }
      }
    });
  }
});

describe('index format regressions', () => {
  it('round-trips when the header outgrows the initial reservation', () => {
    const rows = fixture(40).map((r, i) => ({ ...r, colour: `${'c'.repeat(191)}${i}` }));
    const idx = decodeIndex(encodeIndex('paloma', rows));
    expect(idx.count).toBe(40);
    expect(idx.dicts.colour).toHaveLength(40);
  });

  it('decodes from an unaligned Node Buffer view', () => {
    const bytes = encodeIndex('paloma', fixture(33));
    const padded = Buffer.alloc(bytes.length + 3);
    padded.set(bytes, 3);
    expect(decodeIndex(padded.subarray(3)).count).toBe(33);
  });

  it('rejects non-ASCII catalogue text and corrupt permutations', () => {
    expect(() => encodeIndex('paloma', [{ ...fixture(1)[0]!, title: 'ΟΣ' }])).toThrow(/ASCII/);
    expect(() => encodeIndex('paloma', [{ ...fixture(1)[0]!, sku: 'A\u0001B' }])).toThrow(/ASCII/);
    const bytes = encodeIndex('paloma', fixture(10));
    const idx = decodeIndex(bytes);
    // Corrupt one entry of sortPrice into a duplicate.
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + new DataView(bytes.buffer).getUint32(4, true))));
    const off = header.sections.sortPrice.offset as number;
    const broken = bytes.slice();
    new DataView(broken.buffer).setUint16(off, idx.sortPrice[1]!, true);
    expect(() => decodeIndex(broken)).toThrow(/permutation/);
  });
});

describe('search terms', () => {
  it('splits on anything outside printable ASCII, dedupes and caps', () => {
    expect(searchTerms('  Bowl\u0001red\tBOWL ς ')).toEqual(['bowl', 'red']);
    expect(searchTerms('a b c d e f g h i j')).toHaveLength(MAX_TERMS);
  });
});

describe('worker-boundary validation', () => {
  it('accepts a well-formed query and rejects malformed ones', () => {
    expect(parseSearchQuery(base).ok).toBe(true);
    for (const bad of [
      null,
      { ...base, page: Number.NaN },
      { ...base, page: Infinity },
      { ...base, page: 0 },
      { ...base, min: -1 },
      { ...base, min: 1.5 },
      { ...base, colour: ['a\u0000'] },
      { ...base, colour: 'red' },
      { ...base, sort: 'random' },
      { ...base, rating: 35 },
      { ...base, category: '../x' },
      { ...base, q: 'x'.repeat(121) },
    ]) {
      expect(parseSearchQuery(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });
});
