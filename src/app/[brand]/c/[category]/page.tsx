import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductCard } from '@/components/ProductCard';
import { ListingApp } from '@/components/listing/ListingApp';
import { ResultsGrid } from '@/components/listing/ResultsGrid';
import { searchCatalogue } from '@/search/sql';
import { PAGE_SIZE } from '@/search/types';
import { brandDetails } from '@/lib/catalogue/brands';
import {
  brandParam,
  categoryParam,
  getCategories,
  readListingParams,
} from '@/lib/catalogue/query';

type Props = {
  params: Promise<{ brand: string; category: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function readCategory(params: Props['params']) {
  const route = await params;
  const parsedBrand = brandParam.safeParse(route.brand);
  const parsedCategory = categoryParam.safeParse(route.category);
  if (!parsedBrand.success || !parsedCategory.success) notFound();
  const brand = parsedBrand.data;
  const categories = await getCategories(brand);
  const category = categories.find(({ slug }) => slug === parsedCategory.data);
  if (!category) notFound();
  return { brand, categories, category };
}

export async function generateMetadata({ params }: Props) {
  const { brand, category } = await readCategory(params);
  return { title: `${category.name} · ${brandDetails[brand].name}` };
}

export default async function ListingPage({ params, searchParams }: Props) {
  const { brand, categories, category } = await readCategory(params);
  const base = `/${brand}/c`;
  const path = `${base}/${category.slug}`;
  const query = { ...readListingParams(await searchParams), category: category.slug };
  // Same query engine contract as the worker and /api/search (SearchResult incl. facet counts).
  const result = await searchCatalogue(brand, query);
  const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  if (query.page > lastPage) notFound();

  return (
    <main className="shell section-space">
      <p className="eyebrow">
        <Link href={`/${brand}`}>{brandDetails[brand].name}</Link> / Collections
      </p>
      <h1>{category.name}</h1>
      <ListingApp
        brand={brand}
        category={category.slug}
        path={path}
        categories={categories.map(({ slug, name }) => ({ href: `${base}/${slug}`, label: name }))}
        initialQuery={query}
        initialResult={{ total: result.total, facets: result.facets }}
      >
        <ResultsGrid hasItems={result.items.length > 0}>
          {result.items.map((item) => <ProductCard key={item.sku} item={item} />)}
        </ResultsGrid>
      </ListingApp>
    </main>
  );
}
