import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddToCart } from '@/components/cart/AddToCart';
import { ArtTransition } from '@/components/ArtTransition';
import { ProductArt } from '@/components/ProductArt';
import { artTransitionName } from '@/components/ProductCard';
import { brandDetails } from '@/lib/catalogue/brands';
import { formatPrice } from '@/lib/catalogue/price';
import { brandParam, getCategories, getProductVariants, skuParam } from '@/lib/catalogue/query';

type Props = { params: Promise<{ brand: string; sku: string }> };

async function readProduct({ brand: brandSlug, sku }: Awaited<Props['params']>) {
  const parsedBrand = brandParam.safeParse(brandSlug);
  const parsedSku = skuParam.safeParse(sku);
  if (!parsedSku.success || !parsedBrand.success) notFound();
  const variants = await getProductVariants(parsedBrand.data, parsedSku.data);
  const item = variants.find((variant) => variant.sku === parsedSku.data);
  if (!item) notFound();
  return { item, variants, brand: parsedBrand.data };
}

export async function generateMetadata({ params }: Props) {
  const { item, brand } = await readProduct(await params);
  return { title: `${item.title} · ${brandDetails[brand].name}` };
}

export default async function ProductPage({ params }: Props) {
  const { item, variants, brand } = await readProduct(await params);
  const categories = await getCategories(brand);
  const category = categories.find(({ slug }) => slug === item.category);
  if (!category) notFound();
  const available = variants.filter(({ stock }) => stock > 0);
  const selected = item.stock > 0 ? item : available[0];

  return (
    <main className="shell section-space">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link href={`/${brand}`}>{brandDetails[brand].name}</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/${brand}/c/${category.slug}`}>{category.name}</Link>
      </nav>
      <div className="product-layout">
        <section aria-label="Product gallery" className="gallery">
          <ArtTransition name={artTransitionName(item.sku)}>
            <div className="card-art">
              <ProductArt {...item} title={`${item.title} in ${item.colour}, ${item.size}`} />
            </div>
          </ArtTransition>
          {variants.length > 1 && (
            <nav className="gallery-options" aria-label="Preview variants">
              {variants
                .filter(({ sku }) => sku !== item.sku)
                .map((variant) => (
                  <Link
                    className="gallery-option"
                    key={variant.sku}
                    href={`/${brand}/p/${variant.sku}`}
                    prefetch={false}
                  >
                    <ProductArt
                      {...variant}
                      title={`${variant.title} in ${variant.colour}, ${variant.size}`}
                    />
                    <span>
                      {variant.colour} · {variant.size}
                    </span>
                  </Link>
                ))}
            </nav>
          )}
        </section>
        <section className="buy-box" aria-labelledby="product-title">
          <p className="eyebrow">{category.name}</p>
          <h1 id="product-title">{item.title}</h1>
          <p className="product-price">{formatPrice(item.priceCents)}</p>
          <p className="muted">
            {item.material} · {item.colour} · {item.size}
          </p>
          {item.stock === 0 && <p className="muted">The pictured variant is out of stock.</p>}
          <AddToCart
            key={item.sku}
            items={available.map(({ sku, brand, title, colour, size, priceCents, stock }) => ({
              sku,
              brand,
              title,
              colour,
              size,
              priceCents,
              stock,
            }))}
          >
            <fieldset className="variant-options">
              <legend>Choose a variant</legend>
              {variants.map((variant) => (
                <label className="variant-option" key={variant.sku}>
                  <input
                    type="radio"
                    name="sku"
                    value={variant.sku}
                    defaultChecked={variant.sku === selected?.sku}
                    disabled={!variant.stock}
                    required
                  />
                  <span>
                    {variant.colour} · {variant.size}
                    {!variant.stock && <small>Out of stock</small>}
                  </span>
                  <span>{formatPrice(variant.priceCents)}</span>
                </label>
              ))}
            </fieldset>
          </AddToCart>
          <Link href="/cart">View cart</Link>
        </section>
      </div>
    </main>
  );
}
