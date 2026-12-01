// Worker query engine (slice 5, tier A). Pure and synchronous: runs in the Web Worker and in
// tests. Semantics are defined by src/search/types.ts and must equal the SQL fallback.
//
// Rows of one brand (<= 65535) are addressed by row id; sets of rows are Uint32 bitsets.
// Filter = AND across facets, OR within a facet. Facet counts are disjunctive: for facet F,
// count rows matching every filter except F. Sort = walk a precomputed permutation and keep
// rows in the result set until the page is full.

import type { CatalogueIndex } from './index-format';
import {
  FACETS,
  PAGE_SIZE,
  searchTerms,
  type Facet,
  type FacetCount,
  type SearchItem,
  type SearchQuery,
  type SearchResult,
} from './types.ts';

type Bits = Uint32Array;

function popcount(bits: Bits): number {
  let total = 0;
  for (let i = 0; i < bits.length; i++) {
    let v = bits[i]!;
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    total += (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }
  return total;
}

function and(target: Bits, other: Bits): Bits {
  for (let i = 0; i < target.length; i++) target[i]! &= other[i]!;
  return target;
}

const has = (bits: Bits, row: number) => (bits[row >>> 5]! & (1 << (row & 31))) !== 0;
const set = (bits: Bits, row: number) => {
  bits[row >>> 5]! |= 1 << (row & 31);
};

function forEachRow(bits: Bits, fn: (row: number) => void) {
  for (let w = 0; w < bits.length; w++) {
    let word = bits[w]!;
    while (word !== 0) {
      const low = word & -word;
      fn((w << 5) + (31 - Math.clz32(low)));
      word ^= low;
    }
  }
}

export type Engine = {
  index: CatalogueIndex;
  query(query: SearchQuery): SearchResult;
};

export function createEngine(index: CatalogueIndex): Engine {
  const n = index.count;
  const words = (n + 31) >>> 5;
  const empty = () => new Uint32Array(words);

  // Per-value bitsets for the dictionary columns.
  const valueBits = (column: Uint8Array, dictSize: number) => {
    const out = Array.from({ length: dictSize }, empty);
    for (let row = 0; row < n; row++) set(out[column[row]!]!, row);
    return out;
  };
  const categoryBits = valueBits(index.category, index.dicts.category.length);
  const facetBits: Record<Facet, Bits[]> = {
    colour: valueBits(index.colour, index.dicts.colour.length),
    material: valueBits(index.material, index.dicts.material.length),
    size: valueBits(index.size, index.dicts.size.length),
  };
  const facetColumn: Record<Facet, Uint8Array> = { colour: index.colour, material: index.material, size: index.size };
  const inStock = empty();
  for (let row = 0; row < n; row++) if (index.stock[row]! > 0) set(inStock, row);

  // Lowercased per-row haystacks; fields joined by \u0001 so a term never spans two fields.
  const haystack = Array.from({ length: n }, (_, row) =>
    [
      index.title[row]!,
      index.sku[row]!,
      index.dicts.colour[index.colour[row]!]!,
      index.dicts.material[index.material[row]!]!,
      index.dicts.size[index.size[row]!]!,
    ]
      .join('\u0001')
      .toLowerCase(),
  );

  // Facet values present in each category (code-point order, as the dicts are).
  const presentIn = (categoryId: number, facet: Facet) => {
    const seen = new Uint8Array(index.dicts[facet].length);
    forEachRow(categoryBits[categoryId]!, (row) => {
      seen[facetColumn[facet][row]!] = 1;
    });
    return [...seen.keys()].filter((id) => seen[id] === 1);
  };
  const presentCache = new Map<string, number[]>();

  const sortPerm = {
    popular: index.sortPopular,
    price: index.sortPrice,
    'price-desc': index.sortPriceDesc,
    rating: index.sortRating,
  } as const;

  function item(row: number): SearchItem {
    return {
      brand: index.brand as SearchItem['brand'],
      category: index.dicts.category[index.category[row]!]!,
      title: index.title[row]!,
      sku: index.sku[row]!,
      priceCents: index.price[row]!,
      stock: index.stock[row]!,
      colour: index.dicts.colour[index.colour[row]!]!,
      material: index.dicts.material[index.material[row]!]!,
      size: index.dicts.size[index.size[row]!]!,
    };
  }

  function query(q: SearchQuery): SearchResult {
    const page = Math.max(1, Math.floor(q.page));
    const categoryId = index.dicts.category.indexOf(q.category);
    const emptyFacets = { colour: [], material: [], size: [] } satisfies Record<Facet, FacetCount[]>;
    if (categoryId < 0) return { total: 0, page, items: [], facets: emptyFacets };

    // Base = category scope AND every non-facet filter.
    const base = categoryBits[categoryId]!.slice();
    if (q.stock) and(base, inStock);
    const terms = searchTerms(q.q);
    if (q.min !== undefined || q.max !== undefined || q.rating !== undefined || terms.length > 0) {
      const lo = q.min ?? 0;
      const hi = q.max ?? Number.POSITIVE_INFINITY;
      const minRating = q.rating ?? 0;
      forEachRow(base.slice(), (row) => {
        const price = index.price[row]!;
        const keep =
          price >= lo &&
          price <= hi &&
          index.rating[row]! >= minRating &&
          terms.every((t) => haystack[row]!.includes(t));
        if (!keep) base[row >>> 5]! &= ~(1 << (row & 31));
      });
    }

    // One mask per facet with a selection (OR of its selected values); unknown values match nothing.
    const masks: Partial<Record<Facet, Bits>> = {};
    for (const facet of FACETS) {
      const selected = q[facet];
      if (selected.length === 0) continue;
      const mask = empty();
      for (const value of selected) {
        const id = index.dicts[facet].indexOf(value);
        if (id >= 0) {
          const bits = facetBits[facet][id]!;
          for (let i = 0; i < words; i++) mask[i]! |= bits[i]!;
        }
      }
      masks[facet] = mask;
    }

    const result = base.slice();
    for (const facet of FACETS) if (masks[facet]) and(result, masks[facet]);

    const facets = {} as Record<Facet, FacetCount[]>;
    for (const facet of FACETS) {
      const scope = base.slice();
      for (const other of FACETS) if (other !== facet && masks[other]) and(scope, masks[other]);
      const counts = new Uint32Array(index.dicts[facet].length);
      const column = facetColumn[facet];
      forEachRow(scope, (row) => {
        counts[column[row]!]!++;
      });
      const key = `${categoryId}:${facet}`;
      let present = presentCache.get(key);
      if (!present) presentCache.set(key, (present = presentIn(categoryId, facet)));
      facets[facet] = present.map((id) => ({ value: index.dicts[facet][id]!, count: counts[id]! }));
    }

    const total = popcount(result);
    const items: SearchItem[] = [];
    const skip = (page - 1) * PAGE_SIZE;
    if (skip < total) {
      let seen = 0;
      const perm = sortPerm[q.sort] ?? sortPerm.popular;
      for (let i = 0; i < perm.length && items.length < PAGE_SIZE; i++) {
        const row = perm[i]!;
        if (!has(result, row)) continue;
        if (seen++ >= skip) items.push(item(row));
      }
    }
    return { total, page, items, facets };
  }

  return { index, query };
}
