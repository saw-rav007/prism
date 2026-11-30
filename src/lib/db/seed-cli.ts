import { migrate } from 'drizzle-orm/pglite/migrator';
import { migrationsFolder, openLocalDatabase } from './db.ts';
import { seedLocalCatalogue } from './seed-local.ts';

const { client, db } = openLocalDatabase();
try {
  await migrate(db, { migrationsFolder });
  const count = await seedLocalCatalogue(db);
  console.log(`Seeded ${count} synthetic SKUs into local PGlite.`);
} finally {
  await client.close();
}
