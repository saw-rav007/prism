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
          <Link href="/cart" className="cart-link">
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="9" cy="20" r="1.5" />
              <circle cx="18" cy="20" r="1.5" />
              <path d="M2 3h3l2.7 12.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 7H6" />
            </svg>
            <span className="cart-label">Cart</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function StoreFooter() {
  return (
    <footer className="shell site-footer">
      Prism by Shipwright Labs · Concept build · Fictional brands and synthetic data ·{' '}
      <Link href="/performance">Performance proof</Link>
    </footer>
  );
}
