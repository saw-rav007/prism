import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
} from 'drizzle-orm/pg-core';
import { brands } from '../catalogue/brands.ts';

export const brand = pgEnum('brand', brands);

export const categories = pgTable(
  'categories',
  { brand: brand().notNull(), slug: text().notNull(), name: text().notNull() },
  (table) => [primaryKey({ columns: [table.brand, table.slug] })],
);

export const products = pgTable(
  'products',
  {
    id: integer().primaryKey(),
    brand: brand().notNull(),
    category: text().notNull(),
    title: text().notNull(),
    ratingTenths: smallint('rating_tenths').notNull(),
    ratingCount: integer('rating_count').notNull(),
    popularity: integer().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.brand, table.category],
      foreignColumns: [categories.brand, categories.slug],
    }),
    index('products_brand_category_idx').on(table.brand, table.category),
    check(
      'products_rating_range',
      sql`(${table.ratingCount} = 0 AND ${table.ratingTenths} = 0) OR
          (${table.ratingCount} > 0 AND ${table.ratingTenths} BETWEEN 10 AND 50)`,
    ),
    check('products_popularity_nonnegative', sql`${table.popularity} >= 0`),
  ],
);

export const variants = pgTable(
  'variants',
  {
    sku: text().primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    priceCents: integer('price_cents').notNull(),
    stock: integer().notNull(),
  },
  (table) => [
    index('variants_product_id_idx').on(table.productId),
    check('variants_price_nonnegative', sql`${table.priceCents} >= 0`),
    check('variants_stock_range', sql`${table.stock} BETWEEN 0 AND 65535`),
  ],
);

export const attributes = pgTable('attributes', {
  sku: text()
    .primaryKey()
    .references(() => variants.sku),
  colour: text().notNull(),
  material: text().notNull(),
  size: text().notNull(),
});
