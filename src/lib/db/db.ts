import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { neon } from '@neondatabase/serverless';
import { drizzle as neonDrizzle } from 'drizzle-orm/neon-http';
import { drizzle as pgliteDrizzle } from 'drizzle-orm/pglite';
import { z } from 'zod';
import * as schema from './schema.ts';

const databaseUrl = z.url({ protocol: /^postgres(?:ql)?$/ });
export const migrationsFolder = './drizzle';

export function openLocalDatabase(directory = process.env.PGLITE_DIR || '.data/prism') {
  if (directory !== 'memory://') {
    // The configured PGlite directory is trusted server configuration.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    mkdirSync(directory, { recursive: true });
  }
  const client = new PGlite(directory);
  const db = pgliteDrizzle(client, { schema });
  return { client, db };
}

function openDatabase() {
  const url = process.env.DATABASE_URL;
  return url ? neonDrizzle(neon(databaseUrl.parse(url)), { schema }) : openLocalDatabase().db;
}

let database: ReturnType<typeof openDatabase> | undefined;

export function getDatabase() {
  return (database ??= openDatabase());
}
