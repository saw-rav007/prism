import Link from 'next/link';
import { brandDetails, brands, type Brand } from '@/lib/catalogue/brands';

export function StoreHeader({ brand }: { brand?: Brand }) {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link className="wordmark" href="/">
          Prism
        </Link>
        <nav className="brand-nav" aria-label="Brands">
          {brands.map((option) => (
            <Link
              key={option}
              href={`/${option}`}
              aria-current={brand === option ? 'true' : undefined}
            >
              {brandDetails[option].name}
            </Link>
          ))}
        </nav>
        <nav className="utility-nav" aria-label="Prism">
          <Link href="/performance">Performance</Link>
          <Link href="/cart">Cart</Link>
        </nav>
      </div>
    </header>
  );
}

export function StoreFooter() {
  return (
    <footer className="shell site-footer">
      Prism by Shipwright Labs · Concept build · Fictional brands and synthetic data
    </footer>
  );
}
