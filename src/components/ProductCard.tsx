import Link from 'next/link';
import { ArtTransition } from '@/components/ArtTransition';
import type { SearchItem } from '@/search/types';
import { formatPrice } from '@/lib/catalogue/price';
import { ProductArt } from './ProductArt';

// Shared by the server-rendered first page and the client grid, so both produce the same markup.
// The art carries a view-transition name that the product page reuses (listing -> product).
export function artTransitionName(sku: string) {
  return `art-${sku.replace(/[^A-Za-z0-9-]/g, '-')}`;
}

export function ProductCard({ item }: { item: SearchItem }) {
  return (
    <article className="product-card" data-sku={item.sku}>
      <Link href={`/${item.brand}/p/${item.sku}`} prefetch={false}>
        <ArtTransition name={artTransitionName(item.sku)}>
          <div className="card-art">
            <ProductArt {...item} title={`${item.title} in ${item.colour}`} />
          </div>
        </ArtTransition>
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
