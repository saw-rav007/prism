import Link from 'next/link';
import { CartContents } from '@/components/cart/CartContents';
import { StoreFooter, StoreHeader } from '@/components/StoreHeader';

export const metadata = { title: 'Cart' };

export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const checkout = (await searchParams).checkout === '1';

  return (
    <div className="store">
      <StoreHeader />
      <main className="shell section-space">
        <p className="eyebrow">Prism · Concept build</p>
        <h1>{checkout ? 'Checkout' : 'Your cart'}</h1>
        {checkout ? (
          <section className="empty-state">
            <h2>Concept build: no real checkout</h2>
            <p>No order is placed and no payment is collected.</p>
            <Link className="button" href="/cart">
              Back to cart
            </Link>
          </section>
        ) : (
          <CartContents />
        )}
      </main>
      <StoreFooter />
    </div>
  );
}
