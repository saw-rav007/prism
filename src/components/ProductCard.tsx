import Link from 'next/link';
import type { CatalogueItem } from '@/lib/catalogue/query';
import { formatPrice } from '@/lib/catalogue/price';
import { ProductArt } from './ProductArt';

export function ProductCard({ item }: { item: CatalogueItem }) {
  return (
    <article className="product-card">
      <Link href={`/${item.brand}/p/${item.sku}`} prefetch={false}>
        <ProductArt {...item} title={`${item.title} in ${item.colour}`} />
        <div className="card-copy">
          <h3>{item.title}</h3>
          <p className="muted">
            {item.colour} · {item.size}
          </p>
          <p className="card-price">{formatPrice(item.priceCents)}</p>
          {item.stock === 0 && <p className="muted">Out of stock</p>}
        </div>
      </Link>
    </article>
  );
}
