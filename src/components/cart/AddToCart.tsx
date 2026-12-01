'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { addToCart, type CartItem } from './cartStore';

export function AddToCart({ children, items }: { children: ReactNode; items: CartItem[] }) {
  const [status, setStatus] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sku = new FormData(event.currentTarget).get('sku');
    const item = items.find((variant) => variant.sku === sku);
    setStatus(item ? addToCart(item) : 'Choose an available variant.');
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
