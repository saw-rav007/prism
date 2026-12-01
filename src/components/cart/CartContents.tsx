'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { brandDetails } from '@/lib/catalogue/brands';
import { formatPrice } from '@/lib/catalogue/price';
import {
  cartSnapshot,
  parseCart,
  serverCartSnapshot,
  subscribeToCart,
  updateCart,
} from './cartStore';

export function CartContents() {
  const lines = parseCart(useSyncExternalStore(subscribeToCart, cartSnapshot, serverCartSnapshot));
  const [error, setError] = useState('');
  const subtotal = lines.reduce((sum, { quantity, priceCents }) => sum + quantity * priceCents, 0);

  function update(sku: string, quantity: number) {
    setError(updateCart(sku, quantity) ? '' : 'Your browser could not update the cart.');
  }

  if (!lines.length) {
    return (
      <div className="empty-state">
        <p>Your cart is empty.</p>
        <Link href="/">Explore the storefronts</Link>
      </div>
    );
  }

  return (
    <div className="cart-layout">
      <ul className="cart-lines">
        {lines.map(({ sku, brand, title, colour, size, quantity, priceCents, stock }) => (
          <li className="cart-line" key={sku}>
            <div>
              <p className="eyebrow">{brandDetails[brand].name}</p>
              <h2>
                <Link href={`/${brand}/p/${sku}`}>{title}</Link>
              </h2>
              <p className="muted">
                {colour} · {size} · {formatPrice(priceCents)} each
              </p>
            </div>
            <div className="actions">
              <div
                className="quantity"
                role="group"
                aria-label={`Quantity for ${title}, ${colour}, ${size}`}
              >
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1}
                  onClick={() => update(sku, quantity - 1)}
                >
                  −
                </button>
                <output aria-label="Quantity">{quantity}</output>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= stock}
                  onClick={() => update(sku, quantity + 1)}
                >
                  +
                </button>
              </div>
              <button className="text-button" type="button" onClick={() => update(sku, 0)}>
                Remove
              </button>
            </div>
            <strong>{formatPrice(quantity * priceCents)}</strong>
          </li>
        ))}
      </ul>
      <aside className="summary">
        <h2>Summary</h2>
        <dl className="subtotal">
          <dt>Subtotal</dt>
          <dd>{formatPrice(subtotal)}</dd>
        </dl>
        <Link className="button" href="/cart?checkout=1">
          Checkout
        </Link>
      </aside>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
