// One-time Neon setup, run as the database OWNER by demos/_tools/provision.mjs (or by hand,
// see RUNBOOK.md). Applies the checked-in Drizzle migration and the deterministic synthetic
// catalogue in one Neon HTTP transaction, then grants the read-only role SELECT on the four
// catalogue tables. Refuses to run twice: it stops if the catalogue tables already exist.
import { neon } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { drizzle } from 'drizzle-orm/neon-http';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { attributes, categories, products, variants } from '../src/lib/db/schema.ts';
import { generateCatalogue } from '../src/lib/db/seed.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL to the Neon owner connection string');
const reader = process.env.PRISM_READER_ROLE ?? 'prism_reader';
if (!/^[a-z_][a-z0-9_]*$/.test(reader)) throw new Error('Invalid reader role name');

const client = neon(url);
const db = drizzle(client);
const existing = await client`SELECT to_regclass('public.products') AS t`;
if (existing[0]?.t) {
  console.log('Catalogue tables already exist; skipping migration and seed.');
} else {
  const catalogue = generateCatalogue();
  const migrations = readMigrationFiles({ migrationsFolder: './drizzle' });
  const queries: BatchItem<'pg'>[] = migrations.flatMap(({ sql: statements }) =>
    statements
      .filter((statement) => statement.trim())
      .map((statement) => db.execute(sql.raw(statement))),
  );
  queries.push(db.insert(categories).values(catalogue.categories));
  for (let offset = 0; offset < catalogue.products.length; offset += 500) {
    queries.push(db.insert(products).values(catalogue.products.slice(offset, offset + 500)));
  }
  for (let offset = 0; offset < catalogue.variants.length; offset += 500) {
    queries.push(db.insert(variants).values(catalogue.variants.slice(offset, offset + 500)));
    queries.push(db.insert(attributes).values(catalogue.attributes.slice(offset, offset + 500)));
  }
  await db.batch(queries as [BatchItem<'pg'>, ...BatchItem<'pg'>[]]);
  console.log(`Seeded ${catalogue.variants.length} synthetic SKUs into Neon.`);
}

// Read-only catalogue role: USAGE on the schema and SELECT on four tables, nothing else.
await client.query(`GRANT USAGE ON SCHEMA public TO ${reader}`);
await client.query(
  `GRANT SELECT ON TABLE public.categories, public.products, public.variants, public.attributes TO ${reader}`,
);
console.log(`Granted read-only access to ${reader}.`);
