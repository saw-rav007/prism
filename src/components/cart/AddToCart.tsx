'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import type { CartItem } from './cartStore';

export function AddToCart({ children, items }: { children: ReactNode; items: CartItem[] }) {
  const [status, setStatus] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sku = new FormData(event.currentTarget).get('sku');
    const item = items.find((variant) => variant.sku === sku);
    if (!item) {
      setStatus('Choose an available variant.');
      return;
    }
    try {
      const { addToCart } = await import('./cartStore');
      setStatus(addToCart(item));
    } catch {
      setStatus('Your browser could not save the cart.');
    }
  }

  if (!items.length)
    return (
      <div className="buy-form">
        {children}
        <p>Out of stock</p>
      </div>
    );

  return (
    <form className="buy-form" onSubmit={submit}>
      {children}
      <button className="button" type="submit">
        Add to cart
      </button>
      <p className="cart-status" role="status">
        {status}
      </p>
    </form>
  );
}
