import { NextResponse, type NextRequest } from 'next/server';
import { brandParam, categoryParam, readListingParams } from '@/lib/catalogue/query';
import { searchCatalogue } from '@/search/sql';

// SQL fallback for listing queries before the client index loads (ARCHITECTURE "Query engine").
// Same SearchResult shape as the worker. Read-only, validated input, synthetic catalogue.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const brand = brandParam.safeParse(url.searchParams.get('brand'));
  const category = categoryParam.safeParse(url.searchParams.get('category'));
  if (!brand.success || !category.success) {
    return NextResponse.json({ error: 'brand and category are required' }, { status: 400 });
  }
  const params: Record<string, string | string[]> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(key);
    params[key] = all.length === 1 ? all[0]! : all;
  }
  const filters = readListingParams(params);
  const result = await searchCatalogue(brand.data, { ...filters, category: category.data });
  return NextResponse.json(result, {
    headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=600' },
  });
}
