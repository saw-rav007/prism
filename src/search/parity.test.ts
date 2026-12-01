// The /api/search SQL fallback and the worker engine return identical results (PGlite in memory).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brands } from '@/lib/catalogue/brands';
import { createEngine } from './engine';
import { decodeIndex, encodeIndex } from './index-format';
import { catalogueRows, randomQuery, rng } from './testing';

process.env.PGLITE_DIR = 'memory://';
delete process.env.DATABASE_URL;

const rows = catalogueRows();
let searchCatalogue: typeof import('./sql').searchCatalogue;
let close: () => Promise<void>;

beforeAll(async () => {
  const { getDatabase, migrationsFolder } = await import('@/lib/db/db');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const { seedLocalCatalogue } = await import('@/lib/db/seed-local');
  const db = getDatabase() as Parameters<typeof migrate>[0] & Parameters<typeof seedLocalCatalogue>[0];
  await migrate(db, { migrationsFolder });
  await seedLocalCatalogue(db);
  searchCatalogue = (await import('./sql')).searchCatalogue;
  close = async () => {
    await (db as unknown as { $client: { close(): Promise<void> } }).$client.close();
  };
}, 120_000);

afterAll(async () => close?.());

describe('SQL fallback vs worker engine', () => {
  for (const b of brands) {
    it(`${b}: 40 random queries agree`, async () => {
      const mine = rows.filter((r) => r.brand === b);
      const engine = createEngine(decodeIndex(encodeIndex(b, mine)));
      const r = rng(0xbeef + b.length);
      for (let i = 0; i < 40; i++) {
        const q = randomQuery(mine, r);
        expect(await searchCatalogue(b, q), JSON.stringify(q)).toEqual(engine.query(q));
      }
    }, 120_000);
  }
});
