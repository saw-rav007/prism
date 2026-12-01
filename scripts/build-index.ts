// Build step: catalogue (Postgres / PGlite, the source of truth) -> public/index/<brand>.idx.gz
// Run with: npm run index (loads .env / .env.local exactly like `npm run seed` and Next).
// Fails if the catalogue is empty (run `npm run seed` first) so a build never ships an empty index.

import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { eq } from 'drizzle-orm';
import { getDatabase } from '../src/lib/db/db.ts';
import { attributes, products, variants } from '../src/lib/db/schema.ts';
import { brands } from '../src/lib/catalogue/brands.ts';
import { decodeIndex, encodeIndex } from '../src/search/index-format.ts';
import type { IndexRow } from '../src/search/types.ts';

const MAX_GZ_KB = 150; // ARCHITECTURE "Data": index <= 150 KB gz per brand

const db = getDatabase();
const rows: IndexRow[] = await db
  .select({
    brand: products.brand,
    category: products.category,
    title: products.title,
    sku: variants.sku,
    priceCents: variants.priceCents,
    stock: variants.stock,
    colour: attributes.colour,
    material: attributes.material,
    size: attributes.size,
    ratingTenths: products.ratingTenths,
    popularity: products.popularity,
  })
  .from(products)
  .innerJoin(variants, eq(variants.productId, products.id))
  .innerJoin(attributes, eq(attributes.sku, variants.sku));

if (rows.length === 0) {
  console.error('build-index: the catalogue is empty. Run `npm run seed` first.');
  process.exit(1);
}

mkdirSync('public/index', { recursive: true });
for (const brand of brands) {
  const bytes = encodeIndex(
    brand,
    rows.filter((r) => r.brand === brand),
  );
  // Validate before publishing: decodes with every invariant check and has the expected rows.
  const check = decodeIndex(bytes);
  if (check.count === 0 || check.brand !== brand) {
    console.error(`build-index: ${brand} index failed validation.`);
    process.exit(1);
  }
  const gz = gzipSync(bytes, { level: 9 });
  const gzKb = gz.length / 1024;
  if (gzKb > MAX_GZ_KB) {
    console.error(`build-index: ${brand} index is ${gzKb.toFixed(1)} KB gz (budget ${MAX_GZ_KB}).`);
    process.exit(1);
  }
  // Brand comes from the fixed enum. Shipped pre-compressed: the worker inflates it, so transfer size = gz size on any host.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  writeFileSync(`public/index/${brand}.idx.gz`, gz);
  console.log(`build-index: ${brand} ${bytes.length} bytes raw, ${gzKb.toFixed(1)} KB transferred`);
}
process.exit(0);
