import Link from 'next/link';
import { ProductArt } from '@/components/ProductArt';
import { StoreFooter, StoreHeader } from '@/components/StoreHeader';
import { brandDetails, brands } from '@/lib/catalogue/brands';
import { getFeaturedCollections } from '@/lib/catalogue/query';
import { readProof } from '@/lib/proof';

export default async function Home() {
  const [proof, collections] = await Promise.all([readProof(), getFeaturedCollections()]);

  return (
    <div className="store">
      <StoreHeader />
      <main className="shell">
        <section className="brand-hero">
          <p className="eyebrow">Shipwright Labs · Concept build</p>
          <h1>One storefront engine. Distinct brand identities.</h1>
          <p>
            Explore a shared catalogue through fictional storefronts for outdoor gear, audio and
            home.
          </p>
          <a className="button" href="#storefronts">
            Choose a storefront
          </a>
        </section>
        <section className="start-here" aria-labelledby="start-here-title">
          <h2 id="start-here-title">Start here: try it in sixty seconds</h2>
          <ul>
            <li>
              <a href="#storefronts">Pick a brand</a> and open a collection.
            </li>
            <li>
              <strong>Filter and search</strong> for products in the collection.
            </li>
            <li>
              <strong>Switch themes</strong> by choosing another brand in the header.
            </li>
          </ul>
        </section>
        <section className="section-space" id="storefronts" aria-labelledby="storefronts-title">
          <h2 id="storefronts-title">Storefronts</h2>
          <div className="collection-grid">
            {brands.map((brand) => (
              <article className="brand-preview" key={brand} data-brand={brand}>
                <Link href={`/${brand}`} className="card-copy">
                  <h3>{brandDetails[brand].name}</h3>
                  <p>{brandDetails[brand].description}</p>
                  <span className="storefront-link">
                    Explore storefront <span aria-hidden="true">↗</span>
                  </span>
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section className="section-space" aria-labelledby="featured-title">
          <h2 id="featured-title">Featured collections</h2>
          <div className="collection-grid">
            {brands.map((brand) => {
              const item = collections.find((collection) => collection.brand === brand);
              if (!item) return null;
              return (
                <article className="product-card" key={brand}>
                  <Link href={`/${brand}/c/${item.category}`}>
                    <ProductArt {...item} title={`${item.title} in ${item.colour}`} />
                    <div className="card-copy">
                      <p className="eyebrow">{brandDetails[brand].name}</p>
                      <h3>{item.categoryName}</h3>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
        <section className="proof-panel" aria-labelledby="home-proof">
          <h2 id="home-proof">Performance proof</h2>
          <p>
            {proof
              ? `Lighthouse mobile performance score: ${proof.lighthouse.mobile.performance}`
              : 'not measured yet'}
          </p>
          <Link href="/performance">See measurements</Link>
        </section>
      </main>
      <StoreFooter />
    </div>
  );
}
