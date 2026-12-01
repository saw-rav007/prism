// Dependency-free validator for SearchQuery at the worker boundary (keeps zod out of the worker
// bundle). Bounds match readListingParams in src/lib/catalogue/query.ts.
import { SORTS, type SearchQuery, type Sort } from './types';

const PRINTABLE = /^[\x20-\x7e]*$/;

type Parsed = { ok: true; value: SearchQuery } | { ok: false; error: string };

function text(v: unknown, max: number): v is string {
  return typeof v === 'string' && v.length <= max && PRINTABLE.test(v);
}

function list(v: unknown): v is string[] {
  return Array.isArray(v) && v.length <= 30 && v.every((x) => text(x, 80) && x.length > 0);
}

function cents(v: unknown): v is number | undefined {
  return v === undefined || (Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 2_147_483_647);
}

export function parseSearchQuery(input: unknown): Parsed {
  if (typeof input !== 'object' || input === null) return { ok: false, error: 'query must be an object' };
  const q = input as Record<string, unknown>;
  if (!text(q.category, 80) || !/^[a-z0-9][a-z0-9-]*$/.test(q.category)) return { ok: false, error: 'category' };
  if (typeof q.q !== 'string' || q.q.length > 120) return { ok: false, error: 'q' };
  if (!list(q.colour) || !list(q.material) || !list(q.size)) return { ok: false, error: 'facet values' };
  if (!cents(q.min) || !cents(q.max)) return { ok: false, error: 'price' };
  if (typeof q.stock !== 'boolean') return { ok: false, error: 'stock' };
  if (!(q.rating === undefined || q.rating === 30 || q.rating === 40 || q.rating === 50)) return { ok: false, error: 'rating' };
  if (typeof q.sort !== 'string' || !(SORTS as readonly string[]).includes(q.sort)) return { ok: false, error: 'sort' };
  if (!Number.isSafeInteger(q.page) || (q.page as number) < 1 || (q.page as number) > 999_999) return { ok: false, error: 'page' };
  return {
    ok: true,
    value: {
      category: q.category,
      q: q.q,
      colour: [...new Set(q.colour)],
      material: [...new Set(q.material)],
      size: [...new Set(q.size)],
      min: q.min,
      max: q.max,
      stock: q.stock,
      rating: q.rating as SearchQuery['rating'],
      sort: q.sort as Sort,
      page: q.page as number,
    },
  };
}
