import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductCard } from '@/components/ProductCard';
import { ListingFilters, ListingSearch } from '@/components/listing/ListingFilters';
import { brandDetails } from '@/lib/catalogue/brands';
import {
  brandParam,
  categoryParam,
  getCategories,
  getListing,
  listingEntries,
  pageSize,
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
  const filters = readListingParams(await searchParams);
  const { items, total, facets } = await getListing(brand, category.slug, filters);
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  if (filters.page > lastPage) notFound();

  function pageHref(page: number) {
    const query = new URLSearchParams(listingEntries(filters));
    if (page > 1) query.set('page', String(page));
    return query.size ? `${path}?${query}` : path;
  }

  return (
    <main className="shell section-space">
      <p className="eyebrow">
        <Link href={`/${brand}`}>{brandDetails[brand].name}</Link> / Collections
      </p>
      <h1>{category.name}</h1>
      <div className="listing-layout">
        <ListingFilters
          key={pageHref(filters.page)}
          path={path}
          filters={filters}
          options={facets ?? { colour: [], material: [], size: [] }}
          categories={categories.map(({ slug, name }) => ({
            href: `${base}/${slug}`,
            label: name,
          }))}
        />
        <section aria-labelledby="results-title">
          <ListingSearch key={pageHref(filters.page)} path={path} filters={filters} />
          <h2 className="listing-count" id="results-title" aria-live="polite">
            {total.toLocaleString('en-US')} {total === 1 ? 'result' : 'results'}
          </h2>
          {items.length ? (
            <div className="listing-grid">
              {items.map((item) => (
                <ProductCard key={item.sku} item={item} />
              ))}
            </div>
          ) : (
            <p className="empty-state">
              No matching products. Try another search or clear the filters.
            </p>
          )}
          {lastPage > 1 && (
            <nav className="pagination actions" aria-label="Result pages">
              {filters.page > 1 && (
                <Link
                  className="button button-secondary"
                  href={pageHref(filters.page - 1)}
                  rel="prev"
                >
                  Previous
                </Link>
              )}
              <span>
                Page {filters.page} of {lastPage}
              </span>
              {filters.page < lastPage && (
                <Link
                  className="button button-secondary"
                  href={pageHref(filters.page + 1)}
                  rel="next"
                >
                  Next
                </Link>
              )}
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}
