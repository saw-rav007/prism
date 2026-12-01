// node --experimental-strip-types scripts/bench-filter.mjs
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { brands } from '../src/lib/catalogue/brands.ts';
import { createEngine } from '../src/search/engine.ts';
import { decodeIndex } from '../src/search/index-format.ts';
import { randomQuery, rng } from '../src/search/testing.ts';
import { percentile } from './lib/measure.mjs';

export async function benchFilter() {
  const catalogue = await Promise.all(
    brands.map(async (brand) => {
      // The brand comes from the fixed catalogue enum.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const gz = await readFile(new URL(`../public/index/${brand}.idx.gz`, import.meta.url));
      const index = decodeIndex(gunzipSync(gz));
      if (index.brand !== brand || index.count === 0) throw new Error(`Invalid index for ${brand}`);
      const rows = Array.from({ length: index.count }, (_, i) => ({
        category: index.dicts.category[index.category[i]],
        title: index.title[i],
        sku: index.sku[i],
        priceCents: index.price[i],
        colour: index.dicts.colour[index.colour[i]],
        material: index.dicts.material[index.material[i]],
        size: index.dicts.size[index.size[i]],
      }));
      return { engine: createEngine(index), rows, gzBytes: gz.length };
    }),
  );
  const random = rng(0x5057);
  const samples = [];
  for (let i = 0; i < 500; i++) {
    const { engine, rows } = catalogue[i % catalogue.length];
    const query = randomQuery(rows, random);
    const start = performance.now();
    engine.query(query);
    samples.push(performance.now() - start);
  }
  return {
    filterComputeP95Ms: percentile(samples, 0.95),
    skus: catalogue.reduce((total, { rows }) => total + rows.length, 0),
    indexKbGz: Math.max(...catalogue.map(({ gzBytes }) => gzBytes)) / 1024,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await benchFilter()));
}
