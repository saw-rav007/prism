import { z } from 'zod';
import { brands } from '@/lib/catalogue/brands';

const key = 'prism-cart';
const cartChange = 'prism-cart-change';
const itemSchema = z.object({
  sku: z.string(),
  brand: z.enum(brands),
  title: z.string(),
  colour: z.string(),
  size: z.string(),
  priceCents: z.number().int().min(0).max(2_147_483_647),
  stock: z.number().int().min(1).max(65_535),
});
const lineSchema = itemSchema
  .extend({ quantity: z.number().int().positive() })
  .refine(({ stock, quantity }) => quantity <= stock);
const cartSchema = z.array(lineSchema);

export type CartItem = z.infer<typeof itemSchema>;
type CartLine = z.infer<typeof lineSchema>;

export function subscribeToCart(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === key || event.key === null) notify();
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener(cartChange, notify);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(cartChange, notify);
  };
}

export function cartSnapshot() {
  try {
    return localStorage.getItem(key) ?? '[]';
  } catch {
    return '[]';
  }
}

export function serverCartSnapshot() {
  return '[]';
}

export function parseCart(snapshot: string): CartLine[] {
  try {
    const result = cartSchema.safeParse(JSON.parse(snapshot));
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}

function saveCart(lines: CartLine[]) {
  try {
    localStorage.setItem(key, JSON.stringify(lines));
    window.dispatchEvent(new Event(cartChange));
    return true;
  } catch {
    return false;
  }
}

export function addToCart(item: CartItem) {
  const lines = parseCart(cartSnapshot());
  const quantity = (lines.find(({ sku }) => sku === item.sku)?.quantity ?? 0) + 1;
  if (quantity > item.stock) return 'All available units of this variant are already in your cart.';
  const nextLine = { ...item, quantity };
  const nextLines =
    quantity === 1
      ? [...lines, nextLine]
      : lines.map((line) => (line.sku === item.sku ? nextLine : line));
  return saveCart(nextLines) ? 'Added to cart.' : 'Your browser could not save the cart.';
}

export function updateCart(sku: string, quantity: number) {
  const lines = parseCart(cartSnapshot());
  const nextLines =
    quantity === 0
      ? lines.filter((line) => line.sku !== sku)
      : lines.map((line) =>
          line.sku === sku ? { ...line, quantity: Math.min(quantity, line.stock) } : line,
        );
  return saveCart(nextLines);
}
