import { asc, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { expect, test } from 'vitest';
import { migrationsFolder, openLocalDatabase } from './db';
import { attributes, products, variants } from './schema';
import { generateCatalogue, SKU_COUNT } from './seed';
import { seedLocalCatalogue } from './seed-local';

test('generates byte-identical synthetic catalogues with 10,000 unique integer-cent SKUs', () => {
  const first = generateCatalogue();
  expect(JSON.stringify(generateCatalogue())).toBe(JSON.stringify(first));
  expect(first.variants).toHaveLength(10_000);
  expect(new Set(first.variants.map(({ sku }) => sku)).size).toBe(SKU_COUNT);
  expect(first.attributes.map(({ sku }) => sku)).toEqual(first.variants.map(({ sku }) => sku));
  expect(
    first.variants.every(({ priceCents }) => Number.isInteger(priceCents) && priceCents > 0),
  ).toBe(true);

  const brandByProduct = new Map(first.products.map(({ id, brand }) => [id, brand]));
  const mix = Map.groupBy(first.variants, ({ productId }) => brandByProduct.get(productId));
  expect([...mix].map(([brand, skus]) => [brand, skus.length])).toEqual([
    ['fern-and-flint', 4000],
    ['nocturne', 3200],
    ['paloma', 2800],
  ]);
  expect(first.variants.some(({ stock }) => stock === 0)).toBe(true);
  expect(first.products.some(({ ratingCount }) => ratingCount === 0)).toBe(true);
});

test('applies the migration and reseeds the same rows in memory', async () => {
  const { client, db } = openLocalDatabase('memory://');
  try {
    await migrate(db, { migrationsFolder });
    const readSkus = () =>
      db
        .select({
          sku: variants.sku,
          brand: products.brand,
          priceCents: variants.priceCents,
          stock: variants.stock,
          colour: attributes.colour,
          material: attributes.material,
          size: attributes.size,
        })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .innerJoin(attributes, eq(attributes.sku, variants.sku))
        .orderBy(asc(variants.sku));

    await seedLocalCatalogue(db);
    const first = await readSkus();
    expect(first).toHaveLength(SKU_COUNT);
    expect(first.every(({ priceCents }) => Number.isInteger(priceCents))).toBe(true);
    await seedLocalCatalogue(db);
    expect(await readSkus()).toEqual(first);
  } finally {
    await client.close();
  }
});
