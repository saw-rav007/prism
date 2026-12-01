import type { Brand } from '@/lib/catalogue/brands';

// Shared shapes for the client index, the worker engine and the /api/search SQL fallback.
// Both back ends must return identical SearchResult values for the same SearchQuery
// (checked by src/search/parity.test.ts).

export const FACETS = ['colour', 'material', 'size'] as const;
export type Facet = (typeof FACETS)[number];
export const SORTS = ['popular', 'price', 'price-desc', 'rating'] as const;
export type Sort = (typeof SORTS)[number];
export const PAGE_SIZE = 24;

export type SearchQuery = {
  category: string;
  q: string; // whitespace-separated terms; each must appear (case-insensitive) in title/sku/colour/material/size
  colour: string[]; // OR within a facet, AND across facets
  material: string[];
  size: string[];
  min: number | undefined; // price cents, inclusive
  max: number | undefined;
  stock: boolean; // only stock > 0
  rating: number | undefined; // minimum rating in tenths (30 | 40 | 50)
  sort: Sort;
  page: number; // 1-based
};

export type SearchItem = {
  brand: Brand;
  category: string;
  title: string;
  sku: string;
  priceCents: number;
  stock: number;
  colour: string;
  material: string;
  size: string;
};

export type FacetCount = { value: string; count: number };

export type SearchResult = {
  total: number;
  page: number;
  items: SearchItem[];
  // Disjunctive counts: for each facet, rows matching every *other* filter, per value.
  // Lists every value present in the category, sorted by code point, zero counts included.
  facets: Record<Facet, FacetCount[]>;
};

// The catalogue row the index is built from (one per SKU).
export type IndexRow = SearchItem & { ratingTenths: number; popularity: number };

export const MAX_TERMS = 8;

// Search terms exactly as both back ends use them. Anything outside printable ASCII becomes a
// separator (the catalogue is ASCII-only, enforced by the index builder), so JS and Postgres
// case-folding agree and a term can never contain a field separator. Terms are lowercased,
// de-duplicated and capped at MAX_TERMS.
export function searchTerms(q: string): string[] {
  const terms = q
    .replace(/[^\x21-\x7e]+/g, ' ')
    .toLowerCase()
    .split(' ')
    .filter(Boolean);
  return [...new Set(terms)].slice(0, MAX_TERMS);
}

export function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
