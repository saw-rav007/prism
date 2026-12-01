import { NextResponse, type NextRequest } from 'next/server';
import { brandParam, categoryParam, readListingParams } from '@/lib/catalogue/query';
import { searchCatalogue } from '@/search/sql';

// SQL fallback for listing queries before the client index loads (ARCHITECTURE "Query engine").
// Same SearchResult shape as the worker. Read-only, validated input, synthetic catalogue.
// Bounded before any parsing work: raw query length, entry count, known keys only.

// Large enough for any listing URL the page accepts (3 facets x 30 values x 80 chars, worst-case
// percent-encoding, plus scalars).
const MAX_QUERY_BYTES = 32_768;
const MAX_ENTRIES = 112;
const KNOWN = new Set(['brand', 'category', 'q', 'sort', 'page', 'colour', 'material', 'size', 'min', 'max', 'stock', 'rating']);
const REPEATABLE = new Set(['colour', 'material', 'size']);

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  if (url.search.length > MAX_QUERY_BYTES) return bad('query too long');

  const params: Record<string, string | string[]> = {};
  let entries = 0;
  for (const [key, value] of url.searchParams) {
    if (++entries > MAX_ENTRIES) return bad('too many parameters');
    if (!KNOWN.has(key)) return bad(`unknown parameter ${key.slice(0, 20)}`);
    const existing = params[key];
    if (existing === undefined) params[key] = value;
    else if (!REPEATABLE.has(key)) return bad(`${key} given twice`);
    else params[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
  }

  const brand = brandParam.safeParse(params.brand);
  const category = categoryParam.safeParse(params.category);
  if (!brand.success || !category.success) return bad('brand and category are required');

  const filters = readListingParams(params);
  const result = await searchCatalogue(brand.data, { ...filters, category: category.data });
  return NextResponse.json(result, {
    headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=600' },
  });
}
