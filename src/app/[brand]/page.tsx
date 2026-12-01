import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductArt } from '@/components/ProductArt';
import { brandDetails } from '@/lib/catalogue/brands';
import { brandParam, getCategories, getFeaturedCollections } from '@/lib/catalogue/query';

type Props = { params: Promise<{ brand: string }> };

export async function generateMetadata({ params }: Props) {
  const brand = brandParam.safeParse((await params).brand);
  if (!brand.success) notFound();
  return {
    title: brandDetails[brand.data].name,
    description: brandDetails[brand.data].description,
  };
}

export default async function BrandHome({ params }: Props) {
  const parsed = brandParam.safeParse((await params).brand);
  if (!parsed.success) notFound();
  const brand = parsed.data;
  const identity = brandDetails[brand];
  const [categories, featured] = await Promise.all([
    getCategories(brand),
    getFeaturedCollections(brand),
  ]);

  return (
    <main className="shell">
      <section className="brand-hero">
        <p className="eyebrow">{identity.name} · Fictional brand</p>
        <h1>{identity.line}</h1>
        <p>{identity.description}</p>
        <a className="button" href="#collections">
          Explore collections
        </a>
      </section>
      <section className="section-space" id="collections" aria-labelledby="collections-title">
        <h2 id="collections-title">Collections</h2>
        <div className="collection-grid">
          {categories.map((category) => {
            const item = featured.find(({ category: slug }) => slug === category.slug);
            return (
              <article className="product-card" key={category.slug}>
                <Link href={`/${brand}/c/${category.slug}`}>
                  {item && <ProductArt {...item} title={`${item.title} in ${item.colour}`} />}
                  <div className="card-copy">
                    <h3>{category.name}</h3>
                  </div>
                </Link>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
