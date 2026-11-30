import { sql } from 'drizzle-orm';
import type { openLocalDatabase } from './db';
import { attributes, categories, products, variants } from './schema.ts';
import { generateCatalogue } from './seed.ts';

export async function seedLocalCatalogue(db: ReturnType<typeof openLocalDatabase>['db']) {
  const catalogue = generateCatalogue();
  await db.transaction(async (tx) => {
    await tx
      .insert(categories)
      .values(catalogue.categories)
      .onConflictDoUpdate({
        target: [categories.brand, categories.slug],
        set: { name: sql`excluded.name` },
      });

    for (let offset = 0; offset < catalogue.products.length; offset += 500) {
      await tx
        .insert(products)
        .values(catalogue.products.slice(offset, offset + 500))
        .onConflictDoUpdate({
          target: products.id,
          set: {
            brand: sql`excluded.brand`,
            category: sql`excluded.category`,
            title: sql`excluded.title`,
            ratingTenths: sql`excluded.rating_tenths`,
            ratingCount: sql`excluded.rating_count`,
            popularity: sql`excluded.popularity`,
          },
        });
    }

    for (let offset = 0; offset < catalogue.variants.length; offset += 500) {
      await tx
        .insert(variants)
        .values(catalogue.variants.slice(offset, offset + 500))
        .onConflictDoUpdate({
          target: variants.sku,
          set: {
            productId: sql`excluded.product_id`,
            priceCents: sql`excluded.price_cents`,
            stock: sql`excluded.stock`,
          },
        });
      await tx
        .insert(attributes)
        .values(catalogue.attributes.slice(offset, offset + 500))
        .onConflictDoUpdate({
          target: attributes.sku,
          set: {
            colour: sql`excluded.colour`,
            material: sql`excluded.material`,
            size: sql`excluded.size`,
          },
        });
    }
  });
  return catalogue.variants.length;
}
