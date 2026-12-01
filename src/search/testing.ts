// Test helpers: catalogue rows from the deterministic seed, a seeded random query generator and a
// deliberately naive reference implementation of SearchQuery semantics (no bitsets, no indexes).

import { generateCatalogue } from '../lib/db/seed.ts';
import { FACETS, PAGE_SIZE, SORTS, type IndexRow, type SearchQuery, type SearchResult } from './types.ts';

export function catalogueRows(): IndexRow[] {
  const { products, variants, attributes } = generateCatalogue();
  const productById = new Map(products.map((p) => [p.id, p]));
  const attrBySku = new Map(attributes.map((a) => [a.sku, a]));
  return variants.map((v) => {
    const p = productById.get(v.productId)!;
    const a = attrBySku.get(v.sku)!;
    return {
      brand: p.brand,
      category: p.category,
      title: p.title,
      sku: v.sku,
      priceCents: v.priceCents,
      stock: v.stock,
      colour: a.colour,
      material: a.material,
      size: a.size,
      ratingTenths: p.ratingTenths,
      popularity: p.popularity,
    };
  });
}

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(xs: readonly T[]) => xs[int(xs.length)]!;
  const subset = <T>(xs: readonly T[]) => xs.filter(() => next() < 0.3);
  return { next, int, pick, subset };
}

export function randomQuery(rows: IndexRow[], r: ReturnType<typeof rng>): SearchQuery {
  const categories = [...new Set(rows.map((x) => x.category))];
  const category = r.next() < 0.03 ? 'no-such-category' : r.pick(categories);
  const scope = rows.filter((x) => x.category === category);
  const values = (f: 'colour' | 'material' | 'size') => [...new Set(scope.map((x) => x[f]))];
  const facet = (f: 'colour' | 'material' | 'size') => {
    if (r.next() < 0.5) return [];
    const chosen = r.subset(values(f));
    if (r.next() < 0.05) chosen.push('no-such-value');
    return chosen;
  };
  const sample = scope.length ? r.pick(scope) : rows[0]!;
  const words = sample.title.split(' ');
  const qChoices = [
    '',
    '',
    '',
    r.pick(words).toLowerCase(),
    r.pick(words).toUpperCase().slice(0, 3),
    sample.sku.slice(3, 7),
    sample.colour.slice(1, 4),
    `${r.pick(words)} ${sample.material.split(' ')[0]}`,
    '  ripstop   nylon ',
    'zzzz',
    '%',
    '_',
    '\\',
    sample.size,
  ];
  const prices = scope.map((x) => x.priceCents);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 10000;
  // Half the bounds land exactly on a real price so inclusive/exclusive mistakes are caught.
  const price = () => (prices.length && r.next() < 0.5 ? r.pick(prices) : lo + r.int(hi - lo + 1));
  let min = r.next() < 0.3 ? price() : undefined;
  let max = r.next() < 0.3 ? price() : undefined;
  if (min !== undefined && max !== undefined && min > max && r.next() < 0.8) [min, max] = [max, min];
  return {
    category,
    q: r.pick(qChoices),
    colour: facet('colour'),
    material: facet('material'),
    size: facet('size'),
    min,
    max,
    stock: r.next() < 0.3,
    rating: r.pick([undefined, undefined, 30, 40, 50] as const),
    sort: r.pick(SORTS),
    page: r.next() < 0.8 ? 1 : 1 + r.int(5),
  };
}

export function naiveSearch(rows: IndexRow[], q: SearchQuery): SearchResult {
  // Independent restatement of searchTerms(): non-printable-ASCII is a separator, dedupe, cap 8.
  const terms = [
    ...new Set(
      q.q
        .split('')
        .map((ch) => (ch.charCodeAt(0) >= 0x21 && ch.charCodeAt(0) <= 0x7e ? ch : ' '))
        .join('')
        .toLowerCase()
        .split(' ')
        .filter(Boolean),
    ),
  ].slice(0, 8);
  const scope = rows.filter((x) => x.category === q.category);
  const matches = (x: IndexRow, omit?: string) =>
    terms.every((t) => [x.title, x.sku, x.colour, x.material, x.size].some((f) => f.toLowerCase().includes(t))) &&
    FACETS.every((f) => f === omit || q[f].length === 0 || q[f].includes(x[f])) &&
    (q.min === undefined || x.priceCents >= q.min) &&
    (q.max === undefined || x.priceCents <= q.max) &&
    (!q.stock || x.stock > 0) &&
    (q.rating === undefined || x.ratingTenths >= q.rating);

  const hits = scope.filter((x) => matches(x));
  const key = {
    popular: (x: IndexRow) => -x.popularity,
    price: (x: IndexRow) => x.priceCents,
    'price-desc': (x: IndexRow) => -x.priceCents,
    rating: (x: IndexRow) => -x.ratingTenths,
  }[q.sort];
  // Byte-order tie-break, independent of the production comparator.
  hits.sort((a, b) => key(a) - key(b) || Buffer.compare(Buffer.from(a.sku), Buffer.from(b.sku)));

  const facets = Object.fromEntries(
    FACETS.map((f) => {
      const present = [...new Set(scope.map((x) => x[f]))].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
      const counted = scope.filter((x) => matches(x, f));
      return [f, present.map((value) => ({ value, count: counted.filter((x) => x[f] === value).length }))];
    }),
  ) as SearchResult['facets'];

  const page = Math.max(1, Math.floor(q.page));
  const items = hits.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((x) => ({
    brand: x.brand,
    category: x.category,
    title: x.title,
    sku: x.sku,
    priceCents: x.priceCents,
    stock: x.stock,
    colour: x.colour,
    material: x.material,
    size: x.size,
  }));
  return { total: hits.length, page, items, facets };
}
