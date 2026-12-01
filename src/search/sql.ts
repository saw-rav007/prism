// SQL implementation of SearchQuery -> SearchResult (slice 5, tier A). Used by /api/search
// before the client index has loaded, and as the reference in the parity test.

import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/db/db';
import { attributes, products, variants } from '@/lib/db/schema';
import type { Brand } from '@/lib/catalogue/brands';
import { listingWhere } from '@/lib/catalogue/query';
import { FACETS, PAGE_SIZE, type Facet, type FacetCount, type SearchQuery, type SearchResult } from './types';

const facetColumn = { colour: attributes.colour, material: attributes.material, size: attributes.size };

function joined() {
  return getDatabase()
    .select({
      brand: products.brand,
      category: products.category,
      title: products.title,
      sku: variants.sku,
      priceCents: variants.priceCents,
      stock: variants.stock,
      colour: attributes.colour,
      material: attributes.material,
      size: attributes.size,
    })
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .innerJoin(attributes, eq(attributes.sku, variants.sku));
}

async function facetCounts(brand: Brand, query: SearchQuery, facet: Facet): Promise<FacetCount[]> {
  const db = getDatabase();
  const column = facetColumn[facet];
  const value = sql<string>`${column} collate "C"`;
  const [present, counted] = await Promise.all([
    db
      .selectDistinct({ value })
      .from(products)
      .innerJoin(variants, eq(variants.productId, products.id))
      .innerJoin(attributes, eq(attributes.sku, variants.sku))
      .where(and(eq(products.brand, brand), eq(products.category, query.category)))
      .orderBy(value),
    db
      .select({ value: column, count: count() })
      .from(products)
      .innerJoin(variants, eq(variants.productId, products.id))
      .innerJoin(attributes, eq(attributes.sku, variants.sku))
      .where(listingWhere(brand, query.category, query, facet))
      .groupBy(column),
  ]);
  const byValue = new Map(counted.map((r) => [r.value, Number(r.count)]));
  return present.map((r) => ({ value: r.value, count: byValue.get(r.value) ?? 0 }));
}

export async function searchCatalogue(brand: Brand, query: SearchQuery): Promise<SearchResult> {
  const page = Math.max(1, Math.floor(query.page));
  const where = listingWhere(brand, query.category, query);
  const order = {
    popular: desc(products.popularity),
    price: asc(variants.priceCents),
    'price-desc': desc(variants.priceCents),
    rating: desc(products.ratingTenths),
  }[query.sort];
  const skuOrder = sql`${variants.sku} collate "C"`;
  const [items, [total], ...facetLists] = await Promise.all([
    joined()
      .where(where)
      .orderBy(order, skuOrder)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    getDatabase()
      .select({ count: count() })
      .from(products)
      .innerJoin(variants, eq(variants.productId, products.id))
      .innerJoin(attributes, eq(attributes.sku, variants.sku))
      .where(where),
    ...FACETS.map((f) => facetCounts(brand, query, f)),
  ]);
  const facets = Object.fromEntries(FACETS.map((f, i) => [f, facetLists[i]!])) as Record<Facet, FacetCount[]>;
  return { total: Number(total?.count ?? 0), page, items, facets };
}
