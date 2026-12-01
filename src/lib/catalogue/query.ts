import { and, asc, count, desc, eq, gt, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { cache } from 'react';
import { z } from 'zod';
import { getDatabase } from '@/lib/db/db';
import { attributes, categories, products, variants } from '@/lib/db/schema';
import { searchTerms } from '@/search/types';
import { brands, type Brand } from './brands';

export const brandParam = z.enum(brands);
export const categoryParam = z
  .string()
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-]*$/);
export const skuParam = z
  .string()
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
export const pageSize = 24;
export const sorts = {
  popular: 'Most popular',
  price: 'Price, low to high',
  'price-desc': 'Price, high to low',
  rating: 'Highest rated',
};

const facetValue = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[\x20-\x7e]+$/);
const priceCents = z
  .string()
  .max(11)
  .regex(/^(?:\d+|\d*\.\d\d?)$/)
  .transform((value) => {
    const [dollars, cents = ''] = value.split('.');
    return Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
  })
  .pipe(z.number().max(2_147_483_647));
const sortParam = z.enum(['popular', 'price', 'price-desc', 'rating']);
const pageParam = z
  .string()
  .regex(/^[1-9]\d{0,5}$/)
  .transform(Number);
const ratingParam = z.enum(['3', '4', '5']).transform((value) => Number(value) * 10);

export function readListingParams(params: Record<string, string | string[] | undefined>) {
  function read<T>(key: string, schema: z.ZodType<T>) {
    const result = schema.safeParse(params[key]);
    return result.success ? result.data : undefined;
  }

  function facet(key: string) {
    const value = params[key];
    const result = z
      .array(facetValue)
      .max(30)
      .safeParse(typeof value === 'string' ? [value] : value);
    return result.success ? [...new Set(result.data)] : [];
  }

  return {
    q: read('q', z.string().trim().max(120)) ?? '',
    sort: read('sort', sortParam) ?? 'popular',
    page: read('page', pageParam) ?? 1,
    colour: facet('colour'),
    material: facet('material'),
    size: facet('size'),
    min: read('min', priceCents),
    max: read('max', priceCents),
    stock: read('stock', z.literal('1')) === '1',
    rating: read('rating', ratingParam),
  };
}

export type ListingParams = ReturnType<typeof readListingParams>;

export function listingEntries(filters: ListingParams): [string, string][] {
  const { q, sort, min, max, stock, rating } = filters;
  const entries: [string, string][] = [];
  if (q) entries.push(['q', q]);
  if (sort !== 'popular') entries.push(['sort', sort]);
  for (const key of ['colour', 'material', 'size'] as const) {
    for (const value of filters[key]) entries.push([key, value]);
  }
  if (min !== undefined) entries.push(['min', (min / 100).toFixed(2)]);
  if (max !== undefined) entries.push(['max', (max / 100).toFixed(2)]);
  if (stock) entries.push(['stock', '1']);
  if (rating !== undefined) entries.push(['rating', String(rating / 10)]);
  return entries;
}

const itemColumns = {
  brand: products.brand,
  category: products.category,
  title: products.title,
  sku: variants.sku,
  priceCents: variants.priceCents,
  stock: variants.stock,
  colour: attributes.colour,
  material: attributes.material,
  size: attributes.size,
};

function catalogueRows() {
  return getDatabase()
    .select(itemColumns)
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .innerJoin(attributes, eq(attributes.sku, variants.sku));
}

export type CatalogueItem = Awaited<ReturnType<typeof catalogueRows>>[number];

export const getCategories = cache(async (brand: Brand) => {
  return getDatabase()
    .select()
    .from(categories)
    .where(eq(categories.brand, brand))
    .orderBy(categories.name);
});

export function getFeaturedCollections(brand?: Brand) {
  return getDatabase()
    .selectDistinctOn([products.brand, products.category], {
      ...itemColumns,
      categoryName: categories.name,
    })
    .from(products)
    .innerJoin(
      categories,
      and(eq(categories.brand, products.brand), eq(categories.slug, products.category)),
    )
    .innerJoin(variants, eq(variants.productId, products.id))
    .innerJoin(attributes, eq(attributes.sku, variants.sku))
    .where(and(brand === undefined ? undefined : eq(products.brand, brand), gt(variants.stock, 0)))
    .orderBy(products.brand, products.category, desc(products.popularity), variants.sku);
}

type FacetName = 'colour' | 'material' | 'size';

// WHERE clause for a listing. `omit` drops one facet's own filter (disjunctive facet counts).
// Semantics are shared with the client index engine (src/search/types.ts).
export function listingWhere(
  brand: Brand,
  category: string,
  filters: Omit<ListingParams, 'sort' | 'page'>,
  omit?: FacetName,
) {
  const terms = searchTerms(filters.q);
  return and(
    eq(products.brand, brand),
    eq(products.category, category),
    ...terms.map((term) => {
      const contains = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      return or(
        ilike(products.title, contains),
        ilike(variants.sku, contains),
        ilike(attributes.colour, contains),
        ilike(attributes.material, contains),
        ilike(attributes.size, contains),
      );
    }),
    filters.colour.length && omit !== 'colour' ? inArray(attributes.colour, filters.colour) : undefined,
    filters.material.length && omit !== 'material' ? inArray(attributes.material, filters.material) : undefined,
    filters.size.length && omit !== 'size' ? inArray(attributes.size, filters.size) : undefined,
    filters.min === undefined ? undefined : gte(variants.priceCents, filters.min),
    filters.max === undefined ? undefined : lte(variants.priceCents, filters.max),
    filters.stock ? gt(variants.stock, 0) : undefined,
    filters.rating === undefined ? undefined : gte(products.ratingTenths, filters.rating),
  );
}

export async function getListing(brand: Brand, category: string, filters: ListingParams) {
  const scope = and(eq(products.brand, brand), eq(products.category, category));
  const where = listingWhere(brand, category, filters);
  const order = {
    popular: desc(products.popularity),
    price: asc(variants.priceCents),
    'price-desc': desc(variants.priceCents),
    rating: desc(products.ratingTenths),
  };
  const db = getDatabase();
  const [items, [total], [facets]] = await Promise.all([
    catalogueRows()
      .where(where)
      .orderBy(order[filters.sort], sql`${variants.sku} collate "C"`)
      .limit(pageSize)
      .offset((filters.page - 1) * pageSize),
    db
      .select({ count: count() })
      .from(products)
      .innerJoin(variants, eq(variants.productId, products.id))
      .innerJoin(attributes, eq(attributes.sku, variants.sku))
      .where(where),
    db
      .select({
        colour: sql<
          string[]
        >`coalesce(json_agg(distinct ${attributes.colour} collate "C" order by ${attributes.colour} collate "C"), '[]')`,
        material: sql<
          string[]
        >`coalesce(json_agg(distinct ${attributes.material} collate "C" order by ${attributes.material} collate "C"), '[]')`,
        size: sql<
          string[]
        >`coalesce(json_agg(distinct ${attributes.size} collate "C" order by ${attributes.size} collate "C"), '[]')`,
      })
      .from(products)
      .innerJoin(variants, eq(variants.productId, products.id))
      .innerJoin(attributes, eq(attributes.sku, variants.sku))
      .where(scope),
  ]);
  return { items, total: total?.count ?? 0, facets };
}

export const getProductVariants = cache(async (brand: Brand, sku: string) => {
  const product = getDatabase()
    .select({ id: variants.productId })
    .from(variants)
    .where(eq(variants.sku, sku));
  return catalogueRows()
    .where(and(eq(products.brand, brand), eq(products.id, product)))
    .orderBy(variants.sku);
});
